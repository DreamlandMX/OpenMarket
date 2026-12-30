/** 分红和拆股。day 是除息日或拆股生效那天，amount 是每股多少美元，按后来的拆股折算过 */
export interface Payouts { dividends: { day: string; amount: number }[]; splits: { day: string; /** 一股变几股，b 股合成 a 股时 a 比 b 小 */ a: number; b: number }[] }

/** 1 一般，2 比较重要，3 重要 */
export type Impact = 1 | 2 | 3;
export const IMPACTS: Record<Impact, string> = { 3: '重要', 2: '比较重要', 1: '一般' };
export interface EconEvent { id: string; time: number; name: string; impact: Impact; /** 货币代码，代表国家或地区 */ country: string; /** 拆开的几个数，和市场预测、上次的值 */ parts?: { name: string; forecast: string; previous: string; /** 公布出来的值 */ actual?: string; /** 上一期的数这次改成了多少 */ revised?: string }[]; /** 过了时间还没有实际值的原因：正在取、来源还没更新、没有免费来源、没有取到 */ actual?: 'load' | 'wait' | 'none' | 'failed' }
export const COUNTRIES: Record<string, string> = { USD: '美国', EUR: '欧元区', CNY: '中国', JPY: '日本', GBP: '英国', CAD: '加拿大', AUD: '澳大利亚', NZD: '新西兰', CHF: '瑞士' };
/** failed 是这次没取到的来源 */
export interface EconPage { events: EconEvent[]; failed: string[]; /** 还没取过，正在取 */ loading: boolean }
/** 事件开始前提醒。minutes 是提前几分钟，impact 是至少多重要 */
export interface EconRemind { on: boolean; minutes: number; impact: Impact; /** 只管美国的 */ us: boolean; /** 也发到邮箱、手机这些地方 */ away: boolean; /** 自选里的公司，预计公布财报的前一天提醒 */ earn?: boolean }
export const REMIND_MINUTES = [5, 15, 30, 60] as const, USUAL_REMIND: EconRemind = { on: false, minutes: 15, impact: 3, us: true, away: false };
export function isEconRemind(v: unknown): v is EconRemind { const r = v as EconRemind; return !!r && typeof r === 'object' && typeof r.on === 'boolean' && typeof r.us === 'boolean' && typeof r.away === 'boolean' && (r.earn === undefined || typeof r.earn === 'boolean') && (REMIND_MINUTES as readonly number[]).includes(r.minutes) && [1, 2, 3].includes(r.impact); }

/** 下一次分红。last 是最近一次已经确认的除息日，next 是按以前的规律推算的 */
export interface Dividend { last: { day: string; amount: number }; next?: { day: string; amount: number }; /** 一年几次 */ times: number }
/** 去年同一次往后推 52 周，星期几不变。很久没分红的推不出来 */
export function dividendDates(all: Payouts['dividends'], now: number): Dividend | null {
  const last = all.at(-1), DAY = 864e5; if (!last || now - Date.parse(last.day) > 400 * DAY) return null; const from = Date.parse(last.day), year = all.filter(d => Date.parse(d.day) > from - 350 * DAY), times = year.length >= 10 ? 12 : year.length >= 3 ? 4 : year.length === 2 ? 2 : 1, gap = 365 / times, today = Math.floor(now / DAY) * DAY;
  // 上一次离现在太久，多半已经停了
  if (now - from > gap * 1.4 * DAY) return { last, times };
  const guess = all.map(d => Date.parse(d.day) + 364 * DAY).find(t => t > from + gap * 0.6 * DAY && t < from + gap * 1.5 * DAY) ?? from + Math.round(gap / 7) * 7 * DAY; return { last, times, ...(guess >= today && { next: { day: new Date(guess).toISOString().slice(0, 10), amount: last.amount } }) };
}
/** 一家要上市的公司 */
export interface Ipo { name: string; code: string; exchange: string; industry: string; /** 定价区间或者定好的价，美元 */ price: string; shares: number; /** 筹多少美元 */ raise: number; status: IpoStatus; /** 预计哪天，原文 */ expected: string; /** 定价、提交文件那天 */ day: string }
export type IpoStatus = 'filed' | 'expected' | 'priced' | 'postponed' | 'withdrawn';
export const IPO_STATUS: Record<IpoStatus, string> = { expected: '等定价', priced: '已定价', filed: '已申请', postponed: '推迟', withdrawn: '撤回' };

/** 能看哪些国家的国债 */
export const YIELD_AREAS = { us: '美国', eu: '欧元区', jp: '日本' } as const;
export type YieldArea = keyof typeof YIELD_AREAS;
export const isYieldArea = (v: unknown): v is YieldArea => typeof v === 'string' && Object.hasOwn(YIELD_AREAS, v);
/** 每个地方最早有哪一年的 */
export const YIELD_FROM: Record<YieldArea, number> = { us: 1990, eu: 2005, jp: 1975 };
/** 美国国债收益率。y 和 TERMS 一一对应，那天没有的是 null */
export interface YieldDay { day: string; y: (number | null)[] }
export const TERMS = ['1 Mo', '3 Mo', '6 Mo', '1 Yr', '2 Yr', '3 Yr', '5 Yr', '7 Yr', '10 Yr', '20 Yr', '30 Yr'] as const;

/** 一张期权。看涨是 C，看跌是 P。价格已经换成美元 */
export interface OptionQuote { expiry: string; strike: number; type: 'C' | 'P'; bid?: number; ask?: number; mark: number; /** 隐含波动率，百分之几 */ iv: number; /** 持仓量和 24 小时成交量，单位是币 */ oi: number; volume: number }
export interface OptionBoard { /** 标的现价 */ spot: number; at: number; list: OptionQuote[] }
export const OPTION_COINS = ['BTC', 'ETH'] as const;
export type OptionCoin = typeof OPTION_COINS[number];
export const isOptionCoin = (v: unknown): v is OptionCoin => (OPTION_COINS as readonly unknown[]).includes(v);
