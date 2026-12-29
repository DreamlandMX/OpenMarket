import { globSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { plain, swapMixes, withPlain } from '../src/softcolors.ts';

const at = (p: string) => new URL(p, import.meta.url), read = (p: string) => readFileSync(at(p), 'utf8');
const code = globSync(['../../web/src/**/*.{ts,tsx}', '../src/**/*.{ts,tsx}'], { cwd: at('.') }).map(f => f.replaceAll('\\', '/')).filter(f => !/\.test\.tsx?$/.test(f));
const sheets = ['../../web/src/style.css', '../src/phone.css'];

test('旧系统不认 :popover-open，代码里只能用 OPEN', () => {
  expect(code.length).toBeGreaterThan(100); expect(code.filter(f => !f.endsWith('/ui/popover.ts') && /['"`(][^'"`\n]*:popover-open/.test(read(f)))).toEqual([]);
});
test('样式里用到 :popover-open 的，都另有一条旧系统认的，而且不和别的选择器写在一起', () => {
  for (const f of sheets) for (const [, on] of read(f).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]*:popover-open[^{}]*)\{/g)) { expect(on, f).not.toContain(','); const old = on!.trim().replace(':popover-open', '[data-popover-open]'); if (!/^\.menu(::before)?$/.test(on!.trim().replace(':popover-open', ''))) expect(read(f), on).toContain(`${old}{`); }
  const phone = read('../src/phone.css'); expect(phone).toContain('.menu[data-popover-open]{padding-top:20px}'); expect(phone).toContain('.menu[data-popover-open]::before{'); expect(phone).toContain('.menu[data-popover-open]{animation:');
});
test('每一处混色都配得上旧系统的颜色', () => {
  for (const f of sheets) { const css = read(f), out = withPlain(css), rules = [...css.matchAll(/\{([^{}]*color-mix\([^{}]*)\}/g)].length; expect(rules).toBeGreaterThan(5); expect(out.startsWith(css.slice(0, 200))).toBe(true); const backs = [...out.matchAll(/@supports not \(color:color-mix\(in srgb,red,red\)\)\{[^{}]+\{([^{}]*)\}/g)]; expect(backs.length).toBeGreaterThanOrEqual(rules); for (const [, body] of backs) expect(body).not.toContain('color-mix('); }
});
test('混色换成什么', () => {
  expect(plain('color-mix(in srgb,var(--ink) 12%,transparent)')).toBe('var(--line)'); expect(plain('color-mix(in srgb,var(--panel) 88%,transparent)')).toBe('var(--panel)');
  expect(plain('color-mix(in srgb,var(--canvas,var(--panel)) var(--backing,78%),transparent)')).toBe('var(--canvas,var(--panel))'); expect(plain('color-mix(in srgb,currentColor var(--deep,6%),var(--panel))')).toBe('var(--panel)');
  expect(swapMixes('--hover,color-mix(in srgb,var(--ink) 7%,transparent) 0 0')).toBe('--hover,var(--line) 0 0'); expect(() => plain('color-mix(in oklab,red,blue)')).toThrow();
});
test('最低版本写的是实测过的那个', () => { expect((JSON.parse(read('../capacitor.config.json')) as { android: { minWebViewVersion: number } }).android.minWebViewVersion).toBe(110); });
