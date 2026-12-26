import type { Chart } from 'klinecharts';
import { setWindow, showPrices, windowOf, type Window } from './axis.ts';

const PANE = 'candle_pane';
interface Back { chart: Chart; bar: number; time: number; x: number; prices: Window }
/** 框选放大。几张图共用一个按钮，在哪张图上拖就放大哪张 */
class Zoom {
  #state = { on: false, back: 0 }; #backs: Back[] = []; readonly #listeners = new Set<() => void>();
  state = () => this.#state;
  subscribe = (f: () => void) => { this.#listeners.add(f); return () => { this.#listeners.delete(f); }; };
  #tell(on = this.#state.on) { if (on === this.#state.on && this.#backs.length === this.#state.back) return; this.#state = { on, back: this.#backs.length }; this.#listeners.forEach(f => f()); }
  turn(on: boolean) { this.#tell(on); }
  /** 换了品种、周期，或者图关了，就回不去了 */
  forget(k: Chart) { this.#backs = this.#backs.filter(b => b.chart !== k); this.#tell(); }
  /** 放大框里的这一段。a 和 b 是框的两个角 */
  into(k: Chart, a: { x: number; y: number }, b: { x: number; y: number }) {
    const width = k.getSize(PANE, 'main')?.width, list = k.getDataList(), at = [a, b].map(p => { const v = k.convertFromPixel([p], { paneId: PANE }); return (Array.isArray(v) ? v[0] : v) as { dataIndex?: number; value?: number }; });
    const [i, j] = at.map(p => p.dataIndex ?? 0).sort((m, n) => m - n) as [number, number], prices = at.map(p => p.value).filter(v => v !== undefined).sort((m, n) => m - n); if (!width || !list.length || prices.length < 2) return;
    const first = Math.min(list.length - 1, Math.max(0, k.getVisibleRange().from)); this.#backs.push({ chart: k, bar: k.getBarSpace().bar, time: list[first]!.timestamp, x: this.#x(k, first), prices: windowOf(k) }); if (this.#backs.length > 20) this.#backs.shift();
    const count = j - i + 1, bar = Math.min(50, Math.max(1, width / count)); k.setBarSpace(bar); k.scrollByDistance((width - count * bar) / 2 + bar / 2 - this.#x(k, i)); showPrices(k, prices[0]!, prices[1]!); this.#tell(false);
  }
  /** 回到放大前 */
  out() {
    const b = this.#backs.pop(); this.#tell(false); if (!b) return; const k = b.chart; k.setBarSpace(b.bar);
    const i = k.getDataList().findIndex(d => d.timestamp >= b.time); if (i >= 0) k.scrollByDistance(b.x - this.#x(k, i)); setWindow(k, b.prices);
  }
  #x(k: Chart, dataIndex: number) { return (k.convertToPixel({ dataIndex }, { paneId: PANE }) as { x?: number }).x ?? 0; }
}
export const zoom = new Zoom();
