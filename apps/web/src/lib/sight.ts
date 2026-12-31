import { scriptName, type Script, type SymbolId } from '@om/shared';
import { nameOf, pineOf, type Added } from '../chart/indicators.ts';
import { codeOf } from './labels.ts';
import { LAYOUTS, type Grid, type Layout, type Pane } from './panes.ts';

const KEYS = ['symbol', 'interval', 'type', 'scale', 'flip', 'only', 'items', 'compare', 'frames', 'veil', 'stack', 'set'] as const satisfies (keyof Pane)[];
type Key = typeof KEYS[number];
/** 一格图上能撤销的内容。uses 是开着的脚本，值是藏没藏 */
type Part = Pick<Pane, Key> & { uses: Readonly<Record<string, boolean>> };
type Tuned = Pick<Script, 'inputs' | 'looks'> & { name: string };
/** 某一刻图上的样子，撤销时拿来比较和还原。画线另外记，不在这里 */
export interface Sight { layout: Layout; active: number; /** 几张图用同一套指标 */ same?: boolean; panes: readonly Part[]; /** 开着的脚本的参数和外观，几格共用 */ tuned: Readonly<Record<string, Tuned>> }

export function sight(g: Grid, on: (n: number) => readonly Script[]): Sight {
  const all = g.panes.map((_, n) => on(n));
  return { layout: g.layout, active: g.active, ...(g.sync.items && { same: true }), panes: g.panes.map((p, n) => ({ ...Object.fromEntries(KEYS.map(k => [k, p[k]])) as Pick<Pane, Key>, uses: Object.fromEntries(all[n]!.map(s => [s.id, s.hidden])) })), tuned: Object.fromEntries(all.flat().map(s => [s.id, { inputs: s.inputs, looks: s.looks, name: scriptName(s.source) }])) };
}
// 没写和空的是一回事
const text = (v: unknown) => { const t = JSON.stringify(v ?? null); return t === '{}' || t === '[]' || t === 'false' || t === '{"order":[],"shut":[]}' ? 'null' : t; };
const differ = (a: unknown, b: unknown) => a !== b && text(a) !== text(b);

const itemWords = (a: readonly Added[], b: readonly Added[]): [string, string?][] => {
  const added = b.filter(x => !a.some(y => y.id === x.id)), gone = a.filter(x => !b.some(y => y.id === x.id)), out: [string, string?][] = [];
  if (added.length) out.push([added.length > 2 ? `添加 ${added.length} 个指标` : `添加 ${added.map(x => nameOf(x, b)).join('、')}`]);
  if (gone.length) out.push([gone.length > 2 ? `删除 ${gone.length} 个指标` : `删除 ${gone.map(x => nameOf(x, a)).join('、')}`]);
  for (const x of b) {
    const was = a.find(y => y.id === x.id); if (!was || !differ(was, x)) continue;
    out.push(was.hidden !== x.hidden && !differ({ ...was, hidden: x.hidden }, x) ? [`${x.hidden ? '隐藏' : '显示'} ${nameOf(x, b)}`] : [`改 ${nameOf(was, a)} 的设置`, `set:${x.id}`]);
  }
  return out.length ? out : [['调整指标次序']];
};
const stackWord = (a: Pane['stack'], b: Pane['stack']) => differ(a?.layers, b?.layers) ? '改上下层次' : differ(a?.merged, b?.merged) || differ(a?.into, b?.into) ? '改指标在哪一格' : (a?.shut.length ?? 0) < (b?.shut.length ?? 0) ? '收起一格' : (a?.shut.length ?? 0) > (b?.shut.length ?? 0) ? '展开一格' : '移动格子';
/** 从 a 到 b 做了什么。没有变化返回空。key 相同的连续改动算一步 */
export function describe(a: Sight, b: Sight, code: (id: SymbolId) => string = codeOf): { text: string; key?: string | undefined } | null {
  const out: [string, string?][] = [], nameOfScript = (id: string) => (b.tuned[id] ?? a.tuned[id])?.name ?? '脚本'; if (a.layout !== b.layout) out.push([`换成${LAYOUTS[b.layout].name}`]);
  else { if (!a.same !== !b.same) out.push([b.same ? '几张图用同一套指标' : '几张图各用各的指标']); b.panes.forEach((now, n) => {
    const was = a.panes[n]; if (!was) return; const on = (k: Key) => differ(was[k], now[k]);
    if (on('symbol')) out.push([`换到 ${code(now.symbol)}`]); if (on('interval')) out.push(['换周期']); if (on('type')) out.push(['换图形']); if (on('scale') || on('flip') || on('only')) out.push(['改价格轴']);
    // 整套换掉的，不再一个一个说
    const whole = on('set') || !a.same !== !b.same; if (on('set')) out.push([now.set ? '用上指标布局' : '不再跟着指标布局']);
    if (!whole) for (const id of new Set([...Object.keys(was.uses), ...Object.keys(now.uses)])) { const x = was.uses[id], y = now.uses[id]; if (x !== y) out.push([`${x === undefined ? '添加' : y === undefined ? '移除' : y ? '隐藏' : '显示'} ${nameOfScript(id)}`]); }
    if (!whole && on('items')) out.push(...itemWords(was.items, now.items));
    if (on('compare')) { const added = now.compare.find(c => !was.compare.some(x => x.id === c.id)), gone = was.compare.find(c => !now.compare.some(x => x.id === c.id)); out.push(added ? [`对比 ${code(added.id)}`] : gone ? [`去掉对比 ${code(gone.id)}`] : ['改对比品种', `compare:${n}`]); }
    if (on('frames')) out.push(['改在哪些周期显示']); if (on('veil')) out.push([now.veil ? '隐藏全部指标' : '显示全部指标']); if (!whole && on('stack')) out.push([stackWord(was.stack, now.stack)]);
  }); }
  for (const [id, now] of Object.entries(b.tuned)) { const was = a.tuned[id]; if (was && (differ(was.inputs, now.inputs) || differ(was.looks, now.looks))) out.push([`改 ${now.name} 的设置`, `set:${id}`]); }
  const words = [...new Set(out.map(o => o[0]))]; return words.length ? { text: words.slice(0, 2).join('，') + (words.length > 2 ? ' 等' : ''), key: out.length === 1 ? out[0]![1] : undefined } : null;
}
/** 把从 from 到 to 变了的那些放回图上，别的不动。has 是脚本还在不在，整个删掉的就连同套在它上面的指标一起跳过 */
export function putSight(g: Grid, from: Sight, to: Sight, has: (id: string) => boolean): Grid {
  const { xs, ys, ...rest } = g, moved = from.layout !== to.layout, panes = g.panes.map((p, n): Pane => {
    const a = from.panes[n], b = to.panes[n]; if (!b) return p; const keys = KEYS.filter(k => !a || differ(a[k], b[k])); if (!keys.length) return p;
    const next = { ...p, ...Object.fromEntries(keys.map(k => [k, b[k]])) } as Pane;
    return { ...next, items: next.items.filter(x => { const f = pineOf(x, next.items); return !f || has(f.pine); }), ...(keys.some(k => k === 'symbol' || k === 'interval' || k === 'scale' || k === 'type') && { lock: null }) };
  });
  return { ...rest, ...(!from.same !== !to.same && { sync: { ...g.sync, items: !!to.same } }), ...(!moved && { ...(xs && { xs }), ...(ys && { ys }) }), panes, ...(moved && { layout: to.layout, active: to.active }) };
}
/** 每格有哪些脚本要开、关、藏或改参数 */
export function scriptMoves(from: Sight, to: Sight): { uses: { pane: number; id: string; on: boolean; hidden: boolean }[]; tuned: ({ id: string } & Pick<Script, 'inputs' | 'looks'>)[] } {
  const uses = to.panes.flatMap((b, pane) => { const a = from.panes[pane]?.uses ?? {}; return [...new Set([...Object.keys(a), ...Object.keys(b.uses)])].filter(id => a[id] !== b.uses[id]).map(id => ({ pane, id, on: id in b.uses, hidden: b.uses[id] ?? false })); });
  // 先关后开，免得一时超过上限
  return { uses: uses.sort((a, b) => +a.on - +b.on), tuned: Object.entries(to.tuned).flatMap(([id, t]) => { const was = from.tuned[id]; return was && (differ(was.inputs, t.inputs) || differ(was.looks, t.looks)) ? [{ id, inputs: t.inputs, looks: t.looks }] : []; }) };
}
