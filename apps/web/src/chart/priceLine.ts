import { registerOverlay, type Chart } from 'klinecharts';
import { fixed } from '../lib/labels.ts';
import { label, line, TAG_ROUND } from './overlays.ts';

const NAME = 'om_price', ID = 'om-price', PANE = 'candle_pane';
interface Look { color: string; ink: string; price: string; /** 写在上面的代码 */ name: string; left: string; line: boolean; tag: boolean }
/** left 是要不要显示倒计时 */
type Looks = (up: boolean) => Omit<Look, 'price' | 'left'> & { left: boolean };
registerOverlay<Look>({
  name: NAME, totalStep: 2, needDefaultPointFigure: false, needDefaultXAxisFigure: false, needDefaultYAxisFigure: false, lock: true,
  createPointFigures: ({ overlay, coordinates: [p], bounding }) => p && overlay.extendData.line ? [{ ...line([{ x: 0, y: p.y }, { x: bounding.width, y: p.y }], overlay.extendData.color, { width: 1, dash: true }), ignoreEvent: true }] : [],
  createYAxisFigures: ({ overlay, coordinates: [p], bounding }) => {
    const { color, ink, price, name, left, tag: shown } = overlay.extendData, top = name ? 27 : 10, tag = (y: number, text: string, more: object = {}) => label(0, y, text, ink, { paddingLeft: 6, ...more });
    // 高矮和图表库自带的那种一样，见 styles.ts
    return p && shown ? [{ type: 'rect', attrs: { x: 0, y: p.y - top, width: bounding.width, height: top + (left ? 27 : 10) }, styles: { style: 'fill', color, borderRadius: TAG_ROUND }, ignoreEvent: true }, ...(name ? [tag(p.y - 17, name)] : []), tag(p.y, price, { weight: 600 }), ...(left ? [tag(p.y + 17, left)] : [])] : [];
  },
});

/** 平均 K 线的收盘价是平均出来的，图表库自带的现价线会标错，所以自己画真实的现价 */
export class PriceLine {
  readonly #left: () => string; readonly #look: Looks;
  #chart: Chart | null = null; #now: { price: number; up: () => boolean; digits: number } | null = null; #timer: ReturnType<typeof setInterval> | undefined;
  constructor(left: () => string, look: Looks) { this.#left = left; this.#look = look; }
  attach(k: Chart) { this.#chart = k; return () => { this.show(null); this.#chart = null; }; }
  /** null 是不画 */
  show(now: { price: number; /** 每次画的时候再算，改了上色规则马上生效 */ up: () => boolean; digits: number } | null) {
    this.#now = now; if (now) { this.#timer ??= setInterval(() => this.#draw(), 1000); this.#draw(); return; }
    clearInterval(this.#timer); this.#timer = undefined; this.#chart?.removeOverlay({ id: ID });
  }
  redraw() { this.#draw(); }
  #draw() {
    const k = this.#chart, n = this.#now; if (!k || !n) return;
    const look = this.#look(n.up()), next = { id: ID, points: [{ value: n.price }], extendData: { ...look, price: fixed(n.price, n.digits), left: look.left ? this.#left() : '' } };
    if (k.getOverlays({ id: ID }).length) k.overrideOverlay(next); else k.createOverlay({ name: NAME, paneId: PANE, groupId: ID, zLevel: -1, ...next });
  }
}
