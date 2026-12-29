import { expect, it } from 'vitest';
import { about, at, ruler } from '../src/spans.ts';
const MIN = 6e4, DAY = 864e5;
it('一屏能看多久', () => { expect(about(60 * MIN)).toBe('60 分钟'); expect(about(60 * 15 * MIN)).toBe('15 小时'); expect(about(20 * DAY)).toBe('20 天'); expect(about(60 * 7 * DAY)).toBe('14 个月'); expect(about(60 * 30 * DAY)).toBe('5 年'); });
it('刻度尺滑到哪就是几，不会超出范围', () => { const { step } = ruler(1440); expect(at(0, step, 1440)).toBe(1); expect(at(44 * step + 3, step, 1440)).toBe(45); expect(at(-50, step, 1440)).toBe(1); expect(at(1e6, step, 24)).toBe(24); });
