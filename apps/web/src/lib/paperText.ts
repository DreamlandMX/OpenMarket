import { fillChange, type Instrument, type PaperFill, type PaperLock, type PaperLimits, type PaperLog, type PaperOrder, type PaperPast, type PaperSide, type PaperState, type SymbolId } from '@om/shared';
import { codeOf } from './labels.ts';
import { fixed, signed } from './labels.ts';
import { told } from './paper.ts';

/* 模拟交易里的字怎么写。电脑、网页和手机用同一份 */

export const usd = (v: number) => fixed(v, 2), plain = (v: number) => String(Number(v.toPrecision(10))), rate = (v: number) => `${signed(v * 100)}%`;
/** 大数目加逗号，小数位照原来的 */
export const amount = (v: number) => { const [a = '', b] = plain(v).split('.'); return b === undefined ? fixed(v, 0) : `${a.replace(/\B(?=(\d{3})+$)/g, ',')}.${b}`; };
export const readNumber = (v: string) => { const n = Number(v.replaceAll(',', '').trim()); return v.trim() && Number.isFinite(n) && n > 0 ? n : undefined; };
export const sideName = (s: PaperSide) => s > 0 ? '做多' : '做空', actName = (s: PaperSide) => s > 0 ? '买入' : '卖出';
export const TYPE_NAME: Record<PaperPast['type'], string> = { market: '市价', limit: '限价', stop: '触发', loss: '止损', take: '止盈', broke: '强制平仓' };
export const STATE_NAME: Record<PaperState, string> = { done: '已成交', part: '部分成交', cancel: '已撤', late: '已过期', no: '被拒', lost: '没有记录' };
export const WHY_NAME: Record<PaperFill['why'], string> = { hand: '手动', script: '策略', stop: '止损', take: '止盈', broke: '强制平仓', end: '停止' }, HOW_NAME: Record<PaperFill['how'], string> = { live: '', late: '停机后补算', guess: '数据不全，按不利的估算' };
export const LIMIT_NAME: Record<keyof PaperLimits, string> = { goal: '目标利润', loss: '最多亏', drop: '最大回撤', deals: '最多几笔', streak: '最多连亏' };
/** 今天不能再开仓，短的那一句 */
export const LOCK_SHORT: Record<PaperLock, (l: PaperLimits) => string> = { loss: l => `最多亏 ${l.loss} 美元，已经到了`, drop: l => `最大回撤 ${l.drop} 美元，已经到了`, deals: l => `最多开 ${l.deals} 笔，已经到了`, streak: l => `最多连亏 ${l.streak} 次，已经到了` };
/** 拿了多久 */
export function heldFor(ms: number): string { const m = Math.max(0, Math.round(ms / 6e4)), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60); return d ? h ? `${d}天 ${h}小时` : `${d}天` : h ? m % 60 ? `${h}小时 ${m % 60}分` : `${h}小时` : `${m}分`; }
export interface Names { name: (s: SymbolId) => string; digits: (s: SymbolId) => number; /** 数量的小数位 */ volume: (s: SymbolId) => number }
const price = (n: Names, s: SymbolId, v: number) => fixed(v, n.digits(s));
/** 余额记录里的说明 */
export function balanceNote(f: PaperFill, n: Names): string {
  const code = n.name(f.symbol), at = price(n, f.symbol, f.price), qty = amount(f.qty), fee = fixed(f.fee, 2); if (f.open) return f.side > 0 ? `开多 ${code} ${qty}，价格 ${at}，扣手续费` : `开空 ${code} ${qty}，价格 ${at}，扣手续费`;
  const from = price(n, f.symbol, f.entry ?? f.price), how = f.why === 'hand' || f.why === 'script' || f.why === 'end' ? '' : `${WHY_NAME[f.why]} `; return how + (f.side < 0 ? `平掉 ${code} 多单 ${qty}，开仓价 ${from}，平仓价 ${at}，已扣手续费 ${fee}` : `平掉 ${code} 空单 ${qty}，开仓价 ${from}，平仓价 ${at}，已扣手续费 ${fee}`);
}
export interface BalanceRow { n: number; at: number; before: number; after: number; change: number; fill: PaperFill }
/** 一笔成交一行，前后一定接得上。旧版的成交没有余额，不给 */
export const balanceRows = (fills: readonly PaperFill[]): BalanceRow[] => fills.flatMap(f => { if (f.balance === undefined) return []; const change = fillChange(f); return [{ n: f.n, at: f.at, before: f.balance - change, after: f.balance, change, fill: f }]; });
/** 每日限额写成一句 */
export const limitsText = (l: PaperLimits) => { const all = (Object.entries(l) as [keyof PaperLimits, number][]).map(([k, v]) => `${LIMIT_NAME[k]} ${amount(v)}`); return all.length ? all.join('，') : '全部不限'; };
/** 操作日志的一句话 */
export function logLine(l: PaperLog, n: Names): string {
  const s = l.symbol, code = s ? n.name(s) : '', at = s && l.price !== undefined ? price(n, s, l.price) : '', qty = l.qty === undefined ? '' : amount(l.qty), act = l.side ? actName(l.side) : '', type = l.type ? TYPE_NAME[l.type] : '', why = l.text ? told(l.text) : '';
  switch (l.do) {
    case 'sent': return l.type === 'market' ? `等开盘：${act} ${code} ${qty}` : `挂${type}单：${act} ${code} ${qty}，价格 ${at}`;
    case 'fill': return l.open ? `成交：${act} ${code} ${qty}，价格 ${at}` : `${type === TYPE_NAME.market ? '平仓' : type}：${act} ${code} ${qty}，价格 ${at}，盈亏 ${signed(l.made ?? 0)}`;
    case 'gone': { const what = at ? `${type}单 ${act} ${code} ${qty}，价格 ${at}` : `${type}单 ${act} ${code} ${qty}`, head = l.state === 'late' ? '过期了' : l.state === 'no' ? '没有成交' : l.state === 'lost' ? '没有记录' : '撤掉了'; return why ? `${head}：${what}。${why}` : `${head}：${what}`; }
    case 'guard': { const v = (x: number | null | undefined) => x === null || x === undefined || !s ? '不设' : price(n, s, x); return `${code} 的止损改成 ${v(l.stop)}，止盈改成 ${v(l.take)}`; }
    case 'limits': return `每日限额改成：${limitsText(l.limits ?? {})}`;
    case 'lock': return why; case 'goal': return `今天到了目标利润 ${l.limits?.goal} 美元`;
    case 'open': return `新建账户，本金 ${fixed(l.made ?? 0, 2)} 美元`; case 'reset': return `重置账户，本金 ${fixed(l.made ?? 0, 2)} 美元`; case 'name': return `账户改名为“${l.text}”`; case 'away': return '账户收起来了'; case 'thaw': return '账本换过，接着用';
    case 'start': return `开始跟策略 ${l.text}`; case 'pause': return '暂停策略'; case 'resume': return '继续跑策略'; case 'end': return '停止，全部平仓'; case 'halt': return `策略停了：${why}`; case 'split': return `${code} 拆股，${why}。数量和价格已经换算，盈亏不变`;
  }
}
/** 挂单的有效期 */
export const untilText = (o: Pick<PaperOrder, 'until'>, stamp: (t: number) => string) => o.until ? stamp(o.until) : '撤单前有效';
/** 存成文件 */
export function saveFile(name: string, text: string) { const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000); }
/** 品种的名字和小数位。名单里没有的用代码 */
export const namesOf = (instruments: ReadonlyMap<SymbolId, Instrument>): Names => ({ name: s => instruments.get(s)?.code ?? codeOf(s), digits: s => instruments.get(s)?.pricePrecision ?? 2, volume: s => instruments.get(s)?.volumePrecision ?? 8 });
