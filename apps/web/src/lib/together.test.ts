import { expect, it } from 'vitest';
import { settleTogether, type Held, type Member } from './together.ts';

const m = (key: string, text: string, group = 's'): Member => ({ key, group, text }), truth = (text: string, group = 's') => new Map([[group, text]]), took = (held: Map<string, Held>, key: string, text: string, now = 0) => held.set(key, { group: 's', own: text, truth: text, wait: now + 1500 });
it('第一次用上时换成存好的，之后谁改了以谁为准，别的跟着变', () => {
  const held = new Map<string, Held>(); let r = settleTogether([m('a', '旧1'), m('b', '旧2')], truth('一'), held, 0); expect(r.take).toEqual(['a', 'b']); expect(r.push.size).toBe(0); took(held, 'a', '一'); took(held, 'b', '一');
  r = settleTogether([m('a', '一'), m('b', '一')], truth('一'), held, 10); expect(r).toMatchObject({ take: [], later: false });
  r = settleTogether([m('a', '一'), m('b', '二')], truth('一'), held, 20); expect([...r.push]).toEqual([['s', 'b']]); expect(r.take).toEqual(['a']);
});
it('刚换上去、脚本和指标还没一起到时，不会当成改动存回去', () => {
  const held = new Map<string, Held>(); took(held, 'a', '新'); expect(settleTogether([m('a', '半新半旧')], truth('新'), held, 100)).toMatchObject({ take: [], later: true }); expect(settleTogether([m('a', '半新半旧')], truth('新'), held, 100).push.size).toBe(0);
  // 脚本太多放不下，等够了就认了，也不去改存好的
  expect(settleTogether([m('a', '少一个')], truth('新'), held, 2000).push.size).toBe(0); expect(settleTogether([m('a', '少一个')], truth('新'), held, 3000)).toMatchObject({ take: [] });
  // 之后真的改了才算
  expect(settleTogether([m('a', '自己改的')], truth('新'), held, 4000).push.get('s')).toBe('a');
});
it('跳过了删掉的脚本以后，自己再改仍然算数', () => {
  const held = new Map<string, Held>([['a', { group: 's', own: '少脚本', truth: '全', wait: 1500 }]]); settleTogether([m('a', '少脚本')], truth('全'), held, 10); expect(settleTogether([m('a', '又改')], truth('全'), held, 20).push.get('s')).toBe('a');
});
it('别的窗口改了：图先到、存好的后到，都不会退回旧的', () => {
  const held = new Map<string, Held>([['a', { group: 's', own: '一', truth: '一' }]]); let r = settleTogether([m('a', '二')], truth('一'), held, 0, true); expect(r.push.size + r.take.length).toBe(0);
  r = settleTogether([m('a', '二')], truth('一'), held, 10); expect(r.push.size + r.take.length).toBe(0); r = settleTogether([m('a', '二')], truth('二'), held, 20); expect(r.push.size + r.take.length).toBe(0);
  expect(settleTogether([m('a', '二')], truth('三'), held, 30).take).toEqual(['a']);
});
it('同一屏一起变：没有存好的那份时，以选中的那张为准；换了一套要重新对', () => {
  const held = new Map<string, Held>(), r = settleTogether([m('b', '乙', 'd'), m('a', '甲', 'd')], new Map(), held, 0); expect(r.push.get('d')).toBe('b'); expect(r.take).toEqual(['a']);
  held.set('a', { group: 'd', own: '甲', truth: '甲' }); expect(settleTogether([m('a', '甲')], truth('新一套'), held, 0).take).toEqual(['a']);
});
/** 两个窗口、每个窗口两张图，随便乱改，消息先后到得不一样。停手以后都要停下来，而且变成一样的 */
it('怎么乱改都会停下来，不会互相改来改去', () => {
  let seed = 7; const rand = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  for (let round = 0; round < 400; round++) {
    let now = 0, server = 'a'; const mail: { to: number; at: number; text: string }[] = [];
    const wins = [0, 1].map(() => ({ truth: 'a', held: new Map<string, Held>(), charts: ['a', 'a'], landing: [] as { n: number; at: number; text: string }[] }));
    const step = (w: number) => { const x = wins[w]!, members = x.charts.map((text, n) => ({ key: `${n}`, group: 'g', text })), { push, take } = settleTogether(members, new Map([['g', x.truth]]), x.held, now);
      for (const [, key] of push) { x.truth = x.charts[Number(key)]!; server = x.truth; mail.push({ to: 1 - w, at: now + 100 + rand(900), text: server }); }
      for (const key of take) { x.held.set(key, { group: 'g', own: x.truth, truth: x.truth, wait: now + 1500 }); x.landing.push({ n: Number(key), at: now + rand(400), text: x.truth }); }
      return push.size + take.length; };
    let quiet = 0, moves = 0;
    for (let t = 0; t < 600 && quiet < 40; t++) {
      now += 50; if (t < 20 && rand(4) === 0) wins[rand(2)]!.charts[rand(2)] = `v${round}-${t}`;
      for (const m of mail.splice(0)) if (m.at <= now) wins[m.to]!.truth = server; else mail.push(m);
      let did = 0; wins.forEach((x, w) => { for (const l of x.landing.splice(0)) if (l.at <= now) x.charts[l.n] = l.text; else x.landing.push(l); did += step(w); });
      moves += did; quiet = did || mail.length || t < 20 || wins.some(x => x.landing.length) ? 0 : quiet + 1;
    }
    expect(quiet, `第 ${round} 轮没有停下来`).toBe(40); expect(moves).toBeLessThan(200); expect(new Set(wins.flatMap(x => x.charts)).size, `第 ${round} 轮不一样`).toBe(1);
  }
});
