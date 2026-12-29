package app.openmarket.mobile;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

/** 弹通知。分三类：有声音的提醒、没声音的提醒、后台盯盘那一条常驻的。文字由页面给，跟着软件里选的语言 */
final class Notices {
    static final String LOUD = "alert", QUIET = "alert-quiet", WATCH = "watch";
    static final int WATCHING = 1, ENDED = 2;
    private static int next = 100;

    private Notices() {}

    static SharedPreferences words(Context c) { return c.getSharedPreferences("words", Context.MODE_PRIVATE); }
    static String word(Context c, String key, String usual) { return words(c).getString(key, usual); }

    static void channels(Context c) {
        NotificationManager m = c.getSystemService(NotificationManager.class);
        NotificationChannel loud = new NotificationChannel(LOUD, word(c, "loud", "提醒"), NotificationManager.IMPORTANCE_HIGH);
        loud.enableVibration(true);
        loud.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        NotificationChannel quiet = new NotificationChannel(QUIET, word(c, "quiet", "提醒，不响"), NotificationManager.IMPORTANCE_HIGH);
        quiet.setSound(null, null);
        quiet.enableVibration(true);
        NotificationChannel watch = new NotificationChannel(WATCH, word(c, "watch", "后台盯盘"), NotificationManager.IMPORTANCE_LOW);
        watch.setShowBadge(false);
        m.createNotificationChannel(loud);
        m.createNotificationChannel(quiet);
        m.createNotificationChannel(watch);
    }

    /** 点了以后回到软件，要打开哪张图也一起带上 */
    static PendingIntent open(Context c, int id, String symbol, String every) {
        Intent i = new Intent(c, MainActivity.class).setAction("app.openmarket.mobile.OPEN").setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (symbol != null) i.putExtra("open", symbol);
        if (every != null) i.putExtra("every", every);
        return PendingIntent.getActivity(c, id, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static boolean allowed(Context c) { return NotificationManagerCompat.from(c).areNotificationsEnabled(); }

    static void show(Context c, String title, String text, boolean sound, String symbol, String every) {
        if (!allowed(c)) return;
        channels(c);
        int id = next = next >= 1000 ? 100 : next + 1;
        Notification n = new NotificationCompat.Builder(c, sound ? LOUD : QUIET).setSmallIcon(R.drawable.ic_notice).setContentTitle(title).setContentText(text)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(text)).setPriority(NotificationCompat.PRIORITY_HIGH).setCategory(NotificationCompat.CATEGORY_ALARM)
            .setAutoCancel(true).setContentIntent(open(c, id, symbol, every)).build();
        try { NotificationManagerCompat.from(c).notify(id, n); } catch (SecurityException e) { /* 刚被关掉 */ }
    }

    /** 盯盘停了，要让人知道，不能悄悄停 */
    static void ended(Context c) {
        if (!allowed(c)) return;
        channels(c);
        Notification n = new NotificationCompat.Builder(c, LOUD).setSmallIcon(R.drawable.ic_notice).setContentTitle(word(c, "endedTitle", "后台盯盘停了")).setContentText(word(c, "endedText", "点这里打开 OpenMarket，会接着盯"))
            .setAutoCancel(true).setContentIntent(open(c, ENDED, null, null)).build();
        try { NotificationManagerCompat.from(c).notify(ENDED, n); } catch (SecurityException e) { /* 刚被关掉 */ }
    }
}
