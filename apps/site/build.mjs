/* 生成介绍页：node apps/site/build.mjs，结果在 apps/site/dist。中文在根目录，英文在 en/ */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WORDS } from './words.mjs';
import { sayVersion } from '../../packages/shared/src/updates.ts';

const at = p => fileURLToPath(new URL(p, import.meta.url)), REPO = 'https://github.com/DreamlandMX/OpenMarket';
const version = JSON.parse(readFileSync(at('../desktop/package.json'), 'utf8')).version, shown = sayVersion(version), exe = at(`../../release/OpenMarket-Setup-${shown}.exe`);
if (!existsSync(exe)) throw Error(`先打包电脑版 ${version}，页面上要写安装包的大小`);
const apk = at(`../../release/OpenMarket-Android-${version}.apk`);
if (!existsSync(apk)) throw Error(`先打包安卓版 ${version}，页面上要写安装包的大小`);
const mb = file => Math.round(statSync(file).size / 1048576), size = mb(exe), APK = `${REPO}/releases/download/v${version}/OpenMarket-Android-${version}.apk`, WIN = `${REPO}/releases/download/v${version}/OpenMarket-Setup-${shown}.exe`;
const esc = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const SHARE = '<svg class="share" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m-4 4 4-4 4 4M7 10H5v11h14V10h-2"/></svg>';
/** webp 的宽高直接从文件头读 */
const webp = file => { const b = readFileSync(file), kind = b.toString('latin1', 12, 16); return kind === 'VP8 ' ? [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff] : kind === 'VP8X' ? [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1] : (() => { throw Error(`看不懂的图片 ${file}`); })(); };

function page(lang) {
  const w = WORDS[lang], up = lang === 'zh' ? '' : '../', app = `${up}../?app&amp;install=1`;
  const pic = (name, alt, first) => { const [x, y] = webp(at(`img/${name}.${lang}.dark.webp`)); return `<picture><source media="(prefers-color-scheme: light)" srcset="${up}img/${name}.${lang}.light.webp"><img src="${up}img/${name}.${lang}.dark.webp" width="${x}" height="${y}" alt="${esc(alt)}"${first ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async"></picture>`; };
  const list = items => `<ol>${items.map(s => `<li>${esc(s).replace('%i', SHARE)}</li>`).join('')}</ol>`, win = cls => `<a class="btn ${cls}" href="${WIN}">${w.win}</a>`;
  return `<!doctype html>
<html lang="${w.lang}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(w.title)}</title><meta name="description" content="${esc(w.about)}">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer"><meta name="color-scheme" content="dark light">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0f1113"><meta name="theme-color" media="(prefers-color-scheme: light)" content="#fafbf9">
<meta property="og:title" content="${esc(w.title)}"><meta property="og:description" content="${esc(w.about)}"><meta property="og:image" content="https://dreamlandmx.github.io/OpenMarket/home/img/main.${lang}.dark.webp">
<link rel="icon" href="${up}img/icon.png"><link rel="stylesheet" href="${up}style.css"><script src="${up}site.js"></script>
</head>
<body>
<header><div class="wrap bar">
<a class="brand" href="#top"><img src="${up}img/icon.png" width="28" height="28" alt="">OpenMarket</a>
<nav>${['features', 'use', 'get', 'faq'].map((id, i) => `<a href="#${id}">${w.nav[i]}</a>`).join('')}</nav>
<div class="side"><a class="go" href="${up}../?app">${w.web}</a><a href="${lang === 'zh' ? 'en/' : '../'}" lang="${lang === 'zh' ? 'en' : 'zh-CN'}">${w.other}</a><a href="${REPO}">${w.source}</a></div>
</div></header>
<main id="top">
<section class="hero"><div class="wrap">
<h1>${w.h1}</h1><p class="lead">${esc(w.lead)}</p>
<div class="acts">${win('main on-pc')}<a class="btn on-pc" href="#phone">${w.phone}</a><a class="btn main on-ios" href="${app}">${w.ios}</a><a class="btn main on-android" href="${APK}">${w.android}</a></div>
</div><div class="wrap shot on-pc">${pic('main', w.h1, true)}</div><div class="wrap duo on-phone">${pic('phone-b', w.mobile[3], true)}</div></section>

<section id="features"><div class="wrap">
<div class="head"><h2>${w.grid[0]}</h2><p>${esc(w.grid[1])}</p></div><div class="frame zoom">${pic('grid', w.grid[2])}</div>
</div></section>
<section><div class="wrap split"><div class="say"><h2>${w.pine[0]}</h2><p>${esc(w.pine[1])}</p></div><div class="frame zoom">${pic('pine', w.pine[2])}</div></div></section>
<section><div class="wrap"><div class="head"><h2>${w.screener[0]}</h2><p>${esc(w.screener[1])}</p></div><div class="frame">${pic('screener', w.screener[2])}</div></div></section>
<section><div class="wrap split flip"><div class="say"><h2>${w.calendar[0]}</h2><p>${esc(w.calendar[1])}</p></div><div class="frame small">${pic('calendar', w.calendar[2])}</div></div></section>
<section><div class="wrap split phones"><div class="say"><h2>${w.mobile[0]}</h2><p>${esc(w.mobile[1])}</p></div><div class="duo">${pic('phone-a', w.mobile[2])}<div class="on-pc">${pic('phone-b', w.mobile[3])}</div></div></div></section>

<section id="use"><div class="wrap"><h2>${w.use}</h2><ol class="steps">${w.steps.map(([h, p, alt], i) => `<li><div class="frame crop">${pic(['search', 'indicators', 'alert'][i], alt)}</div><h3><span>${i + 1}</span>${h}</h3><p>${esc(p)}</p></li>`).join('')}</ol></div></section>

<section id="get"><div class="wrap"><h2>${w.get}</h2><div class="cards">
<div class="card"><h3>${w.win2[0]}</h3><p class="meta">${w.win2[1].replace('%v', shown).replace('%s', size)}</p>${list(w.win2[2])}<div class="end">${win('main')}<a class="link" href="${REPO}/releases">${w.win2[3]}</a></div></div>
<div class="card" id="phone"><h3>${w.ios2[0]}</h3><p class="meta">${w.ios2[1]}</p>${list(w.ios2[2])}<div class="end"><a class="btn on-phone" href="${app}">${w.ios}</a><div class="scan on-pc"><img src="${up}img/qr.svg" width="112" height="112" alt="${w.qr}" loading="lazy"><p>${w.scan}</p></div></div></div>
<div class="card" id="android"><h3>${w.and2[0]}</h3><p class="meta">${w.and2[1].replace('%v', shown).replace('%s', mb(apk))}</p>${list(w.and2[2])}<div class="end"><a class="btn main on-android" href="${APK}">${w.android}</a><a class="btn off-android" href="${APK}">${w.android}</a><a class="link" href="${app}">${w.and2[3]}</a></div></div>
</div></div></section>

<section id="faq"><div class="wrap"><h2>${w.ask}</h2><dl>${w.faq.map(([q, a]) => `<div><dt>${esc(q)}</dt><dd>${esc(a)}</dd></div>`).join('')}</dl></div></section>
</main>
<footer><div class="wrap"><p>${esc(w.foot)}</p><div><a href="${REPO}">${w.source}</a><a href="${REPO}/issues">${w.issues}</a><a href="${REPO}/blob/main/LICENSE">${w.license}</a></div></div></footer>
</body>
</html>
`;
}

const dist = at('dist'); rmSync(dist, { recursive: true, force: true }); mkdirSync(at('dist/en'), { recursive: true });
cpSync(at('img'), at('dist/img'), { recursive: true }); for (const f of ['style.css', 'site.js']) cpSync(at(f), at(`dist/${f}`));
writeFileSync(at('dist/index.html'), page('zh')); writeFileSync(at('dist/en/index.html'), page('en')); console.log(`介绍页好了，电脑版 ${version}，${size} MB`);
