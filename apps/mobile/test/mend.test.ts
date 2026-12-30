import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { Backups } from '../../server/src/backup.ts';
import { Store } from '../../server/src/db/store.ts';
import { looksHurt, nowOf, openMain } from '../src/mend.ts';

const list = (s: Store) => s.watchlists().map(l => l.name);
it('数据文件坏了：换成最近的备份，坏的那份还在，只留最近一份坏的', () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {}); const dir = mkdtempSync(join(tmpdir(), 'om-mend-')), at = (n: string) => join(dir, n), auto = at('backup'), shelf = { names: () => readdirSync(dir).filter(n => n.endsWith('.db')).map(n => `/${n}`), drop: (p: string) => rmSync(at(p.slice(1))) }, make = (p: string) => new Store(at(p.slice(1))), open = (now: number, hurt = false) => openMain('/openmarket', shelf, auto, hurt, now, make);
  try {
    const a = open(1); expect(a.path).toBe('/openmarket.db'); expect(a.got).toBeNull(); a.store.setWatchlist({ id: 'x', name: '我的', items: ['hl:BTC'] }); new Backups(a.store, auto).save(); a.store.close();
    writeFileSync(at('openmarket.db'), 'x'.repeat(9000)); const c = open(100); expect(c.path).toBe('/openmarket-100.db'); expect(list(c.store)).toContain('我的'); expect(c.got!.from).toBeGreaterThan(0); expect(shelf.names()).toContain('/openmarket.db'); expect(nowOf('/openmarket', shelf)).toBe('/openmarket-100.db');
    c.store.setWatchlist({ id: 'y', name: '后来的', items: [] }); c.store.close(); const d = open(200, true); expect(d.path).toBe('/openmarket-200.db'); expect(d.got).toEqual({ at: 200, from: 0 }); expect(list(d.store)).toContain('后来的'); expect(shelf.names().sort()).toEqual(['/openmarket-100.db', '/openmarket-200.db']); d.store.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
it('认得出接口说的是数据坏了', () => { expect([looksHurt(500, '{"error":"database disk image is malformed"}'), looksHurt(200, 'malformed'), looksHurt(500, '{"error":"没有网"}')]).toEqual([true, false, false]); });
