import { useSyncExternalStore } from 'react';
import type { EconEvent, EconPage, Impact } from '@om/shared';
import { getEcon } from './api.ts';
import { day } from './dates.ts';

export interface EconState extends EconPage { error: string; ready: boolean }
let now: EconState = { events: [], failed: [], loading: true, error: '', ready: false }, timer = 0, users = 0; const heard = new Set<() => void>();
const put = (s: EconState) => { now = s; heard.forEach(f => f()); };
async function load() {
  clearTimeout(timer); let wait = 30 * 60_000;
  try { const p = await getEcon(); put({ ...p, error: '', ready: true }); if (p.loading || p.events.some(e => e.actual === 'load')) wait = 3000; } catch (e) { put({ ...now, error: (e as Error).message }); wait = 20_000; }
  if (users) timer = window.setTimeout(load, wait);
}
const listen = (f: () => void) => { heard.add(f); if (!users++) { clearTimeout(timer); timer = window.setTimeout(load, now.ready && !now.loading ? 60_000 : 0); } return () => { heard.delete(f); if (!--users) clearTimeout(timer); }; }, idle = () => () => {};
/** 经济日历。几张图和日历面板共用一份，没人看时不取 */
export const useEcon = (want = true): EconState => useSyncExternalStore(want ? listen : idle, () => now);

export interface EconDay { day: string; time: number; rows: EconEvent[] }
/** 按图上选的时区分到每一天。next 是从今天开始往后，不然是最近 30 天已经过去的，新的在前 */
export function econDays(events: readonly EconEvent[], { impact, countries, next }: { impact: Impact; /** 空的是全部 */ countries: readonly string[]; next: boolean }, at: number, dayOf: (t: number) => string = t => day(t, false)): EconDay[] {
  const today = dayOf(at), out = new Map<string, EconDay>();
  for (const e of events) {
    if (e.impact < impact || countries.length && !countries.includes(e.country)) continue; const d = dayOf(e.time); if (next ? d < today || e.time > at + 100 * 864e5 : d >= today || e.time < at - 30 * 864e5) continue;
    const had = out.get(d); if (had) had.rows.push(e); else out.set(d, { day: d, time: e.time, rows: [e] });
  }
  const all = [...out.values()].sort((a, b) => a.day.localeCompare(b.day)); return next ? all : all.reverse();
}
