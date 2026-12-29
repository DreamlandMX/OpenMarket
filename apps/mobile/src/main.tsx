import { loadWords } from '../../web/src/lib/words.ts';
import '../../web/src/style.css';
import './phone.css';
// 很多文字在模块加载时就定了，所以先定语言，再加载别的
if (!('showPopover' in HTMLElement.prototype)) (await import('./popover.ts')).patch();
await loadWords(); await import('./start.tsx');
