import { FLAG_COLORS, MAX_LIST_ITEMS, MAX_NOTE, nativeOf, pairOf, providerOf, type FlagColor, type Flags, type Instrument, type Notes, type SymbolId, type WatchList } from '@om/shared';

/** 导出的格式：一行一个，分组是 ### 开头，后面用制表符隔开颜色和备注 */
export function listText(l: WatchList, flags: Flags, notes: Notes): string {
  return l.items.map(id => id.startsWith('#') ? `###${id.slice(1)}` : [id, flags[id] ?? '', (notes[id] ?? '').replace(/\s+/g, ' ')].join('\t').trimEnd()).join('\r\n') + '\r\n';
}
export interface Imported { items: SymbolId[]; flags: Flags; notes: Notes; /** 没认出来的 */ unknown: string[]; /** 超过一张表能放的行数，没放进去几个 */ over: number }

const HOUSE: Record<string, string> = { BITGET: 'bitget', BINANCE: 'binance', HYPERLIQUID: 'hl' }, RANK: Record<string, number> = { bitget: 0, hl: 1, binance: 2 };
/** 别的软件写的代码，例如 NASDAQ:NVDA、BINANCE:BTCUSDT.P、BTCUSD。同一家的优先，找不到就用别家的同一个品种 */
export function findCode(text: string, all: readonly Instrument[]): SymbolId | undefined {
  const [house, raw] = text.includes(':') ? [text.slice(0, text.indexOf(':')).toUpperCase(), text.slice(text.lastIndexOf(':') + 1)] : ['', text], perp = /\.P$/i.test(raw), want = raw.toUpperCase().replace(/\.P$/, '').replace(/[/\s]/g, ''), base = want.replace(/(USDT|USDC|USD)$/, ''); if (!want) return;
  const rank = (i: Instrument) => {
    const native = nativeOf(i.id).split(':').at(-1)!.toUpperCase().replace('/', ''), code = i.code.toUpperCase().replace('/', ''), under = i.underlying.toUpperCase(); if (native !== want && code !== want && under !== want && under !== base) return 99;
    return (HOUSE[house] === providerOf(i.id) ? 0 : 10) + (native === want || code === want ? 0 : under === want ? 2 : 3) + (perp === i.kind.endsWith('-perp') || !house ? 0 : 0.5) + RANK[providerOf(i.id)]! / 10 + (i.kind === 'crypto-spot' && !/(USDT|USDC|USD)$/.test(code) ? 5 : 0);
  };
  let best: Instrument | undefined, low = 99; for (const i of all) { const r = rank(i); if (r < low) { low = r; best = i; } } return best?.id;
}

/** 认得自己导出的，也认得逗号或换行隔开的代码表 */
export function parseList(text: string, all: readonly Instrument[]): Imported {
  const out: Imported = { items: [], flags: {}, notes: {}, unknown: [], over: 0 }, known = new Set(all.map(i => i.id));
  const add = (id: string) => { if (out.items.includes(id)) return true; if (out.items.length >= MAX_LIST_ITEMS) { out.over++; return false; } out.items.push(id); return true; };
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const [head = '', color = '', note = ''] = line.split('\t'), tabbed = line.includes('\t');
    for (const one of tabbed ? [head] : line.split(',')) {
      const t = one.trim(); if (!t) continue;
      if (t.startsWith('#')) { const name = [...t.replace(/^#+/, '').trim()].slice(0, 20).join(''); if (name) add(`#${name}`); continue; }
      const legs = pairOf(t)?.legs, id = legs ? legs.every(x => known.has(x)) ? t : undefined : known.has(t) ? t : findCode(t, all); if (!id) { out.unknown.push(t); continue; }
      if (!add(id)) continue; if (FLAG_COLORS.includes(color as FlagColor)) out.flags[id] = color as FlagColor; const say = note.trim().slice(0, MAX_NOTE); if (say) out.notes[id] = say;
    }
  }
  return out;
}

export function saveFile(body: BlobPart | Blob, name: string, type = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(body instanceof Blob ? body : new Blob([body], { type })), a = document.createElement('a'); a.href = url; a.download = name.replace(/[\\/:*?"<>|]/g, '-'); a.click(); setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
