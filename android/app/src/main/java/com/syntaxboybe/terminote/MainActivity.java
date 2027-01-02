package com.syntaxboybe.terminote;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.Matrix;
import android.graphics.Rect;
import android.media.ExifInterface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

public class MainActivity extends Activity {
    private static final String APP_ORIGIN_HOST = "appassets.androidplatform.net";
    private static final String ASSET_PREFIX = "/assets/";
    private static final String START_URL = "https://appassets.androidplatform.net/assets/www/index.html";
    private static final int REQ_FILE_CHOOSER = 4101;
    private static final int REQ_CAMERA_CAPTURE = 4102;

    private FrameLayout rootContainer;
    private WebView webView;
    private ValueCallback<Uri[]> pendingFileCallback;
    private OnBackInvokedCallback backInvokedCallback;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        rootContainer = new FrameLayout(this);
        rootContainer.setBackgroundColor(Color.parseColor("#11111b"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#11111b"));
        rootContainer.addView(
                webView,
                new FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT
                )
        );
        setContentView(rootContainer);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(false);
        }
        applySystemBarColors("#11111b", false);

        rootContainer.setOnApplyWindowInsetsListener((view, windowInsets) -> {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Insets insets = windowInsets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.ime()
                );
                view.setPadding(insets.left, insets.top, insets.right, insets.bottom);
                return WindowInsets.CONSUMED;
            } else {
                view.setPadding(
                        windowInsets.getSystemWindowInsetLeft(),
                        windowInsets.getSystemWindowInsetTop(),
                        windowInsets.getSystemWindowInsetRight(),
                        windowInsets.getSystemWindowInsetBottom()
                );
                return windowInsets.consumeSystemWindowInsets();
            }
        });

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);

        webView.addJavascriptInterface(new TerminoteNativeBridge(), "TerminoteNative");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null || !APP_ORIGIN_HOST.equalsIgnoreCase(uri.getHost())) {
                    return null;
                }
                return serveBundledAsset(uri.getPath());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                if (APP_ORIGIN_HOST.equalsIgnoreCase(uri.getHost())) {
                    return false;
                }
                String scheme = uri.getScheme();
                if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme) || "mailto".equalsIgnoreCase(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (Exception ignored) {
                        // No external handler installed.
                    }
                    return true;
                }
                return false;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(
                    WebView view,
                    ValueCallback<Uri[]> filePathCallback,
                    FileChooserParams fileChooserParams
            ) {
                if (pendingFileCallback != null) {
                    pendingFileCallback.onReceiveValue(null);
                }
                pendingFileCallback = filePathCallback;

                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");

                String[] acceptTypes = fileChooserParams != null ? fileChooserParams.getAcceptTypes() : null;
                if (acceptTypes != null && acceptTypes.length > 0) {
                    java.util.ArrayList<String> validMimes = new java.util.ArrayList<>();
                    boolean allowAny = false;
                    for (String rawType : acceptTypes) {
                        if (rawType == null) continue;
                        for (String part : rawType.split(",")) {
                            String trimmed = part.trim();
                            if (trimmed.isEmpty()) continue;
                            if ("*/*".equals(trimmed) || !trimmed.contains("/")) {
                                allowAny = true;
                            } else {
                                validMimes.add(trimmed);
                            }
                        }
                    }
                    if (!allowAny && !validMimes.isEmpty()) {
                        intent.putExtra(Intent.EXTRA_MIME_TYPES, validMimes.toArray(new String[0]));
                    }
                }
                if (fileChooserParams != null && fileChooserParams.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                    intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                }

                try {
                    startActivityForResult(intent, REQ_FILE_CHOOSER);
                    return true;
                } catch (Exception error) {
                    pendingFileCallback = null;
                    filePathCallback.onReceiveValue(null);
                    return false;
                }
            }
        });

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            try {
                backInvokedCallback = this::handleHardwareBack;
                getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                        OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                        backInvokedCallback
                );
            } catch (Throwable ignored) {
                backInvokedCallback = null;
            }
        }

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(START_URL);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_CAMERA_CAPTURE) {
            handleCameraCaptureResult(resultCode, data);
            return;
        }
        if (requestCode != REQ_FILE_CHOOSER) return;

        ValueCallback<Uri[]> callback = pendingFileCallback;
        pendingFileCallback = null;
        if (callback == null) return;

        if (resultCode != RESULT_OK || data == null) {
            callback.onReceiveValue(null);
            return;
        }

        ClipData clip = data.getClipData();
        if (clip != null && clip.getItemCount() > 0) {
            Uri[] uris = new Uri[clip.getItemCount()];
            for (int i = 0; i < clip.getItemCount(); i++) {
                uris[i] = clip.getItemAt(i).getUri();
            }
            callback.onReceiveValue(uris);
        } else if (data.getData() != null) {
            callback.onReceiveValue(new Uri[]{data.getData()});
        } else {
            callback.onReceiveValue(null);
        }
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        handleHardwareBack();
    }

    private void handleHardwareBack() {
        if (webView == null) {
            finish();
            return;
        }
        webView.evaluateJavascript(
                "(function(){return window.__terminoteHandleBack ? !!window.__terminoteHandleBack() : false;})()",
                result -> {
                    if ("true".equals(result)) {
                        return;
                    }
                    if (webView.canGoBack()) {
                        webView.goBack();
                    } else {
                        finish();
                    }
                }
        );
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
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && backInvokedCallback != null) {
            getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(backInvokedCallback);
            backInvokedCallback = null;
        }
        if (pendingFileCallback != null) {
            pendingFileCallback.onReceiveValue(null);
            pendingFileCallback = null;
        }
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }

    private WebResourceResponse serveBundledAsset(String rawPath) {
        if (rawPath == null || !rawPath.startsWith(ASSET_PREFIX)) {
            return notFoundResponse();
        }
        String assetPath = rawPath.substring(ASSET_PREFIX.length());
        if (assetPath.isEmpty() || assetPath.endsWith("/")) {
            assetPath = assetPath + "index.html";
        }
        if (assetPath.contains("..") || assetPath.startsWith("/")) {
            return notFoundResponse();
        }
        try {
            InputStream stream = getAssets().open(assetPath);
            String mime = guessMimeType(assetPath);
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-store");
            headers.put("Access-Control-Allow-Origin", "*");
            return new WebResourceResponse(mime, "utf-8", 200, "OK", headers, stream);
        } catch (IOException ignored) {
            return notFoundResponse();
        }
    }

    private WebResourceResponse notFoundResponse() {
        return new WebResourceResponse(
                "text/plain",
                "utf-8",
                404,
                "Not Found",
                null,
                new ByteArrayInputStream(new byte[0])
        );
    }

    private String guessMimeType(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html")) return "text/html";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".json") || lower.endsWith(".webmanifest")) return "application/json";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".woff")) return "font/woff";
        if (lower.endsWith(".ttf")) return "font/ttf";
        return "application/octet-stream";
    }

    @SuppressWarnings("deprecation")
    private void applySystemBarColors(String bgHex, boolean isLight) {
        int color;
        try {
            color = Color.parseColor(bgHex);
        } catch (IllegalArgumentException ignored) {
            color = Color.parseColor("#11111b");
        }
        Window window = getWindow();
        if (window == null) return;
        if (rootContainer != null) rootContainer.setBackgroundColor(color);
        if (webView != null) webView.setBackgroundColor(color);
        try {
            window.setStatusBarColor(color);
            window.setNavigationBarColor(color);
            View decor = window.getDecorView();
            if (decor == null) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                WindowInsetsController controller = decor.getWindowInsetsController();
                if (controller != null) {
                    int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                            | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                    controller.setSystemBarsAppearance(isLight ? mask : 0, mask);
                }
            } else {
                int flags = decor.getSystemUiVisibility();
                if (isLight) {
                    flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                    }
                } else {
                    flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        flags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                    }
                }
                decor.setSystemUiVisibility(flags);
            }
        } catch (Throwable ignored) {
            // Ignore OEM system bar tint issues.
        }
    }

    private String sanitizeFilename(String raw) {
        String cleaned = raw == null ? "" : raw.replaceAll("[\\\\/:*?\"<>|]", "_").trim();
        return cleaned.isEmpty() ? "terminote-export.txt" : cleaned;
    }

    private boolean writeDownloadBytes(String rawFilename, String mimeType, byte[] bytes) {
        String filename = sanitizeFilename(rawFilename);
        String safeMime = (mimeType == null || mimeType.trim().isEmpty()) ? "application/octet-stream" : mimeType;

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, filename);
                values.put(MediaStore.Downloads.MIME_TYPE, safeMime);
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Terminote");
                values.put(MediaStore.Downloads.IS_PENDING, 1);

                ContentResolver resolver = getContentResolver();
                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) return false;
                try (OutputStream out = resolver.openOutputStream(uri)) {
                    if (out == null) return false;
                    out.write(bytes);
                    out.flush();
                }
                values.clear();
                values.put(MediaStore.Downloads.IS_PENDING, 0);
                resolver.update(uri, values, null, null);
                return true;
            } else {
                File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (dir == null) dir = getFilesDir();
                if (!dir.exists()) dir.mkdirs();
                File target = new File(dir, filename);
                try (FileOutputStream out = new FileOutputStream(target)) {
                    out.write(bytes);
                    out.flush();
                }
                return true;
            }
        } catch (Exception ignored) {
            return false;
        }
    }

    private boolean isTrustedManifestUrl(String url) {
        if (url == null) return false;
        return url.equals("https://syntaxboybe.github.io/terminote/apk-release.json")
                || url.startsWith("https://syntaxboybe.github.io/terminote/apk-release.json?")
                || url.equals("https://raw.githubusercontent.com/syntaxboybe/terminote/main/public/apk-release.json")
                || url.startsWith("https://raw.githubusercontent.com/syntaxboybe/terminote/main/public/apk-release.json?");
    }

    private String fetchManifestSync(String manifestUrl) {
        if (!isTrustedManifestUrl(manifestUrl)) return "ERROR:untrusted-url";
        HttpURLConnection conn = null;
        try {
            String currentUrl = manifestUrl;
            for (int hops = 0; hops < 3; hops++) {
                conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(10000);
                conn.setUseCaches(false);
                conn.setRequestProperty("Connection", "close");
                conn.setRequestProperty("Cache-Control", "no-cache");
                conn.setInstanceFollowRedirects(false);
                int code = conn.getResponseCode();
                if (code >= 300 && code < 400) {
                    String next = conn.getHeaderField("Location");
                    conn.disconnect();
                    if (next == null || !next.startsWith("https://")) return "ERROR:untrusted-redirect";
                    currentUrl = next;
                    continue;
                }
                if (code != HttpURLConnection.HTTP_OK) return "ERROR:HTTP " + code;
                break;
            }
            if (conn == null) return "ERROR:no-connection";
            final int maxBytes = 65536;
            java.io.ByteArrayOutputStream baos = new java.io.ByteArrayOutputStream();
            try (InputStream in = conn.getInputStream()) {
                byte[] buf = new byte[4096];
                int read;
                int total = 0;
                while ((read = in.read(buf)) != -1) {
                    total += read;
                    if (total > maxBytes) return "ERROR:response-too-large";
                    baos.write(buf, 0, read);
                }
            }
            return baos.toString("UTF-8");
        } catch (Exception error) {
            String name = error.getClass().getSimpleName();
            String msg = error.getMessage() == null ? "" : error.getMessage();
            String combined = msg.isEmpty() ? name : (name + ": " + msg);
            if (combined.length() > 140) combined = combined.substring(0, 140);
            android.util.Log.w("TerminoteUpdate", "fetchManifestSync failed: " + combined);
            return "ERROR:" + combined;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private boolean isTrustedUpdateUrl(String url) {
        if (url == null) return false;
        return (url.startsWith("https://syntaxboybe.github.io/terminote/")
                || url.startsWith("https://github.com/syntaxboybe/terminote/"))
                && url.endsWith(".apk");
    }

    private void notifyUpdateStatus(String state, String detail) {
        String safeState = state == null ? "" : state.replace("'", "");
        String safeDetail = detail == null ? "" : detail.replace("\\", "\\\\").replace("'", "\\'").replace("\n", " ");
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(
                        "if(window.__terminoteUpdateStatus){window.__terminoteUpdateStatus('" + safeState + "','" + safeDetail + "');}",
                        null
                );
            }
        });
    }

    private void launchApkInstaller(File apkFile) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
            notifyUpdateStatus("permission", "Allow Install unknown apps for Terminote, then tap Update again.");
            try {
                Intent permIntent = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getPackageName())
                );
                startActivity(permIntent);
            } catch (Exception ignored) {
                notifyUpdateStatus("error", "Enable Install unknown apps in Android Settings.");
            }
            return;
        }

        try {
            Uri contentUri = ApkUpdateProvider.getUpdateUri();
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(contentUri, ApkUpdateProvider.APK_MIME);
            installIntent.setClipData(ClipData.newRawUri("Terminote update", contentUri));
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            notifyUpdateStatus("installing", "");
            startActivity(installIntent);
        } catch (Exception error) {
            notifyUpdateStatus("error", "Could not open Android installer.");
        }
    }

    private void downloadAndInstallApk(String apkUrl, String expectedSha256) {
        notifyUpdateStatus("downloading", "");
        new Thread(() -> {
            File target = ApkUpdateProvider.getUpdateFile(MainActivity.this);
            File temp = new File(target.getParentFile(), ApkUpdateProvider.UPDATE_FILE_NAME + ".tmp");
            HttpURLConnection conn = null;
            try {
                String currentUrl = apkUrl;
                for (int hops = 0; hops < 5; hops++) {
                    conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setInstanceFollowRedirects(false);
                    int code = conn.getResponseCode();
                    if (code >= 300 && code < 400) {
                        String next = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (next == null || !next.startsWith("https://")) {
                            throw new IOException("Untrusted redirect");
                        }
                        currentUrl = next;
                        continue;
                    }
                    if (code != HttpURLConnection.HTTP_OK) {
                        throw new IOException("HTTP " + code);
                    }
                    break;
                }
                if (conn == null) throw new IOException("Connection failed");

                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                long total = 0;
                final long maxBytes = 25L * 1024L * 1024L;
                try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(temp)) {
                    byte[] buffer = new byte[16384];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        total += read;
                        if (total > maxBytes) throw new IOException("APK exceeds size limit");
                        digest.update(buffer, 0, read);
                        out.write(buffer, 0, read);
                    }
                    out.flush();
                }

                if (expectedSha256 != null && expectedSha256.trim().length() == 64) {
                    byte[] hashBytes = digest.digest();
                    StringBuilder hex = new StringBuilder(64);
                    for (byte b : hashBytes) hex.append(String.format(Locale.ROOT, "%02x", b));
                    if (!expectedSha256.trim().equalsIgnoreCase(hex.toString())) {
                        temp.delete();
                        notifyUpdateStatus("error", "Update checksum verification failed.");
                        return;
                    }
                }

                if (target.exists()) target.delete();
                if (!temp.renameTo(target)) {
                    throw new IOException("Could not finalize downloaded APK");
                }
                runOnUiThread(() -> launchApkInstaller(target));
            } catch (Exception ignored) {
                if (temp.exists()) temp.delete();
                notifyUpdateStatus("error", "Download failed — use browser download instead.");
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    private class TerminoteNativeBridge {
        @JavascriptInterface
        public boolean saveFile(String filename, String mimeType, String base64Data) {
            if (base64Data == null) return false;
            byte[] bytes;
            try {
                bytes = Base64.decode(base64Data, Base64.DEFAULT);
            } catch (IllegalArgumentException ignored) {
                return false;
            }
            boolean ok = writeDownloadBytes(filename, mimeType, bytes);
            runOnUiThread(() -> Toast.makeText(
                    MainActivity.this,
                    ok ? "Saved " + sanitizeFilename(filename) + " to Downloads" : "Could not save file",
                    Toast.LENGTH_SHORT
            ).show());
            return ok;
        }

        @JavascriptInterface
        public void setThemeColors(String bgHex, boolean isLight) {
            runOnUiThread(() -> applySystemBarColors(bgHex, isLight));
        }

        @JavascriptInterface
        public boolean installApkUpdate(String apkUrl, String expectedSha256) {
            if (!isTrustedUpdateUrl(apkUrl)) {
                notifyUpdateStatus("error", "Untrusted update URL.");
                return false;
            }
            downloadAndInstallApk(apkUrl, expectedSha256);
            return true;
        }

        @JavascriptInterface
        public String fetchUpdateManifest(String manifestUrl) {
            return fetchManifestSync(manifestUrl);
        }

        @JavascriptInterface
        public boolean setScreenOrientation(String mode) {
            final int requested;
            if ("landscape".equalsIgnoreCase(mode)) {
                requested = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE;
            } else if ("portrait".equalsIgnoreCase(mode)) {
                requested = ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT;
            } else {
                requested = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;
            }
            runOnUiThread(() -> setRequestedOrientation(requested));
            return true;
        }

        @JavascriptInterface
        public boolean captureCameraPhoto() {
            runOnUiThread(() -> launchCameraCapture());
            return true;
        }

        @JavascriptInterface
        public boolean recognizeImageText(String base64Jpeg) {
            if (base64Jpeg == null || base64Jpeg.trim().isEmpty()) {
                notifyOcrResult(false, "Empty image data.");
                return false;
            }
            runMlKitTextRecognition(base64Jpeg);
            return true;
        }
    }

    private void launchCameraCapture() {
        try {
            File photoFile = ApkUpdateProvider.getScanPhotoFile(this);
            if (photoFile.exists()) photoFile.delete();
            Uri photoUri = ApkUpdateProvider.getScanPhotoUri();
            Intent captureIntent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            captureIntent.putExtra(MediaStore.EXTRA_OUTPUT, photoUri);
            captureIntent.setClipData(ClipData.newRawUri("Terminote scan photo", photoUri));
            captureIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            startActivityForResult(captureIntent, REQ_CAMERA_CAPTURE);
        } catch (Exception error) {
            notifyCameraResult(false, "Could not launch camera app.");
        }
    }

    private void handleCameraCaptureResult(int resultCode, Intent data) {
        if (resultCode != RESULT_OK) {
            notifyCameraResult(false, "Camera capture cancelled.");
            return;
        }
        new Thread(() -> {
            File photoFile = ApkUpdateProvider.getScanPhotoFile(MainActivity.this);
            try {
                Bitmap bitmap = null;
                int rotationDegrees = 0;
                if (photoFile.exists() && photoFile.length() > 0) {
                    try {
                        ExifInterface exif = new ExifInterface(photoFile.getAbsolutePath());
                        int orient = exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
                        if (orient == ExifInterface.ORIENTATION_ROTATE_90) rotationDegrees = 90;
                        else if (orient == ExifInterface.ORIENTATION_ROTATE_180) rotationDegrees = 180;
                        else if (orient == ExifInterface.ORIENTATION_ROTATE_270) rotationDegrees = 270;
                    } catch (Exception ignored) {
                        rotationDegrees = 0;
                    }
                    BitmapFactory.Options bounds = new BitmapFactory.Options();
                    bounds.inJustDecodeBounds = true;
                    BitmapFactory.decodeFile(photoFile.getAbsolutePath(), bounds);
                    int maxDim = Math.max(bounds.outWidth, bounds.outHeight);
                    int sampleSize = 1;
                    while (maxDim / sampleSize > 2048) sampleSize *= 2;
                    BitmapFactory.Options decodeOpts = new BitmapFactory.Options();
                    decodeOpts.inSampleSize = sampleSize;
                    bitmap = BitmapFactory.decodeFile(photoFile.getAbsolutePath(), decodeOpts);
                } else if (data != null && data.getExtras() != null) {
                    Object thumb = data.getExtras().get("data");
                    if (thumb instanceof Bitmap) bitmap = (Bitmap) thumb;
                }

                if (bitmap == null) {
                    notifyCameraResult(false, "Could not read captured photo.");
                    return;
                }

                if (rotationDegrees != 0) {
                    Matrix matrix = new Matrix();
                    matrix.postRotate(rotationDegrees);
                    Bitmap rotated = Bitmap.createBitmap(bitmap, 0, 0, bitmap.getWidth(), bitmap.getHeight(), matrix, true);
                    if (rotated != bitmap) bitmap.recycle();
                    bitmap = rotated;
                }

                int maxSide = Math.max(bitmap.getWidth(), bitmap.getHeight());
                if (maxSide > 1600) {
                    float scale = 1600f / maxSide;
                    int newW = Math.max(1, Math.round(bitmap.getWidth() * scale));
                    int newH = Math.max(1, Math.round(bitmap.getHeight() * scale));
                    Bitmap scaled = Bitmap.createScaledBitmap(bitmap, newW, newH, true);
                    if (scaled != bitmap) bitmap.recycle();
                    bitmap = scaled;
                }

                ByteArrayOutputStream baos = new ByteArrayOutputStream();
                bitmap.compress(Bitmap.CompressFormat.JPEG, 86, baos);
                bitmap.recycle();
                String b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
                notifyCameraResult(true, "data:image/jpeg;base64," + b64);
            } catch (Exception error) {
                notifyCameraResult(false, "Failed to process captured photo.");
            } finally {
                if (photoFile.exists()) photoFile.delete();
            }
        }).start();
    }

    private void runMlKitTextRecognition(String base64Jpeg) {
        new Thread(() -> {
            Bitmap bitmap = null;
            try {
                byte[] bytes = Base64.decode(base64Jpeg, Base64.DEFAULT);
                bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
                if (bitmap == null) {
                    notifyOcrResult(false, "Could not decode image for OCR.");
                    return;
                }
                final Bitmap finalBitmap = bitmap;
                InputImage inputImage = InputImage.fromBitmap(finalBitmap, 0);
                TextRecognizer recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
                recognizer.process(inputImage)
                        .addOnSuccessListener(result -> {
                            try {
                                JSONArray blocksJson = new JSONArray();
                                for (Text.TextBlock block : result.getTextBlocks()) {
                                    JSONArray linesJson = new JSONArray();
                                    for (Text.Line line : block.getLines()) {
                                        JSONObject lineObj = new JSONObject();
                                        lineObj.put("text", line.getText());
                                        Rect box = line.getBoundingBox();
                                        if (box != null && box.height() > 0) {
                                            lineObj.put("height", box.height());
                                        }
                                        linesJson.put(lineObj);
                                    }
                                    JSONObject blockObj = new JSONObject();
                                    blockObj.put("lines", linesJson);
                                    blocksJson.put(blockObj);
                                }
                                notifyOcrResult(true, blocksJson.toString());
                            } catch (Exception error) {
                                notifyOcrResult(false, "Failed to format ML Kit result.");
                            } finally {
                                finalBitmap.recycle();
                                recognizer.close();
                            }
                        })
                        .addOnFailureListener(error -> {
                            finalBitmap.recycle();
                            recognizer.close();
                            String msg = error.getMessage();
                            notifyOcrResult(false, msg != null && !msg.isEmpty() ? msg : "On-device OCR failed.");
                        });
            } catch (Exception error) {
                if (bitmap != null) bitmap.recycle();
                notifyOcrResult(false, "On-device OCR error.");
            }
        }).start();
    }

    private void notifyCameraResult(boolean ok, String payload) {
        String quoted = JSONObject.quote(payload == null ? "" : payload);
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(
                        "if(window.__terminoteCameraResult){window.__terminoteCameraResult(" + (ok ? "true" : "false") + "," + quoted + ");}",
                        null
                );
            }
        });
    }

    private void notifyOcrResult(boolean ok, String payload) {
        String quoted = JSONObject.quote(payload == null ? "" : payload);
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(
                        "if(window.__terminoteOcrResult){window.__terminoteOcrResult(" + (ok ? "true" : "false") + "," + quoted + ");}",
                        null
                );
            }
        });
    }
}
