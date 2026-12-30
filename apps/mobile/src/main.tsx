import { firstLook } from '../../web/src/lib/firstLook.ts';
import { loadWords } from '../../web/src/lib/words.ts';
import '../../web/src/style.css';
import './phone.css';
import { stuck, unloaded } from './boot.ts';
// 很多文字在模块加载时就定了，所以先定语言，再加载别的
if (document.documentElement.hasAttribute('data-leaving')) await new Promise(() => { /* 正在换到介绍页，见 public/gate.js */ });
try {
  if (!('showPopover' in HTMLElement.prototype)) (await import('./popover.ts')).patch();
  firstLook(localStorage, false, navigator.language, matchMedia('(prefers-color-scheme: light)').matches); await loadWords(); await import('./start.tsx');
} catch (e) { if (unloaded((e as Error).message)) stuck(); throw e; }
