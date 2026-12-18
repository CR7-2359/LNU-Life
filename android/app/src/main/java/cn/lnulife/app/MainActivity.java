package cn.lnulife.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URISyntaxException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicBoolean;

public class MainActivity extends Activity {
    private static final String HOME_URL = "https://lnu-life.ddll.online/";
    private static final String ALLOWED_HOST = "lnu-life.ddll.online";
    private static final String VERSION_CHECK_URL = "https://lnu-life.ddll.online/downloads/android-version.json";
    private static final String DEFAULT_APK_URL = "https://lnu-life.ddll.online/downloads/lnu-life.apk";
    private static final int REQ_CAMERA = 1001;

    private FrameLayout rootLayout;
    private WebView webView;
    private LinearLayout loadingOverlay;
    private TextView loadingTitle;
    private TextView loadingDesc;
    private ProgressBar topProgressBar;
    private LinearLayout errorOverlay;
    private TextView errorTitle;
    private TextView errorDesc;
    private PermissionRequest pendingPermissionRequest;
    private boolean mainFrameFailed = false;
    private volatile boolean checkingUpdate = false;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Runnable slowLoadHintRunnable = () -> {
        if (loadingDesc != null && loadingOverlay != null && loadingOverlay.getVisibility() == View.VISIBLE) {
            loadingDesc.setText("首次加载资源较多，请耐心等待…");
        }
    };

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        rootLayout = new FrameLayout(this);
        rootLayout.setFitsSystemWindows(true);

        webView = new WebView(this);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));
        configureWebView(webView);
        rootLayout.addView(webView);

        loadingOverlay = buildLoadingOverlay();
        rootLayout.addView(loadingOverlay);

        errorOverlay = buildErrorOverlay();
        errorOverlay.setVisibility(View.GONE);
        rootLayout.addView(errorOverlay);

        topProgressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        topProgressBar.setMax(100);
        FrameLayout.LayoutParams progressLp = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            dp(3)
        );
        progressLp.gravity = Gravity.TOP;
        rootLayout.addView(topProgressBar, progressLp);

        setContentView(rootLayout);
        applyThemeAppearance();

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
            hideLoadingOverlay();
            topProgressBar.setVisibility(View.GONE);
        } else {
            startSlowLoadTimer();
            webView.loadUrl(HOME_URL);
            checkForUpdates(false);
        }
    }

    private boolean isNightMode() {
        int mode = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return mode == Configuration.UI_MODE_NIGHT_YES;
    }

    private void applyThemeAppearance() {
        boolean night = isNightMode();
        int bgColor = Color.parseColor(night ? "#111113" : "#F4F6FB");
        int navColor = Color.parseColor(night ? "#1C1C1E" : "#FFFFFF");

        if (rootLayout != null) {
            rootLayout.setBackgroundColor(bgColor);
        }
        if (loadingOverlay != null) {
            loadingOverlay.setBackgroundColor(bgColor);
        }
        if (loadingTitle != null) {
            loadingTitle.setTextColor(Color.parseColor(night ? "#F3F4F6" : "#111827"));
        }
        if (loadingDesc != null) {
            loadingDesc.setTextColor(Color.parseColor(night ? "#9CA3AF" : "#6B7280"));
        }
        if (errorOverlay != null) {
            errorOverlay.setBackgroundColor(bgColor);
        }
        if (errorTitle != null) {
            errorTitle.setTextColor(Color.parseColor(night ? "#F3F4F6" : "#111827"));
        }
        if (errorDesc != null) {
            errorDesc.setTextColor(Color.parseColor(night ? "#9CA3AF" : "#6B7280"));
        }

        getWindow().setStatusBarColor(bgColor);
        getWindow().setNavigationBarColor(navColor);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                int lightFlag = night ? 0 : WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS;
                controller.setSystemBarsAppearance(
                    lightFlag,
                    WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                );
            }
        } else {
            @SuppressWarnings("deprecation")
            int flags = getWindow().getDecorView().getSystemUiVisibility();
            @SuppressWarnings("deprecation")
            int nextFlags = night
                ? (flags & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR)
                : (flags | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
            getWindow().getDecorView().setSystemUiVisibility(nextFlags);
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView(WebView view) {
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setUserAgentString(settings.getUserAgentString() + " LnuLifeAndroid/" + getCurrentVersionName());
        view.addJavascriptInterface(new AndroidBridge(), "LnuLifeAndroid");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            settings.setAlgorithmicDarkeningAllowed(true);
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            @SuppressWarnings("deprecation")
            int forceDark = WebSettings.FORCE_DARK_AUTO;
            settings.setForceDark(forceDark);
        }

        view.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleUri(request.getUrl());
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (!mainFrameFailed) {
                    errorOverlay.setVisibility(View.GONE);
                }
                hideLoadingOverlay();
                if (topProgressBar != null) {
                    topProgressBar.setVisibility(View.GONE);
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    mainFrameFailed = true;
                    hideLoadingOverlay();
                    if (topProgressBar != null) {
                        topProgressBar.setVisibility(View.GONE);
                    }
                    errorOverlay.setVisibility(View.VISIBLE);
                }
            }
        });

        view.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
            if (url == null) return;
            boolean isApk = "application/vnd.android.package-archive".equalsIgnoreCase(mimetype)
                || url.toLowerCase().contains(".apk");
            if (isApk) {
                downloadAndInstallApk(url);
            } else {
                openExternalUri(Uri.parse(url), "无法打开下载链接");
            }
        });

        view.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (topProgressBar != null) {
                    if (newProgress >= 100) {
                        topProgressBar.setVisibility(View.GONE);
                    } else {
                        topProgressBar.setVisibility(View.VISIBLE);
                        topProgressBar.setProgress(newProgress);
                    }
                }
                if (newProgress >= 85) {
                    hideLoadingOverlay();
                }
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                if (request == null) return;
                String[] resources = request.getResources();
                boolean wantsCamera = false;
                for (String res : resources) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) {
                        wantsCamera = true;
                        break;
                    }
                }
                if (!wantsCamera) {
                    request.deny();
                    return;
                }
                if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                } else {
                    if (pendingPermissionRequest != null) {
                        pendingPermissionRequest.deny();
                    }
                    pendingPermissionRequest = request;
                    requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAMERA);
                }
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pendingPermissionRequest == request) {
                    pendingPermissionRequest = null;
                }
            }
        });
    }

    private boolean handleUri(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme();
        if (scheme == null) return false;

        if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
            String host = uri.getHost();
            if (host != null && (ALLOWED_HOST.equalsIgnoreCase(host) || host.toLowerCase().endsWith("." + ALLOWED_HOST))) {
                return false;
            }
            openExternalUri(uri, "无法打开外部链接");
            return true;
        }

        if ("intent".equalsIgnoreCase(scheme)) {
            try {
                Intent intent = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
            } catch (URISyntaxException | ActivityNotFoundException e) {
                Toast.makeText(this, "无法打开目标应用", Toast.LENGTH_SHORT).show();
            }
            return true;
        }

        boolean isAlipay = "alipays".equalsIgnoreCase(scheme) || "alipay".equalsIgnoreCase(scheme);
        openExternalUri(uri, isAlipay ? "未检测到支付宝，请先安装支付宝" : "无法打开外部应用");
        return true;
    }

    private void openExternalUri(Uri uri, String notFoundMessage) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, notFoundMessage, Toast.LENGTH_SHORT).show();
        }
    }

    private LinearLayout buildErrorOverlay() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        layout.setBackgroundColor(Color.parseColor("#F4F6FB"));
        int pad = dp(32);
        layout.setPadding(pad, pad, pad, pad);

        errorTitle = new TextView(this);
        errorTitle.setText("页面加载失败");
        errorTitle.setTextColor(Color.parseColor("#111827"));
        errorTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        errorTitle.setTypeface(Typeface.DEFAULT_BOLD);
        errorTitle.setGravity(Gravity.CENTER);
        layout.addView(errorTitle);

        errorDesc = new TextView(this);
        errorDesc.setText("请检查校园网或移动网络连接后重试");
        errorDesc.setTextColor(Color.parseColor("#6B7280"));
        errorDesc.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        errorDesc.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams descLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        descLp.topMargin = dp(8);
        descLp.bottomMargin = dp(20);
        layout.addView(errorDesc, descLp);

        Button retryBtn = new Button(this);
        retryBtn.setText("重新加载");
        retryBtn.setTextColor(Color.WHITE);
        retryBtn.setBackgroundColor(Color.parseColor("#2F7DF6"));
        retryBtn.setPadding(dp(24), dp(10), dp(24), dp(10));
        retryBtn.setOnClickListener(v -> {
            mainFrameFailed = false;
            errorOverlay.setVisibility(View.GONE);
            showLoadingOverlay();
            if (webView.getUrl() != null && !webView.getUrl().isEmpty()) {
                webView.reload();
            } else {
                webView.loadUrl(HOME_URL);
            }
        });
        layout.addView(retryBtn);

        return layout;
    }

    private LinearLayout buildLoadingOverlay() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        int pad = dp(32);
        layout.setPadding(pad, pad, pad, pad);

        ProgressBar spinner = new ProgressBar(this);
        layout.addView(spinner);

        loadingTitle = new TextView(this);
        loadingTitle.setText("LNU Life");
        loadingTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        loadingTitle.setTypeface(Typeface.DEFAULT_BOLD);
        loadingTitle.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        titleLp.topMargin = dp(14);
        layout.addView(loadingTitle, titleLp);

        loadingDesc = new TextView(this);
        loadingDesc.setText("正在连接校园服务…");
        loadingDesc.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        loadingDesc.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams descLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        descLp.topMargin = dp(6);
        layout.addView(loadingDesc, descLp);

        return layout;
    }

    private void startSlowLoadTimer() {
        mainHandler.removeCallbacks(slowLoadHintRunnable);
        if (loadingDesc != null) {
            loadingDesc.setText("正在连接校园服务…");
        }
        mainHandler.postDelayed(slowLoadHintRunnable, 3000);
    }

    private void showLoadingOverlay() {
        if (loadingOverlay != null) {
            loadingOverlay.animate().cancel();
            loadingOverlay.setAlpha(1f);
            loadingOverlay.setVisibility(View.VISIBLE);
        }
        startSlowLoadTimer();
    }

    private void hideLoadingOverlay() {
        mainHandler.removeCallbacks(slowLoadHintRunnable);
        if (loadingOverlay != null && loadingOverlay.getVisibility() == View.VISIBLE) {
            loadingOverlay.animate()
                .alpha(0f)
                .setDuration(200)
                .withEndAction(() -> {
                    if (loadingOverlay != null) {
                        loadingOverlay.setVisibility(View.GONE);
                        loadingOverlay.setAlpha(1f);
                    }
                })
                .start();
        }
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value,
            getResources().getDisplayMetrics()
        ));
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_CAMERA && pendingPermissionRequest != null) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (granted) {
                pendingPermissionRequest.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            } else {
                pendingPermissionRequest.deny();
                Toast.makeText(this, "未授予相机权限，可改用手动输入", Toast.LENGTH_SHORT).show();
            }
            pendingPermissionRequest = null;
        }
    }

    private int getCurrentVersionCode() {
        try {
            PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                return (int) info.getLongVersionCode();
            }
            @SuppressWarnings("deprecation")
            int code = info.versionCode;
            return code;
        } catch (Exception e) {
            return 1;
        }
    }

    private String getCurrentVersionName() {
        try {
            PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
            return info.versionName != null ? info.versionName : "0.1.0";
        } catch (Exception e) {
            return "0.1.0";
        }
    }

    private void checkForUpdates(final boolean manual) {
        if (checkingUpdate) return;
        checkingUpdate = true;
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(VERSION_CHECK_URL + "?t=" + System.currentTimeMillis());
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(5000);
                conn.setReadTimeout(5000);
                conn.setUseCaches(false);
                if (conn.getResponseCode() != 200) {
                    throw new RuntimeException("HTTP " + conn.getResponseCode());
                }
                BufferedReader reader = new BufferedReader(
                    new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8)
                );
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) {
                    sb.append(line);
                }
                reader.close();

                JSONObject json = new JSONObject(sb.toString());
                final int remoteCode = json.optInt("versionCode", 0);
                final String remoteName = json.optString("versionName", "");
                final String apkUrl = json.optString("apkUrl", DEFAULT_APK_URL);
                final String notes = json.optString("notes", "发现新版本，建议更新以获取最新功能与修复。");
                final int localCode = getCurrentVersionCode();

                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    if (remoteCode > localCode) {
                        showUpdateDialog(remoteName, notes, apkUrl);
                    } else if (manual) {
                        Toast.makeText(
                            MainActivity.this,
                            "当前已是最新版本 (v" + getCurrentVersionName() + ")",
                            Toast.LENGTH_SHORT
                        ).show();
                    }
                });
            } catch (Exception e) {
                if (manual) {
                    runOnUiThread(() -> {
                        if (!isFinishing() && !isDestroyed()) {
                            Toast.makeText(MainActivity.this, "检查更新失败，请稍后重试", Toast.LENGTH_SHORT).show();
                        }
                    });
                }
            } finally {
                if (conn != null) conn.disconnect();
                checkingUpdate = false;
            }
        }).start();
    }

    private void showUpdateDialog(String versionName, String notes, final String apkUrl) {
        String title = versionName != null && !versionName.isEmpty()
            ? "发现新版本 v" + versionName
            : "发现新版本";
        new AlertDialog.Builder(this)
            .setTitle(title)
            .setMessage(notes)
            .setPositiveButton("立即更新", (dialog, which) -> downloadAndInstallApk(apkUrl))
            .setNegativeButton("暂不更新", null)
            .show();
    }

    private void downloadAndInstallApk(final String apkUrl) {
        final AtomicBoolean cancelled = new AtomicBoolean(false);

        LinearLayout container = new LinearLayout(this);
        container.setOrientation(LinearLayout.VERTICAL);
        int pad = dp(20);
        container.setPadding(pad, dp(16), pad, dp(8));

        final TextView statusView = new TextView(this);
        statusView.setText("正在连接服务器...");
        statusView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        container.addView(statusView);

        final ProgressBar progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setIndeterminate(true);
        progressBar.setMax(100);
        LinearLayout.LayoutParams barLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        barLp.topMargin = dp(12);
        container.addView(progressBar, barLp);

        final AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle("正在下载更新")
            .setView(container)
            .setCancelable(false)
            .setNegativeButton("取消", (d, w) -> cancelled.set(true))
            .create();
        dialog.show();

        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(apkUrl);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(30000);
                conn.setInstanceFollowRedirects(true);
                conn.setUseCaches(false);
                if (conn.getResponseCode() != 200) {
                    throw new RuntimeException("HTTP " + conn.getResponseCode());
                }

                final int total = conn.getContentLength();
                File dir = new File(getCacheDir(), "updates");
                if (!dir.exists() && !dir.mkdirs()) {
                    throw new RuntimeException("无法创建缓存目录");
                }
                final File target = new File(dir, "lnu-life.apk");
                final File tmp = new File(dir, "lnu-life.apk.part");

                try (InputStream in = conn.getInputStream();
                     FileOutputStream out = new FileOutputStream(tmp)) {
                    byte[] buf = new byte[8192];
                    int read;
                    long downloaded = 0;
                    long lastUiUpdate = 0;
                    while ((read = in.read(buf)) != -1) {
                        if (cancelled.get()) {
                            return;
                        }
                        out.write(buf, 0, read);
                        downloaded += read;
                        long now = System.currentTimeMillis();
                        if (now - lastUiUpdate >= 100 || downloaded == total) {
                            lastUiUpdate = now;
                            final long doneBytes = downloaded;
                            runOnUiThread(() -> {
                                if (!dialog.isShowing()) return;
                                if (total > 0) {
                                    int pct = (int) Math.min(100, (doneBytes * 100L) / total);
                                    progressBar.setIndeterminate(false);
                                    progressBar.setProgress(pct);
                                    statusView.setText("已下载 " + pct + "% (" + formatKb(doneBytes) + " / " + formatKb(total) + ")");
                                } else {
                                    statusView.setText("已下载 " + formatKb(doneBytes));
                                }
                            });
                        }
                    }
                    out.flush();
                }

                if (cancelled.get()) {
                    //noinspection ResultOfMethodCallIgnored
                    tmp.delete();
                    return;
                }
                if (target.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    target.delete();
                }
                if (!tmp.renameTo(target)) {
                    throw new RuntimeException("保存安装包失败");
                }

                runOnUiThread(() -> {
                    if (dialog.isShowing()) dialog.dismiss();
                    installApkFile();
                });
            } catch (Exception e) {
                if (!cancelled.get()) {
                    runOnUiThread(() -> {
                        if (dialog.isShowing()) dialog.dismiss();
                        Toast.makeText(MainActivity.this, "下载失败，已改用浏览器下载", Toast.LENGTH_SHORT).show();
                        openExternalUri(Uri.parse(apkUrl), "无法打开下载链接");
                    });
                }
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    private String formatKb(long bytes) {
        if (bytes >= 1024 * 1024) {
            return String.format(java.util.Locale.US, "%.1f MB", bytes / (1024.0 * 1024.0));
        }
        return Math.max(1, bytes / 1024) + " KB";
    }

    private void installApkFile() {
        try {
            Uri contentUri = Uri.parse("content://" + getPackageName() + ".fileprovider/updates/lnu-life.apk");
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(contentUri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(this, "无法调起安装界面，请改用浏览器下载", Toast.LENGTH_SHORT).show();
            openExternalUri(Uri.parse(DEFAULT_APK_URL), "无法打开下载链接");
        }
    }

    private class AndroidBridge {
        @JavascriptInterface
        public void checkUpdate() {
            runOnUiThread(() -> checkForUpdates(true));
        }

        @JavascriptInterface
        public String getVersionName() {
            return getCurrentVersionName();
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applyThemeAppearance();
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        if (pendingPermissionRequest != null) {
            pendingPermissionRequest.deny();
            pendingPermissionRequest = null;
        }
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }
}
