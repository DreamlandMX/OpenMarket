import { expect, it } from 'vitest';
import { Clock } from '../../server/src/clock.ts';
import { askTime } from '../src/rightTime.ts';

const reply = (off: number, down: string[] = []) => async (url: string) => {
  if (down.some(d => url.includes(d))) throw new Error('连不上'); const t = Date.now() + off;
  return Response.json(url.includes('bitget') ? { data: { serverTime: String(t) } } : url.includes('binance') ? { serverTime: t } : { server_time: t });
};

it('手机快了 10 分钟：按交易所的时间校准', async () => { const c = new Clock(); await askTime(c, reply(-600_000)); expect(Math.abs(c.off + 600_000)).toBeLessThan(2000); });
it('时间本来就准的不动；有一家连不上也能校准；只剩一家不信', async () => {
  const ok = new Clock(); await askTime(ok, reply(0)); expect(ok.off).toBe(0);
  const two = new Clock(); await askTime(two, reply(300_000, ['gateio'])); expect(Math.abs(two.off - 300_000)).toBeLessThan(2000);
  const one = new Clock(); await askTime(one, reply(300_000, ['gateio', 'bitget'])); expect(one.off).toBe(0);
});
