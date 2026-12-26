export type Mark = { kind: 'pen'; color: string; size: number; at: [number, number][] } | { kind: 'arrow'; color: string; size: number; from: [number, number]; to: [number, number] } | { kind: 'rect'; color: string; size: number; from: [number, number]; to: [number, number] } | { kind: 'text'; color: string; size: number; at: [number, number]; text: string };
export type Kind = Mark['kind'];
/** 一点没拖动的不算，免得点一下就多一个看不见的 */
export const worth = (m: Mark) => m.kind === 'text' ? m.text.trim() !== '' : m.kind === 'pen' ? m.at.length > 0 : Math.hypot(m.to[0] - m.from[0], m.to[1] - m.from[1]) > 3;
/** 箭头两边的翅膀 */
export function wings([x1, y1]: [number, number], [x2, y2]: [number, number], length: number): [number, number][] { const a = Math.atan2(y2 - y1, x2 - x1); return [a + 2.6, a - 2.6].map(t => [x2 + Math.cos(t) * length, y2 + Math.sin(t) * length]); }
export const textSize = (size: number) => 10 + size * 4;

/** 画在图片的坐标上，一份用来看，一份用来存 */
export function paintMark(g: CanvasRenderingContext2D, m: Mark) {
  g.save(); g.strokeStyle = g.fillStyle = m.color; g.lineWidth = m.size; g.lineCap = g.lineJoin = 'round'; g.beginPath();
  if (m.kind === 'pen') { const [first, ...rest] = m.at; if (first) { g.moveTo(...first); if (rest.length) for (const p of rest) g.lineTo(...p); else g.lineTo(first[0] + 0.01, first[1]); g.stroke(); } }
  else if (m.kind === 'rect') { g.rect(m.from[0], m.from[1], m.to[0] - m.from[0], m.to[1] - m.from[1]); g.stroke(); }
  else if (m.kind === 'arrow') { g.moveTo(...m.from); g.lineTo(...m.to); for (const w of wings(m.from, m.to, 6 + m.size * 3)) { g.moveTo(...m.to); g.lineTo(...w); } g.stroke(); }
  else { g.font = `600 ${textSize(m.size)}px "Segoe UI","Microsoft YaHei",sans-serif`; g.textBaseline = 'top'; m.text.split('\n').forEach((t, i) => g.fillText(t, m.at[0], m.at[1] + i * textSize(m.size) * 1.35)); }
  g.restore();
}
