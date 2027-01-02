import { expect, it } from 'vitest';
import { changeZone, dayIn, followZones, isJournalEntry, isJournalKey, isZones, mergeEntry, mergeJournal, mergeText, mergeZones, nextMidnight, pickTrades, type JournalEntry } from './journal.ts';
import { fillChange, paperDays, paperStats, paperTrades, toCsv, type PaperTrade } from './paperstats.ts';
import type { PaperFill } from './paper.ts';

const E = (v: Partial<JournalEntry> = {}): JournalEntry => ({ edited: 1, ...v });
it('只有一边改过就用那一边；两边都改过，字都留着', () => {
  expect(mergeText('甲', '甲', '甲乙')).toBe('甲乙'); expect(mergeText('甲', '甲乙', '甲')).toBe('甲乙'); const got = mergeText('计划\n复盘', '计划\n买 BTC\n复盘', '计划\n复盘\n做错了'); for (const l of ['计划', '买 BTC', '复盘', '做错了']) expect(got.split('\n').filter(x => x === l)).toHaveLength(1); expect(got.indexOf('买 BTC')).toBeLessThan(got.indexOf('复盘'));
  expect(mergeText('', '今天', '今天不错')).toBe('今天不错'); expect(mergeText('一\n二\n三', '一\n三', '一\n二\n三\n四')).toBe('一\n三\n四');
});
it('谁来合都一样，合过的再合也不会变长', () => {
  let seed = 9; const rnd = (n: number) => (seed = seed * 16807 % 2147483647) % n, line = () => `第 ${rnd(12)} 句`; for (let i = 0; i < 3000; i++) {
    const base = Array.from({ length: rnd(5) }, line), edit = () => { const l = [...base]; for (let k = rnd(4); k > 0; k--) if (rnd(3)) l.splice(rnd(l.length + 1), 0, line()); else l.splice(rnd(l.length + 1), 1); return l.join('\n'); }, o = base.join('\n'), a = edit(), b = edit(), m = mergeText(o, a, b);
    expect(mergeText(o, b, a)).toBe(m); for (const s of [a, b]) for (const l of s.split('\n')) if (l && !base.includes(l)) expect(m).toContain(l); let again = m; for (let k = 0; k < 40; k++) again = mergeText(o, again, k % 2 ? a : b); expect(again.length).toBeLessThanOrEqual((a.length + b.length) * 1.5 + 2); expect(mergeText(o, m, m)).toBe(m);
  }
});
it('一样的行也算各自写的，不会少；代码块不会拆坏', () => {
  const o = '10:00\n继续拿着', m = mergeText(o, `${o}\n11:00\n继续拿着`, `09 早盘\n${o}`); expect(m).toBe('09 早盘\n10:00\n继续拿着\n11:00\n继续拿着'); const code = mergeText('看法', '看法\n```\na\n```', '看法\n```\nb\n```'); expect(code.split('\n').filter(l => l === '```')).toHaveLength(2); expect(code).toMatch(/```\n[ab]\n[ab]\n```$/);
  let seed = 77; const rnd = (n: number) => (seed = seed * 16807 % 2147483647) % n, line = () => 'abcd'[rnd(4)]!, count = (s: string[], l: string) => s.filter(x => x === l).length; for (let i = 0; i < 3000; i++) {
    const base = Array.from({ length: rnd(7) }, line), add = () => { const l = [...base]; for (let k = rnd(4); k > 0; k--) l.splice(rnd(l.length + 1), 0, line()); return l; }, a = add(), b = add(), s = [a, b].map(x => x.join('\n')) as [string, string], m = mergeText(base.join('\n'), ...s), got = m.split('\n'); expect(mergeText(base.join('\n'), s[1], s[0])).toBe(m);
    for (const l of 'abcd') expect(count(got, l)).toBeGreaterThanOrEqual(Math.max(count(a, l), count(b, l))); expect(got.length).toBeLessThanOrEqual(Math.max(1, a.length + b.length)); let again = m; for (let k = 0; k < 6; k++) again = mergeText(base.join('\n'), again, s[k % 2]!); expect(again.split('\n').length).toBeLessThanOrEqual(2 * (a.length + b.length) + 1);
  }
});
it('两边各加很多标签，合完还存得进去', () => { const tags = (p: string) => Array.from({ length: 30 }, (_, i) => `${p}${i}`), a = E({ tags: tags('a') }), b = E({ edited: 2, tags: tags('b') }), m = mergeEntry(undefined, a, b); expect(isJournalEntry(m)).toBe(true); expect(mergeEntry(undefined, b, a)).toEqual(m); });
it('别处选的时区送到了，账本从下一个零点才换', () => {
  const ny = 'America/New_York', now = Date.parse('2027-12-10T17:00:00Z'), mine = [{ zone: ny, from: 0 }], want = [{ zone: ny, from: 0 }, { zone: 'Pacific/Auckland', from: now - 7 * 864e5, chosen: true }], used = followZones(mine, want, now); expect(dayIn(want)(now)).toBe('2027-12-11'); expect(dayIn(used)(now)).toBe('2027-12-10'); expect(used.at(-1)!.zone).toBe('Pacific/Auckland'); expect(followZones(used, want, now + 1000)).toBe(used); expect(dayIn(followZones(used, mine, now))(now + 2 * 864e5)).toBe(dayIn(mine)(now + 2 * 864e5));
});
it('心情、标签、评分分开合；抄来的盈亏不算改动', () => {
  const o = E({ tags: ['按计划'], score: 3 }), a = E({ edited: 5, tags: ['按计划', '追高'], score: 3, mood: 'calm' }), b = E({ edited: 9, tags: [], score: 5 }), m = mergeEntry(o, a, b); expect(m).toMatchObject({ edited: 9, tags: ['追高'], score: 5, mood: 'calm' }); expect(mergeEntry(o, b, a)).toEqual(m);
  const trade = { symbol: 'hl:BTC', side: 1 as const, from: 1, to: 2, made: 3 }; expect(mergeEntry(o, { ...o, trade }, b)).toMatchObject({ score: 5, trade });
});
it('一台删了、另一台改了，留改过的；只有删的一边变了才算删', () => {
  const o = E({ text: '原来' }), gone = E({ edited: 8, gone: 8 }); expect(mergeEntry(o, gone, E({ edited: 5, text: '改过' }))).toMatchObject({ text: '改过' }); expect(mergeEntry(o, gone, o).gone).toBe(8); expect(mergeEntry(o, o, gone).gone).toBe(8);
});
it('坏的内容不会盖掉好的', () => { const good = JSON.stringify(E({ text: '好' })); expect(mergeJournal('jday:2027-01-01', null, good, '{坏')).toBe(good); expect(mergeJournal('jday:2027-01-01', null, good, '{"edited":"x"}')).toBe(good); for (const k of ['jday:x', 'jtr:', 'jset:other', 'jtr:<a>']) expect(isJournalKey(k)).toBe(false); });
it('换时区明天才生效，以前的日子不变；夏令时那天也算得对', () => {
  const ny = 'America/New_York', bj = 'Asia/Shanghai', now = Date.parse('2027-01-10T15:00:00Z'), z = changeZone([{ zone: ny, from: 0 }], bj, now), day = dayIn(z); expect(isZones(z)).toBe(true); expect(z[1]!.from).toBe(Date.parse('2027-01-11T05:00:00Z')); expect(day(now)).toBe('2027-01-10'); expect(day(z[1]!.from - 1)).toBe('2027-01-10'); expect(day(z[1]!.from)).toBe('2027-01-11');
  let last = ''; for (let t = now - 864e5; t < now + 5 * 864e5; t += 9e5) { const d = day(t); expect(d >= last).toBe(true); last = d; } expect(changeZone(z, ny, now)).toEqual([{ zone: ny, from: 0, chosen: true }]);
  const spring = Date.parse('2027-03-14T05:30:00Z'); expect(nextMidnight(ny, spring) - Date.parse('2027-03-14T05:00:00Z')).toBe(23 * 36e5); expect(nextMidnight('Asia/Kolkata', Date.parse('2027-01-01T00:00:00Z'))).toBe(Date.parse('2027-01-01T18:30:00Z')); const own = [{ zone: bj, from: 0, chosen: true }], auto = [{ zone: ny, from: 0 }]; expect(mergeZones(own, auto)).toBe(own); expect(mergeZones(auto, own)).toBe(own);
});
const fill = (n: number, v: Partial<PaperFill>): PaperFill => ({ n, symbol: 'hl:BTC', side: 1, qty: 1, price: 100, fee: 1, at: n * 1000, why: 'hand', how: 'live', open: true, pos: 'p', group: 'g', ...v });
it('分几次开、分几次平算一笔；没平完的不算', () => {
  const fills = [fill(1, {}), fill(2, { price: 110 }), fill(3, { side: -1, open: false, price: 120, entry: 105, profit: 13 }), fill(4, { side: -1, open: false, price: 130, entry: 105, profit: 23, why: 'take' }), fill(5, { group: 'h' })], [t, ...rest] = paperTrades(fills, 'a', 'r'); expect(rest).toEqual([]);
  expect(t).toMatchObject({ group: 'g', root: 'r', qty: 2, entry: 105, exit: 125, made: 36, fee: 4, cost: 210, into: 1, out: 4, from: 1000, to: 4000, why: 'take' }); expect(fillChange(fills[2]!)).toBe(14); expect(fillChange(fills[0]!)).toBe(-1);
});
it('统计、按天、筛选', () => {
  const T = (made: number, to: number, more: Partial<PaperTrade> = {}): PaperTrade => ({ group: `g${to}`, account: 'a', root: 'a', symbol: 'hl:BTC', side: 1, qty: 1, entry: 1, exit: 1, from: 0, to, made, fee: 1, cost: 100, into: 1, out: 2, why: 'hand', ...more }), all = [T(30, 1), T(-10, 2), T(-15, 3), T(0, 4), T(20, 864e5, { side: -1, root: 'b' })], s = paperStats(all);
  expect(s).toMatchObject({ count: 5, wins: 2, losses: 2, rate: 0.4, factor: 2, net: 25, avgWin: 25, avgLoss: 12.5, ratio: 2, drop: 25, fee: 5 }); expect(s.line.at(-1)).toEqual([864e5, 25]); expect(paperStats([T(5, 1)]).factor).toBeUndefined(); const day = dayIn([{ zone: 'UTC', from: 0 }]); expect(paperDays(all, day).get('1970-01-01')).toMatchObject({ count: 4, made: 5, wins: 1 });
  const note = (g: string) => g === 'g1' ? E({ tags: ['追高'], score: 2 }) : undefined; expect(pickTrades(all, { tags: ['追高'] }, note, day)).toHaveLength(1); expect(pickTrades(all, { side: -1, accounts: ['b'] }, note, day)).toHaveLength(1); expect(pickTrades(all, { to: '1970-01-01', end: 'lose' }, note, day)).toHaveLength(2);
});
it('导出时，像公式的字不会被 Excel 执行，正常的负数不动', () => { expect(toCsv([['=1+1', '-5.20', '@a', 'a,"b"', -3, undefined]])).toBe('\ufeff\'=1+1,-5.20,\'@a,"a,""b""",-3,\r\n'); });
