import { useEffect, useMemo, useRef, useState } from 'react';
import { joinInstruments, MAX_LEGS, MAX_PARTS, parseFormula, type Legs, type Op, providerOf, type Instrument, type InstrumentKind, type SymbolId } from '@om/shared';
import { KIND_LABEL, sourceOf } from '../lib/labels.ts';
import { Badge, Icon } from '../ui/Icon.tsx';

const TABS: [string, InstrumentKind[]][] = [['全部', []], ['股票合约', ['stock', 'stock-perp']], ['指数、商品和外汇', ['index-perp', 'commodity-perp', 'fx-perp']], ['加密合约', ['crypto-perp']], ['加密现货', ['crypto-spot']]];
const LIMIT = 100;
/** 同样匹配时，历史更长的来源排前面 */
const RANK: Record<string, number> = { bitget: 0, binance: 1, hl: 2, cap: 3 };
/** 数字越小越靠前，-1 表示不匹配 */
export function score(i: Instrument, q: string) {
  if (!q) return i.kind === 'crypto-spot' ? 2 : i.kind.startsWith('stock') ? 0 : 1;
  const code = i.code.toLowerCase(), flat = code.replace('/', ''), name = i.name.toLowerCase(), base = i.underlying.toLowerCase();
  if (code === q || flat === q || name === q) return 0;
  if (base === q) return /\/(usdt|usdc|usd)$/.test(code) ? 1 : 2;
  // 用美元计价的交易对最常用，ETH/BTC 这类排在后面
  const other = i.kind === 'crypto-spot' && !/\/(usdt|usdc|usd)$/.test(code) ? 3 : 0;
  if (flat.startsWith(q) || code.startsWith(q)) return 3 + other;
  if (name.includes(q)) return 4 + other;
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
  const read = reading(q); if (!read) return []; const { op, sides } = read;
  // 每家交易所挑最合适的一个
  const picks = sides.map(side => {
    const own = picked.get(side); if (own) return [own];
    const hit = all.filter(usd).map(i => ({ i, s: score(i, side) })).filter(x => x.s >= 0), exact = hit.filter(x => x.s <= 2), best = new Map<string, { i: Instrument; s: number }>();
    for (const x of exact.length ? exact : hit.filter(x => x.s <= 4)) { const p = providerOf(x.i.id), old = best.get(p); if (!old || x.s < old.s) best.set(p, x); }
    return [...best.values()].map(x => x.i);
  });
  const sets = picks.reduce<Instrument[][]>((made, side) => made.flatMap(m => side.filter(i => !m.includes(i)).map(i => [...m, i])), [[]]).map(legs => { const from = legs.map(i => providerOf(i.id)); return { legs, houses: new Set(from).size, cost: from.reduce((n, p) => n + RANK[p]!, 0) }; });
  return sets.sort((x, y) => x.houses - y.houses || x.cost - y.cost).slice(0, 3).map(x => joinInstruments(op, x.legs as Legs<Instrument>));
}

interface Props { initial: string; instruments: Instrument[]; watch: Set<SymbolId>; onPick: (id: SymbolId) => void; onToggle: (id: SymbolId) => void; onClose: () => void; /** 窗口叫什么 */ title?: string; /** 正在往自选里加：点一下就加进去，可以连着加。写的是会放在哪里 */ adding?: string | undefined; /** 选对比品种：点一下加上，再点一下去掉，可以连着选 */ compare?: { main: SymbolId; have: Set<SymbolId>; most: number } }

const SIGNS: [string, string, string][] = [['+', '+', '加'], ['-', '−', '减'], ['*', '×', '乘'], ['/', '÷', '除以'], ['(', '(', '左括号'], [')', ')', '右括号'], ['*100', '×100', '乘 100，把比例写成百分数']];
/** 全角的符号和 × ÷ 都换成普通的 */
export const tidy = (q: string) => q.trim().toLowerCase().replace(/\s+/g, '').replace(/[／÷]/g, '/').replace(/[－−–—]/g, '-').replace(/[×＊]/g, '*').replace(/＋/g, '+').replace(/（/g, '(').replace(/）/g, ')').replace(/％/g, '%');
export function Search({ initial, instruments, watch, onPick, onToggle, onClose, compare, title: own, adding }: Props) {
  const dialog = useRef<HTMLDialogElement>(null), listBox = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState(initial), [tab, setTab] = useState(0), [at, setAt] = useState(0), [picked, setPicked] = useState<ReadonlyMap<string, Instrument>>(new Map());
  useEffect(() => {
    dialog.current!.showModal();
    // showModal 会把焦点放到第一个按钮，这里移回输入框，光标放在已输入的字母后面
    const box = input.current!; box.focus(); box.setSelectionRange(box.value.length, box.value.length);
  }, []);
  const text = tidy(q), part = typing(text);
  const { found, made } = useMemo(() => {
    const kinds = TABS[tab]![1], pairs = pairsFor(text, instruments, picked), word = part ? part.word : text;
    const hits = instruments.map(i => ({ i, s: kinds.length && !kinds.includes(i.kind) ? -1 : score(i, word) })).filter(x => x.s >= 0).sort((a, b) => a.s - b.s || (word ? RANK[providerOf(a.i.id)]! - RANK[providerOf(b.i.id)]! : 0));     if (!part) return { found: [...pairs, ...hits.map(x => x.i)], made: pairs.length };
    // 正在写算式：前面是写好的，后面是最后那个品种能填什么
    const whole = instruments.filter(i => !kinds.length && i.code.toLowerCase() === text); return { found: [...whole, ...pairs, .../^[\d.]+$/.test(part.word) && pairs.length ? [] : hits.map(x => x.i)], made: whole.length + pairs.length };
  }, [text, tab, instruments, picked]);
  /** 在光标处加一个符号 */
  const type = (sign: string) => { const box = input.current!, from = box.selectionStart ?? q.length, to = box.selectionEnd ?? from; setQ(q.slice(0, from) + sign + q.slice(to)); setTimeout(() => { box.focus(); box.setSelectionRange(from + sign.length, from + sign.length); }); };
  /** 算式里还没写完的那个，用列表里点的这个 */
  const fill = (i: Instrument) => { const name = i.code.replace(/\/(USDT|USDC|USD)$/i, ''); if (SIGN.test(name) || !part) return onPick(i.id); setPicked(m => new Map(m).set(name.toLowerCase(), i)); setQ(part.before.toUpperCase() + name); setTimeout(() => input.current?.focus()); };
  const choose = (i: Instrument, n: number) => part && n >= made && !compare?.have.has(i.id) ? fill(i) : onPick(i.id);
  const shown = found.slice(0, LIMIT), title = own ?? (compare ? '对比品种' : adding ? '添加品种' : '搜索品种'), full = !!compare && compare.have.size >= compare.most;
  const blocked = (id: SymbolId) => !!compare && !compare.have.has(id) && (full || id === compare.main);
  useEffect(() => setAt(0), [q, tab]);
  useEffect(() => { listBox.current?.children[at]?.scrollIntoView({ block: 'nearest' }); }, [at]);

  return <dialog ref={dialog} className="tall" aria-label={title} onClose={onClose} onClick={e => { if (e.target === dialog.current) dialog.current!.close(); }}>
    <div className="find"><Icon name="search" />
      <input ref={input} value={q} placeholder={`${compare ? '加一个对比品种：' : ''}代码或中文名，例如 NVDA、特斯拉。也能写算式，例如 BTC/XAU`} aria-label="搜索品种" onChange={e => setQ(e.target.value)} onKeyDown={e => {
        const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (d) { e.preventDefault(); setAt(a => Math.max(0, Math.min(shown.length - 1, a + d))); }
        // 用输入法选字时的回车不算确认
        else if (e.key === 'Enter' && !e.nativeEvent.isComposing && shown[at] && !blocked(shown[at].id)) choose(shown[at], at);
      }} />
      <button className="b ic" aria-label="关闭" title="关闭" onClick={() => dialog.current!.close()}><Icon name="close" /></button></div>
    <div className="sf"><div className="tabs">{TABS.map(([t], n) => <button key={t} className={`pill ${n === tab ? 'on' : ''}`} aria-pressed={n === tab} onClick={() => setTab(n)}>{t}</button>)}</div>
      {own !== '和哪个品种比' && <div className="signs" role="group" aria-label="算式"><small>算式</small>{SIGNS.map(([s, t, say]) => <button key={t} className="b" title={say} aria-label={say} onMouseDown={e => e.preventDefault()} onClick={() => type(s)}>{t}</button>)}</div>}
    </div>
    {adding && <p className="note" role="status">点一下就加进去，可以连着加。{adding}</p>}
    {compare && <p className="note" role="status">{full ? `已经加满 ${compare.most} 个，先去掉一个才能再加。` : `点一下加到图上，可以连着加，最多 ${compare.most} 个。已加 ${compare.have.size} 个。`}</p>}
    <div className="scroll results" ref={listBox}>
      {shown.map((i, n) => <div key={i.id} className={`res ${n === at ? 'on' : ''}`} onMouseMove={() => { if (n !== at) setAt(n); }}>
        <button className="row r" disabled={blocked(i.id)} onClick={() => choose(i, n)}><Badge code={i.code} id={i.id} /><span><b>{i.code}</b><small>{i.name !== i.code && i.name}<em>{KIND_LABEL[i.kind]}</em></small></span><span className="mute">{sourceOf(i.id)}{part && n >= made && !compare?.have.has(i.id) && <small>点一下填进算式</small>}</span></button>
        {compare ? <button className={`b ${compare.have.has(i.id) ? 'on' : ''}`} disabled={blocked(i.id)} onClick={() => onPick(i.id)} aria-label={`${compare.have.has(i.id) ? '去掉对比' : '加入对比'} ${i.code}`}>{i.id === compare.main ? '主品种' : compare.have.has(i.id) ? '去掉' : '加入对比'}</button>
        : <button className="b" onClick={() => onToggle(i.id)} aria-label={`${watch.has(i.id) ? '移出自选' : '加入自选'} ${i.code}`}>{watch.has(i.id) ? '移出自选' : '加入自选'}</button>}
      </div>)}
      {!shown.length && <p className="note">{instruments.length ? '没有找到匹配的品种' : '正在加载品种列表'}</p>}
      {found.length > LIMIT && <p className="note">共 {found.length} 个，只显示前 {LIMIT} 个。继续输入可以缩小范围。</p>}
    </div>
  </dialog>;
}
