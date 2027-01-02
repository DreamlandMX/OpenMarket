import { registerOverlay, type Chart, type OverlayEvent } from 'klinecharts';
import type { PaperAct, PaperAccount, SymbolId } from '@om/shared';
import { grab, line, priceTag, type Look } from './overlays.ts';

const NAME = 'om_paper', GROUP = 'om-paper', PANE = 'candle_pane';
interface Drawn extends Look { /** 画的时候告诉标签现在在哪个高度，拖着、缩放着都跟得上 */ spot: (y: number, height: number) => void }
registerOverlay<Drawn>({
  name: NAME, totalStep: 2, needDefaultPointFigure: false, ...(priceTag as object),
  createPointFigures: ({ overlay, coordinates: [a], bounding }) => { if (!a) return []; const look = overlay.extendData, from = { x: 0, y: a.y }, to = { x: bounding.width, y: a.y }; look.spot(a.y, bounding.height); return [grab(from, to), line([from, to], look.color, look)]; },
});
export type PaperTone = 'buy' | 'sell' | 'up' | 'down' | 'mute';
export interface PaperRow {
  id: string; value: number; tone: PaperTone; dash: boolean; /** 标签左边写什么：数量，或者 stop、take、limit、stopin */ what: 'hold' | 'stop' | 'take' | 'order'; qty: number; side: 1 | -1; /** 触发单 */ trigger?: boolean;
  /** 现在赚亏多少，止损和止盈是碰到时大约多少 */ made?: number; /** 能拖的才有：哪个账户的哪一笔 */ drag?: { account: string; pos: string; what: 'stop' | 'take' }; /** 点叉以后做什么 */ shut?: PaperAct;
}
/** 选中的账户在这个品种上要画的横线：开仓价、止损、止盈和挂单。策略的只看，不能改 */
export const paperRows = (a: PaperAccount | undefined, symbol: SymbolId): PaperRow[] => {
  if (!a) return []; const own = !a.run, at = (side: number, qty: number, from: number, to: number, fee: number) => side * qty * (to - from) - to * qty * a.fee - fee;
  return [...a.positions.filter(p => p.symbol === symbol).flatMap((p): PaperRow[] => [{ id: p.id, value: p.price, what: 'hold', qty: p.qty, side: p.side, tone: p.side > 0 ? 'buy' : 'sell', dash: false, made: p.side * p.qty * (p.last - p.price), ...(own && { shut: { do: 'close', account: a.id, pos: p.id } as PaperAct }) },
    ...(['stop', 'take'] as const).flatMap((what): PaperRow[] => p[what] === undefined ? [] : [{ id: `${p.id}-${what}`, value: p[what]!, what, qty: p.qty, side: p.side, tone: what === 'stop' ? 'down' : 'up', dash: true, made: at(p.side, p.qty, p.price, what === 'stop' ? p[what]! * (1 - p.side * a.slip) : p[what]!, p.fee), ...(own && { drag: { account: a.id, pos: p.id, what }, shut: { do: 'guard', account: a.id, pos: p.id, [what]: null } as PaperAct }) }])]),
    ...a.orders.filter(o => o.symbol === symbol && !o.pos && o.type !== 'market').map((o): PaperRow => ({ id: o.id, value: o.price, what: 'order', qty: o.qty, side: o.side, tone: o.side > 0 ? 'buy' : 'sell', dash: true, ...(o.type === 'stop' && { trigger: true }), ...(own && { shut: { do: 'cancel', account: a.id, order: o.id } as PaperAct }) }))];
};

/** 把模拟账户的价位画成横线。止损和止盈能拖，松手以后还要再确认 */
export class PaperLines {
  readonly #color: (tone: PaperTone) => string; readonly #moved: (d: NonNullable<PaperRow['drag']>, value: number) => void; #chart: Chart | null = null; #rows: PaperRow[] = []; #digits = 2; #drawn = ''; #dragging = false; readonly #tags = new Map<string, HTMLElement>(); readonly #spots = new Map<string, [number, number]>();
  constructor(color: (tone: PaperTone) => string, moved: (d: NonNullable<PaperRow['drag']>, value: number) => void) { this.#color = color; this.#moved = moved; }
  attach(chart: Chart) { this.#chart = chart; this.#drawn = ''; this.#draw(); return () => { this.#chart = null; }; }
  sync(rows: PaperRow[], digits: number) { this.#rows = rows; this.#digits = digits; this.#draw(); }
  /** 一条线的标签。高度由画线的时候定，不用另外算 */
  readonly tag = (id: string, el: HTMLElement | null) => { if (!el) { this.#tags.delete(id); return; } this.#tags.set(id, el); this.#put(id); };
  #put(id: string) { const el = this.#tags.get(id), at = this.#spots.get(id); if (!el) return; const on = !!at && at[0] >= 0 && at[0] <= at[1]; el.style.visibility = on ? '' : 'hidden'; if (on) el.style.setProperty('--y', `${Math.round(at[0])}px`); }
  #draw() {
    const k = this.#chart; if (!k || this.#dragging) return; const sign = JSON.stringify([this.#digits, this.#rows.map(r => [r.id, r.value, r.dash, !!r.drag, this.#color(r.tone)])]); if (sign === this.#drawn) return; this.#drawn = sign; k.removeOverlay({ groupId: GROUP });
    for (const id of this.#spots.keys()) if (!this.#rows.some(r => r.id === id)) this.#spots.delete(id);
    if (this.#rows.length) k.createOverlay(this.#rows.map(r => ({ name: NAME, id: `paper-${r.id}`, groupId: GROUP, paneId: PANE, lock: !r.drag, points: [{ value: r.value }], extendData: { color: this.#color(r.tone), width: 1, dash: r.dash, precision: this.#digits, spot: (y, height) => { this.#spots.set(r.id, [y, height]); this.#put(r.id); } } as Drawn, onRightClick: (e: OverlayEvent<unknown>) => { (e as unknown as { preventDefault(): void }).preventDefault(); },
      ...(r.drag && { onPressedMoveStart: () => { this.#dragging = true; }, onPressedMoveEnd: (e: OverlayEvent<unknown>) => { this.#dragging = false; const v = e.overlay.points[0]?.value, at = v === undefined ? NaN : +v.toFixed(this.#digits); /* 先退回原位，确认以后才真的改 */ this.#drawn = ''; this.#draw(); if (at > 0 && at !== r.value) this.#moved(r.drag!, at); } }) })));
  }
}
