import { expect, it } from 'vitest';
import { shuts, wayOf } from '../src/pull.ts';
import { caught } from '../src/spans.ts';
it('往下拖才算拖窗口，往旁边和往上都不算', () => { expect(wayOf(1, 2)).toBe(0); expect(wayOf(2, 9)).toBe('pull'); expect(wayOf(9, 2)).toBe('no'); expect(wayOf(-9, 5)).toBe('no'); expect(wayOf(0, -9)).toBe('no'); });
it('拖得远，或者甩得快才关', () => { expect(shuts(120, 0)).toBe(true); expect(shuts(60, 0.1)).toBe(false); expect(shuts(40, 0.9)).toBe(true); expect(shuts(10, 2)).toBe(false); });
it('正好在开高低收上才算吸住', () => {
  const bars = [{ open: 1, high: 4, low: 0.5, close: 2 }]; expect(caught(bars, { dataIndex: 0, value: 4 })).toBe('0 4'); expect(caught(bars, { dataIndex: 0, value: 3 })).toBe(''); expect(caught(bars, { dataIndex: 9, value: 4 })).toBe(''); expect(caught(bars, undefined)).toBe('');
});
