import { expect, it, vi } from 'vitest';
import { newPaper, type PaperAccount } from '@om/shared';
vi.mock('klinecharts', () => ({ registerOverlay() {}, registerFigure() {}, registerYAxis() {}, registerIndicator() {} }));
const { PaperLines, paperRows } = await import('./paperLines.ts');
const held = (run = false): PaperAccount => ({ ...newPaper(run ? 'b' : 'a', '账户', 1), positions: [{ id: 'p1', group: 'g', symbol: 'hl:BTC', side: 1, qty: 0.5, price: 100, at: 1, last: 101, fee: 0, made: 0, stop: 90, take: 120 }], orders: [{ id: 'o1', no: 1, symbol: 'hl:BTC', side: 1, type: 'limit', qty: 1, price: 80, at: 1, group: 'g' }], ...(run && { run: { name: '均线' } }) } as unknown as PaperAccount);
it('只画这个品种的；手动的能拖、能点叉，策略的只看', () => {
  const rows = paperRows(held(), 'hl:BTC'); expect(rows.map(r => r.value)).toEqual([100, 90, 120, 80]); expect(rows.filter(r => r.drag).map(r => r.drag)).toEqual([{ account: 'a', pos: 'p1', what: 'stop' }, { account: 'a', pos: 'p1', what: 'take' }]); expect(rows.map(r => r.shut)).toEqual([{ do: 'close', account: 'a', pos: 'p1' }, { do: 'guard', account: 'a', pos: 'p1', stop: null }, { do: 'guard', account: 'a', pos: 'p1', take: null }, { do: 'cancel', account: 'a', order: 'o1' }]);
  expect(rows[0]!.made).toBe(0.5); expect(rows[1]!.made).toBeLessThan(-5); expect(paperRows(held(true), 'hl:BTC').some(r => r.drag || r.shut)).toBe(false); expect(paperRows(held(), 'hl:ETH')).toEqual([]); expect(paperRows(undefined, 'hl:BTC')).toEqual([]);
});
it('拖完先退回原位，再去问要不要改；没动过不问；标签跟着线的高度走', () => {
  interface Made { id: string; points: { value: number }[]; onPressedMoveEnd?: (e: unknown) => void; lock: boolean; extendData: { spot: (y: number, h: number) => void } } let made: Made[] = []; const k = { removeOverlay() { made = []; }, createOverlay(x: Made[]) { made = x; } }, moved = vi.fn(), l = new PaperLines(() => '#fff', moved); l.attach(k as never); l.sync(paperRows(held(), 'hl:BTC'), 1);
  const at = (v: number) => made.find(x => x.id === 'paper-p1-stop')!.onPressedMoveEnd!({ overlay: { points: [{ value: v }] } }); expect(made.filter(x => !x.lock)).toHaveLength(2); at(90.01); expect(moved).not.toHaveBeenCalled(); at(91.26); expect(moved).toHaveBeenCalledWith({ account: 'a', pos: 'p1', what: 'stop' }, 91.3); expect(made.find(x => x.id === 'paper-p1-stop')!.points[0]!.value).toBe(90);
  const style = { visibility: '', setProperty: vi.fn() }; l.tag('p1-stop', { style } as never); expect(style.visibility).toBe('hidden'); const spot = made.find(x => x.id === 'paper-p1-stop')!.extendData.spot; spot(50.4, 300); expect(style.visibility).toBe(''); expect(style.setProperty).toHaveBeenCalledWith('--y', '50px'); spot(-3, 300); expect(style.visibility).toBe('hidden');
});
