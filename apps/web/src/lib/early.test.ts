import { afterEach, expect, it, vi } from 'vitest';
import { askEarly, takeEarly } from './early.ts';

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
it('先要好的只用一次，没成功或放太久的不用', async () => {
  const get = vi.fn(async (p: string) => { if (p === '/断网') throw new Error('x'); return new Response('[]', { status: p === '/坏的' ? 500 : 200 }); }); vi.stubGlobal('fetch', get);
  askEarly('/a'); expect((await takeEarly('/a'))!.ok).toBe(true); expect(await takeEarly('/a')).toBeUndefined(); expect(await takeEarly('/没要过')).toBeUndefined(); expect(get).toHaveBeenCalledTimes(1);
  askEarly('/坏的'); expect(await takeEarly('/坏的')).toBeUndefined(); askEarly('/断网'); expect(await takeEarly('/断网')).toBeUndefined();
  vi.useFakeTimers(); askEarly('/a'); vi.setSystemTime(Date.now() + 11_000); expect(await takeEarly('/a')).toBeUndefined();
});
