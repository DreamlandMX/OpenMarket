import { APK } from './apk.ts';

/* 手机上的网页只能读允许网页读的网站。这几家不允许，与其说“暂时连不上”，不如直接说清楚 */
const SHUT = ['query1.finance.yahoo.com', 'home.treasury.gov', 'www.mof.go.jp', 'www.nyse.com', 'www.tradingview.com', 'www.federalreserve.gov', 'apps.bea.gov', 'www.census.gov', 'nfs.faireconomy.media', 'fred.stlouisfed.org', 'alfred.stlouisfed.org'];
export const shut = (url: string) => { const { hostname, pathname } = new URL(url); return SHUT.includes(hostname) || hostname === 'data.sec.gov' && pathname.startsWith('/api/xbrl/'); };
/** 安卓软件里由外壳去取，没有这些限制 */
let through: typeof fetch | undefined; export const goThrough = (f: typeof fetch) => { through = f; };
/** 只有安卓软件里才读得到的行情来源 */
export const nativeOnly = (url: string) => /^https:\/\/(contract\.mexc\.com|api\.coinbase\.com|cdn\.cboe\.com)\//.test(url);
/** 给这些功能用的 fetch。不去试注定不行的，免得等很久 */
export const outsideFetch: typeof fetch = async (input, init) => { if (through) return through(input, init); const url = String(input instanceof Request ? input.url : input); if (shut(url)) throw new Error('这个网站不让手机网页读取'); return fetch(input, init); };
const PC = '。和电脑同步以后，由电脑取好送过来，这里就能看', MINE = `${PC}。只送自选里的`;
/** 哪些请求失败是因为上面这个原因，换成说得清楚的话 */
export function plainer(method: string, url: string, status: number): string | undefined {
  if (status !== 502) return undefined; const { pathname, searchParams } = new URL(url, 'http://localhost'), key = `${method} ${pathname}`;
  // OKX 有时把安卓软件里的请求当成机器人，要求先验证，读到的只是“Failed to fetch”
  if (APK) return key === 'GET /api/candles' && searchParams.get('symbol')?.startsWith('okx:') ? 'OKX 没有回应安卓软件。过一会再试，或者换别家的同一个品种' : undefined;
  if (key === 'GET /api/company') return `每股收益和利润表来自美国证监会，它不让手机网页读取${MINE}`; if (key === 'GET /api/payouts') return `分红和拆股来自雅虎，它不让手机网页读取${MINE}`; if (key === 'GET /api/ipos') return `新股日历来自纽交所，它不让手机网页读取${PC}`;
  if (key === 'POST /api/import/tradingview') return 'TradingView 不让手机网页读取。请在 TradingView 里导出成文件，再从文件导入';
  if (key === 'GET /api/yields' && searchParams.get('area') !== 'eu') return `${searchParams.get('area') === 'jp' ? '日本财务省' : '美国财政部'}不让手机网页读取${PC}。欧元区的现在就可以看`;
  return undefined;
}
