/** 字号跟着图的大小走，太小就不写。汉字按一个字宽算，其他按六成 */
export function markSize(text: string, width: number, height: number): number {
  const wide = [...text].reduce((n, c) => n + (c > '\u2e7f' ? 1 : 0.62), 0), size = Math.floor(Math.min(96, height * 0.22, width * 0.8 / Math.max(wide, 1))); return size < 16 ? 0 : size;
}
/** K 线后面淡淡的品种名 */
export function Watermark({ title, name, color, left, top, width, height }: { title: string; name: string; /** 自己选的颜色 */ color?: string | undefined; left: number; top: number; width: number; height: number }) {
  const size = markSize(title, width, height); if (!size) return null;
  return <div className="watermark" aria-hidden="true" style={{ left, top, width, height, fontSize: size, /* 自己选了颜色，就画得深一点，不然看不出是什么颜色 */ ...(color && { color, opacity: 0.22 }) }}><b>{title}</b>{name && <span style={{ fontSize: Math.max(12, Math.round(size * 0.36)) }}>{name}</span>}</div>;
}
