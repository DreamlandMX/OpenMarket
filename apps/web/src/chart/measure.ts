import { utils } from 'klinecharts';

// 浏览器给每段量过的文字都留一份字形，画在页面上的画布每帧会清旧的，不在页面上的画布从不清：价格一直在变，开一整天只涨不落。
// 所以量过的宽度自己记，记满了连画布一起换新的。
const MOST = 2000;
let pen: CanvasRenderingContext2D | null = null, widths = new Map<string, number>();
/** 这段文字用这个字体有多宽 */
export function widthOf(text: string, font: string) {
  const key = `${font}\n${text}`, known = widths.get(key); if (known !== undefined) return known;
  if (!pen || widths.size >= MOST) { pen = document.createElement('canvas').getContext('2d')!; widths = new Map(); }
  pen.font = font; const { width } = pen.measureText(text); widths.set(key, width); return width;
}
/** 图表库自己留着一块不在页面上的画布量文字：它第一次量的时候换成上面这种 */
export function lendRuler() {
  if (typeof document === 'undefined') return;
  let lent = false; const ruler = { font: '', scale() {}, measureText(text: string) { return { width: lent ? widthOf(text, this.font) : 0 }; } }, own = Object.getOwnPropertyDescriptor(document, 'createElement');
  document.createElement = (() => ({ ownerDocument: document, getContext: () => ruler })) as unknown as typeof document.createElement;
  try { utils.calcTextWidth('0'); } finally { if (own) Object.defineProperty(document, 'createElement', own); else delete (document as Partial<Document>).createElement; lent = true; }
}
lendRuler();
