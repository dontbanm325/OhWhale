package com.whalelife.whalechat;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipException;
import java.util.zip.ZipFile;

/**
 * Installs a user supplied plugin ZIP into filesDir/whalelife/app/plugins/&lt;id&gt;.
 *
 * Safety: the archive is inspected before extraction; absolute paths, traversal,
 * duplicate entries, oversized entries and archives expanding beyond 200 MB are
 * rejected. Only regular files/directories are created. When replacing an
 * existing plugin its data/ directory is preserved and the old plugin is kept as
 * a backup until the replacement succeeded.
 */
public final class PluginInstaller {
    public static final long MAX_ENTRY_BYTES = 64L * 1024L * 1024L;
    public static final long MAX_TOTAL_BYTES = 200L * 1024L * 1024L;
    public static final int MAX_ENTRIES = 10000;
    private static final int MAX_YAML_BYTES = 64 * 1024;
    private static final Pattern ID_PATTERN = Pattern.compile("[a-z0-9][a-z0-9_-]*");

    public static final class Result {
        public boolean ok;
        public String id = "";
        public String version = "";
        public String error = "";
        public boolean updated;
        public boolean restartRequired;
    }

    private static final class PluginFailure extends Exception {
        PluginFailure(String message) {
            super(message);
        }
    }

    private PluginInstaller() {
    }

    /** Installs the plugin zip. Never throws; all failures are returned in {@link Result#error}. */
    public static Result install(File zipFile, File pluginsDir, File tmpRoot) {
        synchronized (PluginInstaller.class) {
            try {
                return installInternal(zipFile, pluginsDir, tmpRoot);
            } catch (PluginFailure f) {
                return failure(f.getMessage());
            } catch (ZipExtractor.SecurityException s) {
                return failure("插件包校验失败：" + s.getMessage());
            } catch (ZipException z) {
                return failure("所选文件不是有效的 ZIP 插件包");
            } catch (Throwable t) {
                String m = t.getMessage();
                return failure("安装插件失败：" + (m == null || m.length() == 0
                        ? t.getClass().getSimpleName() : m));
            }
        }
    }

    private static Result failure(String message) {
        Result r = new Result();
        r.ok = false;
        r.error = message == null ? "安装插件失败" : message;
        return r;
    }

    private static Result installInternal(File zipFile, File pluginsDir, File tmpRoot) throws Exception {
        if (pluginsDir == null || !pluginsDir.isDirectory()) {
            throw new PluginFailure("内置运行时尚未就绪，暂时无法安装插件，请等待 WhaleLife 启动完成后再试");
        }
        if (zipFile == null || !zipFile.isFile()) {
            throw new PluginFailure("未找到所选的插件包文件");
        }
        if (tmpRoot == null) throw new PluginFailure("无法创建插件安装临时目录");
        if (!tmpRoot.isDirectory() && !tmpRoot.mkdirs() && !tmpRoot.isDirectory()) {
            throw new PluginFailure("无法创建插件安装临时目录");
        }

        List<ZipExtractor.EntryInfo> entries =
                ZipExtractor.inspect(zipFile, MAX_ENTRY_BYTES, MAX_TOTAL_BYTES, MAX_ENTRIES);
        Map<String, ZipExtractor.EntryInfo> files = new HashMap<String, ZipExtractor.EntryInfo>();
        for (ZipExtractor.EntryInfo info : entries) {
            if (!info.directory) files.put(info.cleanName, info);
        }

        // ---- Locate the plugin root inside the archive ----
        String prefix;
        if (files.containsKey("plugin.yaml") && files.containsKey("index.ts")) {
            prefix = "";
        } else {
            String dir = null;
            for (String path : files.keySet()) {
                if (!path.endsWith("/plugin.yaml")) continue;
                String candidate = path.substring(0, path.length() - "/plugin.yaml".length());
                if (candidate.length() == 0 || candidate.indexOf('/') >= 0) continue;
                if (!files.containsKey(candidate + "/index.ts")) continue;
                if (dir == null) {
                    dir = candidate;
                } else if (!dir.equals(candidate)) {
                    throw new PluginFailure("插件包中包含多个插件（发现多个 plugin.yaml），请一次只安装一个插件");
                }
            }
            if (dir == null) {
                throw new PluginFailure("无法识别插件根目录：需要 zip 根目录或唯一顶层目录下同时存在 plugin.yaml 与 index.ts");
            }
            for (String path : files.keySet()) {
                if (!path.startsWith(dir + "/")) {
                    throw new PluginFailure("插件包结构不正确：除 " + dir + "/ 外还包含其它文件（" + path + "）");
                }
            }
            prefix = dir + "/";
        }
        if (!files.containsKey(prefix + "plugin.yaml")) {
            throw new PluginFailure("插件包缺少 plugin.yaml");
        }
        if (!files.containsKey(prefix + "index.ts")) {
            throw new PluginFailure("插件包缺少 index.ts（插件入口文件）");
        }

        // ---- Parse and validate plugin.yaml ----
        String yamlText = readZipText(zipFile, prefix + "plugin.yaml", MAX_YAML_BYTES);
        Map<String, String> meta = parseSimpleYaml(yamlText);
        String id = trimToNull(meta.get("id"));
        String name = trimToNull(meta.get("name"));
        String version = trimToNull(meta.get("version"));
        if (id == null) throw new PluginFailure("plugin.yaml 缺少 id");
        if (id.length() > 64 || !ID_PATTERN.matcher(id).matches()) {
            throw new PluginFailure("plugin.yaml 的 id 不合法：只能使用小写字母、数字、下划线和连字符，且以字母或数字开头");
        }
        if (name == null) throw new PluginFailure("plugin.yaml 缺少 name");
        if (version == null) throw new PluginFailure("plugin.yaml 缺少 version");
        if (name.length() > 200) throw new PluginFailure("plugin.yaml 的 name 过长");
        if (version.length() > 64) throw new PluginFailure("plugin.yaml 的 version 过长");

        File target = new File(pluginsDir, id);
        if (target.exists() && !target.isDirectory()) {
            throw new PluginFailure("插件目录位置被同名文件占用：" + id);
        }
        long stamp = System.currentTimeMillis();
        File staging = new File(tmpRoot, "plugin-stage-" + stamp);
        File backupRoot = new File(tmpRoot, "plugin-backup-" + stamp);
        ZipExtractor.deleteRecursively(staging);
        ZipExtractor.deleteRecursively(backupRoot);
        if (!staging.mkdirs()) throw new PluginFailure("无法创建插件解压临时目录");
        boolean success = false;
        try {
            ZipExtractor.extract(zipFile, staging, MAX_ENTRY_BYTES, MAX_TOTAL_BYTES, MAX_ENTRIES,
                    prefix, null, null);
            if (!new File(staging, "index.ts").isFile()) {
                throw new PluginFailure("解压后的插件缺少 index.ts");
            }
            Result r = new Result();
            r.ok = true;
            r.id = id;
            r.version = version;
            boolean existing = target.isDirectory();
            if (existing) {
                if (!backupRoot.mkdirs() && !backupRoot.isDirectory()) {
                    throw new PluginFailure("无法创建插件备份目录");
                }
                File old = new File(backupRoot, id);
                if (!target.renameTo(old)) {
                    ZipExtractor.copyDir(target, old);
                    ZipExtractor.deleteRecursively(target);
                }
                try {
                    if (!staging.renameTo(target)) {
                        ZipExtractor.copyDir(staging, target);
                        ZipExtractor.deleteRecursively(staging);
                    }
                    File oldData = new File(old, "data");
                    if (oldData.isDirectory()) {
                        File newData = new File(target, "data");
                        ZipExtractor.deleteRecursively(newData);
                        ZipExtractor.copyDir(oldData, newData);
                    }
                } catch (Exception replaceError) {
                    ZipExtractor.deleteRecursively(target);
                    if (old.exists()) {
                        if (!old.renameTo(target)) ZipExtractor.copyDir(old, target);
                    }
                    throw new PluginFailure("替换已有插件失败，已恢复原插件："
                            + (replaceError.getMessage() == null
                            ? replaceError.getClass().getSimpleName() : replaceError.getMessage()));
                }
                r.updated = true;
                r.restartRequired = false;
            } else {
                try {
                    if (!staging.renameTo(target)) {
                        ZipExtractor.copyDir(staging, target);
                        ZipExtractor.deleteRecursively(staging);
                    }
                } catch (Exception addError) {
                    ZipExtractor.deleteRecursively(target);
                    throw new PluginFailure("写入插件目录失败："
                            + (addError.getMessage() == null
                            ? addError.getClass().getSimpleName() : addError.getMessage()));
                }
                r.updated = false;
                r.restartRequired = true;
            }
            success = true;
            return r;
        } finally {
            ZipExtractor.deleteRecursively(staging);
            if (success) ZipExtractor.deleteRecursively(backupRoot);
            else ZipExtractor.deleteRecursively(backupRoot);
        }
    }

    private static String trimToNull(String s) {
        if (s == null) return null;
        String t = s.trim();
        return t.length() == 0 ? null : t;
    }

    private static String readZipText(File zipFile, String entryName, int maxBytes) throws Exception {
        ZipFile zip = null;
        InputStream in = null;
        try {
            zip = new ZipFile(zipFile);
            ZipEntry entry = zip.getEntry(entryName);
            if (entry == null) throw new PluginFailure("插件包缺少 " + entryName);
            in = zip.getInputStream(entry);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8 * 1024];
            int n;
            while ((n = in.read(buf)) != -1) {
                if (out.size() + n > maxBytes) {
                    throw new PluginFailure("plugin.yaml 过大（上限 " + maxBytes + " 字节）");
                }
                out.write(buf, 0, n);
            }
            return new String(out.toByteArray(), "UTF-8");
        } finally {
            if (in != null) try { in.close(); } catch (IOException ignored) {}
            if (zip != null) try { zip.close(); } catch (IOException ignored) {}
        }
    }

    /**
     * Minimal YAML top-level key reader: supports single/double quoted values and
     * trailing comments. Nested (indented) keys are ignored.
     */
    static Map<String, String> parseSimpleYaml(String text) {
        Map<String, String> out = new HashMap<String, String>();
        if (text == null) return out;
        if (text.length() > 0 && text.charAt(0) == '\uFEFF') text = text.substring(1);
        String[] lines = text.split("\r?\n", -1);
        for (String line : lines) {
            if (line == null || line.length() == 0) continue;
            char first = line.charAt(0);
            if (first == ' ' || first == '\t') continue; // nested value, not a top-level key
            StringBuilder sb = new StringBuilder();
            char quote = 0;
            for (int i = 0; i < line.length(); i++) {
                char c = line.charAt(i);
                if (quote != 0) {
                    if (c == '\\' && quote == '"' && i + 1 < line.length()) {
                        sb.append(c);
                        i++;
                        sb.append(line.charAt(i));
                        continue;
                    }
                    if (c == quote) quote = 0;
                    sb.append(c);
                } else if (c == '"' || c == '\'') {
                    quote = c;
                    sb.append(c);
                } else if (c == '#' && (i == 0 || line.charAt(i - 1) == ' ' || line.charAt(i - 1) == '\t')) {
                    break; // inline comment
                } else {
                    sb.append(c);
                }
            }
            String clean = sb.toString().trim();
            if (clean.length() == 0) continue;
            int colon = clean.indexOf(':');
            if (colon <= 0) continue;
            String key = clean.substring(0, colon).trim();
            String value = clean.substring(colon + 1).trim();
            if (key.length() == 0) continue;
            if (value.length() > 0) {
                char q1 = value.charAt(0);
                if (q1 == '"' || q1 == '\'') {
                    if (value.length() < 2 || value.charAt(value.length() - 1) != q1) {
                        continue; // malformed: opening quote without a closing quote
                    }
                    value = value.substring(1, value.length() - 1);
                    if (q1 == '"') {
                        value = value.replace("\\\"", "\"").replace("\\\\", "\\");
                    } else {
                        value = value.replace("''", "'");
                    }
                }
            }
            if (!out.containsKey(key)) out.put(key, value);
        }
        return out;
    }
}
