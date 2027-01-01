import { EN, loadWords, savedLang } from './lib/words.ts';
import './style.css';
import './desk.css';

// 手机版有自己的入口，不会写这一项。只有这里才显示标签栏
document.documentElement.dataset.shell = 'web';

// 很多文字和设置在模块加载时就定了，所以先定语言，再拿设置，最后才加载页面。这个文件不能直接引入别的模块
const used = await fetch('/api/page').then(r => r.json()).then(v => !!v.page, () => true), { firstLook } = await import('./lib/firstLook.ts');
if (firstLook(localStorage, used, navigator.language, matchMedia('(prefers-color-scheme: light)').matches)) { sessionStorage.setItem('om.first', '1'); void import('./lib/desktop.ts').then(async m => { const { savedLang } = await import('./lib/words.ts'); await m.app?.set({ lang: savedLang() }); }).catch(() => { /* 托盘菜单的语言没有换成，不要紧 */ }); }
await loadWords();
const { takeSettings } = await import('./lib/pageSettings.ts');
await takeSettings();
// 别处换过语言。设置已经存到这里了，重新打开就是新的语言
if ((savedLang() === 'en') !== EN) location.reload();
else {
  // 品种名单最大，趁页面还在加载先去要
  (await import('./lib/early.ts')).askEarly('/api/instruments');
  const [{ createRoot }, { App }] = await Promise.all([import('react-dom/client'), import('./App.tsx')]);
  createRoot(document.getElementById('root')!).render(<App />);
}
(await import('./ui/dragScroll.ts')).followDrag();
