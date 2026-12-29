// 列出手机外壳里还没有英文的中文：node apps/mobile/words.mjs
import { globSync, readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';
import { parseAst } from 'rolldown/parseAst';
import { scan } from '../web/words/scan.ts';
import { codeParts } from '../../packages/shared/src/words.ts';

const here = new URL('./', import.meta.url), read = p => JSON.parse(readFileSync(new URL(p, here), 'utf8')), shared = read('../../packages/shared/src/en.json'), own = read('src/en.json');
export function check() {
  const keys = new Set();
  for (const f of globSync('src/**/*.{ts,tsx}', { cwd: here })) {
    if (f.endsWith('phrases.ts')) continue;
    const { code } = transformSync(readFileSync(new URL(f.replaceAll('\\', '/'), here), 'utf8'), { loader: f.endsWith('x') ? 'tsx' : 'ts', jsx: 'automatic', charset: 'utf8' });
    for (const k of scan(parseAst(code)).keys) for (const p of codeParts(k) ?? [k]) keys.add(p);
  }
  return { lost: [...keys].filter(k => !(k in own) && !(k in shared)), old: Object.keys(own).filter(k => !keys.has(k) || k in shared) };
}
if (process.argv[1]?.endsWith('words.mjs')) { const { lost, old } = check(); for (const k of lost) console.log(JSON.stringify(k)); console.log(`没有英文的 ${lost.length} 句，已经不用的 ${old.length} 句`); }
