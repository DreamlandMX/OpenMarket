import { describe, expect, it } from 'vitest';
import { GROUPS, TOOLS } from '../panels/tools.ts';
import { cut, drawn, TOOL_ICONS, type ToolIcon } from './toolIcons.ts';

const RAIL: ToolIcon[] = ['cursor', 'curh', 'curv', 'curdot', 'curarrow', 'curshow', 'ruler', 'zoomin', 'zoomout', 'magnet', 'keep', 'lock', 'unlock', 'eye', 'eyeoff', 'eraser', 'trash', 'star'];
const all = (name: ToolIcon) => { const { label, ...paths } = drawn(name); return Object.values(paths).join('|') + label; };

describe('画图工具的图标', () => {
  it('每个工具和左边栏的开关都有图标，没有多余的', () => expect(new Set(TOOL_ICONS)).toEqual(new Set([...Object.keys(TOOLS), ...RAIL])));
  it('每两个图标都不一样', () => { const names = [...GROUPS.flatMap(g => g.sections.flatMap(([, t]) => t)), ...RAIL]; expect(new Set(names.map(all)).size).toBe(names.length); });
  it('算出来的坐标都是正常的数，不出格子', () => { for (const name of TOOL_ICONS) { const { main, soft, dash } = drawn(name); expect(main + soft + dash, name).not.toMatch(/NaN|undefined|Infinity/); for (const m of (main + soft + dash).matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)) for (const v of [Number(m[1]), Number(m[2])]) { expect(v, name).toBeGreaterThanOrEqual(2); expect(v, name).toBeLessThanOrEqual(26); } } });
  it('线到圆点边上断开', () => {
    expect(cut([[0, 0], [10, 0]], [[0, 0], [5, 0]], 1)).toBe('M1 0L4 0M6 0L10 0');
    expect(cut([[0, 0], [10, 0], [10, 10]], [], 1)).toBe('M0 0L10 0L10 10');
    expect(cut([[0, 0], [1, 0]], [[0, 0]], 2)).toBe('');
  });
});
