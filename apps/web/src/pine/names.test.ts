import { expect, it, vi } from 'vitest';
import type { Instrument } from '@om/shared';
import { infoOf, pack } from './market.ts';
import { rename } from './names.ts';
import type { Plot } from './result.ts';
import { runScript } from './run.ts';

const BTC: Instrument = { id: 'binance:BTCUSDT', code: 'BTC/USDT', name: 'BTC', kind: 'crypto-spot', underlying: 'BTC', priceTick: 0.01, pricePrecision: 2, volumePrecision: 2, session: '24x7' };
const job = (source: string, n: number) => ({ source, inputs: {}, bars: pack(Array.from({ length: n }, (_, i) => ({ time: 1_700_006_400_000 + i * 900_000, open: 1, high: 3, low: 1, close: 2, volume: 1 })), '15m'), info: infoOf(BTC), timeframe: '15' });
const none = async () => { throw new Error('没有行情'); };

it('自己的方法和内置名字相同，两种写法都能调用，内置的照常用', async () => {
  for (const name of ['display', 'shape', 'format', 'time', 'close']) {
    const r = await runScript(job(`//@version=6\nindicator("t")\nmethod ${name}(int id, int k) =>\n    id + k\nint y = 3\nplot(${name}(y, 4), "${name}(", display=display.all)\nplot(y.${name}(5), "b")\nplot(close + (time > 0 ? 1 : 0), "c")`, 5), none);
    expect(r.layers.map(l => (l as Plot).values.at(-1))).toEqual([7, 8, 3]); expect((r.layers[0] as Plot).title).toBe(`${name}(`);
  }
});
it('没有撞名的代码一个字都不动，字符串和注释也不动', () => {
  for (const s of ['display(int a) =>\n    a\nplot(display(1))', 'method size(int a) =>\n    a', '// method display(a) =>\nplot(1, display=display.none)', 's = "method display("']) expect(rename(s)).toBe(s);
  expect(rename('method display(int a) => a // display(1)\nx = display(display_own) + "display(1)"')).toBe('method display_own_(int a) => a // display(1)\nx = display_own_(display_own) + "display(1)"');
});
it('电脑忽然卡一下，不会被当成一直这么慢', async () => {
  // 每根 5 毫秒，算到 2 秒多时忽然停了 3 秒
  for (const kind of ['indicator', 'strategy']) for (const at of [450, 3200]) {
    let clock = 0, calls = 0; const spy = vi.spyOn(performance, 'now').mockImplementation(() => clock += ++calls === at ? 3000 : 5);
    try { const r = await runScript(job(`//@version=6\n${kind}("t")\nplot(close)`, 4000), none); expect(r.count).toBe(4000); } finally { spy.mockRestore(); }
  }
});
it('正数和负数各用一种格式', async () => {
  const r = await runScript(job(`//@version=6\nindicator("t", overlay=true)\nf = "+#.00;-#.00"\nif barstate.islast\n    label.new(bar_index, close, str.tostring(1.234, f) + " " + str.tostring(-1.234, f) + " " + str.tostring(0, "0.0;(0.0)") + " " + str.tostring(-2.5, "0.0;(0.0)") + " " + str.tostring(close - 4.5, f) + " " + str.tostring(-3.14159, "#.00"))`, 5), none);
  expect(r.drawings.main.labels[0]!.text).toBe('+1.23 -1.23 0.0 (2.5) -2.50 -3.14');
});
