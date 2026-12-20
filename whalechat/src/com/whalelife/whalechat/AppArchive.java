package com.whalelife.whalechat;

import org.json.JSONObject;
import org.json.JSONArray;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.Charset;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Installs the bundled WhaleLife application zip into filesDir/whalelife/app
 * and performs smooth upgrades that never clobber user data.
 */
public final class AppArchive {
    public static final String APP_MARKER = ".ohwhale-app-v1";
    public static final String ROOTFS_MARKER = ".ohwhale-rootfs-v1";

    private static final Charset UTF8 = Charset.forName("UTF-8");
    private static final long MAX_ENTRY = 128L * 1024L * 1024L;
    private static final long MAX_TOTAL = 600L * 1024L * 1024L;
    private static final int MAX_ENTRIES = 40000;
    private static final String[] PRESERVED_MISSING_ONLY = {"memory", "runtime", "logs"};
    private static final int CONFIG_PORT = 9270;

    private AppArchive() {
    }

    public static boolean markerMatches(File dir, String markerName, String fingerprint) {
        File marker = new File(dir, markerName);
        if (!marker.isFile()) return false;
        if (fingerprint == null || fingerprint.length() == 0) return true;
        try {
            String text = readText(marker, 1024).trim();
            return text.equals(fingerprint);
        } catch (Throwable t) {
            return false;
        }
    }

    public static void writeMarker(File dir, String markerName, String content) throws IOException {
        if (!dir.isDirectory() && !dir.mkdirs() && !dir.isDirectory()) {
            throw new IOException("无法写入版本标记目录：" + dir.getPath());
        }
        File target = new File(dir, markerName);
        File tmp = new File(dir, markerName + ".tmp");
        OutputStream out = new FileOutputStream(tmp);
        try {
            out.write((content == null ? "v1" : content).getBytes(UTF8));
            out.flush();
        } finally {
            out.close();
        }
        if (target.exists()) ZipExtractor.deleteRecursively(target);
        if (!tmp.renameTo(target)) {
            ZipExtractor.copyFile(tmp, target);
            ZipExtractor.deleteRecursively(tmp);
        }
    }

    /**
     * Extracts the bundled app zip to a staging directory, merges/replaces it
     * into {@code appDir}, ensures config/config.json exists and writes the
     * app marker.
     *
     * Upgrade rules:
     *  - core/, node_modules/, package.json and other program files are replaced;
     *  - memory/, runtime/, logs/ keep existing files, only missing ones are added;
     *  - config/ is updated except config/config.json (kept untouched if it exists);
     *  - plugins/&lt;id&gt;/ that already exists keeps its data/ and any extra local files;
     *    when the bundled plugin.yaml version is strictly newer than the installed one
     *    the bundled code files replace the old code (so app updates can fix built-in
     *    plugins), while a same/newer locally installed version is left untouched.
     *    A missing target plugin directory is extracted as-is.
     */
    public static void installBuiltIn(File zipFile, File appDir, File workDir, String fingerprint,
                                      ZipExtractor.Progress progress, ZipExtractor.Abort abort) throws IOException {
        if (workDir.exists() && !workDir.isDirectory()) ZipExtractor.deleteRecursively(workDir);
        if (!workDir.isDirectory() && !workDir.mkdirs() && !workDir.isDirectory()) {
            throw new IOException("无法创建应用安装工作目录");
        }
        File staging = new File(workDir, "app-staging");
        File backup = new File(workDir, "app-backup");
        ZipExtractor.deleteRecursively(staging);
        ZipExtractor.deleteRecursively(backup);
        if (!staging.mkdirs()) throw new IOException("无法创建应用解压目录");
        try {
            ZipExtractor.extract(zipFile, staging, MAX_ENTRY, MAX_TOTAL, MAX_ENTRIES, "", progress, abort);
            if (abort != null && abort.isAborted()) throw new ZipExtractor.AbortSignal();
            if (!new File(staging, "core/index.ts").isFile()) {
                throw new IOException("内置 WhaleLife 应用包不完整（缺少 core/index.ts）");
            }
            if (!appDir.isDirectory()) {
                if (appDir.exists()) ZipExtractor.deleteRecursively(appDir);
                ZipExtractor.moveOrCopy(staging, appDir);
            } else {
                mergeUpgrade(staging, appDir, backup, abort);
            }
            ensureConfig(appDir);
            writeMarker(appDir, APP_MARKER, fingerprint == null ? "v1" : fingerprint);
        } finally {
            ZipExtractor.deleteRecursively(staging);
            ZipExtractor.deleteRecursively(backup);
        }
    }

    private static void mergeUpgrade(File staging, File appDir, File backup, ZipExtractor.Abort abort)
            throws IOException {
        ZipExtractor.deleteRecursively(backup);
        if (!backup.mkdirs()) throw new IOException("无法创建应用备份目录");
        List<File[]> replaced = new ArrayList<File[]>();
        try {
            // config/: update example and other helper files, never overwrite config.json.
            File srcConfig = new File(staging, "config");
            if (srcConfig.exists()) {
                File dstConfig = new File(appDir, "config");
                if (!dstConfig.isDirectory()) {
                    if (dstConfig.exists()) ZipExtractor.deleteRecursively(dstConfig);
                    ZipExtractor.moveOrCopy(srcConfig, dstConfig);
                } else if (srcConfig.isDirectory()) {
                    mergeConfig(srcConfig, dstConfig, abort, true);
                    ZipExtractor.deleteRecursively(srcConfig);
                }
            }

            // memory/, runtime/, logs/: keep every existing file, only add missing ones.
            for (String keep : PRESERVED_MISSING_ONLY) {
                checkAbort(abort);
                File src = new File(staging, keep);
                if (!src.exists()) continue;
                File dst = new File(appDir, keep);
                if (!dst.exists()) {
                    ZipExtractor.moveOrCopy(src, dst);
                } else if (src.isDirectory() && dst.isDirectory()) {
                    copyMissing(src, dst, abort);
                    ZipExtractor.deleteRecursively(src);
                } else {
                    // Preserve whatever the user already has at this path.
                    ZipExtractor.deleteRecursively(src);
                }
            }

            // plugins/: keep every plugin directory that already exists (user installed
            // or locally updated plugins with their data); only add missing bundled plugins.
            // Each directory containing plugin.yaml is one versioned plugin unit, at any
            // nesting depth (e.g. surf/sub/bilibili), and is merged recursively.
            // Bundled plugins listed in config/removed-plugins.json were uninstalled by
            // the user and must not be extracted again by an app update.
            File srcPlugins = new File(staging, "plugins");
            if (srcPlugins.isDirectory()) {
                File dstPlugins = new File(appDir, "plugins");
                Set<String> removedPluginIds = readRemovedPluginIds(appDir);
                if (dstPlugins.exists() && !dstPlugins.isDirectory()) {
                    ZipExtractor.deleteRecursively(srcPlugins);
                } else {
                    if (!dstPlugins.isDirectory()
                            && !dstPlugins.mkdirs() && !dstPlugins.isDirectory()) {
                        throw new IOException("无法创建插件目录：" + dstPlugins);
                    }
                    File[] children = srcPlugins.listFiles();
                    if (children != null) {
                        for (File child : children) {
                            checkAbort(abort);
                            if (removedPluginIds.contains(child.getName())) {
                                // User uninstalled this bundled plugin; leave any existing
                                // directory untouched and never re-extract it.
                                continue;
                            }
                            File target = new File(dstPlugins, child.getName());
                            if (!target.exists()) {
                                // Missing bundled plugin directory is extracted as-is.
                                ZipExtractor.moveOrCopy(child, target);
                                continue;
                            }
                            if (!child.isDirectory() || !target.isDirectory()) continue;
                            mergePluginUnit(child, target, backup, replaced, abort);
                        }
                    }
                    ZipExtractor.deleteRecursively(srcPlugins);
                }
            }

            // Core program files and dependencies: replace wholesale with backup for rollback.
            File[] rest = staging.listFiles();
            if (rest != null) {
                for (File child : rest) {
                    checkAbort(abort);
                    String name = child.getName();
                    if (name.equals(APP_MARKER)) {
                        ZipExtractor.deleteRecursively(child);
                        continue;
                    }
                    File target = new File(appDir, name);
                    if (target.exists()) {
                        File b = new File(backup, "top-" + name);
                        ZipExtractor.deleteRecursively(b);
                        if (!target.renameTo(b)) {
                            ZipExtractor.copyDir(target, b);
                            ZipExtractor.deleteRecursively(target);
                        }
                        replaced.add(new File[]{target, b});
                    }
                    ZipExtractor.moveOrCopy(child, target);
                }
            }
            // v11.51.0: the bundled liuli-night theme was retired in favour of the
            // built-in Orca skin. Older installs keep obsolete plugin directories
            // during updates (by design for user plugins), so remove this specific
            // bundled theme once all upgrade merges succeeded.
            File retiredLiuliNight = new File(new File(appDir, "plugins"), "liuli-night");
            if (retiredLiuliNight.exists()) {
                ZipExtractor.deleteRecursively(retiredLiuliNight);
            }
            ZipExtractor.deleteRecursively(backup);
        } catch (Exception e) {
            // Roll back replaced core entries.
            for (int i = replaced.size() - 1; i >= 0; i--) {
                File target = replaced.get(i)[0];
                File b = replaced.get(i)[1];
                try {
                    ZipExtractor.deleteRecursively(target);
                    if (b.exists()) ZipExtractor.moveOrCopy(b, target);
                } catch (Throwable ignored) {
                }
            }
            if (e instanceof IOException) throw (IOException) e;
            if (e instanceof RuntimeException) throw (RuntimeException) e;
            throw new IOException("升级内置应用失败：" + e.getMessage());
        }
    }

    /**
     * Updates config/ files. At the top level, an existing config/config.json is
     * kept untouched (user configuration and secrets); every other file
     * (config.example.json etc.) is refreshed from the bundled app.
     */
    private static void mergeConfig(File srcDir, File dstDir, ZipExtractor.Abort abort, boolean topLevel)
            throws IOException {
        File[] kids = srcDir.listFiles();
        if (kids == null) return;
        for (File kid : kids) {
            checkAbort(abort);
            File target = new File(dstDir, kid.getName());
            if (kid.isDirectory()) {
                if (!target.exists()) {
                    ZipExtractor.moveOrCopy(kid, target);
                } else if (target.isDirectory()) {
                    mergeConfig(kid, target, abort, false);
                }
            } else {
                // Keep user's config.json untouched; refresh config.example.json and other files.
                if (topLevel && kid.getName().equals("config.json")) {
                    continue;
                }
                if (target.exists()) ZipExtractor.deleteRecursively(target);
                ZipExtractor.moveOrCopy(kid, target);
            }
        }
    }

    private static void copyMissing(File src, File dst, ZipExtractor.Abort abort) throws IOException {
        File[] kids = src.listFiles();
        if (kids == null) return;
        for (File kid : kids) {
            checkAbort(abort);
            File target = new File(dst, kid.getName());
            if (!target.exists()) {
                ZipExtractor.moveOrCopy(kid, target);
            } else if (kid.isDirectory() && target.isDirectory()) {
                copyMissing(kid, target, abort);
            }
        }
    }

    private static void checkAbort(ZipExtractor.Abort abort) {
        if (abort != null && abort.isAborted()) throw new ZipExtractor.AbortSignal();
    }

    /**
     * Reads config/removed-plugins.json of the installed app:
     * {"version":1,"ids":["minimal-chat"]}. A missing or malformed file is
     * treated as an empty list so upgrades keep working.
     */
    private static Set<String> readRemovedPluginIds(File appDir) {
        Set<String> ids = new HashSet<String>();
        if (appDir == null) return ids;
        File file = new File(new File(appDir, "config"), "removed-plugins.json");
        if (!file.isFile()) return ids;
        try {
            String text = stripBom(readText(file, 1024 * 1024));
            JSONObject root = new JSONObject(text);
            JSONArray list = root.optJSONArray("ids");
            if (list != null) {
                for (int i = 0; i < list.length(); i++) {
                    String id = list.optString(i, "");
                    if (id != null && id.trim().length() > 0) ids.add(id.trim());
                }
            }
        } catch (Throwable ignored) {
            // Malformed file: behave as if no plugins were removed.
        }
        return ids;
    }

    /** Reads the simple top-level version field of a plugin.yaml manifest. */
    private static String readPluginVersion(File pluginDir) {
        File manifest = new File(pluginDir, "plugin.yaml");
        if (!manifest.isFile()) return null;
        try {
            String text = stripBom(readText(manifest, 64 * 1024));
            for (String line : text.split("\\r?\\n", -1)) {
                String trimmed = line.trim();
                if (!trimmed.startsWith("version:")) continue;
                String value = trimmed.substring("version:".length()).trim();
                if (value.length() >= 2
                        && ((value.startsWith("\"") && value.endsWith("\""))
                        || (value.startsWith("'") && value.endsWith("'")))) {
                    value = value.substring(1, value.length() - 1).trim();
                }
                return value.length() == 0 ? null : value;
            }
        } catch (Throwable ignored) {
        }
        return null;
    }

    /** Numeric-aware comparison for versions such as 0.1.0, 0.1.1-rc.1. */
    private static int comparePluginVersions(String left, String right) {
        String a = left == null ? "" : left.trim();
        String b = right == null ? "" : right.trim();
        String[] ap = a.split("[.-]", -1);
        String[] bp = b.split("[.-]", -1);
        int count = Math.max(ap.length, bp.length);
        for (int i = 0; i < count; i++) {
            String x = i < ap.length ? ap[i] : "";
            String y = i < bp.length ? bp[i] : "";
            long xn = numericPart(x);
            long yn = numericPart(y);
            int cmp;
            if (xn >= 0 && yn >= 0) cmp = Long.compare(xn, yn);
            else if (xn >= 0) cmp = 1;
            else if (yn >= 0) cmp = -1;
            else cmp = x.compareToIgnoreCase(y);
            if (cmp != 0) return cmp;
        }
        return 0;
    }

    private static long numericPart(String value) {
        if (value == null || value.length() == 0) return 0;
        for (int i = 0; i < value.length(); i++) {
            if (!Character.isDigit(value.charAt(i))) return -1;
        }
        try {
            return Long.parseLong(value);
        } catch (NumberFormatException ignored) {
            return -1;
        }
    }

    /**
     * Merges one bundled plugin directory (a directory containing plugin.yaml) into
     * the installed copy. Every directory with its own plugin.yaml is a versioned
     * plugin unit, including nested sub-plugins such as surf/sub/bilibili:
     *  - bundled version strictly newer: replace that unit's code files, never
     *    data/ or extra local files;
     *  - same or newer local version: keep that unit's code, but still visit nested
     *    sub-plugins so a newer bundled child can update even when its parent is not;
     *  - missing installed plugin directory: extract the bundled unit as-is.
     */
    private static void mergePluginUnit(File src, File dst, File backup,
                                        List<File[]> replaced, ZipExtractor.Abort abort) throws IOException {
        checkAbort(abort);
        if (!dst.exists()) {
            ZipExtractor.moveOrCopy(src, dst);
            return;
        }
        if (!src.isDirectory() || !dst.isDirectory()) return;
        String bundledVersion = readPluginVersion(src);
        String installedVersion = readPluginVersion(dst);
        if (bundledVersion == null || installedVersion == null) return;
        boolean updateOwnCode = comparePluginVersions(bundledVersion, installedVersion) > 0;
        mergePluginContents(src, dst, updateOwnCode, backup, replaced, abort);
    }

    /**
     * Walks the files of a bundled plugin unit. When replaceOwnFiles is true, its
     * regular files are copied over the installed copy (with rollback backups).
     * Directories containing their own plugin.yaml are always handled as separate
     * plugin units so their versions and data are evaluated independently. A "data"
     * directory is skipped at every depth, and local files missing from the bundle
     * are never deleted.
     */
    private static void mergePluginContents(File src, File dst, boolean replaceOwnFiles,
                                            File backup, List<File[]> replaced,
                                            ZipExtractor.Abort abort) throws IOException {
        File[] children = src.listFiles();
        if (children == null) return;
        for (File child : children) {
            checkAbort(abort);
            String name = child.getName();
            if ("data".equals(name)) continue;
            File target = new File(dst, name);
            if (child.isDirectory()) {
                if (isPluginDirectory(child)) {
                    mergePluginUnit(child, target, backup, replaced, abort);
                    continue;
                }
                if (replaceOwnFiles) {
                    if (target.exists() && !target.isDirectory()) {
                        ZipExtractor.deleteRecursively(target);
                    }
                    if (!target.isDirectory() && !target.mkdirs() && !target.isDirectory()) {
                        throw new IOException("无法创建插件更新目录：" + target);
                    }
                    mergePluginContents(child, target, true, backup, replaced, abort);
                } else {
                    // Parent unit kept as-is; only nested plugin units may still update.
                    mergePluginContents(child, target, false, backup, replaced, abort);
                }
            } else if (replaceOwnFiles) {
                replacePluginFile(child, target, backup, replaced, abort);
            }
        }
    }

    private static boolean isPluginDirectory(File dir) {
        return new File(dir, "plugin.yaml").isFile();
    }

    /** Replaces one plugin file from the bundle and records its previous state for rollback. */
    private static void replacePluginFile(File srcFile, File target, File backup,
                                          List<File[]> replaced, ZipExtractor.Abort abort)
            throws IOException {
        checkAbort(abort);
        File saved;
        if (target.exists()) {
            saved = new File(backup, "plugin-file-" + replaced.size() + "-" + target.getName());
            ZipExtractor.deleteRecursively(saved);
            if (target.isDirectory()) {
                ZipExtractor.copyDir(target, saved);
            } else {
                ZipExtractor.copyFile(target, saved);
            }
            ZipExtractor.deleteRecursively(target);
        } else {
            saved = new File(backup, ".missing-" + replaced.size());
        }
        ZipExtractor.copyFile(srcFile, target);
        replaced.add(new File[]{target, saved});
    }

    /**
     * Creates config/config.json when missing, derived from config.example.json
     * with web.host=127.0.0.1, web.port=9270, web.open_browser_on_start=false.
     * An existing config.json is never modified.
     */
    public static void ensureConfig(File appDir) throws IOException {
        File configDir = new File(appDir, "config");
        if (!configDir.isDirectory() && !configDir.mkdirs() && !configDir.isDirectory()) {
            throw new IOException("无法创建配置目录");
        }
        File config = new File(configDir, "config.json");
        if (config.exists()) return;
        String text = null;
        File example = new File(appDir, "config.example.json");
        if (example.isFile()) {
            try {
                String src = readText(example, 2 * 1024 * 1024);
                text = buildConfig(src);
            } catch (Throwable ignored) {
                text = null;
            }
        }
        if (text == null) text = DEFAULT_CONFIG;
        File tmp = new File(configDir, "config.json.tmp");
        OutputStream out = new FileOutputStream(tmp);
        try {
            out.write(text.getBytes(UTF8));
            out.flush();
        } finally {
            out.close();
        }
        if (config.exists()) ZipExtractor.deleteRecursively(config);
        if (!tmp.renameTo(config)) {
            ZipExtractor.copyFile(tmp, config);
            ZipExtractor.deleteRecursively(tmp);
        }
    }

    private static String buildConfig(String example) {
        String clean = stripBom(example);
        try {
            JSONObject root = new JSONObject(clean);
            JSONObject web = root.optJSONObject("web");
            if (web == null) {
                web = new JSONObject();
                root.put("web", web);
            }
            web.put("host", "127.0.0.1");
            web.put("port", CONFIG_PORT);
            web.put("open_browser_on_start", false);
            if (!web.has("lan_enabled")) web.put("lan_enabled", false);
            return root.toString(2);
        } catch (Throwable parseError) {
            // Minimal text patch for config.example.json variants with comments/trailing commas.
            String s = clean;
            s = s.replaceAll("(\"host\"\\s*:\\s*)\"[^\"]*\"", "$1\"127.0.0.1\"");
            s = s.replaceAll("(\"port\"\\s*:\\s*)\\d+", "$1" + CONFIG_PORT);
            s = s.replaceAll("(\"open_browser_on_start\"\\s*:\\s*)(true|false)", "$1false");
            try {
                JSONObject check = new JSONObject(s);
                JSONObject web = check.optJSONObject("web");
                if (web != null
                        && "127.0.0.1".equals(web.optString("host"))
                        && web.optInt("port", 0) == CONFIG_PORT
                        && !web.optBoolean("open_browser_on_start", true)) {
                    return s;
                }
            } catch (Throwable ignored) {
            }
            return null;
        }
    }

    private static String stripBom(String s) {
        if (s == null) return "";
        if (s.length() > 0 && s.charAt(0) == '\uFEFF') return s.substring(1);
        return s;
    }

    static String readText(File file, long maxBytes) throws IOException {
        FileInputStream in = new FileInputStream(file);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try {
            byte[] buf = new byte[16 * 1024];
            long total = 0;
            int n;
            while ((n = in.read(buf)) != -1) {
                total += n;
                if (total > maxBytes) throw new IOException("文件过大：" + file.getName());
                out.write(buf, 0, n);
            }
        } finally {
            try {
                in.close();
            } catch (IOException ignored) {
            }
        }
        return new String(out.toByteArray(), UTF8);
    }

    private static final String DEFAULT_CONFIG = "{\n"
            + "  \"web\": {\n"
            + "    \"host\": \"127.0.0.1\",\n"
            + "    \"port\": 9270,\n"
            + "    \"open_browser_on_start\": false,\n"
            + "    \"lan_enabled\": false,\n"
            + "    \"password\": \"\"\n"
            + "  },\n"
            + "  \"log\": { \"level\": \"info\", \"keep_days\": 14, \"max_web_lines\": 1000 },\n"
            + "  \"diagnostics\": { \"enabled\": false, \"directory\": \"\" },\n"
            + "  \"providers\": [],\n"
            + "  \"models\": [],\n"
            + "  \"model_bindings\": {\n"
            + "    \"chat\": null,\n"
            + "    \"embedding\": null,\n"
            + "    \"rerank\": null,\n"
            + "    \"image\": null,\n"
            + "    \"stt\": null,\n"
            + "    \"tts\": null\n"
            + "  },\n"
            + "  \"personas\": {\n"
            + "    \"whale\": {\n"
            + "      \"name\": \"鲸鲸\",\n"
            + "      \"file\": \"memory/personas/whale.md\",\n"
            + "      \"model\": null,\n"
            + "      \"permission\": \"ask\"\n"
            + "    }\n"
            + "  },\n"
            + "  \"channels\": { \"web\": { \"persona\": \"whale\", \"permission\": \"full\" } },\n"
            + "  \"memory\": {\n"
            + "    \"root\": \"memory\",\n"
            + "    \"history_enabled\": true,\n"
            + "    \"diary_enabled\": false,\n"
            + "    \"compression_trigger_percent\": 80,\n"
            + "    \"compression_target_percent\": 50,\n"
            + "    \"facts_max_lines\": 100\n"
            + "  }\n"
            + "}\n";
}
