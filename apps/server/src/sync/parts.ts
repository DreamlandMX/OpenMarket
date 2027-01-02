import { isJournalBody, isJournalPart, mergeJournal, freeName, isAlertInput, isDrawing, isFlags, isListId, isListName, isMePatch, isNotes, isScript, isTemplate, MAX_DRAWINGS, MAX_LIST_ITEMS, MAX_LISTS, MAX_SCRIPTS, MAX_TEMPLATES, patchDrawings, type AlertInput, type Drawing, type Shared, type SymbolId, type WatchList } from '@om/shared';
import type { Alerts } from '../alerts/watch.ts';
import { DEFAULT_WATCHLIST, type Store } from '../db/store.ts';
import type { Keys } from '../providers/keys.ts';
import { isPaperKey, type PaperSync } from '../paper/port.ts';

/* 把要同步的东西拆成一项一项的，每条画线、每张表、每个标签页各是一项，两边改了不同的项就都留着。
   深浅色、窗口大小、正在看哪个标签页这些只管自己的设备，不在里面 */

/** 电脑和手机的屏幕不一样，一屏放几张图各记各的 */
export type Kind = 'pc' | 'phone';
export interface Change { key: string; value: string | null }
export interface Told { what: Shared; symbol?: SymbolId }
export interface Home { store: Store; kind: Kind; alerts?: Pick<Alerts, 'put' | 'remove' | 'drawn' | 'listed'> | undefined; has(symbol: SymbolId): boolean; /** 数据密钥和看过的股票 */ keys?: Keys | undefined; /** 模拟交易的账户和指令 */ paper?: PaperSync | undefined; /** 收到了手机的收信地址，或者电脑替手机取的数据 */ extra?: (keys: string[]) => void; /** 和别处对齐了一次 */ ready?: () => void }

type Json = Record<string, unknown>;
const sorted = (v: unknown): unknown => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => a < b ? -1 : 1).map(([k, x]) => [k, sorted(x)])) : v;
/** 同样的内容写出来一个字不差 */
const text = (v: unknown) => JSON.stringify(sorted(v));
/** 页面设置里要同步的：收藏的指标、置顶的品种、存好的筛选条件 */
const PAGE = ['om.indicators', 'om.pins', 'om.screens', 'om.listorder'], TABS = 'om.tabs', SPLIT = ['layout', 'x', 'y', 'xs', 'ys'] as const, MAX_TABS = 20;
interface Tab { id: string; name?: string; layout: string | null; grid: Json & { panes: Json[] } }
interface Tabs { at: string; all: Tab[] }
function tabsOf(raw: string | undefined): Tabs | null { try { const v = JSON.parse(raw ?? 'null') as Tabs; return v && Array.isArray(v.all) && v.all.length && v.all.every(t => typeof t?.id === 'string' && Array.isArray(t.grid?.panes)) ? v : null; } catch { return null; } }
const ALERT = ['id', 'symbol', 'list', 'interval', 'rule', 'also', 'name', 'when', 'until', 'note', 'sound', 'tone', 'seconds', 'desktop', 'popup', 'away', 'hours', 'on'] as const satisfies readonly (keyof AlertInput)[];
const pick = (v: object, keys: readonly string[]) => Object.fromEntries(keys.filter(k => k in v).map(k => [k, (v as Json)[k]]));
/** 冒号前面是哪一种 */
export const partOf = (key: string): [kind: string, id: string] => { const i = key.indexOf(':'); return i < 0 ? [key, ''] : [key.slice(0, i), key.slice(i + 1)]; };
const lineOf = (id: string): [symbol: SymbolId, line: string] => { const i = id.lastIndexOf('|'); return [id.slice(0, i), id.slice(i + 1)]; };
/** 这台设备上没有，也不代表是删掉了 */
export const foreign = (key: string, { kind, paper }: Pick<Home, 'kind' | 'paper'>) => { const [k, id] = partOf(key); if (isPaperKey(key)) return !paper?.owns(key); if (/* 日记只有用户自己点了才删，删了也留着一条。别的“没有了”都不算删 */ isJournalPart(key)) return true; return k === 'img' || /* 密钥只从电脑送到手机，在手机上删掉不影响电脑 */ k === 'key' && kind === 'phone' || k === 'lay' && !id.startsWith(`${kind}|`); };

/** 这台设备上现在有的 */
export function collect({ store, kind, keys, paper }: Pick<Home, 'store' | 'kind' | 'keys' | 'paper'>): Map<string, string> {
  const out = new Map<string, string>(), put = (key: string, v: unknown) => { out.set(key, text(v)); };
  for (const { id, name, items } of store.watchlists()) put(`list:${id}`, { name, items });
  for (const [symbol, items] of store.allDrawings()) { for (const d of items) put(`draw:${symbol}|${d.id}`, d); if (items.length > 1) put(`ord:${symbol}`, items.map(d => d.id)); }
  for (const s of store.scripts()) put(`script:${s.id}`, s);
  for (const t of store.templates()) put(`tpl:${t.id}`, t);
  for (const a of store.alerts()) put(`alert:${a.id}`, pick(a, ALERT));
  for (const [s, v] of Object.entries(store.flags())) put(`flag:${s}`, v);
  for (const [s, v] of Object.entries(store.notes())) put(`note:${s}`, v);
  // 只放真的设过的，不然刚升级的设备会拿空的盖掉别处的
  for (const [k, v] of Object.entries(store.mine())) put(`me:${k}`, v);
  for (const [k, v] of Object.entries(store.extras())) out.set(k, v);
  for (const [k, v] of store.journal()) out.set(k, v);
  for (const { c, n } of keys?.picked ?? []) put(`stk:${c}`, n);
  if (kind === 'pc') for (const [id, mark] of keys?.marks() ?? []) out.set(`key:${id}`, mark);
  for (const [k, v] of paper?.mine() ?? []) out.set(k, v);
  const page = store.page().page; if (!page) return out;
  for (const k of PAGE) if (page[k] !== undefined) out.set(`page:${k}`, page[k]!);
  const tabs = tabsOf(page[TABS]); if (!tabs) return out;
  for (const { id, layout, grid } of tabs.all) { put(`tab:${id}`, { layout, panes: grid.panes, sync: grid.sync }); put(`lay:${kind}|${id}`, pick(grid, SPLIT)); }
  put('tabs', tabs.all.map(t => t.id)); return out;
}

/** 第一次连上，两边都有同一项、内容又不一样时怎么办。自选表合在一起，其他用已经在同步的那份 */
export function meet(key: string, mine: string, theirs: string): string {
  if (partOf(key)[0] === 'tabs') { const a = JSON.parse(theirs) as string[]; return text([...a, ...(JSON.parse(mine) as string[]).filter(x => !a.includes(x))]); }
  if (isJournalPart(key)) return mergeJournal(key, null, mine, theirs);
  if (partOf(key)[0] === 'key') return mine;
  if (partOf(key)[0] === 'me') return theirs === '""' || theirs === 'null' ? mine : theirs;
  if (partOf(key)[0] !== 'list') return theirs;
  const a = JSON.parse(mine) as WatchList, b = JSON.parse(theirs) as WatchList; if (a.items.join() === DEFAULT_WATCHLIST.join()) return theirs;
  const had = new Set(b.items), more = a.items.filter(x => !had.has(x)); return more.some(x => !x.startsWith('#')) ? text({ name: b.name, items: [...b.items, ...more] }) : theirs;
}

/** 两边断网时都改过同一张自选表：一个一个品种合起来。base 是上次两边一样时的样子，newer 是这边改得更晚 */
export function mergeList(base: string | null, mine: string, theirs: string, newer: boolean): string {
  const a = JSON.parse(mine) as WatchList, b = JSON.parse(theirs) as WatchList, o = base === null ? null : JSON.parse(base) as WatchList, was = new Set(o?.items ?? []), here = new Set(a.items);
  const name = o && a.name === o.name ? b.name : o && b.name === o.name ? a.name : newer ? a.name : b.name;
  if (o && a.items.join() === o.items.join()) return text({ name, items: b.items }); if (o && b.items.join() === o.items.join()) return text({ name, items: a.items });
  // 这边删掉的去掉，这边新加的放在它原来那个邻居的下面
  const items = b.items.filter(x => here.has(x) || !was.has(x));
  a.items.forEach((x, i) => { if (was.has(x) || items.includes(x)) return; let at = 0; for (let k = i - 1; k >= 0; k--) { const p = items.indexOf(a.items[k]!); if (p >= 0) { at = p + 1; break; } } items.splice(at, 0, x); });
  return text({ name, items: items.slice(0, MAX_LIST_ITEMS) });
}

const RANK = ['jset', 'jday', 'jtr', 'img', 'key', 'stk', 'list', 'script', 'tpl', 'draw', 'ord', 'alert', 'flag', 'note', 'me', 'push', 'feed', 'page', 'tabs', 'tab', 'lay'];
/** 一份最多这么大 */
const EXTRA = 400_000, MAX_EXTRA = 200;
/** 放进这台设备。返回哪几项没放进去，和要告诉页面重新取什么 */
export function apply(home: Home, changes: readonly Change[], /** 这台设备第一次连上 */ first = false): { held: Set<string>; told: Told[] } {
  const { store, kind, alerts, has } = home, held = new Set<string>(), told = new Map<string, Told>(), tell = (what: Shared, symbol?: SymbolId) => { told.set(`${what} ${symbol ?? ''}`, { what, ...(symbol && { symbol }) }); };
  const by = new Map<string, Change[]>(); for (const c of changes) { const k = partOf(c.key)[0]; by.set(k, [...by.get(k) ?? [], c]); }
  for (const { key, value } of changes) if (isPaperKey(key)) home.paper?.take(key, value);
  const lines = new Map<SymbolId, { put: Drawing[]; drop: string[]; order?: string[]; keys: string[] }>(), of = (s: SymbolId) => { let v = lines.get(s); if (!v) lines.set(s, v = { put: [], drop: [], keys: [] }); return v; };
  for (const group of RANK) {
    const list = by.get(group); if (!list) continue;
    if (group === 'page' || group === 'tabs') { if (group === 'page') { const set: Record<string, string> = {}, drop: string[] = [], page = store.page().page; for (const { key, value } of list) { const id = partOf(key)[1]; if (!page || !PAGE.includes(id)) held.add(key); else if (value === null) drop.push(id); else set[id] = value; } if (page) { store.patchPage({ set, drop }); tell('page'); } } continue; }
    if (group === 'push' || group === 'feed') {
      const put: Record<string, string | null> = {}, have = new Set(Object.keys(store.extras()));
      for (const { key, value } of list) { if (value === null) have.delete(key); else if (value.length > EXTRA || !have.has(key) && have.size >= MAX_EXTRA) { held.add(key); continue; } else have.add(key); put[key] = value; }
      store.setExtras(put); if (Object.keys(put).length) home.extra?.(Object.keys(put)); continue;
    }
    if (group === 'key' || group === 'stk') {
      // 放不进去的就算了。密钥不能留在同步的记录里
      const moved = list.filter(({ key, value }) => { const id = partOf(key)[1]; try { return group === 'key' ? kind === 'phone' && !!home.keys?.take(id, value) : value !== null && !!home.keys?.known(id, String(JSON.parse(value))); } catch { return false; } }).map(c => c.key);
      if (moved.length) home.extra?.(moved); continue;
    }
    for (const { key, value } of list) {
      const id = partOf(key)[1], v = value === null ? null : JSON.parse(value) as unknown, no = () => { held.add(key); };
      if (isJournalPart(key)) { if (v === null) continue; if (isJournalBody(key, v)) { store.setJournal(key, value!); tell('journal'); } else no(); }
      else if (group === 'list') {
        const all = store.watchlists(), l = v as WatchList | null, had = all.some(x => x.id === id);
        if (!l) { if (had && all.length > 1) { store.deleteWatchlist(id); alerts?.listed(); tell('watchlists'); } }
        else if (!isListId(id) || !isListName(l.name) || !Array.isArray(l.items) || !l.items.every(x => typeof x === 'string' && x.length <= 200) || !had && all.length >= MAX_LISTS) no();
        else { store.setWatchlist({ id, name: l.name, items: [...new Set(l.items)] }); alerts?.listed(); tell('watchlists'); }
      } else if (group === 'script') { if (!v) { store.removeScript(id); tell('scripts'); } else if (!isScript(v) || v.id !== id || store.scripts().filter(x => x.id !== id).length >= MAX_SCRIPTS) no(); else { store.setScript(v); tell('scripts'); } }
      else if (group === 'tpl') { if (!v) { store.removeTemplate(id); tell('templates'); } else if (!isTemplate(v) || v.id !== id || store.templates().filter(x => x.id !== id && x.kind === v.kind).length >= MAX_TEMPLATES) no(); else { store.setTemplate(v); tell('templates'); } }
      else if (group === 'draw') { const [symbol, line] = lineOf(id), to = of(symbol); if (!v) to.drop.push(line); else if (isDrawing(v) && v.id === line) { to.put.push(v); to.keys.push(key); } else no(); }
      else if (group === 'ord') { if (Array.isArray(v)) of(id).order = v.filter(x => typeof x === 'string'); }
      else if (group === 'alert') { if (!alerts) no(); else if (!v) alerts.remove(id); else if (!isAlertInput(v) || v.id !== id || !has(v.symbol) || alerts.put(v)) no(); }
      else if (group === 'flag') { const all = { ...store.flags() } as Json; if (v === null) delete all[id]; else all[id] = v; if (isFlags(all)) { store.setFlags(all); tell('flags'); } else no(); }
      // 清空时送来的是空的名字或 null，不会是删掉
      else if (group === 'me') { if (value === null) continue; const p = { [id]: v }; if (isMePatch(p)) { store.setMe(p); tell('me'); } else no(); }
      else if (group === 'note') { const all = { ...store.notes() } as Json; if (v === null) delete all[id]; else all[id] = v; if (isNotes(all)) { store.setNotes(all); tell('notes'); } else no(); }
    }
    // 提醒要看画线的位置，所以画线先放好
    if (group === (by.has('ord') ? 'ord' : 'draw')) for (const [symbol, { put, drop, order, keys }] of lines) {
      const items = patchDrawings(store.drawings(symbol), { put, drop, ...(order && { order }) }); if (items.length > MAX_DRAWINGS) { for (const k of keys) held.add(k); continue; } store.setDrawings(symbol, items); alerts?.drawn(symbol, items); tell('drawings', symbol);
    }
  }
  const moved = ['tabs', 'tab', 'lay'].flatMap(k => by.get(k) ?? []); if (moved.length) { if (applyTabs(store, kind, moved, held, first)) tell('page'); } return { held, told: [...told.values()] };
}

/** 第一次连上时会被换掉的标签页里，自己布置过的那些。只有一张空图的不算 */
export function extraTabs(store: Store, theirs: ReadonlyMap<string, string | null>): Tab[] {
  const used = (p: Json) => /* 成交量是一开始就有的 */ (p.items as { code?: string }[] | undefined)?.some(i => i.code !== 'VOL') || (p.compare as unknown[] | undefined)?.length || Object.keys((p.scripts ?? {}) as Json).length;
  return (tabsOf(store.page().page?.[TABS])?.all ?? []).filter(t => { const v = theirs.get(`tab:${t.id}`); return !!v && v !== text({ layout: t.layout, panes: t.grid.panes, sync: t.grid.sync }) && (t.grid.layout !== 'one' || t.grid.panes.some(used)); });
}
/** 换个编号加在最后。放不下的就不加，备份里还有 */
export function addTabs(store: Store, extra: readonly Tab[]): boolean {
  const page = store.page().page, now = page && tabsOf(page[TABS]); if (!now) return false; const all = [...now.all, ...extra.map(t => ({ ...t, id: crypto.randomUUID() }))].slice(0, MAX_TABS); if (all.length === now.all.length) return false;
  store.patchPage({ set: { [TABS]: JSON.stringify({ ...now, all }) }, drop: [] }); return true;
}

/** 正在看的那个标签页，品种和周期跟着这台设备自己，别处换品种时这里不会跳走。第一次连上时先跟着别处 */
function applyTabs(store: Store, kind: Kind, list: readonly Change[], held: Set<string>, first: boolean): boolean {
  const page = store.page().page, now = page && tabsOf(page[TABS]); if (!page || !now) { for (const c of list) held.add(c.key); return false; }
  let all = [...now.all], order: string[] | undefined; const lays = new Map<string, Json>(), gone: string[] = [];
  for (const { key, value } of list) { const [k, id] = partOf(key); if (k === 'lay' && value && id.startsWith(`${kind}|`)) lays.set(id.slice(kind.length + 1), pick(JSON.parse(value) as Json, SPLIT)); if (k === 'tabs' && value) order = JSON.parse(value) as string[]; }
  for (const { key, value } of list) {
    const [k, id] = partOf(key); if (k !== 'tab') continue; if (value === null) { gone.push(id); continue; }
    const v = JSON.parse(value) as { layout: string | null; panes: Json[]; sync: unknown }, i = all.findIndex(t => t.id === id), old = all[i]; if (!Array.isArray(v.panes) || !v.panes.length || !old && all.length >= MAX_TABS) { held.add(key); continue; }
    const panes = !first && old && id === now.at ? v.panes.map((p, n) => old.grid.panes[n] ? { ...p, ...pick(old.grid.panes[n], ['symbol', 'interval']) } : p) : v.panes, tab: Tab = { id, layout: v.layout ?? null, ...(old?.name && { name: old.name }), grid: { ...(old?.grid ?? { layout: 'one', active: 0, x: 0.5, y: 0.5 }), panes, sync: v.sync } };
    if (old) all[i] = tab; else all.push(tab);
  }
  // 至少留一个。删掉的正好是最后一个，就留着，下次会重新送出去
  for (const id of gone) if (all.length > 1) all = all.filter(t => t.id !== id);
  all = all.map(t => { const l = lays.get(t.id); return l ? { ...t, grid: { ...t.grid, ...l } } : t; });
  if (order) { const at = new Map(order.map((id, i) => [id, i])); all = all.map((t, i) => ({ t, i })).sort((a, b) => (at.get(a.t.id) ?? 1e6 + a.i) - (at.get(b.t.id) ?? 1e6 + b.i)).map(x => x.t); }
  const at = all.some(t => t.id === now.at) ? now.at : all[Math.min(now.all.findIndex(t => t.id === now.at), all.length - 1)]!.id;
  store.patchPage({ set: { [TABS]: JSON.stringify({ at, all }) }, drop: [] }); return true;
}

/** 两台设备各建了一张同名的表，编号大的那张改个名字。两边都这样算，结果一样 */
export function rename(store: Store): Shared[] {
  const out: Shared[] = [], byId = (a: { id: string }, b: { id: string }) => a.id < b.id ? -1 : 1, seen = new Set<string>(), met = new Set<string>();
  for (const l of [...store.watchlists()].sort(byId)) { if (seen.has(l.name)) { const name = freeName(l.name, store.watchlists().map(x => x.name)); seen.add(name); store.setWatchlist({ ...l, name }); out.push('watchlists'); } seen.add(l.name); }
  for (const t of [...store.templates()].sort(byId)) { const key = `${t.kind} ${t.name}`; if (met.has(key)) { const v = { ...t, name: freeName(t.name, store.templates().filter(x => x.kind === t.kind).map(x => x.name)) }; if (isTemplate(v)) { met.add(`${v.kind} ${v.name}`); store.setTemplate(v); out.push('templates'); } } met.add(key); }
  return out;
}
