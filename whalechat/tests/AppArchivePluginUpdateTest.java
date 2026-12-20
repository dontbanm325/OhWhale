import com.whalelife.whalechat.AppArchive;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/** Desktop JVM test for bundled-plugin updates and the local-uninstall marker. */
public class AppArchivePluginUpdateTest {
    private static void check(boolean value, String message) {
        if (!value) throw new AssertionError(message);
    }
    private static String read(File file) throws IOException {
        return new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8);
    }
    private static void write(File file, String value) throws IOException {
        File parent = file.getParentFile();
        if (parent != null) parent.mkdirs();
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(value.getBytes(StandardCharsets.UTF_8));
        }
    }
    private static void zipEntry(ZipOutputStream zip, String name, String value) throws IOException {
        zip.putNextEntry(new ZipEntry(name));
        zip.write(value.getBytes(StandardCharsets.UTF_8));
        zip.closeEntry();
    }
    private static void delete(File file) {
        if (file.isDirectory()) {
            File[] kids = file.listFiles();
            if (kids != null) for (File kid : kids) delete(kid);
        }
        file.delete();
    }

    public static void main(String[] args) throws Exception {
        File root = Files.createTempDirectory("apparchive-test-").toFile();
        try {
            File app = new File(root, "app");
            File work = new File(root, "work");
            File zip = new File(root, "bundle.zip");
            write(new File(app, "config/config.json"), "{\"user\":true}\n");
            write(new File(app, "core/index.ts"), "OLD CORE\n");
            write(new File(app, "plugins/minimal-chat/plugin.yaml"), "id: minimal-chat\nversion: 0.1.0\n");
            write(new File(app, "plugins/minimal-chat/index.ts"), "OLD PLUGIN\n");
            write(new File(app, "plugins/minimal-chat/src/plugin.ts"), "OLD PLUGIN SRC\n");
            write(new File(app, "plugins/minimal-chat/data/user.json"), "{\"token\":\"keep\"}\n");
            write(new File(app, "plugins/minimal-chat/extra-local.txt"), "keep extra\n");
            write(new File(app, "plugins/liuli-night/plugin.yaml"), "id: liuli-night\nversion: 0.1.0\n");
            write(new File(app, "plugins/liuli-night/theme/theme.css"), "old liuli theme\n");

            try (ZipOutputStream out = new ZipOutputStream(new FileOutputStream(zip))) {
                zipEntry(out, "core/index.ts", "NEW CORE\n");
                zipEntry(out, "config/config.example.json", "{}\n");
                zipEntry(out, "plugins/minimal-chat/plugin.yaml", "id: minimal-chat\nversion: 0.1.1\n");
                zipEntry(out, "plugins/minimal-chat/index.ts", "NEW PLUGIN\n");
                zipEntry(out, "plugins/minimal-chat/src/plugin.ts", "NEW PLUGIN SRC\n");
                zipEntry(out, "plugins/autonomy/plugin.yaml", "id: autonomy\nversion: 0.6.3\n");
                zipEntry(out, "plugins/autonomy/index.ts", "AUTONOMY\n");
            }

            // Upgrade from bundled 0.1.0 to bundled 0.1.1: code updates, data/extra survive.
            AppArchive.installBuiltIn(zip, app, work, "fp-1", null, null);
            check(read(new File(app, "plugins/minimal-chat/plugin.yaml")).contains("0.1.1"), "bundled newer plugin must update");
            check(read(new File(app, "plugins/minimal-chat/index.ts")).equals("NEW PLUGIN\n"), "plugin code must update");
            check(read(new File(app, "plugins/minimal-chat/src/plugin.ts")).equals("NEW PLUGIN SRC\n"), "nested code must update");
            check(read(new File(app, "plugins/minimal-chat/data/user.json")).contains("keep"), "data/ must survive");
            check(read(new File(app, "plugins/minimal-chat/extra-local.txt")).contains("keep extra"), "extra local file must survive");
            check(read(new File(app, "plugins/autonomy/index.ts")).equals("AUTONOMY\n"), "missing bundled plugin must be extracted");
            check(read(new File(app, "core/index.ts")).equals("NEW CORE\n"), "core replaced");
            check(read(new File(app, "config/config.json")).equals("{\"user\":true}\n"), "config.json preserved");
            check(read(new File(app, "config/config.example.json")).equals("{}\n"), "config example refreshed");
            check(!new File(app, "plugins/liuli-night").exists(), "retired liuli-night theme must be removed on upgrade");

            // A same/newer locally installed plugin must not be downgraded by an app update.
            write(new File(app, "plugins/minimal-chat/plugin.yaml"), "id: minimal-chat\nversion: 0.1.2\n");
            write(new File(app, "plugins/minimal-chat/index.ts"), "LOCAL NEWER\n");
            AppArchive.installBuiltIn(zip, app, work, "fp-2", null, null);
            check(read(new File(app, "plugins/minimal-chat/index.ts")).equals("LOCAL NEWER\n"), "newer local plugin must be kept");
            check(read(new File(app, "plugins/minimal-chat/data/user.json")).contains("keep"), "data/ still survives");

            // A plugin the user uninstalled must not be re-extracted by a later app update,
            // even when the new bundle ships a newer version; other plugins still update.
            delete(new File(app, "plugins/minimal-chat"));
            write(new File(app, "config/removed-plugins.json"),
                    "{\"version\":1,\"ids\":[\"minimal-chat\"]}\n");
            File removedZip = new File(root, "bundle-removed.zip");
            try (ZipOutputStream out = new ZipOutputStream(new FileOutputStream(removedZip))) {
                zipEntry(out, "core/index.ts", "NEWER CORE\n");
                zipEntry(out, "plugins/minimal-chat/plugin.yaml", "id: minimal-chat\nversion: 0.1.3\n");
                zipEntry(out, "plugins/minimal-chat/index.ts", "SHOULD STAY GONE\n");
                zipEntry(out, "plugins/extra-plugin/plugin.yaml", "id: extra-plugin\nversion: 0.2.0\n");
                zipEntry(out, "plugins/extra-plugin/index.ts", "EXTRA\n");
            }
            AppArchive.installBuiltIn(removedZip, app, work, "fp-3", null, null);
            check(!new File(app, "plugins/minimal-chat").exists(), "uninstalled plugin must stay uninstalled");
            check(read(new File(app, "plugins/extra-plugin/index.ts")).equals("EXTRA\n"), "other bundled plugins must still be extracted");
            check(read(new File(app, "core/index.ts")).equals("NEWER CORE\n"), "core still updates");
            check(read(new File(app, "config/removed-plugins.json")).contains("minimal-chat"), "removed marker preserved");

            // Nested plugin bundle: surf 0.1.3 with sub/bilibili 0.2.12 and a deeper
            // sub/comment 0.1.1 plugin. Each plugin.yaml directory is a versioned unit.
            File nestedZip = new File(root, "bundle-nested.zip");
            try (ZipOutputStream out = new ZipOutputStream(new FileOutputStream(nestedZip))) {
                zipEntry(out, "core/index.ts", "NESTED CORE\n");
                zipEntry(out, "plugins/surf/plugin.yaml", "id: surf\nversion: 0.1.3\n");
                zipEntry(out, "plugins/surf/index.ts", "NEW SURF\n");
                zipEntry(out, "plugins/surf/src/surf.ts", "NEW SURF SRC\n");
                zipEntry(out, "plugins/surf/sub/bilibili/plugin.yaml", "id: bilibili\nversion: 0.2.12\n");
                zipEntry(out, "plugins/surf/sub/bilibili/index.ts", "NEW BILI\n");
                zipEntry(out, "plugins/surf/sub/bilibili/src/index.ts", "NEW BILI SRC\n");
                zipEntry(out, "plugins/surf/sub/bilibili/sub/comment/plugin.yaml", "id: comment\nversion: 0.1.1\n");
                zipEntry(out, "plugins/surf/sub/bilibili/sub/comment/index.ts", "NEW COMMENT\n");
            }

            // Old install: surf 0.1.2 / bilibili 0.2.11 / comment 0.1.0, local data and extras.
            File nestedApp = new File(root, "nested-app");
            write(new File(nestedApp, "plugins/surf/plugin.yaml"), "id: surf\nversion: 0.1.2\n");
            write(new File(nestedApp, "plugins/surf/index.ts"), "OLD SURF\n");
            write(new File(nestedApp, "plugins/surf/src/surf.ts"), "OLD SURF SRC\n");
            write(new File(nestedApp, "plugins/surf/data/keep.txt"), "surf data\n");
            write(new File(nestedApp, "plugins/surf/extra-local.txt"), "surf extra\n");
            write(new File(nestedApp, "plugins/surf/sub/bilibili/plugin.yaml"), "id: bilibili\nversion: 0.2.11\n");
            write(new File(nestedApp, "plugins/surf/sub/bilibili/index.ts"), "OLD BILI\n");
            write(new File(nestedApp, "plugins/surf/sub/bilibili/src/index.ts"), "OLD BILI SRC\n");
            write(new File(nestedApp, "plugins/surf/sub/bilibili/data/keep.txt"), "bili data\n");
            write(new File(nestedApp, "plugins/surf/sub/bilibili/extra-local.txt"), "bili extra\n");
            write(new File(nestedApp, "plugins/surf/sub/bilibili/sub/comment/plugin.yaml"), "id: comment\nversion: 0.1.0\n");
            write(new File(nestedApp, "plugins/surf/sub/bilibili/sub/comment/index.ts"), "OLD COMMENT\n");
            write(new File(nestedApp, "plugins/surf/sub/bilibili/sub/comment/data/keep.txt"), "comment data\n");
            write(new File(nestedApp, "plugins/surf/sub/bilibili/sub/comment/extra-local.txt"), "comment extra\n");
            AppArchive.installBuiltIn(nestedZip, nestedApp, new File(root, "nested-work"), "nested-1", null, null);
            check(read(new File(nestedApp, "plugins/surf/plugin.yaml")).contains("0.1.3"), "surf version must update");
            check(read(new File(nestedApp, "plugins/surf/index.ts")).equals("NEW SURF\n"), "surf code must update");
            check(read(new File(nestedApp, "plugins/surf/src/surf.ts")).equals("NEW SURF SRC\n"), "surf src must update");
            check(read(new File(nestedApp, "plugins/surf/data/keep.txt")).equals("surf data\n"), "surf data/ must survive");
            check(read(new File(nestedApp, "plugins/surf/extra-local.txt")).equals("surf extra\n"), "surf extra file must survive");
            check(read(new File(nestedApp, "plugins/surf/sub/bilibili/plugin.yaml")).contains("0.2.12"), "bilibili version must update");
            check(read(new File(nestedApp, "plugins/surf/sub/bilibili/index.ts")).equals("NEW BILI\n"), "bilibili index must update");
            check(read(new File(nestedApp, "plugins/surf/sub/bilibili/src/index.ts")).equals("NEW BILI SRC\n"), "bilibili src must update");
            check(read(new File(nestedApp, "plugins/surf/sub/bilibili/data/keep.txt")).equals("bili data\n"), "bilibili data/ must survive");
            check(read(new File(nestedApp, "plugins/surf/sub/bilibili/extra-local.txt")).equals("bili extra\n"), "bilibili extra file must survive");
            check(read(new File(nestedApp, "plugins/surf/sub/bilibili/sub/comment/plugin.yaml")).contains("0.1.1"), "deep sub-plugin version must update");
            check(read(new File(nestedApp, "plugins/surf/sub/bilibili/sub/comment/index.ts")).equals("NEW COMMENT\n"), "deep sub-plugin code must update");
            check(read(new File(nestedApp, "plugins/surf/sub/bilibili/sub/comment/data/keep.txt")).equals("comment data\n"), "deep sub-plugin data/ must survive");
            check(read(new File(nestedApp, "plugins/surf/sub/bilibili/sub/comment/extra-local.txt")).equals("comment extra\n"), "deep sub-plugin extra file must survive");

            // Parent version equal, only nested child version newer: child updates,
            // parent code and data stay untouched.
            File sameParentApp = new File(root, "same-parent-app");
            write(new File(sameParentApp, "plugins/surf/plugin.yaml"), "id: surf\nversion: 0.1.3\n");
            write(new File(sameParentApp, "plugins/surf/index.ts"), "LOCAL SURF SAME\n");
            write(new File(sameParentApp, "plugins/surf/data/keep.txt"), "surf data\n");
            write(new File(sameParentApp, "plugins/surf/sub/bilibili/plugin.yaml"), "id: bilibili\nversion: 0.2.11\n");
            write(new File(sameParentApp, "plugins/surf/sub/bilibili/index.ts"), "OLD BILI\n");
            write(new File(sameParentApp, "plugins/surf/sub/bilibili/src/index.ts"), "OLD BILI SRC\n");
            write(new File(sameParentApp, "plugins/surf/sub/bilibili/data/keep.txt"), "bili data\n");
            write(new File(sameParentApp, "plugins/surf/sub/bilibili/extra-local.txt"), "bili extra\n");
            AppArchive.installBuiltIn(nestedZip, sameParentApp, new File(root, "same-parent-work"), "same-parent", null, null);
            check(read(new File(sameParentApp, "plugins/surf/plugin.yaml")).contains("0.1.3"), "same parent version stays");
            check(read(new File(sameParentApp, "plugins/surf/index.ts")).equals("LOCAL SURF SAME\n"), "same parent code must be kept");
            check(!new File(sameParentApp, "plugins/surf/src/surf.ts").exists(), "same parent new files must not be added");
            check(read(new File(sameParentApp, "plugins/surf/data/keep.txt")).equals("surf data\n"), "same parent data/ survives");
            check(read(new File(sameParentApp, "plugins/surf/sub/bilibili/plugin.yaml")).contains("0.2.12"), "newer child updates with same parent version");
            check(read(new File(sameParentApp, "plugins/surf/sub/bilibili/index.ts")).equals("NEW BILI\n"), "newer child code updates");
            check(read(new File(sameParentApp, "plugins/surf/sub/bilibili/src/index.ts")).equals("NEW BILI SRC\n"), "newer child src updates");
            check(read(new File(sameParentApp, "plugins/surf/sub/bilibili/data/keep.txt")).equals("bili data\n"), "newer child data/ survives");
            check(read(new File(sameParentApp, "plugins/surf/sub/bilibili/extra-local.txt")).equals("bili extra\n"), "newer child extra file survives");

            // Local user-installed nested child is newer than the bundle: keep it even
            // while the parent surf plugin updates.
            File newerChildApp = new File(root, "newer-child-app");
            write(new File(newerChildApp, "plugins/surf/plugin.yaml"), "id: surf\nversion: 0.1.2\n");
            write(new File(newerChildApp, "plugins/surf/index.ts"), "OLD SURF\n");
            write(new File(newerChildApp, "plugins/surf/data/keep.txt"), "surf data\n");
            write(new File(newerChildApp, "plugins/surf/sub/bilibili/plugin.yaml"), "id: bilibili\nversion: 0.3.0\n");
            write(new File(newerChildApp, "plugins/surf/sub/bilibili/index.ts"), "LOCAL BILI NEWER\n");
            write(new File(newerChildApp, "plugins/surf/sub/bilibili/src/index.ts"), "LOCAL BILI SRC\n");
            write(new File(newerChildApp, "plugins/surf/sub/bilibili/data/keep.txt"), "bili data\n");
            AppArchive.installBuiltIn(nestedZip, newerChildApp, new File(root, "newer-child-work"), "newer-child", null, null);
            check(read(new File(newerChildApp, "plugins/surf/plugin.yaml")).contains("0.1.3"), "parent updates over older surf");
            check(read(new File(newerChildApp, "plugins/surf/index.ts")).equals("NEW SURF\n"), "parent code updates");
            check(read(new File(newerChildApp, "plugins/surf/sub/bilibili/plugin.yaml")).contains("0.3.0"), "newer local child version kept");
            check(read(new File(newerChildApp, "plugins/surf/sub/bilibili/index.ts")).equals("LOCAL BILI NEWER\n"), "newer local child code kept");
            check(read(new File(newerChildApp, "plugins/surf/sub/bilibili/src/index.ts")).equals("LOCAL BILI SRC\n"), "newer local child src kept");
            check(read(new File(newerChildApp, "plugins/surf/sub/bilibili/data/keep.txt")).equals("bili data\n"), "newer local child data/ kept");

            // Local user-installed parent is newer than the bundle: parent stays, but
            // an older nested child still upgrades to the bundled child version.
            File newerParentApp = new File(root, "newer-parent-app");
            write(new File(newerParentApp, "plugins/surf/plugin.yaml"), "id: surf\nversion: 0.3.0\n");
            write(new File(newerParentApp, "plugins/surf/index.ts"), "LOCAL SURF NEWER\n");
            write(new File(newerParentApp, "plugins/surf/data/keep.txt"), "surf data\n");
            write(new File(newerParentApp, "plugins/surf/sub/bilibili/plugin.yaml"), "id: bilibili\nversion: 0.2.11\n");
            write(new File(newerParentApp, "plugins/surf/sub/bilibili/index.ts"), "OLD BILI\n");
            write(new File(newerParentApp, "plugins/surf/sub/bilibili/data/keep.txt"), "bili data\n");
            AppArchive.installBuiltIn(nestedZip, newerParentApp, new File(root, "newer-parent-work"), "newer-parent", null, null);
            check(read(new File(newerParentApp, "plugins/surf/plugin.yaml")).contains("0.3.0"), "newer local parent version kept");
            check(read(new File(newerParentApp, "plugins/surf/index.ts")).equals("LOCAL SURF NEWER\n"), "newer local parent code kept");
            check(read(new File(newerParentApp, "plugins/surf/data/keep.txt")).equals("surf data\n"), "newer local parent data/ kept");
            check(read(new File(newerParentApp, "plugins/surf/sub/bilibili/plugin.yaml")).contains("0.2.12"), "older child still updates under newer parent");
            check(read(new File(newerParentApp, "plugins/surf/sub/bilibili/index.ts")).equals("NEW BILI\n"), "older child code updates under newer parent");
            check(read(new File(newerParentApp, "plugins/surf/sub/bilibili/data/keep.txt")).equals("bili data\n"), "older child data/ survives under newer parent");

            // Uninstalled top-level surf plugin must not be re-extracted, even though
            // the bundle ships newer surf/bilibili versions.
            File removedSurfApp = new File(root, "removed-surf-app");
            write(new File(removedSurfApp, "config/removed-plugins.json"),
                    "{\"version\":1,\"ids\":[\"surf\"]}\n");
            AppArchive.installBuiltIn(nestedZip, removedSurfApp, new File(root, "removed-surf-work"), "removed-surf", null, null);
            check(!new File(removedSurfApp, "plugins/surf").exists(), "uninstalled surf must stay uninstalled");
            check(read(new File(removedSurfApp, "config/removed-plugins.json")).contains("surf"), "removed surf marker preserved");

            System.out.println("AppArchive plugin update test passed");
        } finally {
            delete(root);
        }
    }
}
