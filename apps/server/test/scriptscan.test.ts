import { expect, it } from 'vitest';
import type { Candle } from '@om/shared';
import { ScriptScanner } from '../src/market/scriptscan.ts';

const bars = Array.from({ length: 30 }, (_, i): Candle => ({ time: i * 60_000, open: 1, high: 1, low: 1, close: 1, volume: 1 })), settle = () => new Promise(r => setTimeout(r, 80));
it('用脚本筛：同时最多两个，记住结果，代码改了重新算，出错说原因', async () => {
  let now = 0, most = 0, running = 0, calls = 0, bad = false; const slots = new Set<string>();
  const s = new ScriptScanner({ page: async () => ({ candles: bars, hasMore: true }), instrument: (id: string) => ({ id }) } as never, { async run(key: string) { calls++; slots.add(key); most = Math.max(most, ++running); await new Promise(r => setTimeout(r, 1)); running--; if (bad) throw new Error('第 3 行写错了'); return { signals: [{ kind: 'alertcondition', title: '金叉', message: '', time: 29 * 60_000 }, { kind: 'alertcondition', title: '旧的', message: '', time: 0 }], lines: {}, last: [{ key: 'a', name: '线', value: 5 }, { key: 'b', name: '空', value: NaN }] }; }, drop() {}, stop() {} }, () => now);
  const code = { source: 'x', inputs: {} }, ids = ['a:1', 'a:2', 'a:3', 'a:4', 'a:5']; expect(s.ask(code, ids, '1d')).toEqual({ rows: {}, left: 5, lines: [] }); await settle(); await settle();
  const end = s.ask(code, ids, '1d'); expect(end.left).toBe(0); expect(end.rows['a:3']).toEqual({ v: { a: 5 }, hit: ['金叉'] }); expect(end.lines).toEqual([{ key: 'a', name: '线' }, { key: 'b', name: '空' }]); expect(calls).toBe(5); expect(most).toBe(2); expect(slots.size).toBe(2);
  bad = true; expect(s.ask({ source: 'y', inputs: {} }, ['a:1'], '1d').left).toBe(1); await settle(); expect(s.ask({ source: 'y', inputs: {} }, ['a:1'], '1d')).toMatchObject({ left: 0, rows: { 'a:1': null }, error: '第 3 行写错了' }); s.stop();
});
