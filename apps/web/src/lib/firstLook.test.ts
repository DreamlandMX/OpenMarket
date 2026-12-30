import { expect, it } from 'vitest';
import { firstLook } from './firstLook.ts';
import { lackOf, missingOf, reachOf } from './reach.ts';
import { moneyOf } from './labels.ts';
import type { Instrument } from '@om/shared';

const box = (had: Record<string, string> = {}) => { const m = new Map(Object.entries(had)); return { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, all: () => Object.fromEntries(m) }; };
it('第一次打开跟着系统的语言和深浅色，用过的不动', () => {
  const see = (lang: string, light: boolean, had = {}, used = false) => { const b = box(had); firstLook(b, used, lang, light); return b.all(); };
  expect(see('en-US', false)).toEqual({ 'om.lang': 'en' }); expect(see('fr', true)).toEqual({ 'om.lang': 'en', 'om.view': '{"theme":"light","version":3}' }); expect(see('zh-CN', false)).toEqual({}); expect(see('zh-TW', false)).toEqual({}); expect(see('zh', true)).toEqual({ 'om.view': '{"theme":"light","version":3}' });
  expect(see('en-US', true, { 'om.view': '{}' })).toEqual({ 'om.view': '{}' }); expect(see('en-US', true, {}, true)).toEqual({}); expect(see('en-US', false, { other: '1' })).toEqual({ other: '1', 'om.lang': 'en' });
});
const i = (v: Partial<Instrument>) => ({ id: 'bitget:NVDAUSDT', code: 'NVDA', name: '', kind: 'stock-perp', underlying: 'NVDA', priceTick: 1, pricePrecision: 0, volumePrecision: 0, session: '24x7', ...v }) as Instrument;
it('没拿到名单的那家说得出是哪家，拿到了就是真的没有', () => { const have = reachOf([i({ id: 'hl:BTC' })]); expect(lackOf('bitget:NVDAUSDT', have)).toBe('Bitget'); expect(lackOf('hl:GONE', have)).toBe(''); expect(missingOf('bitget:A', have)).toBe('Bitget'); expect(missingOf('bitget:A', reachOf([i({ id: 'cboe:VIX' })]))).toBe(''); expect(missingOf('bitget:A', null)).toBe(''); });
it('价格写什么钱：股票是美元，外地的多说一句，指数和比值不写', () => {
  expect(moneyOf(i({}))).toEqual({ unit: '美元' }); expect(moneyOf(i({ underlying: 'TENCENT', abroad: true }))!.note).toContain('换算'); expect(moneyOf(i({ underlying: 'XIAOMIHKD' }))).toBeNull();
  expect(moneyOf(i({ kind: 'crypto-spot', code: 'ETH/BTC' }))).toEqual({ unit: 'BTC' }); expect(moneyOf(i({ kind: 'crypto-spot', code: 'BTC/USDT' }))).toEqual({ unit: '美元' }); expect(['index-perp', 'ratio', 'fx-perp', 'index'].map(kind => moneyOf(i({ kind: kind as Instrument['kind'] })))).toEqual([null, null, null, null]);
});
