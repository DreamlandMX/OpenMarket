import { tradeEnd, type PaperTrade, type TradeEnd } from './paperstats.ts';
import type { SymbolId } from './types.ts';

/* 交易日记：一天一篇，一笔交易一条。两台设备都能写，所以最要紧的是合并：两边写的字都留着，反复合也不会越来越长 */

/** 存的是代号，换了界面语言也认得 */
export const MOODS = { calm: '平静', focus: '专注', worry: '焦虑', rush: '着急', fomo: '怕错过', greed: '贪心', proud: '太自信', drift: '分心' } as const, SLEEPS = [5, 6, 7, 8, 9, 10] as const;
export type Mood = keyof typeof MOODS;
/** 一次最多写多少字；两边合起来最多存多少；一条最多几个标签、几张图；一天最多几个想做的品种 */
export const MAX_ENTRY = 20_000, MAX_KEPT = 60_000, MAX_TAGS = 20, MAX_SHOTS = 20, MAX_PLANS = 30;
export type DayState = 'plan' | 'live' | 'done';
/** 一条日记。gone 是什么时候删的，删了也留着这一条，别的设备才知道是真的删了 */
export interface JournalEntry {
  /** 什么时候改的 */ edited: number; gone?: number; text?: string;
  // 一天一篇的
  state?: DayState; mood?: Mood; sleep?: number; plans?: SymbolId[];
  // 一笔交易的
  tags?: string[]; score?: number; shots?: string[]; /** 自动抄来的，不算改动，不参加合并 */ trade?: { symbol: SymbolId; side: 1 | -1; from: number; to: number; made: number };
}
/** 从什么时候起，一天按哪里的时间算 */
export interface ZoneSpan { zone: string; from: number; /** 用户自己选的 */ chosen?: boolean }
export const JOURNAL_KINDS = ['jtr', 'jday', 'jset'] as const;
export const ZONES_KEY = 'jset:zones';
export const isJournalKey = (k: string) => k === ZONES_KEY || /^jday:\d{4}-\d\d-\d\d$/.test(k) || /^jtr:[\w|-]{1,120}$/.test(k);
/** 冒号前面是日记这几种 */
export const isJournalPart = (k: string) => (JOURNAL_KINDS as readonly string[]).includes(k.slice(0, k.indexOf(':')));
export const dayKey = (date: string) => `jday:${date}`, tradeKey = (group: string) => `jtr:${group}`;
const str = (v: unknown, most: number) => typeof v === 'string' && v.length <= most, opt = (v: unknown, f: (v: unknown) => boolean) => v === undefined || f(v), list = (v: unknown, most: number, f: (v: unknown) => boolean) => Array.isArray(v) && v.length <= most && v.every(f), time = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
export const isTag = (v: unknown): v is string => typeof v === 'string' && v.trim() === v && v.length > 0 && v.length <= 20;
export function isJournalEntry(v: unknown): v is JournalEntry {
  const e = v as JournalEntry | null; if (!e || typeof e !== 'object' || !time(e.edited)) return false; const t = e.trade;
  return opt(e.gone, time) && opt(e.text, x => str(x, MAX_KEPT)) && opt(e.state, x => x === 'plan' || x === 'live' || x === 'done') && opt(e.mood, x => typeof x === 'string' && Object.hasOwn(MOODS, x)) && opt(e.sleep, x => (SLEEPS as readonly unknown[]).includes(x)) && opt(e.plans, x => list(x, MAX_PLANS * 2, s => str(s, 200))) && opt(e.tags, x => list(x, MAX_TAGS * 2, isTag)) && opt(e.score, x => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 5) && opt(e.shots, x => list(x, MAX_SHOTS * 2, s => str(s, 100)))
    && (t === undefined || !!t && str(t.symbol, 200) && (t.side === 1 || t.side === -1) && time(t.from) && time(t.to) && Number.isFinite(t.made));
}
const zoneOk = new Map<string, boolean>();
export const isTimeZone = (z: unknown): z is string => { if (typeof z !== 'string' || !z || z.length > 60) return false; let ok = zoneOk.get(z); if (ok === undefined) { try { new Intl.DateTimeFormat('en-US', { timeZone: z }); ok = true; } catch { ok = false; } zoneOk.set(z, ok); } return ok; };
export const isZones = (v: unknown): v is ZoneSpan[] => Array.isArray(v) && v.length > 0 && v.length <= 500 && v.every((s, i) => !!s && isTimeZone(s.zone) && time(s.from) && (!i || s.from >= v[i - 1].from));
/** 放得进日记的一条 */
export const isJournalBody = (key: string, v: unknown) => isJournalKey(key) && (key === ZONES_KEY ? isZones(v) : isJournalEntry(v));

const sorted = (v: unknown): unknown => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => a < b ? -1 : 1).map(([k, x]) => [k, sorted(x)])) : v;
/** 同样的内容写出来一个字不差 */
export const journalText = (v: unknown) => JSON.stringify(sorted(v));

// ---- 一天从几点算 ----
const HOUR = 36e5, clocks = new Map<string, Intl.DateTimeFormat>(), hours = new Map<string, string>();
const clock = (zone: string) => { let f = clocks.get(zone); if (!f) clocks.set(zone, f = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })); return f; };
/** 有的时区差半小时或一刻钟，所以一刻钟记一次 */
const dateIn = (zone: string, at: number) => { const part = Math.floor(at / (HOUR / 4)), key = `${zone} ${part}`; let d = hours.get(key); if (d === undefined) { if (hours.size > 20_000) hours.clear(); d = clock(zone).format(part * (HOUR / 4)); hours.set(key, d); } return d; };
/** 这一刻算哪一天。以前的日子按当时的时区 */
export const dayIn = (zones: readonly ZoneSpan[]) => (at: number): string => { let z = zones[0]?.zone ?? 'UTC'; for (const s of zones) if (s.from <= at) z = s.zone; return dateIn(z, at); };
/** 这个时区里，这一刻以后的第一个零点 */
export function nextMidnight(zone: string, at: number): number { const d = dateIn(zone, at); let t = Math.floor(at / (HOUR / 4)) * (HOUR / 4); for (const step of [HOUR, HOUR / 4]) { while (dateIn(zone, t + step) === d) t += step; } return t + HOUR / 4; }
/** 换时区，明天才生效。两边的零点取晚的，这样哪一天都不会被切成两半 */
export function changeZone(zones: readonly ZoneSpan[], zone: string, now: number): ZoneSpan[] {
  const kept = zones.filter(z => z.from <= now), old = kept.at(-1); if (!old) return [{ zone, from: 0, chosen: true }]; if (old.zone === zone) return [...kept.slice(0, -1), { ...old, chosen: true }];
  return [...kept, { zone, from: Math.max(nextMidnight(old.zone, now), nextMidnight(zone, now)), chosen: true }];
}
/** 账本记每日限额，用的是自己这一份：别处选的时区送到了，也从下一个零点才换，今天不会被提前翻过去 */
export const followZones = (mine: readonly ZoneSpan[], want: readonly ZoneSpan[], now: number): readonly ZoneSpan[] => { const to = want.at(-1)!.zone; return mine.at(-1)!.zone === to ? mine : changeZone(mine, to, now); };
/** 两台设备各有一份：自己选过的优先，再看哪份记得更长，最后看内容。两边这样算结果一样 */
export function mergeZones(a: readonly ZoneSpan[], b: readonly ZoneSpan[]): readonly ZoneSpan[] { const rank = (z: readonly ZoneSpan[]) => [z.filter(x => x.chosen).length, z.at(-1)!.from, z.length], x = rank(a), y = rank(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i]! > y[i]! ? a : b; return journalText(a) >= journalText(b) ? a : b; }

// ---- 合并 ----
/** 两份里先后都对得上的行，越多越好。返回一对对的行号 */
function matched(a: readonly string[], b: readonly string[]): [number, number][] {
  const out: [number, number][] = []; let s = 0, e = 0; while (s < a.length && s < b.length && a[s] === b[s]) out.push([s, s++]); while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const n = a.length - s - e, m = b.length - s - e;
  // 长得出奇的，从头找到一行算一行
  if (n * m > 4e6) { let from = s; const at = new Map<string, number[]>(); for (let j = s; j < s + m; j++) { const l = at.get(b[j]!); if (l) l.push(j); else at.set(b[j]!, [j]); } for (let i = s; i < s + n; i++) { const j = at.get(a[i]!)?.find(x => x >= from); if (j !== undefined) { out.push([i, j]); from = j + 1; } } }
  else if (n && m) {
    const w = m + 1, len = new Uint32Array((n + 1) * w); for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) len[i * w + j] = a[s + i] === b[s + j] ? len[(i + 1) * w + j + 1]! + 1 : Math.max(len[(i + 1) * w + j]!, len[i * w + j + 1]!);
    for (let i = 0, j = 0; i < n && j < m;) if (a[s + i] === b[s + j]) out.push([s + i++, s + j++]); else if (len[(i + 1) * w + j]! >= len[i * w + j + 1]!) i++; else j++;
  }
  for (let k = e; k > 0; k--) out.push([a.length - k, b.length - k]); return out;
}
/** 两边都改过的文字，一行一行合：都留着，删掉的去掉。先后按内容排，两台设备合出来一样 */
export function mergeText(base: string, one: string, two: string, /** 一样的行只留一份：知道来历时，两边都有的是互相看过的，不是各写了一遍 */ once = false): string {
  if (one === two) return one; if (one === base) return two; if (two === base) return one; const [a, b] = one < two ? [two, one] : [one, two];
  // 都只是往下多写，一边把另一边整个包含在里面，就留长的
  if (b.includes(base) && a.includes(b)) return a; if (a.includes(base) && b.includes(a)) return b;
  const o = base ? base.split('\n') : [], x = a.split('\n'), y = b.split('\n'), ox = new Map(matched(o, x)), oy = new Map(matched(o, y)), /** 原文里有的 */ oldX = new Set(ox.values()), oldY = new Set(oy.values()), out: string[] = [];
  // 一边比另一边多写了几个字，就留长的
  const part = (p: string[], q: string[]) => { const s = p.join('\n'), t = q.join('\n'); if (!q.length || p.length && s.startsWith(t)) out.push(...p); else if (!p.length || t.startsWith(s)) out.push(...q); else out.push(...p, ...q); };
  // 两边都留着的原文当路标，一段一段合。路标中间剩下的原文，是另一边删掉的
  let i = 0, j = 0; for (const k of [...o.keys(), -1]) {
    const p = k < 0 ? x.length : ox.get(k), q = k < 0 ? y.length : oy.get(k); if (p === undefined || q === undefined) continue; const u = x.slice(i, p).filter((_, n) => !oldX.has(i + n)), v = y.slice(j, q).filter((_, n) => !oldY.has(j + n));
    let f = 0, g = 0; for (const [m, n] of matched(u, v)) { part(u.slice(f, m), v.slice(g, n)); out.push(u[m]!); f = m + 1; g = n + 1; } part(u.slice(f), v.slice(g)); if (k >= 0) out.push(o[k]!); i = p + 1; j = q + 1;
  }
  // 一样的行最多留几行有个准数：两边各加过就都算上，合过的再合不会越来越多
  const many = (v: string[]) => { const m = new Map<string, number>(); for (const l of v) m.set(l, (m.get(l) ?? 0) + 1); return m; }, co = many(o), cx = many(x), cy = many(y), got = new Map<string, number>();
  return out.filter(l => { const p = cx.get(l) ?? 0, q = cy.get(l) ?? 0, n = (got.get(l) ?? 0) + 1; got.set(l, n); return n <= Math.max(p, q, once && l.trim() ? 0 : 2 * Math.min(p, q) - (co.get(l) ?? 0)); }).join('\n');
}
const mergeSet = (base: readonly string[], a: readonly string[], b: readonly string[]): string[] => { const o = new Set(base), x = new Set(a), y = new Set(b), [p, q] = journalText(a) < journalText(b) ? [a, b] : [b, a]; return [...new Set([...p, ...q])].filter(v => x.has(v) && y.has(v) || !o.has(v)); };
const bare = (e: JournalEntry | undefined) => { if (!e) return ''; const { edited: _, trade: __, ...rest } = e; return journalText(rest); };
/** 写的东西一样，只有时间或者自动抄来的不一样 */
export const sameEntry = (a: JournalEntry | undefined, b: JournalEntry | undefined) => bare(a) === bare(b);
/** base 是上次两边一样时的样子。哪台设备来合，结果都一样 */
export function mergeEntry(base: JournalEntry | undefined, a: JournalEntry, b: JournalEntry, once = false): JournalEntry {
  const edited = Math.max(a.edited, b.edited), [late, early] = a.edited > b.edited || a.edited === b.edited && journalText(a) > journalText(b) ? [a, b] : [b, a], trade = late.trade ?? early.trade, done = (e: JournalEntry): JournalEntry => ({ ...e, edited, ...(trade && { trade }) });
  if (sameEntry(a, b)) return done(late);
  // 一台删了、另一台改了，留改过的那份
  if (a.gone !== undefined || b.gone !== undefined) { const gone = a.gone !== undefined ? a : b, other = gone === a ? b : a; if (other.gone !== undefined) return done(late); return done(base && sameEntry(base, other) ? gone : other); }
  const o: JournalEntry = base && base.gone === undefined ? base : { edited: 0 }, out: JournalEntry = { edited }, pick = <K extends keyof JournalEntry>(k: K) => { const x = journalText(a[k] ?? null), y = journalText(b[k] ?? null), z = journalText(o[k] ?? null), v = x === z ? b[k] : y === z ? a[k] : late[k]; if (v !== undefined) out[k] = v; };
  for (const k of ['state', 'mood', 'sleep', 'score'] as const) pick(k); const text = mergeText(o.text ?? '', a.text ?? '', b.text ?? '', once); if (text) out.text = text;
  for (const k of ['plans', 'tags', 'shots'] as const) { const v = mergeSet(o[k] ?? [], a[k] ?? [], b[k] ?? []).slice(0, 2 * { plans: MAX_PLANS, tags: MAX_TAGS, shots: MAX_SHOTS }[k]); if (v.length) out[k] = v; } if (trade) out.trade = trade; return out;
}
/** 合两份存着的文字。合不了的留后面那份 */
export function mergeJournal(key: string, base: string | null, mine: string, theirs: string, once = false): string {
  if (mine === theirs) return mine; const read = (s: string | null): unknown => { try { return s === null ? undefined : JSON.parse(s); } catch { return undefined; } }, a = read(mine), b = read(theirs); if (!isJournalBody(key, b)) return mine; if (!isJournalBody(key, a)) return theirs;
  if (key === ZONES_KEY) return journalText(mergeZones(a as ZoneSpan[], b as ZoneSpan[])); const o = read(base), out = mergeEntry(isJournalBody(key, o) ? o as JournalEntry : undefined, a as JournalEntry, b as JournalEntry, once);
  // 合起来太长就不合，留新的。两边各自最多两万字，正常写不到这里
  return journalText((out.text?.length ?? 0) > MAX_KEPT ? (a as JournalEntry).edited >= (b as JournalEntry).edited ? a : b : out);
}

// ---- 筛选 ----
export interface JournalFilter { from?: string; to?: string; accounts?: string[]; tags?: string[]; symbols?: SymbolId[]; side?: 1 | -1; end?: TradeEnd; scores?: number[] }
export const filterCount = (f: JournalFilter) => Object.values(f).filter(v => v !== undefined && (!Array.isArray(v) || v.length)).length - (f.from && f.to ? 1 : 0);
export const pickTrades = (trades: readonly PaperTrade[], f: JournalFilter, note: (group: string) => JournalEntry | undefined, day: (at: number) => string) => trades.filter(t => {
  const d = f.from || f.to ? day(t.to) : '', n = f.tags?.length || f.scores?.length ? note(t.group) : undefined; return (!f.from || d >= f.from) && (!f.to || d <= f.to) && (!f.accounts?.length || f.accounts.includes(t.root)) && (!f.symbols?.length || f.symbols.includes(t.symbol)) && (!f.side || t.side === f.side) && (!f.end || tradeEnd(t) === f.end) && (!f.tags?.length || f.tags.some(x => n?.tags?.includes(x))) && (!f.scores?.length || n?.score !== undefined && f.scores.includes(n.score));
});
