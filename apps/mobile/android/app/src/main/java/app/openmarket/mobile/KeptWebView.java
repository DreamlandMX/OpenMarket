package app.openmarket.mobile;

import android.content.Context;
import android.util.AttributeSet;
import com.getcapacitor.CapacitorWebView;

/** 网页内核看到自己被盖住 5 分钟，就会把整个页面冻住，提醒也跟着停。
    后台盯盘开着时不告诉它被盖住了；页面自己要知道的“切走了”，由 Shell 的 seen 来说 */
public class KeptWebView extends CapacitorWebView {
    private int real = VISIBLE;

    public KeptWebView(Context context, AttributeSet attrs) { super(context, attrs); }

    @Override
    protected void onWindowVisibilityChanged(int now) {
        real = now;
        if (now == VISIBLE || !WatchService.on()) super.onWindowVisibilityChanged(now);
    }

    /** 盯盘开了或者停了以后，按真实情况再说一次 */
    void settle() { super.onWindowVisibilityChanged(WatchService.on() ? VISIBLE : real); }
}
