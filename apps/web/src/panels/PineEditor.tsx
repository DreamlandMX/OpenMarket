import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent } from 'react';
import { MAX_SOURCE, scriptName, type Script } from '@om/shared';
import { useHold, type ScriptEngine } from '../pine/engine.ts';
import { SAMPLES } from '../pine/samples.ts';
import { Icon } from '../ui/Icon.tsx';
import { Menu } from '../ui/Menu.tsx';

const KEY = 'om.pine', NEW = 'new', LINE = 20;
interface Saved { height: number; /** 还没运行或保存的修改，键是脚本编号 */ drafts: Record<string, string> }
function load(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { height: Number(v.height) || 300, drafts: Object.fromEntries(Object.entries(v.drafts ?? {}).filter((e): e is [string, string] => typeof e[1] === 'string')) };
  } catch { return { height: 300, drafts: {} }; }
}
/** 脚本删掉以后，没保存的修改也不留 */
export function forget(id: string): void { const s = load(); if (id in s.drafts) { delete s.drafts[id]; localStorage.setItem(KEY, JSON.stringify(s)); } }

interface Props { engine: ScriptEngine; /** 正在编辑的脚本，null 是还没保存过的新脚本 */ current: string | null; onCurrent: (id: string | null) => void; onInputs: (id: string) => void; /** 从图上拿掉，forever 是整个删掉 */ onDrop: (id: string, forever?: boolean) => void; /** 看策略的回测结果 */ onTest: (id: string) => void; /** 用这份脚本筛自选表 */ onScreen: (s: Script) => void; onClose: () => void }
export function PineEditor({ engine, current, onCurrent, onInputs, onDrop, onTest, onScreen, onClose }: Props) {
  const { scripts, runs, ready } = useSyncExternalStore(engine.subscribe, engine.state);
  const [saved, setSaved] = useState(load), [message, setMessage] = useState(''), [sure, setSure] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null), gutter = useRef<HTMLDivElement>(null), panel = useRef<HTMLElement>(null);
  const script = scripts.find(s => s.id === current), id = script?.id ?? NEW, run = script?.on ? runs[script.id] : undefined; useHold(engine, script ? [script.id] : []);
  const text = saved.drafts[id] ?? script?.source ?? '', dirty = text !== (script?.source ?? ''), lines = text.split('\n').length, badLine = !dirty ? run?.error?.line : undefined;

  // 打字时不必每个字都写盘
  const latest = useRef(saved); latest.current = saved;
  useEffect(() => { const t = setTimeout(() => localStorage.setItem(KEY, JSON.stringify(saved)), 300); return () => clearTimeout(t); }, [saved]);
  useEffect(() => { const save = () => localStorage.setItem(KEY, JSON.stringify(latest.current)); addEventListener('pagehide', save); return () => { removeEventListener('pagehide', save); save(); }; }, []);
  useEffect(() => { setMessage(''); setSure(false); if (area.current) { area.current.scrollTop = 0; area.current.scrollLeft = 0; area.current.focus({ preventScroll: true }); } }, [id]);
  const sync = () => { if (gutter.current && area.current) gutter.current.style.transform = `translateY(${-area.current.scrollTop}px)`; };
  useLayoutEffect(sync);

  const draft = (key: string, value: string | undefined) => setSaved(s => { const { [key]: _, ...drafts } = s.drafts; return { ...s, drafts: value === undefined ? drafts : { ...drafts, [key]: value } }; });
  // 在别处（比如指标窗口）删掉的脚本，这里的草稿也跟着去掉
  const known = useRef(scripts);
  useEffect(() => { for (const s of known.current) if (!scripts.some(x => x.id === s.id)) draft(s.id, undefined); known.current = scripts; }, [scripts]);
  const edit = (value: string) => { setMessage(''); draft(id, value === script?.source ? undefined : value); };
  const commit = (on: boolean): boolean => {
    if (!text.trim()) return false;
    if (text.length > MAX_SOURCE) { setMessage(`代码太长，最多 ${MAX_SOURCE.toLocaleString('en-US')} 个字符`); return false; }
    const next: Script = script ? { ...script, source: text, on } : { id: crypto.randomUUID(), source: text, on, hidden: false, inputs: {} };
    const again = script?.on && on && !dirty, no = engine.put(on ? { ...next, hidden: script?.on ? next.hidden : false } : next);
    setMessage(no); if (no) return false;
    if (again) engine.rerun(next.id);
    draft(id, undefined); if (!script) onCurrent(next.id);
    return true;
  };
  const create = (source?: string) => {
    // 没保存过的新脚本先存起来，不会丢
    if (!script && text.trim() && !commit(false)) return;
    if (source === undefined) { onCurrent(null); return; }
    const s: Script = { id: crypto.randomUUID(), source, on: false, hidden: false, inputs: {} };
    const no = engine.put(s); if (no) setMessage(no); else onCurrent(s.id);
  };

  const type = (value: string) => { document.execCommand('insertText', false, value); };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    const t = e.currentTarget, ctrl = e.ctrlKey || e.metaKey, { selectionStart: a, selectionEnd: b, value } = t, start = value.lastIndexOf('\n', a - 1) + 1;
    if (ctrl && e.key === 'Enter') { e.preventDefault(); commit(true); }
    else if (ctrl && e.key.toLowerCase() === 's') { e.preventDefault(); commit(script?.on ?? false); }
    else if (e.key === 'Escape') t.blur();
    else if (e.key === 'Tab' && !ctrl) {
      e.preventDefault();
      if (!e.shiftKey && a === b) { type(' '.repeat(4 - (a - start) % 4)); return; }
      const end = b > a && value[b - 1] === '\n' ? b - 1 : b, block = value.slice(start, end), next = block.replace(/^/gm, e.shiftKey ? '' : '    ').replace(e.shiftKey ? /^ {1,4}|^\t/gm : /$^/, '');
      if (next === block) return;
      t.setSelectionRange(start, end); if (next) type(next); else document.execCommand('delete');
      if (a !== b) t.setSelectionRange(start, start + next.length);
    } else if (e.key === 'Enter' && !e.shiftKey && a === b) {
      const line = value.slice(start, a), indent = /^[ \t]*/.exec(line)![0], deeper = /=>\s*$/.test(line) || /^\s*(if|else|for|while|switch|type|enum)\b/.test(line);
      if (indent || deeper) { e.preventDefault(); type(`\n${indent}${deeper ? '    ' : ''}`); }
    }
  };
  const jump = (n: number) => {
    const t = area.current!, all = text.split('\n'), at = all.slice(0, n - 1).join('\n').length + (n > 1 ? 1 : 0);
    t.focus(); t.setSelectionRange(at, at + (all[n - 1]?.length ?? 0)); t.scrollTop = Math.max(0, (n - 4) * LINE);
  };

  const resize = (height: number) => setSaved(s => ({ ...s, height: Math.round(Math.max(160, Math.min(height, innerHeight * 0.7))) }));
  const drag = (e: PointerEvent) => {
    const from = e.clientY, height = panel.current!.offsetHeight, el = e.currentTarget; el.setPointerCapture(e.pointerId);
    const move = (m: Event) => resize(height + from - (m as globalThis.PointerEvent).clientY), stop = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', stop); el.removeEventListener('pointercancel', stop); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop);
  };

  const name = text.trim() ? scriptName(text) : '新脚本', result = run?.result;
  return <section className="pine" ref={panel} style={{ height: saved.height }} aria-label="Pine 脚本编辑器">
    <div className="grip" role="separator" aria-orientation="horizontal" aria-label="调整编辑器高度" aria-valuenow={saved.height} tabIndex={0} onPointerDown={drag} onKeyDown={e => { const d = { ArrowUp: 20, ArrowDown: -20 }[e.key]; if (d) { e.preventDefault(); resize(saved.height + d); } }} />
    <div className="ph">
      <Menu label="选择脚本" width={280} className="text pick" trigger={<><b>{name}</b>{dirty && <i className="unsaved" title="有未保存的修改" />}<Icon name="down" /></>}>{close => <>
        {(!!scripts.length || !!saved.drafts[NEW]) && <h4>我的脚本</h4>}
        {!!saved.drafts[NEW]?.trim() && <div className={`item ${script ? '' : 'on'}`}><button onClick={() => { onCurrent(null); close(); }}><span>{scriptName(saved.drafts[NEW]!)}</span><small>未保存</small></button></div>}
        {scripts.map(s => <div key={s.id} className={`item ${s.id === id ? 'on' : ''}`}><button aria-pressed={s.id === id} onClick={() => { onCurrent(s.id); close(); }}><span>{scriptName(s.source)}</span>{s.on && <small>在图上</small>}</button></div>)}
        <h4>示例</h4>
        {SAMPLES.map(s => <div key={s.slice(0, 80)} className="item"><button disabled={!ready} onClick={() => { create(s); close(); }}><span>{scriptName(s)}</span><small>复制一份</small></button></div>)}
      </>}</Menu>
      <button className="b text" onClick={() => create()} disabled={!ready || (!script && !text.trim())}><Icon name="plus" />新建</button>
      {!!(run?.inputs.length || run?.raw) && <button className="b text" onClick={() => onInputs(id)}><Icon name="settings" />设置</button>}
      {script && (sure ? <button className="b text bad" onBlur={() => setSure(false)} onClick={() => { onDrop(script.id, true); draft(script.id, undefined); setSure(false); onCurrent(scripts.find(s => s.id !== script.id)?.id ?? null); }}>确认删除</button> : <button className="b text" onClick={() => setSure(true)}><Icon name="trash" />删除</button>)}
      {script && <button className="b text" disabled={dirty} title={dirty ? '先保存修改，再用它筛选' : '用这份脚本筛正在看的自选表'} onClick={() => onScreen(script)}><Icon name="filter" />用此脚本筛选</button>}
      <span className="grow" />
      {script?.on && <button className="b text" onClick={() => onDrop(script.id)}>从图表移除</button>}
      {!script?.on && <button className="b text" disabled={!ready || !dirty || !text.trim()} title="保存（Ctrl+S）" onClick={() => commit(false)}>保存</button>}
      <button className="primary" disabled={!ready || !text.trim()} title="运行（Ctrl+Enter）" onClick={() => commit(true)}>{script?.on ? '更新图表' : '添加到图表'}</button>
      <button className="b ic" aria-label="关闭编辑器" title="关闭编辑器" onClick={onClose}><Icon name="close" /></button>
    </div>
    <div className="code">
      <div className="nums" aria-hidden="true" style={{ width: `${Math.max(2, String(lines).length) + 2}ch` }}><div ref={gutter}><pre>{Array.from({ length: lines }, (_, i) => i + 1).join('\n')}</pre>{badLine && <i style={{ top: 8 + (badLine - 1) * LINE }}>{badLine}</i>}</div></div>
      <textarea ref={area} value={text} wrap="off" spellCheck={false} autoCapitalize="off" autoCorrect="off" aria-label="Pine 代码" placeholder={'把 Pine 代码粘贴到这里，然后点“添加到图表”。\n支持 v5 和 v6。'} onChange={e => edit(e.target.value)} onKeyDown={onKey} onScroll={sync} />
    </div>
    <div className="out">
      {message ? <p className="bad" role="alert">{message}</p>
        : run?.error ? <p className="bad" role="alert">{run.error.line && !dirty ? <button className="jump" onClick={() => jump(run.error!.line!)}>{run.error.text}</button> : run.error.text}</p>
        : run?.busy || run?.done ? <p>{run.old ? '先显示上次的图，正在更新' : '正在计算'}{run.done ? ` ${Math.floor(run.done * 100)}%` : ''}</p>
        : result ? <p>已画到图上，用 {(result.backtest?.bars ?? run!.bars!).toLocaleString('en-US')} 根 K 线，耗时 {run!.ms} 毫秒。{dirty && '代码改过了，点“更新图表”后生效。'}{script?.hidden && '目前是隐藏的，可以在图例里显示。'}{result.backtest && <button className="jump" onClick={() => onTest(id)}>查看回测结果</button>}</p>
        : <p>{!text.trim() ? '也可以从左上角的菜单里打开示例。' : script?.on ? '等待 K 线' : '还没有放到图上'}</p>}
      {!message && !run?.error && result?.warnings.map(w => <p key={w} className="caution">{w}</p>)}
    </div>
  </section>;
}
