import { expect, it } from 'vitest';
import { ema, type Candle, type Instrument } from '@om/shared';
import { infoOf, pack } from './market.ts';
import type { Plot } from './result.ts';
import { runScript } from './run.ts';

const H = 3_600_000, inst: Instrument = { id: 'hl:BTC', code: 'BTC', name: 'BTC', kind: 'crypto-perp', underlying: 'BTC', priceTick: 1, pricePrecision: 0, volumePrecision: 2, session: '24x7' };
// 中间断开三天，像周末休市
const BARS: Candle[] = Array.from({ length: 400 }, (_, i) => { const p = 100 + Math.sin(i / 9) * 8 + (i * 7919 % 13) / 7; return { time: 1_700_006_400_000 + i * H + (i >= 200 ? 72 * H : 0), open: p - 1, close: i % 3 ? p : p - 2, high: p + 1, low: p - 3, volume: 10 + i % 7 }; });
const run = (body: string, bars = BARS, quick = true) => runScript({ source: `//@version=6\nimport PineCoders/ConditionalAverages/2 as PCca\nindicator("库")\n${body}`, inputs: {}, bars: pack(bars, '1h'), info: infoOf(inst), timeframe: '60' }, async () => { throw new Error('没有行情'); }, { quick, slow: 0 });
const values = (r: Awaited<ReturnType<typeof run>>) => r.layers.filter((l): l is Plot => l.kind === 'plot').map(l => l.values);
const near = (got: readonly number[], want: number[]) => { expect(got).toHaveLength(want.length); want.forEach((w, i) => { if (Number.isNaN(w)) expect(got[i], `第 ${i} 根`).toBeNaN(); else expect(got[i], `第 ${i} 根`).toBeCloseTo(w, 5); }); };
/** 不看库的写法，按说明从头算：时间窗里的，和最近 min 根，取多的那个 */
const windowed = (src: (b: Candle) => number, ms: number, min: number, bars = BARS) => bars.map((b, i) => { let from = i; while (from > 0 && (b.time - bars[from - 1]!.time < ms || i - from + 1 < min)) from--; return i + 1 < min ? NaN : bars.slice(from, i + 1).reduce((n, x) => n + src(x), 0); });
const BODY = 'pv = PCca.totalForTimeWhen(close * volume, 24 * 60 * 60 * 1000, true, 10)\nv = PCca.totalForTimeWhen(volume, 24 * 60 * 60 * 1000, true, 10)\nplot(pv / v)\nplot(PCca.totalForTimeWhen(volume, 7 * 24 * 60 * 60 * 1000))\nplot(ta.ema(close, 8))';

it('import 库里的滚动合计和自己算的一样，中间休市也对', async () => {
  const [vwap, week, line] = values(await run(BODY)), pv = windowed(b => b.close * b.volume, 24 * H, 10), v = windowed(b => b.volume, 24 * H, 10);
  near(vwap!, pv.map((x, i) => x / v[i]!)); near(week!, windowed(b => b.volume, 168 * H, 1)); expect(line!.at(-1)!).toBeCloseTo(ema(BARS.map(b => b.close), 8).at(-1)!, 5);
});
it('提速和不提速一样；最后一根变动时不重复累加', async () => {
  expect(values(await run(BODY))).toEqual(values(await run(BODY, BARS, false)));
  const moved = [...BARS.slice(0, -1), { ...BARS.at(-1)!, close: 130, high: 131, volume: 40 }], next = [...moved, { ...moved.at(-1)!, time: moved.at(-1)!.time + H, volume: 3 }];
  await run(BODY); for (const bars of [moved, moved, next]) near(values(await run(BODY, bars))[1]!, windowed(b => b.volume, 168 * H, 1, bars));
});
it('库里另外几个函数', async () => {
  const [all, last, within, since, day] = values(await run('up = close > open\nplot(PCca.avgWhen(volume, up))\nplot(PCca.avgWhenLast(volume, up, 5))\nplot(PCca.avgWhenInLast(volume, up, 20))\nplot(PCca.avgSince(volume, bar_index % 50 == 0))\nplot(PCca.avgForTimeWhen(volume, 86400000, up, 3))')), mean = (l: Candle[]) => l.reduce((n, b) => n + b.volume, 0) / l.length, up = BARS.filter(b => b.close > b.open), end = BARS.at(-1)!;
  expect(all!.at(-1)!).toBeCloseTo(mean(up), 5); expect(last!.at(-1)!).toBeCloseTo(mean(up.slice(-5)), 5); expect(within!.at(-1)!).toBeCloseTo(mean(BARS.slice(-20).filter(b => b.close > b.open)), 5);
  expect(since!.at(-1)!).toBeCloseTo(mean(BARS.slice(350)), 5); expect(day!.at(-1)!).toBeCloseTo(mean(up.filter(b => end.time - b.time < 24 * H)), 5);
});
it('数字格式里点后面不是 # 或 0 时，小数点不丢；正常的格式不变', async () => {
  const r = await run('f(x, s) => str.tostring(x, s)\nif barstate.islast\n    label.new(bar_index, close, f(30.12, "#.2") + " " + f(-0.4, "#.2%") + " " + f(5, "0.") + " " + f(30.126, "#.##") + " " + f(1234.5, "#,##0.0") + " " + f(30.12, "#") + " " + f(1.5, format.percent) + " " + str.tostring(true))');
  expect(r.drawings.main.labels.concat(r.drawings.sub.labels).map(l => l.text)).toEqual(['30.2 -40.2% 5. 30.13 1,234.5 30 1.50% true']);
});
