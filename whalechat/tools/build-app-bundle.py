#!/usr/bin/env python3
"""Assemble the WhaleLife application bundle that ships inside the Oh Whale APK.

Base source: submodule/whalelife (upstream WhaleLife + local patches, see patches/README.md).
Plugins: whalechat/plugins/* (own) + submodule/{autonomy,search-engine,surf,bilibili,qqbot}
(upstream plugin submodules).
Output: whalechat/assets/runtime/whalelife-app.zip
The Android runtime manager extracts this ZIP to filesDir/whalelife/app and preserves
config/, memory/, runtime/, logs/ and plugins/*/data across upgrades.
"""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import sys
import time
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BASE = ROOT / "submodule" / "whalelife"
PLUGINS = ROOT / "whalechat" / "plugins"
SUBMODULES = ROOT / "submodule"
PLUGIN_DIRS = (PLUGINS, SUBMODULES)
OUT = ROOT / "whalechat" / "assets" / "runtime" / "whalelife-app.zip"
INFO = ROOT / "whalechat" / "build" / "app-bundle-info.json"
# Upstream plugins that are runtime sub-plugins (WhaleLife loads <id with "/"> from
# plugins/<parent>/sub/<child>): bundle directory name -> real relative destination.
PLUGIN_DEST = {"bilibili": "surf/sub/bilibili"}
EXCLUDE_TOP = {"config", "memory", "runtime", "logs", ".git", ".github", "pr-assets", "architecture", "docker"}
EXCLUDE_ANY = {".DS_Store", "__pycache__", ".git"}


def should_skip(rel: Path) -> bool:
    parts = rel.parts
    if not parts:
        return False
    if parts[0] in EXCLUDE_TOP:
        return True
    if len(parts) == 1 and parts[0] == "OHWHALE-BUNDLE.json":
        # Always regenerate this marker; an old copy shipped inside the base bundle
        # must never shadow the plugins/versions being assembled now.
        return True
    if any(part in EXCLUDE_ANY for part in parts):
        return True
    if len(parts) >= 2 and parts[0] == "plugins" and parts[-1] == "data":
        return True
    # Never ship runtime/plugin state or secrets from a developer workspace.
    if parts[0] == "plugins" and "data" in parts[1:]:
        return True
    return False


def plugin_ids(directory: Path) -> set[str]:
    """Plugin ids that the overlay directory provides (same id replaces the base copy)."""
    ids: set[str] = set()
    if not directory.is_dir():
        return ids
    for plugin_dir in sorted(p for p in directory.iterdir() if p.is_dir()):
        if (plugin_dir / "plugin.yaml").is_file() and (plugin_dir / "index.ts").is_file():
            ids.add(plugin_dir.name)
    return ids


def add_file(zf: zipfile.ZipFile, src: Path, arcname: str, seen: set[str]) -> None:
    arcname = arcname.replace("\\", "/")
    while arcname.startswith("./"):
        arcname = arcname[2:]
    arcname = arcname.lstrip("/")
    if not arcname or arcname.endswith("/") or arcname in seen:
        return
    if any(ord(ch) > 127 for ch in arcname):
        # zipfile writes UTF-8 names with the language flag when needed.
        pass
    info = zipfile.ZipInfo(arcname, date_time=(2026, 12, 18, 0, 0, 0))
    info.compress_type = zipfile.ZIP_DEFLATED
    info.external_attr = (0o100644 & 0xFFFF) << 16
    info.flag_bits |= 0x800  # UTF-8 names
    with src.open("rb") as fh:
        zf.writestr(info, fh.read(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    seen.add(arcname)


def main() -> int:
    if not BASE.is_dir():
        print(f"missing base project: {BASE}", file=sys.stderr)
        return 1
    if not (BASE / "core" / "index.ts").is_file():
        print("base project is not WhaleLife", file=sys.stderr)
        return 1
    OUT.parent.mkdir(parents=True, exist_ok=True)
    temp = OUT.with_suffix(".zip.tmp")
    seen: set[str] = set()
    plugin_infos = []
    overlay_ids: set[str] = set()
    for source_dir in PLUGIN_DIRS:
        overlay_ids |= plugin_ids(source_dir)
    with zipfile.ZipFile(temp, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for dirpath, dirnames, filenames in os.walk(BASE):
            dirnames[:] = sorted(d for d in dirnames if not should_skip(Path(dirpath, d).relative_to(BASE)))
            for name in sorted(filenames):
                src = Path(dirpath) / name
                rel = src.relative_to(BASE)
                if should_skip(rel):
                    continue
                if len(rel.parts) >= 2 and rel.parts[0] == "plugins" and rel.parts[1] in overlay_ids:
                    # Bundled overlay plugins are authoritative; never let the base copy shadow them.
                    continue
                add_file(zf, src, rel.as_posix(), seen)
        plugin_dirs = []
        for source_dir in PLUGIN_DIRS:
            if source_dir.is_dir():
                plugin_dirs.extend(p for p in source_dir.iterdir() if p.is_dir())
        for plugin_dir in sorted(plugin_dirs, key=lambda p: p.name):
                manifest = plugin_dir / "plugin.yaml"
                entry = plugin_dir / "index.ts"
                if not manifest.is_file() or not entry.is_file():
                    continue
                plugin_id = plugin_dir.name
                plugin_version = ""
                for line in manifest.read_text(encoding="utf-8-sig").splitlines():
                    if line.strip().startswith("version:"):
                        plugin_version = line.split(":", 1)[1].strip().strip("'\"")
                        break
                for dirpath, dirnames, filenames in os.walk(plugin_dir):
                    # 保留 node_modules：search-engine / surf / bilibili 的运行时依赖在里面，
                    # 它们在 App 内由 Node 直接 import；只排除运行时数据和 VCS/缓存目录。
                    dirnames[:] = sorted(d for d in dirnames if d not in {"data", ".git", "__pycache__"})
                    for name in sorted(filenames):
                        src = Path(dirpath) / name
                        rel = src.relative_to(plugin_dir)
                        if should_skip(Path("plugins", plugin_id, *rel.parts)):
                            continue
                        dest = PLUGIN_DEST.get(plugin_id, plugin_id)
                        add_file(zf, src, f"plugins/{dest}/{rel.as_posix()}", seen)
                plugin_infos.append({"id": plugin_id, "version": plugin_version})
        deploy_info_path = BASE / "DEPLOY-INFO.json"
        deploy_info = json.loads(deploy_info_path.read_text(encoding="utf-8-sig")) if deploy_info_path.is_file() else {}
        bundle_info = {
            "name": "ohwhale-builtin",
            "schema": 1,
            "builtAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "whalelife": deploy_info.get("whalelife", {}),
            "plugins": plugin_infos,
            "node": ">=24",
        }
        add_file_bytes(zf, "OHWHALE-BUNDLE.json", json.dumps(bundle_info, ensure_ascii=False, indent=2) + "\n", seen)
    temp.replace(OUT)
    data = OUT.read_bytes()
    info = {
        "path": str(OUT.relative_to(ROOT)).replace("\\", "/"),
        "size": len(data),
        "sha256": hashlib.sha256(data).hexdigest(),
        "entries": len(seen),
        "plugins": plugin_infos,
    }
    INFO.parent.mkdir(parents=True, exist_ok=True)
    INFO.write_text(json.dumps(info, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(info, ensure_ascii=False, indent=2))
    return 0


def add_file_bytes(zf: zipfile.ZipFile, arcname: str, data: bytes, seen: set[str]) -> None:
    if arcname in seen:
        return
    info = zipfile.ZipInfo(arcname, date_time=(2026, 12, 18, 0, 0, 0))
    info.compress_type = zipfile.ZIP_DEFLATED
    info.external_attr = (0o100644 & 0xFFFF) << 16
    info.flag_bits |= 0x800
    zf.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    seen.add(arcname)


if __name__ == "__main__":
    raise SystemExit(main())
