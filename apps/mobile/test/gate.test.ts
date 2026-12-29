import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, test } from 'vitest';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8'), code = read('../public/gate.js');
/** 打开一个网址，看它去哪里：home/ 是介绍页，不然是留下来以后的网址 */
function visit(url: string, more: { standalone?: boolean; display?: boolean; offline?: boolean; type?: string } = {}) {
  const u = new URL(url); let to = '', now = u.pathname + u.search + u.hash, leaving = false;
  runInNewContext(code, {
    location: { hostname: u.hostname, pathname: u.pathname, search: u.search, hash: u.hash, replace: (x: string) => { to = x; } }, history: { state: null, replaceState: (_: unknown, __: string, x: string) => { now = x; } },
    navigator: { standalone: more.standalone, onLine: !more.offline }, matchMedia: () => ({ matches: !!more.display }), performance: { getEntriesByType: () => [{ type: more.type ?? 'navigate' }] }, document: { documentElement: { setAttribute: () => { leaving = true; } } },
  }); expect(leaving).toBe(to !== ''); return to || now;
}
const SITE = 'https://someone.github.io/OpenMarket/';
test('直接打开网址先看介绍页', () => { expect(visit(SITE)).toBe('home/'); expect(visit(`${SITE}?`)).toBe('home/'); expect(visit(`${SITE}#`)).toBe('home/'); expect(visit(`${SITE}index.html`)).toBe('home/'); });
test('从主屏幕打开的照常进软件，网址不动', () => { expect(visit(SITE, { standalone: true })).toBe('/OpenMarket/'); expect(visit(SITE, { display: true })).toBe('/OpenMarket/'); });
test('带参数的照常进，参数清掉以后还剩 app', () => {
  expect(visit(`${SITE}?app`)).toBe('/OpenMarket/?app'); expect(visit(`${SITE}?app&install=1`)).toBe('/OpenMarket/?app&install=1'); expect(visit(`${SITE}?app=&open=x`)).toBe('/OpenMarket/?app=&open=x');
  expect(visit(`${SITE}?open=binance:BTCUSDT&every=1h`)).toBe('/OpenMarket/?open=binance:BTCUSDT&every=1h&app'); expect(visit(`${SITE}#view=abc`)).toBe('/OpenMarket/?app#view=abc'); expect(visit(`${SITE}?apple=1`)).toBe('/OpenMarket/?apple=1&app');
});
test('已经在软件里，刷新不会被带走', () => { expect(visit(SITE, { type: 'reload' })).toBe('/OpenMarket/?app'); });
test('没有网时不跳', () => { expect(visit(SITE, { offline: true })).toBe('/OpenMarket/'); });
test('安卓软件和本机不受影响', () => { for (const u of ['https://localhost/', 'http://127.0.0.1:5180/', 'https://github.io.example.com/']) expect(visit(u)).toBe(new URL(u).pathname); });
test('页面最先加载它，在样式和主程序前面', () => { const page = read('../index.html'); expect(page).toContain('<script src="gate.js"></script>'); expect(page.indexOf('gate.js')).toBeGreaterThan(page.indexOf('Content-Security-Policy')); expect(page.indexOf('gate.js')).toBeLessThan(page.indexOf('rel="manifest"')); expect(page.indexOf('gate.js')).toBeLessThan(page.indexOf('main.tsx')); expect(read('../src/main.tsx')).toContain("hasAttribute('data-leaving')"); });
test('更多页左上角能回介绍页，从主屏幕打开的和安卓包里没有', () => {
  const more = read('../src/shell/More.tsx'), link = /\{!standalone\(\) && <a className="ph-seek ph-intro"[^\n]*/.exec(more)?.[0] ?? ''; expect(link).toContain("'home/en/' : 'home/'"); expect(link).toContain('介绍页</a>');
  // 和 gate.js 用同样的办法判断是不是从主屏幕打开的
  const own = /export const standalone = [^\n]*/.exec(read('../src/checks.ts'))![0]; for (const x of ['display-mode: standalone', 'standalone', '=== true']) { expect(own).toContain(x); expect(code).toContain(x); } expect(own).toContain('APK ||');
  expect((JSON.parse(read('../src/en.json')) as Record<string, string>)['介绍页']).toBe('Home page');
});
