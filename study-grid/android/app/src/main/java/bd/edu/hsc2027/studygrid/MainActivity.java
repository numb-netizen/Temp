package bd.edu.hsc2027.studygrid;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * StudyGrid: a fully offline study planner. The whole interface is the bundled web app in
 * assets (study-grid/web); this activity hosts it in a locked-down WebView with no network access.
 */
public final class MainActivity extends Activity {
    private static final int REQ_PICK_FILE = 10;
    private static final int REQ_SAVE_FILE = 11;
    private static final int REQ_NOTIFICATIONS = 12;
    private static volatile boolean visible;

    private WebView webView;
    private FrameLayout root;
    private AssetServer server;
    private ValueCallback<Uri[]> pendingPick;
    private String pendingSave;
    private volatile boolean ourPage;
    private Object backCallback; // android.window.OnBackInvokedCallback on Android 13+

    static boolean isVisible() { return visible; }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        server = new AssetServer(getAssets());
        Alarms.createChannels(this);

        root = new FrameLayout(this);
        // Android 15+ draws edge-to-edge: pad the content so it stays clear of the bars, cut-outs and keyboard.
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            }
            view.setPadding(legacyInset(insets, 0), legacyInset(insets, 1), legacyInset(insets, 2), legacyInset(insets, 3));
            return insets;
        });
        webView = new WebView(this);
        root.addView(webView, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        applySystemBars(uiPrefs().getBoolean("dark", true));

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true); // localStorage holds all study data.
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setGeolocationEnabled(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setMediaPlaybackRequiresUserGesture(false); // Timer chime when a session ends.
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        if (Build.VERSION.SDK_INT >= 26) s.setSafeBrowsingEnabled(false); // Nothing to check: no remote pages.
        webView.addJavascriptInterface(new AndroidBridge(this), "StudyGridAndroid");

        webView.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return server.respond(request.getUrl(), request.getMethod());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (AssetServer.isOurs(uri)) return false;
                String scheme = uri.getScheme();
                // Links saved in notes open in the phone's browser (they need internet there).
                if (request.isForMainFrame() && ("https".equals(scheme) || "http".equals(scheme))) openExternal(uri);
                return true;
            }
            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                ourPage = url != null && AssetServer.isOurs(Uri.parse(url));
            }
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                // The data is safe in storage; start a fresh WebView instead of crashing.
                recreate();
                return true;
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                return pickFile(callback, params);
            }
        });
        webView.setDownloadListener((url, userAgent, disposition, mime, length) -> { /* backups use the bridge */ });

        registerBack();
        if (state == null || webView.restoreState(state) == null) webView.loadUrl(AssetServer.HOME);
    }

    @SuppressWarnings("deprecation")
    private static int legacyInset(WindowInsets insets, int side) {
        switch (side) {
            case 0: return insets.getSystemWindowInsetLeft();
            case 1: return insets.getSystemWindowInsetTop();
            case 2: return insets.getSystemWindowInsetRight();
            default: return insets.getSystemWindowInsetBottom();
        }
    }

    boolean isShowingOurPage() { return ourPage; }

    String versionName() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException e) {
            return "";
        }
    }

    private SharedPreferences uiPrefs() { return getSharedPreferences("ui", MODE_PRIVATE); }

    /** Status and navigation bar colours that match the app theme. */
    @SuppressWarnings("deprecation")
    void applySystemBars(boolean dark) {
        uiPrefs().edit().putBoolean("dark", dark).apply();
        int surface = dark ? Color.rgb(17, 24, 39) : Color.WHITE;
        int page = dark ? Color.rgb(11, 16, 32) : Color.rgb(241, 245, 249);
        root.setBackgroundColor(surface);
        webView.setBackgroundColor(page);
        if (Build.VERSION.SDK_INT < 35) {
            getWindow().setStatusBarColor(surface);
            getWindow().setNavigationBarColor(surface);
        }
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                c.setSystemBarsAppearance(dark ? 0 : light, light);
            }
        } else {
            View decor = getWindow().getDecorView();
            int flags = decor.getSystemUiVisibility();
            int light = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | (Build.VERSION.SDK_INT >= 26 ? View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0);
            decor.setSystemUiVisibility(dark ? flags & ~light : flags | light);
        }
    }

    /* ---------- Back button: the web app decides (close a dialog, go up a screen, or leave) ---------- */
    private void handleBack() {
        webView.evaluateJavascript("(function(){try{return window.sgBack ? window.sgBack() : false;}catch(e){return false;}})()", result -> {
            if (!"true".equals(result)) finish();
        });
    }

    private void registerBack() {
        if (Build.VERSION.SDK_INT < 33) return;
        android.window.OnBackInvokedCallback callback = this::handleBack;
        backCallback = callback;
        getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, callback);
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() { // Android 12 and older.
        handleBack();
    }

    /* ---------- Files: import a backup or a note photo, save a backup ---------- */
    private boolean pickFile(ValueCallback<Uri[]> callback, WebChromeClient.FileChooserParams params) {
        if (pendingPick != null) pendingPick.onReceiveValue(null);
        pendingPick = callback;
        boolean image = false;
        for (String type : params.getAcceptTypes()) if (type != null && type.startsWith("image/")) image = true;
        Intent intent = new Intent(Intent.ACTION_GET_CONTENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType(image ? "image/*" : "*/*");
        try {
            startActivityForResult(intent, REQ_PICK_FILE);
            return true;
        } catch (ActivityNotFoundException e) {
            pendingPick = null;
            Toast.makeText(this, R.string.no_file_app, Toast.LENGTH_LONG).show();
            return false;
        }
    }

    void startSave(String name, String content) {
        String safe = name.replaceAll("[^A-Za-z0-9._-]", "_");
        if (!safe.endsWith(".json")) safe += ".json";
        pendingSave = content;
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType("application/json")
                .putExtra(Intent.EXTRA_TITLE, safe);
        try {
            startActivityForResult(intent, REQ_SAVE_FILE);
        } catch (ActivityNotFoundException e) {
            pendingSave = null;
            Toast.makeText(this, R.string.no_file_app, Toast.LENGTH_LONG).show();
            reportSaved(false);
        }
    }

    private void reportSaved(boolean ok) {
        webView.evaluateJavascript("window.sgFileSaved && window.sgFileSaved(" + ok + ")", null);
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        Uri uri = resultCode == RESULT_OK && data != null ? data.getData() : null;
        if (requestCode == REQ_PICK_FILE) {
            if (pendingPick != null) pendingPick.onReceiveValue(uri == null ? null : new Uri[] { uri });
            pendingPick = null;
        } else if (requestCode == REQ_SAVE_FILE) {
            String content = pendingSave;
            pendingSave = null;
            if (uri == null || content == null) return; // Cancelled: nothing to report.
            // "wt" replaces an existing file; some storage apps only support "w".
            reportSaved(write(uri, content, "wt") || write(uri, content, "w"));
        }
    }

    private boolean write(Uri uri, String content, String mode) {
        try (OutputStream out = getContentResolver().openOutputStream(uri, mode)) {
            if (out == null) return false;
            out.write(content.getBytes(StandardCharsets.UTF_8));
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /* ---------- Notifications and vibration ---------- */
    void requestNotifications(boolean force) {
        if (Build.VERSION.SDK_INT < 33) return;
        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) return;
        SharedPreferences p = uiPrefs();
        if (!force && p.getBoolean("notifAsked", false)) return; // Ask once from the timer; again only from Settings.
        p.edit().putBoolean("notifAsked", true).apply();
        requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, REQ_NOTIFICATIONS);
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode != REQ_NOTIFICATIONS) return;
        boolean granted = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
        webView.evaluateJavascript("window.sgNotificationPermission && window.sgNotificationPermission(" + granted + ")", null);
    }

    @SuppressWarnings("deprecation")
    void vibrate() {
        Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE);
        if (v == null || !v.hasVibrator()) return;
        if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(new long[] { 0, 300, 150, 300 }, -1));
        else v.vibrate(new long[] { 0, 300, 150, 300 }, -1);
    }

    private void openExternal(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (ActivityNotFoundException ignored) { /* no browser */ }
    }

    /* ---------- Lifecycle ---------- */
    @Override protected void onResume() {
        super.onResume();
        visible = true;
        webView.onResume();
        // The timer may have finished while the app was in the background.
        webView.evaluateJavascript("window.sgResume && window.sgResume()", null);
    }

    @Override protected void onPause() {
        visible = false;
        webView.onPause();
        super.onPause();
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        webView.saveState(state);
        super.onSaveInstanceState(state);
    }

    @Override protected void onDestroy() {
        if (Build.VERSION.SDK_INT >= 33 && backCallback != null) {
            getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback((android.window.OnBackInvokedCallback) backCallback);
        }
        if (pendingPick != null) pendingPick.onReceiveValue(null);
        root.removeView(webView);
        webView.destroy();
        super.onDestroy();
    }
}
