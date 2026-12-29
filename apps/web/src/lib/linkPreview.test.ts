import { it, expect } from 'vitest';
import { sectionTitle, externalCode, type Instrument } from '@om/shared';
import { previewLink } from './listFile.ts';
it('keeps empty, repeated, long, and adjacent sections and repeated tickers', () => {
  const symbols = ['###股票','NASDAQ:NVDA','###股票','NASDAQ:NVDA','###'+'长'.repeat(60),'###加密','NO:CODE','###尾部'];
  const result = previewLink({ name: 'test', symbols }, [{id:'bitget:NVDAUSDT', underlying:'NVDA', code:'NVDA', kind:'stock-perp'} as Instrument]);
  expect(result.items[1]).toBe('bitget:NVDAUSDT');
  expect(result.items.map((id,i) => id.startsWith('#') ? '###'+sectionTitle(id) : i===1 ? symbols[1] : externalCode(id))).toEqual(symbols);
  expect(new Set(result.items).size).toBe(symbols.length);
  expect(result.unavailable).toBe(2);
});
it('never trims preview to save limit', () => {
  const symbols = Array.from({length:2001}, (_,i) => 'NSE:TEST'+i);
  expect(previewLink({ name: 'test', symbols }, []).items.map(externalCode)).toEqual(symbols);
});
