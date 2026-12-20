package com.whalelife.whalechat;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.animation.DecelerateInterpolator;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * 哦鲸鲸 (Oh Whale) v11.58.0.
 *
 * Full-screen native shell around the built-in WhaleLife console. The runtime
 * (Ubuntu + Node inside PRoot) is unpacked and managed by {@link RuntimeManager};
 * this Activity only shows the boot page until the local service is ready and
 * then loads http://127.0.0.1:9270/#chat with the blue-and-white glass skin from
 * assets/qq.css and assets/qq.js.
 *
 * Added in 11.46.0: built-in runtime boot page, DeepSeek login/recharge overlay
 * WebView, plugin ZIP installer, immersive sticky navigation bar hiding.
 */
public class MainActivity extends Activity {
    private static final String TAG = "OhWhale";
    private static final String BASE = "http://127.0.0.1:9270/";
    private static final String HOME = BASE + "#chat";
    private static final String AD_URL = "https://b23.tv/zXGKhqt";
    // In-app data pages (boot / offline) are loaded with this same-origin base
    // instead of BASE. Navigating from a page whose URL is exactly "/" to
    // HOME ("/#chat") is only a same-document fragment change, so WebView never
    // requests WhaleLife's HTML and the boot page stays at 100% forever.
    // Starting from a non-existent path makes location.replace(HOME) a real
    // cross-document navigation to "/".
    private static final String PAGE_BASE = BASE + "__ohwhale_page__";
    private static final String VERSION = "11.58.0";
    private static final int FILE_CHOOSER_REQUEST = 1001;
    private static final int STORAGE_PERMISSION_REQUEST = 1002;
    private static final int OVERLAY_FILE_CHOOSER_REQUEST = 1003;
    private static final int PLUGIN_ZIP_REQUEST = 1004;
    private static final long PLUGIN_MAX_ZIP_BYTES = 256L * 1024L * 1024L;
    private static final String DEPLOY_ASSET = "deploy/ohwhale-webtoapp-0.1.27.zip";
    private static final String DEPLOY_FILE = "ohwhale-webtoapp-0.1.27.zip";
    private static final String DEPLOY_REL_DIR = "OhWhale";
    private static final long COVER_TIMEOUT_MS = 15000L;
    private static final long COVER_MIN_SHOW_MS = 460L;
    private static final long COVER_HIDE_MS = 260L;
    private static final String DOWNLOAD_DEFAULT_FILENAME = "whalelife-memory.whalemem";
    private static final int DOWNLOAD_FILENAME_MAX = 120;
    private static final int DOWNLOAD_CONNECT_TIMEOUT_MS = 15000;
    private static final int DOWNLOAD_READ_TIMEOUT_MS = 120000;
    private static final int DOWNLOAD_SUBDIR_MAX_DEPTH = 2;
    private static final int DEFAULT_STATUS_BAR_BG = Color.parseColor("#EFFAFF");
    private static final int DEFAULT_COVER_BG = Color.parseColor("#DFF5FC");
    private static final int DEFAULT_COVER_ACCENT = Color.parseColor("#0C6F8C");
    private static final String THEME_PREFS = "ohwhale_theme";
    private static final String PREF_STATUS_BAR_COLOR = "statusBarColor";
    private static final String PREF_COVER_BACKGROUND = "coverBackground";
    private static final String PREF_COVER_ACCENT = "coverAccent";

    private FrameLayout rootView;
    private WebView webView;
    private View loadingCoverView;
    private WindowInsets lastRootInsets;
    private int appliedRootTopPadding = -1;
    private ValueCallback<Uri[]> filePathCallback;

    private Handler uiHandler;
    private FrameLayout overlayView;
    private WebView overlayWebView;
    private TextView overlayTitleView;
    private ValueCallback<Uri[]> overlayFilePathCallback;
    private boolean overlayAutoCloseScheduled;
    private String overlayAutoCloseReason;
    private boolean bootShowing;
    private boolean pendingRuntimeRestarted;
    private boolean pluginPickerBusy;

    private int themeStatusBarColor = DEFAULT_STATUS_BAR_BG;
    private int themeCoverBg = DEFAULT_COVER_BG;
    private int themeCoverAccent = DEFAULT_COVER_ACCENT;
    private TextView coverTitleView;
    private TextView coverSubtitleView;
    private TextView coverAdView;
    private GradientDrawable coverAdDrawable;
    private boolean coverHiding;
    private long coverShownAt;

    private TextToSpeech tts;
    private boolean ttsInitializing;
    private boolean ttsReady;
    private volatile boolean ttsDestroyed;
    private String pendingTtsText;
    private volatile String ttsLastUtteranceId;
    private int ttsRequestSequence;

    private final Runnable overlayAutoCloseRunnable = new Runnable() {
        @Override
        public void run() {
            if (overlayView == null) return;
            closeOverlayInternal(overlayAutoCloseReason == null ? "login-success" : overlayAutoCloseReason, true);
        }
    };

    private final Runnable immersiveReapply = new Runnable() {
        @Override
        public void run() {
            applyImmersive();
        }
    };

    private final Runnable coverTimeoutRunnable = new Runnable() {
        @Override
        public void run() {
            hideLoadingCoverInternal();
        }
    };

    private final Runnable coverHideStartRunnable = new Runnable() {
        @Override
        public void run() {
            startCoverHideAnimation();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        uiHandler = new Handler(Looper.getMainLooper());
        loadThemeChrome();

        webView = new WebView(this);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        webView.setBackgroundColor(Color.parseColor("#DDEEFF"));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setUserAgentString(settings.getUserAgentString() + " OhWhale/" + VERSION);

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(webView, true);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String host = uri == null ? null : uri.getHost();
                if ("127.0.0.1".equals(host) || "localhost".equals(host)) {
                    return false;
                }
                String scheme = uri == null ? null : uri.getScheme();
                if ("http".equals(scheme) || "https".equals(scheme)) {
                    openExternalLink(uri == null ? null : uri.toString());
                    return true;
                }
                return false;
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                super.onPageStarted(view, url, favicon);
                // Any real local page (e.g. /#chat) means the boot page is gone.
                // PAGE_BASE is the only in-app data-page URL; WebView may omit
                // the "#chat" fragment here, so do not require url != BASE.
                if (url != null && url.startsWith(BASE) && !url.startsWith(PAGE_BASE)) {
                    bootShowing = false;
                    // Mask the unskinned webpage until qq.js reports the skin is
                    // applied (pageReady), with a safety timeout.
                    showLoadingCoverInternal();
                }
            }

            @Override
            public void onPageCommitVisible(WebView view, String url) {
                // Apply the brand skin as soon as the document exists so the
                // console does not flash its desktop layout on a phone.
                injectQQ(view);
            }

            @Override
            public void onPageFinished(final WebView view, String url) {
                injectQQ(view);
                // The console boots asynchronously and may render its login or
                // chat screen after this callback; try again shortly after.
                view.postDelayed(new Runnable() {
                    @Override
                    public void run() {
                        injectQQ(view);
                    }
                }, 900);
                view.postDelayed(new Runnable() {
                    @Override
                    public void run() {
                        injectQQ(view);
                    }
                }, 2400);
                if (!bootShowing && url != null && url.startsWith(BASE) && !url.startsWith(PAGE_BASE)
                        && pendingRuntimeRestarted) {
                    pendingRuntimeRestarted = false;
                    view.postDelayed(new Runnable() {
                        @Override
                        public void run() {
                            if (!bootShowing) sendNativeEvent("{\"type\":\"runtime-restarted\"}");
                        }
                    }, 800);
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (bootShowing) return;
                if (request != null && request.isForMainFrame()) {
                    showOffline(view);
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(
                    WebView view,
                    ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                return launchFileChooser(callback, params, false);
            }
        });

        rootView = new FrameLayout(this);
        // Status bar area is painted with the theme's #EAF4FF behind the
        // inset padding on edge-to-edge devices; the WebView keeps #DDEEFF.
        rootView.setBackgroundColor(themeStatusBarColor);
        rootView.addView(webView);
        loadingCoverView = buildLoadingCover();
        rootView.addView(loadingCoverView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        loadingCoverView.setVisibility(View.GONE);
        setContentView(rootView);

        webView.addJavascriptInterface(new NativeBridge(), "OhWhaleNative");
        setupWindowInsets();
        setupImmersive();
        if (Build.VERSION.SDK_INT < 29
                && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { Manifest.permission.WRITE_EXTERNAL_STORAGE }, STORAGE_PERMISSION_REQUEST);
        }
        startKeepAliveService();
        // Application-level singleton: safe to call on every Activity creation.
        RuntimeManager.getInstance(getApplicationContext()).ensureStarted();
        loadBootPage();
    }

    private void startKeepAliveService() {
        try {
            Intent service = new Intent(this, KeepAliveService.class);
            if (Build.VERSION.SDK_INT >= 26) {
                startForegroundService(service);
            } else {
                startService(service);
            }
        } catch (Exception error) {
            Log.w(TAG, "Unable to start keep-alive service", error);
        }
    }

    // ------------------------------------------------------------------
    // JS bridge
    // ------------------------------------------------------------------

    private class NativeBridge {
        @JavascriptInterface
        public String exportDeployPackage() {
            return exportDeployPackageInternal();
        }

        /**
         * Starts a background GET from the local Oh Whale service and streams
         * the response into the shared Downloads directory. Returns true once
         * the task is accepted; the result is delivered via a Toast and the
         * "download" native event. Null/empty filename uses the default
         * whalelife-memory.whalemem name.
         */
        @JavascriptInterface
        public boolean downloadUrl(final String url, final String filename, final String subdir) {
            if (isFinishing() || isDestroyed()) return false;
            final String safeUrl = validateLocalDownloadUrl(url);
            if (safeUrl == null) return false;
            final String safeSubdir = sanitizeDownloadSubdir(subdir);
            if (safeSubdir == null) return false;
            final String safeFilename = sanitizeDownloadFilename(filename);
            try {
                Thread worker = new Thread(new Runnable() {
                    @Override
                    public void run() {
                        runDownloadUrl(safeUrl, safeFilename, safeSubdir);
                    }
                }, "OhWhaleDownload");
                worker.start();
            } catch (Throwable error) {
                Log.w(TAG, "Unable to start download", error);
                return false;
            }
            return true;
        }

        @JavascriptInterface
        public void copyText(final String text) {
            if (text == null) return;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                        if (clipboard != null) {
                            clipboard.setPrimaryClip(ClipData.newPlainText("OhWhale", text));
                        }
                    } catch (Exception error) {
                        Log.w(TAG, "Unable to copy text", error);
                    }
                }
            });
        }

        /** Cached runtime snapshot JSON; safe and non-blocking on the JS bridge thread. */
        @JavascriptInterface
        public String getRuntimeState() {
            return RuntimeManager.getInstance(getApplicationContext()).getStateJson();
        }

        @JavascriptInterface
        public void retryRuntime() {
            RuntimeManager.getInstance(getApplicationContext()).retryRuntime();
        }

        @JavascriptInterface
        public void resetRuntime() {
            RuntimeManager.getInstance(getApplicationContext()).resetRuntime();
        }

        /**
         * Restarts the built-in runtime and shows the boot page; when the new
         * service is ready the boot page navigates back to /#chat and the app
         * receives a runtime-restarted native event.
         */
        @JavascriptInterface
        public void restartRuntime() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    pendingRuntimeRestarted = true;
                    loadBootPage();
                    RuntimeManager.getInstance(getApplicationContext()).restartRuntime();
                }
            });
        }

        @JavascriptInterface
        public void openDeepSeekLogin(final String url) {
            openOverlay(url, true);
        }

        @JavascriptInterface
        public void openDeepSeekRecharge(final String url) {
            openOverlay(url, false);
        }

        /** Opens the system document picker to install a plugin ZIP. */
        @JavascriptInterface
        public void pickPluginZip() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    launchPluginPicker();
                }
            });
        }

        /**
         * Hides the native loading cover once qq.js has injected and applied the
         * Oh Whale skin (or whenever the page is ready for the user).
         */
        @JavascriptInterface
        public void pageReady() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    hideLoadingCoverInternal();
                }
            });
        }

        /**
         * Immediately shows the native loading cover; qq.js calls this before
         * location.reload() so the raw webpage never flashes.
         */
        @JavascriptInterface
        public void showLoadingCover() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    showLoadingCoverInternal();
                }
            });
        }

        /**
         * Speaks text with the Android TextToSpeech engine. Returns false for
         * empty input or after the Activity has been destroyed.
         */
        @JavascriptInterface
        public boolean speakText(final String text) {
            if (text == null || text.trim().length() == 0) return false;
            if (ttsDestroyed) return false;
            if (Looper.myLooper() == Looper.getMainLooper()) {
                return speakTextOnUiThread(text);
            }
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    speakTextOnUiThread(text);
                }
            });
            return true;
        }

        @JavascriptInterface
        public void stopSpeaking() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    stopSpeakingInternal();
                }
            });
        }

        /** Opens the system share chooser for plain text. */
        @JavascriptInterface
        public boolean shareText(final String text) {
            if (text == null || text.trim().length() == 0) return false;
            if (isFinishing() || isDestroyed()) return false;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    shareTextInternal(text);
                }
            });
            return true;
        }

        /**
         * Applies the WebView theme colors to the native status bar and loading
         * cover. Null / empty / malformed values are ignored.
         */
        @JavascriptInterface
        public void setThemeChrome(final String statusBarColor,
                                   final String coverBackground,
                                   final String coverAccent) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (isFinishing() || isDestroyed()) return;
                    applyThemeChrome(statusBarColor, coverBackground, coverAccent);
                }
            });
        }
    }

    // ------------------------------------------------------------------
    // Native TextToSpeech / system share
    // ------------------------------------------------------------------

    private boolean speakTextOnUiThread(String rawText) {
        if (ttsDestroyed) return false;
        String text = rawText == null ? "" : rawText.trim();
        if (text.length() == 0) return false;
        if (tts != null && ttsReady) {
            return speakTextWithEngine(text);
        }
        pendingTtsText = text;
        if (!ttsInitializing) initTts();
        return true;
    }

    private void initTts() {
        if (ttsDestroyed || ttsInitializing) return;
        ttsInitializing = true;
        try {
            tts = new TextToSpeech(this, new TextToSpeech.OnInitListener() {
                @Override
                public void onInit(final int status) {
                    postToMainThread(new Runnable() {
                        @Override
                        public void run() {
                            handleTtsInit(status);
                        }
                    });
                }
            });
        } catch (Throwable error) {
            ttsInitializing = false;
            tts = null;
            pendingTtsText = null;
            Log.w(TAG, "Unable to create TextToSpeech", error);
            sendTtsEvent("error", "语音合成初始化失败：" + messageOf(error));
        }
    }

    private void handleTtsInit(int status) {
        if (ttsDestroyed) return;
        ttsInitializing = false;
        if (status != TextToSpeech.SUCCESS || tts == null) {
            releaseTts();
            sendTtsEvent("error", "语音合成初始化失败");
            return;
        }
        try {
            if (tts.isLanguageAvailable(Locale.CHINA) >= TextToSpeech.LANG_AVAILABLE) {
                tts.setLanguage(Locale.CHINA);
            } else if (tts.isLanguageAvailable(Locale.CHINESE) >= TextToSpeech.LANG_AVAILABLE) {
                tts.setLanguage(Locale.CHINESE);
            } else {
                tts.setLanguage(Locale.getDefault());
            }
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override
                public void onStart(String utteranceId) {
                }

                @Override
                public void onDone(String utteranceId) {
                    if (ttsDestroyed) return;
                    if (utteranceId != null && utteranceId.equals(ttsLastUtteranceId)) {
                        ttsLastUtteranceId = null;
                        sendTtsEvent("done", null);
                    }
                }

                @Override
                public void onError(String utteranceId) {
                    if (ttsDestroyed) return;
                    sendTtsEvent("error", "朗读失败");
                }
            });
            ttsReady = true;
            String pending = pendingTtsText;
            pendingTtsText = null;
            if (pending != null) speakTextWithEngine(pending);
        } catch (Throwable error) {
            Log.w(TAG, "Unable to configure TextToSpeech", error);
            releaseTts();
            sendTtsEvent("error", "语音合成初始化失败：" + messageOf(error));
        }
    }

    private boolean speakTextWithEngine(String text) {
        if (ttsDestroyed || tts == null) return false;
        try {
            int maxLength = TextToSpeech.getMaxSpeechInputLength();
            if (maxLength <= 0) maxLength = 4000;
            List<String> chunks = splitTtsText(text, maxLength);
            if (chunks.isEmpty()) return false;
            int requestId = ++ttsRequestSequence;
            ttsLastUtteranceId = "ohwhale-tts-" + requestId + "-" + (chunks.size() - 1);
            int queueMode = TextToSpeech.QUEUE_FLUSH;
            for (int i = 0; i < chunks.size(); i++) {
                String utteranceId = "ohwhale-tts-" + requestId + "-" + i;
                int result = tts.speak(chunks.get(i), queueMode, null, utteranceId);
                queueMode = TextToSpeech.QUEUE_ADD;
                if (result != TextToSpeech.SUCCESS) {
                    ttsLastUtteranceId = null;
                    try {
                        tts.stop();
                    } catch (Throwable ignored) {
                    }
                    sendTtsEvent("error", "朗读失败（错误码 " + result + "）");
                    return false;
                }
            }
            return true;
        } catch (Throwable error) {
            Log.w(TAG, "Unable to speak text", error);
            ttsLastUtteranceId = null;
            sendTtsEvent("error", "朗读失败：" + messageOf(error));
            return false;
        }
    }

    private void stopSpeakingInternal() {
        pendingTtsText = null;
        ttsLastUtteranceId = null;
        if (tts != null) {
            try {
                tts.stop();
            } catch (Throwable ignored) {
            }
        }
    }

    private void releaseTts() {
        TextToSpeech engine = tts;
        tts = null;
        ttsReady = false;
        ttsInitializing = false;
        pendingTtsText = null;
        ttsLastUtteranceId = null;
        if (engine != null) {
            try {
                engine.stop();
            } catch (Throwable ignored) {
            }
            try {
                engine.shutdown();
            } catch (Throwable ignored) {
            }
        }
    }

    private void sendTtsEvent(String status, String message) {
        final String payload;
        try {
            JSONObject event = new JSONObject();
            event.put("type", "tts");
            event.put("status", status);
            if (message != null) event.put("message", message);
            payload = event.toString();
        } catch (Throwable error) {
            Log.w(TAG, "Unable to build tts event", error);
            return;
        }
        postToMainThread(new Runnable() {
            @Override
            public void run() {
                sendNativeEvent(payload);
            }
        });
    }

    private void postToMainThread(final Runnable action) {
        if (action == null) return;
        if (Looper.myLooper() == Looper.getMainLooper()) {
            action.run();
        } else if (uiHandler != null) {
            uiHandler.post(action);
        }
    }

    private static List<String> splitTtsText(String text, int maxLength) {
        List<String> chunks = new ArrayList<String>();
        if (text == null) return chunks;
        int limit = maxLength > 0 ? maxLength : 4000;
        int length = text.length();
        int start = 0;
        while (start < length) {
            int end = Math.min(start + limit, length);
            if (end < length) {
                int cut = findTtsBreak(text, start, end, limit);
                if (cut > start && cut <= end) end = cut;
            }
            if (end > start && end < length
                    && Character.isHighSurrogate(text.charAt(end - 1))
                    && Character.isLowSurrogate(text.charAt(end))) {
                end--;
            }
            if (end <= start) end = Math.min(start + limit, length);
            String chunk = text.substring(start, end).trim();
            if (chunk.length() > 0) chunks.add(chunk);
            start = end;
        }
        return chunks;
    }

    private static int findTtsBreak(String text, int start, int end, int limit) {
        int sentenceStart = Math.max(start + 1, end - Math.max(1, limit / 4));
        for (int i = end - 1; i >= sentenceStart; i--) {
            char c = text.charAt(i);
            if (c == '。' || c == '！' || c == '？' || c == '；' || c == '!'
                    || c == '?' || c == ';' || c == '\n') {
                return i + 1;
            }
        }
        int clauseStart = Math.max(start + 1, end - Math.max(1, limit / 8));
        for (int i = end - 1; i >= clauseStart; i--) {
            char c = text.charAt(i);
            if (c == '，' || c == ',' || c == '、' || c == '：' || c == ':' || c == ' ') {
                return i + 1;
            }
        }
        return end;
    }

    private void shareTextInternal(String text) {
        if (isFinishing() || isDestroyed()) return;
        try {
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("text/plain");
            send.putExtra(Intent.EXTRA_TEXT, text);
            Intent chooser = Intent.createChooser(send, "转发到");
            startActivity(chooser);
        } catch (Throwable error) {
            Log.w(TAG, "Unable to open share sheet", error);
            try {
                Toast.makeText(this, "未找到可用的分享应用", Toast.LENGTH_SHORT).show();
            } catch (Throwable ignored) {
            }
        }
    }

    // ------------------------------------------------------------------
    // Boot / offline pages
    // ------------------------------------------------------------------

    /** Opens an external link in the system browser; never throws if none exists. */
    private void openExternalLink(String url) {
        if (url == null || url.trim().length() == 0) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url.trim())));
        } catch (Exception error) {
            Log.w(TAG, "Unable to open external URL", error);
            try {
                Toast.makeText(this, "未找到可用的浏览器", Toast.LENGTH_SHORT).show();
            } catch (Throwable ignored) {
            }
        }
    }

    private void loadBootPage() {
        if (webView == null) return;
        bootShowing = true;
        hideLoadingCoverInternal();
        try {
            webView.stopLoading();
        } catch (Throwable ignored) {
        }
        webView.loadDataWithBaseURL(PAGE_BASE, Pages.boot(VERSION), "text/html", "utf-8", null);
        applyImmersive();
    }

    private void showOffline(WebView view) {
        if (view == null) return;
        bootShowing = false;
        hideLoadingCoverInternal();
        view.loadDataWithBaseURL(PAGE_BASE, Pages.offline(VERSION), "text/html", "utf-8", null);
    }

    // ------------------------------------------------------------------
    // Native loading cover (masks the raw webpage on entry / reload)
    // ------------------------------------------------------------------

    private View buildLoadingCover() {
        FrameLayout cover = new FrameLayout(this);
        cover.setBackgroundColor(themeCoverBg);
        cover.setClickable(true);
        cover.setFocusable(true);

        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setGravity(Gravity.CENTER_HORIZONTAL);
        column.setPadding(dp(24), 0, dp(24), 0);

        ImageView badge = new ImageView(this);
        badge.setScaleType(ImageView.ScaleType.CENTER_CROP);
        badge.setImageResource(R.drawable.ohwhale_cover);
        badge.setContentDescription("哦鲸鲸封面");
        GradientDrawable badgeBackground = new GradientDrawable();
        badgeBackground.setShape(GradientDrawable.RECTANGLE);
        badgeBackground.setCornerRadius(dp(26));
        badgeBackground.setColor(Color.WHITE);
        badge.setBackground(badgeBackground);
        badge.setClipToOutline(true);
        column.addView(badge, new LinearLayout.LayoutParams(dp(92), dp(92)));

        TextView title = new TextView(this);
        title.setText("哦鲸鲸");
        title.setTextColor(isDarkThemeColor(themeCoverBg)
                ? Color.WHITE : Color.parseColor("#142A55"));
        title.setTextSize(22f);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        titleParams.topMargin = dp(2);
        column.addView(title, titleParams);
        coverTitleView = title;

        TextView subtitle = new TextView(this);
        subtitle.setText("正在加载…");
        subtitle.setTextColor(isDarkThemeColor(themeCoverBg)
                ? Color.parseColor("#C7D8F2") : Color.parseColor("#5B7194"));
        subtitle.setTextSize(13f);
        subtitle.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams subtitleParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        subtitleParams.topMargin = dp(6);
        column.addView(subtitle, subtitleParams);
        coverSubtitleView = subtitle;

        TextView ad = new TextView(this);
        ad.setText("广告 · 点击用系统浏览器打开\n开摆是核心理念的个人空间-哔哩哔哩");
        ad.setContentDescription("广告：开摆是核心理念的个人空间-哔哩哔哩，点击用系统浏览器打开");
        ad.setTextColor(isDarkThemeColor(themeCoverAccent)
                ? Color.WHITE : Color.parseColor("#0F1B33"));
        ad.setTextSize(14.5f);
        ad.setTypeface(Typeface.DEFAULT_BOLD);
        ad.setGravity(Gravity.CENTER);
        ad.setLineSpacing(0f, 1.3f);
        ad.setPadding(dp(18), dp(14), dp(18), dp(14));
        GradientDrawable adBackground = new GradientDrawable();
        adBackground.setCornerRadius(dp(20));
        adBackground.setColor(themeCoverAccent);
        adBackground.setStroke(Math.max(1, dp(1)), Color.argb(150, 255, 255, 255));
        ad.setBackground(adBackground);
        ad.setClickable(true);
        ad.setFocusable(true);
        ad.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                openExternalLink(AD_URL);
            }
        });
        LinearLayout.LayoutParams adParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        adParams.topMargin = dp(28);
        column.addView(ad, adParams);
        coverAdView = ad;
        coverAdDrawable = adBackground;

        cover.addView(column, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER));
        return cover;
    }

    /** Keeps the loading cover static (no entry decoration animations). */
    private void resetCoverVisualState() {
        coverHiding = false;
        if (loadingCoverView == null) return;
        loadingCoverView.animate().cancel();
        loadingCoverView.setAlpha(1f);
        loadingCoverView.setScaleX(1f);
        loadingCoverView.setScaleY(1f);
    }

    private void startCoverHideAnimation() {
        if (uiHandler != null) uiHandler.removeCallbacks(coverHideStartRunnable);
        if (loadingCoverView == null || loadingCoverView.getVisibility() != View.VISIBLE) {
            coverHiding = false;
            return;
        }
        coverHiding = true;
        loadingCoverView.animate().cancel();
        loadingCoverView.animate()
                .alpha(0f)
                .scaleX(1.025f)
                .scaleY(1.025f)
                .setDuration(COVER_HIDE_MS)
                .setInterpolator(new DecelerateInterpolator())
                .withEndAction(new Runnable() {
                    @Override
                    public void run() {
                        if (!coverHiding) return;
                        if (loadingCoverView != null) {
                            loadingCoverView.setVisibility(View.GONE);
                            loadingCoverView.setAlpha(1f);
                            loadingCoverView.setScaleX(1f);
                            loadingCoverView.setScaleY(1f);
                        }
                        coverHiding = false;
                    }
                })
                .start();
    }

    // ------------------------------------------------------------------
    // Theme chrome (status bar / loading cover colors persisted across launches)
    // ------------------------------------------------------------------

    private void loadThemeChrome() {
        try {
            SharedPreferences prefs = getSharedPreferences(THEME_PREFS, MODE_PRIVATE);
            themeStatusBarColor = prefs.getInt(PREF_STATUS_BAR_COLOR, DEFAULT_STATUS_BAR_BG);
            themeCoverBg = prefs.getInt(PREF_COVER_BACKGROUND, DEFAULT_COVER_BG);
            themeCoverAccent = prefs.getInt(PREF_COVER_ACCENT, DEFAULT_COVER_ACCENT);
        } catch (Throwable error) {
            Log.w(TAG, "Unable to load theme chrome colors", error);
        }
    }

    private void applyThemeChrome(String statusBarValue, String coverBackgroundValue,
                                  String coverAccentValue) {
        Integer statusBar = parseThemeColor(statusBarValue);
        Integer coverBackground = parseThemeColor(coverBackgroundValue);
        Integer coverAccent = parseThemeColor(coverAccentValue);
        if (statusBar == null && coverBackground == null && coverAccent == null) return;
        if (statusBar != null) themeStatusBarColor = statusBar;
        if (coverBackground != null) themeCoverBg = coverBackground;
        if (coverAccent != null) themeCoverAccent = coverAccent;
        persistThemeChrome();
        applyThemeChromeToUi();
    }

    private void persistThemeChrome() {
        try {
            getSharedPreferences(THEME_PREFS, MODE_PRIVATE).edit()
                    .putInt(PREF_STATUS_BAR_COLOR, themeStatusBarColor)
                    .putInt(PREF_COVER_BACKGROUND, themeCoverBg)
                    .putInt(PREF_COVER_ACCENT, themeCoverAccent)
                    .apply();
        } catch (Throwable error) {
            Log.w(TAG, "Unable to persist theme chrome colors", error);
        }
    }

    private void applyThemeChromeToUi() {
        if (rootView != null) rootView.setBackgroundColor(themeStatusBarColor);
        try {
            getWindow().setStatusBarColor(themeStatusBarColor);
        } catch (Throwable ignored) {
        }
        applyCoverColors();
        applyImmersive();
    }

    private void applyCoverColors() {
        boolean darkCover = isDarkThemeColor(themeCoverBg);
        if (loadingCoverView != null) loadingCoverView.setBackgroundColor(themeCoverBg);
        if (coverTitleView != null) {
            coverTitleView.setTextColor(darkCover ? Color.WHITE : Color.parseColor("#142A55"));
        }
        if (coverSubtitleView != null) {
            coverSubtitleView.setTextColor(darkCover
                    ? Color.parseColor("#C7D8F2") : Color.parseColor("#5B7194"));
        }
        if (coverAdDrawable != null) {
            coverAdDrawable.setColor(themeCoverAccent);
        }
        if (coverAdView != null) {
            coverAdView.setTextColor(isDarkThemeColor(themeCoverAccent)
                    ? Color.WHITE : Color.parseColor("#0F1B33"));
        }
    }

    private static Integer parseThemeColor(String value) {
        if (value == null) return null;
        String raw = value.trim();
        if (raw.length() != 7 && raw.length() != 9) return null;
        if (raw.charAt(0) != '#') return null;
        for (int i = 1; i < raw.length(); i++) {
            char c = raw.charAt(i);
            boolean hex = (c >= '0' && c <= '9')
                    || (c >= 'a' && c <= 'f')
                    || (c >= 'A' && c <= 'F');
            if (!hex) return null;
        }
        try {
            return Color.parseColor(raw);
        } catch (Throwable error) {
            return null;
        }
    }

    private static boolean isDarkThemeColor(int color) {
        double luminance = (0.299 * Color.red(color)
                + 0.587 * Color.green(color)
                + 0.114 * Color.blue(color)) / 255.0;
        return luminance < 0.5;
    }

    private void showLoadingCoverInternal() {
        if (loadingCoverView == null) return;
        // Do not call bringToFront(): the overlay WebView is added after this
        // cover and must stay above it.
        if (uiHandler != null) uiHandler.removeCallbacks(coverHideStartRunnable);
        boolean restart = coverHiding || loadingCoverView.getVisibility() != View.VISIBLE;
        coverHiding = false;
        loadingCoverView.setVisibility(View.VISIBLE);
        if (restart || coverShownAt == 0L) {
            coverShownAt = SystemClock.uptimeMillis();
            resetCoverVisualState();
        }
        if (uiHandler != null) {
            uiHandler.removeCallbacks(coverTimeoutRunnable);
            uiHandler.postDelayed(coverTimeoutRunnable, COVER_TIMEOUT_MS);
        }
    }

    private void hideLoadingCoverInternal() {
        if (uiHandler != null) uiHandler.removeCallbacks(coverTimeoutRunnable);
        if (loadingCoverView == null || loadingCoverView.getVisibility() != View.VISIBLE) {
            coverHiding = false;
            return;
        }
        if (coverHiding) return;
        coverHiding = true;
        long elapsed = coverShownAt == 0L ? Long.MAX_VALUE : SystemClock.uptimeMillis() - coverShownAt;
        long remain = COVER_MIN_SHOW_MS - elapsed;
        if (remain > 0 && uiHandler != null) {
            uiHandler.postDelayed(coverHideStartRunnable, remain);
        } else {
            startCoverHideAnimation();
        }
    }

    // ------------------------------------------------------------------
    // Window insets: keep content below the status bar / display cutout
    // ------------------------------------------------------------------

    private void setupWindowInsets() {
        if (rootView == null) return;
        rootView.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                lastRootInsets = insets;
                updateRootTopPadding(insets);
                return insets;
            }
        });
        // The window location is only final after layout; re-evaluate once laid
        // out so a system that already offsets content below the status bar is
        // never double-padded.
        rootView.addOnLayoutChangeListener(new View.OnLayoutChangeListener() {
            @Override
            public void onLayoutChange(View v, int left, int top, int right, int bottom,
                                       int oldLeft, int oldTop, int oldRight, int oldBottom) {
                if (lastRootInsets != null) updateRootTopPadding(lastRootInsets);
            }
        });
        rootView.requestApplyInsets();
    }

    private void updateRootTopPadding(WindowInsets insets) {
        if (rootView == null) return;
        int desiredTop = 0;
        if (insets != null) {
            desiredTop = Math.max(0, insets.getSystemWindowInsetTop());
            if (Build.VERSION.SDK_INT >= 28) {
                android.view.DisplayCutout cutout = insets.getDisplayCutout();
                if (cutout != null) {
                    desiredTop = Math.max(desiredTop, Math.max(0, cutout.getSafeInsetTop()));
                }
            }
        }
        int screenTop = 0;
        try {
            int[] location = new int[2];
            rootView.getLocationOnScreen(location);
            screenTop = location[1];
        } catch (Throwable ignored) {
        }
        // If the window already starts the content at/below the status bar
        // (classic decor fit), do not add duplicate top padding.
        int extraTop = Math.max(0, desiredTop - Math.max(0, screenTop));
        if (appliedRootTopPadding == extraTop) return;
        appliedRootTopPadding = extraTop;
        rootView.setPadding(rootView.getPaddingLeft(), extraTop,
                rootView.getPaddingRight(), rootView.getPaddingBottom());
    }

    /** Evaluates a guarded OhWhale.onNativeEvent(<json string>) call in the main WebView. */
    private void sendNativeEvent(String json) {
        if (webView == null || json == null) return;
        try {
            String script = "(function(){try{if(window.OhWhale&&window.OhWhale.onNativeEvent){"
                    + "window.OhWhale.onNativeEvent(" + JSONObject.quote(json) + ");}}catch(e){}})();";
            webView.evaluateJavascript(script, null);
        } catch (Throwable t) {
            Log.w(TAG, "Unable to deliver native event", t);
        }
    }

    // ------------------------------------------------------------------
    // DeepSeek login / recharge overlay WebView
    // ------------------------------------------------------------------

    private int dp(int value) {
        return (int) (value * getResources().getDisplayMetrics().density + 0.5f);
    }

    private void openOverlay(final String url, final boolean loginMode) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                openOverlayInternal(url, loginMode);
            }
        });
    }

    private void openOverlayInternal(String rawUrl, boolean loginMode) {
        if (rawUrl == null || rootView == null) return;
        String url = rawUrl.trim();
        if (url.length() == 0) return;
        if (url.startsWith("/")) url = "http://127.0.0.1:9270" + url;
        Uri uri = Uri.parse(url);
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.US);
        if (scheme.length() == 0) {
            // Tolerate scheme-less URLs such as "platform.deepseek.com/..." from JS.
            url = "https://" + url;
            uri = Uri.parse(url);
            scheme = "https";
        }
        if (!"http".equals(scheme) && !"https".equals(scheme)) {
            // alipays://, weixin:// etc. passed directly: open with an external app.
            openExternalUri(uri);
            return;
        }
        if (overlayView != null) closeOverlayInternal(null, false);

        final String title = loginMode ? "DeepSeek 账号登录" : "DeepSeek 充值";

        FrameLayout overlay = new FrameLayout(this);
        overlay.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        overlay.setBackgroundColor(Color.WHITE);
        overlay.setClickable(true);

        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(Color.parseColor("#DFF5FC"));
        bar.setElevation(dp(3));

        TextView closeBtn = new TextView(this);
        closeBtn.setText("关闭");
        closeBtn.setTextColor(Color.parseColor("#0C6F8C"));
        closeBtn.setTextSize(14f);
        closeBtn.setGravity(Gravity.CENTER);
        closeBtn.setSingleLine(true);
        closeBtn.setPadding(dp(12), 0, dp(8), 0);
        closeBtn.setContentDescription("关闭");
        closeBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                closeOverlayInternal("closed", true);
            }
        });
        bar.addView(closeBtn, new LinearLayout.LayoutParams(dp(60), ViewGroup.LayoutParams.MATCH_PARENT));

        overlayTitleView = new TextView(this);
        overlayTitleView.setText(title);
        overlayTitleView.setTextColor(Color.parseColor("#0F3443"));
        overlayTitleView.setTextSize(15f);
        overlayTitleView.setGravity(Gravity.CENTER);
        overlayTitleView.setSingleLine(true);
        overlayTitleView.setEllipsize(android.text.TextUtils.TruncateAt.END);
        overlayTitleView.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        bar.addView(overlayTitleView, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f));

        TextView browserBtn = new TextView(this);
        browserBtn.setText("浏览器打开");
        browserBtn.setTextColor(Color.parseColor("#2F66E8"));
        browserBtn.setTextSize(13f);
        browserBtn.setGravity(Gravity.CENTER);
        browserBtn.setSingleLine(true);
        browserBtn.setPadding(dp(8), 0, dp(12), 0);
        browserBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                openOverlayInBrowser();
            }
        });
        bar.addView(browserBtn, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.MATCH_PARENT));

        column.addView(bar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(48)));

        final WebView wv = new WebView(this);
        wv.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        wv.setBackgroundColor(Color.WHITE);
        WebSettings ws = wv.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setUseWideViewPort(true);
        ws.setLoadWithOverviewMode(false);
        ws.setSupportZoom(false);
        ws.setBuiltInZoomControls(false);
        ws.setDisplayZoomControls(false);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        ws.setCacheMode(WebSettings.LOAD_DEFAULT);
        ws.setUserAgentString(ws.getUserAgentString() + " OhWhale/" + VERSION);
        CookieManager overlayCookies = CookieManager.getInstance();
        overlayCookies.setAcceptCookie(true);
        overlayCookies.setAcceptThirdPartyCookies(wv, true);

        wv.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (u == null) return false;
                String s = u.getScheme() == null ? "" : u.getScheme().toLowerCase(Locale.US);
                if ("http".equals(s) || "https".equals(s)) {
                    // DeepSeek recharge/help redirects stay inside the overlay.
                    if (isLocalOAuthCallback(u.toString())) {
                        maybeAutoCloseOverlay(u.toString(), null);
                    }
                    return false;
                }
                // alipays://, weixin://, taobao:// ... hand off to external apps.
                openExternalUri(u);
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (view == overlayWebView) maybeAutoCloseOverlay(url, view.getTitle());
            }

        });
        wv.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                return launchFileChooser(callback, params, true);
            }

            @Override
            public void onReceivedTitle(WebView view, String title) {
                super.onReceivedTitle(view, title);
                if (view == overlayWebView) maybeAutoCloseOverlay(view.getUrl(), title);
            }
        });

        column.addView(wv);
        overlay.addView(column);

        overlayWebView = wv;
        overlayView = overlay;
        overlayAutoCloseScheduled = false;
        overlayAutoCloseReason = null;
        rootView.addView(overlay);
        wv.loadUrl(url);
        applyImmersive();
    }

    private void openExternalUri(Uri uri) {
        if (uri == null) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception error) {
            Log.w(TAG, "Unable to open external URI: " + uri, error);
            Toast.makeText(this, "未找到可打开该链接的应用", Toast.LENGTH_SHORT).show();
        }
    }

    private void openOverlayInBrowser() {
        if (overlayWebView == null) return;
        String current = overlayWebView.getUrl();
        if (current == null || current.length() == 0) {
            Toast.makeText(this, "页面尚未加载完成", Toast.LENGTH_SHORT).show();
            return;
        }
        Uri uri = Uri.parse(current);
        String scheme = uri.getScheme();
        if (scheme == null
                || !("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme))) {
            Toast.makeText(this, "当前页面暂不支持在浏览器打开", Toast.LENGTH_SHORT).show();
            return;
        }
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception error) {
            Log.w(TAG, "No browser available for overlay URL", error);
            Toast.makeText(this, "未找到可用的浏览器", Toast.LENGTH_SHORT).show();
        }
    }

    private boolean isLocalOAuthCallback(String url) {
        if (url == null) return false;
        try {
            Uri u = Uri.parse(url);
            String host = u.getHost();
            String path = u.getPath();
            boolean local = "127.0.0.1".equals(host) || "localhost".equals(host) || "::1".equals(host);
            return local && path != null && path.startsWith("/oauth/callback");
        } catch (Throwable t) {
            return false;
        }
    }

    private void maybeAutoCloseOverlay(String url, String title) {
        if (overlayView == null || overlayAutoCloseScheduled || uiHandler == null) return;
        String reason = null;
        if (isLocalOAuthCallback(url)) {
            reason = "oauth-callback";
        } else if (title != null && title.contains("登录成功")) {
            reason = "login-success";
        }
        if (reason == null) return;
        overlayAutoCloseScheduled = true;
        overlayAutoCloseReason = reason;
        uiHandler.removeCallbacks(overlayAutoCloseRunnable);
        uiHandler.postDelayed(overlayAutoCloseRunnable, 1200L);
    }

    private void closeOverlayInternal(String reason, boolean notify) {
        if (uiHandler != null) uiHandler.removeCallbacks(overlayAutoCloseRunnable);
        overlayAutoCloseScheduled = false;
        overlayAutoCloseReason = null;
        if (overlayView != null && rootView != null) {
            try {
                rootView.removeView(overlayView);
            } catch (Throwable ignored) {
            }
        }
        WebView wv = overlayWebView;
        overlayWebView = null;
        overlayView = null;
        overlayTitleView = null;
        if (overlayFilePathCallback != null) {
            ValueCallback<Uri[]> cb = overlayFilePathCallback;
            overlayFilePathCallback = null;
            try {
                cb.onReceiveValue(null);
            } catch (Throwable ignored) {
            }
        }
        if (wv != null) {
            try {
                wv.stopLoading();
                wv.setWebChromeClient(null);
                wv.setWebViewClient(null);
                wv.removeJavascriptInterface("OhWhaleNative");
                wv.destroy();
            } catch (Throwable ignored) {
            }
        }
        if (notify && reason != null) {
            try {
                JSONObject evt = new JSONObject();
                evt.put("type", "overlay-closed");
                evt.put("reason", reason);
                sendNativeEvent(evt.toString());
            } catch (Throwable ignored) {
            }
        }
        applyImmersive();
    }

    // ------------------------------------------------------------------
    // File choosers (main WebView + overlay WebView) and plugin picker
    // ------------------------------------------------------------------

    private boolean launchFileChooser(ValueCallback<Uri[]> callback,
                                      WebChromeClient.FileChooserParams params, boolean overlay) {
        ValueCallback<Uri[]> previous = overlay ? overlayFilePathCallback : filePathCallback;
        if (previous != null) {
            try {
                previous.onReceiveValue(null);
            } catch (Throwable ignored) {
            }
        }
        if (overlay) {
            overlayFilePathCallback = callback;
        } else {
            filePathCallback = callback;
        }
        try {
            Intent intent = params != null ? params.createIntent() : null;
            if (intent == null) {
                intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("image/*");
            }
            if (params != null && params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) {
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            }
            startActivityForResult(
                    Intent.createChooser(intent, "选择文件"),
                    overlay ? OVERLAY_FILE_CHOOSER_REQUEST : FILE_CHOOSER_REQUEST);
            return true;
        } catch (Exception error) {
            Log.w(TAG, "Unable to open file chooser", error);
            if (overlay) {
                overlayFilePathCallback = null;
            } else {
                filePathCallback = null;
            }
            if (callback != null) {
                try {
                    callback.onReceiveValue(null);
                } catch (Throwable ignored) {
                }
            }
            return false;
        }
    }

    private void launchPluginPicker() {
        if (pluginPickerBusy) return;
        pluginPickerBusy = true;
        try {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("*/*");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            try {
                startActivityForResult(intent, PLUGIN_ZIP_REQUEST);
            } catch (android.content.ActivityNotFoundException notFound) {
                Intent legacy = new Intent(Intent.ACTION_GET_CONTENT);
                legacy.addCategory(Intent.CATEGORY_OPENABLE);
                legacy.setType("*/*");
                legacy.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivityForResult(Intent.createChooser(legacy, "选择插件 ZIP 包"), PLUGIN_ZIP_REQUEST);
            }
        } catch (Exception error) {
            pluginPickerBusy = false;
            Log.w(TAG, "Unable to open plugin picker", error);
            sendPluginInstallFailure("无法打开文件选择器：" + messageOf(error));
        }
    }

    private void handlePluginZipUri(final Uri uri) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                File whalelifeDir = new File(getFilesDir(), "whalelife");
                File tmpDir = new File(whalelifeDir, "tmp");
                File temp = new File(tmpDir, "plugin-upload-" + System.currentTimeMillis() + ".zip");
                InputStream in = null;
                OutputStream out = null;
                try {
                    if (!tmpDir.isDirectory() && !tmpDir.mkdirs() && !tmpDir.isDirectory()) {
                        throw new IOException("无法创建临时目录");
                    }
                    in = getContentResolver().openInputStream(uri);
                    if (in == null) throw new IOException("无法读取所选文件");
                    out = new FileOutputStream(temp);
                    byte[] buf = new byte[128 * 1024];
                    long total = 0;
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        total += n;
                        if (total > PLUGIN_MAX_ZIP_BYTES) {
                            throw new IOException("插件包文件过大（上限 256 MB）");
                        }
                        out.write(buf, 0, n);
                    }
                    out.flush();
                    closeQuietly(out);
                    out = null;
                    closeQuietly(in);
                    in = null;

                    File pluginsDir = new File(new File(whalelifeDir, "app"), "plugins");
                    PluginInstaller.Result result = PluginInstaller.install(temp, pluginsDir, tmpDir);
                    sendPluginInstallResult(result);
                } catch (Throwable t) {
                    Log.w(TAG, "Plugin zip processing failed", t);
                    sendPluginInstallFailure("读取插件包失败：" + messageOf(t));
                } finally {
                    closeQuietly(in);
                    closeQuietly(out);
                    try {
                        if (temp.exists()) temp.delete();
                    } catch (Throwable ignored) {
                    }
                }
            }
        }, "OhWhalePluginInstall").start();
    }

    private void sendPluginInstallFailure(String message) {
        PluginInstaller.Result r = new PluginInstaller.Result();
        r.ok = false;
        r.error = message == null ? "安装插件失败" : message;
        sendPluginInstallResult(r);
    }

    private void sendPluginInstallResult(final PluginInstaller.Result r) {
        try {
            JSONObject evt = new JSONObject();
            evt.put("type", "plugin-install");
            if (r != null && r.ok) {
                evt.put("ok", true);
                evt.put("id", r.id == null ? "" : r.id);
                evt.put("version", r.version == null ? "" : r.version);
                evt.put("updated", r.updated);
                evt.put("restartRequired", r.restartRequired);
            } else {
                evt.put("ok", false);
                evt.put("error", r == null || r.error == null || r.error.length() == 0
                        ? "安装插件失败" : r.error);
            }
            final String json = evt.toString();
            if (uiHandler != null) {
                uiHandler.post(new Runnable() {
                    @Override
                    public void run() {
                        sendNativeEvent(json);
                    }
                });
            }
        } catch (Throwable t) {
            Log.w(TAG, "Unable to build plugin-install event", t);
        }
    }

    // ------------------------------------------------------------------
    // Deployment package export (legacy bridge, kept for compatibility)
    // ------------------------------------------------------------------

    private String exportDeployPackageInternal() {
        if (Build.VERSION.SDK_INT >= 29) {
            InputStream input = null;
            OutputStream output = null;
            try {
                input = getAssets().open(DEPLOY_ASSET);
                ContentResolver resolver = getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, DEPLOY_FILE);
                values.put(MediaStore.MediaColumns.MIME_TYPE, "application/zip");
                values.put(MediaStore.MediaColumns.RELATIVE_PATH,
                        Environment.DIRECTORY_DOWNLOADS + "/" + DEPLOY_REL_DIR);
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) {
                    return "导出失败：无法在下载目录创建文件";
                }
                output = resolver.openOutputStream(uri);
                if (output == null) {
                    return "导出失败：无法写入下载文件";
                }
                copyStream(input, output);
                output.close();
                output = null;
                values.clear();
                values.put(MediaStore.MediaColumns.IS_PENDING, 0);
                resolver.update(uri, values, null, null);
                return "OK:" + Environment.DIRECTORY_DOWNLOADS + "/" + DEPLOY_REL_DIR + "/" + DEPLOY_FILE;
            } catch (Exception error) {
                Log.e(TAG, "Unable to export deployment package", error);
                return "导出失败：" + String.valueOf(error.getMessage());
            } finally {
                closeQuietly(input);
                closeQuietly(output);
            }
        }
        try {
            File dir = new File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                    DEPLOY_REL_DIR);
            if (!dir.exists() && !dir.mkdirs()) {
                return "导出失败：无法创建下载目录";
            }
            File target = new File(dir, DEPLOY_FILE);
            InputStream input = getAssets().open(DEPLOY_ASSET);
            OutputStream output = new FileOutputStream(target);
            try {
                copyStream(input, output);
            } finally {
                closeQuietly(input);
                closeQuietly(output);
            }
            return "OK:" + Environment.DIRECTORY_DOWNLOADS + "/" + DEPLOY_REL_DIR + "/" + DEPLOY_FILE;
        } catch (Exception error) {
            Log.e(TAG, "Unable to export deployment package", error);
            return "导出失败：" + String.valueOf(error.getMessage());
        }
    }

    // ------------------------------------------------------------------
    // Shared Downloads export (local HTTP -> Downloads/<subdir>/<filename>)
    // ------------------------------------------------------------------

    private static boolean isSafeDownloadChar(char c) {
        return (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z')
                || (c >= '0' && c <= '9') || c == '.' || c == '_' || c == '-';
    }

    /**
     * Only loopback http(s) URLs with an explicit port are accepted. Userinfo,
     * other hosts, other schemes and missing/invalid ports are rejected.
     */
    private static String validateLocalDownloadUrl(String rawUrl) {
        if (rawUrl == null) return null;
        String url = rawUrl.trim();
        if (url.length() == 0) return null;
        URI uri;
        try {
            uri = new URI(url);
        } catch (Exception error) {
            return null;
        }
        String scheme = uri.getScheme();
        if (scheme == null) return null;
        scheme = scheme.toLowerCase(Locale.US);
        if (!"http".equals(scheme) && !"https".equals(scheme)) return null;
        if (uri.getRawUserInfo() != null) return null;
        String host = uri.getHost();
        if (host == null) return null;
        if (host.startsWith("[") && host.endsWith("]") && host.length() > 2) {
            host = host.substring(1, host.length() - 1);
        }
        host = host.toLowerCase(Locale.US);
        if (!"127.0.0.1".equals(host) && !"localhost".equals(host) && !"::1".equals(host)) {
            return null;
        }
        int port = uri.getPort();
        if (port < 1 || port > 65535) return null;
        return url;
    }

    /**
     * Subdirectories are strict: one or two safe path segments separated by
     * '/', no empty/"."/".." segments, no control or unsafe characters.
     * Null/blank means the Downloads root.
     */
    private static String sanitizeDownloadSubdir(String rawSubdir) {
        if (rawSubdir == null) return "";
        String subdir = rawSubdir.trim();
        if (subdir.length() == 0) return "";
        if (subdir.length() > DOWNLOAD_FILENAME_MAX * DOWNLOAD_SUBDIR_MAX_DEPTH) return null;
        String[] parts = subdir.split("/", -1);
        if (parts.length > DOWNLOAD_SUBDIR_MAX_DEPTH) return null;
        StringBuilder clean = new StringBuilder();
        for (String part : parts) {
            if (part.length() == 0 || part.length() > DOWNLOAD_FILENAME_MAX) return null;
            if (".".equals(part) || "..".equals(part) || part.contains("..")) return null;
            for (int i = 0; i < part.length(); i++) {
                if (!isSafeDownloadChar(part.charAt(i))) return null;
            }
            if (clean.length() > 0) clean.append('/');
            clean.append(part);
        }
        return clean.toString();
    }

    /**
     * Keeps only the basename, replaces unsafe characters, strips control
     * characters, removes ".." sequences and caps the name at 120 characters
     * while preserving a reasonable extension. Never returns null/empty.
     */
    private static String sanitizeDownloadFilename(String rawFilename) {
        if (rawFilename == null) return DOWNLOAD_DEFAULT_FILENAME;
        String filename = rawFilename.trim();
        if (filename.length() == 0) return DOWNLOAD_DEFAULT_FILENAME;
        int lastSeparator = Math.max(filename.lastIndexOf('/'), filename.lastIndexOf('\\'));
        if (lastSeparator >= 0) filename = filename.substring(lastSeparator + 1);
        if (filename.length() == 0 || ".".equals(filename) || "..".equals(filename)) {
            return DOWNLOAD_DEFAULT_FILENAME;
        }
        StringBuilder clean = new StringBuilder(filename.length());
        for (int i = 0; i < filename.length(); i++) {
            char c = filename.charAt(i);
            if (isSafeDownloadChar(c)) {
                clean.append(c);
            } else if (!Character.isISOControl(c)) {
                clean.append('_');
            }
        }
        String result = clean.toString();
        while (result.contains("..")) {
            result = result.replace("..", "_");
        }
        if (result.length() == 0 || ".".equals(result) || "..".equals(result)) {
            return DOWNLOAD_DEFAULT_FILENAME;
        }
        if (result.length() > DOWNLOAD_FILENAME_MAX) {
            String extension = "";
            int dot = result.lastIndexOf('.');
            if (dot > 0 && result.length() - dot <= 16) {
                extension = result.substring(dot);
            }
            int keep = DOWNLOAD_FILENAME_MAX - extension.length();
            if (keep < 1) {
                result = result.substring(0, DOWNLOAD_FILENAME_MAX);
            } else {
                result = result.substring(0, keep) + extension;
            }
            if (result.length() == 0 || ".".equals(result) || "..".equals(result)) {
                return DOWNLOAD_DEFAULT_FILENAME;
            }
        }
        return result;
    }

    private static String joinDownloadPath(String prefix, String subdir, String filename) {
        StringBuilder path = new StringBuilder(prefix);
        if (subdir != null && subdir.length() > 0) {
            path.append('/').append(subdir);
        }
        path.append('/').append(filename);
        return path.toString();
    }

    /**
     * Runs on a background worker. Only a 2xx response is written. API 29+
     * uses a pending MediaStore Downloads row and clears IS_PENDING only after
     * a successful write; older releases write a temp file under the public
     * Downloads directory and rename it into place.
     */
    private void runDownloadUrl(final String url, final String filename, final String subdir) {
        HttpURLConnection connection = null;
        InputStream input = null;
        OutputStream output = null;
        ContentResolver resolver = null;
        Uri pendingUri = null;
        File tempFile = null;
        try {
            if (Build.VERSION.SDK_INT < 29
                    && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE)
                    != PackageManager.PERMISSION_GRANTED) {
                throw new IOException("未授予存储权限，无法写入下载目录");
            }
            connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setRequestMethod("GET");
            connection.setConnectTimeout(DOWNLOAD_CONNECT_TIMEOUT_MS);
            connection.setReadTimeout(DOWNLOAD_READ_TIMEOUT_MS);
            // A local export endpoint must never redirect the download to a
            // different host; treat redirects as a failed request.
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setRequestProperty("Accept", "*/*");
            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) {
                InputStream errorStream = connection.getErrorStream();
                closeQuietly(errorStream);
                throw new IOException("服务器返回 HTTP " + status);
            }
            input = connection.getInputStream();
            if (input == null) throw new IOException("无法读取下载内容");
            resolver = getContentResolver();
            String relativeDir = Environment.DIRECTORY_DOWNLOADS
                    + (subdir.length() == 0 ? "" : "/" + subdir);
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
                values.put(MediaStore.MediaColumns.MIME_TYPE, "application/octet-stream");
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, relativeDir);
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                pendingUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (pendingUri == null) throw new IOException("无法在下载目录创建文件");
                output = resolver.openOutputStream(pendingUri);
                if (output == null) throw new IOException("无法写入下载文件");
                copyStream(input, output);
                output.flush();
                output.close();
                output = null;
                closeQuietly(input);
                input = null;
                values.clear();
                values.put(MediaStore.MediaColumns.IS_PENDING, 0);
                int updated = resolver.update(pendingUri, values, null, null);
                if (updated <= 0) throw new IOException("无法完成下载文件写入");
                pendingUri = null;
            } else {
                File baseDir = Environment.getExternalStoragePublicDirectory(
                        Environment.DIRECTORY_DOWNLOADS);
                File dir = subdir.length() == 0 ? baseDir : new File(baseDir, subdir);
                if (!dir.isDirectory() && !dir.mkdirs() && !dir.isDirectory()) {
                    throw new IOException("无法创建下载目录");
                }
                String baseCanonical = baseDir.getCanonicalPath();
                String dirCanonical = dir.getCanonicalPath();
                if (!dirCanonical.equals(baseCanonical)
                        && !dirCanonical.startsWith(baseCanonical + File.separator)) {
                    throw new IOException("下载目录无效");
                }
                File target = new File(dir, filename);
                String targetCanonical = target.getCanonicalPath();
                if (!targetCanonical.startsWith(baseCanonical + File.separator)) {
                    throw new IOException("下载路径无效");
                }
                tempFile = File.createTempFile(".ohwhale-download-", ".part", dir);
                output = new FileOutputStream(tempFile);
                copyStream(input, output);
                output.flush();
                output.close();
                output = null;
                closeQuietly(input);
                input = null;
                if (!tempFile.renameTo(target)) {
                    if (target.exists() && !target.delete()) {
                        throw new IOException("无法保存下载文件");
                    }
                    if (!tempFile.renameTo(target)) {
                        throw new IOException("无法保存下载文件");
                    }
                }
                tempFile = null;
            }
            reportDownloadResult(true,
                    joinDownloadPath(Environment.DIRECTORY_DOWNLOADS, subdir, filename),
                    null,
                    joinDownloadPath("下载", subdir, filename));
        } catch (Exception error) {
            Log.w(TAG, "Download failed", error);
            String message = messageOf(error);
            if (pendingUri != null && resolver != null) {
                try {
                    resolver.delete(pendingUri, null, null);
                } catch (Exception ignored) {
                }
            }
            if (tempFile != null) {
                try {
                    if (tempFile.exists()) tempFile.delete();
                } catch (Exception ignored) {
                }
            }
            reportDownloadResult(false, null, message, null);
        } finally {
            closeQuietly(input);
            closeQuietly(output);
            if (connection != null) {
                try {
                    connection.disconnect();
                } catch (Exception ignored) {
                }
            }
        }
    }

    private void reportDownloadResult(final boolean ok, final String path, final String message,
                                      final String toastPath) {
        final String payload;
        try {
            JSONObject event = new JSONObject();
            event.put("type", "download");
            event.put("ok", ok);
            if (ok) {
                event.put("path", path == null ? "" : path);
            } else {
                event.put("message", message == null || message.length() == 0 ? "未知错误" : message);
            }
            payload = event.toString();
        } catch (Throwable error) {
            Log.w(TAG, "Unable to build download event", error);
            return;
        }
        Runnable deliver = new Runnable() {
            @Override
            public void run() {
                if (!isFinishing() && !isDestroyed()) {
                    try {
                        String text = ok ? "已导出到 " + toastPath : "导出失败：" + message;
                        Toast.makeText(getApplicationContext(), text, Toast.LENGTH_SHORT).show();
                    } catch (Throwable ignored) {
                    }
                }
                sendNativeEvent(payload);
            }
        };
        if (Looper.myLooper() == Looper.getMainLooper()) {
            deliver.run();
        } else if (uiHandler != null) {
            uiHandler.post(deliver);
        } else {
            runOnUiThread(deliver);
        }
    }

    private static void copyStream(InputStream input, OutputStream output) throws Exception {
        byte[] buffer = new byte[64 * 1024];
        int count;
        while ((count = input.read(buffer)) != -1) {
            output.write(buffer, 0, count);
        }
        output.flush();
    }

    private static void closeQuietly(java.io.Closeable stream) {
        if (stream == null) return;
        try {
            stream.close();
        } catch (Exception ignored) {
        }
    }

    private static String messageOf(Throwable t) {
        if (t == null) return "未知错误";
        String m = t.getMessage();
        return m == null || m.length() == 0 ? t.getClass().getSimpleName() : m;
    }

    // ------------------------------------------------------------------
    // Skin injection
    // ------------------------------------------------------------------

    private void injectQQ(WebView view) {
        if (view == null) {
            return;
        }
        try {
            String css = readAsset("qq.css");
            String js = readAsset("qq.js");
            String orcaMessages = readAsset("orca-messages.js");
            String orcaAppearance = readAsset("orca-appearance.js");
            String script = "(function(){"
                    + "if(!document.getElementById('login')&&!document.getElementById('shell'))return;"
                    + "var css=" + JSONObject.quote(css) + ";"
                    + "var style=document.getElementById('whale-qq-style');"
                    + "if(!style){style=document.createElement('style');style.id='whale-qq-style';"
                    + "(document.head||document.documentElement).appendChild(style);}"
                    + "style.textContent=css;"
                    + js
                    + orcaMessages
                    + orcaAppearance
                    + "})();";
            view.evaluateJavascript(script, null);
        } catch (Exception error) {
            Log.e(TAG, "Unable to inject Oh Whale skin", error);
        }
    }

    private String readAsset(String name) throws Exception {
        InputStream input = getAssets().open(name);
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buffer = new byte[4096];
        int count;
        while ((count = input.read(buffer)) != -1) {
            output.write(buffer, 0, count);
        }
        input.close();
        return new String(output.toByteArray(), StandardCharsets.UTF_8);
    }

    // ------------------------------------------------------------------
    // Immersive sticky: hide the system navigation bar / gesture pill
    // ------------------------------------------------------------------

    private void setupImmersive() {
        try {
            final View decor = getWindow().getDecorView();
            decor.setOnSystemUiVisibilityChangeListener(new View.OnSystemUiVisibilityChangeListener() {
                @Override
                public void onSystemUiVisibilityChange(int visibility) {
                    if ((visibility & View.SYSTEM_UI_FLAG_HIDE_NAVIGATION) == 0) {
                        // Nav bar became visible again (focus change, IME dismissed, ...):
                        // re-hide it shortly after. Never touch the status bar.
                        decor.removeCallbacks(immersiveReapply);
                        decor.postDelayed(immersiveReapply, 350L);
                    } else {
                        decor.removeCallbacks(immersiveReapply);
                    }
                }
            });
        } catch (Throwable t) {
            Log.w(TAG, "Unable to install system UI listener", t);
        }
        applyImmersive();
    }

    @SuppressWarnings("deprecation")
    private void applyImmersive() {
        try {
            Window window = getWindow();
            if (Build.VERSION.SDK_INT >= 29) {
                // Avoid the Android 10+ translucent navigation-bar scrim.
                window.setNavigationBarContrastEnforced(false);
            }
            window.setNavigationBarColor(Color.TRANSPARENT);
            View decor = window.getDecorView();
            // Only hide the navigation bar. No FULLSCREEN / LAYOUT_FULLSCREEN flags
            // so the status bar stays as-is and adjustResize for the IME keeps working.
            int flags = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE;
            if (!isDarkThemeColor(themeStatusBarColor)) {
                // Dark icons on a light status bar; dark bars keep light icons.
                flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            }
            decor.setSystemUiVisibility(flags);
        } catch (Throwable t) {
            Log.w(TAG, "Unable to apply immersive mode", t);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) applyImmersive();
    }

    // ------------------------------------------------------------------
    // Activity results / back / lifecycle
    // ------------------------------------------------------------------

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQUEST || requestCode == OVERLAY_FILE_CHOOSER_REQUEST) {
            boolean overlay = requestCode == OVERLAY_FILE_CHOOSER_REQUEST;
            ValueCallback<Uri[]> callback = overlay ? overlayFilePathCallback : filePathCallback;
            if (overlay) {
                overlayFilePathCallback = null;
            } else {
                filePathCallback = null;
            }
            if (callback == null) return;
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null) {
                ClipData clip = data.getClipData();
                if (clip != null) {
                    results = new Uri[clip.getItemCount()];
                    for (int i = 0; i < clip.getItemCount(); i++) {
                        results[i] = clip.getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    results = new Uri[] { data.getData() };
                }
            }
            callback.onReceiveValue(results);
            return;
        }
        if (requestCode == PLUGIN_ZIP_REQUEST) {
            pluginPickerBusy = false;
            Uri uri = (resultCode == RESULT_OK && data != null) ? data.getData() : null;
            if (uri == null) {
                sendPluginInstallFailure("已取消选择插件包");
                return;
            }
            handlePluginZipUri(uri);
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    private void finishFromBack() {
        super.onBackPressed();
    }

    @Override
    public void onBackPressed() {
        if (overlayView != null) {
            closeOverlayInternal("closed", true);
            return;
        }
        if (webView == null || bootShowing) {
            super.onBackPressed();
            return;
        }
        // Let the injected single-page UI consume Back first: close the action
        // sheet, or leave chat and return to the persona list.
        webView.evaluateJavascript(
                "(function(){try{return !!(window.OhWhale&&window.OhWhale.handleBack&&window.OhWhale.handleBack());}catch(e){return false;}})()",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if ("true".equals(value)) {
                            return;
                        }
                        if (webView != null && webView.canGoBack()) {
                            webView.goBack();
                        } else {
                            finishFromBack();
                        }
                    }
                });
    }

    @Override
    protected void onDestroy() {
        ttsDestroyed = true;
        releaseTts();
        if (uiHandler != null) uiHandler.removeCallbacksAndMessages(null);
        if (loadingCoverView != null) loadingCoverView.animate().cancel();
        // Close overlay quietly; RuntimeManager keeps running independently.
        closeOverlayInternal(null, false);
        if (filePathCallback != null) {
            try {
                filePathCallback.onReceiveValue(null);
            } catch (Throwable ignored) {
            }
            filePathCallback = null;
        }
        if (webView != null) {
            webView.stopLoading();
            webView.setWebChromeClient(null);
            webView.setWebViewClient(null);
            webView.removeJavascriptInterface("OhWhaleNative");
            webView.destroy();
            webView = null;
        }
        loadingCoverView = null;
        super.onDestroy();
    }
}
