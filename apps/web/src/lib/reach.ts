import { createContext, useContext } from 'react';
import { providersOf, type Instrument, type SymbolId } from '@om/shared';
import { DESK } from './desk.ts';
import { PROVIDER_LABEL } from './labels.ts';

/** 已经拿到品种名单的几家行情网站。null 是一家都没有 */
export const Reach = createContext<ReadonlySet<string> | null>(null);
export const reachOf = (all: readonly Instrument[]): ReadonlySet<string> => new Set(all.flatMap(i => i.legs ? [] : providersOf(i.id)));
/** 这个品种是因为哪家网站没连上才没有的。空的是连上了，那就是真的没有 */
export const lackOf = (id: SymbolId, have: ReadonlySet<string>): string => { const p = providersOf(id).find(p => !have.has(p)); return p ? PROVIDER_LABEL[p] ?? p : ''; };
/** 图的位置写哪家没连上。空的是一家都没连上：VIX 是软件自带的，不算 */
export const missingOf = (id: SymbolId, have: ReadonlySet<string> | null): string => have && [...have].some(p => p !== 'cboe') ? lackOf(id, have) : '';
const NONE: ReadonlySet<string> = new Set();
/** 美股正股要填密钥才有，不是连不上 */
export const needsKey = (id: SymbolId) => /^(us|cme|oanda):/.test(id);
/** 只有电脑上有的几家 */
const deskOnly = (id: SymbolId) => /^(kraken|gemini|htx|deribit):/.test(id);
export function useGone(id: SymbolId): string { const lack = lackOf(id, useContext(Reach) ?? NONE); return lack && needsKey(id) ? DESK ? '要先在设置的“数据密钥”里填密钥' : '要先把电脑上的数据密钥同步过来' : lack && deskOnly(id) && !DESK ? '这个品种目前只能在电脑上看' : lack ? `连不上 ${lack}，正在重试` : '已下架或暂时不可用'; }
