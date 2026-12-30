import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, test } from 'vitest';
import { unloaded } from '../src/boot.ts';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8'), code = read('../public/boot.js');
/** 打开一次页面。session 是同一个标签页里存着的，重开以后还在 */
function open(session: Map<string, string>, more: { lang?: string; offline?: boolean; locked?: boolean; leaving?: boolean; speaks?: string; lacks?: 'Worker' | 'storage' | 'localStorage' } = {}) {
  const heard = new Map<string, (e: unknown) => void>(), timers = new Map<number, { f: () => void; ms: number }>(); let n = 0, reloads = 0, shown: any = null;
  const make = (tag: string) => { const e: any = { tag, style: {}, kids: [] as unknown[], setAttribute() {}, appendChild(k: unknown) { e.kids.push(k); }, remove() { if (shown === e) shown = null; } }; return e; };
  const window: any = {};
  runInNewContext(code, {
    window, ...(more.lacks !== 'Worker' && { Worker: class {} }), BroadcastChannel: class {}, WebAssembly, navigator: { language: more.speaks, onLine: !more.offline, ...(more.lacks !== 'storage' && { storage: { getDirectory() {} } }) }, location: { reload: () => { reloads++; } }, addEventListener: (k: string, f: (e: unknown) => void) => heard.set(k, f), setTimeout: (f: () => void, ms: number) => { timers.set(++n, { f, ms }); return n; }, clearTimeout: (i: number) => timers.delete(i),
    localStorage: { getItem: (k: string) => { if (more.lacks === 'localStorage') throw new Error('不让读'); return k === 'om.lang' ? more.lang ?? null : null; } }, sessionStorage: { getItem: (k: string) => session.get(k) ?? null, setItem: (k: string, v: string) => { if (more.locked) throw new Error('存不了'); session.set(k, v); }, removeItem: (k: string) => session.delete(k) },
    document: { documentElement: { hasAttribute: () => !!more.leaving, setAttribute() {} }, body: { appendChild: (e: unknown) => { shown = e; } }, createElement: make },
  });
  return { boot: window.omBoot, heard, says: () => shown?.kids[0]?.textContent as string | undefined, button: () => shown?.kids[1], pass: () => { for (const [i, t] of [...timers]) { timers.delete(i); t.f(); } }, reloads: () => reloads };
}

test('没下载成功：自动重开两次，再不行就停下来给重试按钮', () => {
  const s = new Map<string, string>();
  for (let i = 0; i < 2; i++) { const p = open(s); p.boot.stuck(); p.boot.stuck(); expect(p.says()).toContain('正在重试'); expect(p.button()).toBeUndefined(); p.pass(); expect(p.reloads()).toBe(1); }
  const last = open(s); last.boot.stuck(); last.pass(); expect(last.reloads()).toBe(0); expect(last.says()).toBe('没加载完，检查网络后重试'); expect(last.button().textContent).toBe('重试');
  last.button().onclick(); expect(last.reloads()).toBe(1); expect(s.get('om.phone.tries')).toBe('0');
});
test('启动好了就清掉次数，之后再有文件失败也不打扰', () => {
  const s = new Map([['om.phone.tries', '2']]), p = open(s); p.boot.ok(); expect(s.size).toBe(0); p.boot.stuck(); p.pass(); expect(p.reloads()).toBe(0); expect(p.says()).toBeUndefined();
});
test('没有网、存不了次数时不自动重开', () => {
  for (const more of [{ offline: true }, { locked: true }]) { const p = open(new Map(), more); p.boot.stuck(); p.pass(); expect(p.reloads()).toBe(0); expect(p.button()).toBeDefined(); }
  const p = open(new Map(), { offline: true }); p.boot.stuck(); p.heard.get('online')!({}); expect(p.reloads()).toBe(1);
});
test('入口和样式自己没下来也管，图标和提前下载的不管', () => {
  const hear = (target: object) => { const p = open(new Map()); p.heard.get('error')!({ target }); return !!p.says(); };
  expect([hear({ tagName: 'SCRIPT', type: 'module' }), hear({ tagName: 'LINK', rel: 'stylesheet' }), hear({ tagName: 'LINK', rel: 'modulepreload' }), hear({ tagName: 'LINK', rel: 'icon' }), hear({})]).toEqual([true, true, false, false, false]);
});
test('很慢时说还在加载；去介绍页时什么都不做；有英文', () => {
  const p = open(new Map(), { lang: 'en' }); p.pass(); expect(p.says()).toBe('Still loading, please wait'); expect(p.reloads()).toBe(0); p.boot.ok(); expect(p.says()).toBeUndefined(); expect(open(new Map(), { leaving: true }).boot).toBeUndefined();
});
test('第一次打开跟着系统的语言，选过的照选的', () => {
  const says = (o: object) => { const p = open(new Map(), o); p.pass(); return p.says(); };
  expect(says({ speaks: 'fr-FR' })).toContain('Still'); expect(says({ speaks: 'zh-TW' })).toContain('加载'); expect(says({ speaks: 'en-US', lang: 'zh' })).toContain('加载');
});
test('接在最前面，认得各家浏览器的说法', () => {
  const html = read('../index.html'); expect(html.indexOf('boot.js')).toBeGreaterThan(html.indexOf('gate.js')); expect(html.indexOf('boot.js')).toBeLessThan(html.indexOf('main.tsx'));
  for (const w of ['Failed to fetch dynamically imported module: https://a/start.js', 'Importing a module script failed.', 'error loading dynamically imported module: https://a', 'Load failed', 'NetworkError when attempting to fetch resource.', 'Unable to preload CSS for /a.css']) expect(unloaded(w)).toBe(true);
  expect(unloaded('database disk image is malformed')).toBe(false);
});
test('浏览器少了要用的东西，马上说换哪个，不一直黑着', () => {
  for (const lacks of ['Worker', 'storage', 'localStorage'] as const) { const p = open(new Map(), { lacks }); expect(p.says()).toContain('在浏览器打开'); p.boot.stuck(); p.pass(); expect(p.reloads()).toBe(0); expect(p.says()).toContain('Safari'); }
});
