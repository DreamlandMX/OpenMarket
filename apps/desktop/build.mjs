/* 把服务和网页打包到 build/openmarket：每样一个文件，不带源码、测试和任何个人数据。再下载官方的 Node.js 放在一起 */
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const NODE = 'v26.15.1', here = dirname(fileURLToPath(import.meta.url)), root = join(here, '../..'), out = join(here, 'build/openmarket'), cache = join(here, 'build/cache');

// 每一版都要写明改了什么，漏了就不打包。说明放在 packages/shared/src/releases.json，最新的在最前面
const releases = JSON.parse(readFileSync(join(root, 'packages/shared/src/releases.json'), 'utf8')), { version } = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8')), first = releases[0], said = [...first?.new ?? [], ...first?.fix ?? []];
if (first?.version !== version) throw new Error(`releases.json 最前面是 ${first?.version}，要打包的是 ${version}，先写好这一版的更新说明`);
if (!said.length || ![...said, ...first.note ?? []].every(l => l.length === 2 && l.every(t => t.trim()))) throw new Error(`${version} 的更新说明不全：至少写一条，中文和英文都要有`);
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true }); mkdirSync(cache, { recursive: true });

execFileSync(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build'], { cwd: join(root, 'apps/web'), stdio: 'inherit' });
cpSync(join(root, 'apps/web/dist'), join(out, 'web'), { recursive: true });
cpSync(join(root, 'apps/server/assets'), join(out, 'assets'), { recursive: true });
const common = { bundle: true, platform: 'node', target: 'node26', format: 'esm', minifySyntax: true, legalComments: 'none', absWorkingDir: root, logLevel: 'warning', banner: { js: "import { createRequire as __req } from 'node:module'; import { fileURLToPath as __path } from 'node:url'; const require = __req(import.meta.url), __filename = __path(import.meta.url), __dirname = __path(new URL('.', import.meta.url));" } };
await build({ ...common, entryPoints: ['apps/server/src/index.ts'], outfile: join(out, 'server.js') });
await build({ ...common, entryPoints: ['apps/server/src/alerts/child.ts'], outfile: join(out, 'child.js') });
writeFileSync(join(out, 'package.json'), '{"type":"module"}\n');
// 软件外壳里管更新的那部分，和用到的组件合成一个文件
await build({ ...common, target: 'node24', entryPoints: ['apps/desktop/updater.js'], outfile: join(here, 'dist/updater.js'), external: ['electron'] });
// 写进 latest.yml，旧版本更新以前就能看到
writeFileSync(join(here, 'build/notes.json'), JSON.stringify(releases.slice(0, 30)));

// 官方的 Node.js，对过校验值才用
const exe = join(cache, `node-${NODE}.exe`), text = join(cache, `node-${NODE}-LICENSE`);
if (!existsSync(exe) || !existsSync(text)) {
  const get = async f => { const r = await fetch(`https://nodejs.org/dist/${NODE}/${f}`); if (!r.ok) throw new Error(`${f} 没有下载成功：${r.status}`); return Buffer.from(await r.arrayBuffer()); };
  const sums = (await get('SHASUMS256.txt')).toString(), want = f => sums.split('\n').find(l => l.endsWith(`  ${f}`))?.split(' ')[0], check = (f, b) => { if (!want(f) || createHash('sha256').update(b).digest('hex') !== want(f)) throw new Error(`${f} 的校验值不对`); return b; };
  writeFileSync(exe, check('win-x64/node.exe', await get('win-x64/node.exe'))); writeFileSync(text, await fetch(`https://raw.githubusercontent.com/nodejs/node/${NODE}/LICENSE`).then(r => { if (!r.ok) throw new Error('Node.js 的授权文件没有下载成功'); return r.text(); }));
}
cpSync(exe, join(out, 'node.exe'));

// 用到的每个组件和它的授权原文
const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')).packages, parts = [];
for (const [at, p] of Object.entries(lock).sort()) {
  if (!at.includes('node_modules/') || p.dev || p.link || p.optional && !existsSync(join(root, at))) continue; const dir = join(root, at), own = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const files = readdirSync(dir).filter(f => /^(licen[cs]e|copying|notice)/i.test(f)), words = files.map(f => { try { return readFileSync(join(dir, f), 'utf8').trim(); } catch { return ''; } }).filter(Boolean);
  if (!own.license) throw new Error(`${at} 没有写授权`); parts.push(`${own.name} ${own.version}\n授权：${own.license}\n来源：${(own.repository?.url ?? own.repository ?? own.homepage ?? '').toString().replace(/^git\+/, '')}\n\n${words.join('\n\n') || '（包里没有附授权原文）'}`);
}
const head = 'OpenMarket 用到的开源组件和素材\n\n提醒录音 attention-male.wav：Grendelkhan，CC0 1.0，来自维基共享资源。\n提醒录音 attention-female.wav：Dvortygirl，CC BY-SA 3.0（https://creativecommons.org/licenses/by-sa/3.0/），剪掉空白、调大音量并放快到 1.1 倍；改过的这份也按同样的授权提供。\nElectron 和 Chromium 的授权在安装目录的 LICENSE.electron.txt 和 LICENSES.chromium.html。';
writeFileSync(join(out, 'THIRD-PARTY-NOTICES.txt'), [head, `Node.js ${NODE}\n\n${readFileSync(text, 'utf8').trim()}`, ...parts].join(`\n\n${'='.repeat(78)}\n\n`));
cpSync(join(root, 'LICENSE'), join(out, 'LICENSE.txt'));
console.log(`打包好了 ${parts.length} 个组件，放在 ${out}`);
