package com.sawad.movies;

import android.annotation.SuppressLint;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.appcompat.app.AppCompatActivity;

/**
 * غلاف أندرويد لتطبيق سينما.
 * يحمّل واجهة المنصة من سيرفرك، ويدعم ملء الشاشة للفيديو وزر الرجوع.
 */
public class MainActivity extends AppCompatActivity {

    private WebView web;
    private FrameLayout container;
    private View fullscreenView;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private SharedPreferences prefs;
    private View errorView;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        container = new FrameLayout(this);
        container.setBackgroundColor(Color.parseColor("#08080B"));
        setContentView(container);

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#08080B"));
        container.addView(web, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        }

        prefs = getSharedPreferences("sawad", MODE_PRIVATE);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                hideError();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP
                        && request != null && request.isForMainFrame()) {
                    showError(error != null ? String.valueOf(error.getDescription()) : "تعذّر الاتصال");
                }
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (fullscreenView != null) { callback.onCustomViewHidden(); return; }
                fullscreenView = view;
                fullscreenCallback = callback;
                container.addView(view, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                web.setVisibility(View.GONE);
                hideSystemUi();
            }

            @Override
            public void onHideCustomView() {
                if (fullscreenView == null) return;
                container.removeView(fullscreenView);
                fullscreenView = null;
                web.setVisibility(View.VISIBLE);
                if (fullscreenCallback != null) fullscreenCallback.onCustomViewHidden();
                fullscreenCallback = null;
                showSystemUi();
            }
        });

        web.loadUrl(serverUrl());
    }

    /** عنوان السيرفر: المحفوظ من المستخدم، وإلا ما بُني به التطبيق. */
    private String serverUrl() {
        String saved = prefs != null ? prefs.getString("server_url", "") : "";
        String url = (saved == null || saved.trim().isEmpty()) ? BuildConfig.SERVER_URL : saved.trim();
        if (!url.startsWith("http")) url = "http://" + url;
        return url;
    }

    /** شاشة بديلة عند تعذّر الوصول للسيرفر: يكتب المستخدم العنوان ويحفظه. */
    private void showError(String reason) {
        if (errorView != null) return;
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.parseColor("#08080B"));
        int pad = (int) (24 * getResources().getDisplayMetrics().density);
        box.setPadding(pad, pad, pad, pad);

        TextView t = new TextView(this);
        t.setText("تعذّر الوصول إلى السيرفر");
        t.setTextColor(Color.parseColor("#E9EDF5"));
        t.setTextSize(18);
        t.setGravity(Gravity.CENTER);
        box.addView(t);

        TextView sub = new TextView(this);
        sub.setText(reason + "\nأدخل عنوان المنصة (مثال: https://movies.example.com)");
        sub.setTextColor(Color.parseColor("#8D96A8"));
        sub.setTextSize(13);
        sub.setGravity(Gravity.CENTER);
        sub.setPadding(0, pad / 2, 0, pad / 2);
        box.addView(sub);

        EditText input = new EditText(this);
        input.setHint("https://...");
        input.setText(serverUrl());
        input.setTextColor(Color.parseColor("#E9EDF5"));
        input.setHintTextColor(Color.parseColor("#5C6478"));
        input.setInputType(InputType.TYPE_TEXT_VARIATION_URI);
        input.setSingleLine(true);
        box.addView(input);

        Button go = new Button(this);
        go.setText("اتصال");
        go.setOnClickListener(v -> {
            String url = input.getText().toString().trim();
            if (!url.startsWith("http")) url = "http://" + url;
            prefs.edit().putString("server_url", url).apply();
            hideError();
            web.loadUrl(url);
        });
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = pad / 2;
        box.addView(go, lp);

        errorView = box;
        container.addView(box, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private void hideError() {
        if (errorView == null) return;
        container.removeView(errorView);
        errorView = null;
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    private void showSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
    }

    @Override
    public void onBackPressed() {
        if (fullscreenView != null) {
            ((WebChromeClient) web.getWebChromeClient()).onHideCustomView();
            return;
        }
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }
}
