import { sectionTitle, isExternalRow } from '@om/shared';
import { useGone } from '../lib/reach.ts';
import { shownRows } from '../lib/watchStep.ts';
import { memo, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type RefObject } from 'react';
import { FLAG_COLORS, isUsStock, MAX_LIST_ITEMS, MAX_NOTE, PHASE_LABEL, type FlagColor, type Instrument, type Notes, type SymbolId, type WatchList } from '@om/shared';
import { feed, useQuote } from '../lib/feed.ts';
import { extName, extOf, movedNow, useExt, useMoved, usePhaseEnd, useSession } from '../lib/closes.ts';
import { isShare, codeOf, compact, dayMove, KIND_LABEL, percentOf, signed, sourceOf, tone } from '../lib/labels.ts';
import { headOf, LAST_HEADS, useIndustries } from '../lib/industries.ts';
import { arrangeList, COLUMN_IDS, drawnLook, COLUMNS, gridOf, groupList, GROUPS, nextSort, showsPhases, type GroupBy, toggleColumn, type SortKey, type WatchLook } from '../lib/watch.ts';
import { ContextMenu } from '../ui/ContextMenu.tsx';
import { Badge, Icon } from '../ui/Icon.tsx';
import { Check } from '../ui/Check.tsx';
import { Menu } from '../ui/Menu.tsx';
import { DESK } from '../lib/desk.ts';
import type { ImportDone } from './ImportList.tsx';
import { ListMenu } from './ListMenu.tsx';
import { FLAG_NAMES, usePicks, WatchMenu, type RowActs } from './WatchMenu.tsx';
import { Spark, useNear } from '../ui/Spark.tsx';
import { toStart } from '../ui/stick.ts';
import { TickPrice } from '../ui/TickPrice.tsx';

/** 列表里以 # 开头的是分组标题，它下面的品种都属于这一组 */
interface Props { acts: RowActs; lists: WatchList[]; /** 打开着的那张，还没取到时没有 */ current: WatchList | undefined; onOpen: (id: string) => void; onSave: (l: WatchList) => void; onDrop: (ids: readonly string[]) => void; onManage: () => void; watched: (ids: readonly string[]) => number; onExport: () => void; onForeign?: () => void; onImport: (file: File | import('../lib/listFile.ts').LinkPreview) => Promise<ImportDone | string>; /** 给整张表建提醒 */ onAlertAll: (id: string) => void; active: SymbolId; onPick: (id: SymbolId) => void; onChange: (list: SymbolId[]) => void; /** 打开窗口加品种。给了分组或品种，就放进那一组或放在它下面 */ onAdd: (spot?: string) => void; /** 放大成整页看 */ onWide: () => void; /** 下面显示着品种详情 */ details: boolean; onDetails: () => void;
  notes: Notes; onNotes: (notes: Notes) => void; look: WatchLook; onLook: (look: WatchLook) => void }

export function Watchlist({ acts, lists, current, onOpen, onSave, onDrop, onManage, watched, onExport, onForeign, onImport, onAlertAll, active, onPick, onChange, onAdd, onWide, details, onDetails, notes, onNotes, look: own, onLook }: Props) {
  /* own 是存着的，look 是画出来的。改设置都从 own 改起，紧凑时收起来的列才不会丢 */ const look = drawnLook(own);
  const { instruments, flags, onMove } = acts;
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null), [editing, setEditing] = useState<string | null>(null);
  const list = current?.items ?? [], at = current?.id ?? '';
  // 收起的分组按表分开记，以前只有一张表时没有表名
  const [closed, setClosed] = useState<string[]>(() => { try { return (JSON.parse(localStorage.getItem('om.closed') ?? '[]') as string[]).map(x => x.startsWith('#') ? `main/${x}` : x); } catch { return []; } }), keyOf = (id: string) => `${at}/${id}`, shut = (id: string) => closed.includes(keyOf(id));
  useEffect(() => localStorage.setItem('om.closed', JSON.stringify(closed)), [closed]);
  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= list.length) return;
    const next = [...list]; next.splice(to, 0, ...next.splice(from, 1)); onChange(next);
  };
  const [menu, setMenu] = useState<{ id: string; x: number; y: number; /** 选中的几个一起 */ ids?: readonly SymbolId[] } | null>(null), [filter, setFilter] = useState<FlagColor | null>(null), [noting, setNoting] = useState<string | null>(null);
  useEffect(() => { setFilter(null); }, [at]);
  const others = lists.filter(l => l.id !== at), { sort, group } = look; useIndustries(list.filter(id => !id.startsWith('#')), group === 'industry');
  // 价格一直在变，每几秒才重排一次，不然行会跳来跳去
  const [, tick] = useState(0); useEffect(() => { if (!sort || sort.by === 'name') return; const t = setInterval(() => tick(n => n + 1), 4000), soon = setTimeout(() => tick(n => n + 1), 600); return () => { clearInterval(t); clearTimeout(soon); }; }, [sort, at]);
  const valueOf = (id: string) => {
    const i = instruments.get(id); if (sort?.by === 'name') return i ? look.label === 'name' ? i.name : i.code : codeOf(id);
    const q = feed.quotes.get(id); if (!i || !q) return undefined; if (sort?.by === 'last') return q.last; if (sort?.by === 'ext') return extOf(i, q.last); if ((sort?.by === 'pct' || sort?.by === 'diff') && showsPhases(look)) { const v = movedNow(i, q.last); if (v) return sort.by === 'diff' ? v.diff : v.pct / 100; } if (sort?.by === 'turnover') return i.legs ? undefined : q.turnover;
    const d = dayMove(i, q); return d === undefined || sort?.by === 'diff' ? d : i.kind === 'spread' ? undefined : d / q.prev;
  };
  const found = filter ? list.filter(id => flags[id] === filter).length : 0, free = !filter && !sort && !group, lines = arrangeList(group ? groupList(list, id => headOf(group, id, instruments.get(id)), LAST_HEADS) : list, filter ? id => flags[id] === filter : null, sort, valueOf), used = FLAG_COLORS.filter(c => list.some(id => flags[id] === c));
  // 图上按空格换品种时，照这里看到的顺序
  let folded = false; const rows = lines.flatMap(({ id }) => { if (id.startsWith('#')) { folded = shut(id); return []; } return folded ? [] : [id]; }), picks = usePicks(rows, at), hands = useRef<Hands>(new Map()); hands.current.clear(); useEffect(() => { shownRows.ids = rows; }); useEffect(() => () => { shownRows.ids = null; }, []);
  useEffect(() => { document.querySelector('.side .wrow.on')?.scrollIntoView({ block: 'nearest' }); }, [active]);
  const head = (by: SortKey, name: string) => <button key={by} className={sort?.by === by ? 'on' : ''} aria-label={`按${name}排序${sort?.by === by ? sort.down ? '，现在从大到小' : '，现在从小到大' : ''}`} title={`点一下按${name}排，再点反过来，第三下回到自己排的顺序`} onClick={() => onLook({ ...own, sort: nextSort(sort, by) })}>{name}{sort?.by === by && <Icon name={sort.down ? 'down' : 'up'} />}</button>;
  /** 不说放哪里，就放在正在看的品种上面。只看一种颜色时看不到新分组，先换回来 */
  const addSection = (place = list.includes(active) ? list.indexOf(active) : list.length) => {
    setFilter(null);
    let n = 1, name = '#新分组';
    while (list.includes(name)) name = `#新分组 ${++n}`;
    onChange(list.toSpliced(place, 0, name)); setEditing(name);
  };
  const rename = (old: string, text: string) => {
    setEditing(null);
    const name = `#${text.trim().replace(/^#+/, '')}`;
    if (name === '#' || name === old || list.includes(name)) return;
    setClosed(c => c.map(x => x === keyOf(old) ? keyOf(name) : x)); onChange(list.map(x => x === old ? name : x));
  };
  const fold = (id: string) => setClosed(c => c.includes(keyOf(id)) ? c.filter(x => x !== keyOf(id)) : [...c, keyOf(id)]), drop = (id: string) => onChange(list.filter(x => x !== id));
  const open = (id: string) => (e: MouseEvent) => { if ((e.target as Element).closest('input')) return; e.preventDefault(); setMenu({ id, x: e.clientX, y: e.clientY, ...(id && !id.startsWith('#') && { ids: picks.of(id) }) }); };
  const rowMenu = ({ id, x, y, ids }: NonNullable<typeof menu>) => {
    const end = () => setMenu(null), key = `${id} ${x} ${y}`;
    // 点在空白的地方，新分组放在最下面
    if (!id) return <ContextMenu key={key} x={x} y={y} label="自选列表" onClose={end} items={[
      { icon: 'section', label: '添加分组', off: !!group, run: () => addSection(list.length) }, { icon: 'plus', label: '添加品种', run: () => onAdd() }]}>{group && <p className="note">现在是自动分组，换回自己分的组才能加</p>}</ContextMenu>;
    if (id.startsWith('#')) return <ContextMenu key={key} x={x} y={y} label={`分组 ${sectionTitle(id)}`} onClose={end} items={[
      { icon: 'plus', label: '添加品种', run: () => { if (shut(id)) fold(id); onAdd(group ? undefined : id); } },
      { icon: 'section', label: '在上方添加分组', off: !!group, run: () => addSection(list.indexOf(id)) },
      { icon: 'edit', label: '重命名', off: !!group, run: () => setEditing(id) }, shut(id) ? { icon: 'down', label: '展开', run: () => fold(id) } : { icon: 'right', label: '收起', run: () => fold(id) },
      { icon: 'trash', label: '删除标题，保留品种', off: !!group, run: () => drop(id) }]}><h3>{sectionTitle(id)}</h3>{group && <p className="note">这是自动分的组，标题不能改</p>}</ContextMenu>;
    return <WatchMenu key={key} ids={ids ?? [id]} x={x} y={y} acts={acts} noted={!!notes[id]} fixed={!!sort || !!group} onNote={setNoting} onAdd={() => onAdd(id)} onSection={group ? null : () => addSection(list.indexOf(id))} onClose={end} />;
  };
  /** 几家都有同一个代码时，写上是哪一家的 */
  const seen = new Map<string, number>(); for (const id of list) { const i = instruments.get(id); if (i) { const k = look.label === 'name' ? i.name : i.code; seen.set(k, (seen.get(k) ?? 0) + 1); } } const twin = (i: Instrument | undefined) => !!i && (seen.get(look.label === 'name' ? i.name : i.code) ?? 0) > 1;
  const { phase } = useSession(); let hidden = false;
  return <section className={`panel watch ${look.dense ? 'dense' : ''} ${picks.chosen.length ? 'picking' : ''}`} aria-label="自选列表" style={{ '--cols': gridOf(look.columns, look.spark, showsPhases(look) && !look.dense) } as CSSProperties} onKeyDown={e => { if (e.key === 'Escape' && picks.chosen.length && !(e.target as Element).closest('input,.menu')) { e.stopPropagation(); picks.clear(); } }}>
    <div className="ph"><ListMenu market={instruments} lists={lists} current={current} onOpen={onOpen} onSave={onSave} onDrop={onDrop} onClear={() => onChange([])} onManage={onManage} watched={watched} onExport={onExport} onForeign={onForeign} onImport={onImport} onAlert={onAlertAll} onSection={group ? null : () => addSection()} />
      <button className="b ic" onClick={() => onAdd()} aria-label="添加品种" title="添加品种"><Icon name="plus" /></button>
      <button className="b ic" onClick={onWide} aria-label="放大成整页" title="放大成整页，看更多列"><Icon name="grow" /></button>
      <Menu label="自选列表设置" width={276} className="ic" trigger={<Icon name="dots" />}>{close => <>
        {DESK && <><h4>列表密度</h4><div className="choice">{([[true, '紧凑'], [false, '详细']] as const).map(([v, t]) => <button key={t} className={v === !!own.dense ? 'on' : ''} aria-pressed={v === !!own.dense} title={v ? '一行一个品种，只写价格和涨跌' : '加上盘中和盘后的涨跌、盘外那一列'} onClick={() => { const { dense: _, ...rest } = own; onLook(v ? { ...rest, dense: true } : rest); }}>{t}</button>)}</div><hr /></>}
        <h4>显示哪几列</h4>
        {COLUMN_IDS.map(c => <Check key={c} on={look.columns.includes(c)} off={!!look.dense && c === 'ext'} why="紧凑时不显示，先换成“详细”" name={c === 'turnover' ? '24 小时成交额' : c === 'ext' ? '盘外涨跌（盘前、盘后、夜盘）' : COLUMNS[c]} onClick={() => onLook({ ...own, columns: toggleColumn(own.columns, c) })} />)}
        <hr /><h4>只看一种颜色</h4>
        <div className="flags" role="group" aria-label="只看一种颜色">{FLAG_COLORS.map(c => <button key={c} className={c === filter ? 'on' : ''} aria-pressed={c === filter} disabled={!used.includes(c)} aria-label={`只看${FLAG_NAMES[c]}色`} title={used.includes(c) ? `只看${FLAG_NAMES[c]}色` : `没有标成${FLAG_NAMES[c]}色的`} onClick={() => { setFilter(c === filter ? null : c); close(); }}><i style={{ background: `var(--flag-${c})` }} /></button>)}</div>
        <hr /><h4>品种显示</h4>
        <div className="choice">{([['code', '代码'], ['name', '名称']] as const).map(([v, t]) => <button key={v} className={v === look.label ? 'on' : ''} aria-pressed={v === look.label} onClick={() => onLook({ ...own, label: v })}>{t}</button>)}</div>
        <Check on={look.logo} name="图标" onClick={() => onLook({ ...own, logo: !own.logo })} />
        <Check on={look.spark} name="小走势图（最近 24 小时）" onClick={() => onLook({ ...own, spark: !own.spark })} />
        <Check on={showsPhases(look)} off={!look.columns.includes('pct')} why="先把“涨跌幅”那一列打开" name="股票按上次收盘算涨跌，写明是哪一段" onClick={() => onLook({ ...own, phases: !showsPhases(own) })} />
        <Check on={details} name="下方显示品种详情" onClick={onDetails} />
        <hr /><h4>分组</h4>
        {([undefined, ...Object.keys(GROUPS)] as (GroupBy | undefined)[]).map(g => <div key={g ?? ''} className={`item ${g === group ? 'on' : ''}`}><button aria-pressed={g === group} onClick={() => { const { group: _, ...rest } = own; onLook(g ? { ...rest, group: g } : rest); close(); }}><Icon name={g ? 'group' : 'section'} /><span>{g ? `按${GROUPS[g]}` : '自己分的组'}</span></button></div>)}
        <hr /><div className="item"><button disabled={!!group} title={group ? '现在是自动分组，换回自己分的组才能加' : undefined} onClick={() => { close(); addSection(); }}><Icon name="section" /><span>添加分组</span></button></div>
        <p className="note">按住 Ctrl 点几行，或者按住 Shift 点一段，能一起移动、标颜色和删除。</p>
      </>}</Menu>
    </div>
    {filter && <p className="note filtering" role="status"><i className="dotc" style={{ background: `var(--flag-${filter})` }} />只看{FLAG_NAMES[filter]}色，{found} 个<button className="b text" onClick={() => setFilter(null)}>看全部</button></p>}
    {list.some(id => { const i = instruments.get(id); return i && isUsStock(i); }) && <Phase />}
    <div className="whead" role="group" aria-label="排序">{head('name', '品种')}{look.spark && <span title="最近 24 小时的走势" />}{look.columns.map(c => head(c, c === 'ext' ? extName(phase) : COLUMNS[c]))}</div>
    <div className="scroll" key={at} onContextMenu={e => { if (!(e.target as Element).closest('li,input')) open('')(e); }}>
      {current && !list.length && <p className="note">还没有自选品种。点上面的加号搜索并加入。</p>}
      <ul>{lines.map(({ id, at: n }) => {
        const section = id.startsWith('#');
        if (section) hidden = shut(id); else if (hidden) return null;
        const key = (e: KeyboardEvent) => { const d = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (!d) return;
          // 图表库也在听方向键
          e.preventDefault(); e.nativeEvent.stopImmediatePropagation();
          if (e.altKey) { if (free) move(n, n + d); return; }
          const rows = [...e.currentTarget.closest('ul')!.querySelectorAll<HTMLButtonElement>('button.row')], next = rows[rows.indexOf(e.currentTarget as HTMLButtonElement) + d];
          if (next && e.currentTarget.classList.contains('row')) { next.focus(); next.click(); } };
        const remove = () => drop(id); hands.current.set(id, { pick: e => { if (!picks.click(id, e)) onPick(id); }, remove, key });
        return <li key={id} onContextMenu={open(id)} draggable={editing !== id && !(section && group)} className={`${section ? 'stick' : ''} ${drag?.over === n && drag.from !== n ? (drag.from < n ? 'after' : 'before') : ''}`}
          onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); setDrag({ from: n, over: n }); }}
          onDragOver={e => { if (drag) { e.preventDefault(); if (free && drag.over !== n) setDrag({ ...drag, over: n }); } }}
          onDrop={e => { e.preventDefault(); if (drag && free) move(drag.from, n); setDrag(null); }}
          onDragEnd={() => setDrag(null)}>
          {section ? <div className="wrow sec">
            {editing === id ? <input autoFocus maxLength={512} defaultValue={sectionTitle(id)} aria-label="分组名称" onFocus={e => e.target.select()} onBlur={e => rename(id, e.target.value)}
              onKeyDown={e => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = sectionTitle(id); e.currentTarget.blur(); } }} />
              : <button className="secname" aria-expanded={!shut(id)} onKeyDown={key} onClick={e => { toStart(e.currentTarget); fold(id); }}><Icon name={shut(id) ? 'right' : 'down'} />{sectionTitle(id)}</button>}
            {!group && <span className="acts"><button aria-label={`重命名分组 ${sectionTitle(id)}`} title="重命名" onClick={() => setEditing(id)}><Icon name="edit" /></button><button aria-label={`删除分组标题 ${sectionTitle(id)}，保留品种`} title="删除分组标题，保留品种" onClick={remove}><Icon name="close" /></button></span>}
          </div> : <Row id={id} instrument={instruments.get(id)} twin={twin(instruments.get(id))} look={look} flag={flags[id]} note={notes[id]} on={id === active} picked={picks.has(id)} hands={hands} />}
        </li>;
      })}</ul>
    </div>
    {drag && others.length > 0 && list[drag.from] && !list[drag.from]!.startsWith('#') && <div className="dropto" role="group" aria-label="移到另一张表"><small>拖到这里，移到另一张表</small><div>{others.map(l => <span key={l.id} className={l.items.length >= MAX_LIST_ITEMS ? 'full' : ''} onDragOver={e => { if (l.items.length < MAX_LIST_ITEMS) e.preventDefault(); }} onDragEnter={e => e.currentTarget.classList.add('on')} onDragLeave={e => e.currentTarget.classList.remove('on')} onDrop={e => { e.preventDefault(); const id = list[drag.from]!; setDrag(null); onMove(picks.of(id), l.id); }}>{l.name}</span>)}</div></div>}
    {menu && current && (!menu.id || list.includes(menu.id) || !!group && menu.id.startsWith('#')) && rowMenu(menu)}
    {picks.chosen.length > 0 && <PickBar count={picks.chosen.length} onMenu={(x, y) => setMenu({ id: picks.chosen[0]!, x, y, ids: picks.chosen })} onClear={picks.clear} />}
    {noting && <NoteDialog key={noting} code={instruments.get(noting)?.code ?? codeOf(noting)} value={notes[noting] ?? ''} onSave={v => { const { [noting]: _, ...rest } = notes; onNotes(v ? { ...rest, [noting]: v } : rest); }} onClose={() => setNoting(null)} />}
  </section>;
}

/** 选中几个时，下面说选了多少，也能从这里打开菜单 */
export const PickBar = ({ count, onMenu, onClear }: { count: number; onMenu: (x: number, y: number) => void; onClear: () => void }) => <div className="pickbar" role="status"><span>选中 {count} 个</span><button className="b" onClick={e => { const r = e.currentTarget.getBoundingClientRect(); onMenu(r.left, r.top); }} title="移动、复制、标颜色、对比、删除，对选中的一起做">批量操作</button><button className="b ic" aria-label="取消选中" title="取消选中" onClick={onClear}><Icon name="close" /></button></div>;

export function NoteDialog({ code, value, onSave, onClose }: { code: string; value: string; onSave: (v: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), [text, setText] = useState(value), end = () => dialog.current!.close(), save = () => { if (text.trim() !== value) onSave(text.trim()); end(); };
  useEffect(() => { dialog.current!.showModal(); /* 不然焦点会落在关闭按钮上 */ dialog.current!.querySelector<HTMLElement>('textarea')!.focus(); }, []);
  return <dialog ref={dialog} className="small droplist" aria-label={`${code} 的备注`} onClose={onClose} onClick={e => { if (e.target === dialog.current) end(); }}>
    <div className="dh"><h2>{code} 的备注</h2><button className="b ic" aria-label="关闭，不保存" title="关闭，不保存" onClick={end}><Icon name="close" /></button></div>
    <div className="memo"><textarea autoFocus rows={5} maxLength={MAX_NOTE} aria-label="备注" placeholder="例如为什么关注它、看哪个价位" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save(); }} /><small className="mute">{text.length} / {MAX_NOTE}</small></div>
    <div className="go">{value && <button className="b" onClick={() => { onSave(''); end(); }}>删除备注</button>}<button className="b" onClick={end}>取消</button><button className="primary" onClick={save}>保存</button></div>
  </dialog>;
}

/** 美股现在是什么时段，还有多久换到下一段 */
function Phase() {
  const { phase } = useSession(), rest = usePhaseEnd();
  return <p className="wphase" title="按美股时间算。合约 24 小时都能交易，盘外涨跌是和美股收盘那一刻的合约价比"><span>美股</span><b className={`d-phase ${phase}`}>{PHASE_LABEL[phase]}</b><span>{rest}</span></p>;
}

/** 行首的颜色条 */
const Flag = ({ color }: { color: FlagColor | undefined }) => color ? <i className="flag" role="img" aria-label={`${FLAG_NAMES[color]}色标记`} style={{ background: `var(--flag-${color})` }} /> : null;

interface RowProps { /** 表里还有一个同名的 */ twin: boolean; look: WatchLook; flag: FlagColor | undefined; note: string | undefined; on: boolean; /** 多选时选中了 */ picked: boolean; /** 每行点了做什么。放在外面取，这样换品种时只重画变了的行 */ hands: RefObject<Hands> }
type Hands = Map<SymbolId, { pick: (e: MouseEvent) => void; remove: () => void; key: (e: KeyboardEvent) => void }>;
const Row = memo(function Row({ id, instrument, ...p }: RowProps & { id: SymbolId; instrument: Instrument | undefined }) {
  if (instrument) return <LiveRow instrument={instrument} {...p} />;
  return <Gone id={id} {...p} />;
});
function Gone({ id, ...p }: RowProps & { id: SymbolId }) {
  const code = codeOf(id), why = useGone(id);
  return <div className={`wrow ${p.picked ? 'picked' : ''}`}><Flag color={p.flag} /><div className="row w gone" title={p.note ? `备注：${p.note}` : undefined}><span><Badge code={code} />{code}</span><small>{isExternalRow(id) ? '暂无独立行情' : why}</small></div><span className="acts"><button aria-label={`从自选移除 ${code}`} onClick={() => p.hands.current.get(id)?.remove()}><Icon name="close" /></button></span></div>;
}
function LiveRow({ instrument: i, twin, look, flag, note, on, picked, hands }: RowProps & { instrument: Instrument }) {
  const hand = () => hands.current.get(i.id);
  const [box, near] = useNear<HTMLDivElement>(), q = useQuote(i.id, near), diff = dayMove(i, q), t = tone(diff ?? 0), ext = useExt(i, q?.last, near && look.columns.includes('ext')), { phase } = useSession(), over = phase === 'regular', split = showsPhases(look), moved = useMoved(i, q?.last, split && near, true), now = moved.find(m => m.to === undefined) ?? (phase === 'closed' ? moved.at(-1) : undefined), before = moved.find(m => m !== now), tall = split && !look.dense;
  // 和 TradingView 一样，涨的不写加号，看颜色
  const plain = (s: string) => s.replace(/^\+/, '');
  return <div ref={box} className={`wrow ${on ? 'on' : ''} ${picked ? 'picked' : ''} ${tall ? 'parted' : ''}`} title={`${i.name}，${KIND_LABEL[i.kind]}，${sourceOf(i.id)}${look.dense ? [now, before].map(m => m ? `\n${PHASE_LABEL[m.phase]} ${signed(m.pct)}%` : '').join('') : ''}${q && !i.legs ? `\n24 小时成交额 ${compact(q.turnover)}` : ''}${note ? `\n备注：${note}` : ''}\n上下键换品种，拖动或按 Alt + 上下键排序，右键有更多操作，按住 Ctrl 点几个可以一起处理`}>
    <Flag color={flag} />
    <button className="row w" aria-current={on || undefined} aria-pressed={picked || undefined} onClick={e => hand()?.pick(e)} onKeyDown={e => hand()?.key(e)}>
      <span>{look.logo && <Badge code={i.code} id={i.id} />}<b className="wname">{look.label === 'name' ? i.name : i.code}{twin && <small className="from">{sourceOf(i.id)}</small>}</b>{note && <i className="hasnote" role="img" aria-label={`备注：${note}`}><Icon name="memo" /></i>}</span>
      {look.spark && <Spark id={i.id} last={q?.last} tone={t} />}
      {look.columns.map(c => c === 'last' ? <span key={c}>{q ? <TickPrice value={q.last} digits={i.pricePrecision} /> : '—'}{tall && before && <small className="part">{PHASE_LABEL[before.phase]} <i className={tone(before.pct)}>{signed(before.pct)}%</i></small>}</span>
        : c === 'pct' && now ? <span key={c} className={tone(now.pct)}>{plain(signed(now.pct))}%{tall && <small className="part">{PHASE_LABEL[now.phase]}</small>}</span>
        : c === 'diff' && now ? <span key={c} className={tone(now.diff)}>{plain(signed(now.diff, i.pricePrecision))}</span>
        : c === 'ext' ? <span key={c} className={`${tone(ext ?? 0)}${over ? ' over' : ''}`} title={ext === undefined ? undefined : over ? '今天盘前的涨跌，开盘后不再变' : `${PHASE_LABEL[phase]}，和美股收盘那一刻的合约价比`}>{ext === undefined ? '' : `${plain(signed(ext))}%`}</span>
        : c === 'turnover' ? <span key={c}>{q && !i.legs ? compact(q.turnover) : '—'}</span>
        : <span key={c} className={t}>{diff === undefined ? '—' : plain(c === 'diff' ? signed(diff, i.pricePrecision) : percentOf(i, diff, q!.prev)) || '—'}{tall && c === 'pct' && diff !== undefined && <small className="part">{isShare(i) ? '今天' : '24 小时'}</small>}</span>)}
    </button>
    <span className="acts"><button aria-label={`从自选移除 ${i.code}`} title="移除" onClick={() => hand()?.remove()}><Icon name="close" /></button></span>
  </div>;
}
