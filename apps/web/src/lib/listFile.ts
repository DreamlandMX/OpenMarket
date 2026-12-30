import { isUsStock, externalCode, sectionTitle, type SharedList } from '@om/shared';
import { FLAG_COLORS, MAX_LIST_ITEMS, MAX_NOTE, nativeOf, pairId, pairOf, providerOf, type FlagColor, type Flags, type Instrument, type Notes, type SymbolId, type WatchList } from '@om/shared';

/** 导出的格式：一行一个，分组是 ### 开头，后面用制表符隔开颜色和备注 */
export function listText(l: WatchList, flags: Flags, notes: Notes): string {
  return l.items.map(id => id.startsWith('#') ? `###${sectionTitle(id)}` : [externalCode(id), flags[id] ?? '', (notes[id] ?? '').replace(/\s+/g, ' ')].join('\t').trimEnd()).join('\r\n') + '\r\n';
}
/** 换成 TradingView 的写法。股票写它在美国的代码，合约加 .P */
export function foreignCode(i: Instrument | undefined, id: SymbolId): string | undefined {
  const row = externalCode(id); if (row !== id) return row; if (!i || i.legs) return undefined; const native = nativeOf(id).split(':').at(-1)!.toUpperCase(), plain = native.replace(/[/_-]/g, '');
  if (i.kind.startsWith('stock')) return isUsStock(i) ? i.underlying.replace('-', '.') : undefined;
  if (i.id.startsWith('cboe:')) return `CBOE:${native}`; if (i.kind === 'index-perp' || i.kind === 'index' || i.kind === 'fx-perp') return ABROAD[i.underlying.toUpperCase()] ?? undefined; if (i.kind === 'commodity-perp') return ABROAD[i.underlying.toUpperCase()];
  const p = providerOf(id), house = { bitget: 'BITGET', hl: 'HYPERLIQUID', binance: 'BINANCE', binancef: 'BINANCE', okx: 'OKX', coinbase: 'COINBASE', coinbasef: 'COINBASE', bybit: 'BYBIT', mexc: 'MEXC', gate: 'GATE' }[p]; if (!house) return undefined;
  if (i.kind === 'crypto-spot') return `${house}:${plain}`; return p === 'hl' ? `${house}:${plain}USDC.P` : p === 'okx' ? `${house}:${plain.replace(/SWAP$/, '')}.P` : `${house}:${plain}${/USD[TC]?$/.test(plain) ? '' : 'USDT'}.P`;
}
const ABROAD: Record<string, string> = { SP500: 'SP:SPX', SPX: 'SP:SPX', NDX100: 'NASDAQ:NDX', XYZ100: 'NASDAQ:NDX', US30: 'DJ:DJI', US2000: 'TVC:RUT', JP225: 'TVC:NI225', GER40: 'XETR:DAX', UK100: 'TVC:UKX', HSI: 'TVC:HSI', KOSPI: 'KRX:KOSPI', KR200: 'KRX:KOSPI200', DXY: 'TVC:DXY', XAU: 'TVC:GOLD', GOLD: 'TVC:GOLD', XAG: 'TVC:SILVER', SILVER: 'TVC:SILVER', XPT: 'TVC:PLATINUM', PLATINUM: 'TVC:PLATINUM', XPD: 'TVC:PALLADIUM', PALLADIUM: 'TVC:PALLADIUM', CL: 'TVC:USOIL', USOIL: 'TVC:USOIL', BZ: 'TVC:UKOIL', BRENTOIL: 'TVC:UKOIL', NATGAS: 'NYMEX:NG1!', COPPER: 'COMEX:HG1!', EUR: 'FX:EURUSD', GBP: 'FX:GBPUSD', JPY: 'FX:USDJPY' };
export function foreignList(l: WatchList, find: (id: SymbolId) => Instrument | undefined): { text: string; count: number; lost: number } {
  let lost = 0; const seen = new Set<string>(), out = l.items.flatMap(id => { if (id.startsWith('#')) return [`###${sectionTitle(id)}`]; const c = foreignCode(find(id), id); if (!c) { lost++; return []; } if (seen.has(c)) return []; seen.add(c); return [c]; });
  return { text: `${out.join(',')}\r\n`, count: seen.size, lost };
}
export interface Imported { items: SymbolId[]; flags: Flags; notes: Notes; /** 没认出来的 */ unknown: string[]; /** 对到同一个品种，只留一行，合掉了几个 */ same: number; /** 超过一张表能放的行数，没放进去几个 */ over: number }

const HOUSE: Record<string, string> = { BITGET: 'bitget', BINANCE: 'binance', HYPERLIQUID: 'hl', BYBIT: 'bybit', OKX: 'okx', COINBASE: 'coinbase', MEXC: 'mexc', GATE: 'gate' }, RANK: Record<string, number> = { bitget: 0, hl: 1, binance: 2, binancef: 2.5, coinbase: 2.6, okx: 2.8, bybit: 3, coinbasef: 3.5, mexc: 4, gate: 5 };
/** 美股的交易所，和也用美股代码的差价合约商 */
const US = new Set(['NASDAQ', 'NYSE', 'AMEX', 'NYSEARCA', 'ARCA', 'BATS', 'CBOE', 'OTC']), BROKERS = new Set(['CAPITALCOM', 'BLACKBULL', 'PEPPERSTONE', 'VANTAGE', 'EIGHTCAP', 'IG', 'FXCM', 'OANDA', 'FOREXCOM', 'SAXO', 'ICMARKETS']);
/** 同一样东西，别处的叫法和我们有的合约。前面的优先。只放真的是同一个标的的，例如纳斯达克综合指数不是纳指 100，不放 */
const SAME: Record<string, readonly string[]> = Object.fromEntries(([
  ['SPX SPX500 US500 SP500 INX', 'SP500'], ['NDX NAS100 US100 USTEC USTECH100 NDX100', 'NDX100 XYZ100'], ['NI225 NIKKEI225 JP225 JPN225', 'JP225'], ['KOSPI200 KOR200 KR200', 'KR200'], ['HSI HK50', 'HSI'], ['NIFTY NIFTY50', 'NIFTY'], ['DXY USDX USDOLLAR', 'DXY'], ['DJI DJ30 DJ30.F US30 WS30 DOW30 WALLST30', 'US30'], ['RUT RTY US2000 RUSSELL2000 IUX', 'US2000'], ['KOSPI', 'KOSPI'], ['DAX DE40 GER40 GER30 DEU40', 'GER40'], ['UKX UK100 FTSE100', 'UK100'], ['XJO AUS200', 'AUS200'], ['GVZ', 'GVZ'],
  ['GOLD XAU', 'XAU GOLD'], ['SILVER XAG', 'XAG SILVER'], ['PLATINUM XPT', 'XPT PLATINUM'], ['PALLADIUM XPD', 'XPD PALLADIUM'], ['USOIL WTI', 'CL'], ['UKOIL BRENT', 'BZ BRENTOIL'], ['NATGAS', 'NATGAS'], ['COPPER XCU', 'COPPER'],
] as const).flatMap(([names, ours]) => names.split(' ').map(n => [n, ours.split(' ')])));
/** 连续期货，去掉后面的 1! 或 2! */
const FUTURES: Record<string, readonly string[]> = Object.fromEntries(([
  ['ES MES', 'SP500'], ['NQ MNQ', 'NDX100 XYZ100'], ['YM MYM', 'US30'], ['RTY M2K', 'US2000'], ['VX VXM', 'VOLX'], ['FDAX FDXM', 'GER40'], ['NK225 NK225M NKD NIY', 'JP225'], ['K2I MKI', 'KR200'], ['HSI MHI', 'HSI'], ['NIFTY', 'NIFTY'], ['DX', 'DXY'], ['GC MGC', 'XAU GOLD'], ['SI SIL', 'XAG SILVER'], ['PL', 'XPT PLATINUM'], ['PA', 'XPD PALLADIUM'], ['CL MCL', 'CL'], ['BRN BZ', 'BZ BRENTOIL'], ['NG', 'NATGAS'], ['HG MHG', 'COPPER'], ['HO', 'HO'], ['BTC MBT', 'BTC'], ['ETH MET', 'ETH'],
] as const).flatMap(([names, ours]) => names.split(' ').map(n => [n, ours.split(' ')])));
/** 韩国股票的代码是数字 */
const KRX: Record<string, readonly string[]> = { '000660': ['SKHYNIX', 'SKHX'], '005930': ['SAMSUNG', 'SMSN'] };
const isPerp = (i: Instrument) => i.kind.endsWith('-perp');
/** 按顺序找第一个有的合约，几家都有时先用 Bitget */
const pick = (codes: readonly string[], all: readonly Instrument[], ok: (i: Instrument) => boolean) => {
  for (const c of codes) { const [first] = all.filter(i => isPerp(i) && i.code.toUpperCase() === c && ok(i)).sort((a, b) => (RANK[providerOf(a.id)] ?? 9) - (RANK[providerOf(b.id)] ?? 9)); if (first) return first.id; }
};
/** 两个代码相除或相减，例如 COINBASE:BTCUSD/TVC:GOLD */
const PAIR = /^(\w+:[^\s:/*+()-]+)([/-])(\w+:[^\s:/*+()-]+)$/;
/** 别的软件写的代码，例如 NASDAQ:NVDA、BINANCE:BTCUSDT.P、BTCUSD。同一家的优先，找不到就用别家的同一个品种 */
export function findCode(text: string, all: readonly Instrument[]): SymbolId | undefined {
  const two = PAIR.exec(text); if (two) { const a = findCode(two[1]!, all), b = findCode(two[3]!, all), id = a && b && pairId(two[2] === '/' ? 'ratio' : 'spread', a, b); return id && pairOf(id) ? id : undefined; }
  // 更复杂的算式认不了，不能只拿其中一个来充数
  if (/:.*[/*+()-].*:/.test(text)) return;
  const [house, raw] = text.includes(':') ? [text.slice(0, text.indexOf(':')).toUpperCase(), text.slice(text.lastIndexOf(':') + 1)] : ['', text], perp = /\.P$/i.test(raw), want = raw.toUpperCase().replace(/\.P$/, '').replace(/[/\s]/g, '').replace(US.has(house) ? /\./g : /$^/, ''), base = want.replace(/(USDT|USDC|USD)$/, ''); if (!want) return;
  if (house === 'CRYPTOCAP') return all.find(i => i.id === `cap:${want}`)?.id;
  if (want === 'VIX' && !house.startsWith('B')) return all.find(i => i.id === 'cboe:VIX')?.id;
  const next = /^(\w+?)[12]!$/.exec(want); if (want.endsWith('!')) return next ? pick(FUTURES[next[1]!] ?? [], all, () => true) : undefined;
  if (house === 'KRX' && KRX[want]) return pick(KRX[want], all, i => i.kind === 'stock-perp');
  // 加密货币的代码后面都带计价的币。不带的，例如 NYSE:F 和 TVC:SPX，不能认成同名的币
  const own = !house || house in HOUSE && HOUSE[house] !== 'gate' && HOUSE[house] !== 'mexc', coin = own || !US.has(house) && /.(USDT|USDC|USD|BTC|ETH)$/.test(want), stock = own || coin || US.has(house) || BROKERS.has(house);
  const same = !own && !US.has(house) && pick(SAME[want] ?? SAME[want.replace(/USD$/, '')] ?? [], all, i => !i.kind.startsWith('crypto') && i.kind !== 'stock-perp'); if (same) return same;
  const rank = (i: Instrument) => {
    if (i.kind.startsWith('crypto') ? !coin : i.kind === 'stock-perp' && !stock) return 99;
    const native = nativeOf(i.id).split(':').at(-1)!.toUpperCase().replace('/', ''), code = i.code.toUpperCase().replace('/', ''), under = i.underlying.toUpperCase(); if (native !== want && code !== want && under !== want && under !== base) return 99;
    return (HOUSE[house] === providerOf(i.id) ? 0 : 10) + (native === want || code === want ? 0 : under === want ? 2 : 3) + (perp === isPerp(i) || !house ? 0 : 0.5) + (i.kind === 'crypto-perp' && providerOf(i.id) === 'bitget' ? 1.5 : RANK[providerOf(i.id)] ?? 9) / 10 + (i.kind === 'crypto-perp' && !perp && !house && /USD[TC]?$/.test(want) ? 0.5 : 0) + (i.kind === 'crypto-spot' && !/(USDT|USDC|USD)$/.test(code) ? 5 : 0);
  };
  let best: Instrument | undefined, low = 99; for (const i of all) { const r = rank(i); if (r < low) { low = r; best = i; } } return best?.id;
}

/** 认得自己导出的，也认得逗号或换行隔开的代码表 */
export function parseList(text: string, all: readonly Instrument[]): Imported {
  const out: Imported = { items: [], flags: {}, notes: {}, unknown: [], same: 0, over: 0 }, known = new Set(all.map(i => i.id));
  const add = (id: string) => { if (out.items.includes(id)) { if (!id.startsWith('#')) out.same++; return true; } if (out.items.length >= MAX_LIST_ITEMS) { out.over++; return false; } out.items.push(id); return true; };
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const [head = '', color = '', note = ''] = line.split('\t'), tabbed = line.includes('\t');
    for (const one of tabbed ? [head] : line.split(',')) {
      const t = one.trim(); if (!t) continue;
      if (t.startsWith('#')) { const name = [...t.replace(/^#+/, '').replace(/\p{Cf}/gu, '').trim()].slice(0, 20).join(''); if (name) add(`#${name}`); continue; }
      const legs = pairOf(t)?.legs, id = legs ? legs.every(x => known.has(x)) ? t : undefined : known.has(t) ? t : findCode(t, all); if (!id) { out.unknown.push(t); continue; }
      if (!add(id)) continue; if (FLAG_COLORS.includes(color as FlagColor)) out.flags[id] = color as FlagColor; const say = note.trim().slice(0, MAX_NOTE); if (say) out.notes[id] = say;
    }
  }
  return out;
}

export function saveFile(body: BlobPart | Blob, name: string, type = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(body instanceof Blob ? body : new Blob([body], { type })), a = document.createElement('a'); a.href = url; a.download = name.replace(/[\\/:*?"<>|]/g, '-'); a.click(); setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export interface LinkPreview {
  name: string;
  items: string[];
  original: string[];
  sections: number;
  unavailable: number;
}

/** Keep order, including empty sections and collisions after instrument matching. */
export function previewLink(list: SharedList, instruments: readonly Instrument[]): LinkPreview {
  const used = new Set<string>(), matches = new Map<string, string | undefined>();
  let sections = 0, unavailable = 0;
  const items = list.symbols.map((raw, index) => {
    let id: string;
    if (raw.startsWith('###')) {
      sections++;
      id = '#' + raw.slice(3);
      if (id === '#' || id.startsWith('##')) id = '#\u2063' + id.slice(1);
      if (used.has(id) || /\u2063\d+$/.test(id)) id += '\u2063' + index;
    } else {
      if (!matches.has(raw)) matches.set(raw, findCode(raw, instruments));
      const match = matches.get(raw);
      if (!match || used.has(match)) {
        unavailable++;
        id = 'tv-row:' + index + ':' + raw;
      } else id = match;
    }
    used.add(id);
    return id;
  });
  return { name: list.name, items, original: list.symbols, sections, unavailable };
}
