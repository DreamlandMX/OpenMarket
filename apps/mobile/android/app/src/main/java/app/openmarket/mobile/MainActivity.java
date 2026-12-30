package app.openmarket.mobile;

import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Pattern;

/** 外壳。页面就是手机网页那一套，装在软件里面 */
public class MainActivity extends BridgeActivity {
    /** 跑 Pine 脚本的线程用的文件。网页版由离线缓存加上限制，这里由外壳加 */
    private static final Pattern SCRIPTS = Pattern.compile("/pine-worker[^/]*\\.js$");
    private static final String SEAL = "default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src 'none'";

    /** 网页进程最近两次没了的时间。一分钟里第三次就不再重开，免得一直转 */
    private static final long[] gone = new long[2];

    @Override
    protected void onCreate(Bundle state) {
        registerPlugin(Shell.class);
        super.onCreate(state);
        if (bridge == null) return;
        bridge.setWebViewClient(new Client(bridge));
        WebSettings s = bridge.getWebView().getSettings();
        // 页面自己发的请求也不带手机型号，和 Chrome 现在的写法一样
        s.setUserAgentString(s.getUserAgentString().replaceFirst("\\(Linux; Android [^)]*\\)", "(Linux; Android 10; K; wv)"));
        // 系统的字号由页面自己放大整页来跟，只放大字会挤坏版式，见 src/scale.ts
        s.setTextZoom(100);
        // 系统的网页引擎太旧时，显示的是请人更新的那一页。有的旧引擎用显卡画不出字，这一页不用显卡
        if (!bridge.isMinimumWebViewInstalled()) {
            bridge.getWebView().setLayerType(View.LAYER_TYPE_SOFTWARE, null);
            WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            bars.setAppearanceLightStatusBars(false);
            bars.setAppearanceLightNavigationBars(false);
        }
        // 返回键先交给页面：关掉最上面的窗口，没有可关的才退到后台
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                Shell s = Shell.of(bridge);
                if (s == null || !s.back()) moveTaskToBack(true);
            }
        });
    }

    private final class Client extends BridgeWebViewClient {
        Client(Bridge b) { super(b); }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            WebResourceResponse r = super.shouldInterceptRequest(view, request);
            String path = request.getUrl().getPath();
            if (r == null || path == null || !SCRIPTS.matcher(path).find()) return r;
            Map<String, String> head = new HashMap<>();
            if (r.getResponseHeaders() != null) head.putAll(r.getResponseHeaders());
            head.put("Content-Security-Policy", SEAL);
            r.setResponseHeaders(head);
            return r;
        }

        /** 系统收走了网页那个进程。整个软件不用跟着退，重新开一次页面 */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            WatchService.lost(MainActivity.this);
            long at = SystemClock.elapsedRealtime();
            boolean again = gone[0] != 0 && at - gone[0] < 60_000;
            gone[0] = gone[1];
            gone[1] = at;
            if (!again) { recreate(); return true; }
            Toast.makeText(MainActivity.this, Notices.word(MainActivity.this, "broken", "连续出错，先关掉了。请稍后再打开"), Toast.LENGTH_LONG).show();
            finish();
            return true;
        }
    }
}
