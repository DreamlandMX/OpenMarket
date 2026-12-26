import type { Book, Candle, FeedStatus, Interval, Quote, Range, Trade } from '@om/shared';
import { floorTime, intervalMs } from '@om/shared';
import type { MarketProvider } from '../src/providers/provider.ts';

/** 按时间算出固定价格的假交易所 */
export class Fake implements MarketProvider {
  id = 'hl'; missing: readonly Interval[] = ['1w', '1M', '8h'];
  calls: { interval: Interval; range: Range }[] = []; start0 = 0; now = 0; fail = false;
  bars = new Map<string, (c: Candle) => void>(); resync: (() => void)[] = [];
  static bar(time: number): Candle { const o = 100 + (time / 60_000) % 50; return { time, open: o, high: o + 2, low: o - 2, close: o + 1, volume: 1 }; }
  async listInstruments() { return ['BTC', 'ETH'].map(code => ({ id: `hl:${code}`, code, name: code, kind: 'crypto-perp' as const, underlying: code, priceTick: 1, pricePrecision: 0, volumePrecision: 2, session: '24x7' as const })); }
  earliest() { return this.start0; }
  async getCandles(_s: string, interval: Interval, range: Range, _o?: { background?: boolean }) {
    this.calls.push({ interval, range });
    if (this.fail) throw new Error('断网');
    const out: Candle[] = [];
    for (let t = floorTime(interval, range[0]); t < range[1] && t <= this.now; t += intervalMs(interval)) out.push(Fake.bar(t));
    return out;
  }
  subscribeCandle(_s: string, interval: Interval, on: (c: Candle) => void) { this.bars.set(interval, on); return () => { this.bars.delete(interval); }; }
  subscribeQuote(_s: string, _on: (q: Quote) => void) { return () => {}; }
  books: { step: number; on: (b: Book | null) => void }[] = []; tape: ((t: Trade[]) => void)[] = []; recent: Trade[] = [];
  subscribeBook(_s: string, step: number, on: (b: Book | null) => void) { const b = { step, on }; this.books.push(b); return () => { this.books = this.books.filter(x => x !== b); }; }
  subscribeTrades(_s: string, on: (t: Trade[]) => void) { this.tape.push(on); return () => { this.tape = this.tape.filter(x => x !== on); }; }
  async recentTrades() { return this.recent; }
  status(): FeedStatus { return 'live'; }
  onStatus() {}
  onResync(f: () => void) { this.resync.push(f); }
  start() {}
  stop() {}
}
