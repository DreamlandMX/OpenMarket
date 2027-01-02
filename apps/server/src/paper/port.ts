import type { PaperAccount, PaperBook, PaperFill, PaperLog, PaperPast, PaperReply, PaperRequest, PaperTrade, SymbolId } from '@om/shared';

/** 现在能不能做、按什么价。页面上看到的价和成交用的是同一个来源 */
export type PaperQuote = { bad: string } | { price: number; /** 正股休市，要等开盘 */ wait: boolean };
/** 页面和接口看到的样子。电脑上是柜台自己，手机上是电脑的那份加上排着队的指令 */
export interface PaperPort {
  book(): PaperBook; fills(account: string, limit: number, before?: number): PaperFill[]; curve(account: string): [number, number][]; past(account: string, limit: number, before?: number): PaperPast[]; logs(account: string, limit: number, before?: number): PaperLog[];
  /** 所有账户平完的交易，包括重置以前的和收起来的 */ trades(): Deals; /** 收起来的账户，手机上没有 */ away(): PaperAccount[];
  quote(symbol: SymbolId): Promise<PaperQuote>;
  /** waiting 是还没有结果 */ request(r: PaperRequest): Promise<PaperReply | { id: string; waiting: true }>; thaw?(): void; onChange(f: () => void): () => void;
}

/** names 是每个账户（重置前后算一个）叫什么 */
export interface Deals { trades: PaperTrade[]; names: Record<string, string> }

/** 同步时归模拟交易管的几种：账户、成交、委托和日志、平完的交易、回执归电脑，指令归发出去的那台 */
export const PAPER_KINDS = ['pacc', 'pfil', 'plog', 'ptrd', 'prep', 'preq'] as const;
export const isPaperKey = (key: string) => (PAPER_KINDS as readonly string[]).includes(key.slice(0, key.indexOf(':')));
/** 急的排在前面，次数快用完时也照送 */
export const paperRank = (key: string) => key.startsWith('preq:') || key.startsWith('prep:') ? 0 : 1;
export interface PaperSync {
  /** 这台写的全部内容 */ mine(): ReadonlyMap<string, string>; /** 只有自己写的，自己没有了才算删掉 */ owns(key: string): boolean;
  /** 收到了。自己写的也会给，用来发现账本比别处的旧 */ take(key: string, value: string | null): void; /** 送到中转了 */ sent?(key: string): void; /** 断开了同步 */ clear?(): void;
}
/** 第几个位置。后面 5 个只给平仓、撤单、暂停用 */
export const SLOTS = 20, URGENT = 5;
export interface Asked { to: string; req: PaperRequest }
export interface Answered { id: string; reply: PaperReply }
export interface Block { from: number; fills: PaperFill[] }
export interface NoteBlock { from: number; past: PaperPast[]; logs: PaperLog[] }
/** name 只有收起来的账户才写，别的看账户自己的 */
export interface DealBlock { root: string; name?: string; from: number; trades: PaperTrade[] }
/** 手机看到的账户：不带脚本的代码和参数。does 是电脑会做到哪一代的指令 */
export interface Shot { at: number; does?: number; account: PaperBook['accounts'][number] }
