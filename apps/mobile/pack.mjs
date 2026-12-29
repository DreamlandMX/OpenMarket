/* 打包好以后，把对应的源码和用到的组件的授权放进 dist，页面上的“源码”指向它：node pack.mjs。安卓的那一份用 node pack.mjs dist-apk */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';
const root = fileURLToPath(new URL('../..', import.meta.url)), dist = fileURLToPath(new URL(process.argv[2] ?? 'dist', import.meta.url)), apk = process.argv[2] === 'dist-apk';
const list = execFileSync('git', ['-c', 'core.quotepath=false', 'ls-files', '-co', '--exclude-standard', '-z', '--', 'apps/mobile', 'apps/server/src', 'apps/web/src', 'apps/web/package.json', 'apps/server/package.json', 'packages/shared', 'package.json', 'package-lock.json', 'tsconfig.base.json', 'LICENSE'], { cwd: root }).toString().split('\0').filter(f => f && existsSync(join(root, f)));
writeFileSync(join(dist, 'source.zip'), zip(list.sort()));
const used = ['pinets', 'klinecharts', 'react', 'react-dom', '@sqlite.org/sqlite-wasm', '@noble/hashes', 'buffer', ...(apk ? ['@capacitor/android'] : [])], lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')).packages;
for (const n of used) for (const d of Object.keys(lock[`node_modules/${n}`]?.dependencies ?? {})) if (!used.includes(d)) used.push(d);
const text = used.map(n => { const dir = join(root, 'node_modules', n), own = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')), f = readdirSync(dir).find(x => /^licen[cs]e(\.|$)/i.test(x)); return `${n} ${own.version}\n${own.license}\n\n${f ? readFileSync(join(dir, f), 'utf8').trim() : ''}`; });
text.push(readFileSync(new URL('licenses/vibration.txt', import.meta.url), 'utf8').trim());
if (apk) text.push(`AndroidX（androidx.activity、appcompat、core、fragment、webkit、window 等）\nApache-2.0，Copyright The Android Open Source Project\n\n${readFileSync(join(root, 'node_modules/detect-libc/LICENSE'), 'utf8').trim()}`);
writeFileSync(join(dist, 'licenses.txt'), `OpenMarket：AGPL-3.0，源码在 source.zip\n\n${text.join(`\n\n${'='.repeat(60)}\n\n`)}\n`); console.log(`${list.length} 个源文件，${used.length} 个组件：${used.join('、')}`);

/** 自己写压缩包：每个文件的时间都写成 1980-01-01，不带附加时间和用户编号，免得露出时区和电脑信息 */
function zip(files) {
  const parts = [], index = []; let at = 0;
  for (const f of files) {
    const name = Buffer.from(f), raw = readFileSync(join(root, f)), body = deflateRawSync(raw, { level: 9 }), head = Buffer.alloc(26);
    // 需要的版本、文件名用 UTF-8、压缩方法、时间、日期、校验、两个大小、名字多长、附加内容（没有）
    head.writeUInt16LE(20, 0); head.writeUInt16LE(0x800, 2); head.writeUInt16LE(8, 4); head.writeUInt16LE(0, 6); head.writeUInt16LE(0x21, 8); head.writeUInt32LE(crc32(raw), 10); head.writeUInt32LE(body.length, 14); head.writeUInt32LE(raw.length, 18); head.writeUInt16LE(name.length, 22);
    const entry = Buffer.alloc(14); entry.writeUInt32LE(at, 10); index.push(Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), head, entry, name);
    parts.push(Buffer.from([0x50, 0x4b, 3, 4]), head, name, body); at += 4 + head.length + name.length + body.length;
  }
  const all = Buffer.concat(index), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(all.length, 12); end.writeUInt32LE(at, 16); return Buffer.concat([...parts, all, end]);
}
