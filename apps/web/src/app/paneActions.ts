import { swapped, type SymbolId } from '@om/shared';
import { crowded, familyOf, MAX_ADDED, nameOf, pineOf, putBack, refuse, type Added } from '../chart/indicators.ts';
import { Newest } from '../lib/newest.ts';
import { codeOf } from '../lib/labels.ts';
import { MAX_LINES, ownerOf, returnCompared, roomOf, setLines } from '../lib/compared.ts';
import { change as changePane, LAYOUTS, type Grid, type Pane } from '../lib/panes.ts';
import type { View } from '../lib/view.ts';
import type { PaneActions } from '../panels/ChartGrid.tsx';
import { titleOf, starKey } from '../pine/library.ts';
import { dockTables } from '../chart/stack.ts';
import { paneId } from '../pine/layer.ts';
import { type Deck, timeline } from './decks.ts';
import type { Undo } from './undo.ts';

/** 一张图上的按钮和菜单能做的事：对比、图例、格子。每个标签页的每张图各一份 */
export interface ActionTools {
  gridOf: (d: Deck) => Grid; edit: (d: Deck, f: (g: Grid) => Grid) => void; set: (v: Partial<View>) => void; learn: (ids: Iterable<SymbolId>) => Promise<void>; lastOf: Newest;
  liked: { readonly current: readonly string[] }; star: (code: string) => void; setUndo: (v: Undo) => void; setNotice: (v: string) => void; setInfo: (v: string) => void;
  setEditing: (id: string | null) => void; setMatching: (v: { id: SymbolId; line?: string; only?: true } | null) => void; setOnto: (id: string | null) => void; newAlert: (price?: number, on?: string, of?: SymbolId) => void; openDock: () => void;
}
export function paneActions(d: Deck, n: number, { gridOf, edit, set, learn, lastOf, liked, star, setUndo, setNotice, setInfo, setEditing, setMatching, setOnto, newAlert, openDock }: ActionTools): PaneActions {
  const own = (f: (p: Pane) => Partial<Pane>) => edit(d, g => changePane(g, n, f(g.panes[n]!)));
  const likeOf = (code: string) => { const s = code.startsWith('pine:') && d.parts[n]!.engine.state().scripts.find(x => `pine:${x.id}` === code); return s ? starKey(s) : code; };
  const here = () => gridOf(d).panes[n]!, pick = () => edit(d, g => ({ ...g, active: n })), theirs = (id: string) => ownerOf(here().compare, id), others = (p: Pane) => d.parts[n]!.engine.panes() + roomOf(p.compare);
  /** 别的图里还没有它的。套在别人上面的和对比品种的不能单独拿过去 */
  const lacking = (id: string) => {
    const a = here().items.find(x => x.id === id), s = a ? undefined : d.parts[n]!.engine.state().scripts.find(x => x.id === id && x.on); if (!s && (!a || typeof a.from === 'object')) return [];
    return Array.from({ length: LAYOUTS[gridOf(d).layout].count }, (_, m) => m).filter(m => m !== n && (a ? !gridOf(d).panes[m]!.items.some(x => x.code === a.code && String(x.params) === String(a.params) && x.from === a.from) : !d.parts[m]!.engine.state().scripts.some(x => x.id === id && x.on)));
  };
  const lines = (id: SymbolId, f: (l: Added[]) => Added[]) => own(p => ({ compare: p.compare.map(c => c.id === id ? setLines(c, f(c.lines ?? [])) : c) }));
  /** 图下方出一条提示，能退回去 */
  const offer = (text: string, back: () => void) => setUndo({ text, back, mark: timeline.pushes });
  return { swap: id => { const symbol = swapped(id); const mine = lastOf.begin(`${d.id} ${n}`); void learn([symbol]).then(() => { if (mine()) own(() => ({ symbol })); }); }, axis: v => own(() => v), compare: {
      edit: id => { pick(); setMatching({ id }); }, hide: id => own(p => ({ compare: p.compare.map(c => c.id === id ? { ...c, hidden: !c.hidden } : c) })),
      remove: id => {
        const { compare } = here(), i = compare.findIndex(c => c.id === id), c = compare[i], many = c?.lines?.length; if (!c) return; own(p => ({ compare: p.compare.filter(x => x.id !== id) }));
        offer(`已去掉对比 ${codeOf(id)}${many ? `，和它的 ${many} 个指标` : ''}`, () => own(p => ({ compare: returnCompared(p.compare, c, i, p.symbol) })));
      },
      clear: () => { const { compare } = here(); own(() => ({ compare: [] })); offer(`已去掉全部对比，共 ${compare.length} 个`, () => own(p => ({ compare: compare.reduce((all, c, i) => returnCompared(all, c, i, p.symbol), p.compare) }))); },
      open: id => own(() => ({ symbol: id })),
    }, legend: {
      // 对比品种上单独一格的指标也从这里改，先看是谁的
      edit: id => { const c = theirs(id); if (!c) return setEditing(id); pick(); setMatching({ id: c.id, line: id, only: true }); },
      hide: id => { const c = theirs(id); if (!c) return own(p => ({ items: p.items.map(a => a.id === id ? { ...a, hidden: !a.hidden } : a) }));
        // 整个品种藏着时点显示，品种也要一起显示才看得到
        own(p => ({ compare: p.compare.map(x => x.id === c.id ? { ...setLines(x, x.lines!.map(a => a.id === id ? { ...a, hidden: !x.hidden && !a.hidden } : a)), hidden: false } : x) })); },
      remove: id => {
        const c = theirs(id), items = c?.lines ?? here().items, a = items.find(x => x.id === id); if (!a) return; const gone = familyOf(id, items), ids = new Set([id, ...gone.map(g => g.id)]);
        const put = (f: (l: Added[]) => Added[]) => c ? lines(c.id, f) : own(p => ({ items: f(p.items) })); put(l => l.filter(x => !ids.has(x.id)));
        offer(`已删除 ${c ? `${codeOf(c.id)} ` : ''}${nameOf(a, items)}${gone.length ? `，和套在它上面的 ${gone.length} 个指标` : ''}`, () => {
          const now = here(), list = c ? now.compare.find(x => x.id === c.id)?.lines ?? [] : now.items, back = items.filter(x => ids.has(x.id)), no = list.length + back.length > (c ? MAX_LINES : MAX_ADDED) ? '指标数量已经满了，请先删除一些再撤销' : back.map(x => crowded(x.code, now.items, others(now))).find(Boolean);
          if (no) return setNotice(no); put(l => putBack(l, items, ids));
        });
      },
      dropScript: (id, forever) => {
        const e = d.parts[n]!.engine, find = () => e.state().scripts.find(x => x.id === id), s = find(), { items } = here(), gone = items.filter(a => pineOf(a, items)?.pine === id), ids = new Set(gone.map(g => g.id)); if (!s) return;
        if (forever) e.remove(id); else e.put({ ...s, on: false }); if (gone.length) own(p => ({ items: p.items.filter(x => !ids.has(x.id)) }));
        const text = `已${forever ? '删除' : '移除'} ${titleOf(s.source)}${gone.length ? `，和套在它上面的 ${gone.length} 个指标` : ''}`; if (forever) { if (gone.length) setInfo(text); return; }
        offer(text, () => { const now = find(), no = now ? now.on ? '' : e.put({ ...now, on: true }) : '这个脚本已经删掉了'; if (no) return setNotice(no); own(p => ({ items: putBack(p.items, items, ids) })); });
      },
      star: code => { const key = likeOf(code); setInfo(liked.current.includes(key) ? '已取消收藏' : '已收藏，在指标窗口的“收藏”里'); star(key); }, starred: code => liked.current.includes(likeOf(code)), tree: () => { pick(); set({ side: 'objects' }); }, elsewhere: id => lacking(id).length,
      everywhere: id => {
        const to = lacking(id), a = here().items.find(x => x.id === id), s = d.parts[n]!.engine.state().scripts.find(x => x.id === id); let done = 0, no = '';
        for (const m of to) {
          const p = gridOf(d).panes[m]!, e = d.parts[m]!.engine, full = a ? refuse(a.code, p.items, e.panes() + roomOf(p.compare)) : s ? e.put({ ...s, on: true, hidden: s.hidden }) : '没有找到'; if (full) { no ||= full; continue; }
          if (a) edit(d, g => changePane(g, m, { items: [...g.panes[m]!.items, { ...a, id: crypto.randomUUID() }] })); done++;
        }
        if (no) setNotice(`${done ? `加到了 ${done} 张图，` : ''}有 ${to.length - done} 张图没加上：${no}`); else setInfo(`已加到另外 ${done} 张图`);
      },
      onto: id => { pick(); setOnto(id); }, alert: id => { pick(); newAlert(undefined, id, theirs(id)?.id); }, fold: () => own(p => ({ folded: !p.folded })), stack: stack => own(() => ({ stack })), dock: (id, on) => { own(p => ({ stack: dockTables(p.stack ?? { order: [], shut: [] }, paneId(id), on) })); if (on) { pick(); openDock(); } }, frames: (id, v) => own(p => { const { [id]: _, ...rest } = p.frames ?? {}; return { frames: v ? { ...rest, [id]: v } : rest }; }),
      copy: id => {
        const p = here(), c = theirs(id), items = c?.lines ?? p.items, a = items.find(x => x.id === id); if (!a) return;
        const no = c ? items.length >= MAX_LINES ? `每个对比品种最多 ${MAX_LINES} 个指标` : crowded(a.code, p.items, others(p)) : refuse(a.code, p.items, others(p)); if (no) return setNotice(no);
        const twin = { ...a, id: crypto.randomUUID() }, put = (l: Added[]) => l.flatMap(x => x.id === id ? [x, twin] : [x]); if (!c) { own(q => ({ items: put(q.items) })); return setEditing(twin.id); } lines(c.id, put); pick(); setMatching({ id: c.id, line: twin.id, only: true });
      },
    } };
}
