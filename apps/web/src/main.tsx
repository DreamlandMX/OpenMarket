import { EN, loadWords, savedLang } from './lib/words.ts';
import './style.css';

// 很多文字和设置在模块加载时就定了，所以先定语言，再拿设置，最后才加载页面。这个文件不能直接引入别的模块
await loadWords();
const { takeSettings } = await import('./lib/pageSettings.ts');
await takeSettings();
// 别处换过语言。设置已经存到这里了，重新打开就是新的语言
if ((savedLang() === 'en') !== EN) location.reload();
else {
  const [{ createRoot }, { App }] = await Promise.all([import('react-dom/client'), import('./App.tsx')]);
  createRoot(document.getElementById('root')!).render(<App />);
}
