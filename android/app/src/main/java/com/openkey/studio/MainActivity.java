package com.openkey.studio;

import android.os.Bundle;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DeviceAppsPlugin.class);

        bridgeBuilder.addWebViewListener(new WebViewListener() {
            @Override
            public void onReceivedError(WebView webView) {
                fallbackToLocal(webView);
            }

            @Override
            public void onReceivedHttpError(WebView webView) {
                fallbackToLocal(webView);
            }

            private void fallbackToLocal(final WebView webView) {
                if (webView == null || bridge == null) return;
                try {
                    final String localUrl = bridge.getLocalUrl();
                    if (localUrl != null) {
                        webView.post(() -> {
                            String current = webView.getUrl();
                            if (current == null || !current.startsWith(localUrl)) {
                                webView.loadUrl(localUrl);
                            }
                        });
                    }
                } catch (Exception ignored) {}
            }
        });

        super.onCreate(savedInstanceState);
    }
}
