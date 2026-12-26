import { afterEach, expect, it, vi } from 'vitest';
afterEach(() => vi.unstubAllGlobals());
it('自带的自选表显示英文，存回去还是中文；自己取的名字不动', async () => {
  vi.stubGlobal('localStorage', { getItem: () => 'en' }); vi.stubGlobal('document', { documentElement: {} }); vi.resetModules();
  const { EN, house, houseBack, loadWords, say, t } = await import('./words.ts'); expect(EN).toBe(false); expect(house('自选列表')).toBe('自选列表');
  await loadWords(); const list = ['自选列表', '#股票', '#指数和商品', '#加密货币', '#成交量', '我的表', 'bitget:NVDAUSDT'];
  expect(list.map(house)).toEqual(['Watchlist', '#Stocks', '#Indices & commodities', '#Crypto', '#成交量', '我的表', 'bitget:NVDAUSDT']); expect(list.map(house).map(houseBack)).toEqual(list);
  expect(t('设置')).toBe('Settings'); expect(say('没有这个品种：hl:AAA')).toBe('No such symbol: hl:AAA');
});
