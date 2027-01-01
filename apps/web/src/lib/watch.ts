import { EN } from './words.ts';
/** 自选列表显示哪几列，以及品种怎么显示。存在浏览器里 */
export const COLUMNS = { last: '最新价', diff: '涨跌', pct: '涨跌幅', ext: '盘外', turnover: '成交额' } as const;
export type Column = keyof typeof COLUMNS;
export const COLUMN_IDS = Object.keys(COLUMNS) as Column[];
/** 自动按什么分组 */
export const GROUPS = { kind: '类型', industry: '行业', source: '交易平台' } as const;
export type GroupBy = keyof typeof GROUPS;
/** 按哪一列排。只改显示的顺序，不动存着的顺序 */
export type SortKey = Column | 'name';
export interface WatchSort { by: SortKey; down: boolean }
export interface WatchLook { columns: Column[]; label: 'code' | 'name'; logo: boolean; /** 名字后面的小走势图 */ spark: boolean; /** 股票的涨跌和最近一次收盘比，并写明是哪一段。没设过时是开的 */ phases?: boolean; /** null 是自己排的顺序 */ sort: WatchSort | null; /** 自动分组。没有就是自己分的组 */ group?: GroupBy; /** 紧凑：一行只写价格和涨跌。盘外那一列先收起来，换回详细时还在 */ dense?: boolean }
export const USUAL_LOOK: WatchLook = { columns: ['last', 'diff', 'pct', 'ext'], label: 'code', logo: true, spark: true, sort: null };
const SPARK = 46;
/** 真正画出来的样子 */
export const drawnLook = (l: WatchLook): WatchLook => l.dense ? { ...l, sort: l.sort?.by === 'ext' ? null : l.sort, columns: l.columns.filter(c => c !== 'ext') } : l;
export const showsPhases = (l: WatchLook) => l.columns.includes('pct') && (l.phases ?? true);
const WIDTH: Record<Column, number> = { last: 70, diff: 62, pct: 58, ext: 56, turnover: 66 };

/** 顺序固定，一列都不显示也可以 */
export const toggleColumn = (now: readonly Column[], c: Column) => COLUMN_IDS.filter(x => x === c ? !now.includes(x) : now.includes(x));
export function parseLook(raw: unknown): WatchLook {
  const v = (raw ?? {}) as Partial<WatchLook>, own = v.columns, s = v.sort as Partial<WatchSort> | null | undefined;
  return { columns: Array.isArray(own) ? COLUMN_IDS.filter(c => own.includes(c)) : USUAL_LOOK.columns, label: v.label === 'name' ? 'name' : 'code', logo: v.logo !== false, spark: v.spark !== false, ...(typeof v.phases === 'boolean' && { phases: v.phases }), sort: s && (s.by === 'name' || COLUMN_IDS.includes(s.by as Column)) ? { by: s.by!, down: s.down === true } : null, ...(typeof v.group === 'string' && Object.hasOwn(GROUPS, v.group) && { group: v.group }), ...(v.dense === true && { dense: true }) };
}
/** 英文的“盘后”是 After-hours，要宽一点才不会和旁边的标题叠在一起 */
const wide = (c: Column) => WIDTH[c] + (EN && c === 'ext' ? 14 : 0);
/** 右边栏至少要这么宽，BTC/USDT 这样的名字才放得下 */
export const needOf = (columns: readonly Column[], spark = false) => columns.reduce((s, c) => s + wide(c) + 6, spark ? 134 + SPARK + 6 : 134);
/** phases 时价格下面还有一行“盘中 −10.95%”，要宽一点 */
export const gridOf = (columns: readonly Column[], spark = false, phases = false) => ['minmax(0,1fr)', ...spark ? [`${SPARK}px`] : [], ...columns.map(c => `${wide(c) + (phases && c === 'last' ? 16 : 0)}px`)].join(' ');

/** 点一下列标题：数字先从大到小，名称先从 A 到 Z，再点反过来，第三下回到自己排的顺序 */
export const nextSort = (now: WatchSort | null, by: SortKey): WatchSort | null => now?.by !== by ? { by, down: by !== 'name' } : now.down === (by !== 'name') ? { by, down: !now.down } : null;
/** 按 headOf 给的名字重新分组，自己写的标题先不用。个数多的组在前，last 里的放最后 */
export function groupList(list: readonly string[], headOf: (id: string) => string, last: ReadonlySet<string> = new Set()): string[] {
  const all = new Map<string, string[]>(); for (const id of list) if (!id.startsWith('#')) { const h = headOf(id), own = all.get(h); if (own) own.push(id); else all.set(h, [id]); }
  return [...all].sort(([a, x], [b, y]) => +last.has(a) - +last.has(b) || y.length - x.length).flatMap(([h, ids]) => [`#${h}`, ...ids]);
}
export interface Line { id: string; /** 在存着的列表里是第几个 */ at: number }
/** 分好组再排，品种不会跑到别的组。没有数值的排在最后。keep 是筛选，一个都不剩的组连标题也不显示 */
export function arrangeList(list: readonly string[], keep: ((id: string) => boolean) | null, sort: WatchSort | null, value: (id: string) => number | string | undefined): Line[] {
  const groups: { head: Line | null; rows: Line[] }[] = [{ head: null, rows: [] }];
  list.forEach((id, at) => { if (id.startsWith('#')) groups.push({ head: { id, at }, rows: [] }); else if (!keep || keep(id)) groups.at(-1)!.rows.push({ id, at }); });
  if (sort) for (const g of groups) { const got = new Map(g.rows.map(r => [r.id, value(r.id)])); g.rows.sort((x, y) => {
    const a = got.get(x.id), b = got.get(y.id); if (a === undefined || b === undefined) return a === b ? x.at - y.at : a === undefined ? 1 : -1;
    const d = typeof a === 'string' ? a.localeCompare(String(b), 'zh-CN', { numeric: true }) : a - (b as number); return (sort.down ? -d : d) || x.at - y.at;
  }); }
  return groups.flatMap(g => keep && !g.rows.length ? [] : [...g.head ? [g.head] : [], ...g.rows]);
}

/** 加品种时放在哪里：分组标题是放进那一组的最后，品种是放在它下面，空的是放在整张表的最后。已经在表里的不动 */
export function putInto(list: readonly string[], ids: readonly string[], spot: string | null): string[] {
  const fresh = [...new Set(ids)].filter(id => !list.includes(id)), from = spot === null ? -1 : list.indexOf(spot); if (from < 0) return [...list, ...fresh];
  const next = list.findIndex((id, n) => n > from && id.startsWith('#')), at = !spot!.startsWith('#') ? from + 1 : next < 0 ? list.length : next;
  return list.toSpliced(at, 0, ...fresh);
}
/** 新加的品种该进哪一组：找里面多数是同一类的。空的分组看名字像不像。没有合适的返回 null，放在最后 */
export function groupFor(list: readonly string[], kind: string, kindOf: (id: string) => string | undefined, named: (title: string) => string | undefined): string | null {
  const groups: { head: string; same: number; all: number }[] = []; for (const id of list) if (id.startsWith('#')) groups.push({ head: id, same: 0, all: 0 }); else { const g = groups.at(-1), k = kindOf(id); if (g && k) { g.all++; if (k === kind) g.same++; } }
  return groups.find(g => g.same * 2 > g.all)?.head ?? groups.find(g => !g.all && named(g.head.slice(1)) === kind)?.head ?? null;
}
/** 股票、币、别的，三类 */
export const classOf = (i: { kind: string } | undefined) => !i ? undefined : i.kind.startsWith('stock') ? 'stock' : i.kind.startsWith('crypto') ? 'coin' : 'other';
export const classNamed = (title: string) => /股|stock|equit/i.test(title) ? 'stock' : /币|crypto|coin/i.test(title) ? 'coin' : /指数|商品|外汇|index|commod|fx/i.test(title) ? 'other' : undefined;
export type Edge = 'top' | 'bottom' | 'groupTop' | 'groupBottom';
/** 把几个品种移到整张表或自己那一组的最上面、最下面，它们之间的先后不变。表的开头是分组标题时，最上面是第一组的第一个。不在同一组的几个没有“本组”，原样返回 */
export function moveTo(list: readonly string[], ids: readonly string[], edge: Edge): string[] {
  const mine = list.filter(id => ids.includes(id) && !id.startsWith('#')), headAt = (id: string) => list.findLastIndex((x, n) => n < list.indexOf(id) && x.startsWith('#')); if (!mine.length) return [...list];
  const head = headAt(mine[0]!); if (edge.startsWith('group') && mine.some(id => headAt(id) !== head)) return [...list];
  const rest = list.filter(id => !mine.includes(id)), from = edge === 'top' ? +!!rest[0]?.startsWith('#') : head < 0 ? 0 : rest.indexOf(list[head]!) + 1, next = rest.findIndex((x, n) => n >= from && x.startsWith('#'));
  return rest.toSpliced(edge === 'bottom' || edge === 'groupBottom' && next < 0 ? rest.length : edge === 'groupBottom' ? next : from, 0, ...mine);
}
/** 按住 Ctrl 点是加上或去掉一个，按住 Shift 点是从上次点的到这一个全选上。rows 是现在从上到下显示的 */
export function pickRows(rows: readonly string[], now: ReadonlySet<string>, id: string, last: string, range: boolean): Set<string> {
  const from = rows.indexOf(last), to = rows.indexOf(id), next = new Set(now);
  if (range && from >= 0 && to >= 0) for (const x of rows.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(x); else if (!next.delete(id)) next.add(id);
  return next;
}
