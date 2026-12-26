import { expect, it } from 'vitest';
import { changesOf } from './pageSettings.ts';
import { Settle } from './settle.ts';
/** 一个窗口：拿到别处改的以后，按自己的写法再存一遍 */
const windowOf = (form: (v: string) => string) => { const s = new Settle(); let last: Record<string, string> = {}, box: Record<string, string> = {}; return { s, take(v: string, t: number) { if (last.a !== v) { last = { a: v }; box = { a: form(v) }; s.took(['a'], t); } }, put(v: string) { box = { a: v }; }, send(t: number) { const now = s.read(box, last, t), p = changesOf(last, now); if (!p) return; s.sent(p.set); last = now; return p.set.a; } }; };
it('新旧两个页面写法不同，不会一直互相改', () => {
  const old = windowOf(v => v.replace('+规则', '')), now = windowOf(v => v.includes('+规则') ? v : `${v}+规则`); let back = '甲', turns = 0;
  for (let t = 1000; t < 30_000; t += 250) for (const w of [old, now]) { w.take(back, t); const v = w.send(t); if (v !== undefined) { back = v; turns++; } }
  expect(turns).toBeLessThan(6);
});
it('人改的照样送，改回以前送过的也送', () => {
  const w = windowOf(v => v); w.take('甲', 1000); w.s.touch(1500); w.put('乙'); expect(w.send(1600)).toBe('乙'); w.take('甲', 2000); w.s.touch(2500); w.put('乙'); expect(w.send(2600)).toBe('乙');
});
it('过了一会儿自己变的也送', () => { const w = windowOf(v => v); w.take('甲', 1000); w.put('乙'); expect(w.send(1200)).toBe('乙'); w.take('甲', 2000); w.put('乙'); expect(w.send(2200)).toBe(undefined); w.put('丙'); expect(w.send(2400)).toBe('丙'); w.take('甲', 3000); w.put('乙'); expect(w.send(9000)).toBe('乙'); });
