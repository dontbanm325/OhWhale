package com.whalelife.whalechat;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.LinkProperties;
import android.net.Network;
import android.os.Build;
import android.os.StatFs;
import android.system.Os;
import android.system.OsConstants;
import android.util.Log;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.io.PrintWriter;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.URL;
import java.nio.charset.Charset;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/**
 * Application-level singleton that owns the built-in WhaleLife runtime:
 *
 *   filesDir/runtime/rootfs                 Ubuntu 24.04 + Node 24 rootfs (PRoot guest root)
 *   filesDir/whalelife/app                  WhaleLife project, bound to /opt/whalelife/app
 *   filesDir/whalelife/app/config/config.json
 *   filesDir/whalelife/app/plugins/&lt;id&gt;   bundled + user installed plugins
 *   filesDir/whalelife/logs/runtime.log     PRoot + Node output (rolled at 2 MB)
 *
 * It extracts bundled assets on first launch, launches PRoot from
 * nativeLibraryDir/libproot.so, retries once with PROOT_NO_SECCOMP=1 when the
 * first launch fails, and polls http://127.0.0.1:9270/api/status until the
 * service is ready. It is independent of any Activity instance so rotations and
 * Activity recreation never restart the runtime.
 */
public final class RuntimeManager {
    private static final String TAG = "OhWhaleRuntime";

    public static final String STATE_PREPARING = "preparing";
    public static final String STATE_EXTRACTING = "extracting";
    public static final String STATE_STARTING = "starting";
    public static final String STATE_READY = "ready";
    public static final String STATE_ERROR = "error";
    public static final String STATE_RESTARTING = "restarting";

    public static final int PORT = 9270;
    public static final String BASE_URL = "http://127.0.0.1:9270/";
    public static final String HOME_URL = "http://127.0.0.1:9270/#chat";
    public static final String STATUS_URL = "http://127.0.0.1:9270/api/status";

    private static final String ROOTFS_ASSET = "runtime/rootfs.tar.gz";
    private static final String APP_ASSET = "runtime/whalelife-app.zip";
    private static final String ROOTFS_MARKER = AppArchive.ROOTFS_MARKER;
    private static final String APP_MARKER = AppArchive.APP_MARKER;
    private static final String PREFS = "whalelife_runtime";
    private static final String PREF_NO_SECCOMP_KERNEL = "proot_no_seccomp_kernel";

    private static final long HEALTH_TIMEOUT_MS = 120000L;
    private static final long MAX_LOG_BYTES = 2L * 1024L * 1024L;
    private static final long MIN_FREE_BYTES = 900L * 1024L * 1024L;
    private static final int TAIL_KEEP = 6000;
    private static final long PROGRESS_THROTTLE_MS = 120L;
    private static final Charset UTF8 = Charset.forName("UTF-8");
    private static final Charset ASCII = Charset.forName("US-ASCII");

    private static RuntimeManager instance;

    public static RuntimeManager getInstance(Context context) {
        synchronized (RuntimeManager.class) {
            if (instance == null) {
                instance = new RuntimeManager(context.getApplicationContext());
            }
            return instance;
        }
    }

    /** Called by KeepAliveService / MainActivity; safe to call from any thread. */
    public static void ensureStartedWith(Context context) {
        getInstance(context).ensureStarted();
    }

    private final Context appContext;
    private final Object lifecycleLock = new Object();
    private final Object processLock = new Object();
    private final Object logLock = new Object();
    private final AtomicInteger generation = new AtomicInteger(0);
    private ExecutorService executor;
    private volatile boolean workerActive;

    // Cached state readable from any thread without blocking (JS bridge thread).
    private volatile String state = STATE_PREPARING;
    private volatile String message = "正在准备本地运行环境…";
    private volatile int progress = 0;
    private volatile String error = "";
    private volatile String logTail = "";

    private volatile Process process;
    private Thread pumpThread;

    private final StringBuilder tailBuffer = new StringBuilder();
    private PrintWriter logWriter;
    private File logFile;
    private long logBytes;
    private long lastProgressAt;
    private final SimpleDateFormat timeFormat = new SimpleDateFormat("HH:mm:ss", Locale.US);

    private RuntimeManager(Context appContext) {
        this.appContext = appContext;
        this.timeFormat.setTimeZone(TimeZone.getDefault());
    }

    private static final class RuntimeFailure extends IOException {
        RuntimeFailure(String message) {
            super(message);
        }
    }

    private static final class AttemptResult {
        boolean ok;
        boolean aborted;
        String reason;

        static AttemptResult ok() {
            AttemptResult r = new AttemptResult();
            r.ok = true;
            return r;
        }

        static AttemptResult aborted() {
            AttemptResult r = new AttemptResult();
            r.aborted = true;
            return r;
        }

        static AttemptResult failed(String reason) {
            AttemptResult r = new AttemptResult();
            r.reason = reason;
            return r;
        }
    }

    // ------------------------------------------------------------------
    // Public control API
    // ------------------------------------------------------------------

    /** Starts the runtime once; no-op while an operation is running or when ready. */
    public void ensureStarted() {
        synchronized (lifecycleLock) {
            if (workerActive || STATE_READY.equals(state)) return;
            startOperationLocked("ensure", STATE_PREPARING, "正在准备本地运行环境…", 1);
        }
    }

    /** Retries after an error without deleting extracted data. */
    public void retryRuntime() {
        synchronized (lifecycleLock) {
            if (workerActive && !STATE_ERROR.equals(state)) return;
            startOperationLocked("retry", STATE_PREPARING, "正在重试启动本地服务…", 2);
        }
    }

    /** Stops the old PRoot process (keeping config/memory/rootfs) and starts a fresh one. */
    public void restartRuntime() {
        synchronized (lifecycleLock) {
            startOperationLocked("restart", STATE_RESTARTING, "正在重启本地服务…", 5);
        }
    }

    /**
     * Re-extracts the rootfs template (and upgrades bundled app files while
     * keeping config/memory/plugins) without deleting user data.
     */
    public void resetRuntime() {
        synchronized (lifecycleLock) {
            startOperationLocked("reset", STATE_PREPARING, "正在重新初始化运行环境（保留配置与记忆）…", 1);
        }
    }

    /** Non-blocking cached snapshot for the JS bridge; never waits on worker locks. */
    public String getStateJson() {
        String st = state;
        String msg = message == null ? "" : message;
        int prog = progress;
        String err = error == null ? "" : error;
        String tail = logTail == null ? "" : logTail;
        try {
            JSONObject o = new JSONObject();
            o.put("state", st);
            o.put("message", msg);
            o.put("progress", prog);
            if (STATE_ERROR.equals(st) && err.length() > 0) o.put("error", err);
            if (STATE_ERROR.equals(st) && tail.length() > 0) {
                if (tail.length() > 4500) tail = tail.substring(tail.length() - 4500);
                o.put("logTail", tail);
            }
            return o.toString();
        } catch (Throwable t) {
            return "{\"state\":\"" + st + "\",\"message\":\"\",\"progress\":" + prog + "}";
        }
    }

    public boolean isReady() {
        return STATE_READY.equals(state);
    }

    private void startOperationLocked(String mode, String initialState, String initialMessage, int initialProgress) {
        final int gen = generation.incrementAndGet();
        workerActive = true;
        this.state = initialState;
        this.message = initialMessage;
        this.progress = initialProgress;
        this.error = "";
        if (executor == null) {
            executor = Executors.newSingleThreadExecutor(new ThreadFactory() {
                @Override
                public Thread newThread(Runnable r) {
                    Thread t = new Thread(r, "OhWhaleRuntime");
                    t.setDaemon(false);
                    return t;
                }
            });
        }
        executor.execute(new Runnable() {
            @Override
            public void run() {
                runWorker(gen, mode);
            }
        });
    }

    private boolean current(int gen) {
        return gen == generation.get();
    }

    // ------------------------------------------------------------------
    // Worker
    // ------------------------------------------------------------------

    private void runWorker(int gen, String mode) {
        try {
            resetTail();
            if ("restart".equals(mode) || "reset".equals(mode)) {
                stopProcess();
                if (!current(gen)) return;
                if ("reset".equals(mode)) {
                    softState(gen, STATE_PREPARING, "正在清理旧的运行环境…", 2, true);
                    File runtimeDir = new File(appContext.getFilesDir(), "runtime");
                    cleanStale(runtimeDir, "rootfs.staging-");
                    cleanStale(runtimeDir, "rootfs.old-");
                    TarExtractor.deleteRecursively(new File(runtimeDir, "rootfs"));
                } else {
                    softState(gen, STATE_RESTARTING, "正在重启本地服务…", 8, true);
                }
            }
            startFlow(gen, mode);
        } catch (TarExtractor.AbortedException e) {
            Log.i(TAG, "Runtime operation superseded: " + mode);
        } catch (ZipExtractor.AbortSignal e) {
            Log.i(TAG, "Runtime operation superseded: " + mode);
        } catch (RuntimeFailure e) {
            fail(gen, e.getMessage());
        } catch (Throwable t) {
            fail(gen, describeFailure(t));
        } finally {
            synchronized (lifecycleLock) {
                if (generation.get() == gen) workerActive = false;
            }
        }
    }

    private void startFlow(int gen, String mode) throws Exception {
        File filesDir = appContext.getFilesDir();
        File runtimeDir = new File(filesDir, "runtime");
        File rootfsDir = new File(runtimeDir, "rootfs");
        File whalelifeDir = new File(filesDir, "whalelife");
        File appDir = new File(whalelifeDir, "app");
        File logsDir = new File(whalelifeDir, "logs");
        File logFile = new File(logsDir, "runtime.log");
        ensureDirectory(runtimeDir);
        ensureDirectory(whalelifeDir);
        ensureDirectory(logsDir);
        initLog(logFile);
        logLine("---- OhWhale runtime " + mode + " (pid " + android.os.Process.myPid()
                + ", kernel " + kernelKey() + ", vm " + System.getProperty("os.version", "?") + ") ----");
        checkActive(gen);

        if (!STATE_RESTARTING.equals(state)) {
            softState(gen, STATE_PREPARING, "正在准备本地运行环境…", 2, true);
        }

        // 0. Reuse an already healthy local/external WhaleLife service.
        if (isHealthyService(900)) {
            logLine("existing healthy WhaleLife service detected on port " + PORT + "; reusing it");
            markReady(gen, "已连接到现有 WhaleLife 服务");
            return;
        }

        // 1. Rootfs (first launch or after reset).
        File rootfsMarker = new File(rootfsDir, ROOTFS_MARKER);
        if (!rootfsMarker.isFile()) {
            if (!assetExists(ROOTFS_ASSET)) {
                throw new RuntimeFailure("安装包缺少内置运行环境（assets/runtime/rootfs.tar.gz），请重新安装完整 APK 后重试。");
            }
            checkDiskSpace(gen, runtimeDir, "解压运行环境");
            softState(gen, STATE_EXTRACTING, "正在解压运行环境（首次启动需要几分钟）…", 3, true);
            extractRootfs(gen, runtimeDir, rootfsDir);
            checkActive(gen);
            logLine("rootfs ready at " + rootfsDir.getAbsolutePath());
        }
        writeResolvConf(rootfsDir);

        // 2. WhaleLife app zip (first launch or when the bundled zip changed).
        String fingerprint = assetFingerprint(APP_ASSET);
        boolean needApp = !new File(appDir, APP_MARKER).isFile()
                || !AppArchive.markerMatches(appDir, APP_MARKER, fingerprint);
        if (needApp) {
            if (!assetExists(APP_ASSET)) {
                throw new RuntimeFailure("安装包缺少内置 WhaleLife 应用包（assets/runtime/whalelife-app.zip），请重新安装完整 APK 后重试。");
            }
            checkDiskSpace(gen, whalelifeDir, "解压 WhaleLife 应用");
            softState(gen, STATE_EXTRACTING, "正在准备 WhaleLife 应用…", 57, true);
            installApp(gen, whalelifeDir, appDir);
            checkActive(gen);
            logLine("WhaleLife app ready at " + appDir.getAbsolutePath());
        } else {
            logLine("WhaleLife app unchanged (marker matches), keeping existing installation and user data");
        }
        // Make sure the config exists even if the user deleted it while app data stayed.
        try {
            AppArchive.ensureConfig(appDir);
        } catch (Throwable t) {
            throw new RuntimeFailure("初始化 WhaleLife 配置失败：" + messageOf(t));
        }

        // 3. Launch PRoot and wait for health.
        checkActive(gen);
        if (isHealthyService(900)) {
            logLine("WhaleLife service became healthy before launch; reusing it");
            markReady(gen, "已连接到现有 WhaleLife 服务");
            return;
        }
        softState(gen, STATE_STARTING, "正在启动本地服务…", 66, true);
        startWithRetries(gen, rootfsDir, appDir, logsDir);
    }

    private void extractRootfs(int gen, File runtimeDir, File rootfsDir) throws Exception {
        cleanStale(runtimeDir, "rootfs.staging-");
        cleanStale(runtimeDir, "rootfs.old-");
        final File staging = new File(runtimeDir, "rootfs.staging-" + System.currentTimeMillis());
        TarExtractor.deleteRecursively(staging);
        if (!staging.mkdirs()) throw new RuntimeFailure("无法创建运行环境解压目录，请检查存储空间");
        final long total = assetLength(ROOTFS_ASSET);
        try {
            InputStream raw = appContext.getAssets().open(ROOTFS_ASSET);
            try {
                TarExtractor.Progress listener = new TarExtractor.Progress() {
                    @Override
                    public void onProgress(long bytesRead, long totalBytes, String entryName) {
                        long t = totalBytes > 0 ? totalBytes : total;
                        int pct;
                        if (t > 0) {
                            pct = (int) Math.min(56L, 3L + bytesRead * 52L / t);
                        } else {
                            pct = 30;
                        }
                        softProgress(gen, STATE_EXTRACTING, "正在解压运行环境…", pct, false);
                    }
                };
                TarExtractor.Abort abort = new TarExtractor.Abort() {
                    @Override
                    public boolean isAborted() {
                        return !current(gen);
                    }
                };
                TarExtractor.Result r = TarExtractor.extractTarGz(
                        new BufferedInputStream(raw, 128 * 1024), total, staging, listener, abort);
                logLine("rootfs extracted: files=" + r.files + " dirs=" + r.directories
                        + " symlinks=" + r.symlinks + " hardlinks=" + r.hardlinks + " skipped=" + r.skipped);
            } finally {
                try {
                    raw.close();
                } catch (IOException ignored) {
                }
            }
            checkActive(gen);
            AppArchive.writeMarker(staging, ROOTFS_MARKER, "v1");
            writeResolvInto(staging);

            // Swap staging into place; keep the old rootfs until the new one is active.
            File old = new File(runtimeDir, "rootfs.old-" + System.currentTimeMillis());
            if (rootfsDir.exists()) {
                if (!rootfsDir.renameTo(old)) TarExtractor.deleteRecursively(rootfsDir);
            }
            if (!staging.renameTo(rootfsDir)) {
                if (old.exists() && !rootfsDir.exists()) old.renameTo(rootfsDir);
                throw new RuntimeFailure("无法启用解压后的运行环境目录，请检查存储空间后重试");
            }
            TarExtractor.deleteRecursively(old);
        } catch (TarExtractor.AbortedException e) {
            TarExtractor.deleteRecursively(staging);
            throw e;
        } catch (FileNotFoundException e) {
            TarExtractor.deleteRecursively(staging);
            throw new RuntimeFailure("安装包缺少内置运行环境（assets/runtime/rootfs.tar.gz），请重新安装完整 APK 后重试。");
        } catch (IOException e) {
            TarExtractor.deleteRecursively(staging);
            throw new RuntimeFailure(describeExtractFailure(e, "运行环境"));
        } catch (RuntimeException e) {
            TarExtractor.deleteRecursively(staging);
            throw e;
        }
    }

    private void installApp(final int gen, File whalelifeDir, File appDir) throws Exception {
        File workDir = new File(whalelifeDir, "work");
        ensureDirectory(workDir);
        File zipTmp = new File(workDir, "whalelife-app.zip.tmp");
        final long total = assetLength(APP_ASSET);
        long done = 0;
        InputStream in = null;
        OutputStream out = null;
        try {
            in = appContext.getAssets().open(APP_ASSET);
            out = new FileOutputStream(zipTmp);
            byte[] buf = new byte[128 * 1024];
            int n;
            while ((n = in.read(buf)) != -1) {
                checkActive(gen);
                out.write(buf, 0, n);
                done += n;
                int pct = total > 0 ? (int) Math.min(60L, 57L + done * 3L / total) : 58;
                softProgress(gen, STATE_EXTRACTING, "正在写入 WhaleLife 应用包…", pct, false);
            }
            out.flush();
        } catch (FileNotFoundException e) {
            throw new RuntimeFailure("安装包缺少内置 WhaleLife 应用包（assets/runtime/whalelife-app.zip），请重新安装完整 APK 后重试。");
        } catch (IOException e) {
            throw new RuntimeFailure(describeExtractFailure(e, "WhaleLife 应用"));
        } finally {
            if (in != null) try { in.close(); } catch (IOException ignored) {}
            if (out != null) try { out.close(); } catch (IOException ignored) {}
        }
        try {
            ZipExtractor.Progress listener = new ZipExtractor.Progress() {
                @Override
                public void onProgress(long doneBytes, long totalBytes, String entryName) {
                    long t = totalBytes > 0 ? totalBytes : 1;
                    int pct = (int) Math.min(63L, 60L + doneBytes * 3L / t);
                    softProgress(gen, STATE_EXTRACTING, "正在解压 WhaleLife 应用…", pct, false);
                }
            };
            ZipExtractor.Abort abort = new ZipExtractor.Abort() {
                @Override
                public boolean isAborted() {
                    return !current(gen);
                }
            };
            AppArchive.installBuiltIn(zipTmp, appDir, workDir, assetFingerprint(APP_ASSET), listener, abort);
            softProgress(gen, STATE_EXTRACTING, "WhaleLife 应用准备完成", 64, true);
        } catch (ZipExtractor.AbortSignal e) {
            throw e;
        } catch (IOException e) {
            throw new RuntimeFailure(describeExtractFailure(e, "WhaleLife 应用"));
        } finally {
            ZipExtractor.deleteRecursively(zipTmp);
        }
    }

    // ------------------------------------------------------------------
    // PRoot launch and health checks
    // ------------------------------------------------------------------

    private void startWithRetries(int gen, File rootfsDir, File appDir, File logsDir) throws Exception {
        boolean preferNoSeccomp = noSeccompPreferred();
        boolean triedCompat = false;
        String lastReason = null;
        while (true) {
            checkActive(gen);
            // WhaleLife's instance lock is a Linux abstract socket owned by the
            // guest process. If a previous PRoot/WhaleLife survived a timeout,
            // reset or app restart, the fresh launch exits with
            // WHALELIFE_INSTANCE_LOCKED. Remove our own orphaned guest processes
            // (same app UID, runtime command lines only) before every attempt.
            killStrayRuntimeProcesses();
            sleepQuietly(150);
            boolean noSeccomp = triedCompat ? true : preferNoSeccomp;
            if (triedCompat) {
                logLine("retrying launch with PROOT_NO_SECCOMP=1");
                softState(gen, STATE_STARTING, "首次启动未成功，正在以兼容模式重试…", 66, true);
            }
            AttemptResult res = launchAndWait(gen, rootfsDir, appDir, logsDir, noSeccomp);
            if (res.aborted) throw new TarExtractor.AbortedException();
            if (res.ok) {
                saveNoSeccompPreference(noSeccomp);
                markReady(gen, "本地服务已就绪");
                return;
            }
            lastReason = res.reason;
            stopProcess();
            if (noSeccomp) {
                // Already running with seccomp disabled: nothing else to try.
                break;
            }
            triedCompat = true;
        }
        String text = "本地服务启动失败：" + (lastReason == null ? "未知原因" : lastReason);
        if (triedCompat) text += "。已自动尝试兼容模式（PROOT_NO_SECCOMP=1）";
        text += "。请查看下方日志，或点击「重新初始化运行环境（保留配置与记忆）」重试。";
        throw new RuntimeFailure(text);
    }

    private AttemptResult launchAndWait(int gen, File rootfsDir, File appDir, File logsDir, boolean noSeccomp)
            throws Exception {
        checkActive(gen);
        File nativeDir = new File(appContext.getApplicationInfo().nativeLibraryDir);
        File proot = new File(nativeDir, "libproot.so");
        File loader = new File(nativeDir, "libproot-loader.so");
        File loader32 = new File(nativeDir, "libproot-loader32.so");
        File talloc = new File(nativeDir, "libtalloc.so");
        File shmem = new File(nativeDir, "libandroid-shmem.so");
        if (!proot.isFile()) {
            throw new RuntimeFailure("缺少 PRoot 运行库（libproot.so），请重新安装完整 APK 后重试。");
        }
        if (!loader.isFile()) {
            throw new RuntimeFailure("缺少 PRoot 加载器（libproot-loader.so），请重新安装完整 APK 后重试。");
        }
        if (!talloc.isFile() || !shmem.isFile()) {
            logLine("WARN: optional native libs missing: libtalloc=" + talloc.isFile()
                    + " libandroid-shmem=" + shmem.isFile());
        }
        if (!loader32.isFile()) {
            logLine("NOTE: libproot-loader32.so not present (32-bit guest binaries unsupported)");
        }
        File prootTmp = new File(appContext.getCacheDir(), "proot-tmp");
        File guestShm = new File(appContext.getCacheDir(), "guest-shm");
        ensureDirectory(prootTmp);
        ensureDirectory(guestShm);
        File filesDir = appContext.getFilesDir();

        List<String> cmd = new ArrayList<String>();
        cmd.add(proot.getAbsolutePath());
        cmd.add("--kill-on-exit");
        cmd.add("--link2symlink");
        cmd.add("-0");
        cmd.add("-r");
        cmd.add(rootfsDir.getAbsolutePath());
        cmd.add("-b");
        cmd.add("/dev");
        cmd.add("-b");
        cmd.add("/proc");
        cmd.add("-b");
        cmd.add("/sys");
        cmd.add("-b");
        cmd.add(guestShm.getAbsolutePath() + ":/dev/shm");
        cmd.add("-b");
        cmd.add(appDir.getAbsolutePath() + ":/opt/whalelife/app");
        cmd.add("-w");
        cmd.add("/opt/whalelife/app");
        cmd.add("/usr/bin/env");
        cmd.add("-i");
        cmd.add("HOME=/root");
        cmd.add("USER=root");
        cmd.add("TMPDIR=/tmp");
        cmd.add("PATH=/opt/whalelife/node/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin");
        cmd.add("LANG=C.UTF-8");
        cmd.add("TERM=xterm-256color");
        cmd.add("SHELL=/bin/bash");
        cmd.add("/opt/whalelife/node/bin/node");
        cmd.add("/opt/whalelife/app/core/index.ts");

        ProcessBuilder pb = new ProcessBuilder(cmd);
        pb.directory(filesDir);
        pb.redirectErrorStream(true);
        Map<String, String> env = pb.environment();
        env.remove("LD_PRELOAD");
        env.put("LD_LIBRARY_PATH", nativeDir.getAbsolutePath());
        env.put("PROOT_LOADER", loader.getAbsolutePath());
        env.put("PROOT_LOADER_32", loader32.getAbsolutePath());
        env.put("PROOT_TMP_DIR", prootTmp.getAbsolutePath());
        env.put("TMPDIR", "/tmp");
        env.put("HOME", "/root");
        env.put("PATH", "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin");
        env.put("LANG", "C.UTF-8");
        env.put("TERM", "xterm-256color");
        if (noSeccomp) {
            env.put("PROOT_NO_SECCOMP", "1");
        } else {
            env.remove("PROOT_NO_SECCOMP");
        }

        logLine("starting: " + joinArgs(cmd));
        logLine("env: LD_LIBRARY_PATH=" + nativeDir.getAbsolutePath() + " PROOT_LOADER=" + loader.getAbsolutePath()
                + " PROOT_LOADER_32=" + loader32.getAbsolutePath() + " PROOT_TMP_DIR=" + prootTmp.getAbsolutePath()
                + (noSeccomp ? " PROOT_NO_SECCOMP=1" : ""));

        final Process p;
        try {
            p = pb.start();
        } catch (IOException e) {
            return AttemptResult.failed("无法启动 PRoot 进程：" + messageOf(e));
        }
        synchronized (processLock) {
            if (!current(gen)) {
                killQuietly(p);
                return AttemptResult.aborted();
            }
            this.process = p;
        }
        startPump(p, gen);

        long startAt = System.currentTimeMillis();
        int lastLoggedBucket = -1;
        while (true) {
            if (!current(gen)) {
                // Leave the process referenced; the next worker's stopProcess() kills it.
                return AttemptResult.aborted();
            }
            if (isHealthyService(1000)) {
                long secs = (System.currentTimeMillis() - startAt) / 1000L;
                logLine("health check OK after " + secs + "s (noSeccomp=" + noSeccomp + ")");
                return AttemptResult.ok();
            }
            Integer exit = exitCodeIfExited(p);
            if (exit != null) {
                String reason = "本地服务进程提前退出（退出码 " + exit.intValue() + "）";
                logLine("FAIL: " + reason + " after " + ((System.currentTimeMillis() - startAt) / 1000L) + "s");
                return AttemptResult.failed(reason);
            }
            long elapsed = System.currentTimeMillis() - startAt;
            if (elapsed >= HEALTH_TIMEOUT_MS) {
                String reason = "等待本地服务就绪超时（" + (HEALTH_TIMEOUT_MS / 1000L) + " 秒）";
                logLine("FAIL: " + reason + "; last log tail: " + oneLine(tailForError()));
                return AttemptResult.failed(reason);
            }
            int pct = 66 + (int) Math.min(29L, elapsed * 29L / HEALTH_TIMEOUT_MS);
            softState(gen, STATE_STARTING, "正在等待本地服务就绪…", pct, false);
            int bucket = (int) (elapsed / 15000L);
            if (bucket != lastLoggedBucket) {
                lastLoggedBucket = bucket;
                logLine("waiting for health check… " + (elapsed / 1000L) + "s elapsed (noSeccomp=" + noSeccomp + ")");
            }
            sleepQuietly(200);
        }
    }

    private void startPump(final Process p, final int gen) {
        Thread t = new Thread(new Runnable() {
            @Override
            public void run() {
                BufferedReader reader = null;
                try {
                    reader = new BufferedReader(new InputStreamReader(p.getInputStream(), UTF8), 16 * 1024);
                    String line;
                    while ((line = reader.readLine()) != null) {
                        appendProcessLine(line);
                    }
                } catch (Throwable ignored) {
                } finally {
                    if (reader != null) {
                        try {
                            reader.close();
                        } catch (IOException ignored) {
                        }
                    }
                }
            }
        }, "OhWhaleRuntimePump");
        t.setDaemon(true);
        t.start();
        synchronized (processLock) {
            if (this.process == p) this.pumpThread = t;
        }
    }

    private Integer exitCodeIfExited(Process p) {
        if (p == null) return Integer.valueOf(-1);
        if (processAlive(p)) return null;
        try {
            return Integer.valueOf(p.exitValue());
        } catch (Throwable t) {
            return Integer.valueOf(-1);
        }
    }

    private boolean processAlive(Process p) {
        if (p == null) return false;
        if (Build.VERSION.SDK_INT >= 26) {
            try {
                return p.isAlive();
            } catch (Throwable ignored) {
            }
        }
        try {
            p.exitValue();
            return false;
        } catch (IllegalThreadStateException e) {
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    private void stopProcess() {
        Process p;
        Thread pump;
        synchronized (processLock) {
            p = this.process;
            this.process = null;
            pump = this.pumpThread;
            this.pumpThread = null;
        }
        if (p != null) {
            logLine("stopping runtime process…");
            try {
                p.destroy();
            } catch (Throwable ignored) {
            }
            boolean dead = waitDead(p, 2000L);
            if (!dead && Build.VERSION.SDK_INT >= 26) {
                try {
                    p.destroyForcibly();
                } catch (Throwable ignored) {
                }
                dead = waitDead(p, 2000L);
            }
            if (!dead) {
                logLine("process still alive after destroy; killing stray proot children");
                killStrayProotChildren();
                waitDead(p, 1500L);
            }
            // Clean up any lingering proot children (e.g. from a previous interrupted launch).
            killStrayProotChildren();
        }
        if (pump != null) {
            try {
                pump.join(1500L);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }
        // Even when this manager has no Process handle (fresh app process after
        // an earlier timeout), kill leftover WhaleLife guest processes so the
        // kernel abstract-socket instance lock is released.
        killStrayRuntimeProcesses();
    }

    private boolean waitDead(Process p, long timeoutMs) {
        long end = System.currentTimeMillis() + timeoutMs;
        while (System.currentTimeMillis() < end) {
            if (!processAlive(p)) return true;
            sleepQuietly(50);
        }
        return !processAlive(p);
    }

    private void killQuietly(Process p) {
        if (p == null) return;
        try {
            p.destroy();
        } catch (Throwable ignored) {
        }
        if (!waitDead(p, 500L)) {
            if (Build.VERSION.SDK_INT >= 26) {
                try {
                    p.destroyForcibly();
                } catch (Throwable ignored) {
                }
            }
            waitDead(p, 500L);
        }
    }

    /**
     * Finds child processes of this app whose command line is libproot.so and
     * SIGKILLs them. Works without Process.pid() by walking /proc/self/task/&lt;tid&gt;/children.
     */
    private void killStrayProotChildren() {
        try {
            File taskRoot = new File("/proc/self/task");
            File[] tasks = taskRoot.listFiles();
            if (tasks == null) return;
            for (File task : tasks) {
                String children = readSmallText(new File(task, "children"));
                if (children == null) continue;
                String[] parts = children.trim().split("\\s+");
                for (String s : parts) {
                    if (s.length() == 0) continue;
                    int pid;
                    try {
                        pid = Integer.parseInt(s);
                    } catch (NumberFormatException e) {
                        continue;
                    }
                    String cmdline = readSmallText(new File("/proc/" + pid + "/cmdline"));
                    if (cmdline == null) continue;
                    if (cmdline.indexOf("libproot.so") < 0) continue;
                    logLine("killing stray proot child pid=" + pid);
                    try {
                        Os.kill(pid, OsConstants.SIGKILL);
                    } catch (Throwable t) {
                        try {
                            Process k = new ProcessBuilder("/system/bin/kill", "-9", String.valueOf(pid))
                                    .redirectErrorStream(true).start();
                            k.waitFor();
                        } catch (Throwable ignored) {
                        }
                    }
                }
            }
        } catch (Throwable ignored) {
        }
    }

    /**
     * Kills orphaned runtime processes owned by this app: the host PRoot process,
     * its loader/tracees, the WhaleLife supervisor and worker. Android's
     * --kill-on-exit does not always survive a forcible PRoot kill, and the
     * orphan keeps WhaleLife's instance lock (abstract Unix socket) forever.
     * Only same-UID processes whose command line belongs to this runtime are
     * touched; Termux or unrelated apps are never matched.
     */
    private void killStrayRuntimeProcesses() {
        File[] entries;
        try {
            entries = new File("/proc").listFiles();
        } catch (Throwable t) {
            return;
        }
        if (entries == null) return;
        int myPid = android.os.Process.myPid();
        int myUid = android.os.Process.myUid();
        for (File entry : entries) {
            String name = entry.getName();
            if (name == null || name.length() == 0 || !allDigits(name)) continue;
            int pid;
            try {
                pid = Integer.parseInt(name);
            } catch (NumberFormatException e) {
                continue;
            }
            if (pid <= 1 || pid == myPid) continue;
            String cmd = readSmallText(new File(entry, "cmdline"));
            if (cmd == null) cmd = "";
            String comm = readSmallText(new File(entry, "comm"));
            String shortName = comm == null ? "" : comm.trim().toLowerCase(Locale.US);
            boolean ours = "node".equals(shortName)
                    || shortName.indexOf("proot") >= 0
                    || cmd.indexOf("/opt/whalelife/") >= 0
                    || cmd.indexOf("whalelife/app") >= 0
                    || cmd.indexOf("libproot.so") >= 0
                    || cmd.indexOf("libproot-loader") >= 0
                    || cmd.indexOf("core/index.ts") >= 0
                    || cmd.indexOf("host-child.ts") >= 0;
            if (!ours) continue;
            if (!sameUid(pid, myUid)) continue;
            logLine("killing stray runtime process pid=" + pid + " cmd=" + oneLine(cmd));
            killPid(pid);
        }
    }

    private static boolean allDigits(String value) {
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c < '0' || c > '9') return false;
        }
        return true;
    }

    private static boolean sameUid(int pid, int myUid) {
        String status = readSmallText(new File("/proc/" + pid + "/status"));
        if (status == null) return false;
        String[] lines = status.split("\n");
        for (String line : lines) {
            if (!line.startsWith("Uid:")) continue;
            String[] parts = line.substring(4).trim().split("\\s+");
            if (parts.length == 0) return false;
            try {
                return Integer.parseInt(parts[0]) == myUid;
            } catch (NumberFormatException e) {
                return false;
            }
        }
        return false;
    }

    private static void killPid(int pid) {
        try {
            Os.kill(pid, OsConstants.SIGKILL);
            return;
        } catch (Throwable ignored) {
        }
        try {
            Process k = new ProcessBuilder("/system/bin/kill", "-9", String.valueOf(pid))
                    .redirectErrorStream(true).start();
            k.waitFor();
        } catch (Throwable ignored) {
        }
    }

    private static String readSmallText(File f) {
        FileInputStream in = null;
        try {
            in = new FileInputStream(f);
            byte[] buf = new byte[2048];
            int n = in.read(buf);
            if (n <= 0) return "";
            return new String(buf, 0, n, UTF8);
        } catch (Throwable t) {
            return null;
        } finally {
            if (in != null) try { in.close(); } catch (IOException ignored) {}
        }
    }

    private boolean isHealthyService(int timeoutMs) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(STATUS_URL);
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            conn.setUseCaches(false);
            conn.setInstanceFollowRedirects(false);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("Cache-Control", "no-cache");
            int code = conn.getResponseCode();
            // WhaleLife 0.1.27 protects every API route, including /api/status,
            // with the console login cookie. With the default empty password a
            // healthy fresh server therefore answers 401 {"error":"请先登录"}
            // until qq.js logs in. Requiring HTTP 200 here made the runtime wait
            // 120s and kill an actually healthy service. Treat the authentic
            // 401 JSON as "WhaleLife web server is up"; 200 + core=running is
            // still accepted for older/unprotected instances.
            InputStream in = code == 200 ? conn.getInputStream() : (code == 401 ? conn.getErrorStream() : null);
            if (in == null) return false;
            StringBuilder sb = new StringBuilder();
            byte[] buf = new byte[4096];
            int total = 0;
            int n;
            while ((n = in.read(buf)) != -1 && total < 65536) {
                sb.append(new String(buf, 0, n, UTF8));
                total += n;
            }
            try {
                in.close();
            } catch (IOException ignored) {
            }
            if (code == 200) return looksLikeWhaleLife(sb.toString());
            if (code == 401) return looksLikeWhaleLifeAuthRequired(sb.toString());
            return false;
        } catch (Throwable t) {
            return false;
        } finally {
            if (conn != null) {
                try {
                    conn.disconnect();
                } catch (Throwable ignored) {
                }
            }
        }
    }

    /** WhaleLife /api/status returns {"core":"running","clock":...,"persona":...,"plugins":...}. */
    private static boolean looksLikeWhaleLife(String body) {
        if (body == null) return false;
        String text = body.trim();
        if (!text.startsWith("{")) return false;
        try {
            JSONObject o = new JSONObject(text);
            if (!"running".equals(o.optString("core"))) return false;
            return o.has("persona") || o.has("personaName") || o.has("plugins")
                    || o.has("memory") || o.has("clock") || o.has("models");
        } catch (Throwable t) {
            return false;
        }
    }

    /** /api/status without a console cookie: HTTP 401 {"error":"请先登录"}. */
    private static boolean looksLikeWhaleLifeAuthRequired(String body) {
        if (body == null) return false;
        String text = body.trim();
        if (!text.startsWith("{")) return false;
        try {
            JSONObject o = new JSONObject(text);
            String error = o.optString("error", "");
            return error.indexOf("请先登录") >= 0;
        } catch (Throwable t) {
            return false;
        }
    }

    // ------------------------------------------------------------------
    // State helpers
    // ------------------------------------------------------------------

    private void markReady(int gen, String msg) {
        if (!current(gen)) return;
        error = "";
        progress = 100;
        message = msg;
        state = STATE_READY;
        logTail = tail();
        logLine("READY: " + msg);
    }

    private void fail(int gen, String msg) {
        if (!current(gen)) return;
        String text = msg == null || msg.length() == 0 ? "初始化运行环境失败，请重试或重新初始化运行环境。" : msg;
        logLine("ERROR: " + oneLine(text));
        error = text;
        message = text;
        logTail = tailForError();
        state = STATE_ERROR;
    }

    private String describeFailure(Throwable t) {
        String msg = messageOf(t);
        String lower = msg.toLowerCase(Locale.US);
        if (lower.contains("enospc") || lower.contains("no space left") || lower.contains("disk full")
                || lower.contains("errno 28")) {
            return "存储空间不足：写入运行环境时磁盘已满，请清理手机空间后重试。";
        }
        return "初始化运行环境失败：" + msg + "。请点击「重试启动」，或「重新初始化运行环境（保留配置与记忆）」。";
    }

    private String describeExtractFailure(Throwable t, String what) {
        String msg = messageOf(t);
        String lower = msg.toLowerCase(Locale.US);
        if (lower.contains("enospc") || lower.contains("no space left") || lower.contains("disk full")
                || lower.contains("errno 28")) {
            return "存储空间不足：解压" + what + "时磁盘已满，请清理手机空间后重试。";
        }
        return "解压" + what + "失败：" + msg + "。可点击「重新初始化运行环境（保留配置与记忆）」重试。";
    }

    private void checkDiskSpace(int gen, File dir, String what) throws TarExtractor.AbortedException, RuntimeFailure {
        checkActive(gen);
        long available;
        try {
            StatFs stat = new StatFs(dir.getAbsolutePath());
            available = stat.getAvailableBytes();
        } catch (Throwable t) {
            return; // cannot determine; let the write fail with a concrete error
        }
        if (available < MIN_FREE_BYTES) {
            long availMb = available / (1024L * 1024L);
            long needMb = MIN_FREE_BYTES / (1024L * 1024L);
            throw new RuntimeFailure("存储空间不足：" + what + "至少需要 " + needMb + " MB 可用空间，当前仅剩 "
                    + availMb + " MB。请清理手机空间后重试。");
        }
    }

    private void checkActive(int gen) throws TarExtractor.AbortedException {
        if (!current(gen)) throw new TarExtractor.AbortedException();
    }

    private void softProgress(int gen, String newState, String newMessage, int newProgress, boolean force) {
        if (!current(gen)) return;
        long now = System.currentTimeMillis();
        if (!force && now - lastProgressAt < PROGRESS_THROTTLE_MS) return;
        lastProgressAt = now;
        state = newState;
        message = newMessage;
        progress = clampProgress(newProgress);
    }

    private void softState(int gen, String newState, String newMessage, int newProgress, boolean force) {
        softProgress(gen, newState, newMessage, newProgress, force);
    }

    private static int clampProgress(int p) {
        if (p < 0) return 0;
        if (p > 100) return 100;
        return p;
    }

    // ------------------------------------------------------------------
    // Rootfs extras: resolv.conf, DNS, asset fingerprints
    // ------------------------------------------------------------------

    private void writeResolvConf(File rootfsDir) {
        try {
            writeResolvInto(rootfsDir);
        } catch (Throwable t) {
            logLine("WARN: unable to write resolv.conf: " + messageOf(t));
        }
    }

    private void writeResolvInto(File rootfsDir) throws IOException {
        File etc = new File(rootfsDir, "etc");
        if (!etc.isDirectory() && !etc.mkdirs() && !etc.isDirectory()) {
            throw new IOException("无法创建 etc 目录");
        }
        File resolv = new File(etc, "resolv.conf");
        // Remove any existing file or symlink first so we never write through a
        // guest symlink to a host path.
        resolv.delete();
        if (resolv.exists()) TarExtractor.deleteRecursively(resolv);
        OutputStream out = new FileOutputStream(resolv);
        try {
            out.write(buildResolvConf().getBytes(ASCII));
            out.flush();
        } finally {
            out.close();
        }
        try {
            Os.chmod(resolv.getPath(), 0644);
        } catch (Throwable ignored) {
        }
    }

    private String buildResolvConf() {
        StringBuilder sb = new StringBuilder();
        List<String> servers = new ArrayList<String>();
        try {
            ConnectivityManager cm = (ConnectivityManager) appContext.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm != null) {
                Network network = cm.getActiveNetwork();
                if (network != null) {
                    LinkProperties lp = cm.getLinkProperties(network);
                    if (lp != null) {
                        List<InetAddress> dns = lp.getDnsServers();
                        if (dns != null) {
                            for (InetAddress address : dns) {
                                if (address == null) continue;
                                String host = address.getHostAddress();
                                if (host == null) continue;
                                int pct = host.indexOf('%');
                                if (pct >= 0) host = host.substring(0, pct);
                                if (host.length() == 0) continue;
                                if (!servers.contains(host)) servers.add(host);
                                if (servers.size() >= 4) break;
                            }
                        }
                    }
                }
            }
        } catch (Throwable ignored) {
            // Missing ACCESS_NETWORK_STATE or no active network: use fallback below.
        }
        if (servers.isEmpty()) {
            servers.add("223.5.5.5");
            servers.add("1.1.1.1");
        }
        for (String server : servers) {
            sb.append("nameserver ").append(server).append('\n');
        }
        return sb.toString();
    }

    private boolean assetExists(String name) {
        InputStream in = null;
        try {
            in = appContext.getAssets().open(name);
            return true;
        } catch (Throwable t) {
            return false;
        } finally {
            if (in != null) try { in.close(); } catch (IOException ignored) {}
        }
    }

    /** Uncompressed size of the asset entry (from the APK central directory), or -1. */
    private long assetLength(String name) {
        ZipFile zf = null;
        try {
            zf = new ZipFile(appContext.getPackageCodePath());
            ZipEntry e = zf.getEntry("assets/" + name);
            if (e != null && e.getSize() > 0) return e.getSize();
        } catch (Throwable ignored) {
        } finally {
            if (zf != null) try { zf.close(); } catch (IOException ignored) {}
        }
        return -1L;
    }

    /** Stable fingerprint of the bundled asset; used to detect APK upgrades. */
    private String assetFingerprint(String name) {
        ZipFile zf = null;
        try {
            zf = new ZipFile(appContext.getPackageCodePath());
            ZipEntry e = zf.getEntry("assets/" + name);
            if (e != null) {
                return "v1|" + e.getCrc() + "|" + e.getSize() + "|" + e.getCompressedSize();
            }
        } catch (Throwable ignored) {
        } finally {
            if (zf != null) try { zf.close(); } catch (IOException ignored) {}
        }
        return null;
    }

    // ------------------------------------------------------------------
    // Seccomp preference (per kernel version)
    // ------------------------------------------------------------------

    private String kernelKey() {
        String version = System.getProperty("os.version", "");
        return version == null ? "" : version;
    }

    private boolean noSeccompPreferred() {
        try {
            SharedPreferences sp = appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String key = kernelKey();
            return key.length() > 0 && key.equals(sp.getString(PREF_NO_SECCOMP_KERNEL, ""));
        } catch (Throwable t) {
            return false;
        }
    }

    private void saveNoSeccompPreference(boolean disabled) {
        try {
            SharedPreferences sp = appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            SharedPreferences.Editor editor = sp.edit();
            if (disabled) {
                editor.putString(PREF_NO_SECCOMP_KERNEL, kernelKey());
            } else {
                editor.remove(PREF_NO_SECCOMP_KERNEL);
            }
            editor.apply();
        } catch (Throwable ignored) {
        }
    }

    // ------------------------------------------------------------------
    // Logging (rolling runtime.log + in-memory tail for diagnostics)
    // ------------------------------------------------------------------

    private void resetTail() {
        synchronized (logLock) {
            tailBuffer.setLength(0);
            logTail = "";
        }
    }

    private void initLog(File file) {
        synchronized (logLock) {
            if (logFile != null && logFile.equals(file) && logWriter != null) return;
            closeLogLocked();
            logFile = file;
            openLogLocked();
        }
    }

    private void openLogLocked() {
        try {
            File parent = logFile.getParentFile();
            if (parent != null && !parent.isDirectory()) parent.mkdirs();
            logWriter = new PrintWriter(new OutputStreamWriter(new FileOutputStream(logFile, true), UTF8), true);
            logBytes = logFile.length();
        } catch (Throwable t) {
            logWriter = null;
            logBytes = 0L;
        }
    }

    private void closeLogLocked() {
        if (logWriter != null) {
            try {
                logWriter.close();
            } catch (Throwable ignored) {
            }
            logWriter = null;
        }
    }

    private void rotateLogLocked() {
        closeLogLocked();
        try {
            File old = new File(logFile.getPath() + ".1");
            if (old.exists()) old.delete();
            if (!logFile.renameTo(old)) logFile.delete();
        } catch (Throwable ignored) {
        }
        openLogLocked();
    }

    private void writeLogLocked(String text) {
        if (tailBuffer.length() + text.length() > TAIL_KEEP * 2) {
            tailBuffer.delete(0, Math.max(0, tailBuffer.length() - TAIL_KEEP));
        }
        tailBuffer.append(text);
        if (tailBuffer.length() > TAIL_KEEP * 2) {
            tailBuffer.delete(0, tailBuffer.length() - TAIL_KEEP);
        }
        logTail = tailBuffer.toString();
        if (logFile == null) return;
        try {
            if (logWriter == null) openLogLocked();
            if (logWriter != null) {
                logWriter.print(text);
                if (!text.endsWith("\n")) logWriter.println();
                logWriter.flush();
                logBytes += text.getBytes(UTF8).length;
                if (logBytes > MAX_LOG_BYTES) rotateLogLocked();
            }
        } catch (Throwable ignored) {
        }
    }

    private void logLine(String msg) {
        synchronized (logLock) {
            writeLogLocked("[" + timeFormat.format(new Date()) + "] " + msg + "\n");
        }
    }

    private void appendProcessLine(String line) {
        synchronized (logLock) {
            writeLogLocked(line + "\n");
        }
    }

    private String tail() {
        String t = logTail;
        return t == null ? "" : t;
    }

    private String tailForError() {
        String t = logTail;
        if (t == null) return "";
        if (t.length() > 4500) return t.substring(t.length() - 4500);
        return t;
    }

    // ------------------------------------------------------------------
    // Small utilities
    // ------------------------------------------------------------------

    private static void ensureDirectory(File dir) throws IOException {
        if (!dir.isDirectory() && !dir.mkdirs() && !dir.isDirectory()) {
            throw new IOException("无法创建目录：" + dir.getPath());
        }
    }

    private static void cleanStale(File dir, String prefix) {
        try {
            File[] files = dir.listFiles();
            if (files == null) return;
            for (File f : files) {
                if (f.getName().startsWith(prefix)) TarExtractor.deleteRecursively(f);
            }
        } catch (Throwable ignored) {
        }
    }

    private static void sleepQuietly(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private static String messageOf(Throwable t) {
        if (t == null) return "未知错误";
        String m = t.getMessage();
        if (m == null || m.length() == 0) m = t.getClass().getSimpleName();
        return m;
    }

    private static String oneLine(String s) {
        if (s == null) return "";
        return s.replace('\r', ' ').replace('\n', ' ').trim();
    }

    private static String joinArgs(List<String> args) {
        StringBuilder sb = new StringBuilder();
        for (String a : args) {
            if (sb.length() > 0) sb.append(' ');
            if (a.indexOf(' ') >= 0) sb.append('"').append(a).append('"');
            else sb.append(a);
        }
        return sb.toString();
    }
}
