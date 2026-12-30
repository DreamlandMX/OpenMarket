import { X509Certificate } from 'node:crypto';
import { readFileSync, globSync } from 'node:fs';
import { expect, test } from 'vitest';
import { isNewer, newestOf } from '../src/newer.ts';
import shared from '../../../packages/shared/src/en.json' with { type: 'json' };
import { APK_PHRASES, change, phoneWords } from '../src/phrases.ts';

const URL0 = 'https://github.com/DreamlandMX/OpenMarket/releases/download/', rel = (name: string, more = {}, from = URL0) => ({ assets: [{ name, browser_download_url: `${from}x/${name}` }], ...more });
test('版本比大小，不是按字母比', () => { expect(isNewer('0.10.0', '0.9.9')).toBe(true); expect(isNewer('0.1.0', '0.1.0')).toBe(false); expect(isNewer('0.1.0', '0.2.0')).toBe(false); expect(isNewer('1.0.0', '0.9.9')).toBe(true); });
test('只认自己仓库里的安卓安装包，取最新的', () => {
  const all = [rel('OpenMarket-Setup-9.0.0.exe'), rel('OpenMarket-Android-0.1.1.apk'), rel('OpenMarket-Android-0.3.0.apk'), rel('OpenMarket-Android-0.2.0.apk'), rel('OpenMarket-Android-0.9.0.apk', { prerelease: true }), rel('OpenMarket-Android-0.8.0.apk', { draft: true }), rel('OpenMarket-Android-0.7.0.apk', {}, 'https://example.com/')];
  expect(newestOf(all, '0.1.0')).toEqual({ version: '0.3.0', url: `${URL0}x/OpenMarket-Android-0.3.0.apk`, body: '' }); expect(newestOf(all, '0.3.0')).toBeUndefined(); expect(newestOf([], '0.1.0')).toBeUndefined();
});
test('安卓版另外换的句子，原文都还在', () => {
  const code = globSync(['../../web/src/panels/*.tsx', '../../web/src/App.tsx'], { cwd: new URL('.', import.meta.url) }).map(f => change(readFileSync(new URL(f.replaceAll('\\', '/'), import.meta.url), 'utf8'))).join('\n');
  for (const [from] of APK_PHRASES) expect(code.includes(from), from).toBe(true);
});
test('另外换的句子都有英文', () => { const en = phoneWords(shared); for (const [, to, was, now] of APK_PHRASES) if (was) { const hit = Object.entries(en).filter(([k]) => k.includes(to)); expect(hit.length, to).toBeGreaterThan(0); for (const [k, v] of hit) expect(v, k).toContain(now); } });
test('外壳的网站名单里，用得到的都有', () => {
  const java = readFileSync(new URL('../android/app/src/main/java/app/openmarket/mobile/Shell.java', import.meta.url), 'utf8'), all = ['econ', 'actuals', 'company', 'payouts', 'ipo', 'tradingview', 'market/rates', 'providers/mexc', 'providers/coinbasef', 'providers/cboe'].map(f => readFileSync(new URL(`../../server/src/${f}.ts`, import.meta.url), 'utf8')).join('\n');
  for (const [, host] of all.matchAll(/https:\/\/([a-z0-9.-]+\.[a-z]+)/g)) expect(java, host).toContain(`"${host}"`); expect(java).toContain('"api.github.com"');
});
test('版本号和电脑版一样，两个一起发', () => { const v = (p: string) => (JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8')) as { version: string }).version; expect(v('../package.json')).toBe(v('../../desktop/package.json')); });
test('正式的包只走加密连接，多带的两张根证书就是 Mozilla 名单里那两张', () => {
  const res = (p: string) => readFileSync(new URL(`../android/app/src/main/${p}`, import.meta.url), 'utf8');
  expect(res('AndroidManifest.xml')).toContain('android:usesCleartextTraffic="false"'); expect(res('AndroidManifest.xml')).toContain('@xml/net_rules'); expect(res('res/xml/net_rules.xml')).toContain('cleartextTrafficPermitted="false"');
  const print = (f: string) => new X509Certificate(res(`res/raw/${f}.pem`)).fingerprint256.replaceAll(':', '');
  expect(print('sectigo_e46')).toBe('C90F26F0FB1B4018B22227519B5CA2B53E2CA5B3BE5CF18EFE1BEF47380C5383'); expect(print('sectigo_r46')).toBe('7BB647A62AEEAC88BF257AA522D01FFEA395E0AB45C73F93F65654EC38F25A06');
});
