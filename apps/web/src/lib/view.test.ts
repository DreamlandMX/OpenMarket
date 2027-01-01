import { afterEach, expect, test, vi } from 'vitest';
import { drawnLook, needOf, parseLook } from './watch.ts';

// 图表库一加载就要看 window
vi.stubGlobal('window', { navigator: { userAgent: '', platform: '' } });
const { DEFAULT, DESK_SIDE, DESK_TIMES, loadView, toDesk } = await import('./view.ts');

const saved = (v: unknown) => vi.stubGlobal('localStorage', { getItem: () => v === undefined ? null : JSON.stringify(v) });
afterEach(() => { vi.unstubAllGlobals(); });
const old = { version: 3, favorites: DEFAULT.favorites, sideWidth: 394, symbol: 'okx:BTC-USDT-SWAP', updown: 'red', look: { mark: true, hgrid: false, colors: { dark: { up: '#112233' } } }, watch: { columns: ['last', 'diff', 'pct', 'ext'], label: 'name', logo: true, spark: true, sort: null } };

test('换成新外观：没动过的换掉，自己设过的都还在', () => {
  saved(old); const v = loadView(true);
  expect(v.favorites).toEqual(DESK_TIMES); expect(v.sideWidth).toBe(DESK_SIDE); expect(v.look.mark).toBe(false); expect(v.watch.dense).toBe(true); expect(v.version).toBe(4);
  expect(v).toMatchObject({ symbol: 'okx:BTC-USDT-SWAP', updown: 'red', watch: { label: 'name', columns: ['last', 'diff', 'pct', 'ext'], spark: true }, look: { hgrid: false } }); expect(v.look.colors.dark.up).toBe('#112233');
});
test('挑过的周期和拖宽过的右边栏不动', () => { saved({ ...old, favorites: ['1m', '1h'], sideWidth: 520 }); const v = loadView(true); expect(v.favorites).toEqual(['1m', '1h']); expect(v.sideWidth).toBe(520); });
test('只换一次，自己改回去的不再变', () => {
  saved(old); const first = loadView(true), mine = { ...first, favorites: DEFAULT.favorites, sideWidth: 386, look: { ...first.look, mark: true }, watch: parseLook({ ...first.watch, dense: false }) };
  saved(mine); const v = loadView(true); expect(v.favorites).toEqual(DEFAULT.favorites); expect(v.sideWidth).toBe(386); expect(v.look.mark).toBe(true); expect(v.watch.dense).toBeUndefined();
});
test('新用户直接是新外观，手机照旧', () => {
  saved(undefined); expect(loadView(true)).toMatchObject({ favorites: DESK_TIMES, version: 4, watch: { dense: true } });
  const phone = loadView(false); expect(phone.favorites).toEqual(DEFAULT.favorites); expect(phone.look.mark).toBe(true); expect(phone.watch.dense).toBeUndefined(); expect(phone.version).toBe(3);
  saved(old); expect(loadView(false)).toMatchObject({ sideWidth: 394, favorites: DEFAULT.favorites, version: 3 });
});
test('坏掉的设置不会出错', () => { for (const v of [{}, { look: 3, watch: 'x', favorites: 'y', sideWidth: 'z' }]) expect(toDesk(v)).toMatchObject({ sideWidth: DESK_SIDE, favorites: DESK_TIMES }); });
test('紧凑时只收起盘外，小走势图留着，也能单独关', () => {
  const l = parseLook({ dense: true, sort: { by: 'ext', down: true } }), d = drawnLook(l); expect(d.columns).toEqual(['last', 'diff', 'pct']); expect(d.spark).toBe(true); expect(drawnLook({ ...l, spark: false }).spark).toBe(false); expect(d.sort).toBeNull(); expect(needOf(d.columns, false)).toBeLessThan(DESK_SIDE + 30);
  const { dense: _, ...rest } = l; expect(drawnLook(rest)).toEqual({ ...l, dense: undefined }); expect(drawnLook(rest).columns).toContain('ext');
});
