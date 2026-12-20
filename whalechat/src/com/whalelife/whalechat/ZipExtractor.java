package com.whalelife.whalechat;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.zip.ZipEntry;
import java.util.zip.ZipException;
import java.util.zip.ZipFile;

/**
 * Safe ZIP inspection/extraction shared by the bundled WhaleLife app installer
 * and the user plugin installer. Every entry name is normalized and validated;
 * absolute paths, drive letters, ".." traversal, duplicate entries, oversized
 * entries and oversized total extraction are rejected BEFORE anything is
 * written. Only regular files and directories are ever created (no symlinks).
 */
public final class ZipExtractor {
    public interface Progress {
        void onProgress(long done, long total, String entryName);
    }

    public interface Abort {
        boolean isAborted();
    }

    /** Unchecked cancellation signal thrown when {@link Abort#isAborted()} is true. */
    public static final class AbortSignal extends RuntimeException {
        public AbortSignal() {
            super("aborted");
        }
    }

    /** Security validation failure (bad path, oversized entry, zip bomb guard). */
    public static final class SecurityException extends IOException {
        public SecurityException(String message) {
            super(message);
        }
    }

    public static final class EntryInfo {
        public ZipEntry entry;
        public String cleanName;
        public boolean directory;
        public long declaredSize;
    }

    private ZipExtractor() {
    }

    /** Validates and normalizes a ZIP entry path. Returns "" for the archive root. */
    static String sanitizeName(String raw) throws IOException {
        if (raw == null) throw new SecurityException("ZIP 条目缺少文件名");
        String name = raw.replace('\\', '/');
        if (name.indexOf('\0') >= 0) throw new SecurityException("ZIP 条目名称包含非法字符");
        while (name.startsWith("./")) name = name.substring(2);
        if (name.startsWith("/")) throw new SecurityException("ZIP 包含绝对路径条目：" + raw);
        if (name.length() > 4096) throw new SecurityException("ZIP 条目路径过长");
        if (name.length() >= 2 && name.charAt(1) == ':') {
            throw new SecurityException("ZIP 包含带盘符的路径：" + raw);
        }
        String[] parts = name.split("/");
        StringBuilder sb = new StringBuilder();
        for (String p : parts) {
            if (p.length() == 0 || p.equals(".")) continue;
            if (p.equals("..")) throw new SecurityException("ZIP 包含路径穿越条目：" + raw);
            if (sb.length() > 0) sb.append('/');
            sb.append(p);
        }
        return sb.toString();
    }

    private static boolean isIgnoredMetadata(String clean) {
        if (clean.equals("__MACOSX") || clean.startsWith("__MACOSX/")) return true;
        int slash = clean.lastIndexOf('/');
        String base = slash >= 0 ? clean.substring(slash + 1) : clean;
        return base.equals(".DS_Store") || base.equals("Thumbs.db");
    }

    public static String formatLimit(long bytes) {
        if (bytes >= 1024L * 1024L * 1024L) {
            return (bytes / (1024L * 1024L * 1024L)) + " GB";
        }
        if (bytes >= 1024L * 1024L) return (bytes / (1024L * 1024L)) + " MB";
        return (bytes / 1024L) + " KB";
    }

    /**
     * Reads the central directory and validates every entry. Nothing is written
     * to disk here.
     */
    public static List<EntryInfo> inspect(File zipFile, long maxEntry, long maxTotal, int maxEntries)
            throws IOException {
        List<EntryInfo> list = new ArrayList<EntryInfo>();
        ZipFile zip = null;
        try {
            zip = new ZipFile(zipFile);
            Set<String> seen = new HashSet<String>();
            long declaredTotal = 0L;
            Enumeration<? extends ZipEntry> en = zip.entries();
            while (en.hasMoreElements()) {
                ZipEntry entry = en.nextElement();
                String raw = entry.getName();
                String clean = sanitizeName(raw);
                if (clean.length() == 0) continue;
                if (isIgnoredMetadata(clean)) continue;
                boolean directory = entry.isDirectory() || raw.endsWith("/");
                if (!directory) {
                    long size = entry.getSize();
                    if (size > maxEntry) {
                        throw new SecurityException("压缩包内单个文件超过上限（"
                                + formatLimit(maxEntry) + "）：" + clean);
                    }
                    if (size > 0) {
                        declaredTotal += size;
                        if (declaredTotal > maxTotal) {
                            throw new SecurityException("压缩包解压后大小超过上限（"
                                    + formatLimit(maxTotal) + "），已拒绝安装");
                        }
                    }
                } else if (entry.getSize() > 0) {
                    throw new SecurityException("压缩包内目录条目异常：" + clean);
                }
                if (!seen.add(clean)) {
                    throw new SecurityException("压缩包包含重复条目：" + clean);
                }
                if (list.size() >= maxEntries) {
                    throw new SecurityException("压缩包条目数量超过上限（" + maxEntries + "）");
                }
                EntryInfo info = new EntryInfo();
                info.entry = entry;
                info.cleanName = clean;
                info.directory = directory;
                info.declaredSize = directory ? 0L : entry.getSize();
                list.add(info);
            }
            if (list.isEmpty()) throw new SecurityException("压缩包是空的");
            return list;
        } finally {
            if (zip != null) {
                try {
                    zip.close();
                } catch (IOException ignored) {
                }
            }
        }
    }

    /**
     * Extracts a ZIP safely into {@code destDir}. When {@code stripPrefix} is
     * non-empty only entries under that prefix are extracted and the prefix is
     * removed from their destination path.
     */
    public static long extract(File zipFile, File destDir, long maxEntry, long maxTotal, int maxEntries,
                               String stripPrefix, Progress progress, Abort abort) throws IOException {
        String prefix = stripPrefix == null ? "" : stripPrefix;
        List<EntryInfo> infos = inspect(zipFile, maxEntry, maxTotal, maxEntries);
        File root = destDir.getCanonicalFile();
        if (!root.isDirectory() && !root.mkdirs() && !root.isDirectory()) {
            throw new IOException("无法创建解压目录：" + root.getPath());
        }
        String rootPath = root.getPath();
        String rootPrefix = rootPath.endsWith(File.separator) ? rootPath : rootPath + File.separator;

        long declaredTotal = 0L;
        for (EntryInfo info : infos) {
            if (!info.directory && info.declaredSize > 0) declaredTotal += info.declaredSize;
        }
        long actualTotal = 0L;
        long lastReport = 0L;
        byte[] buffer = new byte[128 * 1024];
        ZipFile zip = null;
        try {
            zip = new ZipFile(zipFile);
            for (EntryInfo info : infos) {
                if (abort != null && abort.isAborted()) throw new AbortSignal();
                String rel = info.cleanName;
                if (prefix.length() > 0) {
                    if (!rel.startsWith(prefix)) continue;
                    rel = rel.substring(prefix.length());
                }
                if (rel.length() == 0) continue;
                File target = new File(root, rel);
                File parent = target.getParentFile();
                if (parent == null) throw new SecurityException("无效的 ZIP 条目路径：" + info.cleanName);
                String canonicalParent = parent.getCanonicalPath();
                if (!canonicalParent.equals(rootPath) && !canonicalParent.startsWith(rootPrefix)) {
                    throw new SecurityException("拒绝越界路径（符号链接指向解压目录之外）：" + info.cleanName);
                }
                if (!parent.isDirectory()) {
                    if (parent.exists()) deleteRecursively(parent);
                    if (!parent.mkdirs() && !parent.isDirectory()) {
                        throw new IOException("无法创建目录：" + info.cleanName);
                    }
                }
                if (info.directory) {
                    if (!target.isDirectory()) {
                        if (target.exists()) deleteRecursively(target);
                        if (!target.mkdirs() && !target.isDirectory()) {
                            throw new IOException("无法创建目录：" + info.cleanName);
                        }
                    }
                    continue;
                }
                if (target.exists()) {
                    // Do not follow an existing symlink: remove the entry first.
                    deleteRecursively(target);
                }
                ZipEntry ze = zip.getEntry(info.entry.getName());
                if (ze == null) throw new IOException("ZIP 条目丢失：" + info.cleanName);
                InputStream in = zip.getInputStream(ze);
                OutputStream out = new FileOutputStream(target);
                long written = 0L;
                try {
                    while (true) {
                        if (abort != null && abort.isAborted()) throw new AbortSignal();
                        int got = in.read(buffer);
                        if (got < 0) break;
                        if (got == 0) continue;
                        written += got;
                        if (written > maxEntry) {
                            throw new SecurityException("压缩包内单个文件实际解压超过上限（"
                                    + formatLimit(maxEntry) + "）：" + info.cleanName);
                        }
                        actualTotal += got;
                        if (actualTotal > maxTotal) {
                            throw new SecurityException("压缩包实际解压大小超过上限（"
                                    + formatLimit(maxTotal) + "），已中止");
                        }
                        out.write(buffer, 0, got);
                        long now = System.currentTimeMillis();
                        if (progress != null && now - lastReport >= 120L) {
                            lastReport = now;
                            progress.onProgress(actualTotal, declaredTotal, info.cleanName);
                        }
                    }
                    out.flush();
                } finally {
                    try {
                        in.close();
                    } catch (IOException ignored) {
                    }
                    try {
                        out.close();
                    } catch (IOException ignored) {
                    }
                }
                if (info.declaredSize >= 0 && written != info.declaredSize) {
                    throw new SecurityException("ZIP 条目大小与声明不符（可能已损坏）：" + info.cleanName);
                }
            }
        } catch (ZipException z) {
            throw new IOException("不是有效的 ZIP 压缩包：" + z.getMessage());
        } finally {
            if (zip != null) {
                try {
                    zip.close();
                } catch (IOException ignored) {
                }
            }
        }
        if (progress != null) progress.onProgress(actualTotal, declaredTotal, "");
        return actualTotal;
    }

    static void deleteRecursively(File file) {
        if (file == null) return;
        if (file.delete()) return;
        if (!file.exists()) return;
        File[] children = file.listFiles();
        if (children != null) {
            for (File child : children) deleteRecursively(child);
        }
        file.delete();
    }

    static void copyDir(File src, File dst) throws IOException {
        if (!src.isDirectory()) throw new IOException("不是目录：" + src);
        if (!dst.isDirectory() && !dst.mkdirs() && !dst.isDirectory()) {
            throw new IOException("无法创建目录：" + dst);
        }
        File[] kids = src.listFiles();
        if (kids == null) return;
        for (File kid : kids) {
            File target = new File(dst, kid.getName());
            if (kid.isDirectory()) {
                copyDir(kid, target);
            } else {
                copyFile(kid, target);
            }
        }
    }

    static void copyFile(File src, File dst) throws IOException {
        File parent = dst.getParentFile();
        if (parent != null && !parent.isDirectory()) {
            if (!parent.mkdirs() && !parent.isDirectory()) throw new IOException("无法创建目录：" + parent);
        }
        InputStream in = null;
        OutputStream out = null;
        try {
            in = new FileInputStream(src);
            out = new FileOutputStream(dst);
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
            out.flush();
        } finally {
            if (in != null) try { in.close(); } catch (IOException ignored) {}
            if (out != null) try { out.close(); } catch (IOException ignored) {}
        }
    }

    static void moveOrCopy(File src, File dst) throws IOException {
        File parent = dst.getParentFile();
        if (parent != null && !parent.isDirectory()) parent.mkdirs();
        if (src.renameTo(dst)) return;
        if (dst.exists()) deleteRecursively(dst);
        if (src.isDirectory()) {
            copyDir(src, dst);
            deleteRecursively(src);
        } else {
            copyFile(src, dst);
            deleteRecursively(src);
        }
    }
}
