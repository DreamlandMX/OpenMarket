import { sectionTitle, isExternalRow } from '@om/shared';
import { Fragment, useEffect, useRef, useState, type MouseEvent } from 'react';
import { isSpread } from '@om/shared';
import { dividendOf, GRADE_LABEL, isUsShare, lastYear, nextReport, type Company, type Tech } from '@om/shared';
import { useCompanies } from '../lib/companies.ts';
import type { Instrument, Notes, Quote, SymbolId, WatchList } from '@om/shared';
import { useGone } from '../lib/reach.ts';
import { getQuotes } from '../lib/api.ts';
import { extName, useExt, useSession } from '../lib/closes.ts';
import { useElsewhere } from '../lib/elsewhere.ts';
import { feed, useQuote } from '../lib/feed.ts';
import { headOf, LAST_HEADS, useIndustries } from '../lib/industries.ts';
import { codeOf, compact, dayMove, fixed, KIND_LABEL, percentOf, signed, sourceOf, tone } from '../lib/labels.ts';
import { readHidden } from '../lib/pins.ts';
import { useTechs } from '../lib/techs.ts';
import { Check } from '../ui/Check.tsx';
import { Menu } from '../ui/Menu.tsx';
import { arrangeList, groupList, GROUPS, type GroupBy, type WatchLook } from '../lib/watch.ts';
import { Badge, Icon } from '../ui/Icon.tsx';
import { ContextMenu } from '../ui/ContextMenu.tsx';
import { TickPrice } from '../ui/TickPrice.tsx';
import { toStart } from '../ui/stick.ts';
import { NoteDialog, PickBar } from './Watchlist.tsx';
import { usePicks, WatchMenu, type RowActs } from './WatchMenu.tsx';

type Key = Firm | 'name' | 'last' | 'diff' | 'pct' | 'high' | 'low' | 'place' | 'turnover' | 'funding' | TechKey;
type Firm = 'cap' | 'pe' | 'yield' | 'due';
const firmOf = (c: Company | null | undefined, last: number | undefined, k: Firm): number | string | undefined => { if (!c) return undefined; if (k === 'due') return c.profile && nextReport(c.profile, Date.now()); if (!last) return undefined; const eps = lastYear(c, 'eps'), pay = dividendOf(c); return k === 'cap' ? c.shares && c.shares * last : k === 'pe' ? eps && eps > 0 ? last / eps : undefined : pay && pay / last * 100; };
type TechKey = 'week' | 'month' | 'ytd' | 'year' | 'rsi' | 'score';
const COLUMNS: [Key, string, string][] = [['last', '最新价', ''], ['diff', '涨跌', '和 24 小时前比'], ['pct', '涨跌幅', '和 24 小时前比'], ['high', '24h 最高', 'Hyperliquid 不提供'], ['low', '24h 最低', 'Hyperliquid 不提供'], ['place', '高低位置', '现价在 24 小时最低和最高之间的位置，最右边就是最高'], ['turnover', '24h 成交额', '按计价货币'], ['funding', '资金费率', '换算成每 8 小时。正数是多头付给空头'], ['week', '一周', '比 7 天前'], ['month', '一个月', '比 30 天前'], ['ytd', '今年以来', '比去年最后一天。今年才上市的没有'], ['year', '一年', '比 365 天前。上市不到一年的没有'], ['rsi', 'RSI', '日线，14 根。70 以上是超买，30 以下是超卖'], ['score', '技术评级', '日线，十几条均线和十一个震荡指标投票的结果'], ['cap', '市值', '现价乘总股本，只有美股'], ['pe', '市盈率', '现价除以最近四个季度的每股收益。亏损的没有'], ['yield', '股息率', '近一年分红除以现价'], ['due', '下次财报', '按去年同一季推算，可能差几天']];
const FIRM = new Set<string>(['cap', 'pe', 'yield', 'due']);
const TECH = new Set<string>(['week', 'month', 'ytd', 'year', 'rsi', 'score']), COLS = 'om.watchcols';
const SORT = 'om.watchpage', EVERY = 15_000;
const placeOf = (q: Quote) => q.high !== undefined && q.low !== undefined && q.high > q.low ? Math.min(100, Math.max(0, (q.last - q.low) / (q.high - q.low) * 100)) : undefined;
const fundingOf = (q: Quote) => q.funding === undefined || !Number.isFinite(q.funding) ? undefined : q.funding * 8 / (q.fundingHours ?? 8) * 100;
const savedSort = (): { by: Key; down: boolean } | null => { try { const v = JSON.parse(localStorage.getItem(SORT) ?? 'null'); return v && (v.by === 'name' || COLUMNS.some(c => c[0] === v.by)) ? { by: v.by, down: v.down === true } : null; } catch { return null; } };

interface Props { list: WatchList; acts: RowActs; active: SymbolId; notes: Notes; onNotes: (notes: Notes) => void; look: WatchLook; onLook: (l: WatchLook) => void; onPick: (id: SymbolId) => void; onAdd: (spot?: string) => void; onClose: () => void }
/** 自选表放大成整页，看得到更多列 */
export function WatchPage({ list, acts, active, notes, onNotes, look, onLook, onPick, onAdd, onClose }: Props) {
  const { instruments, flags, onRemove } = acts, [menu, setMenu] = useState<{ id: string; ids: readonly SymbolId[]; x: number; y: number } | null>(null), [noting, setNoting] = useState<SymbolId | null>(null);
  const dialog = useRef<HTMLDialogElement>(null), [board, setBoard] = useState<Readonly<Record<SymbolId, Quote>>>({}), [sort, setSort] = useState(savedSort), [text, setText] = useState(''), [shut, setShut] = useState<readonly string[]>([]);
  const [gone, setGone] = useState(() => readHidden(localStorage.getItem(COLS))), hide = (k: Key) => { const next = gone.includes(k) ? gone.filter(x => x !== k) : [...gone, k]; localStorage.setItem(COLS, JSON.stringify(next)); setGone(next); if (sort?.by === k && next.includes(k)) setSort(null); }, columns = COLUMNS.filter(c => !gone.includes(c[0])), span = columns.length + (gone.includes('pct') ? 3 : 4);
  useElsewhere(keys => { if (keys.has(SORT)) setSort(savedSort()); if (keys.has(COLS)) setGone(readHidden(localStorage.getItem(COLS))); });
  useEffect(() => { dialog.current!.showModal(); /* 不然焦点会落在关闭按钮上 */ dialog.current!.querySelector<HTMLElement>('input')!.focus(); }, []); useEffect(() => localStorage.setItem(SORT, JSON.stringify(sort)), [sort]);
  useEffect(() => {
    const gone = new AbortController(); let timer = 0; const load = async () => { if (!document.hidden) try { setBoard((await getQuotes(gone.signal)).quotes); } catch { /* 实时报价还在，下次再取 */ } if (!gone.signal.aborted) { clearTimeout(timer); timer = window.setTimeout(load, EVERY); } };
    const back = () => { if (!document.hidden) { clearTimeout(timer); void load(); } }; document.addEventListener('visibilitychange', back);
    void load(); return () => { document.removeEventListener('visibilitychange', back); gone.abort(); clearTimeout(timer); };
  }, []);
  // 价格一直在变，每几秒才重排一次
  const [, tick] = useState(0); useEffect(() => { const t = setInterval(() => tick(n => n + 1), 4000); return () => clearInterval(t); }, []);
  const ids = list.items.filter(id => !id.startsWith('#')), { rows: techs, left, error: bad } = useTechs(ids, columns.some(c => TECH.has(c[0])));
  const firms = useCompanies(ids.filter(id => { const i = instruments.get(id); return i && isUsShare(i); }), columns.some(c => FIRM.has(c[0])));
  const quoteOf = (id: SymbolId): Quote | undefined => { const live = feed.quotes.get(id), old = board[id]; return live ? { ...old, ...live } : old; };
  const valueOf = (id: string): number | string | undefined => {
    const i = instruments.get(id); if (sort?.by === 'name') return i?.code ?? codeOf(id); if (sort && TECH.has(sort.by)) return techs[id]?.[sort.by as TechKey]; const q = quoteOf(id); if (sort && FIRM.has(sort.by)) return firmOf(firms[id], q?.last, sort.by as Firm); if (!i || !q) return undefined; const d = dayMove(i, q);
    return sort?.by === 'last' ? q.last : sort?.by === 'diff' ? d : sort?.by === 'pct' ? d === undefined || isSpread(i.id) ? undefined : d / q.prev : sort?.by === 'high' ? q.high : sort?.by === 'low' ? q.low : sort?.by === 'place' ? placeOf(q) : sort?.by === 'turnover' ? i.legs ? undefined : q.turnover : fundingOf(q);
  };
  const { group } = look; useIndustries(ids, group === 'industry');
  const want = text.trim().toLowerCase(), hit = (id: string) => { const i = instruments.get(id); return `${i?.code ?? codeOf(id)} ${i?.name ?? ''}`.toLowerCase().includes(want); };
  const shown = group ? groupList(list.items, id => headOf(group, id, instruments.get(id)), LAST_HEADS) : list.items, lines = arrangeList(shown, want ? hit : null, sort as never, valueOf);
  const moves = ids.flatMap(id => { const i = instruments.get(id), q = quoteOf(id), d = i && dayMove(i, q); return d === undefined ? [] : [d]; }), ups = moves.filter(d => d > 0).length, downs = moves.filter(d => d < 0).length;
  /** 一组里平均涨跌多少，不算比值和价差 */
  const mean = (at: number) => { let sum = 0, n = 0, count = 0; for (const id of shown.slice(at + 1)) { if (id.startsWith('#')) break; count++; const i = instruments.get(id), q = quoteOf(id), d = i && !i.legs ? dayMove(i, q) : undefined; if (d !== undefined) { sum += d / q!.prev * 100; n++; } } return { count, avg: n ? sum / n : undefined }; };
  let folded = false; const picks = usePicks(lines.flatMap(({ id }) => { if (id.startsWith('#')) { folded = shut.includes(id); return []; } return folded ? [] : [id]; }), list.id);
  const open = (id: string) => (e: MouseEvent) => { e.preventDefault(); setMenu({ id, x: e.clientX, y: e.clientY, ids: id.startsWith('#') ? [] : picks.of(id) }); }, leave = () => dialog.current!.close(), add = (spot?: string) => { leave(); onAdd(spot); }, turn = (id: string) => setShut(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  let hidden = false; const go = (id: SymbolId) => { onPick(id); dialog.current!.close(); };
  return <><dialog ref={dialog} className="screener watchpage" aria-label={`自选表 ${list.name}`} onClose={onClose} onClick={e => { if (e.target === dialog.current) dialog.current!.close(); }}>
    <div className="dh"><h2>{list.name}</h2><span className="mute" role="status">{ids.length} 个，涨 {ups}，跌 {downs}</span><button className="b ic" aria-label="关闭" onClick={() => dialog.current!.close()}><Icon name="close" /></button></div>
    <div className="sbar"><input autoFocus type="search" value={text} placeholder="在这张表里找" aria-label="在这张表里找" onChange={e => setText(e.target.value)} />
      <label>分组<select value={group ?? ''} onChange={e => { const { group: _, ...rest } = look; onLook(e.target.value ? { ...rest, group: e.target.value as GroupBy } : rest); }}><option value="">自己分的组</option>{(Object.keys(GROUPS) as GroupBy[]).map(g => <option key={g} value={g}>按{GROUPS[g]}</option>)}</select></label>
      {sort && <button className="b text" onClick={() => setSort(null)}>回到自己排的顺序</button>}<button className="b text" onClick={() => add()}><Icon name="plus" />添加品种</button>
      <Menu label="显示哪些列" width={240} className="text" trigger={<><Icon name="columns" /><span>列</span><Icon name="down" /></>}>{() => <><h4>显示哪些列</h4>{COLUMNS.map(([k, name]) => <Check key={k} on={!gone.includes(k)} name={name} onClick={() => hide(k)} />)}<hr /><div className="item"><button type="button" onClick={() => { localStorage.removeItem(COLS); setGone(readHidden(null)); }}><Icon name="reset" /><span>恢复默认</span></button></div></>}</Menu>
      {bad ? <span className="bad" role="alert">指标没有算成，会自动重试：{bad}</span> : left > 0 && <span className="mute" role="status">正在算多周期表现，还剩 {left} 个</span>}</div>
    {!ids.length ? <p className="note">还没有自选品种。</p> : !lines.some(l => !l.id.startsWith('#')) ? <p className="note">这张表里没有找到“{text.trim()}”。</p> : <div className="scroll stable"><table>
      <thead><tr>{([['name', '品种', ''], ...columns] as typeof COLUMNS).flatMap(([k, name, tip]) => { const on = sort?.by === k, cell = <th key={k} title={tip || undefined} aria-sort={on ? sort.down ? 'descending' : 'ascending' : undefined}><button onClick={() => setSort(on ? sort.down === (k !== 'name') ? { by: k, down: !sort.down } : null : { by: k, down: k !== 'name' })}>{name}{on && <Icon name={sort.down ? 'down' : 'up'} />}</button></th>; return k === 'pct' ? [cell, <th key="ext" className="plain"><Ext /></th>] : [cell]; })}<th className="plain memoed">备注</th><th aria-label="操作" /></tr></thead>
      <tbody>{lines.map(({ id, at }) => {
        if (id.startsWith('#')) { hidden = shut.includes(id); const { count, avg } = mean(at); return <tr key={id} className="wgroup" onContextMenu={open(id)}><td className="stick" colSpan={span}><button aria-expanded={!hidden} onClick={e => { toStart(e.currentTarget); turn(id); }}><Icon name={hidden ? 'right' : 'down'} /><b>{sectionTitle(id)}</b><span className="mute">{count} 个</span>{avg !== undefined && <span className={tone(avg)}>平均 {signed(avg)}%</span>}</button></td></tr>; }
        return hidden ? null : <Row key={id} columns={columns} firm={firms[id]} tech={techs[id]} id={id} instrument={instruments.get(id)} old={board[id]} on={id === active} flag={flags[id]} note={notes[id]} picked={picks.has(id)} onMenu={open(id)} onPick={e => { if (!picks.click(id, e)) go(id); }} onRemove={() => onRemove([id])} />;
      })}</tbody></table></div>}
    {picks.chosen.length > 0 && <PickBar count={picks.chosen.length} onMenu={(x, y) => setMenu({ id: picks.chosen[0]!, x, y, ids: picks.chosen })} onClear={picks.clear} />}
    {menu && (menu.id.startsWith('#') ? <ContextMenu key={`${menu.id} ${menu.x} ${menu.y}`} x={menu.x} y={menu.y} label={`分组 ${sectionTitle(menu.id)}`} onClose={() => setMenu(null)} items={[{ icon: 'plus', label: '添加品种', run: () => add(group ? undefined : menu.id) }, shut.includes(menu.id) ? { icon: 'down', label: '展开', run: () => turn(menu.id) } : { icon: 'right', label: '收起', run: () => turn(menu.id) }]}><h3>{sectionTitle(menu.id)}</h3></ContextMenu>
      : <WatchMenu key={`${menu.id} ${menu.x} ${menu.y}`} ids={menu.ids} x={menu.x} y={menu.y} acts={acts} noted={!!notes[menu.id]} fixed={!!sort || !!group} onNote={setNoting} onAdd={() => add(menu.id)} onLeave={leave} onClose={() => setMenu(null)} />)}
  </dialog>
    {noting && <NoteDialog key={noting} code={instruments.get(noting)?.code ?? codeOf(noting)} value={notes[noting] ?? ''} onSave={v => { const { [noting]: _, ...rest } = notes; onNotes(v ? { ...rest, [noting]: v } : rest); }} onClose={() => setNoting(null)} />}
  </>;
}
const Ext = () => <>{extName(useSession().phase)}</>;
function Row({ columns, firm, tech, id, instrument: i, old, on, flag, note, picked, onMenu, onPick, onRemove }: { columns: typeof COLUMNS; /** null 是没有资料，没有的是还在取 */ firm: Company | null | undefined; /** null 是算不出来，没有的是还在算 */ tech: Tech | null | undefined; picked: boolean; onMenu: (e: MouseEvent) => void; id: SymbolId; instrument: Instrument | undefined; old: Quote | undefined; on: boolean; flag: string | undefined; note: string | undefined; onPick: (e: MouseEvent) => void; onRemove: () => void }) {
  const live = useQuote(id), q = live ? { ...old, ...live } : old, ext = useExt(i ?? { id } as Instrument, q?.last, !!i), none = <span className="mute">无</span>, code = i?.code ?? codeOf(id), why = useGone(id);
  const drop = <td><button className="b ic" aria-label={`从自选移除 ${code}`} title="从自选移除" onClick={onRemove}><Icon name="close" /></button></td>;
  if (!i) return <tr className={picked ? 'picked' : ''} onContextMenu={onMenu}><td><div className="sname"><button disabled><Badge code={code} /><span><b>{code}</b><small>{isExternalRow(id) ? '暂无独立行情' : why}</small></span></button></div></td><td colSpan={columns.length + (columns.some(c => c[0] === 'pct') ? 2 : 1)} />{drop}</tr>;
  const d = dayMove(i, q), t = tone(d ?? 0), place = q && placeOf(q), funding = q && fundingOf(q);
  return <tr className={`${on ? 'on' : ''} ${picked ? 'picked' : ''}`} onContextMenu={onMenu}><td><div className="sname">{flag && <i className="wflag" style={{ background: `var(--flag-${flag})` }} />}<button onClick={onPick} title={`打开 ${code}`}><Badge code={code} id={id} /><span><b>{code}</b><small>{i.name !== code && `${i.name} · `}{KIND_LABEL[i.kind]} · {sourceOf(id)}</small></span></button></div></td>
    {columns.map(([k]) => {
      if (k === 'last') return <td key={k}>{q ? <TickPrice value={q.last} digits={i.pricePrecision} /> : '—'}</td>; if (k === 'diff') return <td key={k} className={t}>{d === undefined ? '—' : signed(d, i.pricePrecision)}</td>;
      if (k === 'pct') return <Fragment key={k}><td className={t}>{d === undefined ? '—' : percentOf(i, d, q!.prev) || none}</td><td className={tone(ext ?? 0)}>{ext === undefined ? '' : `${signed(ext)}%`}</td></Fragment>;
      if (k === 'high' || k === 'low') return <td key={k}>{q?.[k] === undefined ? none : fixed(q[k], i.pricePrecision)}</td>; if (k === 'place') return <td key={k}>{place === undefined ? none : <span className="wplace" role="img" aria-label={`${Math.round(place)}%`} title={`${Math.round(place)}%`}><i style={{ left: `${place}%` }} /></span>}</td>;
      if (k === 'turnover') return <td key={k}>{q && !i.legs ? compact(q.turnover) : none}</td>; if (k === 'funding') return <td key={k} className={funding === undefined ? '' : tone(funding)}>{funding === undefined ? none : `${signed(funding, 4)}%`}</td>;
      if (FIRM.has(k)) { const v = firmOf(firm, q?.last, k as Firm); return <td key={k}>{!isUsShare(i) ? none : firm === undefined ? <span className="mute">在取</span> : v === undefined ? none : typeof v === 'string' ? v : k === 'cap' ? compact(v) : k === 'pe' ? fixed(v, 1) : `${fixed(v, 2)}%`}</td>; }
      const v = i.legs && isSpread(i.id) && k !== 'rsi' && k !== 'score' ? undefined : tech?.[k as TechKey]; if (v === undefined) return <td key={k}>{tech === undefined ? <span className="mute">在算</span> : none}</td>;
      return k === 'rsi' ? <td key={k}>{fixed(v, 1)}</td> : k === 'score' ? <td key={k} className={tone(tech!.grade ?? 0)}>{GRADE_LABEL[tech!.grade!]}</td> : <td key={k} className={tone(v)}>{signed(v)}%</td>;
    })}<td className="memoed" title={note}>{note}</td>{drop}</tr>;
}
