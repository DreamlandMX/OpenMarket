import { useEffect, useMemo, useRef, useState } from 'react';
import { joinInstruments, legsOf, MAX_LEGS, MAX_PARTS, parseFormula, type Legs, type Op, providerOf, wordsOf, type Instrument, type Quote, type SymbolId } from '@om/shared';
import { findStocks, getQuotes, pickStock } from '../lib/api.ts';
import { DESK } from '../lib/desk.ts';
import { feed } from '../lib/feed.ts';
import { absent, beforeDollar, meant, plainQuery, topicOf, alike, CATS, countOf, fits, FORMS, groupsOf, SOURCES, VENUES, type Dim, type Chosen } from '../lib/find.ts';
import { dayMove, fixed, KIND_LABEL, percentOf, PROVIDER_LABEL, sourceOf, tone } from '../lib/labels.ts';
import { Badge, Icon } from '../ui/Icon.tsx';
import { Menu } from '../ui/Menu.tsx';

/** 三个下拉：[哪一项, 名字, 不选时, 选项 [值, 名字, 说明]] */
const DROPS: [Dim, string, string, [string, string, string?][]][] = [['source', '来源', '全部来源', SOURCES.map(s => [s, PROVIDER_LABEL[s]!])], ['form', '类型', '全部类型', FORMS], ['venue', '交易所类型', '全部交易所', VENUES]];
const LIMIT = 100;
/** 同样匹配时，历史更长的来源排前面 */
const RANK: Record<string, number> = { bitget: 0, binance: 1, binancef: 1.2, bybit: 1.4, hl: 2, okx: 2.4, coinbase: 1.1, coinbasef: 2.6, us: 2.8, cme: 2.9, oanda: 2.85, kraken: 2.45, gemini: 3.5, htx: 3.6, deribit: 2.7, cap: 3, cboe: 3, mexc: 4, gate: 5 };
/** Bitget 的加密合约没有 Binance 现货的历史长，比 Hyperliquid 长 */
const rankOf = (i: Instrument) => i.kind === 'crypto-perp' && providerOf(i.id) === 'bitget' ? 1.5 : /* 标普和纳指在 Hyperliquid 上成交多得多，别家的图有很多是横线 */ i.kind === 'index-perp' && providerOf(i.id) === 'hl' ? -1 : RANK[providerOf(i.id)] ?? 9;
/** 数字越小越靠前，-1 表示不匹配 */
export function score(i: Instrument, q: string) {
  if (!q) return i.kind === 'crypto-spot' ? 2 : i.kind.startsWith('stock') ? 0 : 1;
  const code = i.code.toLowerCase(), flat = code.replace('/', ''), name = i.name.toLowerCase(), base = i.underlying.toLowerCase();
  // 用美元计价的交易对最常用，ETH/BTC 这类排在后面
  const other = i.kind === 'crypto-spot' && !/\/(usdt|usdc|usd)$/.test(code) ? 3 : 0, words = wordsOf(i);
  if (code === q || flat === q) return 0; if (name === q || words.includes(q)) return other ? 2 : 0;
  if (base === q) return /\/(usdt|usdc|usd)$/.test(code) ? 1 : 2;
  if (alike(i, q)) return 1; const lead = beforeDollar(q); if (lead && (base === lead || words.includes(lead))) return other ? 3 : 1;
  if (topicOf(q)?.(i)) return i.name === i.code ? 5 : 4;
  if (flat.startsWith(q) || code.startsWith(q)) return 3 + other;
  if (words.some(w => w.startsWith(q))) return 3 + other; if (name.includes(q) || q.length > 1 && words.some(w => w.includes(q))) return 4 + other;
  return flat.includes(q) || code.includes(q) ? 5 + other : -1;
}

const usd = (i: Instrument) => !i.legs && (!i.code.includes('/') || /\/(USDT|USDC|USD)$/i.test(i.code));
const SIGN = /[-+*/()%]/;
/** 只有除或者只有减的，按比值和价差算；别的写法都是算式 */
function reading(q: string): { op: Op; sides: string[] } | undefined {
  for (const [op, sign] of [['ratio', '/'], ['spread', '-']] as const) { const sides = q.split(sign); if (sides.length > 1 && sides.length <= MAX_LEGS && sides.every(s => s && !SIGN.test(s) && !/^\d+(\.\d+)?$/.test(s))) return { op, sides }; }
  const f = SIGN.test(q) ? parseFormula(q) : undefined; return f && f.sides.length <= MAX_PARTS ? { op: `=${f.formula}`, sides: f.sides } : undefined;
}
/** 正在写的那个品种，前面的部分不动。例如 btc/(eth+so 里的 so */
export const typing = (q: string) => { const m = /^(.*[-+*/(])([^-+*/()%]*)$/.exec(q); return m && { before: m[1]!, word: m[2]! }; };
/** 写成 NVDA/AAPL 时能看的比值，NVDA-AAPL 是价差，也能写算式，例如 BTC/(BTC+ETH)*100，最多给 3 个。同一家交易所的排前面。picked 是从列表里点过的，就用那一个 */
export function pairsFor(q: string, all: Instrument[], picked: ReadonlyMap<string, Instrument> = new Map()): Instrument[] {
  if (beforeDollar(q)) return []; const read = reading(q); if (!read) return []; const { op, sides } = read;
  // 每家交易所挑最合适的一个
  const picks = sides.map(side => {
    const own = picked.get(side); if (own) return [own];
    const hit = all.filter(usd).map(i => ({ i, s: score(i, side) })).filter(x => x.s >= 0), exact = hit.filter(x => x.s <= 2), best = new Map<string, { i: Instrument; s: number }>();
    for (const x of exact.length ? exact : hit.filter(x => x.s <= 4)) { const p = providerOf(x.i.id), old = best.get(p); if (!old || x.s < old.s) best.set(p, x); }
    return [...best.values()].map(x => x.i);
  });
  const sets = picks.reduce<Instrument[][]>((made, side) => made.flatMap(m => side.filter(i => !m.includes(i)).map(i => [...m, i])), [[]]).map(legs => { return { legs, houses: new Set(legs.map(i => providerOf(i.id))).size, cost: legs.reduce((n, i) => n + rankOf(i), 0) }; });
  return sets.sort((x, y) => x.houses - y.houses || x.cost - y.cost).slice(0, 3).map(x => joinInstruments(op, x.legs as Legs<Instrument>));
}

/** more 是同一组里还有几个，sub 是展开出来的 */
interface Row { i: Instrument; more?: number; group?: string; on?: boolean; sub?: boolean }
interface Props { initial: string; instruments: Instrument[]; watch: Set<SymbolId>; onPick: (id: SymbolId) => void; onToggle: (id: SymbolId) => void; onClose: () => void; /** 窗口叫什么 */ title?: string; /** 正在往自选里加：点一下就加进去，可以连着加。写的是会放在哪里 */ adding?: string | undefined; /** 选对比品种：点一下加上，再点一下去掉，可以连着选 */ compare?: { main: SymbolId; have: Set<SymbolId>; most: number }; /** 从全部美股里新选的一只，先放进名单再用 */ onFresh?: (i: Instrument) => void }

const SIGNS: [string, string, string][] = [['+', '+', '加'], ['-', '−', '减'], ['*', '×', '乘'], ['/', '÷', '除以'], ['(', '(', '左括号'], [')', ')', '右括号'], ['*100', '×100', '乘 100，把比例写成百分数']];
/** 全角的符号和 × ÷ 都换成普通的 */
export const tidy = (q: string) => plainQuery(q).toLowerCase().replace(/\s+/g, '').replace(/[／÷]/g, '/').replace(/[－−–—]/g, '-').replace(/[×＊]/g, '*').replace(/＋/g, '+').replace(/（/g, '(').replace(/）/g, ')').replace(/％/g, '%');
export function Search({ initial, instruments: known, watch, onPick: give, onToggle: flipWatch, onClose, compare, title: own, adding, onFresh }: Props) {
  const dialog = useRef<HTMLDialogElement>(null), listBox = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState(initial), [pick, setPick] = useState<Chosen>({}), [open, setOpen] = useState<ReadonlySet<string>>(new Set()), [at, setAt] = useState(0), [picked, setPicked] = useState<ReadonlyMap<string, Instrument>>(new Map());
  useEffect(() => {
    dialog.current!.showModal();
    // showModal 会把焦点放到第一个按钮，这里移回输入框，光标放在已输入的字母后面
    const box = input.current!; box.focus(); box.setSelectionRange(box.value.length, box.value.length);
  }, []);
  const text = tidy(q), part = beforeDollar(text) ? null : typing(text);
  /** 美股有一万多只，名单里只放看过的，别的边打边找 */
  const [found, setFound] = useState<Instrument[]>([]), [wrong, setWrong] = useState(''), ask = part ? part.word : text;
  useEffect(() => { if (!DESK || !onFresh || !ask || /^[\d.]+$/.test(ask)) { setFound([]); return; } const gone = new AbortController(), t = setTimeout(() => findStocks(ask, gone.signal).then(all => { if (!gone.signal.aborted) setFound(all); }, () => { /* 没填密钥或没连上，就只有名单里的 */ }), 150); return () => { clearTimeout(t); gone.abort(); }; }, [ask]);
  const instruments = useMemo(() => { const have = new Set(known.map(i => i.id)), more = found.filter(i => !have.has(i.id)); return more.length ? [...known, ...more] : known; }, [known, found]);
  const take = (id: SymbolId, then: (id: SymbolId) => void) => { const fresh = (legsOf(id) ?? [id]).flatMap(x => known.some(i => i.id === x) ? [] : found.filter(i => i.id === x)); if (!fresh.length) return then(id); setWrong(''); void Promise.all(fresh.map(i => pickStock(i.code))).then(all => { all.forEach(i => onFresh?.(i)); then(id); }, e => setWrong((e as Error).message)); };
  const onPick = (id: SymbolId) => take(id, give), onToggle = (id: SymbolId) => take(id, flipWatch);
  /** 一打开就取一份全部行情，写在每一行后面 */
  const [quotes, setQuotes] = useState<Record<SymbolId, Quote>>({}); useEffect(() => { const gone = new AbortController(); getQuotes(gone.signal).then(b => setQuotes(b.quotes), () => { /* 没取到就不写价格 */ }); return () => gone.abort(); }, []);
  const { extra, hits, near } = useMemo(() => {
    // 算式只看来源，选了股票也能写 NVDA/BTC
    const from = { source: pick.source, venue: pick.venue }, pairs = pairsFor(text, instruments.filter(i => fits(i, from)), picked), word = part ? part.word : text;
    const near = instruments.map(i => ({ i, s: score(i, word) })).filter(x => x.s >= 0).sort((a, b) => a.s - b.s || (word ? rankOf(a.i) - rankOf(b.i) : 0)).map(x => x.i), hits = near.filter(i => fits(i, pick));
    if (!part) return { extra: pairs, hits, near };
    // 正在写算式：前面是写好的，后面是最后那个品种能填什么
    const whole = instruments.filter(i => fits(i, pick) && i.code.toLowerCase() === text); return { extra: [...whole, ...pairs], hits: /^[\d.]+$/.test(part.word) && pairs.length ? [] : hits.filter(i => !whole.includes(i)), near };
  }, [text, pick, instruments, picked]);
  const made = extra.length, groups = useMemo(() => groupsOf(hits), [hits]);
  /** 一行一个。展开的那组，别家的接在下面 */
  const shown = useMemo((): Row[] => [...extra.map(i => ({ i })), ...groups.slice(0, LIMIT).flatMap((g): Row[] => { const on = open.has(g.key), lead: Row = { i: g.head, ...(g.rest.length && { more: g.rest.length, group: g.key, on }) }; return on ? [lead, ...g.rest.map(i => ({ i, sub: true }))] : [lead]; })], [extra, groups, open]);
  const flip = (key: string) => setOpen(o => { const next = new Set(o); if (!next.delete(key)) next.add(key); return next; });
  const set = (dim: Dim, value?: string) => { setPick(p => ({ ...p, [dim]: value })); input.current?.focus(); }, picking = DROPS.some(([d]) => pick[d]);
  /** 在光标处加一个符号 */
  const type = (sign: string) => { const box = input.current!, from = box.selectionStart ?? q.length, to = box.selectionEnd ?? from; setQ(q.slice(0, from) + sign + q.slice(to)); setTimeout(() => { box.focus(); box.setSelectionRange(from + sign.length, from + sign.length); }); };
  /** 算式里还没写完的那个，用列表里点的这个 */
  const fill = (i: Instrument) => { const name = i.code.replace(/\/(USDT|USDC|USD)$/i, ''); if (SIGN.test(name) || !part) return onPick(i.id); setPicked(m => new Map(m).set(name.toLowerCase(), i)); setQ(part.before.toUpperCase() + name); setTimeout(() => input.current?.focus()); };
  const choose = (i: Instrument, n: number) => part && n >= made && !compare?.have.has(i.id) ? fill(i) : onPick(i.id);
  const why = absent(text), close = useMemo(() => shown.length || !text ? [] : meant(text, instruments), [shown.length, text, instruments]);
  const title = own ?? (compare ? '对比品种' : adding ? '添加品种' : '搜索品种'), full = !!compare && compare.have.size >= compare.most;
  const blocked = (id: SymbolId) => !!compare && !compare.have.has(id) && (full || id === compare.main);
  useEffect(() => setAt(0), [q, pick]);
  useEffect(() => { listBox.current?.children[at]?.scrollIntoView({ block: 'nearest' }); }, [at]);

  return <dialog ref={dialog} className="tall" aria-label={title} onClose={onClose} onClick={e => { if (e.target === dialog.current) dialog.current!.close(); }}>
    <div className="find"><Icon name="search" />
      <input ref={input} value={q} placeholder={`${compare ? '加一个对比品种：' : ''}代码或中文名，例如 NVDA、特斯拉。也能写算式，例如 BTC/XAU`} aria-label="搜索品种" onChange={e => setQ(e.target.value)} onKeyDown={e => {
        const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (d) { e.preventDefault(); setAt(a => Math.max(0, Math.min(shown.length - 1, a + d))); }
        // 用输入法选字时的回车不算确认
        else if (e.key === 'Enter' && !e.nativeEvent.isComposing && shown[at] && !blocked(shown[at].i.id)) choose(shown[at].i, at);
        // 光标在最后时，右键展开、左键收起
        else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !e.shiftKey && shown[at]?.group && shown[at].on === (e.key === 'ArrowLeft') && e.currentTarget.selectionStart === q.length) { e.preventDefault(); flip(shown[at].group); }
      }} />
      <button className="b ic" aria-label="关闭" title="关闭" onClick={() => dialog.current!.close()}><Icon name="close" /></button></div>
    <div className="sf"><div className="tabs">{[[undefined, '全部'] as const, ...CATS].map(([c, t]) => <button key={t} className={`pill ${c === pick.cat ? 'on' : ''}`} aria-pressed={c === pick.cat} onClick={() => set('cat', c)}>{t}</button>)}</div>
      <div className="narrow">{DROPS.map(([dim, name, every, options]) => { const now = options.find(([v]) => v === pick[dim]); return <Menu key={dim} label={now ? `${name}：${now[1]}` : name} width={248} className={`pill pickby ${now ? 'on' : ''}`} trigger={<>{now ? now[1] : name}<Icon name="down" /></>}>{close => <>
        <div className={`item ${now ? '' : 'on'}`}><button aria-pressed={!now} onClick={() => { close(); set(dim); }}><span>{every}</span></button></div>
        {options.map(([v, t, say]) => { const n = countOf(near, pick, dim, v), on = v === pick[dim]; return <div key={v} className={`item ${on ? 'on' : ''}`} title={say}><button aria-pressed={on} disabled={!n && !on} onClick={() => { close(); set(dim, v); }}><span>{t}</span><small>{n}</small></button></div>; })}</>}</Menu>; })}
        {picking && <button className="b" onClick={() => { setPick(p => ({ cat: p.cat })); input.current?.focus(); }}><Icon name="close" />清除</button>}
      {own !== '和哪个品种比' && <div className="signs" role="group" aria-label="算式"><small>算式</small>{SIGNS.map(([s, t, say]) => <button key={t} className="b" title={say} aria-label={say} onMouseDown={e => e.preventDefault()} onClick={() => type(s)}>{t}</button>)}</div>}
      </div>
    </div>
    {adding && <p className="note" role="status">点一下就加进去，可以连着加。{adding}</p>}
    {compare && <p className="note" role="status">{full ? `已经加满 ${compare.most} 个，先去掉一个才能再加。` : `点一下加到图上，可以连着加，最多 ${compare.most} 个。已加 ${compare.have.size} 个。`}</p>}
    {wrong && <p className="note bad" role="alert">{wrong}</p>}
    <div className="scroll results" ref={listBox}>
      {shown.map(({ i, more, group, on, sub }, n) => <div key={i.id} className={`res ${n === at ? 'on' : ''} ${sub ? 'kin' : ''}`} onMouseMove={() => { if (n !== at) setAt(n); }}>
        <button className="row r" disabled={blocked(i.id)} onClick={() => choose(i, n)}><Badge code={i.code} id={i.id} /><span><b>{i.code}</b><small>{i.name !== i.code && i.name}<em>{KIND_LABEL[i.kind]}</em></small></span><span className="mute"><PriceOf i={i} q={feed.quotes.get(i.id) ?? quotes[i.id]} />{sourceOf(i.id)}{part && n >= made && !compare?.have.has(i.id) && <small>点一下填进算式</small>}</span></button>
        {group && <button className="gmore" aria-expanded={on} aria-label={`${i.code} 还有 ${more} 个`} title={on ? '收起' : '看别的交易所和计价货币'} onClick={() => flip(group)}>+{more}<Icon name={on ? 'up' : 'down'} /></button>}
        {compare ? <button className={`b ${compare.have.has(i.id) ? 'on' : ''}`} disabled={blocked(i.id)} onClick={() => onPick(i.id)} aria-label={`${compare.have.has(i.id) ? '去掉对比' : '加入对比'} ${i.code}`}>{i.id === compare.main ? '主品种' : compare.have.has(i.id) ? '去掉' : '加入对比'}</button>
        : <button className="b" onClick={() => onToggle(i.id)} aria-label={`${watch.has(i.id) ? '移出自选' : '加入自选'} ${i.code}`}>{watch.has(i.id) ? '移出自选' : '加入自选'}</button>}
      </div>)}
      {!shown.length && <p className="note">{instruments.length ? why ?? '没有找到匹配的品种。可以换个写法，用代码、中文名或英文名都行' : '正在加载品种列表'}{near.length > 0 && <button className="b" onClick={() => { setPick({}); input.current?.focus(); }}>去掉筛选，有 {near.length} 个</button>}</p>}
      {!shown.length && close.length > 0 && <><p className="note">你是不是要找：</p>{close.map(i => <div key={i.id} className="res"><button className="row r" disabled={blocked(i.id)} onClick={() => onPick(i.id)}><Badge code={i.code} id={i.id} /><span><b>{i.code}</b><small>{i.name !== i.code && i.name}<em>{KIND_LABEL[i.kind]}</em></small></span><span className="mute"><PriceOf i={i} q={feed.quotes.get(i.id) ?? quotes[i.id]} />{sourceOf(i.id)}</span></button></div>)}</>}
      {shown.length > 0 && why && <p className="note">{why}</p>}
      {groups.length > LIMIT && <p className="note">共 {groups.length} 组，只显示前 {LIMIT} 组。继续输入或选一下来源可以缩小范围。</p>}
    </div>
  </dialog>;
}
/** 现价和涨跌。没取到就不写 */
function PriceOf({ i, q }: { i: Instrument; q: Quote | undefined }) { if (!q || !(q.last > 0) || i.legs) return null; const d = dayMove(i, q); return <small className="rprice"><b>{fixed(q.last, i.pricePrecision)}</b>{d !== undefined && <i className={tone(d)}>{percentOf(i, d, q.prev)}</i>}</small>; }
