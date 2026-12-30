import { useEffect, useRef, useState } from 'react';
import type { ActionType, Chart } from 'klinecharts';
import { PHASE_LABEL, usSession, type UsPhase } from '@om/shared';
import { currentZoneId, day } from '../lib/dates.ts';
import { barAt } from './crossSync.ts';
import { MARK_SIGNS, placeMarks, type DayMark } from './dayMarks.ts';

const HALF = 18e5, HOUR = 36e5, MOVES: ActionType[] = ['onVisibleRangeChange', 'onScroll', 'onZoom'];
/** 各时段都在整点或半点开始，所以每半小时只算一次 */
const phases = new Map<number, UsPhase>(), days = new Map<string, string>();
const kept = <K, V>(all: Map<K, V>, key: K, make: () => V): V => { let v = all.get(key); if (v === undefined) { if (all.size > 20_000) all.clear(); all.set(key, v = make()); } return v; };
/** 这一根算什么时段，看它中间的那一刻。1 小时线里 9 点那根有一半在盘中，算盘中 */
export const phaseOf = (time: number, span: number) => { const slot = Math.floor((time + span / 2) / HALF); return kept(phases, slot, () => usSession(slot * HALF).phase); };
const dayOf = (time: number) => { const slot = Math.floor(time / HALF); return kept(days, `${currentZoneId()} ${slot}`, () => day(slot * HALF, false)); };

export interface Band { from: number; to: number; phase: UsPhase }
/** 连在一起的同一时段合成一段，盘中不用标。from 和 to 是第几根，都包含 */
export function bands(times: readonly number[], span: number): Band[] {
  const out: Band[] = []; times.forEach((t, i) => { const phase = phaseOf(t, span), last = out.at(-1); if (last?.phase === phase && last.to === i - 1) last.to = i; else out.push({ from: i, to: i, phase }); });
  return out.filter(b => b.phase !== 'regular');
}
/** 一根比 1 小时长时，里面可能有几个时段，按半小时切开。from 和 to 是第几根的几分之几处，to 不包含 */
export function slices(times: readonly number[], span: number): Band[] {
  const n = Math.max(1, Math.round(span / HALF)), out: Band[] = [];
  times.forEach((t, i) => { for (let s = 0; s < n; s++) { const phase = phaseOf(t + s * HALF, 0), last = out.at(-1), from = i + s / n, to = i + (s + 1) / n; if (last?.phase === phase && Math.abs(last.to - from) < 1e-9) last.to = to; else out.push({ from, to, phase }); } });
  return out.filter(b => b.phase !== 'regular');
}
/** 最长到 4 小时的周期标时段 */
export const LONGEST = 4 * HOUR;
/** 哪几根是新一天的第一根。最左边那根不知道前面是哪天，不算 */
export const dayStarts = (times: readonly number[]) => times.flatMap((t, i) => i && dayOf(t) !== dayOf(times[i - 1]!) ? [i] : []);

/** 图滚动或缩放时，下一帧再画一次 */
function useMoves(k: Chart, f: () => void) {
  const now = useRef(f); now.current = f;
  useEffect(() => { let frame = 0; const go = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => now.current()); }; for (const m of MOVES) k.subscribeAction(m, go); return () => { cancelAnimationFrame(frame); for (const m of MOVES) k.unsubscribeAction(m, go); }; }, [k]);
}
const xOf = (k: Chart, dataIndex: number) => (k.convertToPixel({ dataIndex }, { paneId: 'candle_pane' }) as { x?: number }).x;

interface Props { chart: Chart; /** 一根多长，毫秒 */ span: number; left: number; width: number; height: number; /** 时段的名字写在哪个高度上面 */ foot: number; /** 标盘前、盘后和夜盘 */ tint: boolean; lines: boolean; /** 分隔线的颜色 */ ink: string; css: (name: string) => string }
/** K 线后面的底色和每天的分隔线，从上到下穿过所有格子 */
export function SessionBack({ chart: k, span, left, width, height, foot, tint, lines, ink, css }: Props) {
  const box = useRef<HTMLCanvasElement>(null);
  const draw = () => {
    const el = box.current, g = el?.getContext('2d'); if (!el || !g) return; const dpr = devicePixelRatio, W = Math.round(width * dpr), H = Math.round(height * dpr);
    if (el.width !== W) el.width = W; if (el.height !== H) el.height = H; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, width, height);
    const r = k.getVisibleRange(), from = Math.max(0, r.from - 1), times = k.getDataList().slice(from, r.to + 1).map(b => b.timestamp), first = xOf(k, from), { bar } = k.getBarSpace(); if (!times.length || first === undefined) return;
    const edge = (i: number) => Math.round(first + (i - 0.5) * bar);
    // 缩得很小时一天只剩几个像素，会糊成一片
    if (tint && span <= LONGEST && bar * 864e5 / span >= 8) for (const b of span <= HOUR ? bands(times, span).map(b => ({ ...b, to: b.to + 1 })) : slices(times, span)) { g.globalAlpha = b.phase === 'pre' ? 0.09 : b.phase === 'post' ? 0.11 : 0.07; g.fillStyle = css(b.phase === 'pre' ? '--accent' : b.phase === 'post' ? '--line2' : '--mute'); const x = edge(b.from), w = edge(b.to) - x; g.fillRect(x, 0, w, height); /* 底色是什么意思，写在最下面。太窄就不写 */ const name = PHASE_LABEL[b.phase]; g.font = '11px "Segoe UI","Microsoft YaHei UI",sans-serif'; if (g.measureText(name).width + 6 < w) { g.globalAlpha = 0.75; g.fillStyle = css('--mute'); g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText(name, x + w / 2, foot); } }
    // 太密时线会连成一片
    if (lines) { const at = dayStarts(times); if (at.length < width / 12) { g.globalAlpha = 0.55; g.strokeStyle = ink; g.setLineDash([4, 4]); g.beginPath(); for (const i of at) { const x = edge(i) + 0.5; g.moveTo(x, 0); g.lineTo(x, height); } g.stroke(); g.setLineDash([]); } }
    g.globalAlpha = 1;
  };
  useMoves(k, draw); useEffect(draw);
  return <canvas ref={box} className="sessions" aria-hidden="true" style={{ left, width, height }} />;
}
/** 底色的说明，图表设置里用 */
export const PHASE_NOTE = `${PHASE_LABEL.pre}是黄色，${PHASE_LABEL.post}是蓝色，${PHASE_LABEL.night}和${PHASE_LABEL.closed}是灰色，${PHASE_LABEL.regular}没有底色`;

/** 财报提交日在图上的哪一根。那天的纽约中午 */
export const reportTime = (date: string) => Date.parse(`${date}T17:00:00Z`);
/** 时间轴上方标出财报、除息、拆股和经济数据。span 给了才标还没到的，右边空白处按时间往后数 */
export function DayMarks({ chart: k, marks, end, span, left, width, top }: { chart: Chart; marks: readonly DayMark[]; end: (open: number) => number; span: number | undefined; left: number; width: number; top: number }) {
  const [, turn] = useState(0); useMoves(k, () => turn(n => n + 1));
  const list = k.getDataList(), last = list.at(-1); if (!last) return null; const over = end(last.timestamp), first = xOf(k, 0), { bar } = k.getBarSpace(); if (first === undefined) return null;
  const placed = placeMarks(marks, time => { const i = barAt(list, time, end), at = i >= 0 ? i : span && time >= over ? list.length + Math.floor((time - over) / span) : undefined, x = at === undefined ? -1 : first + at * bar; return x < 0 || x > width ? undefined : at; });
  return <>{placed.map(m => <span key={`${m.kind} ${m.at}`} className={`report ${m.kind}`} role="img" aria-label={m.text} title={m.text} style={{ left: left + first + m.at * bar, top: top - m.up * 20 }}>{MARK_SIGNS[m.kind]}</span>)}</>;
}
