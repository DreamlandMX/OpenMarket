import { hasLevels, isLine, isSized, MAX_LEVELS, type Drawing, type DrawingOptions, type Extend, type DrawLevel, type Sizing } from '@om/shared';
import { levelOk, levelRange, usualLevels } from '../chart/levels.ts';
import { extendOf, statsOf } from '../chart/lines.ts';

/** 设置窗口里正在填的，数字还是输入框里的字 */
export interface OptionDraft { levels: { key: number; at: string; on: boolean; color: string }[]; sized: boolean; cash: string; risk: string; unit: Sizing['unit']; extend: Extend; stats: string }
let keys = 0;
export const rowsOf = (all: readonly DrawLevel[]) => all.map(l => ({ key: ++keys, at: String(l.at), on: l.on, color: l.color }));
/** 打开时先填什么。usual 是上次选了“以后也这样”的本金和亏损 */
export const draftOf = (d: Drawing, usual?: DrawingOptions): OptionDraft => {
  const s = d.size ?? usual?.size ?? { cash: 10000, risk: 1, unit: 'pct' };
  return { levels: rowsOf(d.levels ?? usualLevels(d.tool)), sized: !!d.size, cash: String(s.cash), risk: String(s.risk), unit: s.unit, extend: isLine(d.tool) ? extendOf(d) : 'none', stats: statsOf(d) };
};
const num = (t: string) => t.trim() ? Number(t) : NaN;
/** 填好的内容，有不对的返回原因。和平时一样的不存，以后平时的变了会跟着变 */
export function readOptions(d: Drawing, v: OptionDraft): DrawingOptions | string {
  if (hasLevels(d.tool)) {
    const all = v.levels.map(l => ({ at: num(l.at), on: l.on, color: l.color })).sort((a, b) => a.at - b.at);
    if (all.some(l => !levelOk(d.tool, l.at))) return `档位${levelRange(d.tool)}`; if (!all.some(l => l.on)) return '至少要留一档'; if (all.some((l, i) => i > 0 && l.at === all[i - 1]!.at)) return '有两档填成了一样的数'; if (all.length > MAX_LEVELS) return `最多 ${MAX_LEVELS} 档`;
    return JSON.stringify(all) === JSON.stringify(usualLevels(d.tool)) ? {} : { levels: all };
  }
  if (isSized(d.tool)) {
    if (!v.sized) return {}; const cash = num(v.cash), risk = num(v.risk);
    if (!(cash > 0 && cash <= 1e12)) return '本金要填大于 0 的数'; if (!(risk > 0)) return '最多亏多少要填大于 0 的数'; if (v.unit === 'pct' && risk > 100) return '最多亏本金的 100%'; if (v.unit === 'sum' && risk > cash) return '最多亏的钱不能比本金还多';
    return { size: { cash, risk, unit: v.unit } };
  }
  if (isLine(d.tool)) { const { extend: _, stats: __, ...bare } = d; return { ...(v.extend !== extendOf(bare) && { extend: v.extend }), ...(v.stats !== statsOf(bare) && { stats: v.stats }) }; }
  return {};
}
/** 新的一档填多少：最大的再往外一档 */
export const nextLevel = (rows: OptionDraft['levels']) => { const most = Math.max(0, ...rows.map(r => num(r.at)).filter(Number.isFinite)); return String(Math.min(1000, Math.round((most + 1) * 1000) / 1000)); };
