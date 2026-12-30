import { floorTime, type Candle, type Interval, type Trade } from '@om/shared';
import type { Unsubscribe } from './provider.ts';

/** 最快多久给一次 */
const EVERY = 200, HELD = 20_000;
export interface TradeBarSource {
  trades(on: (t: Trade[]) => void): Unsubscribe;
  /** 正在走的这一根，从交易所取。没有成交时可能是上一根，也可能没有 */
  seed(): Promise<Candle | undefined>;
}
/**
 * 有的交易所不推送 K 线，就用逐笔成交拼出正在走的这一根。
 * 半路开始看时先取一份现成的接上；之后的每一根从头就有成交，是准的。断线重连后调用 again。
 */
export function tradeBar(interval: Interval, from: TradeBarSource, on: (c: Candle) => void): { stop: Unsubscribe; again: () => void } {
  let bar: Candle | undefined, ready = false, over = false, held: { t: Trade; got: number }[] = [], turn = 0, last = 0, timer: NodeJS.Timeout | undefined, retry: NodeJS.Timeout | undefined;
  const give = () => { clearTimeout(timer); timer = undefined; last = Date.now(); if (bar && !over) on({ ...bar }); }, soon = () => { timer ??= setTimeout(give, Math.max(0, last + EVERY - Date.now())); };
  /** counted 表示取来的那份里已经算过它的数量 */
  const add = (t: Trade, counted: boolean) => {
    const time = floorTime(interval, t.time); if (bar && time < bar.time) return;
    if (!bar || time > bar.time) { if (timer) give(); bar = { time, open: t.price, high: t.price, low: t.price, close: t.price, volume: t.size }; return; }
    bar.high = Math.max(bar.high, t.price); bar.low = Math.min(bar.low, t.price); if (!counted) { bar.close = t.price; bar.volume = Number((bar.volume + t.size).toPrecision(12)); }
  };
  const load = async (tries = 0) => {
    const mine = ++turn, asked = Date.now(); ready = false; clearTimeout(retry);
    try {
      const c = await from.seed(); if (over || mine !== turn) return; const cut = (asked + Date.now()) / 2;
      bar = c && { ...c }; ready = true; for (const h of held.splice(0)) add(h.t, h.got < cut); if (bar) soon();
    } catch (e) { if (over || mine !== turn) return; if (!tries) console.warn('正在走的 K 线没有取到，过一会再试', (e as Error).message); retry = setTimeout(() => void load(tries + 1), Math.min(30_000, 3000 * 2 ** tries)); }
  };
  const stop = from.trades(list => { if (!ready) { const got = Date.now(); for (const t of list) if (held.length < HELD) held.push({ t, got }); return; } for (const t of list) add(t, false); if (list.length) soon(); });
  void load();
  return { stop: () => { over = true; held = []; clearTimeout(timer); clearTimeout(retry); stop(); }, again: () => { held = []; void load(); } };
}
