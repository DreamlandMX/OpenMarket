import { useEffect, useState } from 'react';
import { useFeedState } from '../../../web/src/lib/feed.ts';

/** 一家行情网站都连不上时说清楚是网络的事。价格还在动就不出现，恢复了自己消失。手机时间不准也在这里说：提醒会按交易所的时间算，倒计时还跟着手机时间 */
export function Lost() {
  const { providers, off } = useFeedState(), all = Object.values(providers), wrong = Math.round(Math.abs(off) / 60_000), [seen, setSeen] = useState(false), down = all.length > 0 && all.every(s => s !== 'live'), [late, setLate] = useState(false);
  // 刚打开、刚切回来都要连一会儿，过 8 秒还不行才说
  useEffect(() => { if (!down) return setLate(false); const t = setTimeout(() => setLate(true), 8000); return () => clearTimeout(t); }, [down]);
  if (!(down && late) && wrong && !seen) return <div className="ph-fresh ph-lost" role="status"><span>{off < 0 ? `手机时间快了 ${wrong} 分钟，倒计时会不准。请到系统设置里改准` : `手机时间慢了 ${wrong} 分钟，倒计时会不准。请到系统设置里改准`}</span><button type="button" className="ph-main" onClick={() => setSeen(true)}>知道了</button></div>;
  if (!down || !late) return null;
  return <div className="ph-fresh ph-lost" role="alert"><span>{navigator.onLine ? '行情网站都连不上，价格不是最新的。换个网络再试' : '手机没有联网，价格不是最新的'}</span><button type="button" className="ph-main" onClick={() => location.reload()}>重试</button></div>;
}
