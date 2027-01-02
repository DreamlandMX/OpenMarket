package app.openmarket.mobile;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.PowerManager;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.util.Base64OutputStream;
import android.view.View;
import android.webkit.WebView;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.Bridge;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginHandle;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.CookieHandler;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** 页面要手机系统做的事：通知、保存文件、后台盯盘，和取那些不让网页读的网站 */
@CapacitorPlugin(name = "Shell", permissions = @Permission(alias = "notice", strings = { Manifest.permission.POST_NOTIFICATIONS }))
public class Shell extends Plugin {
    /** 一次最多读这么多，免得把内存占满 */
    private static final int MOST = 24 << 20;
    /** 只替页面读这些网站。别的地址只许发，用来把提醒送到用户自己填的地方 */
    private static final Set<String> READS = new HashSet<>(Arrays.asList(
        "alfred.stlouisfed.org",
        "api.coinbase.com",
        "api.github.com",
        "app.hyperliquid.xyz",
        "apps.bea.gov",
        "bin.bnbstatic.com",
        "cdn.cboe.com",
        "contract.mexc.com",
        "data-api.ecb.europa.eu",
        "data.sec.gov",
        "fred.stlouisfed.org",
        "home.treasury.gov",
        "nfs.faireconomy.media",
        "query1.finance.yahoo.com",
        "www.census.gov",
        "www.deribit.com",
        "www.federalreserve.gov",
        "www.mof.go.jp",
        "www.nyse.com",
        "www.tradingview.com"
    ));
    /** 所有请求都只自报这个名字，不带手机型号 */
    private static final String NAME = "OpenMarket/1.0";
    private final ExecutorService web = Executors.newCachedThreadPool();
    /** 正在取的，页面不要了就断开 */
    private final Map<String, HttpURLConnection> asking = new ConcurrentHashMap<>();
    private byte[] saving;

    /** cdn.cboe.com 和 cdn-api.cboe.com 是一家 */
    private static boolean sameHouse(String from, String to) { return to.equals(from) || to.endsWith(from.substring(from.indexOf('.'))); }

    static Shell of(Bridge b) {
        PluginHandle h = b.getPlugin("Shell");
        return h == null ? null : (Shell) h.getInstance();
    }

    @Override
    public void load() {
        // 外壳框架会替所有请求记 Cookie，这里不要
        CookieHandler.setDefault(null);
        WatchService.stopped = () -> notifyListeners("watch", new JSObject().put("on", false));
        WatchService.turned = () -> { if (getBridge().getWebView() instanceof KeptWebView w) w.settle(); };
        steady(WatchService.on());
        paint(Notices.words(getContext()).getInt("tint", 0));
    }

    /** 状态栏和底部按键后面的颜色，和页面一样 */
    private void paint(int color) {
        if (color == 0) return;
        getBridge().executeOnMainThread(() -> {
            getActivity().getWindow().getDecorView().setBackgroundColor(color);
            // 安卓 14 和以前，状态栏和底部按键有自己的颜色
            if (Build.VERSION.SDK_INT < 35) { getActivity().getWindow().setStatusBarColor(color); getActivity().getWindow().setNavigationBarColor(color); }
            ((View) getBridge().getWebView().getParent()).setBackgroundColor(color);
            getBridge().getWebView().setBackgroundColor(color);
        });
    }

    /** 转屏、换深浅色时，框架会把背景改回去 */
    @Override
    protected void handleOnConfigurationChanged(Configuration now) {
        super.handleOnConfigurationChanged(now);
        notifyListeners("font", new JSObject().put("font", now.fontScale));
        getBridge().getWebView().post(() -> paint(Notices.words(getContext()).getInt("tint", 0)));
    }

    @PluginMethod
    public void tint(PluginCall call) {
        int color;
        try { color = Color.parseColor(call.getString("color", "")); } catch (IllegalArgumentException e) { call.reject("颜色不对"); return; }
        Notices.words(getContext()).edit().putInt("tint", color).apply();
        paint(color);
        call.resolve();
    }

    /** 用户点了“粘贴”才读。系统自己会提示软件读了剪贴板 */
    @PluginMethod
    public void paste(PluginCall call) {
        ClipData d = getContext().getSystemService(ClipboardManager.class).getPrimaryClip();
        CharSequence t = d == null || d.getItemCount() == 0 ? null : d.getItemAt(0).coerceToText(getContext());
        call.resolve(new JSObject().put("text", t == null ? "" : t.toString()));
    }

    /** 有页面在听才算交出去了 */
    boolean back() {
        if (!hasListeners("back")) return false;
        notifyListeners("back", new JSObject());
        return true;
    }

    @Override
    protected void handleOnNewIntent(Intent i) {
        super.handleOnNewIntent(i);
        if (i == null || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        String open = i.getStringExtra("open");
        if (open == null) return;
        JSObject o = new JSObject().put("open", open);
        String every = i.getStringExtra("every");
        if (every != null) o.put("every", every);
        i.removeExtra("open");
        notifyListeners("tap", o, true);
    }

    @Override
    protected void handleOnStart() { super.handleOnStart(); notifyListeners("seen", new JSObject().put("on", true)); }

    @Override
    protected void handleOnStop() { super.handleOnStop(); notifyListeners("seen", new JSObject().put("on", false)); }

    @Override
    protected void handleOnDestroy() {
        WatchService.stopped = null;
        WatchService.turned = null;
        WatchService.lost(getContext());
        web.shutdownNow();
        super.handleOnDestroy();
    }

    private String notice() {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notice") != PermissionState.GRANTED) return getPermissionState("notice") == PermissionState.DENIED ? "denied" : "default";
        return Notices.allowed(getContext()) ? "granted" : "denied";
    }

    @PluginMethod
    public void info(PluginCall call) {
        PowerManager p = getContext().getSystemService(PowerManager.class);
        call.resolve(new JSObject().put("version", BuildConfig.VERSION_NAME).put("font", getContext().getResources().getConfiguration().fontScale).put("notice", notice()).put("watching", WatchService.on()).put("on", Notices.words(getContext()).getBoolean("on", false)).put("free", p.isIgnoringBatteryOptimizations(getContext().getPackageName())));
    }

    /** 通知上的字跟着软件里选的语言走 */
    @PluginMethod
    public void words(PluginCall call) {
        SharedPreferences.Editor e = Notices.words(getContext()).edit();
        for (Iterator<String> k = call.getData().keys(); k.hasNext(); ) { String key = k.next(); e.putString(key, call.getString(key)); }
        e.apply();
        Notices.channels(getContext());
        call.resolve();
    }

    @PluginMethod
    public void askNotice(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notice") != PermissionState.GRANTED) requestPermissionForAlias("notice", call, "asked");
        else call.resolve(new JSObject().put("notice", notice()));
    }

    @PermissionCallback
    private void asked(PluginCall call) { call.resolve(new JSObject().put("notice", notice())); }

    @PluginMethod
    public void noticeSettings(PluginCall call) {
        getActivity().startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName()));
        call.resolve();
    }

    @PluginMethod
    public void show(PluginCall call) {
        Notices.show(getContext(), call.getString("title", "OpenMarket"), call.getString("text", ""), Boolean.TRUE.equals(call.getBoolean("sound", false)), call.getString("open"), call.getString("every"));
        call.resolve();
    }

    @PluginMethod
    public void leave(PluginCall call) {
        getActivity().runOnUiThread(() -> getActivity().moveTaskToBack(true));
        call.resolve();
    }

    /** 盯盘时，切到后台也不让系统先收走网页那个进程 */
    private void steady(boolean on) { getBridge().executeOnMainThread(() -> { /* 轮到它时窗口可能已经关了，再碰页面会闪退 */ if (!getActivity().isDestroyed()) getBridge().getWebView().setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, !on); }); }

    @PluginMethod
    public void watch(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        // 只是没有提醒可看，先歇着：开关还算开着，重启手机以后也不用说“停了”
        boolean rest = Boolean.TRUE.equals(call.getBoolean("rest", false));
        try { if (on) WatchService.begin(getContext()); else WatchService.end(getContext()); } catch (RuntimeException e) { call.reject("系统没有答应在后台运行"); return; }
        Notices.words(getContext()).edit().putBoolean("on", on || rest).putBoolean("rest", rest).apply();
        steady(on);
        call.resolve();
    }

    @PluginMethod
    public void beat(PluginCall call) {
        WatchService.beat(call.getString("text", ""));
        call.resolve();
    }

    /** 请系统别为了省电关掉它。要用户在系统的窗口里点同意 */
    @PluginMethod
    public void power(PluginCall call) {
        try { startActivityForResult(call, new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getContext().getPackageName())), "powered"); } catch (ActivityNotFoundException e) { call.reject("这台手机没有这个设置"); }
    }

    @ActivityCallback
    private void powered(PluginCall call, ActivityResult r) { if (call != null) info(call); }

    /** 用系统的“保存到”窗口存一个文件，存哪里由用户选 */
    @PluginMethod
    public void save(PluginCall call) {
        String data = call.getString("data");
        if (data == null) { call.reject("没有内容"); return; }
        if (saving != null) { call.reject("上一个文件还在保存"); return; }
        saving = Base64.decode(data, Base64.DEFAULT);
        // 切去选位置时，框架会把这次请求整个交给系统存着，太大软件就会闪退，所以先把内容拿掉
        call.getData().remove("data");
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(call.getString("type", "application/octet-stream")).putExtra(Intent.EXTRA_TITLE, call.getString("name", "OpenMarket"));
        try { startActivityForResult(call, i, "saved"); } catch (ActivityNotFoundException e) { saving = null; call.reject("这台手机不能保存文件"); }
    }

    @ActivityCallback
    private void saved(PluginCall call, ActivityResult r) {
        byte[] body = saving;
        saving = null;
        Uri to = r.getResultCode() == Activity.RESULT_OK && r.getData() != null ? r.getData().getData() : null;
        // 选位置时软件被系统关过，内容已经没了，别留下一个空文件
        if (to != null && body == null) try { DocumentsContract.deleteDocument(getContext().getContentResolver(), to); } catch (IOException | RuntimeException e) { }
        if (call == null) return;
        if (to == null || body == null) { call.resolve(new JSObject().put("saved", false)); return; }
        web.execute(() -> {
            try (OutputStream out = getContext().getContentResolver().openOutputStream(to, "wt")) { if (out == null) throw new IOException(); out.write(body); } catch (IOException | RuntimeException e) { call.reject("文件没有写进去"); return; }
            call.resolve(new JSObject().put("saved", true));
        });
    }

    /** 图片直接放进相册。安卓 10 起不用另外要权限，更旧的由页面改用“保存到” */
    @PluginMethod
    public void album(PluginCall call) {
        String data = call.getString("data"), name = call.getString("name", "OpenMarket.png"), type = call.getString("type", "image/png");
        if (Build.VERSION.SDK_INT < 29 || data == null) { call.reject("放不进相册"); return; }
        web.execute(() -> {
            ContentResolver all = getContext().getContentResolver();
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            v.put(MediaStore.MediaColumns.MIME_TYPE, type);
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/OpenMarket");
            v.put(MediaStore.MediaColumns.IS_PENDING, 1);
            Uri to = null;
            try {
                to = all.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
                if (to == null) throw new IOException();
                try (OutputStream out = all.openOutputStream(to)) { if (out == null) throw new IOException(); out.write(Base64.decode(data, Base64.DEFAULT)); }
                v.clear();
                v.put(MediaStore.MediaColumns.IS_PENDING, 0);
                all.update(to, v, null, null);
            } catch (IOException | RuntimeException e) { if (to != null) all.delete(to, null, null); call.reject("放不进相册"); return; }
            call.resolve();
        });
    }

    /** 打开系统的分享窗口，发给谁由用户选。图片只放在临时文件夹里，下次分享时清掉 */
    @PluginMethod
    public void share(PluginCall call) {
        String data = call.getString("data"), text = call.getString("text");
        Intent i = new Intent(Intent.ACTION_SEND);
        if (data == null) i.setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
        else try {
            File dir = new File(getContext().getCacheDir(), "share");
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) f.delete();
            dir.mkdirs();
            File f = new File(dir, new File(call.getString("name", "OpenMarket.png")).getName());
            try (OutputStream out = new FileOutputStream(f)) { out.write(Base64.decode(data, Base64.DEFAULT)); }
            Uri at = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".share", f);
            i.setType(call.getString("type", "image/png")).putExtra(Intent.EXTRA_STREAM, at).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION).setClipData(ClipData.newRawUri(null, at));
        } catch (IOException | RuntimeException e) { call.reject("图片没有准备好"); return; }
        getActivity().startActivity(Intent.createChooser(i, null));
        call.resolve();
    }

    /** 取一个网址。只走加密连接，不带也不存 Cookie */
    @PluginMethod
    public void get(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith("https://")) { call.reject("只能取 https 的网址"); return; }
        String how = call.getString("method", "GET");
        if (!"POST".equals(how) && !("GET".equals(how) && READS.contains(Uri.parse(url).getHost()))) { call.reject("不在名单里的网站"); return; }
        String id = call.getString("id", "");
        web.execute(() -> {
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL(url).openConnection();
                if (!id.isEmpty()) asking.put(id, c);
                String method = how, body = call.getString("body");
                c.setRequestMethod(method);
                c.setInstanceFollowRedirects("GET".equals(method));
                c.setConnectTimeout(15_000);
                c.setReadTimeout(25_000);
                c.setRequestProperty("User-Agent", NAME);
                JSObject head = call.getObject("headers", new JSObject());
                for (Iterator<String> k = head.keys(); k.hasNext(); ) { String key = k.next(); c.setRequestProperty(key, head.getString(key)); }
                if (body != null) { c.setDoOutput(true); try (OutputStream out = c.getOutputStream()) { out.write(body.getBytes(StandardCharsets.UTF_8)); } }
                int status = c.getResponseCode();
                // 名单里的网站会转到自家别的域名，可以；转去别家的不读
                if ("GET".equals(method) && !sameHouse(new URL(url).getHost(), c.getURL().getHost())) throw new IOException("转去了名单外的网站");
                InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                // 边取边转。名单有好几兆，整份留着再转会多占几倍内存
                if (in != null) try (InputStream from = in; OutputStream to = new Base64OutputStream(out, Base64.NO_WRAP)) { byte[] part = new byte[16384]; long all = 0; for (int n; (n = from.read(part)) > 0; ) { to.write(part, 0, n); if ((all += n) > MOST) throw new IOException("内容太大"); } }
                String type = c.getContentType(), after = c.getHeaderField("Retry-After");
                JSObject o = new JSObject().put("status", status).put("type", type == null ? "" : type).put("data", out.toString("US-ASCII"));
                if (after != null) o.put("after", after);
                call.resolve(o);
            } catch (SocketTimeoutException e) { call.reject("没有回应", "TIMEOUT"); } catch (Exception | OutOfMemoryError e) { /* 内存不够只算这一次没取到，不闪退 */ call.reject(e.getClass().getSimpleName()); } finally { asking.remove(id); if (c != null) c.disconnect(); }
        });
    }

    @PluginMethod
    public void cut(PluginCall call) {
        HttpURLConnection c = asking.remove(call.getString("id", ""));
        if (c != null) web.execute(c::disconnect);
        call.resolve();
    }
}
