#!/usr/bin/env python3
"""Build the bundled PRoot runtime assets for "\u54e6\u9cb8\u9cb8" (WhaleChat).

Outputs (relative to the workspace root, i.e. two levels above this script):

  whalechat/assets/runtime/rootfs.tar.gz
      Ubuntu 24.04.3 base arm64 (official ubuntu-base tarball) with the
      official Node.js v24.24.0 linux-arm64 release installed at
      /opt/whalelife/node, plus /opt/whalelife/app (empty mount point),
      /dev/shm, /etc/resolv.conf and /etc/hosts.  The archive root is the
      rootfs root itself (bin/, etc/, opt/, ...), with no wrapper directory.
      Members are re-emitted as PAX tar (long paths, symlinks, hardlinks)
      and gzip-compressed with mtime=0 so repeated builds are byte-identical.

  whalechat/native-libs/arm64-v8a/libproot*.so, libtalloc.so, libandroid-shmem.so
  Copied from the extracted Termux proot 5.1.107.105,
  libtalloc 2.5.0 and libandroid-shmem 0.7 aarch64 .deb packages.
  Android PackageManager only extracts lib*.so entries, so libproot.so's
  DT_NEEDED "libtalloc.so.2" is patched in place to the bundled "libtalloc.so"
  (same byte length; no offsets or ELF structure change). Without this patch
  Android's linker exits PRoot with code 1 before main() runs.

  build-cache/agents/runtime-builder/build-manifest.json
      Machine-readable build + verification manifest.

Inputs are cached in build-cache/runtime-build/downloads (official tarballs are
checked against pinned SHA-256 values) and build-cache/runtime-build/termux-debs.
The script only uses the Python standard library.  It does not execute any
ARM64 binary: this host (x86_64 Windows) cannot run the target architecture,
so verification is static (ELF headers, dynamic GLIBC requirements, recorded
library resolution, symlink resolution and tar structure).

Usage:
    python whalechat/tools/build-runtime.py                # build + verify
    python whalechat/tools/build-runtime.py --verify-only  # verify outputs only
    python whalechat/tools/build-runtime.py --force-download

Design note: instead of extracting the source archives onto the Windows
filesystem (where creating symlinks and preserving POSIX modes is unreliable),
the builder streams every member from the source archives into the output
archive, rewriting only member paths/ownership.  This is an unpack + assemble
pipeline and preserves every symlink, hardlink and mode bit exactly.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import io
import json
import os
import platform
import posixpath
import re
import shutil
import struct
import sys
import tarfile
import time
import urllib.error
import urllib.request
from collections import Counter
from pathlib import Path

# ---------------------------------------------------------------------------
# Paths and pinned inputs
# ---------------------------------------------------------------------------

SCRIPT_PATH = Path(__file__).resolve()
WORKSPACE = SCRIPT_PATH.parents[2]
WORK_BUILD = WORKSPACE / "build-cache" / "runtime-build"
DEFAULT_DOWNLOADS = WORK_BUILD / "downloads"
TERMUX_DIR = WORK_BUILD / "termux-debs"
DEFAULT_ROOTFS = WORKSPACE / "whalechat" / "assets" / "runtime" / "rootfs.tar.gz"
DEFAULT_NATIVE_DIR = WORKSPACE / "whalechat" / "native-libs" / "arm64-v8a"
DEFAULT_MANIFEST = WORKSPACE / "build-cache" / "agents" / "runtime-builder" / "build-manifest.json"

UBUNTU_FILENAME = "ubuntu-base-24.04.3-base-arm64.tar.gz"
UBUNTU_URL = (
    "https://cdimage.ubuntu.com/ubuntu-base/releases/24.04/release/"
    + UBUNTU_FILENAME
)
UBUNTU_SHA256 = "7b2dced6dd56ad5e4a813fa25c8de307b655fdabc6ea9213175a92c48dabb048"

NODE_VERSION = "24.24.0"
NODE_FILENAME = "node-v24.24.0-linux-arm64.tar.xz"
NODE_URL = "https://nodejs.org/dist/v24.24.0/" + NODE_FILENAME
NODE_SHA256 = "1d72b6c0f94bed300f455af7a57c373b1b899cf6768c51176b336a200db5de31"
NODE_PREFIX = "node-v24.24.0-linux-arm64"
NODE_DEST = "opt/whalelife/node"

FIXED_MTIME = 1735689600  # 2025-01-01T00:00:00Z, used for synthetic entries
GZIP_LEVEL = 9

RESOLV_CONF = b"nameserver 223.5.5.5\nnameserver 1.1.1.1\n"
HOSTS = (
    b"127.0.0.1 localhost\n"
    b"::1 localhost ip6-localhost ip6-loopback\n"
    b"fe00::0 ip6-localnet\n"
    b"ff00::0 ip6-mcastprefix\n"
    b"ff02::1 ip6-allnodes\n"
    b"ff02::2 ip6-allrouters\n"
)

EXPECTED_TOP_LEVEL = {
    "bin",
    "boot",
    "dev",
    "etc",
    "home",
    "lib",
    "media",
    "mnt",
    "opt",
    "proc",
    "root",
    "run",
    "sbin",
    "srv",
    "sys",
    "tmp",
    "usr",
    "var",
}

TERMUX_PREFIX = "data/data/com.termux/files/usr"
NATIVE_SPECS = [
    {
        "out_name": "libproot.so",
        "src_rel": "proot-files/" + TERMUX_PREFIX + "/bin/proot",
        "deb_name": "proot_5.1.107.105_aarch64.deb",
        "deb_member": TERMUX_PREFIX + "/bin/proot",
        "arch": "aarch64",
        "role": "PRoot 5.1.107.105 executable (Android bionic, /system/bin/linker64)",
    },
    {
        "out_name": "libproot-loader.so",
        "src_rel": "proot-files/" + TERMUX_PREFIX + "/libexec/proot/loader",
        "deb_name": "proot_5.1.107.105_aarch64.deb",
        "deb_member": TERMUX_PREFIX + "/libexec/proot/loader",
        "arch": "aarch64",
        "role": "PRoot 5.1.107.105 AArch64 loader",
    },
    {
        "out_name": "libproot-loader32.so",
        "src_rel": "proot-files/" + TERMUX_PREFIX + "/libexec/proot/loader32",
        "deb_name": "proot_5.1.107.105_aarch64.deb",
        "deb_member": TERMUX_PREFIX + "/libexec/proot/loader32",
        "arch": "arm32",
        "role": "PRoot 5.1.107.105 32-bit ARM loader (kept as-is by design)",
    },
    {
        "out_name": "libtalloc.so",
        "src_rel": "libtalloc-files/" + TERMUX_PREFIX + "/lib/libtalloc.so.2.5.0",
        "deb_name": "libtalloc_2.5.0_aarch64.deb",
        "deb_member": TERMUX_PREFIX + "/lib/libtalloc.so.2.5.0",
        "arch": "aarch64",
        "role": "libtalloc 2.5.0 shared object (renamed from libtalloc.so.2.5.0)",
    },
    {
        "out_name": "libandroid-shmem.so",
        "src_rel": "libandroid-shmem-files/" + TERMUX_PREFIX + "/lib/libandroid-shmem.so",
        "deb_name": "libandroid-shmem_0.7_aarch64.deb",
        "deb_member": TERMUX_PREFIX + "/lib/libandroid-shmem.so",
        "arch": "aarch64",
        "role": "libandroid-shmem 0.7 shared object",
    },
]

# Termux's proot ELF has DT_NEEDED "libtalloc.so.2", but Android PackageManager
# only extracts native libraries named lib*.so into nativeLibraryDir. Patch the
# soname reference in-place to the bundled libtalloc.so (both are 15 bytes with
# NUL). All dynstr offsets, ELF headers and code remain unchanged.
PROOT_TALLOC_NEEDED = b"libtalloc.so.2\x00"
PROOT_TALLOC_PATCHED = b"libtalloc.so\x00\x00\x00"
assert len(PROOT_TALLOC_NEEDED) == len(PROOT_TALLOC_PATCHED) == 15


class BuildError(RuntimeError):
    pass


def require(condition, message):
    if not condition:
        raise BuildError(message)


# ---------------------------------------------------------------------------
# Hashing / downloads
# ---------------------------------------------------------------------------


def sha256_bytes(data):
    return hashlib.sha256(data).hexdigest()


def sha256_file(path, chunk_size=1 << 20):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        while True:
            chunk = handle.read(chunk_size)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def download_file(url, dest, expected_sha256, retries=6, label=None):
    """Download with Range-resume and retry; return 'cached' or 'downloaded'."""
    label = label or dest.name
    dest = Path(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and sha256_file(dest) == expected_sha256:
        return "cached"
    part = dest.with_name(dest.name + ".part")
    last_error = None
    for attempt in range(1, retries + 1):
        try:
            existing = part.stat().st_size if part.exists() else 0
            headers = {"User-Agent": "whalechat-runtime-builder/1.0"}
            if existing:
                headers["Range"] = "bytes=%d-" % existing
            request = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(request, timeout=90) as response:
                status = getattr(response, "status", 200)
                mode = "ab" if (existing and status == 206) else "wb"
                with open(part, mode) as out:
                    while True:
                        chunk = response.read(1 << 20)
                        if not chunk:
                            break
                        out.write(chunk)
            actual = sha256_file(part)
            if actual != expected_sha256:
                part.unlink(missing_ok=True)
                raise BuildError(
                    "sha256 mismatch for %s: got %s, expected %s"
                    % (label, actual, expected_sha256)
                )
            os.replace(part, dest)
            return "downloaded"
        except Exception as exc:  # network / partial read / checksum errors
            last_error = exc
            print(
                "[download] %s attempt %d/%d failed: %s"
                % (label, attempt, retries, exc),
                flush=True,
            )
            if attempt < retries:
                time.sleep(min(2 ** attempt, 15))
    raise BuildError("failed to download %s: %s" % (url, last_error))


def ensure_downloads(downloads_dir, force=False):
    downloads_dir = Path(downloads_dir)
    ubuntu_path = downloads_dir / UBUNTU_FILENAME
    node_path = downloads_dir / NODE_FILENAME
    if force:
        for p in (ubuntu_path, node_path):
            if p.exists():
                p.unlink()
    ubuntu_status = download_file(UBUNTU_URL, ubuntu_path, UBUNTU_SHA256, label="ubuntu-base")
    node_status = download_file(NODE_URL, node_path, NODE_SHA256, label="node")

    shasums_note = None
    shasums_path = downloads_dir / "SHASUMS256.txt"
    if shasums_path.exists():
        for line in shasums_path.read_text(encoding="utf-8", errors="replace").splitlines():
            fields = line.split()
            if len(fields) == 2 and fields[1].lstrip("*") == NODE_FILENAME:
                shasums_note = fields[0].lower() == NODE_SHA256
                require(shasums_note, "Node tarball hash does not match cached SHASUMS256.txt")
                break
    return {
        "ubuntu": {
            "url": UBUNTU_URL,
            "path": str(ubuntu_path),
            "size": ubuntu_path.stat().st_size,
            "sha256": UBUNTU_SHA256,
            "status": ubuntu_status,
        },
        "node": {
            "url": NODE_URL,
            "path": str(node_path),
            "size": node_path.stat().st_size,
            "sha256": NODE_SHA256,
            "status": node_status,
            "official_shasums256_match": shasums_note,
        },
    }


# ---------------------------------------------------------------------------
# .deb member extraction (only used as a fallback if the extracted tree is gone)
# ---------------------------------------------------------------------------


def ar_members(data):
    require(data[:8] == b"!<arch>\n", "not an ar archive")
    pos = 8
    while pos + 60 <= len(data):
        header = data[pos : pos + 60]
        pos += 60
        name = header[0:16].decode("ascii", "replace").strip().rstrip("/")
        try:
            size = int(header[48:58].decode("ascii").strip())
        except ValueError:
            break
        content = data[pos : pos + size]
        pos += size
        if pos % 2:
            pos += 1
        yield name, content


def extract_deb_member(deb_path, wanted_member):
    data = Path(deb_path).read_bytes()
    members = dict(ar_members(data))
    payload = None
    for key in ("data.tar.xz", "data.tar.gz", "data.tar.zst", "data.tar"):
        if key in members:
            payload = members[key]
            break
    require(payload is not None, "no data.tar.* member in %s" % deb_path)
    wanted = wanted_member.lstrip("./")
    with tarfile.open(fileobj=io.BytesIO(payload), mode="r:*") as tf:
        for member in tf.getmembers():
            if member.name.lstrip("./") == wanted and member.isreg():
                handle = tf.extractfile(member)
                require(handle is not None, "cannot read %s from %s" % (wanted, deb_path))
                return handle.read()
    raise BuildError("member %s not found in %s" % (wanted, deb_path))


def ensure_termux_source(src_path, deb_name, deb_member):
    src_path = Path(src_path)
    if src_path.exists():
        return
    deb_path = TERMUX_DIR / deb_name
    require(deb_path.exists(), "missing Termux input: %s (and %s)" % (src_path, deb_path))
    data = extract_deb_member(deb_path, deb_member)
    src_path.parent.mkdir(parents=True, exist_ok=True)
    src_path.write_bytes(data)


# ---------------------------------------------------------------------------
# Tar helpers
# ---------------------------------------------------------------------------


def safe_name(name):
    """Normalize an archive member path to a clean relative POSIX path."""
    value = name
    while value.startswith("./"):
        value = value[2:]
    value = value.rstrip("/")
    if value in ("", "."):
        return ""
    parts = [p for p in value.split("/") if p not in ("", ".")]
    if any(p == ".." for p in parts):
        raise BuildError("refusing unsafe archive path: %r" % name)
    if not parts:
        return ""
    return "/".join(parts)


def _new_tarinfo(name, mode, mtime, type_=tarfile.REGTYPE, size=0, linkname=""):
    ti = tarfile.TarInfo(name)
    ti.type = type_
    ti.mode = mode & 0o7777
    ti.mtime = int(mtime)
    ti.uid = 0
    ti.gid = 0
    ti.uname = "root"
    ti.gname = "root"
    ti.size = size
    ti.linkname = linkname
    return ti


def _add_dir(dst, name, mode, mtime=FIXED_MTIME):
    dst.addfile(_new_tarinfo(name, mode, mtime, tarfile.DIRTYPE))


def _add_file(dst, name, data, mode, mtime=FIXED_MTIME):
    ti = _new_tarinfo(name, mode, mtime, tarfile.REGTYPE, size=len(data))
    dst.addfile(ti, io.BytesIO(data))


def _copy_member(dst, src, member, new_name, linkname=None):
    mode = member.mode & 0o7777
    mtime = int(member.mtime)
    if member.isdir():
        ti = _new_tarinfo(new_name, mode, mtime, tarfile.DIRTYPE)
        dst.addfile(ti)
    elif member.issym():
        ti = _new_tarinfo(
            new_name, mode, mtime, tarfile.SYMTYPE, linkname=member.linkname
        )
        dst.addfile(ti)
    elif member.islnk():
        ti = _new_tarinfo(
            new_name,
            mode,
            mtime,
            tarfile.LNKTYPE,
            linkname=linkname if linkname is not None else member.linkname,
        )
        dst.addfile(ti)
    elif member.isreg():
        handle = src.extractfile(member)
        require(handle is not None, "cannot read regular member %r" % member.name)
        ti = _new_tarinfo(new_name, mode, mtime, tarfile.REGTYPE, size=member.size)
        dst.addfile(ti, handle)
    else:
        raise BuildError(
            "unsupported tar member type %r for %r (special device nodes are not expected in ubuntu-base)"
            % (member.type, member.name)
        )


# ---------------------------------------------------------------------------
# Rootfs build
# ---------------------------------------------------------------------------


def build_rootfs(ubuntu_path, node_path, output_path):
    """Stream Ubuntu base + Node into one deterministic PAX tar.gz."""
    output_path = Path(output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = output_path.with_name(output_path.name + ".tmp-%d" % os.getpid())
    stats = {
        "base_members_copied": 0,
        "base_members_skipped": [],
        "node_members_copied": 0,
        "synthetic_dirs": [],
        "synthetic_files": [],
    }

    raw = None
    gz = None
    dst = None
    try:
        raw = open(tmp_path, "wb")
        gz = gzip.GzipFile(
            filename="", mode="wb", fileobj=raw, compresslevel=GZIP_LEVEL, mtime=0
        )
        dst = tarfile.open(fileobj=gz, mode="w", format=tarfile.PAX_FORMAT)
        seen = set()

        # Phase 1: Ubuntu base, in original order (hardlink targets stay first).
        with tarfile.open(ubuntu_path, "r:gz") as src:
            for member in src:
                name = safe_name(member.name)
                if not name:
                    continue
                if name in ("etc/resolv.conf", "etc/hosts"):
                    stats["base_members_skipped"].append(name)
                    continue
                if name in seen:
                    raise BuildError("duplicate source member %r" % name)
                if name == "root":
                    require(
                        member.isdir() and (member.mode & 0o7777) == 0o700,
                        "unexpected /root entry in base archive",
                    )
                if name == "tmp":
                    require(
                        member.isdir() and (member.mode & 0o7777) == 0o1777,
                        "unexpected /tmp entry in base archive",
                    )
                _copy_member(dst, src, member, name)
                seen.add(name)
                stats["base_members_copied"] += 1

        require(
            sorted(stats["base_members_skipped"]) == ["etc/hosts", "etc/resolv.conf"],
            "base archive did not contain the expected empty resolv.conf/hosts placeholders",
        )
        for required_dir in ("opt", "dev"):
            require(required_dir in seen, "base archive is missing /%s" % required_dir)

        # Phase 2: synthetic directories (before Node so opt/whalelife exists first).
        for name, mode in (
            ("opt/whalelife", 0o755),
            ("opt/whalelife/app", 0o755),
            ("dev/shm", 0o1777),
        ):
            require(name not in seen, "source already contains %r; refusing duplicate" % name)
            _add_dir(dst, name, mode)
            seen.add(name)
            stats["synthetic_dirs"].append({"name": name, "mode": oct(mode)})

        # Phase 3: Node.js, stripping the release directory prefix.
        with tarfile.open(node_path, "r:xz") as src:
            for member in src:
                name = safe_name(member.name)
                if not name:
                    continue
                if name == NODE_PREFIX:
                    new_name = NODE_DEST
                elif name.startswith(NODE_PREFIX + "/"):
                    new_name = NODE_DEST + "/" + name[len(NODE_PREFIX) + 1 :]
                else:
                    raise BuildError("unexpected member outside Node release dir: %r" % member.name)
                linkname = None
                if member.islnk() and member.linkname.startswith(NODE_PREFIX + "/"):
                    linkname = NODE_DEST + "/" + member.linkname[len(NODE_PREFIX) + 1 :]
                require(new_name not in seen, "duplicate output member %r" % new_name)
                _copy_member(dst, src, member, new_name, linkname=linkname)
                seen.add(new_name)
                stats["node_members_copied"] += 1

        # Phase 4: runtime-overwritable base config files.
        for name, data in (("etc/resolv.conf", RESOLV_CONF), ("etc/hosts", HOSTS)):
            require(name not in seen, "duplicate output member %r" % name)
            _add_file(dst, name, data, 0o644)
            seen.add(name)
            stats["synthetic_files"].append(
                {"name": name, "mode": "0o644", "size": len(data)}
            )

        dst.close()
        dst = None
        gz.close()
        gz = None
        raw.close()
        raw = None
        os.replace(tmp_path, output_path)
    except Exception:
        for handle in (dst, gz, raw):
            if handle is not None:
                try:
                    handle.close()
                except Exception:
                    pass
        try:
            if tmp_path.exists():
                tmp_path.unlink()
        except Exception:
            pass
        raise
    return stats


# ---------------------------------------------------------------------------
# ELF inspection (pure Python, no external binutils)
# ---------------------------------------------------------------------------

ELF_MACHINES = {
    0xB7: "AArch64 (EM_AARCH64)",
    0x28: "ARM 32-bit (EM_ARM)",
    0x3E: "x86-64 (EM_X86_64)",
    0x03: "x86 (EM_386)",
}
ELF_TYPES = {0: "ET_NONE", 1: "ET_REL", 2: "ET_EXEC", 3: "ET_DYN", 4: "ET_CORE"}


def parse_elf_header(data):
    require(len(data) >= 64 and data[:4] == b"\x7fELF", "not an ELF file")
    ei_class = data[4]
    ei_data = data[5]
    require(ei_class in (1, 2), "invalid ELF class %r" % ei_class)
    require(ei_data in (1, 2), "invalid ELF data encoding %r" % ei_data)
    endian = "<" if ei_data == 1 else ">"
    if ei_class == 2:
        (
            e_type,
            e_machine,
            e_version,
            e_entry,
            e_phoff,
            e_shoff,
            e_flags,
            e_ehsize,
            e_phentsize,
            e_phnum,
            e_shentsize,
            e_shnum,
            e_shstrndx,
        ) = struct.unpack_from(endian + "HHIQQQIHHHHHH", data, 16)
    else:
        (
            e_type,
            e_machine,
            e_version,
            e_entry,
            e_phoff,
            e_shoff,
            e_flags,
            e_ehsize,
            e_phentsize,
            e_phnum,
            e_shentsize,
            e_shnum,
            e_shstrndx,
        ) = struct.unpack_from(endian + "HHIIIIIHHHHHH", data, 16)
    return {
        "magic": "ELF",
        "class_bits": 64 if ei_class == 2 else 32,
        "endian": "little" if ei_data == 1 else "big",
        "e_type": e_type,
        "e_type_name": ELF_TYPES.get(e_type, "0x%x" % e_type),
        "e_machine": e_machine,
        "e_machine_hex": "0x%X" % e_machine,
        "machine_name": ELF_MACHINES.get(e_machine, "unknown (0x%X)" % e_machine),
        "e_entry": e_entry,
        "e_phoff": e_phoff,
        "e_phnum": e_phnum,
        "e_phentsize": e_phentsize,
        "e_flags": e_flags,
        "_class": ei_class,
        "_endian": endian,
    }


def parse_elf(data, details=False):
    info = parse_elf_header(data)
    info.pop("_class")
    endian = info.pop("_endian")
    info["interp"] = None
    if not details:
        return info
    require(
        info["class_bits"] == 64 and endian == "<",
        "detailed ELF parsing is only implemented for little-endian ELF64",
    )
    e_phoff = info["e_phoff"]
    e_phentsize = info["e_phentsize"]
    e_phnum = info["e_phnum"]
    loads = []
    dynamic = None
    for i in range(e_phnum):
        off = e_phoff + i * e_phentsize
        (
            p_type,
            p_flags,
            p_offset,
            p_vaddr,
            p_paddr,
            p_filesz,
            p_memsz,
            p_align,
        ) = struct.unpack_from(endian + "IIQQQQQQ", data, off)
        if p_type == 1:  # PT_LOAD
            loads.append((p_vaddr, p_offset, p_filesz))
        elif p_type == 2:  # PT_DYNAMIC
            dynamic = (p_offset, p_filesz)
        elif p_type == 3:  # PT_INTERP
            info["interp"] = data[p_offset : p_offset + p_filesz].rstrip(b"\x00").decode(
                "utf-8", "replace"
            )

    def vaddr_to_offset(addr):
        for seg_vaddr, seg_offset, seg_size in loads:
            if seg_vaddr <= addr < seg_vaddr + seg_size:
                return seg_offset + (addr - seg_vaddr)
        raise BuildError("ELF virtual address 0x%x is not in any PT_LOAD segment" % addr)

    info["needed"] = []
    info["glibc_versions"] = []
    info["max_glibc"] = None
    info["rpath"] = []
    info["runpath"] = []
    if dynamic is None:
        return info

    tags = {}
    pos = dynamic[0]
    end = dynamic[0] + dynamic[1]
    while pos + 16 <= end:
        d_tag, d_val = struct.unpack_from(endian + "qQ", data, pos)
        pos += 16
        if d_tag == 0:
            break
        tags.setdefault(d_tag, []).append(d_val)
    if 5 not in tags:
        return info
    strtab = vaddr_to_offset(tags[5][0])

    def cstring(offset):
        stop = data.find(b"\x00", strtab + offset)
        if stop < 0:
            stop = len(data)
        return data[strtab + offset : stop].decode("utf-8", "replace")

    info["needed"] = [cstring(off) for off in tags.get(1, [])]
    info["rpath"] = [cstring(off) for off in tags.get(15, [])]  # DT_RPATH
    info["runpath"] = [cstring(off) for off in tags.get(29, [])]  # DT_RUNPATH

    verneed = tags.get(0x6FFFFFFE, [None])[0]
    verneednum = tags.get(0x6FFFFFFF, [0])[0]
    versions = set()
    if verneed is not None and verneednum:
        off = vaddr_to_offset(verneed)
        for _ in range(verneednum):
            vn_version, vn_cnt, vn_file, vn_aux, vn_next = struct.unpack_from(
                endian + "HHIII", data, off
            )
            aux_off = off + vn_aux
            for _ in range(vn_cnt):
                vna_hash, vna_flags, vna_other, vna_name, vna_next = struct.unpack_from(
                    endian + "IHHII", data, aux_off
                )
                versions.add(cstring(vna_name))
                if vna_next == 0:
                    break
                aux_off += vna_next
            if vn_next == 0:
                break
            off += vn_next
    glibc = sorted(
        (v for v in versions if v.startswith("GLIBC_")),
        key=lambda v: tuple(int(x) for x in re.findall(r"\d+", v)[:2]),
    )
    info["glibc_versions"] = glibc
    info["max_glibc"] = glibc[-1] if glibc else None
    return info


# ---------------------------------------------------------------------------
# Virtual rootfs helpers and verification
# ---------------------------------------------------------------------------


def resolve_in_root(path, by_name, max_steps=1000):
    """Resolve a path inside the tar namespace, following symlinks."""
    pending = [p for p in path.strip("/").split("/") if p and p != "."]
    resolved = []
    steps = 0
    while pending:
        steps += 1
        if steps > max_steps:
            return None
        part = pending.pop(0)
        if part == "..":
            if resolved:
                resolved.pop()
            continue
        candidate = "/".join(resolved + [part])
        member = by_name.get(candidate)
        if member is None:
            return None
        if member.issym():
            target = member.linkname
            target_parts = [p for p in target.split("/") if p and p != "."]
            if target.startswith("/"):
                resolved = []
            pending = target_parts + pending
            continue
        resolved.append(part)
    return "/".join(resolved)


def verify_rootfs(output_path):
    output_path = Path(output_path)
    require(output_path.exists(), "rootfs output missing: %s" % output_path)
    result = {
        "path": str(output_path),
        "size": output_path.stat().st_size,
        "sha256": sha256_file(output_path),
    }

    with tarfile.open(output_path, "r:gz") as tf:
        members = tf.getmembers()
        by_name = {}
        type_counts = Counter()
        symlinks = []
        hardlinks = []
        long_paths = []
        max_name_len = 0
        for member in members:
            name = safe_name(member.name)
            require(name == member.name, "member name is not canonical: %r" % member.name)
            require(name != "", "empty member name in archive")
            require(name not in by_name, "duplicate archive member %r" % name)
            by_name[name] = member
            max_name_len = max(max_name_len, len(name))
            if member.isdir():
                type_counts["dir"] += 1
            elif member.isreg():
                type_counts["file"] += 1
            elif member.issym():
                type_counts["symlink"] += 1
                symlinks.append({"name": name, "target": member.linkname})
            elif member.islnk():
                type_counts["hardlink"] += 1
                hardlinks.append({"name": name, "target": member.linkname})
            else:
                raise BuildError("unexpected member type %r for %r" % (member.type, name))
            if len(name) > 100 and member.pax_headers.get("path") == name:
                long_paths.append(name)
            # Ownership is normalized to root:root for the Android/PRoot rootfs.
            require(
                member.uid == 0 and member.gid == 0,
                "member %r is not owned by root:root" % name,
            )

        result["entries"] = len(members)
        result["types"] = dict(type_counts)
        result["max_name_len"] = max_name_len
        result["pax_long_path_members"] = len(long_paths)
        result["format"] = "PAX"
        result["symlinks_total"] = len(symlinks)
        result["hardlinks"] = hardlinks
        result["compression"] = {
            "codec": "gzip",
            "level": GZIP_LEVEL,
            "mtime": 0,
            "tar_format": "PAX_FORMAT",
        }

        require(len(long_paths) > 0, "expected PAX long-path members from Node's npm tree")

        # Top-level sanity: standard root entries only, no wrapper dirs.
        top_level = sorted({name.split("/")[0] for name in by_name})
        require(
            set(top_level) == EXPECTED_TOP_LEVEL,
            "unexpected top-level entries: %r" % sorted(set(top_level) ^ EXPECTED_TOP_LEVEL),
        )
        for forbidden in ("rootfs", NODE_PREFIX):
            require(
                not any(n == forbidden or n.startswith(forbidden + "/") for n in by_name),
                "archive contains forbidden wrapper path %r" % forbidden,
            )
        result["top_level"] = top_level

        def get(name):
            member = by_name.get(name)
            require(member is not None, "missing required path /%s" % name)
            return member

        def read(name):
            handle = tf.extractfile(get(name))
            require(handle is not None, "/%s is not a regular file" % name)
            return handle.read()

        def expect_dir(path, mode):
            member = get(path)
            require(member.isdir(), "/%s must be a directory" % path)
            require(
                (member.mode & 0o7777) == mode,
                "/%s mode is %s, expected %s" % (path, oct(member.mode & 0o7777), oct(mode)),
            )

        # Directories requested by the runtime design.
        expect_dir("opt/whalelife", 0o755)
        expect_dir("opt/whalelife/app", 0o755)
        expect_dir("root", 0o700)
        expect_dir("tmp", 0o1777)
        expect_dir("dev/shm", 0o1777)
        app_children = [n for n in by_name if n.startswith("opt/whalelife/app/")]
        require(not app_children, "/opt/whalelife/app must be empty (host app is bind-mounted)")

        # Config files.
        resolv = get("etc/resolv.conf")
        require(
            resolv.isreg() and (resolv.mode & 0o7777) == 0o644,
            "/etc/resolv.conf must be a 0644 regular file",
        )
        require(read("etc/resolv.conf") == RESOLV_CONF, "/etc/resolv.conf content mismatch")
        hosts = get("etc/hosts")
        require(
            hosts.isreg() and (hosts.mode & 0o7777) == 0o644,
            "/etc/hosts must be a 0644 regular file",
        )
        require(read("etc/hosts") == HOSTS, "/etc/hosts content mismatch")
        result["configs"] = {
            "etc/resolv.conf": RESOLV_CONF.decode(),
            "etc/hosts": HOSTS.decode(),
        }

        # Shell chain: /bin -> usr/bin, /usr/bin/sh -> dash, dash is AArch64 ELF.
        bin_link = get("bin")
        require(bin_link.issym() and bin_link.linkname == "usr/bin", "/bin must link to usr/bin")
        usr_bin_sh = get("usr/bin/sh")
        require(
            usr_bin_sh.issym() and usr_bin_sh.linkname == "dash",
            "/usr/bin/sh must link to dash",
        )
        sh_resolved = resolve_in_root("/bin/sh", by_name)
        require(sh_resolved == "usr/bin/dash", "/bin/sh resolved to %r" % sh_resolved)
        dash = get("usr/bin/dash")
        require(dash.isreg() and (dash.mode & 0o7777) == 0o755, "/usr/bin/dash must be 0755")
        dash_elf = parse_elf(read("usr/bin/dash"))
        require(
            dash_elf["class_bits"] == 64
            and dash_elf["e_machine"] == 0xB7
            and dash_elf["endian"] == "little",
            "/usr/bin/dash is not a little-endian AArch64 ELF64",
        )
        env_member = get("usr/bin/env")
        require(env_member.isreg() and (env_member.mode & 0o7777) == 0o755, "/usr/bin/env must be 0755")
        env_elf = parse_elf(read("usr/bin/env"))
        require(
            env_elf["class_bits"] == 64
            and env_elf["e_machine"] == 0xB7
            and env_elf["endian"] == "little",
            "/usr/bin/env is not a little-endian AArch64 ELF64",
        )
        result["shell"] = {
            "bin_symlink": {"name": "bin", "target": bin_link.linkname},
            "usr_bin_sh_symlink": {"name": "usr/bin/sh", "target": usr_bin_sh.linkname},
            "bin_sh_resolves_to": sh_resolved,
            "dash": {
                "size": dash.size,
                "mode": oct(dash.mode & 0o7777),
                "elf": dash_elf,
            },
            "env": {
                "size": env_member.size,
                "mode": oct(env_member.mode & 0o7777),
                "elf": env_elf,
            },
        }

        # Node.js payload.
        node_member = get("opt/whalelife/node/bin/node")
        require(
            node_member.isreg() and (node_member.mode & 0o7777) == 0o755,
            "/opt/whalelife/node/bin/node must be a 0755 regular file",
        )
        node_data = read("opt/whalelife/node/bin/node")
        node_elf = parse_elf(node_data, details=True)
        require(
            node_elf["class_bits"] == 64
            and node_elf["endian"] == "little"
            and node_elf["e_machine"] == 0xB7,
            "Node binary is not a little-endian AArch64 ELF64",
        )
        require(
            node_elf["interp"] == "/lib/ld-linux-aarch64.so.1",
            "unexpected Node interpreter %r" % node_elf["interp"],
        )
        expected_node_size = by_name["opt/whalelife/node/bin/node"].size
        require(len(node_data) == expected_node_size, "short read for Node binary")
        node_version_embedded = b"24.24.0" in node_data
        result["node"] = {
            "path": "opt/whalelife/node/bin/node",
            "size": len(node_data),
            "mode": oct(node_member.mode & 0o7777),
            "elf": node_elf,
            "version_string_24_24_0_embedded": node_version_embedded,
        }

        # Node symlinks and npm payload.
        for link_name, target in (
            ("bin/npm", "../lib/node_modules/npm/bin/npm-cli.js"),
            ("bin/npx", "../lib/node_modules/npm/bin/npx-cli.js"),
            ("bin/corepack", "../lib/node_modules/corepack/dist/corepack.js"),
        ):
            full = "opt/whalelife/node/" + link_name
            member = get(full)
            require(
                member.issym() and member.linkname == target,
                "%s must be a symlink to %s" % (full, target),
            )
            resolved = resolve_in_root(full, by_name)
            require(resolved is not None, "%s does not resolve inside the rootfs" % full)
            target_member = by_name.get(resolved)
            require(
                target_member is not None
                and target_member.isreg()
                and (target_member.mode & 0o111) != 0,
                "%s target %r is missing or not executable" % (full, resolved),
            )
        npm_cli = get("opt/whalelife/node/lib/node_modules/npm/bin/npm-cli.js")
        npm_cli_head = read("opt/whalelife/node/lib/node_modules/npm/bin/npm-cli.js")[:80]
        require(
            npm_cli_head.startswith(b"#!/usr/bin/env node"),
            "npm-cli.js does not start with '#!/usr/bin/env node'",
        )
        npm_version = None
        try:
            npm_pkg = json.loads(
                read("opt/whalelife/node/lib/node_modules/npm/package.json").decode("utf-8")
            )
            npm_version = npm_pkg.get("version")
        except Exception as exc:
            raise BuildError("cannot read bundled npm package.json: %s" % exc)
        result["node"]["npm_version"] = npm_version
        result["node"]["bin_symlinks"] = {
            "npm": "bin/npm -> ../lib/node_modules/npm/bin/npm-cli.js",
            "npx": "bin/npx -> ../lib/node_modules/npm/bin/npx-cli.js",
            "corepack": "bin/corepack -> ../lib/node_modules/corepack/dist/corepack.js",
        }
        result["node"]["npm_cli_shebang"] = npm_cli_head.split(b"\n", 1)[0].decode()

        # Verify every DT_NEEDED library of Node resolves inside this rootfs.
        lib_dirs = (
            "usr/lib/aarch64-linux-gnu",
            "lib/aarch64-linux-gnu",
            "usr/lib",
            "lib",
        )
        needed_resolution = {}
        for soname in node_elf["needed"]:
            found = None
            for directory in lib_dirs:
                resolved = resolve_in_root(directory + "/" + soname, by_name)
                if resolved and by_name.get(resolved) is not None and by_name[resolved].isreg():
                    found = resolved
                    break
            needed_resolution[soname] = found
        missing = [k for k, v in needed_resolution.items() if v is None]
        require(not missing, "Node NEEDED libraries missing from rootfs: %r" % missing)
        result["node"]["needed_libraries_resolved"] = needed_resolution

        # glibc inside the rootfs and its version string.
        libc_member = get("usr/lib/aarch64-linux-gnu/libc.so.6")
        require(libc_member.isreg(), "libc.so.6 must be a regular file")
        libc_data = read("usr/lib/aarch64-linux-gnu/libc.so.6")
        libc_elf = parse_elf(libc_data)
        require(
            libc_elf["class_bits"] == 64
            and libc_elf["endian"] == "little"
            and libc_elf["e_machine"] == 0xB7,
            "rootfs libc.so.6 is not little-endian AArch64 ELF64",
        )
        match = re.search(rb"GNU C Library \(Ubuntu GLIBC ([0-9][^\x00 ]*)\)", libc_data)
        require(match is not None, "cannot find glibc version string in libc.so.6")
        result["glibc"] = {
            "libc_path": "usr/lib/aarch64-linux-gnu/libc.so.6",
            "libc_size": libc_member.size,
            "libc_elf_machine": libc_elf["machine_name"],
            "version_string": match.group(1).decode("ascii", "replace"),
        }

        # Symlink / hardlink preservation evidence.
        key_symlinks = {
            "bin": "usr/bin",
            "lib": "usr/lib",
            "sbin": "usr/sbin",
            "usr/bin/sh": "dash",
            "usr/bin/awk": "/etc/alternatives/awk",
            "etc/os-release": "../usr/lib/os-release",
        }
        for link, target in key_symlinks.items():
            member = get(link)
            require(
                member.issym() and member.linkname == target,
                "key symlink /%s -> %s was not preserved" % (link, target),
            )
        for link in ("usr/bin/perl5.38.2", "usr/bin/uncompress"):
            member = get(link)
            require(member.islnk(), "%s was expected to remain a hardlink" % link)
            require(
                member.linkname in by_name and by_name[member.linkname].isreg(),
                "hardlink target %r is missing" % member.linkname,
            )
        result["symlinks_checked"] = key_symlinks

    # Full-stream gzip read: forces zlib/gzip CRC32 + ISIZE verification and
    # checks the uncompressed tar ends with the standard two zero blocks.
    tar_digest = hashlib.sha256()
    uncompressed_size = 0
    tail = b""
    with gzip.open(output_path, "rb") as gz_in:
        while True:
            chunk = gz_in.read(1 << 20)
            if not chunk:
                break
            tar_digest.update(chunk)
            uncompressed_size += len(chunk)
            tail = (tail + chunk)[-1024:]
    require(uncompressed_size % 512 == 0, "uncompressed tar size is not a multiple of 512")
    require(tail == b"\x00" * 1024, "uncompressed tar is missing its trailing zero blocks")
    result["uncompressed_tar_size"] = uncompressed_size
    result["uncompressed_tar_sha256"] = tar_digest.hexdigest()
    result["gzip_stream_crc_ok"] = True
    result["tar_trailing_zero_blocks_ok"] = True

    return result


# ---------------------------------------------------------------------------
# Native libraries
# ---------------------------------------------------------------------------


def build_native_libs(native_dir, termux_dir=TERMUX_DIR):
    native_dir = Path(native_dir)
    termux_dir = Path(termux_dir)
    native_dir.mkdir(parents=True, exist_ok=True)
    stats = []
    for spec in NATIVE_SPECS:
        src_path = termux_dir / spec["src_rel"]
        ensure_termux_source(src_path, spec["deb_name"], spec["deb_member"])
        dst_path = native_dir / spec["out_name"]
        tmp_path = dst_path.with_name(dst_path.name + ".tmp-%d" % os.getpid())
        try:
            if spec["out_name"] == "libproot.so":
                data = src_path.read_bytes()
                require(
                    data.count(PROOT_TALLOC_NEEDED) == 1,
                    "libproot.so must contain exactly one DT_NEEDED libtalloc.so.2",
                )
                tmp_path.write_bytes(data.replace(PROOT_TALLOC_NEEDED, PROOT_TALLOC_PATCHED, 1))
            else:
                shutil.copyfile(src_path, tmp_path)
            os.replace(tmp_path, dst_path)
            os.chmod(dst_path, 0o755)
        finally:
            if tmp_path.exists():
                tmp_path.unlink()
        stats.append(
            {
                "out_name": spec["out_name"],
                "src": str(src_path),
                "size": dst_path.stat().st_size,
                "sha256": sha256_file(dst_path),
                "mode": "0o755",
                "patch": (
                    "DT_NEEDED libtalloc.so.2 -> libtalloc.so (15-byte in-place dynstr patch)"
                    if spec["out_name"] == "libproot.so"
                    else None
                ),
            }
        )
    return stats


def verify_native_libs(native_dir, compare_sources=True):
    native_dir = Path(native_dir)
    results = []
    for spec in NATIVE_SPECS:
        dst_path = native_dir / spec["out_name"]
        require(dst_path.exists(), "native lib output missing: %s" % dst_path)
        data = dst_path.read_bytes()
        elf = parse_elf(data)
        if spec["arch"] == "aarch64":
            require(
                elf["class_bits"] == 64
                and elf["endian"] == "little"
                and elf["e_machine"] == 0xB7,
                "%s is not a little-endian AArch64 ELF64 (got %s, %s)"
                % (spec["out_name"], elf["class_bits"], elf["e_machine_hex"]),
            )
        elif spec["arch"] == "arm32":
            # loader32 is intentionally a 32-bit little-endian ARM ELF; copy as-is.
            require(
                elf["class_bits"] == 32
                and elf["endian"] == "little"
                and elf["e_machine"] == 0x28,
                "%s is not a little-endian 32-bit ARM ELF (got %s, %s)"
                % (spec["out_name"], elf["class_bits"], elf["e_machine_hex"]),
            )
        else:
            raise BuildError("unknown expected arch %r" % spec["arch"])
        entry = {
            "out_name": spec["out_name"],
            "path": str(dst_path),
            "role": spec["role"],
            "size": len(data),
            "sha256": sha256_bytes(data),
            "elf_class_bits": elf["class_bits"],
            "elf_endian": elf["endian"],
            "elf_type": elf["e_type_name"],
            "e_machine": elf["e_machine"],
            "e_machine_hex": elf["e_machine_hex"],
            "machine_name": elf["machine_name"],
            "arch_check": "AArch64 ELF64 OK" if spec["arch"] == "aarch64" else "ARM32 ELF32 (kept as-is) OK",
            "intended_mode": "0o755",
        }
        if elf["class_bits"] == 64:
            detailed = parse_elf(data, details=True)
            entry["interp"] = detailed["interp"]
        if compare_sources:
            src_path = Path(spec["src_rel"])
            src_path = TERMUX_DIR / spec["src_rel"]
            if src_path.exists():
                if spec["out_name"] == "libproot.so":
                    src_data = src_path.read_bytes()
                    require(
                        src_data.count(PROOT_TALLOC_NEEDED) == 1,
                        "libproot.so source must contain exactly one DT_NEEDED libtalloc.so.2",
                    )
                    expected_data = src_data.replace(PROOT_TALLOC_NEEDED, PROOT_TALLOC_PATCHED, 1)
                    entry["source_sha256"] = sha256_bytes(src_data)
                    entry["expected_patched_sha256"] = sha256_bytes(expected_data)
                    entry["patch"] = "DT_NEEDED libtalloc.so.2 -> libtalloc.so (same length, structure intact)"
                    require(
                        entry["expected_patched_sha256"] == entry["sha256"],
                        "%s does not match the expected libtalloc.so.2->libtalloc.so patched binary" % spec["out_name"],
                    )
                else:
                    entry["source_sha256"] = sha256_file(src_path)
                    require(
                        entry["source_sha256"] == entry["sha256"],
                        "%s differs from source file" % spec["out_name"],
                    )
                require(
                    src_path.stat().st_size == entry["size"],
                    "%s size differs from source file" % spec["out_name"],
                )
        results.append(entry)
    return results


def termux_deb_info():
    info = {}
    for name in sorted({spec["deb_name"] for spec in NATIVE_SPECS}):
        path = TERMUX_DIR / name
        if path.exists():
            info[name] = {"size": path.stat().st_size, "sha256": sha256_file(path)}
    return info


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------


def print_summary(manifest):
    rootfs = manifest["rootfs"]
    types = rootfs["types"]
    node = rootfs["node"]
    print("")
    print("ROOTFS  %s" % rootfs["path"])
    print("  size    : %d bytes (%.2f MiB)" % (rootfs["size"], rootfs["size"] / (1024 * 1024)))
    print("  sha256  : %s" % rootfs["sha256"])
    print(
        "  entries : %d (files=%d, dirs=%d, symlinks=%d, hardlinks=%d)"
        % (
            rootfs["entries"],
            types.get("file", 0),
            types.get("dir", 0),
            types.get("symlink", 0),
            types.get("hardlink", 0),
        )
    )
    print(
        "  node    : %s %s, interp=%s"
        % (
            node["elf"]["class_bits"],
            node["elf"]["machine_name"],
            node["elf"]["interp"],
        )
    )
    print(
        "  glibc   : node requires %s; rootfs has Ubuntu GLIBC %s"
        % (node["elf"]["max_glibc"], rootfs["glibc"]["version_string"])
    )
    print(
        "  needed  : %d/%d Node libraries resolved inside rootfs"
        % (
            sum(1 for v in node["needed_libraries_resolved"].values() if v),
            len(node["needed_libraries_resolved"]),
        )
    )
    print("  /bin/sh : %s" % rootfs["shell"]["bin_sh_resolves_to"])
    print("")
    print("NATIVE  %s" % manifest["native_dir"])
    for item in manifest["native_libs"]:
        print(
            "  %-24s %8d bytes  sha256=%s  %s / %s"
            % (
                item["out_name"],
                item["size"],
                item["sha256"],
                item["elf_class_bits"],
                item["machine_name"],
            )
        )
    print("")
    print("MANIFEST %s" % manifest["manifest_path"])


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Build and verify WhaleChat's bundled PRoot runtime assets."
    )
    parser.add_argument(
        "--verify-only",
        action="store_true",
        help="Verify existing outputs only (no download, no rebuild).",
    )
    parser.add_argument(
        "--force-download",
        action="store_true",
        help="Ignore cached source tarballs and download them again.",
    )
    parser.add_argument("--downloads-dir", default=str(DEFAULT_DOWNLOADS))
    parser.add_argument("--output", default=str(DEFAULT_ROOTFS))
    parser.add_argument("--native-dir", default=str(DEFAULT_NATIVE_DIR))
    parser.add_argument("--manifest", default=str(DEFAULT_MANIFEST))
    parser.add_argument(
        "--skip-native",
        action="store_true",
        help="Only build/verify the rootfs; leave native libs untouched.",
    )
    args = parser.parse_args(argv)

    output_path = Path(args.output)
    native_dir = Path(args.native_dir)
    manifest_path = Path(args.manifest)

    manifest = {
        "schema": "whalechat-runtime-build-manifest/1",
        "mode": "verify-only" if args.verify_only else "build",
        "host": {
            "platform": sys.platform,
            "machine": platform.machine(),
            "python": platform.python_version(),
            "target_arch": "linux-arm64 (static checks only; not executable on this host)",
        },
        "rootfs": None,
        "native_dir": str(native_dir),
        "native_libs": [],
        "manifest_path": str(manifest_path),
    }

    started = time.time()
    try:
        downloads = None
        rootfs_build = None
        native_build = None
        if not args.verify_only:
            downloads = ensure_downloads(args.downloads_dir, force=args.force_download)
            manifest["inputs"] = {
                "ubuntu_base": downloads["ubuntu"],
                "node": downloads["node"],
                "termux_debs": termux_deb_info(),
            }
            rootfs_build = build_rootfs(
                Path(downloads["ubuntu"]["path"]),
                Path(downloads["node"]["path"]),
                output_path,
            )
            manifest["rootfs_build"] = rootfs_build
            if not args.skip_native:
                native_build = build_native_libs(native_dir)
                manifest["native_build"] = native_build

        rootfs_verify = verify_rootfs(output_path)
        manifest["rootfs"] = rootfs_verify
        if not args.skip_native:
            manifest["native_libs"] = verify_native_libs(
                native_dir, compare_sources=not args.verify_only
            )
        manifest["elapsed_seconds"] = round(time.time() - started, 2)

        manifest_path.parent.mkdir(parents=True, exist_ok=True)
        tmp_manifest = manifest_path.with_name(manifest_path.name + ".tmp-%d" % os.getpid())
        tmp_manifest.write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        os.replace(tmp_manifest, manifest_path)

        print_summary(manifest)
        print("elapsed : %.2fs" % manifest["elapsed_seconds"])
        return 0
    except Exception as exc:
        print("BUILD/VERIFY FAILED: %s: %s" % (type(exc).__name__, exc), file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
