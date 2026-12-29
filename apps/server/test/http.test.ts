import { afterEach, expect, it, vi } from 'vitest';
import { fetchJson } from '../src/providers/http.ts';

const late = () => Promise.reject(new DOMException('The operation was aborted due to timeout', 'TimeoutError')), good = () => Promise.resolve(new Response('{"ok":1}'));
afterEach(() => { vi.unstubAllGlobals(); });
it('没有回音时再试一次，还是没有就说清楚是哪一家', async () => {
  const ask = vi.fn().mockImplementationOnce(late).mockImplementationOnce(good); vi.stubGlobal('fetch', ask); expect(await fetchJson('https://a.example/x')).toEqual({ ok: 1 }); expect(ask).toHaveBeenCalledTimes(2);
  const dead = vi.fn(late); vi.stubGlobal('fetch', dead); await expect(fetchJson('https://a.example/x')).rejects.toThrow('a.example 一直没有回应'); expect(dead).toHaveBeenCalledTimes(2);
});
it('页面不要了就不再试，别的错误也不重试', async () => {
  const gone = new AbortController(); gone.abort(); const ask = vi.fn(late); vi.stubGlobal('fetch', ask); await expect(fetchJson('https://a.example/x', { signal: gone.signal })).rejects.toThrow(); expect(ask).toHaveBeenCalledTimes(1);
  const bad = vi.fn(() => Promise.reject(new TypeError('fetch failed'))); vi.stubGlobal('fetch', bad); await expect(fetchJson('https://a.example/x')).rejects.toThrow('fetch failed'); expect(bad).toHaveBeenCalledTimes(1);
});
it('对方要我们等很久时马上报错，不干等', async () => {
  const ask = vi.fn(async () => new Response('', { status: 429, headers: { 'retry-after': '3600' } })); vi.stubGlobal('fetch', ask); await expect(fetchJson('https://a.example/x')).rejects.toThrow('a.example 返回 429'); expect(ask).toHaveBeenCalledTimes(1);
});
