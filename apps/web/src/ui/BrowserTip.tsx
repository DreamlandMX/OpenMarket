import { useState } from 'react';
import { app, askBrowser, asksBrowser, openInBrowser } from '../lib/desktop.ts';
import { Icon } from './Icon.tsx';

/** 打开软件时问一句要不要在浏览器里看。网址可以自己抄过去，也可以直接跳转 */
export function BrowserTip() {
  const [open, setOpen] = useState(() => !!app && asksBrowser()), [always, setAlways] = useState(false), [said, setSaid] = useState(''); if (!open) return null;
  const copy = () => navigator.clipboard.writeText(location.origin).then(() => setSaid('网址已复制，粘贴到浏览器的地址栏就能打开'), () => setSaid('没有复制成功，可以照着上面的网址输入'));
  const never = () => { askBrowser(false); setOpen(false); };
  return <aside className="webtip" aria-label="在浏览器里看盘">
    <span className="popside"><Icon name="browser" /></span><div className="popbody"><header><b>想在网页上看盘吗？</b><button className="b ic" aria-label="关闭，继续用这个窗口" title="关闭" onClick={() => setOpen(false)}><Icon name="close" /></button></header>
    <p>这个窗口和网页的内容一样，用哪个都行。软件开着时，在这台电脑的浏览器里输入：</p>
    <div className="wturl"><code>{location.origin}</code><button className="b text" onClick={copy}><Icon name="copy" />复制网址</button></div>
    {said && <p role="status">{said}</p>}
    <label className="synced"><input type="checkbox" checked={always} onChange={e => setAlways(e.target.checked)} />以后点图标都直接打开网页</label>
    <div className="wtgo"><button className="b text" onClick={never}>不再提示</button><button className="b text line" onClick={() => setOpen(false)}>就用这个窗口</button><button className="primary" onClick={() => { openInBrowser(always); setOpen(false); }}>打开网页</button></div></div>
  </aside>;
}
