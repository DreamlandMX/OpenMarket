import type { Chart } from 'klinecharts';
import { clock, day, offsetName } from '../lib/dates.ts';

/** 每个画布元素对应的图 */
export const pictures = new WeakMap<Element, Chart>();
export interface Box { x: number; y: number; w: number; h: number }
const FOOT = 26;

/** 文件名里不能有的符号换成短横 */
export const fileName = (names: readonly string[], interval: string, now: number) => `${names.length > 1 ? `${names[0]} 等 ${names.length} 张图` : `${names[0]} ${interval}`} ${day(now, false)} ${clock(now).replace(':', '-')}.png`.replace(/[\\/:*?"<>|]/g, '-');
/** 几块合起来占多大，每块在里面的位置 */
export function arrangeBoxes(all: readonly Box[]): { width: number; height: number; at: Box[] } {
  const x = Math.min(...all.map(b => b.x)), y = Math.min(...all.map(b => b.y));
  return { width: Math.max(...all.map(b => b.x + b.w)) - x, height: Math.max(...all.map(b => b.y + b.h)) - y, at: all.map(b => ({ ...b, x: b.x - x, y: b.y - y })) };
}
const boxOf = (e: { getBoundingClientRect(): DOMRect }): Box => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
const image = (url: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('图片没有生成')); i.src = url; });

/** 图上的文字是网页元素，不在画布里，照着屏幕上的位置、颜色和字体画上去。按钮和图标不画 */
function paintText(g: CanvasRenderingContext2D, el: Element, dx: number, dy: number, alpha = 1) {
  if (el.matches('.iacts, .fold, .asleep, svg, button.primary')) return; const css = getComputedStyle(el), box = boxOf(el); if (css.display === 'none' || css.visibility === 'hidden') return;
  g.save(); alpha *= Number(css.opacity); g.globalAlpha = alpha;
  if (el instanceof HTMLImageElement) { if (el.complete && el.naturalWidth) { const k = Math.min(box.w / el.naturalWidth, box.h / el.naturalHeight), w = el.naturalWidth * k, h = el.naturalHeight * k; g.beginPath(); g.roundRect(box.x - dx, box.y - dy, box.w, box.h, box.h / 2); g.clip(); g.drawImage(el, box.x - dx + (box.w - w) / 2, box.y - dy + (box.h - h) / 2, w, h); } g.restore(); return; }
  // 名称太多时在里面滚动，看不到的不画
  if (css.overflowY !== 'visible' || css.overflowX !== 'visible') { g.beginPath(); g.rect(box.x - dx, box.y - dy, box.w, box.h); g.clip(); }
  if (box.w && box.h && css.backgroundColor !== 'rgba(0, 0, 0, 0)') { g.fillStyle = css.backgroundColor; g.beginPath(); g.roundRect(box.x - dx, box.y - dy, box.w, box.h, Math.min(parseFloat(css.borderRadius) * (css.borderRadius.endsWith('%') ? box.w / 100 : 1) || 0, box.h / 2)); g.fill(); }
  for (const n of el.childNodes) {
    if (n instanceof Element) paintText(g, n, dx, dy, alpha);
    else if (n instanceof Text && n.data.trim()) {
      g.font = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`; g.fillStyle = css.color; g.textBaseline = 'alphabetic';
      // 一个字一个字画：屏幕上的数字是等宽的，画布做不到，整段画会窄一点。换行也不用另外算
      const range = document.createRange(); let end = 0;
      for (const ch of n.data) {
        range.setStart(n, end); range.setEnd(n, end += ch.length); if (!ch.trim()) continue; const r = boxOf(range), m = g.measureText(ch); if (!r.w) continue;
        g.fillText(ch, r.x - dx + (r.w - m.width) / 2, r.y - dy + (r.h + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2);
      }
    }
  }
  g.restore();
}

/** 把 root 里的图画成一张图片，和屏幕一样清楚 */
export async function snapshot(root: Element): Promise<Blob> {
  const parts = [...root.querySelectorAll('.canvas')].map(el => ({ el, chart: pictures.get(el) })).filter((p): p is { el: Element; chart: Chart } => !!p.chart);
  if (!parts.length) throw new Error('还没有图可以截');
  if (parts.some(p => p.el.parentElement!.querySelector('.cover'))) throw new Error('有的图还没加载好，请等 K 线出来再截');
  const css = getComputedStyle(document.documentElement), color = (n: string) => css.getPropertyValue(n).trim(), panel = color('--panel');
  // 文字位置和画布内容要在同一刻取，不然行情一跳就对不上
  const boxes = parts.map(p => boxOf(p.el)), { width, height, at } = arrangeBoxes(boxes), k = devicePixelRatio, canvas = document.createElement('canvas'), words = document.createElement('canvas'), under = document.createElement('canvas');
  for (const c of [canvas, words, under]) { c.width = Math.round(width * k); c.height = Math.round((height + FOOT) * k); c.getContext('2d')!.scale(k, k); }
  const g = canvas.getContext('2d')!, t = words.getContext('2d')!, u = under.getContext('2d')!, urls = parts.map(p => p.chart.getConvertPictureUrl(true, 'png', 'rgba(0,0,0,0)'));
  const backs = parts.map(p => { const c = getComputedStyle(p.el), one = (n: string) => c.getPropertyValue(n).trim() || panel; return [one('--canvas'), one('--canvas2')] as const; });
  parts.forEach((p, i) => { const b = at[i]!; t.save(); t.beginPath(); t.rect(b.x, b.y, b.w, b.h); t.clip(); for (const el of p.el.parentElement!.querySelectorAll('.legend, .chart > .ind.sub, .chart > .report')) paintText(t, el, boxes[i]!.x - b.x, boxes[i]!.y - b.y); t.restore();
    // 水印在 K 线后面，单独一层
    const tint = p.el.parentElement!.querySelector<HTMLCanvasElement>('canvas.sessions'); if (tint) { const x = boxOf(tint); u.drawImage(tint, x.x - boxes[i]!.x + b.x, x.y - boxes[i]!.y + b.y, x.w, x.h); }
    const mark = p.el.parentElement!.querySelector('.watermark'); if (mark) paintText(u, mark, boxes[i]!.x - b.x, boxes[i]!.y - b.y); });
  const now = Date.now(); t.font = `12px ${getComputedStyle(document.body).fontFamily}`; t.fillStyle = color('--mute'); t.textAlign = 'right'; t.textBaseline = 'middle'; t.fillText(`${day(now, false)} ${clock(now)} ${offsetName(now)}`, width - 8, height + FOOT / 2);
  const images = await Promise.all(urls.map(image));
  g.fillStyle = parts.length > 1 ? color('--bg') : panel; g.fillRect(0, 0, width, height); g.fillStyle = panel; g.fillRect(0, height, width, FOOT);
  images.forEach((im, i) => { const b = at[i]!, back = g.createLinearGradient(0, b.y, 0, b.y + b.h); backs[i]!.forEach((c, n) => back.addColorStop(n, c)); g.fillStyle = back; g.fillRect(b.x, b.y, b.w, b.h); });
  g.drawImage(under, 0, 0, width, height + FOOT); images.forEach((im, i) => { const b = at[i]!; g.drawImage(im, b.x, b.y, b.w, b.h); }); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(words, 0, 0);
  return new Promise((ok, no) => canvas.toBlob(b => b ? ok(b) : no(new Error('图片没有生成')), 'image/png'));
}

/** 图片还没好时就要先交给剪贴板，不然浏览器会认为不是用户点的 */
export async function copyPicture(made: Promise<Blob>) {
  made.catch(() => {}); if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) throw new Error('这个浏览器不能复制图片，请改用保存');
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': made })]); } catch (e) { await made; throw new Error(`浏览器不让复制，请改用保存（${(e as Error).message}）`); }
}
export async function savePicture(made: Promise<Blob>, name: string) {
  const url = URL.createObjectURL(await made), a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
