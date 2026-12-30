import { describe, expect, it } from 'vitest';
import { markSize } from './Watermark.tsx';
import { backdrop, colorIn, inkOn, moveOf, parseChartLook, readColor, USUAL, withColor, type Skin } from './look.ts';

const skin = (look: Partial<typeof USUAL>, theme: 'dark' | 'light' = 'dark'): Skin => ({ theme, updown: 'green', look: { ...USUAL, ...look } });
describe('图表设置', () => {
  it('没存过或存坏了时用默认', () => { for (const v of [undefined, null, 3, 'x', [], { body: 1, textSize: 99, legBack: 50, legDay: 'yes', colors: { dark: { up: 'red', nope: '#ffffff' } } }, { colors: 5 }]) expect(parseChartLook(v)).toEqual(USUAL); });
  it('存过的原样读回', () => { const v = withColor({ ...USUAL, body: false, textSize: 14, legBack: 0, legOhlc: false, legDay: true }, 'light', 'bg', '#ffeedd'); expect(parseChartLook(JSON.parse(JSON.stringify(v)))).toEqual(v); });
  it('两个主题的颜色分开，选回默认就不再存', () => { const v = withColor(USUAL, 'dark', 'up', '#112233'); expect(v.colors).toEqual({ dark: { up: '#112233' }, light: {} }); expect(withColor(v, 'dark', 'up', null)).toEqual(USUAL); });
  it('边框和影线跟着实体', () => { expect(colorIn({}, 'upWick')).toBe('--up'); expect(colorIn({ up: '#112233' }, 'upWick')).toBe('#112233'); expect(colorIn({ up: '#112233', upWick: '#445566' }, 'upWick')).toBe('#445566'); });
  it('色号写法', () => { expect(readColor(' #FfA ')).toBe('#ffffaa'); expect(readColor('12ab34')).toBe('#12ab34'); for (const v of ['', '#12', 'red', '#12345g']) expect(readColor(v)).toBeNull(); });
  it('背景和主题明暗相反时换字色', () => {
    expect(backdrop(skin({}))).toBeNull(); expect(backdrop(skin(withColor(USUAL, 'dark', 'bg', '#101820')))).toEqual({ from: '#101820', to: '#101820', tone: null });
    expect(backdrop(skin(withColor(USUAL, 'dark', 'bg', '#ffffff')))!.tone).toBe('light'); expect(backdrop(skin(withColor(USUAL, 'light', 'bg', '#000000'), 'light'))!.tone).toBe('dark'); expect(backdrop(skin({ gradient: true }))).toEqual({ from: '#15181a', to: '#0f1113', tone: null });
  });
  it('浅色标签用深色字', () => { expect(inkOn('#ffee00', true)).toBe('#15181a'); expect(inkOn('#ffee00', false)).toBe('#ffffff'); expect(inkOn('#1144aa', true)).toBe('#ffffff'); });
});
it('留白只认列出来的几档，水印跟着图的大小', () => {
  const v = parseChartLook({ padTop: 0, padBottom: 20 }); expect([v.padTop, v.padBottom, v.mark]).toEqual([0, 20, true]); expect(parseChartLook({ padTop: 7, padBottom: '10' })).toMatchObject({ padTop: null, padBottom: null });
  expect(markSize('NVDA · 1时', 900, 650)).toBe(96); expect(markSize('NVDA · 1时', 400, 650)).toBeLessThan(60); expect(markSize('NVDA · 1时', 80, 60)).toBe(0); expect(markSize('NVDA', 0, 0)).toBe(0);
});
it('涨跌：和自己的开盘价比，或和前一根的收盘价比', () => {
  const bar = { open: 12, close: 11 }; expect(moveOf(bar, { close: 10 }, false)).toBe(-1); expect(moveOf(bar, { close: 10 }, true)).toBe(1);
  expect(moveOf(bar, { close: 11 }, true)).toBe(0); expect(moveOf(bar, undefined, true)).toBe(0); expect(parseChartLook({}).prevColor).toBe(false);
});
it('小数位、右边留白、日期写法存取一样，超出范围的不要', () => {
  const v = { ...withColor(withColor(USUAL, 'dark', 'sep', '#112233'), 'light', 'mark', '#445566'), digits: 0, rightBars: 0, date: 'us' as const, hour12: true, weekday: true, bidAsk: true, bidAskTags: true }; expect(parseChartLook(JSON.parse(JSON.stringify(v)))).toEqual(v);
  expect(parseChartLook({ digits: 9, rightBars: -1, date: 'toString' })).toEqual(USUAL); expect(parseChartLook({ digits: 1.5, rightBars: 'x' })).toEqual(USUAL);
});
it('足迹图和 TPO 的设置存取一样，没有的选项不要', () => {
  const v = { ...USUAL, footRow: 0.05, footShow: 'delta' as const, footPeak: false, footSum: false, tpoSpan: 'week' as const, tpoBlock: 60, tpoRows: 48, tpoArea: 80 }; expect(parseChartLook(JSON.parse(JSON.stringify(v)))).toEqual(v);
  expect(parseChartLook({ footRow: 3, footShow: 'toString', tpoSpan: 'hour', tpoBlock: 7, tpoRows: 0, tpoArea: '70' })).toEqual(USUAL);
});
it('提醒线、按钮、名称写法存取一样，没有的写法不要', () => {
  const v = { ...withColor(USUAL, 'dark', 'alert', '#112233'), alertLines: false, alertOff: true, popStay: true, navBtns: false, legTitle: 'both' as const }; expect(parseChartLook(JSON.parse(JSON.stringify(v)))).toEqual(v); expect(parseChartLook({ legTitle: 'toString', popHide: 1 })).toEqual(USUAL);
});
it('线和标签分开存。以前是一个开关的，线开着标签也开', () => {
  expect(parseChartLook({ prevClose: true, edgeLines: true })).toEqual({ ...USUAL, prevClose: true, prevTag: true, edgeLines: true, edgeTags: true });
  const v = { ...withColor(USUAL, 'dark', 'prev', '#112233'), prevClose: true, bidAskTags: true, usTag: true, spreadTags: false, valueNames: true }; expect(parseChartLook(JSON.parse(JSON.stringify(v)))).toEqual(v);
});
