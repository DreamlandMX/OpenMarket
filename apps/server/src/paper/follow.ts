import { paperCancel, paperClose, paperMoney, paperOrder, type Instrument, type PaperAccount, type PaperCtx, type PaperFill, type PaperGone, type PaperLink, type PaperOrder, type PaperSaid } from '@om/shared';
import type { Follow } from '../../../web/src/pine/follow.ts';
import { findInstrument, tickerOf } from '../../../web/src/pine/market.ts';

/** price 是现在的价；next 是上一次正好算到前一根；live 是刚收盘不久，能按下一根开盘跟；wait 是休市，要等开盘 */
export interface Moment { at: number; price: number; next: boolean; live: boolean; wait: boolean; digits: (s: string) => number; id: () => string }
export interface Steps { fills: PaperFill[]; theory: { n: number; price: number }[]; notes: string[]; gone: PaperGone[]; made: PaperOrder[]; logs: PaperSaid[] }

/** 算完一根以后，账户要做什么。直接改 a。平仓一直跟；开仓只在刚收盘、没有停着、这一笔没有错过时才跟 */
export function followStep(a: PaperAccount, f: Follow, m: Moment): Steps {
  const run = a.run!, fills: PaperFill[] = [], theory: Steps['theory'] = [], notes: string[] = [], gone: PaperGone[] = [], made: PaperOrder[] = [], logs: PaperSaid[] = [], c: PaperCtx = { at: m.at, how: m.live ? 'live' : 'late', digits: m.digits, fills, gone, made, logs }, trade = f.trade === undefined ? undefined : String(f.trade), lots = new Map(f.lots.map(l => [l.key, l]));
  const has = (id?: string) => id !== undefined && a.positions.some(p => p.id === id), price = (key: string) => f.done.findLast(d => d.key === key)?.price;
  const shut = (l: PaperLink, qty?: number, paid?: number, note?: string) => { const got = paperClose(a, l.pos!, qty, 'script', { price: m.price, wait: m.wait, order: m.id(), ...(paid !== undefined && { theory: paid }), ...(note && { note }) }, c); if (typeof got !== 'string' && !m.wait) l.out = a.count; };
  const open = (id: string, side: 1 | -1, qty: number, group: string, type: 'market' | 'limit' | 'stop' = 'market', at?: number, paid?: number): PaperLink | string => {
    const want = at ?? m.price, share = Math.min(1, run.use !== undefined ? run.use / f.most : f.equity > 0 ? qty * want / f.equity : 0), g = f.guards.find(x => x.from === id) ?? f.guards.find(x => !x.from), pos = m.id(), before = a.count;
    const got = paperOrder(a, { id: pos, symbol: run.symbol, side, type, qty: share * paperMoney(a).equity / want, ...(at !== undefined && { price: at }), ...(g?.stop !== undefined && { stop: g.stop }), ...(g?.take !== undefined && { take: g.take }), group, why: 'script' }, { price: m.price, wait: m.wait, ...(paid !== undefined && { theory: paid }) }, c);
    return typeof got === 'string' ? got : { lot: id, group, size: qty, pos, ...(a.count > before && { into: a.count }) };
  };
  const groupNow = () => a.positions[0]?.group ?? a.orders.find(o => o.group && !o.pos)?.group ?? m.id(), on = run.state === 'on' && !a.halted;

  // 上一次先开的，现在看策略有没有真的成交
  const taken = new Set(run.links.filter(l => !l.early).map(l => l.lot)), keep: PaperLink[] = [];
  for (const l of run.links) {
    if (!l.early) { keep.push(l); continue; } const lot = f.lots.find(x => x.id === l.lot && x.time > (run.bar ?? 0) && !taken.has(x.key)), order = a.orders.some(o => o.id === l.pos);
    if (order && !(m.wait && lot)) paperCancel(a, l.pos!, c, '策略这一根没有成交');
    if (!lot) { if (has(l.pos)) { shut(l, undefined, undefined, '策略这一次没有成交，一起平掉'); notes.push('策略没有成交，已平掉先开的一批'); } continue; }
    taken.add(lot.key); const next: PaperLink = { lot: lot.key, group: l.group, size: lot.size, ...(l.pos && { pos: l.pos }) }; if (l.into) theory.push({ n: l.into, price: lot.price });
    // 策略碰到价就成交了，账户要越过才算，所以还挂着：按现在的价补上
    if (order && !m.wait) { delete next.pos; if (m.live && m.next && on) { const got = open(lot.id, lot.side, lot.size, l.group, 'market', undefined, lot.price); if (typeof got !== 'string') Object.assign(next, { pos: got.pos }); else notes.push(got); } }
    keep.push(next);
  }
  run.links = [];
  for (const l of keep) {
    const lot = lots.get(l.lot); if (!lot) { const paid = price(l.lot); if (has(l.pos)) shut(l, undefined, paid, m.live ? undefined : '停机期间策略已经平了，按现价补平'); else if (l.out && paid !== undefined) theory.push({ n: l.out, price: paid }); continue; }
    if (lot.size < l.size * (1 - 1e-6) && has(l.pos)) { const p = a.positions.find(x => x.id === l.pos)!; shut(l, p.qty * (1 - lot.size / l.size)); } l.size = lot.size; run.links.push(l);
  }
  // 账户自己先止损或者被手动平了，这一笔就不再跟
  const mine = run.links.filter(l => l.pos); if (trade && mine.length && !mine.some(l => has(l.pos) || a.orders.some(o => o.id === l.pos)) && run.skip !== trade) { run.skip = trade; notes.push('账户已经先平仓，这一笔不再跟，等策略的下一笔'); }
  for (const lot of f.lots) {
    if (taken.has(lot.key)) continue; const l: PaperLink = { lot: lot.key, group: trade ?? '', size: lot.size };
    if (on && m.live && m.next && run.skip !== trade && lot.time === f.time && !run.next?.includes(lot.id)) { const got = open(lot.id, lot.side, lot.size, groupNow(), 'market', undefined, lot.price); if (typeof got !== 'string') l.pos = got.pos!; else notes.push(got); }
    run.links.push(l); if (!l.pos && !a.positions.length && trade && run.skip !== trade) { run.skip = trade; notes.push('策略这一笔没有跟上，等下一笔'); }
  }
  for (const x of f.exits) for (const l of run.links) if (has(l.pos) && (!x.from || lots.get(l.lot)?.id === x.from)) shut(l);
  for (const l of run.links) { const p = a.positions.find(x => x.id === l.pos), id = lots.get(l.lot)?.id, g = f.guards.find(x => x.from === id) ?? f.guards.find(x => !x.from); if (!p) continue; if (g?.stop !== undefined) p.stop = g.stop; else delete p.stop; if (g?.take !== undefined) p.take = g.take; else delete p.take; }

  let side = Math.sign(f.lots.reduce((n, l) => n + l.side * l.size, 0)), left = f.lots.filter(l => !f.exits.some(x => !x.from || x.from === l.id)).length; if (!left) side = 0; run.next = [];
  for (const e of f.entries) {
    const turn = side !== 0 && e.side !== side, add = side !== 0 && !turn; if (add && left >= f.most) continue;
    if (e.type === 'market' && turn) { for (const l of run.links) if (has(l.pos)) shut(l); left = 0; }
    if (!on || !m.live || add && run.skip === trade) { if (e.type === 'market') { run.next.push(e.id); side = e.side; left++; } continue; }
    const got = open(e.id, e.side, e.qty, add ? groupNow() : m.id(), e.type, e.price); if (typeof got === 'string') { notes.push(got); if (e.type === 'market') run.next.push(e.id); } else run.links.push({ ...got, early: true });
    if (e.type === 'market') { side = e.side; left++; }
  }
  run.bar = f.time; run.slow = f.slow; a.seq++; return { fills, theory, notes, gone, made, logs };
}

/** 脚本写明了用哪家交易所，取得到那一家才能跟。现在的引擎会把交易所的名字去掉，两种写法要对到同一个品种才行 */
export function feedError(source: string, inputs: Record<string, unknown>, all: Instrument[], active: Instrument): string | undefined {
  const code = source.replace(/\/\/.*$/gm, ''), said = new Set([...code.matchAll(/["']([A-Z][A-Z0-9_]{1,15}:[\w.!/&]{1,40})["']/g)].map(m => m[1]!)); for (const v of Object.values(inputs)) if (typeof v === 'string' && /^[A-Z][A-Z0-9_]{1,15}:[\w.!/&]{1,40}$/.test(v)) said.add(v);
  for (const t of said) { const house = t.slice(0, t.indexOf(':') + 1), full = findInstrument(t, all, active), bare = findInstrument(t.slice(house.length), all, active); if (!full || !tickerOf(full).startsWith(house)) return `脚本要用 ${t}，现在取不到这一家的行情`; if (full.id !== bare?.id) return `脚本要用 ${t}，现在分不清是哪一家的同名品种，不能跟单`; }
  return undefined;
}
