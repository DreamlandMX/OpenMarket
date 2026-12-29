import { expect, it } from 'vitest';
import { outsideFetch, plainer, shut } from '../src/faraway.ts';
it('不让网页读的网站不去试，别的照常', async () => {
  expect(shut('https://query1.finance.yahoo.com/v8/x')).toBe(true); expect(shut('https://data.sec.gov/api/xbrl/companyfacts/CIK1.json')).toBe(true); expect(shut('https://data.sec.gov/submissions/CIK1.json')).toBe(false); expect(shut('https://www.deribit.com/api')).toBe(false);
  await expect(outsideFetch('https://home.treasury.gov/a')).rejects.toThrow('不让手机网页读取');
});
it('只有真的因为这个取不到时才换说法', () => { expect(plainer('GET', '/api/yields?area=us', 502)).toContain('美国财政部'); expect(plainer('GET', '/api/yields?area=eu', 502)).toBeUndefined(); expect(plainer('GET', '/api/ipos', 200)).toBeUndefined(); expect(plainer('GET', '/api/candles?symbol=a', 502)).toBeUndefined(); });
