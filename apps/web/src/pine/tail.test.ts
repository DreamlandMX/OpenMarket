import { expect, it, vi } from 'vitest';
import { nextTime, type Candle, type Interval } from '@om/shared';
import { fromTimeframe, pack } from './market.ts';
import type { Info } from './result.ts';
import { runScript } from './run.ts';

/* 取别的周期和品种的脚本，平时只更新尾巴。这里每走一步都和从头算的比，一个字都不能差 */
const info: Info = { ticker: 'BITGET:BTCUSDT', name: '比特币', tick: 0.01, digits: 2, currency: 'USDT', stock: false }, M = 9e5;
const noise = (seed: number) => () => (seed = seed * 1103515245 + 12345 & 0x7fffffff) / 0x7fffffff;
const walk = (n: number, seed: number): Candle[] => { const r = noise(seed); let p = 100; return Array.from({ length: n }, (_, i) => { const open = p, close = p += (r() - 0.5) * 2; return { time: 1.7e12 - 1.7e12 % 864e5 + i * M, open, close, high: Math.max(open, close) + r(), low: Math.min(open, close) - r(), volume: 10 + r() * 10 }; }); };
const group = (bars: readonly Candle[], i: Interval) => { const len = nextTime(i, 0), m = new Map<number, Candle>(); for (const b of bars) { const time = Math.floor(b.time / len) * len, h = m.get(time); if (!h) m.set(time, { ...b, time }); else Object.assign(h, { high: Math.max(h.high, b.high), low: Math.min(h.low, b.low), close: b.close, volume: h.volume + b.volume }); } return [...m.values()]; };
const text = (v: unknown) => JSON.stringify(v, (_, x: unknown) => typeof x === 'number' && !Number.isFinite(x) ? String(x) : x);

async function check(body: string, quick: boolean) {
  const own = walk(400, 7), other = walk(400, 9), source = `//@version=6\nindicator("t", overlay=true)\n${body}`, r = noise(3); let n = 320; const live = [own, other].map(all => all.slice(0, n).map(b => ({ ...b }))) as [Candle[], Candle[]];
  const fetch = (ticker: string, timeframe: string, from = 0) => Promise.resolve({ bars: pack(group(ticker.includes('ETH') ? live[1] : live[0], fromTimeframe(timeframe)!).filter(b => b.time >= from), fromTimeframe(timeframe)!), info }), job = () => ({ source, inputs: {}, bars: pack(live[0], '15m'), info, timeframe: '15' });
  let asks = 0; const counted: typeof fetch = (t, f, from) => { asks++; return fetch(t, f, from); };
  for (let k = 0; k < 24; k++) {
    if (k && k % 3 === 0) { live.forEach((l, i) => l.push({ ...[own, other][i]![n]! })); n++; } else if (k) for (const l of live) { const b = l.at(-1)!; b.close += r() - 0.5; b.high = Math.max(b.high, b.close); b.low = Math.min(b.low, b.close); b.volume++; }
    const a = text(await runScript(job(), counted, { slow: 0 })), seen = asks; expect(a, `第 ${k} 步`).toBe(text(await runScript({ ...job(), inputs: { no: 1 } }, fetch, { slow: Infinity }))); if (k && quick) expect(seen).toBeGreaterThan(0);
    // 上面那次把留着的状态换掉了，再算一次接上
    await runScript(job(), fetch, { slow: 0 });
  }
}
/** 留着状态一路走下去，和每步从头算的比 */
async function along(body: string) {
  const own = walk(400, 7), other = walk(400, 9), source = `//@version=6\nindicator("t", overlay=true)\n${body}`, steps: { bars: Candle[][] }[] = [], r = noise(5); let n = 320; const live = [own, other].map(all => all.slice(0, n).map(b => ({ ...b })));
  for (let k = 0; k < 30; k++) { if (k && k % 3 === 0) { live.forEach((l, i) => l.push({ ...[own, other][i]![n]! })); n++; } else if (k) for (const l of live) { const b = l.at(-1)!; b.close += r() - 0.5; b.high = Math.max(b.high, b.close); b.low = Math.min(b.low, b.close); b.volume++; } steps.push({ bars: live.map(l => l.map(b => ({ ...b }))) }); }
  const go = async (slow: number) => { const out: string[] = []; for (const { bars } of steps) out.push(text(await runScript({ source, inputs: {}, bars: pack(bars[0]!, '15m'), info, timeframe: '15' }, (t, f, from = 0) => { const i = fromTimeframe(f)!; return Promise.resolve({ bars: pack(group(t.includes('ETH') ? bars[1]! : bars[0]!, i).filter(b => b.time >= from), i), info }); }, { slow }))); return out; };
  const fast = await go(0), whole = await go(Infinity); const near = (v: string, w: string) => { let i = 0; while (i < v.length && v[i] === w[i]) i++; return v === w ? '' : `${v.slice(Math.max(0, i - 40), i + 40)} | ${w.slice(Math.max(0, i - 40), i + 40)}`; }; expect(fast.map((v, i) => near(v, whole[i]!))).toEqual(fast.map(() => ''));
}
const CASES: Record<string, string> = {
  '大周期，只用走完的': 'h = request.security(syminfo.tickerid, "60", ta.sma(close, 5)[1], lookahead=barmerge.lookahead_on)\nplot(h)',
  '大周期，会跟着跳的': 'h = request.security(syminfo.tickerid, "60", ta.ema(close, 5), lookahead=barmerge.lookahead_on)\nplot(h)',
  '大周期，默认写法': 'h = request.security(syminfo.tickerid, "240", ta.rsi(close, 3))\nplot(h)\nplot(ta.sma(h, 4))',
  '有变化时才给': 'h = request.security(syminfo.tickerid, "60", close, gaps=barmerge.gaps_on)\nplot(h, style=plot.style_circles)',
  '别的品种，同一个周期': 'h = request.security("BITGET:ETHUSDT", "15", close)\nplot(h - close)',
  '别的品种，大周期，一次要几个': '[a, b] = request.security("BITGET:ETHUSDT", "60", [high, ta.lowest(low, 4)])\nplot(a)\nplot(b)',
  '那边有会累加的变量和数组': 'f() =>\n    var float sum = 0.0\n    var array<float> list = array.new<float>()\n    sum := sum + volume\n    array.push(list, close)\n    if array.size(list) > 5\n        array.shift(list)\n    sum + array.avg(list)\nh = request.security(syminfo.tickerid, "60", f())\nplot(h)\nvar int n = 0\nn += 1\nplot(n)',
  '两处一起取，还画标签': 'a = request.security(syminfo.tickerid, "60", close[1], lookahead=barmerge.lookahead_on)\nb = request.security(syminfo.tickerid, "D", high)\nif ta.cross(close, a)\n    label.new(bar_index, high, str.tostring(a))\nplot(b)',
  '小周期': 'l = request.security_lower_tf(syminfo.tickerid, "15", close)\nplot(array.size(l))',
};
it.each(Object.entries(CASES))('只更新尾巴和从头算一样：%s', async (_, body) => { await along(body); }, 30_000);
it('中途换过参数再换回来，也一样', async () => { await check(CASES['大周期，默认写法']!, true); }, 30_000);

it('开着很久以后，取别的周期的脚本照样只更新尾巴，不会当成算太久', async () => {
  const own = walk(700, 7), source = '//@version=6\nindicator("t", overlay=true)\nplot(request.security(syminfo.tickerid, "15", ta.sma(close, 5)))\nplot(request.security(syminfo.tickerid, "60", close))', real = performance.now.bind(performance); let late = 0, asks: number[] = []; const clock = vi.spyOn(performance, 'now').mockImplementation(() => real() + late);
  try { for (let k = 0; k < 4; k++) { own.at(-1)!.close += 0.1; const r = await runScript({ source, inputs: {}, bars: pack(own, '15m'), info, timeframe: '15' }, (_t, f, from = 0) => { asks.push(from); const i = fromTimeframe(f)!; return Promise.resolve({ bars: pack(group(own, i).filter(b => b.time >= from), i), info }); }, { slow: 0 }); expect(r.first).toBe(own[0]!.time); if (k) expect(Math.min(...asks)).toBeGreaterThan(own[600]!.time); asks = []; late += 60_000; } } finally { clock.mockRestore(); }
});
