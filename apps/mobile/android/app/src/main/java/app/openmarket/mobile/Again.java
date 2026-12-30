package app.openmarket.mobile;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** 手机重启、装了新版以后，后台盯盘不会自己回来。开着它的人要知道 */
public class Again extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        String what = i.getAction();
        if ((Intent.ACTION_BOOT_COMPLETED.equals(what) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(what)) && Notices.words(c).getBoolean("on", false) && !Notices.words(c).getBoolean("rest", false)) Notices.ended(c);
    }
}
