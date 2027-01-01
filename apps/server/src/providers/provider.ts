import type { FetchOpts } from './http.ts';
import type { PointPage, Book, Candle, FeedStatus, Instrument, Interval, KeyId, Quote, Range, Trade } from '@om/shared';

export type Unsubscribe = () => void;

export interface MarketProvider {
  id: string;
  /** INTERVALS 里它不提供或对齐方式不对的，由我们用小周期合成 */
  missing?: readonly Interval[];
  listInstruments(): Promise<Instrument[]>;
  /** 只用来补缺的：别家已经有同一个标的时，这个品种不显示 */
  fills?(i: Instrument): boolean;
  /** 打开页面时不用等它，品种列表到了会通知页面 */
  late?: boolean;
  /** 它的品种最后留下了哪些 */
  keep?(symbols: readonly string[]): void;
  /** 有的国家和地区不开放。取不到是正常的，不用一直重试 */
  regional?: boolean;
  /** 还没连上，因为没人在看 */
  readonly idle?: boolean;
  /** 开盘时间在 [from, to) 内的 K 线，升序。from 早于可用历史时返回能拿到的部分。 */
  getCandles(symbol: string, interval: Interval, range: Range, opts?: FetchOpts): Promise<Candle[]>;
  /** 休市时没有 K 线，一段时间里的根数比算出来的少得多 */
  sparse?: boolean;
  /** 问一次就算一次的数据源：把多拿到的也给出来存下。from 是从哪里开始是完整的，可以比要的更早 */
  deep?(symbol: string, interval: Interval, range: Range, opts?: FetchOpts): Promise<{ bars: Candle[]; from: number }>;
  /** 背后有好几家、会自动换的：现在这个周期用哪家。key 接在编号后面分开存，没有能用的返回 undefined */
  via?(symbol: string, interval: Interval): { id: KeyId; key: string } | undefined;
  /** 全部几家，先用的在前 */
  vias?(): { id: KeyId; key: string }[];
  /** 都用不了是为什么 */
  why?(symbol: string, interval: Interval): string;
  /** 数据源最早还能提供的开盘时间 */
  earliest(interval: Interval, now: number, symbol: string): number;
  subscribeCandle(symbol: string, interval: Interval, on: (c: Candle) => void): Unsubscribe;
  subscribeQuote(symbol: string, on: (q: Quote) => void): Unsubscribe;
  /** 一次取回全部品种的行情 */
  allQuotes?(): Promise<[symbol: string, quote: Quote][]>;
  /** 盘口由交易所按 step 合并。没有时给的是原始档位，由我们合并 */
  mergesBook?: boolean;
  /** mergesBook 时，要看到 range 这么远得合并多大的价格 */
  depthStep?(symbol: string, range: number): number;
  /** null 表示数据对不上，正在重新取。给出的数组之后会被改动，要马上用完 */
  subscribeBook(symbol: string, step: number, on: (b: Book | null) => void): Unsubscribe;
  /** 从旧到新 */
  subscribeTrades(symbol: string, on: (t: Trade[]) => void): Unsubscribe;
  /** 最近一批成交，从旧到新。订阅时自己会给的数据源返回空的 */
  recentTrades(symbol: string): Promise<Trade[]>;
  /** 比 before 更早的一页真实成交，从旧到新；不给就是最近的一页。没有历史成交的数据源不提供 */
  tradesBefore?(symbol: string, before?: string, opts?: FetchOpts): Promise<Trade[]>;
  /** 资金费率的历史，早于 to 的一页，换算成每 8 小时百分之几。没有的数据源不提供 */
  funding?(symbol: string, to?: number, opts?: FetchOpts): Promise<PointPage>;
  status(): FeedStatus;
  onStatus(on: (s: FeedStatus) => void): void;
  onResync(on: () => void): void;
  start(): void;
  stop(): void;
}
