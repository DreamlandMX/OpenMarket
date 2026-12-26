import { expect, it } from 'vitest';
import type { Drawing } from './drawings.ts';
import { diffDrawings, isDrawingPatch, mergeDrawings, patchDrawings } from './drawsync.ts';
const line = (id: string, value = 1): Drawing => ({ id, tool: 'hline', points: [{ time: 1, value }], color: null, width: 1, dash: false }), [a, b, c, d] = ['a', 'b', 'c', 'd'].map(x => line(x)) as [Drawing, Drawing, Drawing, Drawing], ids = (l: Drawing[]) => l.map(x => x.id).join('');
it('改了什么：加、改、删、换次序，合回去和原来一样', () => {
  expect(diffDrawings([a, b], [{ ...a }, b])).toBeNull(); expect(diffDrawings([a, b], [a, b, c])).toEqual({ put: [c], drop: [] }); expect(diffDrawings([a, b], [line('a', 5)])).toEqual({ put: [line('a', 5)], drop: ['b'] });
  for (const now of [[], [b, a], [c, a, b], [a, d, b], [line('b', 9), a, c]]) { const p = diffDrawings([a, b], now)!; expect(isDrawingPatch(p)).toBe(true); expect(patchDrawings([a, b], p)).toEqual(now); }
});
it('两边一起改：各画各的都留着，删掉的不会回来，同一条用自己的', () => {
  expect(ids(mergeDrawings([a], [a, b], [a, c]))).toBe('acb'); expect(ids(mergeDrawings([a, b], [b], [a, b, c]))).toBe('bc'); expect(ids(mergeDrawings([a, b], [a, b, c], [b]))).toBe('bc');
  expect(mergeDrawings([a], [line('a', 2)], [line('a', 3)])).toEqual([line('a', 2)]); expect(ids(mergeDrawings([a, b], [b, a], [a, b, c]))).toBe('bac');
});
it('格式不对的拒绝', () => { for (const bad of [null, [], {}, { put: [a] }, { put: [a, a], drop: [] }, { put: [{ ...a, width: 9 }], drop: [] }, { put: [], drop: [1] }, { put: [], drop: [], order: 'a' }]) expect(isDrawingPatch(bad)).toBe(false); });
