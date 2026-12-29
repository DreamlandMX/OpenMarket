package app.openmarket.mobile;

import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

/** 后台盯盘。让软件切到后台、锁屏以后还留着，行情和提醒由页面那边的引擎接着算。
    引擎每分钟报一次平安，太久没报就把实情告诉用户 */
public class WatchService extends Service {
    private static final String STOP = "app.openmarket.mobile.STOP";
    /** 多久没报平安就算停了 */
    private static final long SILENT = 5 * 60_000L, LOOK = 60_000L;
    private static WatchService now;
    /** 用户在通知上点了停止；开了或者停了 */
    static Runnable stopped, turned;

    private final Handler clock = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock lock;
    private long heard;
    private boolean told;

    static boolean on() { return now != null; }

    static void begin(Context c) { ContextCompat.startForegroundService(c, new Intent(c, WatchService.class)); }

    static void end(Context c) { c.stopService(new Intent(c, WatchService.class)); }

    /** 页面那边没了 */
    static void lost(Context c) {
        if (now == null) return;
        Notices.ended(c);
        end(c);
    }

    static void beat(String text) {
        WatchService s = now;
        if (s == null) return;
        s.heard = SystemClock.elapsedRealtime();
        if (s.told) { s.told = false; NotificationManagerCompat.from(s).cancel(Notices.ENDED); }
        if (Notices.allowed(s)) try { NotificationManagerCompat.from(s).notify(Notices.WATCHING, s.sign(text)); } catch (SecurityException e) { /* 刚被关掉 */ }
    }

    private final Runnable look = new Runnable() {
        @Override
        public void run() {
            if (!told && SystemClock.elapsedRealtime() - heard > SILENT) { told = true; Notices.ended(WatchService.this); }
            clock.postDelayed(this, LOOK);
        }
    };

    private Notification sign(String text) {
        PendingIntent off = PendingIntent.getService(this, 0, new Intent(this, WatchService.class).setAction(STOP), PendingIntent.FLAG_IMMUTABLE);
        return new NotificationCompat.Builder(this, Notices.WATCH).setSmallIcon(R.drawable.ic_notice).setContentTitle(Notices.word(this, "watching", "正在盯盘")).setContentText(text)
            .setOngoing(true).setOnlyAlertOnce(true).setShowWhen(false).setPriority(NotificationCompat.PRIORITY_LOW).setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentIntent(Notices.open(this, 0, null, null)).addAction(0, Notices.word(this, "stop", "停止"), off).build();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int id) {
        // 系统关掉以后又自己拉起来的：页面已经不在了，说清楚就退
        if (intent == null) { Notices.ended(this); stopSelf(); return START_NOT_STICKY; }
        if (STOP.equals(intent.getAction())) { Notices.words(this).edit().putBoolean("on", false).apply(); NotificationManagerCompat.from(this).cancel(Notices.ENDED); Runnable tell = stopped; stopSelf(); if (tell != null) tell.run(); return START_NOT_STICKY; }
        Notices.channels(this);
        try {
            ServiceCompat.startForeground(this, Notices.WATCHING, sign(Notices.word(this, "waiting", "正在连接行情")), Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE : 0);
        } catch (RuntimeException e) { Notices.ended(this); stopSelf(); return START_NOT_STICKY; }
        if (now == null) {
            now = this;
            NotificationManagerCompat.from(this).cancel(Notices.ENDED);
            heard = SystemClock.elapsedRealtime();
            lock = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "openmarket:watch");
            lock.setReferenceCounted(false);
            lock.acquire();
            clock.postDelayed(look, LOOK);
            if (turned != null) turned.run();
        }
        return START_STICKY;
    }

    /** 从最近任务里划掉了，页面跟着没了 */
    @Override
    public void onTaskRemoved(Intent root) { Notices.ended(this); stopSelf(); }

    @Override
    public void onDestroy() {
        clock.removeCallbacks(look);
        if (lock != null) lock.release();
        if (now == this) now = null;
        if (turned != null) turned.run();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
