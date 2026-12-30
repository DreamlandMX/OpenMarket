import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Rest } from '../src/rest.ts';

beforeEach(() => { vi.useFakeTimers(); }); afterEach(() => { vi.useRealTimers(); });
const sub = (symbol: string, op = 'sub') => JSON.stringify({ op, channel: 'quote', symbol });
const setup = () => { const said: string[] = [], back = vi.fn(), line = { hear: (t: string) => { const m = JSON.parse(t); said.push(`${m.op} ${m.symbol}`); } }, rest = new Rest<typeof line>(20_000, back); return { said, back, line, rest }; };

it('离开 20 秒后退订，回来再订上，并让页面补缺的', () => {
  const { said, back, line, rest } = setup(); rest.hear(line, sub('a')); rest.hear(line, sub('b')); said.length = 0;
  rest.hidden(); vi.advanceTimersByTime(19_000); expect(said).toEqual([]); vi.advanceTimersByTime(2000); expect(said).toEqual(['unsub a', 'unsub b']);
  said.length = 0; rest.shown(); expect(said).toEqual(['sub a', 'sub b']); expect(back).toHaveBeenCalledTimes(1);
});
it('很快就回来，什么都不动', () => { const { said, back, line, rest } = setup(); rest.hear(line, sub('a')); said.length = 0; rest.hidden(); vi.advanceTimersByTime(5000); rest.shown(); vi.advanceTimersByTime(60_000); expect(said).toEqual([]); expect(back).not.toHaveBeenCalled(); });
it('停着的时候页面又订又退，回来只订最后要的；关掉的页面不再管', () => {
  const { said, line, rest } = setup(); rest.hear(line, sub('a')); rest.hidden(); vi.advanceTimersByTime(20_000); said.length = 0;
  rest.hear(line, sub('b')); rest.hear(line, sub('a', 'unsub')); expect(said).toEqual([]); rest.shown(); expect(said).toEqual(['sub b']);
  rest.drop(line); said.length = 0; rest.hidden(); vi.advanceTimersByTime(20_000); expect(said).toEqual([]);
});
