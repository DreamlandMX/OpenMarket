import { expect, it } from 'vitest';
import { bound, landing, wrap } from '../src/shell/Wheel.tsx';
it('慢慢松手停在最近的，甩得快就多走几个，最多走定好的格数', () => { expect(landing(2.4, 0, 9, 8)).toBe(2); expect(landing(2.6, 0.0005, 9, 8)).toBe(3); expect(landing(2, 0.02, 20, 8)).toBe(5); expect(landing(2, 0.5, 20, 2)).toBe(4); });
it('首尾相连：最后一个再往后是第一个，第一个往前是最后一个', () => { expect(wrap(landing(8, 0.007, 9, 8), 9)).toBe(0); expect(wrap(landing(0, -0.007, 9, 8), 9)).toBe(8); expect(wrap(-10, 9)).toBe(8); expect(wrap(27, 9)).toBe(0); expect(bound(12.5, 9)).toBe(12.5); });
it('只有一两个时不转圈，拉过头越拉越紧', () => { expect(landing(1, 1, 2, 8)).toBe(1); expect(landing(0, -1, 2, 8)).toBe(0); expect(bound(-1, 2)).toBeCloseTo(-0.35); expect(bound(-50, 2)).toBe(-0.9); expect(bound(2, 2)).toBeCloseTo(1.35); });
