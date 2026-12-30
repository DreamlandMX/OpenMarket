import { titleOf } from '../pine/library.ts';
import type { Chart, KLineData } from 'klinecharts';
import { indicatorOf, isSpread, lineName, type Instrument, type Interval, type Script, type SymbolId } from '@om/shared';
import type { Compared } from '../lib/compared.ts';
import { fullStamp, isWhole } from '../lib/dates.ts';
import { compact, fixed, signed, tone } from '../lib/labels.ts';
import { plotsOf } from '../pine/layer.ts';
import type { Result } from '../pine/result.ts';
import { moveText } from './compare.ts';
import { isOverlay, nameOf, readings, usesVolume, type Added } from './indicators.ts';
import { moveOf, usesPrev } from './look.ts';

export interface Cell { text: string; /** 没有四舍五入的数，排序和导出用 */ value?: number; color?: string; tone?: string }
export interface Column { key: string; name: string }
/** 一组列。同一个指标的几条线排在一起。row 给出某一行的数值，没有数值的列不在里面 */
export interface Group { key: string; name: string; title: string; columns: Column[]; row: (at: number) => Map<string, Cell> }
interface Value { key: string; text: string; color: string; value: number | undefined }
export interface Source {
  chart: Chart; instrument: Instrument; interval: Interval; name: string; items: Added[];
  compared: Compared[]; /** 第几根的涨跌幅 */ changes: (at: number) => Map<SymbolId, number>; nameOf: (id: SymbolId) => string;
  scripts: Script[]; result: (id: string) => Result | undefined; script: (id: string, at: number) => Value[];
}

const pick = (all: Value[]) => new Map<string, Cell>(all.filter(v => v.value !== undefined).map(v => [v.key, { text: v.text, value: v.value!, color: v.color }]));
const K: Column[] = [{ key: 'time', name: '时间' }, { key: 'open', name: '开' }, { key: 'high', name: '高' }, { key: 'low', name: '低' }, { key: 'close', name: '收' }, { key: 'change', name: '涨跌幅' }];
/** 图上有什么，表格就有哪些列。数值和左上角用同一套算法，只在要显示时才算 */
export function groupsOf(s: Source): Group[] {
  const { chart, instrument: i } = s, bars: KLineData[] = chart.getDataList(), whole = isWhole(s.interval), digits = i.pricePrecision, byPrev = usesPrev(chart), spread = isSpread(i.id), volume = !i.legs && bars.at(-1)?.volume !== undefined;
  const main: Group = { key: 'main', name: s.name, title: s.name, columns: spread ? K.map(c => c.key === 'change' ? { ...c, name: '涨跌' } : c) : volume ? [...K, { key: 'volume', name: '成交量' }] : K, row: at => {
    const b = bars[at]; if (!b) return new Map(); const prev = bars[at - 1], dir = tone(moveOf(b, prev, byPrev)), change = prev && (spread ? b.close - prev.close : prev.close ? b.close / prev.close - 1 : undefined);
    return new Map<string, Cell>([['time', { text: fullStamp(b.timestamp, whole), value: b.timestamp }], ...(['open', 'high', 'low', 'close'] as const).map(k => [k, { text: fixed(b[k], digits), value: b[k], tone: dir }] as const),
      ...(change === undefined ? [] : [['change', { text: spread ? signed(change, digits) : `${signed(change * 100)}%`, value: change, tone: tone(change) }] as const]), ...(volume ? [['volume', { text: compact(b.volume ?? 0), value: b.volume ?? 0, tone: dir }] as const] : [])]);
  } };
  const compared = s.compared.filter(c => !c.hidden), compare: Group[] = compared.length ? [{ key: 'compare', name: '对比', title: '涨跌幅从画面最左边那一根算起', columns: compared.map(c => ({ key: c.id, name: s.nameOf(c.id) })), row: at => new Map([...s.changes(at)].map(([id, v]) => [id, { text: moveText(id, v), value: v, tone: tone(v) }])) }] : [];
  const own = s.items.filter(a => !a.hidden && !isOverlay(a, s.items)).flatMap((a): Group[] => {
    // 成交量那一列上面已经有了；合成的图没有成交量，这类指标算不出来
    const d = indicatorOf(a.code)!; if (i.legs && !a.of && usesVolume(a, s.items)) return [];
    const lines = d.lines.filter(l => !(volume && !a.of && a.code === 'VOL' && l.type === 'bar')); if (!lines.length) return [];
    return [{ key: a.id, name: nameOf(a, s.items), title: d.name, columns: lines.map(l => ({ key: l.key, name: d.lines.length > 1 ? lineName(l, a.params) : '数值' })), row: at => pick(readings(chart, a, at, digits, s.items)) }];
  });
  const pine = s.scripts.filter(x => x.on && !x.hidden).flatMap((x): Group[] => {
    const r = s.result(x.id), plots = r ? plotsOf(r) : []; if (!plots.length) return [];
    return [{ key: x.id, name: titleOf(x.source), title: titleOf(x.source), columns: plots.map(l => ({ key: l.key, name: l.title || '数值' })), row: at => pick(s.script(x.id, at)) }];
  });
  return [main, ...compare, ...own, ...pine];
}

/** 画面里要画哪几行，上下各多画几行。第 0 行是最新的一根 */
export const windowOf = (count: number, top: number, height: number, row: number, spare = 6) => { const from = Math.max(0, Math.min(count, Math.floor(top / row) - spare)); return { from, to: Math.min(count, Math.max(from, Math.ceil((top + height) / row) + spare)) }; };
/** 上面多出几根新的 K 线。往下看旧的时，靠它让画面停在原处 */
export function added(bars: readonly { timestamp: number }[], newest: number) { let n = 0; while (n < bars.length && bars[bars.length - 1 - n]!.timestamp > newest) n++; return n === bars.length ? 0 : n; }
/** 文字大约占几个数字宽，汉字算两个 */
export const lengthOf = (s: string) => { let n = 0; for (const c of s) n += c > '\u2e7f' ? 2 : 1; return n; };

export interface TableSort { /** 哪一列，写法见 columnId */ id: string; down: boolean }
/** 列的编号。时间那一列总在，不能藏 */
export const columnId = (g: Pick<Group, 'key'>, c: Pick<Column, 'key'>) => `${g.key} ${c.key}`;
export const TIME = 'main time';
/** 去掉藏起来的列，整组都藏了就不要这一组 */
export const showColumns = (groups: readonly Group[], hidden: ReadonlySet<string>): Group[] => groups.map(g => ({ ...g, columns: g.columns.filter(c => columnId(g, c) === TIME || !hidden.has(columnId(g, c))) })).filter(g => g.columns.length > 0);
/** 每一行是第几根。没有数值的总在最后；一样大的，新的在前 */
export function orderOf(n: number, down: boolean, value: (at: number) => number | undefined): number[] {
  const got = Array.from({ length: n }, (_, at) => ({ at, v: value(at) }));
  return got.sort((x, y) => x.v === undefined || y.v === undefined ? x.v === y.v ? y.at - x.at : x.v === undefined ? 1 : -1 : (down ? y.v - x.v : x.v - y.v) || y.at - x.at).map(x => x.at);
}
const quote = (s: string) => { const safe = /^[=+@\-\t]/.test(s) && !/^-?[\d.]/.test(s) ? `'${s}` : s; return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
/** 表格软件能打开的文件。涨跌幅写成 1.23 这样的百分数，别的数不四舍五入 */
export function csvOf(groups: readonly Group[], order: Iterable<number>): string {
  const cols = groups.flatMap(g => g.columns.map(c => ({ g, c, part: g.key === 'compare' && !isSpread(c.key) || columnId(g, c) === 'main change' && c.name === '涨跌幅' }))), rows = [cols.map(({ g, c, part }) => quote(`${g.key === 'main' ? c.name : `${g.name} ${c.name}`}${part ? '（%）' : ''}`)).join(',')];
  for (const at of order) { const cells = groups.map(g => g.row(at)); rows.push(cols.map(({ g, c, part }) => { const v = cells[groups.indexOf(g)]!.get(c.key); return !v ? '' : columnId(g, c) === TIME || v.value === undefined ? quote(v.text) : String(part ? +(v.value * 100).toFixed(4) : +v.value.toPrecision(12)); }).join(',')); }
  return `\uFEFF${rows.join('\r\n')}\r\n`;
}
