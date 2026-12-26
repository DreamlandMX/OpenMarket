import type { Chart, KLineData } from 'klinecharts';
import { profile, spans, valueArea, type VolumeProfile } from '@om/shared';

/** 不从画线那边引，那边一引入就会登记全部画图工具 */
const priceY = (chart: Chart, values: number[]) => (chart.convertToPixel(values.map(value => ({ value })), { paneId: 'candle_pane' }) as { y?: number }[]).map(p => p.y ?? 0);

export interface Tones { up: string; down: string; ink: string; panel: string }
interface Room { width: number; height: number }
/** 一份分布画成横条。from 是贴着哪条竖线，dir 是往左还是往右长 */
function bars(ctx: CanvasRenderingContext2D, chart: Chart, p: VolumeProfile, x: number, dir: 1 | -1, width: number, t: Tones, box: Room) {
  const n = p.up.length, most = p.up[p.peak]! + p.down[p.peak]!; if (!most) return;
  const ys = priceY(chart, Array.from({ length: n + 1 }, (_, i) => p.low + (p.high - p.low) * i / n)), area = valueArea(p);
  for (let i = 0; i < n; i++) {
    const a = Math.min(ys[i]!, ys[i + 1]!), b = Math.max(ys[i]!, ys[i + 1]!), gap = b - a > 3 ? 1 : 0; if (b < 0 || a > box.height) continue;
    const u = width * p.up[i]! / most, d = width * p.down[i]! / most, h = Math.max(1, b - a - gap);
    ctx.globalAlpha = i === p.peak ? 0.7 : i >= area.from && i <= area.to ? 0.42 : 0.18;
    ctx.fillStyle = t.up; ctx.fillRect(dir > 0 ? x : x - u, a, u, h); ctx.fillStyle = t.down; ctx.fillRect(dir > 0 ? x + u : x - u - d, a, d, h);
  }
}
const seen = new WeakMap<readonly KLineData[], { key: string; all: { from: number; to: number; p: VolumeProfile }[] }>();
/** 分段的分布只在数据变了以后重算，拖动时用算好的 */
function segments(data: readonly KLineData[], rows: number) {
  const last = data.at(-1)!, key = `${rows} ${data.length} ${data[0]!.timestamp} ${last.timestamp} ${last.volume} ${last.high} ${last.low}`, was = seen.get(data); if (was?.key === key) return was.all;
  const all = spans(data).map(s => ({ ...s, p: profile(data as Parameters<typeof profile>[0], s.from, s.to, rows) })); seen.set(data, { key, all }); return all;
}
export const isProfile = (code: string) => code === 'VRVP' || code === 'SVP';
export function drawProfile(code: string, ctx: CanvasRenderingContext2D, chart: Chart, params: readonly number[], box: Room, t: Tones, digits: number) {
  const data = chart.getDataList(), view = chart.getVisibleRange(), from = Math.max(0, view.from), to = Math.min(data.length, view.to) - 1, [rows = 24, share = 30] = params; if (to < from) return;
  ctx.save();
  if (code === 'VRVP') {
    const p = profile(data as Parameters<typeof profile>[0], from, to, rows); bars(ctx, chart, p, box.width, -1, box.width * share / 100, t, box);
    if (p.up[p.peak]! + p.down[p.peak]!) {
      const y = Math.round(priceY(chart, [p.price])[0]!) + 0.5, text = `成交最多 ${p.price.toFixed(digits)}`; ctx.globalAlpha = 0.8; ctx.strokeStyle = t.ink; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(box.width, y); ctx.stroke();
      ctx.font = '11px sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; const w = ctx.measureText(text).width; ctx.fillStyle = t.panel; ctx.fillRect(box.width - w - 12, y - 18, w + 8, 16); ctx.globalAlpha = 1; ctx.fillStyle = t.ink; ctx.fillText(text, box.width - 8, y - 10);
    }
  } else for (const s of segments(data, rows)) {
    if (s.to < from || s.from > to) continue;
    const [a, b] = (chart.convertToPixel([{ dataIndex: s.from }, { dataIndex: s.to }], { paneId: 'candle_pane' }) as { x?: number }[]).map(c => c.x ?? 0), half = (chart.getBarSpace() as { bar: number }).bar / 2, left = a! - half, width = (b! + half - left) * share / 100;
    if (width >= 4) bars(ctx, chart, s.p, left, 1, width, t, box);
  }
  ctx.restore();
}
