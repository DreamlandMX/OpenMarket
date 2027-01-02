import type { AlertEvent } from './alerts.ts';
import type { Book, DepthView, Trade } from './book.ts';

/** 例："hl:BTC"、"hl:xyz:NVDA"、"binance:BTCUSDT" */
export type SymbolId = string;

/** index 是指数本身，不能交易，只有日线 */
export type InstrumentKind = 'stock' | 'index' | 'stock-perp' | 'crypto-spot' | 'crypto-perp' | 'commodity-perp' | 'index-perp' | 'fx-perp' | /* 交易所的期货 */ 'future' | /* 外汇券商的报价，也有贵金属和指数 */ 'otc' | 'ratio' | 'spread' | 'calc' | 'share';

export interface Instrument {
  id: SymbolId;
  /** 界面上显示的代码，例如 NVDA、BTC/USDT */
  code: string;
  name: string;
  kind: InstrumentKind;
  /** 期货和外汇券商的报价：跟踪的是什么 */
  cat?: 'index' | 'commodity' | 'fx' | 'crypto';
  /** 把同一标的的股票、合约和现货关联起来 */
  underlying: string;
  priceTick: number;
  pricePrecision: number;
  volumePrecision: number;
  session: '24x7' | 'us-equity';
  /** 不是在美国上市的股票，不按美股的时间 */
  abroad?: true;
  /** 图和现价用的是标记价，不是成交价 */
  marked?: true;
  /** 只有合成的品种有：比值、价差和算式用到的几个 */
  legs?: [Instrument, ...Instrument[]];
}

/** time 是开盘时间，UTC 毫秒 */
export interface Candle { time: number; open: number; high: number; low: number; close: number; volume: number }

export interface Quote {
  last: number;
  /** 24 小时前的价格 */
  prev: number;
  /** 24 小时成交额，按计价货币 */
  turnover: number;
  high?: number;
  low?: number;
  /** 标记价格 */
  mark?: number;
  oracle?: number;
  funding?: number;
  /** 资金费率多少小时结算一次 */
  fundingHours?: number;
  openInterest?: number;
  /** 正股用的是哪家的数据 */
  via?: KeyId;
}

/** 全部品种的行情，筛选器用。failed 是这次没取到、给的是上次的或者没有 */
export interface QuoteBoard { quotes: Record<SymbolId, Quote>; failed: string[]; /** 什么时候取的 */ at: number }

/** live 正常；stale 连接还在但很久没有数据；offline 已断开，正在重连 */
export type FeedStatus = 'live' | 'stale' | 'offline';

export interface HistoryPage { candles: Candle[]; hasMore: boolean; /** 正股用的是哪家的数据 */ via?: KeyId; /** 每家都用不了，给的是存着的。写着为什么 */ halted?: string }

export type ClientMessage =
  | { op: 'sub' | 'unsub'; channel: 'quote'; symbol: SymbolId }
  | { op: 'sub' | 'unsub'; channel: 'candle'; symbol: SymbolId; interval: string }
  /** step 是合并到多大的价格 */
  | { op: 'sub' | 'unsub'; channel: 'book'; symbol: SymbolId; step: number }
  | { op: 'sub' | 'unsub'; channel: 'depth'; symbol: SymbolId; range: number }
  | { op: 'sub' | 'unsub'; channel: 'trades'; symbol: SymbolId };

/** 要自己填密钥的几家。次序就是股票先用哪家：前面的用满了换后面的 */
export type KeyId = 'alpaca' | 'twelve' | 'massive' | 'fmp' | 'alpha' | 'oanda';
/** pace 是多久更新一次：now 一直在更新，minute 大约一分钟一次，close 收盘后才更新。two 是密钥有两串 */
export const KEY_HOUSES: { id: KeyId; name: string; stock: boolean; pace: 'now' | 'minute' | 'close'; two?: true }[] = [
  { id: 'alpaca', name: 'Alpaca', stock: true, pace: 'now', two: true }, { id: 'twelve', name: 'Twelve Data', stock: true, pace: 'minute' }, { id: 'massive', name: 'Massive', stock: true, pace: 'close' },
  { id: 'fmp', name: 'Financial Modeling Prep', stock: true, pace: 'close' }, { id: 'alpha', name: 'Alpha Vantage', stock: true, pace: 'close' }, { id: 'oanda', name: 'OANDA', stock: false, pace: 'now' }];
export const houseOf = (id: string | undefined) => KEY_HOUSES.find(h => h.id === id);
/** 一家的密钥填了没有、用了多少次。密钥本身不在里面 */
export interface KeyState { id: KeyId; on: boolean; /** 今天用了几次 */ used: number; /** 每分钟能问几次 */ minute: number; /** 每天能问几次。不限的没有 */ daily?: number; /** 什么时候重新算 */ resets: number; /** 现在用不了：密钥不对、这一分钟用满、今天用满、连不上 */ stuck?: 'key' | 'none' | 'minute' | 'day' | 'down'; /** 到什么时候 */ until?: number }
export interface KeyBoard { keys: KeyState[]; /** 自己选的先用哪家 */ first?: KeyId; /** 股票现在用的是哪家 */ using?: KeyId; /** 密钥加密同步到手机 */ share?: boolean; /** 这台开着同步 */ synced?: boolean }

export const SHARED = ['page', 'drawings', 'scripts', 'watchlists', 'flags', 'notes', 'templates', 'outside', 'econ-remind', 'instruments', 'update', 'sync', 'me', 'paper', 'journal', 'all'] as const;
export type Shared = typeof SHARED[number];
export type ServerMessage =
  /** book 是 null 表示正在重新同步 */
  | { type: 'book'; symbol: SymbolId; step: number; book: Book | null }
  /** 从旧到新。reset 表示这是完整的列表，要替换原来的 */
  | { type: 'depth'; symbol: SymbolId; range: number; depth: DepthView | null }
  | { type: 'trades'; symbol: SymbolId; trades: Trade[]; reset?: boolean }
  | { type: 'candle'; symbol: SymbolId; interval: string; candle: Candle }
  | { type: 'quote'; symbol: SymbolId; quote: Quote }
  | { type: 'status'; provider: string; status: FeedStatus }
  /** 数据源重连成功，客户端要补齐断线期间的 K 线 */
  | { type: 'resync'; provider: string }
  /** 真实时间比这台电脑多多少毫秒，负数是电脑快了。准的时候是 0 */
  | { type: 'clock'; off: number }
  /** 提醒有增减或变化，客户端重新取一次 */
  | { type: 'alerts' }
  /** 别的窗口改了存着的东西，要重新取。all 是换回了备份 */
  | { type: 'changed'; what: Shared; symbol?: SymbolId }
  | { type: 'alert'; event: AlertEvent }
  | { type: 'error'; message: string };

export const providerOf = (id: SymbolId) => id.slice(0, id.indexOf(':'));
export const nativeOf = (id: SymbolId) => id.slice(id.indexOf(':') + 1);
