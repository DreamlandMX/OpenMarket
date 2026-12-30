import { useEffect, useRef, useState } from 'react';
import { dispose, init, type Chart, type KLineData, type Period } from 'klinecharts';
import { nextTime, type Candle, type Instrument, type Interval, type SymbolId } from '@om/shared';
import { followLive } from '../../../web/src/chart/live.ts';
import { countdown } from '../../../web/src/chart/range.ts';
import { pictures } from '../../../web/src/chart/snapshot.ts';
import { chartStyles } from '../../../web/src/chart/styles.ts';
import { getPage } from '../../../web/src/lib/api.ts';
import { axisDate, isWhole, zoneOf } from '../../../web/src/lib/dates.ts';
import { fixed, intervalLabel, moneyOf, tone } from '../../../web/src/lib/labels.ts';
import { recent } from '../../../web/src/lib/recent.ts';
import { EN } from '../../../web/src/lib/words.ts';
import { Badge } from '../../../web/src/ui/Icon.tsx';
import { TickPrice } from '../../../web/src/ui/TickPrice.tsx';
import { SPANS } from './peeked.ts';
import { useShown } from './shown.ts';
import { desk } from './state.ts';
import { Sheet } from './ui.tsx';

const UNITS = { m: 'minute', h: 'hour', d: 'day', w: 'week', M: 'month' } as const;
const periodOf = (i: Interval): Period => ({ type: UNITS[i.at(-1) as keyof typeof UNITS], span: parseInt(i) });
const toBar = ({ time, ...c }: Candle): KLineData => ({ timestamp: time, ...c });
type Bar = Pick<KLineData, 'timestamp' | 'open' | 'high' | 'low' | 'close'>;
type State = 'loading' | 'ready' | 'empty' | 'error';

interface Props { i: Instrument; interval: Interval; /** 自选里能换的品种 */ all: readonly Instrument[]; onSymbol: (id: SymbolId) => void; onSpan: (i: Interval) => void; onClose: () => void; /** 用这个品种和周期打开大图 */ onBig: () => void }
/** 自选页上的半屏小图：只有 K 线，没有指标和画线，不碰大图 */
export function Peek({ i, interval, all, onSymbol, onSpan, onClose, onBig }: Props) {
  const money = moneyOf(i), { q, span, text, tone: t } = useShown(i), row = useRef<HTMLDivElement>(null), first = useRef(true);
  // 正在看的那个品种要露出来
  useEffect(() => { const box = row.current, on = box?.querySelector<HTMLElement>('[aria-pressed=true]'); if (box && on) box.scrollTo({ left: on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2, behavior: first.current || matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth' }); first.current = false; }, [i.id]);
  return <Sheet title={`${i.code} 小图`} kind="ph-peek" onClose={onClose} head={<><Badge code={i.code} id={i.id} /><span className="ph-mininame"><b>{i.code}</b><small>{i.name}</small></span>
    <span className="ph-minival"><b>{q ? <TickPrice key={i.id} value={q.last} digits={i.pricePrecision} /> : '—'}{q && money && <em className="ph-unit">{money.unit}</em>}</b><small>{span} <i className={t}>{text}</i></small></span></>}>
    {money?.note && <p className="ph-abroad">{money.note}</p>}
    <Bars i={i} interval={interval} onBig={onBig} />
    <div className="ph-peekfoot ph-own"><div className="ph-peekspans" role="group" aria-label="周期">{SPANS.map(s => <button key={s} type="button" aria-pressed={s === interval} onClick={() => onSpan(s)}>{intervalLabel(s)}</button>)}</div>
      <div ref={row} className="ph-peeklist" role="group" aria-label="自选">{all.map(x => <button key={x.id} type="button" aria-pressed={x.id === i.id} onClick={() => onSymbol(x.id)}><Badge code={x.code} id={x.id} />{x.code}</button>)}</div></div>
  </Sheet>;
}
function Bars({ i, interval, onBig }: Pick<Props, 'i' | 'interval' | 'onBig'>) {
  const box = useRef<HTMLDivElement>(null), chart = useRef<Chart>(null), now = useRef({ i, interval }), [state, setState] = useState<State>('loading'), [behind, setBehind] = useState(false), [bar, setBar] = useState<Bar>(), again = useRef(() => {}); now.current = { i, interval };
  useEffect(() => {
    const { theme, updown, look } = desk.top!.view, style = getComputedStyle(document.documentElement), el = box.current!;
    const k = init(el, { locale: EN ? 'en-US' : 'zh-CN', styles: chartStyles('candle_solid', { theme, updown, look: { ...look, lastName: false, countdown: false } }, n => style.getPropertyValue(n).trim()) }); if (!k) return; chart.current = k; pictures.set(el, k);
    let run = 0, stop: (() => void) | undefined, at: number | undefined, on: { id: SymbolId; interval: Interval } | undefined;
    const list = () => k.getDataList(), show = () => { const all = list(); setBar(at === undefined ? all.at(-1) : all[at] ?? all.at(-1)); };
    const keep = () => { const all = list(); if (on && all.length) recent.put(on.id, on.interval, all.map(({ timestamp, ...c }) => ({ time: timestamp, ...c }) as Candle)); };
    k.setHotkey({ exclude: ['scrollLeft', 'scrollRight'] }); k.setOffsetRightDistance(24);
    k.setFormatter({ formatDate: ({ timestamp, template, type }) => axisDate(timestamp, template, type !== 'xAxis', isWhole(now.current.interval)), formatExtendText: ({ data }) => countdown(nextTime(now.current.interval, data.timestamp) - Date.now()) });
    const cross = (c: unknown) => { const x = (c as { x?: number } | undefined)?.x, p = x === undefined ? undefined : k.convertFromPixel([{ x }], { paneId: 'candle_pane' }), n = (Array.isArray(p) ? p[0] : p)?.dataIndex; at = n === undefined ? undefined : Math.max(0, Math.min(list().length - 1, n)); show(); };
    k.subscribeAction('onCrosshairChange', cross);
    const put = () => { const { i, interval } = now.current; k.setTimezone(zoneOf(interval)); k.setSymbol({ ticker: i.id, pricePrecision: i.pricePrecision, volumePrecision: 2 }); k.setPeriod(periodOf(interval)); };
    put();
    k.setDataLoader({
      getBars: async ({ type, timestamp, callback }) => {
        const { i: { id }, interval } = now.current; if (type !== 'init' && type !== 'forward') return callback([], false);
        // 换得快时，旧品种晚到的数据不能混进来
        const mine = type === 'init' ? ++run : run; if (type === 'init') { stop?.(); stop = undefined; on = undefined; at = undefined; setState('loading'); setBehind(false); setBar(undefined); }
        try {
          const kept = type === 'init' ? await recent.prime(id, interval) : []; if (mine !== run) return;
          const page = kept.length ? { candles: kept, hasMore: true } : await getPage(id, interval, type === 'forward' ? timestamp ?? undefined : undefined, undefined, 500); if (mine !== run) return;
          callback(page.candles.map(toBar), { forward: page.hasMore, backward: false }); if (type !== 'init') return;
          on = { id, interval }; setState(page.candles.length ? 'ready' : 'empty'); show();
        } catch { if (mine !== run) return; if (type === 'init') { /* 上一个品种的 K 线要拿走，不然重试时图表库以为还在取 */ callback([], false); setBar(undefined); setState('error'); } else setTimeout(() => { if (mine === run) callback([], { forward: true, backward: false }); }, 3000); }
      },
      subscribeBar: ({ callback }) => {
        const { i: { id }, interval } = now.current, mine = run; stop?.();
        stop = followLive(id, interval, list().at(-1)?.timestamp, c => { if (mine !== run) return; callback(toBar(c)); setState(s => s === 'empty' ? 'ready' : s); if (on && at === undefined) show(); }, ok => { if (mine === run) setBehind(!ok); });
      },
      unsubscribeBar: () => { stop?.(); stop = undefined; },
    });
    again.current = () => k.resetData(); swap.current = () => { keep(); put(); };
    const ro = new ResizeObserver(() => k.resize()); ro.observe(el);
    return () => { keep(); run++; stop?.(); ro.disconnect(); pictures.delete(el); dispose(k); chart.current = null; swap.current = () => {}; };
  }, []);
  const swap = useRef(() => {}), was = useRef(`${i.id} ${interval}`);
  useEffect(() => { const key = `${i.id} ${interval}`; if (key === was.current) return; was.current = key; swap.current(); }, [i.id, interval]);
  const say = { loading: '正在取 K 线', empty: '这个品种没有这个周期的 K 线', error: '没有取到 K 线', ready: '' }[state], cell = (name: string, v: number | undefined) => <span><small>{name}</small>{v === undefined ? '—' : fixed(v, i.pricePrecision)}</span>;
  return <><div className="ph-peekread ph-own"><div className={bar ? tone(bar.close - bar.open) : ''}>{cell('开', bar?.open)}{cell('高', bar?.high)}{cell('低', bar?.low)}{cell('收', bar?.close)}</div><button type="button" className="ph-main" onClick={onBig}>看大图</button></div>
    <div className="ph-peekbody ph-own"><div ref={box} className="canvas" role="img" aria-label={`${i.code}，${intervalLabel(interval)} K 线`} />{behind && state === 'ready' && <p className="ph-peeklate" role="status">没有连上，图上是存着的</p>}
      {say && <div className="ph-peeksay" role="status"><p>{say}</p>{state === 'error' && <button type="button" className="b" onClick={() => again.current()}>重试</button>}</div>}</div></>;
}
