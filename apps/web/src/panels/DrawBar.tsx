import type { Timeline } from '../lib/timeline.ts';
import { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { DrawSettings } from './DrawSettings.tsx';
import { ImagePicker } from './ImagePicker.tsx';
import { CURSOR_ICON, CURSORS, type Cursor } from '../chart/cursor.ts';
import { keepImage, pictureIn } from '../lib/images.ts';
import { canAlert, hasText, isFree, MAX_TEXT, type Drawing, type DrawingTool } from '@om/shared';
import { defaultColor, type DrawingLayer, type Tool } from '../chart/drawings.ts';
import { fontSize } from '../chart/overlays.ts';
import { zoom } from '../chart/zoom.ts';
import { Icon, Star, ToolIcon } from '../ui/Icon.tsx';
import type { ToolIcon as ToolIconName } from '../ui/toolIcons.ts';
import { ColorMenu } from '../ui/ColorMenu.tsx';
import { Menu } from '../ui/Menu.tsx';
import { Check } from '../ui/Check.tsx';
import { ToolTip } from '../ui/ToolTip.tsx';
import { clearLabel } from './DrawingList.tsx';
import { usualStyle } from '../chart/drawingStore.ts';
import { styleOf } from '../lib/templates.ts';
import { Shelf, TemplateMenu } from './TemplateMenu.tsx';
import { keyText, pressedAction, useKeys } from '../lib/keys.ts';
import { controls, GROUPS, TOOLS, widthName, widthText } from './tools.ts';

const ARROWS: Record<string, [right: number, up: number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
export const useDrawings = (layer: DrawingLayer) => useSyncExternalStore(layer.subscribe, layer.state);

/** 每一组上次用的工具，刷新后还在 */
const LAST = 'om.lasttools', readLast = (): DrawingTool[] => { let own: unknown[] = []; try { const v = JSON.parse(localStorage.getItem(LAST) ?? '[]'); if (Array.isArray(v)) own = v; } catch { /* 坏了就用第一个 */ } return GROUPS.map((g, i) => g.sections.flatMap(s => s[1]).find(t => t === own[i]) ?? g.sections[0]![1][0]!); };
interface Favorites { tools: DrawingTool[]; onTools: (tools: DrawingTool[]) => void; shown: boolean; onShown: (on: boolean) => void }
/** 图上的指标和脚本：有几个、是不是全部隐藏着 */
export interface Extras { count: number; veiled: boolean; onVeil: (on: boolean) => void; /** lines 是画线也一起删 */ onClear: (lines?: boolean) => void }
export function DrawBar({ notes, layer, tools: stars, onTools, shown, onShown, extras, cursor, onCursor, replaying }: { /** 菜单里和鼠标停上去时，写出每个工具的用途 */ notes: boolean; layer: DrawingLayer; extras: Extras; cursor: Cursor; onCursor: (c: Cursor) => void; /** 回放时方向键是往后走一根 */ replaying: boolean } & Favorites) {
  const bar = useRef<HTMLElement>(null);
  useKeys(); const s = useDrawings(layer), [last, setLast] = useState(readLast);
  const box = useSyncExternalStore(zoom.subscribe, zoom.state); useEffect(() => { if (s.tool) zoom.turn(false); }, [s.tool]);
  // 用快捷键选的也算上次用过
  const group = GROUPS.findIndex(g => g.sections.some(([, tools]) => tools.some(t => t === (s.choosing ? 'image' : s.tool)))), used = s.choosing ? 'image' : s.tool, still = useRef(replaying); still.current = replaying;
  if (group >= 0 && used && used !== 'ruler' && used !== 'eraser' && last[group] !== used) setLast(last.map((t, i) => i === group ? used : t)); useEffect(() => localStorage.setItem(LAST, JSON.stringify(last)), [last]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.isComposing || (e.target as HTMLElement).closest('input,select,textarea,dialog,[popover]')) return;
      const ctrl = e.ctrlKey || e.metaKey, now = layer.state(), action = pressedAction(e), drawing = action && Object.hasOwn(TOOLS, action) ? action as DrawingTool : undefined;
      const act = action === 'hide' ? () => layer.toggle('hidden')
        : drawing ? () => layer.pick(drawing)
        // 选中了网页上的文字时，照常复制文字
        : ctrl && !e.altKey && !e.shiftKey && e.code === 'KeyC' && now.selected && getSelection()?.isCollapsed !== false ? () => layer.copy()
        : ctrl && !e.altKey && !e.shiftKey && e.code === 'KeyV' && layer.clipped ? () => layer.paste()
        : ARROWS[e.key] && !ctrl && !e.altKey && now.selected && !now.tool && !still.current && !(e.target as HTMLElement).closest('.side,.pine,[role=separator]') ? () => { const [x, y] = ARROWS[e.key]!, n = e.shiftKey ? 10 : 1; layer.nudge(x * n, y * n); }
        : e.key === 'Escape' && zoom.state().on ? () => zoom.turn(false)
        : e.key === 'Escape' && (now.tool || now.measured) ? () => layer.pick(null)
        : (e.key === 'Delete' || e.key === 'Backspace') && now.selected ? () => layer.remove() : null;
      if (act) { e.preventDefault(); act(); }
    };
    // 没有复制过画线时，Ctrl + V 贴的是剪贴板里的图片
    const paste = (e: ClipboardEvent) => { const f = pictureIn(e.clipboardData); if (!f || !layer.state().ready || (e.target as HTMLElement).closest('input,textarea,dialog,[popover]')) return; e.preventDefault(); keepImage(f).then(p => layer.picture(p.id, p.width, p.height), () => layer.pick('image')); };
    addEventListener('keydown', key); addEventListener('paste', paste);
    return () => { removeEventListener('keydown', key); removeEventListener('paste', paste); };
  }, [layer]);

  const veiled = s.hidden || extras.veiled, veil = (lines: boolean, others: boolean) => { if (s.hidden !== lines) layer.toggle('hidden'); if (extras.veiled !== others) extras.onVeil(others); };
  const undoable = (label: string, icon: ToolIconName, on: boolean, f: () => void) => <button className="b" aria-label={label} data-use="图太乱的时候，一次清干净" disabled={!on} onClick={f}><ToolIcon name={icon} /></button>;
  const pick = (tool: Tool | null, icon: ToolIconName, name: string, key?: string, use = '') => <button key={icon} className={`b ${s.tool === tool ? 'on' : ''}`} aria-pressed={s.tool === tool} aria-label={name} data-key={key} data-use={use} disabled={tool !== null && !s.ready} onClick={() => layer.pick(tool)}><ToolIcon name={icon} /></button>;
  return <nav ref={bar} className="draw" aria-label="画图工具"><ToolTip box={bar} notes={notes} />
    <div className="group">{pick(null, CURSOR_ICON[cursor] as ToolIconName, '选择', 'Esc', '拖动图表看前后的行情，点一下选中画线')}
      <Menu label="光标样式" width={184} side className="fly" trigger={<Icon name="more" />}>{close => <><h4>光标</h4>{(Object.keys(CURSORS) as Cursor[]).map(c => <div key={c} className={`item slim ${c === cursor ? 'on' : ''}`}><button aria-pressed={c === cursor} onClick={() => { close(); onCursor(c); if (s.tool) layer.pick(null); }}><Icon name={CURSOR_ICON[c]} /><span>{CURSORS[c]}</span></button></div>)}</>}</Menu></div>
    {GROUPS.map((g, i) => {
      const tool = last[i]!, main = pick(tool, tool, TOOLS[tool].name, keyText(tool), TOOLS[tool].use);
      return g.sections.length === 1 && g.sections[0]![1].length === 1 ? main : <div key={g.name} className="group">{main}
        <Menu label={`更多：${g.name}`} width={288} side className="fly" trigger={<Icon name="more" />}>{close => g.sections.map(([name, tools]) => <section key={name}>
          <h4>{name}</h4>{tools.map(t => <div key={t} className={`item ${notes ? 'tool' : 'slim'} ${s.tool === t ? 'on' : ''}`}><button disabled={!s.ready} aria-pressed={s.tool === t} onClick={() => { close(); layer.pick(t); }}><ToolIcon name={t} /><span>{TOOLS[t].name}{notes && <small>{TOOLS[t].use}</small>}</span>{keyText(t) && <kbd>{keyText(t)}</kbd>}</button><Star on={stars.includes(t)} label={TOOLS[t].name} hint={['放到收藏栏', '从收藏栏移除']} onClick={() => onTools(stars.includes(t) ? stars.filter(x => x !== t) : [...stars, t])} /></div>)}
        </section>)}</Menu></div>;
    })}
    <span className="hr" />
    {pick('ruler', 'ruler', '尺子', undefined, '量出涨跌多少、有几根和多长时间，不会留在图上')}
    <button className={`b ${box.on ? 'on' : ''}`} aria-pressed={box.on} aria-label="框选放大" data-use="在图上拖一个框，放大那一段" disabled={!s.ready} onClick={() => { layer.pick(null); zoom.turn(!box.on); }}><ToolIcon name="zoomin" /></button>
    <button className="b" aria-label="缩回" data-use="回到放大以前的样子" disabled={!box.back} onClick={() => zoom.out()}><ToolIcon name="zoomout" /></button>
    <div className="group"><button className={`b ${s.magnet ? 'on' : ''}`} aria-pressed={s.magnet} aria-label="磁吸" data-use={s.strong ? '画线时，总是吸到最近的开高低收' : '画线时，靠近 K 线就吸到开高低收，画得更准'} onClick={() => layer.toggle('magnet')}><ToolIcon name="magnet" /></button>
      <Menu label="磁吸设置" width={248} side className="fly" trigger={<Icon name="more" />}>{() => <>{([[false, '弱磁吸', '靠近时才吸到开高低收'], [true, '强磁吸', '不管多远都吸到开高低收']] as const).map(([v, name, use]) => <div key={name} className={`item tool ${s.magnet && s.strong === v ? 'on' : ''}`}><button aria-pressed={s.magnet && s.strong === v} onClick={() => layer.prefer({ magnet: true, strong: v })}><ToolIcon name="magnet" /><span>{name}<small>{use}</small></span></button></div>)}<hr /><Check on={s.snap} name="也吸到指标线" onClick={() => layer.prefer({ snap: !s.snap, ...(!s.snap && { magnet: true }) })} /></>}</Menu></div>
    {([['keep', 'keep', '连续画图', '画完一条接着画下一条，按 Esc 结束'], ['locked', s.locked ? 'lock' : 'unlock', '锁定全部画线', s.locked ? '现在锁着，点一下就能再改' : '锁住以后不能移动、修改和删除，免得碰乱']] as const).map(([k, icon, name, title]) =>
      <button key={k} className={`b ${s[k] ? 'on' : ''}`} aria-pressed={s[k]} aria-label={name} data-use={title} onClick={() => layer.toggle(k)}><ToolIcon name={icon} /></button>)}
    <div className="group"><button className={`b ${veiled ? 'on' : ''}`} aria-pressed={veiled} aria-label={veiled ? '全部显示回来' : '隐藏画线'} data-use={veiled ? '把隐藏的画线和指标都显示出来' : '先藏起来，只看 K 线，画线不会丢'} onClick={() => veiled ? veil(false, false) : layer.toggle('hidden')}><ToolIcon name={veiled ? 'eyeoff' : 'eye'} /></button>
      <Menu label="选择隐藏什么" width={216} side className="fly" trigger={<Icon name="more" />}>{() => <><Check on={s.hidden} name="隐藏画线" onClick={() => layer.toggle('hidden')} /><Check on={extras.veiled} name="隐藏指标和脚本" onClick={() => extras.onVeil(!extras.veiled)} /><hr /><Check on={s.hidden && extras.veiled} name="全部隐藏" onClick={() => { const on = !(s.hidden && extras.veiled); veil(on, on); }} /></>}</Menu></div>
    <span className="hr" />
    <button className={`b ${s.tool === 'eraser' ? 'on' : ''}`} aria-pressed={s.tool === 'eraser'} aria-label="橡皮擦" data-use="点一条删一条" disabled={!s.free && s.tool !== 'eraser'} onClick={() => layer.pick(s.tool === 'eraser' ? null : 'eraser')}><ToolIcon name="eraser" /></button>
    <div className="group">{undoable(clearLabel(s), 'trash', s.free > 0, () => layer.clear())}
      <Menu label="选择删除什么" width={264} side className="fly" trigger={<Icon name="more" />}>{close => { const row = (name: string, off: boolean, f: () => void) => <div key={name} className="item"><button disabled={off} onClick={() => { close(); f(); }}><ToolIcon name="trash" />{name}</button></div>, fixed = s.count - s.free; return <>
        {row(`删除 ${s.free} 条画线`, !s.free, () => layer.clear())}{row(`删除 ${extras.count} 个指标和脚本`, !extras.count, () => extras.onClear())}{row('画线、指标和脚本都删除', !s.free && !extras.count, () => extras.onClear(true))}
        {fixed > 0 && <><hr />{row(`连锁定的共 ${s.count} 条画线都删除`, false, () => layer.clear(true))}</>}<p className="note">都能撤销。脚本的代码还在“我的脚本”里。</p></>; }}</Menu></div>
    <button className={`b last ${shown ? 'on' : ''}`} aria-pressed={shown} aria-label="收藏栏" data-use={shown ? '收起图上的常用工具' : '把加了星标的工具放在图上，用起来更快'} onClick={() => onShown(!shown)}><ToolIcon name="star" /></button>
  </nav>;
}

/** 顶栏上的撤销和重做。画线、指标、品种和周期都算 */
export function History({ line, onUndo, onRedo }: { line: Timeline; onUndo: () => void; onRedo: () => void }) {
  const s = useSyncExternalStore(line.subscribe, line.state);
  return <>{([['undo', '撤销', 'Ctrl + Z', s.undo, onUndo], ['redo', '重做', 'Ctrl + Y', s.redo, onRedo]] as const).map(([k, name, key, what, run]) => <button key={k} className="b ic" aria-label={`${name}（${key}）`} title={what ? `${name}：${what}（${key}）` : `没有可以${name}的（${key}）`} disabled={!what} onClick={run}><Icon name={k} /></button>)}</>;
}

/** 选中一条画线后出现的工具条；正在画的时候显示下一步该做什么 */
export function DrawingToolbar({ layer, digits, whole, onAlert }: { layer: DrawingLayer; digits: number; /** 日线以上，时间只填日期 */ whole: boolean; /** 给选中的画线建提醒 */ onAlert: (id: string) => void }) {
  const shelf = useContext(Shelf);
  const { selected, picked, pen, tool, error, editing, setting, choosing, keep, locked } = useDrawings(layer), many = picked.size;
  // 画笔边画边改样式，其他工具画完选中了再改
  const [, look] = useState(0); useEffect(() => { if (!selected) return; const t = setInterval(() => look(n => n + 1), 300); return () => clearInterval(t); }, [selected?.id]);
  /** 整条线都在画面外时，它的工具条也收起来 */
  const gone = !pen && !!selected && layer.unseen(selected);
  const d = pen ?? (tool || editing || gone ? null : selected), text = d?.tool === 'text', words = hasText(d?.tool), own = d ? `var(${defaultColor(d.tool)})` : '', fixed = !pen && selected !== null && layer.fixed(selected), can = d && (fixed ? { color: false, width: false, dash: false } : controls(d.tool));
  return <>
    {error && <div className="hint bad" role="alert">{error}</div>}
    {!error && tool && <div className="hint" role="status">{TOOLS[tool].hint}。按 Esc {pen || keep && tool !== 'ruler' || tool === 'eraser' ? '结束' : '取消'}。</div>}
    {!error && editing && <div className="hint" role="status">{editing.tool === 'table' ? '逗号分列，Shift + 回车换到下一行' : 'Shift + 回车换行'}。回车保存，Esc 取消。</div>}
    {editing && <TextEditor key={editing.id} layer={layer} d={editing} />}
    {setting && selected?.id === setting && <DrawSettings key={setting} layer={layer} d={selected} digits={digits} whole={whole} onClose={() => layer.setup(null)} />}
    {choosing && <ImagePicker layer={layer} />}
    {d && can && <div className={`edit ${pen ? 'low' : ''}`} role="toolbar" aria-label={many ? `修改选中的 ${many} 条画线` : `修改${TOOLS[d.tool].name}`}>
      {many > 0 && <span className="many" title="按住 Ctrl 点画线，能加进来或去掉；拖其中一条，几条一起动">已选 {many} 条</span>}
      {can.color && <ColorMenu value={d.color} own={own} onPick={color => layer.style({ color })} />}
      {can.width && <Menu label={widthName(d.tool)} width={120} trigger={widthText(d.tool, d.width)}>{close => [1, 2, 3, 4].map(w => <div key={w} className={`item ${w === d.width ? 'on' : ''}`}><button aria-pressed={w === d.width} onClick={() => { layer.style({ width: w }); close(); }}>{text || d.tool === 'image' ? widthText(d.tool, w) : <><i className="stroke" style={{ height: w }} />{w}px</>}</button></div>)}</Menu>}
      {can.color && shelf && <TemplateMenu kind="drawstyle" actions={shelf} className="ic" trigger={<Icon name="style" />} what="现在的颜色和粗细" now={() => ({ color: d.color, width: d.width, dash: d.dash })} detail={t => { const s = styleOf(t.body); return <i className={`sample ${s.dash ? 'dashed' : ''}`} style={{ borderTopWidth: s.width, borderTopColor: s.color ?? own }} />; }} onUse={t => layer.style(styleOf(t.body))}
        more={<div className="item"><button onClick={() => layer.style(usualStyle(d.tool))}><Icon name="undo" /><span>恢复默认样式</span></button></div>} />}
      {!pen && !many && canAlert(d.tool) && selected && <button className="b ic" aria-label="建提醒" title="价格碰到这条画线时提醒" onClick={() => onAlert(selected.id)}><Icon name="bell" /></button>}
      {!pen && !many && selected && <button className="b ic" aria-label="画线的设置" title="设置：样式、位置、名字和显示的周期（双击画线也可以）" onClick={() => layer.setup(selected)}><Icon name="settings" /></button>}
      {words && !many && !fixed && <button className="b ic" aria-label="修改文字" title="直接在图上改文字" onClick={() => layer.edit()}><Icon name="pen" /></button>}
      {can.dash && <button className={`b ic ${d.dash ? 'on' : ''}`} aria-pressed={d.dash} aria-label="虚线" title="虚线" onClick={() => layer.style({ dash: !d.dash })}><Icon name="dash" /></button>}
      {!pen && <button className="b ic" aria-label="复制" title={many ? '一起复制（Ctrl + C，Ctrl + V）' : '复制一条（Ctrl + C，Ctrl + V）'} onClick={() => layer.duplicate()}><Icon name="copy" /></button>}
      {!pen && <button className={`b ic ${fixed ? 'on' : ''}`} aria-pressed={fixed} aria-label="锁定" title={locked ? '全部已锁定，点一下全部解锁' : fixed ? '解锁' : '锁定：不能移动、修改和删除'} onClick={() => locked ? layer.toggle('locked') : layer.lock()}><Icon name={fixed ? 'lock' : 'unlock'} /></button>}
      {!pen && !fixed && <button className="b ic" aria-label="删除" title="删除（Delete）" onClick={() => layer.remove()}><Icon name="trash" /></button>}
    </div>}
  </>;
}

/** 直接在图上输入。回车或点别处完成，Shift + 回车换行 */
function TextEditor({ layer, d }: { layer: DrawingLayer; d: Drawing }) {
  const box = useRef<HTMLTextAreaElement>(null), at = layer.position(d), plain = d.tool === 'text', size = plain ? fontSize(d.width) : 14;
  const fit = () => { const t = box.current!; t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; };
  useEffect(() => { fit(); box.current!.focus(); box.current!.select(); }, []);
  return <textarea ref={box} className="type" aria-label="输入文字" placeholder="输入文字" rows={1} maxLength={MAX_TEXT} defaultValue={d.text}
    style={{ left: `max(4px, min(${at.x}px, 100% - 232px))`, top: Math.max(4, at.y - size * 0.7 - 5), fontSize: size, color: plain && d.color || 'var(--ink)' }}
    onInput={fit} onBlur={e => layer.finishEdit(e.currentTarget.value)}
    onKeyDown={e => {
      if (e.nativeEvent.isComposing) return;
      if (e.key === 'Escape') layer.finishEdit(null);
      else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); layer.finishEdit(e.currentTarget.value); }
    }} />;
}
