import { it, expect } from 'vitest';
import { parseSharedList, publicListId, readPublicList } from '../src/tradingview.ts';

const page = (symbols: unknown, shared = true) => '<script type="application/prs.init-data+json">' +
  JSON.stringify({ sharedWatchlist: { list: { id: 123, name: '示例', symbols, shared, description: 'private extra' } } }) + '</script>';
it('accepts only public watchlist URLs and never forwards query or credentials', async () => {
  const id = publicListId(' https://cn.tradingview.com/watchlists/123/?x=extra#abc ');
  expect(id).toBe('123');
  for (const bad of ['http://www.tradingview.com/watchlists/123/', 'https://tradingview.com.evil.example/watchlists/123/', 'https://tradingview.com@evil.example/watchlists/123/', 'https://www.tradingview.com/chart/123/', null])
    expect(publicListId(bad)).toBeUndefined();
  const symbols = ['###股票', 'NASDAQ:NVDA', '###加密货币', 'BTCUSD'];
  expect(await readPublicList(id!, async (url, init) => {
    expect(url).toBe('https://www.tradingview.com/watchlists/123/');
    expect(init).toMatchObject({ credentials: 'omit', redirect: 'manual' });
    expect(init?.headers).toBeUndefined();
    return new Response(page(symbols));
  })).toEqual({ name: '示例', symbols });
});
it('rejects private, partial, malformed, redirected and missing pages', async () => {
  for (const s of [page([], false), page([1]), page(['a', null]), page(['x']).slice(0,-7), '<html>login</html>'])
    expect(parseSharedList(s, '123')).toBeUndefined();
  expect(parseSharedList(page([]), '999')).toBeUndefined();
  for (const status of [302,403,404]) expect(await readPublicList('123', async () => new Response(page([]), { status }))).toBeUndefined();
});
