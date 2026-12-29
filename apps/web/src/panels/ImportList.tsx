import { MAX_LIST_ITEMS, isExternalRow, type Instrument } from '@om/shared';
import { readTradingView } from '../lib/api.ts';
import { previewLink, type LinkPreview } from '../lib/listFile.ts';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/Icon.tsx';

export interface ImportDone { /** 新建的那张表 */ name: string; /** 导入了几个 */ n: number; unknown: string[]; same: number; over: number; sections?: number }

/** 公开链接先预览，确认后新建；也可以直接导入文件。 */
export function ImportList({ market, onImport, onClose }: { market: ReadonlyMap<string, Instrument>; onImport: (file: File | LinkPreview) => Promise<ImportDone | string>; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), file = useRef<HTMLInputElement>(null), end = () => dialog.current!.close();
  const [done, setDone] = useState<ImportDone | null>(null), [problem, setProblem] = useState(''), [over, setOver] = useState(false), [busy, setBusy] = useState(false);
  const [url, setUrl] = useState(''), [preview, show] = useState<LinkPreview | null>(null);
  const input = useRef<HTMLInputElement>(null), request = useRef<AbortController | null>(null);
  useEffect(() => { dialog.current!.showModal(); input.current?.focus(); return () => request.current?.abort(); }, []);
  useEffect(() => { if (done || preview) dialog.current?.querySelector<HTMLElement>('.go .primary')?.focus(); }, [done, preview]);

  const read = async () => {
    if (!url.trim() || busy) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true); setProblem('');
    try {
      const list = await readTradingView(url.trim(), controller.signal);
      if (!controller.signal.aborted) show(previewLink(list, [...market.values()]));
    } catch (e) {
      if (!controller.signal.aborted) setProblem((e as Error).message);
    } finally { request.current = null; setBusy(false); }
  };
  const take = async (f: File | LinkPreview | undefined) => {
    if (!f || busy || done || (preview && f !== preview)) return;
    setBusy(true); setProblem('');
    try {
      const r = await onImport(f);
      if (typeof r === 'string') setProblem(r); else setDone(r);
    } catch (e) { setProblem((e as Error).message); }
    finally { setBusy(false); }
  };
  const saving = busy && !request.current;
  const tooMany = !!preview && preview.items.length > MAX_LIST_ITEMS;
  return <dialog ref={dialog} className={`small wide droplist importlist ${over ? 'over' : ''}`} aria-label="导入自选表" onCancel={e => { if (saving) e.preventDefault(); }} onClose={onClose} onClick={e => { if (!saving && e.target === dialog.current) end(); }}
    onDragOver={e => { e.preventDefault(); if (!done && !preview && !busy) setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files[0]); }}>
    <div className="dh"><h2>导入自选表</h2><button className="b ic" aria-label="关闭" disabled={saving} onClick={end}><Icon name="close" /></button></div>
    {done ? <div className="came" role="status">
      <p><b>{`导入了 ${done.n} 个品种，放在新表“${done.name}”里`}</b></p>
      {done.sections !== undefined && <p>{`已保留 ${done.sections} 个分组和原始顺序`}</p>}
      {done.same > 0 && <p>{`有 ${done.same} 个和表里的是同一个品种，已合并`}</p>}
      {done.over > 0 && <p>{`有 ${done.over} 个放不下`}</p>}
      {done.unknown.length > 0 && <><p>{`有 ${done.unknown.length} 个这里没有，没导入：`}</p><div className="lost" tabIndex={0} aria-label="没导入的代码">{done.unknown.map((u, i) => <span key={i} translate="no">{u}</span>)}</div></>}
    </div> : preview ? <div className="how">
      <h3 translate="no">{preview.name}</h3>
      <p>{`${preview.items.length - preview.sections} 个品种，${preview.sections} 个分组，${preview.unavailable} 行暂无独立行情`}</p>
      <div className="tvrows" role="list" tabIndex={0} aria-label="原表预览">
        {preview.items.map((id, i) => {
          const raw = preview.original[i]!, match = market.get(id);
          if (id.startsWith('#')) return <strong role="listitem" key={i} translate="no">{raw.slice(3)}</strong>;
          return <div key={i} role="listitem"><span translate="no">{raw}</span>
            <small>{isExternalRow(id) ? '保留原代码' : <span translate="no">→ {match?.code ?? id} ({id})</span>}</small></div>;
        })}
      </div>
      <p>右侧是本机匹配的行情，可能是不同市场的合约。未匹配或重复的行保留原代码和位置。</p>
      {tooMany && <p className="err" role="alert">{`超过 ${MAX_LIST_ITEMS} 行，只能预览，不会截断导入`}</p>}
    </div> : <div className="how">
      <label htmlFor="tv-share">TradingView 公开分享链接</label>
      <input id="tv-share" ref={input} type="url" autoComplete="off" spellCheck={false} maxLength={2048}
        placeholder="https://www.tradingview.com/watchlists/…" value={url} disabled={busy}
        onChange={e => { setUrl(e.target.value); setProblem(''); }}
        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); void read(); } }} />
      <p>开启 Share list 后复制链接。无需登录，先预览再新建，不修改已有自选表。</p>
      <details><summary>也可以拖入 TXT 或 CSV 文件</summary>
        <p>在 TradingView 自选表中打开大表格，点下载图标导出 TXT，再选择文件或拖到这里。</p>
      </details>
    </div>}
    {problem && <p className="err" role="alert">{problem}</p>}
    <div className="go">{done ? <button className="primary" onClick={end}>知道了</button> : preview ? <>
      <button className="b" disabled={busy} onClick={() => { show(null); setProblem(''); }}>返回</button>
      <button className="primary" disabled={busy || tooMany || !preview.items.length} onClick={() => void take(preview)}>{busy ? '正在保存' : '新建自选表'}</button>
    </> : <>
      <button className="b" disabled={busy} onClick={() => file.current!.click()}>选择文件</button>
      <button className="primary" disabled={busy || !url.trim()} onClick={() => void read()}>{busy ? '正在读取' : '读取链接'}</button>
    </>}</div>
    <input ref={file} type="file" accept=".txt,.csv,text/plain,text/csv" hidden aria-label="选择自选表文件" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void take(f); }} />
  </dialog>;
}
