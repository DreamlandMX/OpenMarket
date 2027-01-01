import { assetKey, isUsStock, providersOf, sameAsset, wordsOf, type Instrument, type InstrumentKind } from '@om/shared';

/** 搜索里的分类：是什么、怎么交易、从哪来、哪种交易所 */
export type Cat = 'stock' | 'index' | 'commodity' | 'fx' | 'crypto';
export type Form = 'spot' | 'perp' | 'future' | 'index' | 'share';
export type Venue = 'cex' | 'dex';
export const CATS: [Cat, string][] = [['stock', '股票'], ['index', '指数'], ['commodity', '商品'], ['fx', '外汇'], ['crypto', '加密货币']];
export const FORMS: [Form, string][] = [['spot', '现货'], ['perp', '永续合约'], ['future', '期货'], ['index', '指数本身'], ['share', '市值']];
export const VENUES: [Venue, string, string][] = [['cex', '中心化交易所', 'Binance、Bitget 这类公司经营的'], ['dex', '链上交易所', 'Hyperliquid，成交记在链上']];
/** 来源的先后 */
export const SOURCES = ['binance', 'binancef', 'coinbase', 'coinbasef', 'okx', 'bybit', 'bitget', 'hl', 'mexc', 'gate', 'kraken', 'gemini', 'htx', 'deribit', 'cboe', 'us', 'cme', 'oanda'];

const CAT: Partial<Record<InstrumentKind, Cat>> = { stock: 'stock', index: 'index', 'stock-perp': 'stock', 'index-perp': 'index', 'commodity-perp': 'commodity', 'fx-perp': 'fx' };
export const catOf = (i: Pick<Instrument, 'kind' | 'cat'>): Cat => CAT[i.kind] ?? i.cat ?? (i.kind === 'future' ? 'index' : 'crypto');
export const formOf = (i: Pick<Instrument, 'kind'>): Form => i.kind === 'share' || i.kind === 'index' || i.kind === 'future' ? i.kind : i.kind.endsWith('-perp') ? 'perp' : 'spot';
const venueOf = (source: string): Venue => source === 'hl' ? 'dex' : 'cex';

export interface Chosen { cat?: Cat | undefined; form?: Form | undefined; source?: string | undefined; venue?: Venue | undefined }
export type Dim = keyof Chosen;
const TEST: { [D in Dim]: (i: Instrument, v: string) => boolean } = {
  cat: (i, v) => catOf(i) === v, form: (i, v) => formOf(i) === v, source: (i, v) => providersOf(i.id).includes(v), venue: (i, v) => providersOf(i.id).some(p => venueOf(p) === v),
};
const DIMS = Object.keys(TEST) as Dim[];
export const fits = (i: Instrument, p: Chosen, but?: Dim) => DIMS.every(d => d === but || p[d] === undefined || TEST[d](i, p[d]));
/** 别的条件不变，这一项选了它能剩几个 */
export const countOf = (all: readonly Instrument[], p: Chosen, dim: Dim, value: string) => all.reduce((n, i) => n + (fits(i, p, dim) && TEST[dim](i, value) ? 1 : 0), 0);

/** 搜索时常用的俗称。DOW 同时也是一只股票，所以不放进各家通用的对照表 */
const WORD: Record<string, string> = { DOW: 'US30', 'DOW JONES': 'US30', 道指: 'US30', 纳指: 'NDX100', NASDAQ: 'NDX100', RUSSELL: 'US2000', FEAR: 'VIX' };
/** 繁体字换成简体，只收名字里会用到的 */
const TRAD = Object.fromEntries([...'蘋苹 亞亚 馬马 遜逊 軟软 臺台 積积 電电 騰腾 訊讯 達达 偉伟 黃黄 銀银 幣币 狗狗 納纳 斯斯 達达 標标 瓊琼 恆恒 國国 債债 應应 聯联 發发 創创 諾诺 貝贝 爾尔 為为 華华 寶宝 滙汇 匯汇 豐丰 雲云 陽阳 藥药 業业 產产 飛飞 歐欧 韓韩 證证 銅铜 鋁铝 鉑铂 鈀钯 鎳镍 鋅锌 氣气 遊游 戲戏 驛驿 場场 遠远 東东 優优 萬万 網网 飛飞 羅罗 輝辉 頭头 時时 寧宁 濱滨 蓋盖 對对 車车 鐵铁 鴻鸿 蔚蔚 來来 嗶哔 哩哩 資资 數数 維维 紐纽 約约 書书 臉脸 礦矿 鋼钢 機机 長长 開开 關关 門门 園园 專专 稱称 購购 買买 賣卖 紅红 綠绿 藍蓝 線线 級级 經经 濟济'].join('').split(' ').map(x => [x[0]!, x[1]!]));
/** 搜的字统一写法：全角变半角，繁体变简体，去掉 $ # 和 .us 这类尾巴，“苹果公司”“特斯拉股票”只留名字 */
export function plainQuery(q: string): string {
  const s = q.normalize('NFKC').trim().toLowerCase().replace(/[\u4e00-\u9fff]/g, c => TRAD[c] ?? c).replace(/^[$#＃]+(?=\S)/, '').replace(/\.(us|o|n|nyse|nasdaq)$/, '').replace(/^([a-z]+)\.([ab])$/, '$1$2').replace(/^(nasdaq|nyse|binance|bitget|okx|bybit|amex|tvc|coinbase):/, '');
  return s.replace(/(?<=.{2})(公司|股票|股份|集团|股价|价格|行情|合约|永续|走势|走势图|实时|k线)$/, '');
}
/** btc-usd、btcusdt.p、xauusd 这种带计价货币的写法，前面那一半是什么 */
export const beforeDollar = (q: string): string | undefined => /^([a-z0-9]{1,12}?)[-_:]?(?:usdt|usdc|usd)(?:\.p|-perp|-swap|perp)?$/.exec(q)?.[1];
/** 按大类找的词 */
const isEtf = (i: Instrument) => /ETF/.test(i.name), US: (i: Instrument) => boolean = i => isUsStock(i);
const TOPICS: Record<string, (i: Instrument) => boolean> = { 美股: US, 股票: i => catOf(i) === 'stock', 美国股票: US, 指数: i => catOf(i) === 'index', 大盘: i => catOf(i) === 'index', 商品: i => catOf(i) === 'commodity', 期货: i => catOf(i) === 'commodity', 大宗商品: i => catOf(i) === 'commodity', 贵金属: i => /^(XAU|XAG|XPT|XPD)$/.test(sameAsset(i.underlying)), 外汇: i => catOf(i) === 'fx', 汇率: i => catOf(i) === 'fx', etf: isEtf, 基金: isEtf, 加密货币: i => catOf(i) === 'crypto' && formOf(i) !== 'share', 虚拟货币: i => catOf(i) === 'crypto' && formOf(i) !== 'share', 数字货币: i => catOf(i) === 'crypto' && formOf(i) !== 'share', 币圈: i => catOf(i) === 'crypto' && formOf(i) !== 'share' };
export const topicOf = (q: string) => TOPICS[q];
/** 软件里没有的一整类。搜的是它们时说清楚，不只写没有找到 */
export function absent(q: string): string | undefined {
  if (/^(sh|sz|bj)?\d{6}(\.(sh|sz|ss|bj))?$/.test(q) || /^(a股|上证|上证指数|深证|深证成指|创业板|创业板指|科创50|科创板|沪深300|中证500|沪指|北证50)$/.test(q)) return '这里没有 A 股和国内指数的行情，只有少数公司有用美元计价的合约，例如贵州茅台、宁德时代，直接搜名字能找到。';
  if (/^(hk)?\d{4,5}(\.hk)?$/.test(q) || /^(港股|恒生科技|恒生科技指数)$/.test(q)) return '这里没有港股本身的行情。腾讯、小米、美团这些有用美元计价的合约，直接搜名字能找到。';
  if (/^(期权|股票期权)$/.test(q)) return '期权不在这里搜。右边栏“更多”里有比特币和以太坊的期权链。';
  return undefined;
}
/** 差几个字。相邻两个字换了位置也只算一次 */
export function apart(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1; let two: number[] = [], one = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const row = [i]; for (let j = 1; j <= b.length; j++) { const same = a[i - 1] === b[j - 1]; row[j] = Math.min(one[j]! + 1, row[j - 1]! + 1, one[j - 1]! + +!same); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j]!, two[j - 2]! + 1); } two = one; one = row; }
  return one[b.length]!;
}
/** 没搜到时，看是不是打错了一两个字。返回像的那几个，最像的在前 */
export function meant(q: string, all: readonly Instrument[], limit = 5): Instrument[] {
  const han = /[\u4e00-\u9fff]/.test(q); if (q.length < (han ? 3 : 4)) return []; const most = q.length >= 7 && !han ? 2 : 1, best = new Map<string, { i: Instrument; n: number }>();
  for (const i of all) { const n = Math.min(...[i.underlying.toLowerCase(), i.name.toLowerCase(), ...wordsOf(i)].filter(w => w.length >= 3).map(w => apart(q, w, most))); if (n > most) continue; const key = assetKey(i), had = best.get(key); if (!had) best.set(key, { i, n }); }
  return [...best.values()].sort((a, b) => a.n - b.n || +(catOf(a.i) === 'crypto') - +(catOf(b.i) === 'crypto')).slice(0, limit).map(x => x.i);
}
/** 输的是另一家的叫法，例如输 gold 也能找到 XAU */
export const alike = (i: Instrument, q: string) => { const typed = q.trim().toUpperCase(), word = WORD[typed] ?? typed; return catOf(i) !== 'crypto' && i.underlying !== typed && sameAsset(i.underlying) === sameAsset(word); };
export interface Group { key: string; /** 最合适的一个 */ head: Instrument; /** 别家的，和别的计价货币的 */ rest: Instrument[] }
/** 同一个标的、同一种交易方式的归到一起，排在最前面的那个当代表 */
export function groupsOf(list: readonly Instrument[]): Group[] {
  const all = new Map<string, Group>();
  for (const i of list) { const key = i.kind === 'share' ? i.id : `${catOf(i)} ${formOf(i)} ${assetKey(i)}`, g = all.get(key); if (g) g.rest.push(i); else all.set(key, { key, head: i, rest: [] }); }
  return [...all.values()];
}
