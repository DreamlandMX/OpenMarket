// 列出还没有英文的中文：node apps/web/words/list.mjs
import { globSync, readFileSync, writeFileSync } from 'node:fs';
import { transformSync } from 'esbuild';
import { parseAst } from 'rolldown/parseAst';
import { scan } from './scan.ts';
import { codeParts } from '../../../packages/shared/src/words.ts';

const root = new URL('../../../', import.meta.url), have = JSON.parse(readFileSync(new URL('packages/shared/src/en.json', root), 'utf8'));
export function allKeys() {
  const keys = new Map();
  for (const f of globSync(['apps/web/src/**/*.{ts,tsx}', 'packages/shared/src/*.ts', 'apps/server/src/**/*.ts'], { cwd: root }).map(f => f.replaceAll('\\', '/')).sort()) {
    if (/\.test\.|\/words\.ts$/.test(f)) continue; const { code } = transformSync(readFileSync(new URL(f, root), 'utf8'), { loader: f.endsWith('x') ? 'tsx' : 'ts', jsx: 'automatic', charset: 'utf8' });
    for (const key of scan(parseAst(code)).keys) {
      /* 繁体换简体的对照表，不是界面文字 */ if (key.startsWith('蘋苹 ')) continue; if (f.endsWith('/aliases.ts') && /^\s*[^\s:]+:[^\s:]+:/.test(key)) { for (const x of key.trim().split(/\s+/)) { const zh = x.split(':')[1]?.replaceAll('_', ' '); if (zh && /[\u4e00-\u9fff]/.test(zh)) keys.set(zh, f); } continue; }
      // 数据库语句、通知脚本和名字表不是给人看的句子。名字表按名字拆开
      if (f.startsWith('apps/server/') && key.includes('\n')) { if (f.endsWith('/names.ts')) for (const m of key.matchAll(/:(\S+)/g)) if (/[\u4e00-\u9fff]/.test(m[1])) keys.set(m[1], f); continue; }
      for (const k of codeParts(key) ?? [key]) if (!keys.has(k)) keys.set(k, f);
    }
  }
  return keys;
}
/** 没有英文的，和已经用不到的 */
export const check = () => { const keys = allKeys(); return { keys, lost: [...keys].filter(([k]) => !(k in have)), old: Object.keys(have).filter(k => !keys.has(k)) }; };
if (process.argv[1]?.endsWith('list.mjs')) { const { keys, lost, old } = check(); if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(lost)); for (const [k, f] of lost) console.log(f, JSON.stringify(k)); if (process.argv[3]) console.log(old); console.log(`一共 ${keys.size} 句，没有英文的 ${lost.length} 句，已经不用的 ${old.length} 句`); }
