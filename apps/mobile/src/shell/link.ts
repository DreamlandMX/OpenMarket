/* 分享链接。原来把整份设置照抄进网址，引号都变成 %22，有一千来个字。这里去掉和默认一样的，编号换短，再转成只有字母和数字的写法。旧链接照样能打开 */
import { indicatorOf } from '@om/shared';
import { defaults } from '../../../web/src/chart/indicators.ts';
import { makeLink as makeLong, readLink as readLong } from '../../../web/src/lib/link.ts';
import type { Grid, PaneView } from '../../../web/src/lib/panes.ts';
export * from '../../../web/src/lib/link.ts';

const HEAD = '#view=', /** 旧链接开头是 %7B，新的以这个开头 */ NEW = '1';
type Any = Record<string, any>;
const PANE: Any = { type: 'candle_solid', scale: 'normal', flip: false, only: false, folded: false, compare: [] }, SYNC: Any = { cross: true, symbol: false, interval: false, date: false, time: false, replay: true }, GRID: Any = { layout: 'one', active: 0, x: 0.5, y: 0.5 };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** 去掉和默认一样的 */
const less = (v: Any, usual: Any): Any => Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== undefined && !(k in usual && same(x, usual[k]))));
const usualOf = (code: string): Any => { const d = indicatorOf(code); return { ...(d ? defaults(d) : {}), hidden: false }; };
const UUID = /[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}/g;

const pack = (text: string) => { let s = ''; for (const b of new TextEncoder().encode(text)) s += String.fromCharCode(b); return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, ''); };
const unpack = (text: string) => new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0)));

export function makeLink(g: Grid, base: string): string {
  const long = makeLong(g, base), v = JSON.parse(decodeURIComponent(long.slice(long.indexOf(HEAD) + HEAD.length))) as Any, items = (all: Any[]) => all.map(a => less(a, usualOf(a.code)));
  const sync = less(v.sync ?? {}, SYNC), panes = v.panes.map((p: Any) => ({ ...less(p, PANE), ...(p.items && { items: items(p.items) }), ...(p.compare?.length && { compare: p.compare.map((c: Any) => c.lines ? { ...c, lines: items(c.lines) } : c) }) }));
  const ids: string[] = [], text = JSON.stringify({ ...less({ ...v, sync: undefined, panes: undefined }, GRID), ...(Object.keys(sync).length && { sync }), panes }).replace(UUID, id => { let n = ids.indexOf(id); if (n < 0) n = ids.push(id) - 1; return `~${n}~`; });
  return `${base}${HEAD}${NEW}${pack(text)}`;
}
export function readLink(hash: string, view: PaneView): Grid | null {
  if (!hash.startsWith(HEAD + NEW)) return readLong(hash, view);
  try {
    const ids = new Map<string, string>(), text = unpack(hash.slice(HEAD.length + 1).replace(/[^\w-].*$/s, '')).replace(/~\d+~/g, n => { let id = ids.get(n); if (!id) ids.set(n, id = crypto.randomUUID()); return id; }), v = JSON.parse(text) as Any; if (!Array.isArray(v.panes)) return null;
    const items = (all: unknown) => Array.isArray(all) ? all.map((a: Any) => ({ ...usualOf(a?.code), ...a })) : all;
    const full = { ...GRID, ...v, sync: { ...SYNC, ...v.sync }, panes: v.panes.map((p: Any) => ({ ...PANE, ...p, items: items(p?.items), ...(Array.isArray(p?.compare) && { compare: p.compare.map((c: Any) => c?.lines ? { ...c, lines: items(c.lines) } : c) }) })) };
    return readLong(HEAD + encodeURIComponent(JSON.stringify(full)), view);
  } catch { return null; }
}
