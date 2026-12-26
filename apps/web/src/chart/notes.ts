import type { Coordinate, OverlayFigure, OverlayTemplate } from 'klinecharts';
import type { DrawingTool } from '@om/shared';
import { arc } from './fib.ts';
import { shape } from './marks.ts';
import { define, fill, inkOn, label, line, solid, textWidth, type Kit, type Look } from './overlays.ts';

/** 刚放下、还没输入时的内容。文字工具从空白开始 */
export const SAMPLE_TEXT: Partial<Record<DrawingTool, string>> = { note: '便签', pin: '标记', callout: '标注', comment: '评论', sign: '事件', table: '项目,价格\n支撑,\n压力,' };

const ROW = 18, PAD = 8;
/** 按宽度折行，尽量不从英文单词中间断开 */
export function wrap(text: string, max = 220): string[] {
  return text.split('\n').flatMap(row => {
    const rows: string[] = [];
    let now = '';
    for (const word of row.match(/[\x21-\x7e]+|[^\x21-\x7e]/g) ?? []) {
      if (now && textWidth(now + word) > max) { rows.push(now.trimEnd()); now = word === ' ' ? '' : word; } else now += word;
      while (textWidth(now) > max && now.length > 1) { let n = now.length - 1; while (n > 1 && textWidth(now.slice(0, n)) > max) n--; rows.push(now.slice(0, n)); now = now.slice(n); }
    }
    return [...rows, now];
  });
}
const bold = { weight: 600, paddingLeft: 0, paddingRight: 0 };
const panel = (x: number, y: number, width: number, height: number, color: string, border?: string): OverlayFigure =>
  ({ type: 'rect', attrs: { x, y, width, height }, styles: { style: border ? 'stroke_fill' : 'fill', color, borderColor: border ?? color, borderSize: border ? 1 : 0, borderRadius: 4 } });
const size = (rows: string[]) => ({ w: Math.max(12, ...rows.map(textWidth)) + PAD * 2, h: rows.length * ROW + PAD });
const card = (x: number, y: number, rows: string[], background: string, ink: string, border?: string) => {
  const { w, h } = size(rows);
  return [panel(x, y, w, h, background, border), ...rows.map((t, i) => label(x + PAD, y + PAD / 2 + ROW * (i + 0.5), t, ink, bold))];
};
/** 选中的点不在坐标轴上标数值 */
const quiet: Partial<OverlayTemplate<Look>> = { needDefaultXAxisFigure: false, needDefaultYAxisFigure: false };
const words = (tool: DrawingTool, draw: (k: Kit, text: string) => OverlayFigure[]) => define(tool, k => draw(k, k.look.text ?? SAMPLE_TEXT[tool] ?? ''), quiet);
const stem = (a: Coordinate, b: Coordinate, k: Kit) => solid([a, b], { ...k.look, width: 1, dash: false });
const up = (p: Coordinate, dy: number, dx = 0) => ({ x: p.x + dx, y: p.y - dy });

words('note', (k, text) => { const rows = wrap(text), { w, h } = size(rows); return [...stem(k.a, up(k.a, 16), k), ...card(k.a.x - w / 2, k.a.y - 16 - h, rows, k.look.raise, k.look.ink, k.color)]; });
words('sign', (k, text) => { const rows = wrap(text), { w, h } = size(rows); return [...stem(k.a, up(k.a, 44), k), ...card(k.a.x - w / 2, k.a.y - 44 - h, rows, k.color, inkOn(k.color))]; });
words('comment', (k, text) => { const rows = wrap(text), { h } = size(rows); return [shape([k.a, up(k.a, 16, 4), up(k.a, 12, 22)], k.color), ...card(k.a.x, k.a.y - 12 - h, rows, k.color, inkOn(k.color))]; });
words('pin', (k, text) => { const rows = wrap(text), o = up(k.a, 22); return [shape([k.a, ...arc(o, 10, Math.PI * 0.85, Math.PI * 2.15, 24)], k.color), { ...shape(arc(o, 4, 0, Math.PI * 2, 16), inkOn(k.color)), ignoreEvent: true }, ...card(k.a.x + 16, o.y - size(rows).h / 2, rows, k.look.raise, k.look.ink)]; });
words('callout', (k, text) => { const rows = wrap(text), { w, h } = size(rows); return [...stem(k.a, k.b, k), shape(arc(k.a, 3, 0, Math.PI * 2, 12), k.color), ...card(k.b.x - w / 2, k.b.y - h / 2, rows, k.color, inkOn(k.color))]; });

/** 一行是一排，逗号分列。各排的列数可以不同 */
export const cells = (text: string) => text.split('\n').map(r => r.split(/[,，]/).map(c => c.trim()));
words('table', (k, text) => {
  const rows = cells(text), widths = Array.from({ length: Math.max(...rows.map(r => r.length)) }, (_, i) => Math.max(44, ...rows.map(r => textWidth(r[i] ?? '') + 20))), w = widths.reduce((a, b) => a + b), H = 26, { x, y } = k.a;
  const rule = (a: Coordinate, b: Coordinate): OverlayFigure => ({ ...line([a, b], `${k.color}66`, { width: 1, dash: false }), ignoreEvent: true });
  let left = x;
  return [panel(x, y, w, rows.length * H, k.look.raise, k.color), fill([k.a, { x: x + w, y }, { x: x + w, y: y + H }, { x, y: y + H }], k.color, '33'),
    ...rows.slice(1).map((_, j) => rule({ x, y: y + (j + 1) * H }, { x: x + w, y: y + (j + 1) * H })),
    ...widths.flatMap((width, i) => { const from = left; left += width; return [...(i ? [rule({ x: from, y }, { x: from, y: y + rows.length * H })] : []), ...rows.map((r, j) => label(from + 10, y + (j + 0.5) * H, r[i] ?? '', k.look.ink, { ...bold, weight: j ? 400 : 600 }))]; })];
});

const price = (k: Kit) => k.v(0).toFixed(k.look.precision);
define('pnote', k => { const t = [price(k)], { w, h } = size(t); return [...stem(k.a, k.b, k), ...card(k.b.x - w / 2, k.b.y - h / 2, t, k.color, inkOn(k.color))]; }, quiet);
define('plabel', k => [...stem(k.a, up(k.a, 14, 12), k), ...card(k.a.x + 6, k.a.y - 14 - ROW - PAD, [price(k)], k.color, inkOn(k.color))], quiet);
define('flag', k => [...solid([k.a, up(k.a, 34)], { ...k.look, width: 2, dash: false }), shape([up(k.a, 34), up(k.a, 34, 24), up(k.a, 26, 17), up(k.a, 18, 24), up(k.a, 18)], k.color)], quiet);
