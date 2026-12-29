import { useEffect, type ComponentProps } from 'react';
import { createPortal } from 'react-dom';
import { PineEditor as Desktop } from '../../../web/src/panels/PineEditor.tsx';
import { Icon } from '../../../web/src/ui/Icon.tsx';
import { PIECES, plain, SIGNS } from '../typing.ts';
export * from '../../../web/src/panels/PineEditor.tsx';

const area = () => document.querySelector<HTMLTextAreaElement>('.pine .code textarea');
/** 用浏览器自己的插入，撤销才接得上 */
const put = (code: string) => { const t = area(); if (!t) return; t.focus({ preventScroll: true }); const from = t.selectionStart, [a = '', b, c] = code.split('|'), text = code.replaceAll('|', ''); document.execCommand('insertText', false, text); if (b !== undefined) t.setSelectionRange(from + a.length, from + a.length + (c === undefined ? 0 : b.length)); };
const press = (key: string, shiftKey = false) => { const t = area(); t?.focus({ preventScroll: true }); t?.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true })); };
const back = (what: 'undo' | 'redo') => { area()?.focus({ preventScroll: true }); document.execCommand(what); };

/** 编辑器就是电脑版那个，下面多两排：常用代码和手机键盘上难找的符号。键盘弹出来时整个让到键盘上面 */
export function PineEditor(p: ComponentProps<typeof Desktop>) {
  useEffect(() => {
    const root = document.documentElement, v = visualViewport; const fit = () => { if (!v) return; root.style.setProperty('--vt', `${Math.max(0, v.offsetTop)}px`); const under = Math.max(0, innerHeight - v.offsetTop - v.height); root.style.setProperty('--vb', `${under}px`); root.toggleAttribute('data-typing', under > 120); };
    const typed = (e: InputEvent) => { if (e.target !== area() || e.inputType !== 'insertText' || !e.data || e.isComposing) return; const t = area()!, line = t.value.slice(t.value.lastIndexOf('\n', t.selectionStart - 1) + 1, t.selectionStart), to = plain(line, e.data); if (to === e.data) return; e.preventDefault(); document.execCommand('insertText', false, to); };
    fit(); v?.addEventListener('resize', fit); v?.addEventListener('scroll', fit); addEventListener('beforeinput', typed, true);
    return () => { v?.removeEventListener('resize', fit); v?.removeEventListener('scroll', fit); removeEventListener('beforeinput', typed, true); for (const k of ['--vt', '--vb']) root.style.removeProperty(k); root.removeAttribute('data-typing'); };
  }, []);
  return <><Desktop {...p} />{createPortal(<div className="ph-keys" role="toolbar" aria-label="写代码的快捷按钮" onMouseDown={e => e.preventDefault()}>
    <div>{PIECES.map(([name, code]) => <button key={name} type="button" onClick={() => put(code)}>{name}</button>)}</div>
    <div><button type="button" className="ph-sign" aria-label="缩进" onClick={() => press('Tab')}>⇥</button><button type="button" className="ph-sign" aria-label="减少缩进" onClick={() => press('Tab', true)}>⇤</button><button type="button" aria-label="撤销" onClick={() => back('undo')}><Icon name="undo" /></button><button type="button" aria-label="重做" onClick={() => back('redo')}><Icon name="redo" /></button>{SIGNS.map(s => <button key={s} type="button" className="ph-sign" onClick={() => put(s)}>{s}</button>)}</div></div>, document.body)}</>;
}
