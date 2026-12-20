package com.whalelife.whalechat;

import android.system.Os;

import java.io.BufferedInputStream;
import java.io.EOFException;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.reflect.Method;
import java.nio.charset.Charset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.zip.GZIPInputStream;

/**
 * Pure-Java streaming tar(.gz) extractor used to unpack the bundled Ubuntu rootfs.
 *
 * Supported: ustar prefix, PAX extended headers ('x' per-file, 'g' global),
 * GNU long name / long link ('L' / 'K'), base-256 sizes, directories, regular
 * files, symlinks, hardlinks and permission bits. Device nodes, fifos and
 * unknown entry types are skipped. Entry paths are validated against traversal
 * ("..", absolute paths, drive letters, symlinked parents escaping the root).
 */
public final class TarExtractor {
    public interface Progress {
        void onProgress(long bytesRead, long totalBytes, String entryName);
    }

    public interface Abort {
        boolean isAborted();
    }

    /** Thrown when {@link Abort#isAborted()} reports that extraction was superseded. */
    public static final class AbortedException extends IOException {
        public AbortedException() {
            super("aborted");
        }
    }

    public static final class Result {
        public int files;
        public int directories;
        public int symlinks;
        public int hardlinks;
        public int skipped;
    }

    private static final int BLOCK = 512;
    private static final Charset UTF8 = Charset.forName("UTF-8");
    private static final long MAX_META = 1024L * 1024L;
    private static final long MAX_ENTRY_SIZE = 2L * 1024L * 1024L * 1024L;
    private static final int MAX_ENTRIES = 600000;

    private TarExtractor() {
    }

    public static Result extractTarGz(InputStream raw, long totalCompressedBytes, File destDir,
                                      Progress progress, Abort abort) throws IOException {
        BufferedInputStream buffered = raw instanceof BufferedInputStream
                ? (BufferedInputStream) raw : new BufferedInputStream(raw, 128 * 1024);
        CountingInputStream counter = new CountingInputStream(buffered);
        GZIPInputStream gzip = new GZIPInputStream(counter, 128 * 1024);
        return extract(gzip, counter, totalCompressedBytes, destDir, progress, abort);
    }

    private static Result extract(InputStream in, CountingInputStream counter, long totalCompressedBytes,
                                  File destDir, Progress progress, Abort abort) throws IOException {
        Result result = new Result();
        File root = destDir.getCanonicalFile();
        if (!root.isDirectory() && !root.mkdirs()) {
            throw new IOException("无法创建解压目录：" + root.getPath());
        }
        String rootPath = root.getPath();
        String rootPrefix = rootPath.endsWith(File.separator) ? rootPath : rootPath + File.separator;

        byte[] header = new byte[BLOCK];
        byte[] buffer = new byte[128 * 1024];
        byte[] scratch = new byte[8 * 1024];
        Map<String, String> globalPax = new HashMap<String, String>();
        Map<String, String> nextPax = null;
        String gnuLongName = null;
        String gnuLongLink = null;
        List<File> dirModePaths = new ArrayList<File>();
        List<Integer> dirModeValues = new ArrayList<Integer>();
        int entryCount = 0;
        long lastReport = 0L;

        while (true) {
            if (isAborted(abort)) throw new AbortedException();
            int n = readFully(in, header, 0, BLOCK);
            if (n == 0) break;
            if (n < BLOCK) throw new IOException("tar 数据不完整：头部被截断");
            if (isZeroBlock(header)) break;

            long storedChecksum = parseNumeric(header, 148, 8);
            long unsignedSum = 0;
            long signedSum = 0;
            for (int i = 0; i < BLOCK; i++) {
                int b;
                if (i >= 148 && i < 156) {
                    b = 32;
                } else {
                    b = header[i] & 0xff;
                }
                unsignedSum += b;
                signedSum += (i >= 148 && i < 156) ? 32 : header[i];
            }
            if (storedChecksum != unsignedSum && storedChecksum != signedSum) {
                throw new IOException("tar 头部校验失败，压缩包可能已损坏");
            }

            char type = (char) (header[156] & 0xff);
            if (type == 0) type = '0';
            long size = parseNumeric(header, 124, 12);
            if (size < 0) throw new IOException("tar 条目大小无效");
            int mode = (int) (parseNumeric(header, 100, 8) & 07777);
            String ustarName = cString(header, 0, 100);
            String prefix = "";
            if (header[257] == 'u' && header[258] == 's' && header[259] == 't'
                    && header[260] == 'a' && header[261] == 'r') {
                prefix = cString(header, 345, 155);
            }
            String name = (prefix.length() > 0 && ustarName.length() > 0)
                    ? (prefix + "/" + ustarName) : ustarName;
            String linkName = cString(header, 157, 100);

            // Metadata headers do not describe files themselves.
            if (type == 'x' || type == 'g') {
                if (size > MAX_META) throw new IOException("tar 扩展头过大");
                byte[] data = new byte[(int) size];
                readFully(in, data, 0, data.length);
                skipPadding(in, size, scratch);
                Map<String, String> pax = parsePax(data);
                if (type == 'x') {
                    nextPax = pax;
                } else {
                    globalPax.putAll(pax);
                }
                continue;
            }
            if (type == 'L' || type == 'K') {
                if (size > 65536) throw new IOException("tar 长路径头过大");
                byte[] data = new byte[(int) size];
                readFully(in, data, 0, data.length);
                skipPadding(in, size, scratch);
                String value = new String(data, UTF8);
                int zero = value.indexOf('\0');
                if (zero >= 0) value = value.substring(0, zero);
                if (type == 'L') {
                    gnuLongName = value;
                } else {
                    gnuLongLink = value;
                }
                continue;
            }

            Map<String, String> pax = new HashMap<String, String>(globalPax);
            if (nextPax != null) {
                pax.putAll(nextPax);
                nextPax = null;
            }
            if (pax.containsKey("path")) {
                name = pax.get("path");
            } else if (gnuLongName != null) {
                name = gnuLongName;
            }
            if (pax.containsKey("linkpath")) {
                linkName = pax.get("linkpath");
            } else if (gnuLongLink != null) {
                linkName = gnuLongLink;
            }
            if (pax.containsKey("size")) {
                try {
                    size = Long.parseLong(pax.get("size"));
                } catch (NumberFormatException ignored) {
                    // keep the ustar size
                }
            }
            if (size < 0) throw new IOException("tar 条目大小无效");
            gnuLongName = null;
            gnuLongLink = null;

            entryCount++;
            if (entryCount > MAX_ENTRIES) throw new IOException("tar 条目数量超过上限，压缩包可能异常");

            String clean = sanitize(name);
            String display = clean.length() > 0 ? clean : name;
            if (size > MAX_ENTRY_SIZE) throw new IOException("tar 条目过大：" + display);
            if (clean.length() == 0) {
                skipEntryData(in, size, scratch);
                continue;
            }

            if (type == '5') {
                File dir = new File(root, clean);
                ensureParentInside(root, dir, rootPrefix, clean);
                ensureNoSymlinkParents(root, dir, clean);
                if (isSymbolicLink(dir)) deleteEntry(dir);
                if (!dir.isDirectory()) {
                    if (dir.exists()) deleteRecursively(dir);
                    if (!dir.mkdirs() && !dir.isDirectory()) {
                        throw new IOException("无法创建目录：" + clean);
                    }
                }
                dirModePaths.add(dir);
                dirModeValues.add(Integer.valueOf(mode == 0 ? 0755 : mode));
                skipEntryData(in, size, scratch);
                result.directories++;
            } else if (type == '0' || type == '7') {
                File target = new File(root, clean);
                File parent = target.getParentFile();
                if (parent == null) throw new IOException("无效文件路径：" + clean);
                ensureParentInside(root, target, rootPrefix, clean);
                ensureNoSymlinkParents(root, target, clean);
                if (!parent.isDirectory()) {
                    if (parent.exists()) deleteRecursively(parent);
                    if (!parent.mkdirs() && !parent.isDirectory()) {
                        throw new IOException("无法创建目录：" + clean);
                    }
                }
                deleteEntry(target);
                long remaining = size;
                OutputStream out = new FileOutputStream(target);
                try {
                    while (remaining > 0) {
                        if (isAborted(abort)) throw new AbortedException();
                        int want = (int) Math.min(buffer.length, remaining);
                        int got = in.read(buffer, 0, want);
                        if (got < 0) throw new EOFException("tar 数据被截断：" + clean);
                        out.write(buffer, 0, got);
                        remaining -= got;
                        long now = System.currentTimeMillis();
                        if (progress != null && now - lastReport >= 150L) {
                            lastReport = now;
                            progress.onProgress(counter.getCount(), totalCompressedBytes, clean);
                        }
                    }
                } finally {
                    try {
                        out.close();
                    } catch (IOException ignored) {
                    }
                }
                skipPadding(in, size, scratch);
                chmod(target, mode == 0 ? 0644 : mode, clean);
                result.files++;
            } else if (type == '2') {
                if (linkName == null || linkName.length() == 0) {
                    throw new IOException("符号链接缺少目标：" + clean);
                }
                if (linkName.indexOf('\0') >= 0) {
                    throw new IOException("符号链接目标非法：" + clean);
                }
                File target = new File(root, clean);
                File parent = target.getParentFile();
                if (parent == null) throw new IOException("无效符号链接路径：" + clean);
                ensureParentInside(root, target, rootPrefix, clean);
                ensureNoSymlinkParents(root, target, clean);
                if (!parent.isDirectory()) {
                    if (parent.exists()) deleteRecursively(parent);
                    if (!parent.mkdirs() && !parent.isDirectory()) {
                        throw new IOException("无法创建目录：" + clean);
                    }
                }
                deleteEntry(target);
                if (symlink(linkName, target)) {
                    result.symlinks++;
                } else {
                    result.skipped++;
                }
                skipEntryData(in, size, scratch);
            } else if (type == '1') {
                String linkClean = sanitize(linkName);
                if (linkClean.length() == 0) throw new IOException("硬链接目标无效：" + clean);
                File linkTarget = new File(root, linkClean);
                File linkParent = linkTarget.getParentFile();
                String linkParentPath = linkParent == null ? rootPath : linkParent.getCanonicalPath();
                if (!linkParentPath.equals(rootPath) && !linkParentPath.startsWith(rootPrefix)) {
                    throw new IOException("拒绝越界的硬链接目标：" + linkName);
                }
                if (!linkTarget.isFile()) throw new IOException("硬链接目标不存在：" + linkName);
                if (isSymbolicLink(linkTarget)) throw new IOException("拒绝通过符号链接创建硬链接：" + linkName);
                File target = new File(root, clean);
                File parent = target.getParentFile();
                if (parent == null) throw new IOException("无效硬链接路径：" + clean);
                ensureParentInside(root, target, rootPrefix, clean);
                ensureNoSymlinkParents(root, target, clean);
                if (!parent.isDirectory()) {
                    if (parent.exists()) deleteRecursively(parent);
                    if (!parent.mkdirs() && !parent.isDirectory()) {
                        throw new IOException("无法创建目录：" + clean);
                    }
                }
                deleteEntry(target);
                hardlink(linkTarget, target, clean);
                result.hardlinks++;
                skipEntryData(in, size, scratch);
            } else {
                // Character/block devices, fifos, sparse and unknown types: skip.
                skipEntryData(in, size, scratch);
                result.skipped++;
            }

            long now = System.currentTimeMillis();
            if (progress != null && now - lastReport >= 120L) {
                lastReport = now;
                progress.onProgress(counter.getCount(), totalCompressedBytes, display);
            }
        }

        // Apply directory modes only after every entry exists, so read-only
        // directories from the archive never block their own children.
        for (int i = 0; i < dirModePaths.size(); i++) {
            File dir = dirModePaths.get(i);
            if (dir.isDirectory() && !isSymbolicLink(dir)) {
                chmod(dir, dirModeValues.get(i).intValue(), dir.getName());
            }
        }
        if (progress != null) {
            progress.onProgress(counter.getCount(), totalCompressedBytes, "");
        }
        return result;
    }

    /** Validates and normalizes an archive path. Returns "" for the archive root. */
    static String sanitize(String raw) throws IOException {
        if (raw == null) throw new IOException("条目缺少路径");
        String name = raw.replace('\\', '/');
        if (name.indexOf('\0') >= 0) throw new IOException("条目路径包含非法字符");
        while (name.startsWith("./")) name = name.substring(2);
        if (name.startsWith("/")) throw new IOException("拒绝绝对路径条目：" + raw);
        if (name.length() > 4096) throw new IOException("条目路径过长");
        if (name.length() >= 2 && name.charAt(1) == ':') {
            throw new IOException("拒绝带盘符的条目：" + raw);
        }
        String[] parts = name.split("/");
        StringBuilder sb = new StringBuilder();
        for (String p : parts) {
            if (p.length() == 0 || p.equals(".")) continue;
            if (p.equals("..")) throw new IOException("拒绝路径穿越条目：" + raw);
            if (sb.length() > 0) sb.append('/');
            sb.append(p);
        }
        return sb.toString();
    }

    private static void ensureParentInside(File root, File target, String rootPrefix, String display)
            throws IOException {
        File parent = target.getParentFile();
        if (parent == null) throw new IOException("无效路径：" + display);
        String canonicalParent = parent.getCanonicalPath();
        if (!canonicalParent.equals(root.getPath()) && !canonicalParent.startsWith(rootPrefix)) {
            throw new IOException("拒绝越界路径（符号链接指向解压目录之外）：" + display);
        }
    }

    /**
     * Rejects entries that would be written through an existing symlink. Even a
     * relative symlink that stays inside the destination is refused here so a
     * crafted archive can never redirect host-side writes outside the staging
     * directory (real rootfs archives store files under real directories).
     */
    private static void ensureNoSymlinkParents(File root, File target, String display) throws IOException {
        String rootPrefix = root.getPath() + File.separator;
        String path = target.getPath();
        if (!path.startsWith(rootPrefix)) return;
        String rel = path.substring(rootPrefix.length());
        String[] parts = rel.split(java.util.regex.Pattern.quote(File.separator));
        File cur = root;
        for (int i = 0; i < parts.length - 1; i++) {
            if (parts[i].length() == 0) continue;
            cur = new File(cur, parts[i]);
            if (isSymbolicLink(cur)) {
                throw new IOException("拒绝通过符号链接写入：" + display);
            }
            if (!cur.exists()) break;
            if (!cur.isDirectory()) {
                throw new IOException("路径的父级不是目录：" + display);
            }
        }
    }

    private static boolean isSymbolicLink(File file) {
        try {
            int mode = android.system.Os.lstat(file.getPath()).st_mode;
            return (mode & 0170000) == 0120000;
        } catch (Throwable ignored) {
            // not running on Android (unit tests): try NIO below
        }
        try {
            Class<?> pathClass = Class.forName("java.nio.file.Path");
            Class<?> filesClass = Class.forName("java.nio.file.Files");
            Method m = filesClass.getMethod("isSymbolicLink", pathClass);
            Object result = m.invoke(null, file.toPath());
            return result instanceof Boolean && ((Boolean) result).booleanValue();
        } catch (Throwable t) {
            return false;
        }
    }

    private static void deleteEntry(File target) throws IOException {
        if (target.delete()) return;
        if (!target.exists()) return;
        deleteRecursively(target);
        if (target.exists()) throw new IOException("无法替换已有文件：" + target.getName());
    }

    static void deleteRecursively(File file) {
        if (file == null) return;
        // delete() removes a symlink itself (never follows it) and removes empty directories.
        if (file.delete()) return;
        if (!file.exists()) return;
        File[] children = file.listFiles();
        if (children != null) {
            for (File child : children) deleteRecursively(child);
        }
        file.delete();
    }

    @SuppressWarnings("deprecation")
    private static void chmod(File file, int mode, String display) throws IOException {
        if (mode <= 0) return;
        int bits = mode & 07777;
        try {
            Os.chmod(file.getPath(), bits);
            return;
        } catch (Throwable t) {
            if (isAndroidRuntime()) {
                throw new IOException("设置文件权限失败：" + display + "（" + t.getMessage() + "）");
            }
        }
        // Desktop JVM fallback (unit tests only).
        boolean executable = (bits & 0111) != 0;
        file.setExecutable(executable, false);
        file.setReadable(true, false);
        file.setWritable((bits & 0200) != 0, false);
    }

    private static boolean symlink(String link, File target) throws IOException {
        try {
            Os.symlink(link, target.getPath());
            return true;
        } catch (Throwable t) {
            if (isAndroidRuntime()) {
                throw new IOException("无法创建符号链接 " + target.getName() + "：" + t.getMessage());
            }
        }
        // Desktop JVM fallback (unit tests on Windows need Developer Mode / admin).
        try {
            Class<?> pathClass = Class.forName("java.nio.file.Path");
            Class<?> filesClass = Class.forName("java.nio.file.Files");
            Class<?> attrClass = Class.forName("java.nio.file.attribute.FileAttribute");
            Object emptyAttrs = java.lang.reflect.Array.newInstance(attrClass, 0);
            Method create = filesClass.getMethod("createSymbolicLink", pathClass, pathClass, emptyAttrs.getClass());
            create.invoke(null, target.toPath(), new File(link).toPath(), emptyAttrs);
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    private static void hardlink(File linkTarget, File target, String display) throws IOException {
        try {
            Os.link(linkTarget.getPath(), target.getPath());
            return;
        } catch (Throwable ignored) {
            // Fall back to copying the file contents below.
        }
        InputStream in = null;
        OutputStream out = null;
        try {
            in = new FileInputStream(linkTarget);
            out = new FileOutputStream(target);
            byte[] buf = new byte[128 * 1024];
            int n;
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
            out.flush();
        } catch (IOException e) {
            throw new IOException("无法创建硬链接 " + display + "：" + e.getMessage());
        } finally {
            if (in != null) try { in.close(); } catch (IOException ignored) {}
            if (out != null) try { out.close(); } catch (IOException ignored) {}
        }
    }

    private static boolean isAndroidRuntime() {
        String vm = System.getProperty("java.vm.name", "");
        if (vm == null) return false;
        String lower = vm.toLowerCase(Locale.US);
        return lower.contains("dalvik") || lower.contains("art");
    }

    private static boolean isAborted(Abort abort) {
        return abort != null && abort.isAborted();
    }

    private static void skipEntryData(InputStream in, long size, byte[] scratch) throws IOException {
        long total = size + padding(size);
        skipFully(in, total, scratch);
    }

    private static void skipPadding(InputStream in, long size, byte[] scratch) throws IOException {
        long pad = padding(size);
        if (pad > 0) skipFully(in, pad, scratch);
    }

    private static long padding(long size) {
        long rem = size % BLOCK;
        return rem == 0 ? 0 : (BLOCK - rem);
    }

    private static void skipFully(InputStream in, long count, byte[] scratch) throws IOException {
        long remaining = count;
        while (remaining > 0) {
            int want = (int) Math.min(scratch.length, remaining);
            int got = in.read(scratch, 0, want);
            if (got < 0) throw new EOFException("tar 数据被截断");
            remaining -= got;
        }
    }

    private static int readFully(InputStream in, byte[] buf, int off, int len) throws IOException {
        int total = 0;
        while (total < len) {
            int got = in.read(buf, off + total, len - total);
            if (got < 0) break;
            total += got;
        }
        return total;
    }

    private static boolean isZeroBlock(byte[] block) {
        for (int i = 0; i < block.length; i++) {
            if (block[i] != 0) return false;
        }
        return true;
    }

    private static String cString(byte[] buf, int off, int maxLen) {
        int len = 0;
        while (len < maxLen && buf[off + len] != 0) len++;
        return new String(buf, off, len, UTF8);
    }

    /** Parses octal or GNU base-256 numeric fields. */
    private static long parseNumeric(byte[] buf, int off, int len) throws IOException {
        if ((buf[off] & 0x80) != 0) {
            long value = buf[off] & 0x7f;
            for (int i = 1; i < len; i++) {
                if (value > (Long.MAX_VALUE >> 8)) throw new IOException("tar 数值字段溢出");
                value = (value << 8) | (buf[off + i] & 0xffL);
            }
            return value;
        }
        long value = 0;
        boolean seen = false;
        for (int i = 0; i < len; i++) {
            int c = buf[off + i] & 0xff;
            if (c == 0 || c == ' ') {
                if (seen) break;
                continue;
            }
            if (c < '0' || c > '7') {
                throw new IOException("tar 数值字段格式非法");
            }
            seen = true;
            value = (value << 3) + (c - '0');
        }
        return value;
    }

    private static Map<String, String> parsePax(byte[] data) {
        Map<String, String> out = new HashMap<String, String>();
        int pos = 0;
        int length = data.length;
        while (pos < length) {
            int sp = pos;
            while (sp < length && data[sp] != ' ') sp++;
            if (sp >= length) break;
            int recordLength;
            try {
                recordLength = Integer.parseInt(new String(data, pos, sp - pos, UTF8));
            } catch (NumberFormatException e) {
                break;
            }
            if (recordLength <= 0 || pos + recordLength > length) break;
            int kvStart = sp + 1;
            int recordEnd = pos + recordLength;
            if (recordEnd > kvStart && data[recordEnd - 1] == '\n') recordEnd--;
            int eq = kvStart;
            while (eq < recordEnd && data[eq] != '=') eq++;
            if (eq < recordEnd) {
                String key = new String(data, kvStart, eq - kvStart, UTF8);
                String value = new String(data, eq + 1, recordEnd - (eq + 1), UTF8);
                out.put(key, value);
            }
            pos += recordLength;
        }
        return out;
    }

    private static final class CountingInputStream extends InputStream {
        private final InputStream in;
        private long count;

        CountingInputStream(InputStream in) {
            this.in = in;
        }

        long getCount() {
            return count;
        }

        @Override
        public int read() throws IOException {
            int b = in.read();
            if (b >= 0) count++;
            return b;
        }

        @Override
        public int read(byte[] b, int off, int len) throws IOException {
            int n = in.read(b, off, len);
            if (n > 0) count += n;
            return n;
        }

        @Override
        public void close() throws IOException {
            in.close();
        }
    }
}
