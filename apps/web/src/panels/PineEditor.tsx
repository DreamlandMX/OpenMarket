import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent } from 'react';
import { MAX_SOURCE, scriptName, type Script } from '@om/shared';
import { useHold, type ScriptEngine } from '../pine/engine.ts';
import { SAMPLES } from '../pine/samples.ts';
import { explain } from '../pine/messages.ts';
import { isAlien, isOld, modernize, versionOf } from '../pine/modernize.ts';
import { hints, inks } from '../pine/paintCode.ts';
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
  const text = saved.drafts[id] ?? script?.source ?? '', dirty = text !== (script?.source ?? ''), lines = text.split('\n').length, badLine = !dirty ? run?.error?.line : undefined, coded = useMemo(() => text.length > 60_000 ? null : inks(text), [text]), [tips, setTips] = useState<{ from: number; list: string[]; pick: number; x: number; y: number } | null>(null), veil = useRef<HTMLPreElement>(null);

  // 打字时不必每个字都写盘
  const latest = useRef(saved); latest.current = saved;
  useEffect(() => { const t = setTimeout(() => localStorage.setItem(KEY, JSON.stringify(saved)), 300); return () => clearTimeout(t); }, [saved]);
  useEffect(() => { const save = () => localStorage.setItem(KEY, JSON.stringify(latest.current)); addEventListener('pagehide', save); return () => { removeEventListener('pagehide', save); save(); }; }, []);
  useEffect(() => { setMessage(''); setFailed(null); setSure(false); if (area.current) { area.current.scrollTop = 0; area.current.scrollLeft = 0; area.current.focus({ preventScroll: true }); } }, [id]);
  const sync = () => { if (gutter.current && area.current) gutter.current.style.transform = `translateY(${-area.current.scrollTop}px)`; if (veil.current && area.current) veil.current.style.transform = `translate(${-area.current.scrollLeft}px,${-area.current.scrollTop}px)`; };
  /** 打字时在光标下面列出能补成什么 */
  const suggest = (t: HTMLTextAreaElement) => { const got = t.selectionStart === t.selectionEnd ? hints(t.value, t.selectionStart) : null; if (!got) return setTips(null); const before = t.value.slice(0, got.from), row = before.split('\n').length, col = got.from - before.lastIndexOf('\n') - 1; setTips({ ...got, pick: 0, x: col, y: row * LINE + 8 - t.scrollTop }); };
  const fillIn = (name: string) => { const t = area.current!; if (!tips) return; t.focus(); t.setSelectionRange(tips.from, t.selectionEnd); type(name); setTips(null); };
  useLayoutEffect(sync);

  const draft = (key: string, value: string | undefined) => setSaved(s => { const { [key]: _, ...drafts } = s.drafts; return { ...s, drafts: value === undefined ? drafts : { ...drafts, [key]: value } }; });
  // 在别处（比如指标窗口）删掉的脚本，这里的草稿也跟着去掉
  const known = useRef(scripts);
  useEffect(() => { for (const s of known.current) if (!scripts.some(x => x.id === s.id)) draft(s.id, undefined); known.current = scripts; }, [scripts]);
  const edit = (value: string) => { setMessage(''); setFailed(null); setNote(''); draft(id, value === script?.source ? undefined : value); };
  /** 刚放上去、还没算出来的。算不出就拿下来，不在图上留一条“运行出错” */
  const trying = useRef<{ id: string; fresh: boolean; text: string } | null>(null), [failed, setFailed] = useState<{ text: string; line?: number } | null>(null), [note, setNote] = useState('');
  useEffect(() => {
    const t = trying.current, now = t && runs[t.id], s = t && scripts.find(x => x.id === t.id); if (!t || !s) return; if (now?.result) { trying.current = null; return; } if (!now?.error) return;
    trying.current = null; const why = { text: now.error.text, ...(now.error.line && { line: now.error.line }) };
    // 新粘进来的退回成还没保存的，不在“我的脚本”里留一份坏的
    if (t.fresh) { onCurrent(null); draft(NEW, t.text); engine.remove(t.id); } else engine.put({ ...s, on: false }); setTimeout(() => setFailed(why));
  }, [runs, scripts]);
  const commit = (on: boolean): boolean => {
    if (!text.trim()) return false; setFailed(null); setNote('');
    if (on && isAlien(text)) { setMessage(explain('ALIEN').text); return false; }
    if (on && isOld(text)) { const was = versionOf(text), next = modernize(text); setNote(was ? `这是 v${was} 的旧写法，已自动换成 v5。换过的地方请核对一下。` : '这是旧写法，已自动换成 v5。换过的地方请核对一下。'); return keep(next, on); }
    return keep(text, on);
  };
  const keep = (text: string, on: boolean): boolean => {
    if (text.length > MAX_SOURCE) { setMessage(`代码太长，最多 ${MAX_SOURCE.toLocaleString('en-US')} 个字符`); return false; }
    const next: Script = script ? { ...script, source: text, on } : { id: crypto.randomUUID(), source: text, on, hidden: false, inputs: {} };
    const again = script?.on && on && !dirty, no = engine.put(on ? { ...next, hidden: script?.on ? next.hidden : false } : next);
    setMessage(no); if (no) return false;
    if (on && !script?.on) trying.current = { id: next.id, fresh: !script, text };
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
    if (tips && !e.ctrlKey && !e.metaKey) { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); setTips({ ...tips, pick: (tips.pick + d + tips.list.length) % tips.list.length }); return; } if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); fillIn(tips.list[tips.pick]!); return; } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setTips(null); return; } }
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
      </>}</Menu>
      <Menu label="示例" width={280} className="text" trigger={<><Icon name="code" />示例<Icon name="down" /></>}>{close => <>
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
      <div className={`write ${coded ? 'inked' : ''}`}>{coded && <pre ref={veil} aria-hidden="true">{coded.map(([t, k], i) => k ? <span key={i} className={`k-${k}`}>{t}</span> : t)}{'\n'}</pre>}
      <textarea ref={area} value={text} wrap="off" spellCheck={false} autoCapitalize="off" autoCorrect="off" aria-label="Pine 代码" placeholder={'把 Pine 代码粘贴到这里，然后点“添加到图表”。\n支持 v5 和 v6，旧的 v3、v4 会自动换写法。'} onChange={e => { edit(e.target.value); suggest(e.target); }} onKeyDown={onKey} onBlur={() => setTimeout(() => setTips(null), 150)} onClick={() => setTips(null)} onScroll={() => { sync(); setTips(null); }} />
      {tips && <ul className="tips" role="listbox" aria-label="补全" style={{ left: `min(calc(${tips.x}ch + 8px - ${area.current?.scrollLeft ?? 0}px), calc(100% - 230px))`, top: tips.y }}>{tips.list.map((n, i) => <li key={n}><button type="button" role="option" aria-selected={i === tips.pick} tabIndex={-1} onMouseDown={e => { e.preventDefault(); fillIn(n); }}>{n}</button></li>)}</ul>}</div>
    </div>
    <div className="out">
      {message ? <p className="bad" role="alert">{message}</p>
        : failed ? <p className="bad" role="alert">没有放到图上：{failed.line ? <button className="jump" onClick={() => jump(failed.line!)}>{failed.text}</button> : failed.text}</p>
        : run?.error ? <p className="bad" role="alert">{run.error.line && !dirty ? <button className="jump" onClick={() => jump(run.error!.line!)}>{run.error.text}</button> : run.error.text}</p>
        : run?.busy || run?.done ? <p>{run.old ? '先显示上次的图，正在更新' : '正在计算'}{run.done ? ` ${Math.floor(run.done * 100)}%` : ''}</p>
        : result ? <p>已画到图上，用 {(result.backtest?.bars ?? run!.bars!).toLocaleString('en-US')} 根 K 线，耗时 {run!.ms} 毫秒。{dirty && '代码改过了，点“更新图表”后生效。'}{script?.hidden && '目前是隐藏的，可以在图例里显示。'}{result.backtest && <button className="jump" onClick={() => onTest(id)}>查看回测结果</button>}</p>
        : <p>{!text.trim() ? '也可以点上面的“示例”，挑一个改着用。' : script?.on ? '等待 K 线' : '还没有放到图上'}</p>}
      {note && <p className="caution" role="status">{note}</p>}
      {!message && !run?.error && result?.warnings.map(w => <p key={w} className="caution">{w}</p>)}
    </div>
  </section>;
}
