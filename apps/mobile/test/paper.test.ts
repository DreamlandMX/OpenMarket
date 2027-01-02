import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { newPaper, type PaperAccount, type PaperPosition } from '@om/shared';
import { holding } from '../src/shell/holding.ts';
const pos = (p: Partial<PaperPosition>) => ({ id: 'p', symbol: 'hl:BTC', side: 1, qty: 2, price: 100, last: 110, ...p }) as PaperPosition, acc = (positions: PaperPosition[], run?: string) => ({ ...newPaper(`a${run ?? ''}`, '手动账户', 1), positions, ...(run && { run: { name: run } }) }) as PaperAccount;
it('没有这个品种的持仓就不显示小条', () => { expect(holding([], 'hl:BTC')).toBeUndefined(); expect(holding([acc([pos({})])], 'hl:ETH')).toBeUndefined(); });
it('多单涨了是赚，空单涨了是亏', () => { expect(holding([acc([pos({})])], 'hl:BTC')).toMatchObject({ side: 1, qty: 2, count: 1, made: 20, rate: 0.1, who: '' }); expect(holding([acc([pos({ side: -1 })])], 'hl:BTC')).toMatchObject({ side: -1, made: -20, rate: -0.1 }); });
it('几个账户一起持有时合起来算，有多有空就不写方向', () => { expect(holding([acc([pos({})]), acc([pos({ qty: 1, last: 90 })], '均线')], 'hl:BTC')).toMatchObject({ side: 1, qty: 3, count: 2, made: 10, who: '' }); expect(holding([acc([pos({})]), acc([pos({ side: -1 })], '均线')], 'hl:BTC')!.side).toBe(0); });
it('只有策略持有时写出是哪个策略', () => expect(holding([acc([pos({})], '均线')], 'hl:BTC')!.who).toBe('均线'));
it('手机的引擎只看账和发指令，不带成交的那一套；设备编号不放进会备份的地方', () => {
  const src = readFileSync(new URL('../src/engine.ts', import.meta.url), 'utf8'); expect(src).toContain('paper/remote.ts'); expect(src).not.toMatch(/paper\/(desk|book|relay|follow)\.ts/); expect(src).toMatch(/keep: \{ get: \(\) => own\.prepare/);
});
it('下单、日记和图上的标签都换成手机自己的，启动时都是关着的', () => {
  const conf = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8'), start = readFileSync(new URL('../src/start.tsx', import.meta.url), 'utf8'), from = (f: string) => readFileSync(new URL(`../src/shell/${f}`, import.meta.url), 'utf8');
  for (const f of ['panels/Trade', 'panels/Journal', 'PaperTags']) expect(conf).toContain(f);
  expect(start).toContain('om.journal.open'); expect(from('Trade.tsx')).toMatch(/PaperSays = .*=> null/); expect(from('PaperTags.tsx')).toMatch(/QuickTrade = .*=> null/);
});
