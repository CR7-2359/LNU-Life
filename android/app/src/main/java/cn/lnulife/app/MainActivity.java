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
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URISyntaxException;
import java.net.URL;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {
    private static final String HOME_URL = "https://lnu-life.ddll.online/";
    private static final String ALLOWED_HOST = "lnu-life.ddll.online";
    private static final String VERSION_CHECK_URL = "https://lnu-life.ddll.online/downloads/android-version.json";
    private static final String DEFAULT_APK_URL = "https://lnu-life.ddll.online/downloads/lnu-life.apk";
    private static final int REQ_CAMERA = 1001;

    private FrameLayout rootLayout;
    private WebView webView;
    private LinearLayout errorOverlay;
    private TextView errorTitle;
    private TextView errorDesc;
    private PermissionRequest pendingPermissionRequest;
    private boolean mainFrameFailed = false;
    private volatile boolean checkingUpdate = false;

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

        errorOverlay = buildErrorOverlay();
        errorOverlay.setVisibility(View.GONE);
        rootLayout.addView(errorOverlay);

        setContentView(rootLayout);
        applyThemeAppearance();

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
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
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    mainFrameFailed = true;
                    errorOverlay.setVisibility(View.VISIBLE);
                }
            }
        });

        view.setWebChromeClient(new WebChromeClient() {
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
            if (webView.getUrl() != null && !webView.getUrl().isEmpty()) {
                webView.reload();
            } else {
                webView.loadUrl(HOME_URL);
            }
        });
        layout.addView(retryBtn);

        return layout;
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
            .setPositiveButton("立即更新", (dialog, which) -> openExternalUri(Uri.parse(apkUrl), "无法打开下载链接"))
            .setNegativeButton("暂不更新", null)
            .show();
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
