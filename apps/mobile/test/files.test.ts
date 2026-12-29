import '../src/node/ready.ts';
import { createHash as real, createHmac as realMac } from 'node:crypto';
import { expect, it } from 'vitest';
import { createHash, createHmac } from '../src/node/crypto.ts';
import { existsSync, join, readdirSync, readFileSync, renameSync, rmSync, stat, useFiles, writeFileSync } from '../src/node/files.ts';
import { DatabaseSync, openMemory } from '../src/node/sqlite.ts';
it('存在小数据库里的文件，和真的文件一样用', async () => {
  await openMemory(); useFiles(new DatabaseSync(':memory:')); writeFileSync('/d/a.json', '{"好":1}'); writeFileSync('/d/in/b', new Uint8Array([0, 255])); writeFileSync('/d2/c', 'x');
  expect(readFileSync('/d/a.json', 'utf8')).toBe('{"好":1}'); expect([...readFileSync('/d/in/b')]).toEqual([0, 255]); expect(readdirSync('/d').sort()).toEqual(['a.json', 'in']);
  renameSync('/d/a.json', '/d/z'); expect([existsSync('/d/a.json'), existsSync('/d/z')]).toEqual([false, true]); expect((await stat('/d/in/b')).size).toBe(2); rmSync('/d/z'); expect(() => readFileSync('/d/z')).toThrow(expect.objectContaining({ code: 'ENOENT' })); expect(join('/a', '', 'b/', 'c')).toBe('/a/b/c');
});
it('摘要和 Node 算的一样', () => { for (const k of ['sha1', 'sha256'] as const) expect(createHash(k).update('行情').digest('hex')).toBe(real(k).update('行情').digest('hex')); expect(createHmac('sha256', 'k').update('v').digest('hex')).toBe(realMac('sha256', 'k').update('v').digest('hex')); });
