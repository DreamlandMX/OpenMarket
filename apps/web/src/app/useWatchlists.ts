import { useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { allSymbols, keepFlags, keepNotes, freeName, MAX_LIST_ITEMS, MAX_LISTS, type Flags, type Instrument, type Notes, type SymbolId, type WatchList } from '@om/shared';
import { deleteWatchlist, getFlags, getWatchlists, putFlags, putWatchlist, getNotes, putNotes } from '../lib/api.ts';
import { comeBack, LIST_ORDER } from '../lib/listOrder.ts';
import { classNamed, classOf, groupFor, putInto } from '../lib/watch.ts';
import type { View } from '../lib/view.ts';
import { foreignList, listText, parseList, saveFile } from '../lib/listFile.ts';
import type { ImportDone } from '../panels/ImportList.tsx';
import { timeline } from './decks.ts';
import type { Undo } from './undo.ts';

/** 自选表：改、删、搬、导入导出，按顺序保存，能撤销 */
interface Own {
  lists: readonly WatchList[]; /** 最新的名单，保存的先后不乱 */ held: { current: WatchList[] }; flags: Flags; notes: Notes; inkNow: { readonly current: { flags: Flags; notes: Notes } };
  setLists: (l: WatchList[]) => void; setFlags: Dispatch<SetStateAction<Flags>>; setNotes: Dispatch<SetStateAction<Notes>>; setListOrder: (ids: string[]) => void;
  view: View; set: (v: Partial<View>) => void; byId: ReadonlyMap<SymbolId, Instrument>; instruments: Instrument[]; setError: (v: string) => void; setNotice: (v: string) => void; setInfo: (v: string) => void; setUndo: (v: Undo) => void;
}
export function useWatchlists({ lists, held, flags, notes, inkNow, setLists, setFlags, setNotes, setListOrder, view, set, byId, instruments, setError, setNotice, setInfo, setUndo }: Own) {
  // 连续修改时按顺序保存，失败就退回后台里的版本
  const saving = useRef(Promise.resolve());
  const changeLists = (next: WatchList[], save: () => Promise<unknown>) => {
    const before = held.current, show = (l: WatchList[]) => { held.current = l; setLists(l); };
    show(next); setFlags(f => keepFlags(f, allSymbols(next))); setNotes(n => keepNotes(n, allSymbols(next)));
    saving.current = saving.current.then(save).then(() => setError(''), async e => { setError(`自选没有保存：${e.message}`); show(await getWatchlists().catch(() => before)); setFlags(await getFlags().catch(() => flags)); setNotes(await getNotes().catch(() => notes)); });
  };
  const watchlist = lists.find(l => l.id === view.list) ?? lists[0], list = watchlist?.items ?? [], watchSet = useMemo(() => new Set(list), [watchlist]);
  /** 新的加在最后，已有的原地换掉 */
  const saveWatch = (l: WatchList) => { const now = held.current; changeLists(now.some(x => x.id === l.id) ? now.map(x => x.id === l.id ? l : x) : [...now, l], () => putWatchlist(l)); };
  /** 记成能撤销的一步。退回去时，这期间新加的还留着；颜色和备注也一起回来 */
  const logWatch = (text: string, was: readonly WatchList[], tell: string) => {
    const now = was.map(l => held.current.find(x => x.id === l.id)!), marked = flags, said = notes, gone = allSymbols(was).filter(x => !allSymbols(now).includes(x)), put = (to: readonly WatchList[], from: readonly WatchList[]) => {
      const had = new Set(allSymbols(held.current));
      for (const [n, l] of to.entries()) { const cur = held.current.find(x => x.id === l.id); if (cur) saveWatch({ ...cur, items: [...l.items, ...cur.items.filter(x => !l.items.includes(x) && !from[n]!.items.includes(x))] }); }
      // 只放回跟着品种一起没了的那些，这期间在别的品种上写的、改的都留着
      const back = new Set(gone.filter(id => !had.has(id))), only = <T,>(v: Readonly<Record<string, T>>) => Object.fromEntries(Object.entries(v).filter(([id]) => back.has(id))) as Record<string, T>, f = only(marked), s = only(said);
      if (to === was) { if (Object.keys(f).length) saveFlags({ ...inkNow.current.flags, ...f } as Flags); if (Object.keys(s).length) saveNotes({ ...inkNow.current.notes, ...s } as Notes); }
    };
    if (tell) setUndo({ text: tell, back: () => put(was, now), mark: timeline.pushes }); timeline.push({ text, back: () => put(was, now), again: () => put(now, was) });
  };
  const saveList = (items: SymbolId[]) => {
    const l = held.current.find(x => x.id === watchlist?.id); if (!l) return; saveWatch({ ...l, items });
    const gone = l.items.filter(x => !items.includes(x)), fresh = items.some(x => !l.items.includes(x)), ids = gone.filter(x => !x.startsWith('#')); if (fresh || !gone.length && l.items.join() === items.join()) return;
    logWatch(!gone.length ? '自选的先后' : ids.length ? `移除 ${nameAll(ids)}` : '自选的分组', [l], ids.length ? `已移除 ${nameAll(ids)}` : gone.length ? '已去掉分组' : '');
  };
  const orderWatch = (ids: string[]) => { setListOrder(ids); localStorage.setItem(LIST_ORDER, JSON.stringify(ids)); };
  /** 撤销时要看的是那一刻的，不是删的时候的 */
  const watchNow = useRef({ lists, flags, notes, open: watchlist?.id }); watchNow.current = { lists, flags, notes, open: watchlist?.id };
  const dropWatch = (ids: readonly string[]) => {
    const { lists: was, flags: marked, notes: said, open } = watchNow.current, gone = was.filter(l => ids.includes(l.id)), name = gone.length > 1 ? `${gone.length} 张自选表` : `“${gone[0]?.name}”`; if (!gone.length || gone.length === was.length) return;
    const drop = () => {
      const { lists: now, open: at } = watchNow.current, rest = now.filter(l => !ids.includes(l.id)), here = now.findIndex(l => l.id === at), away = now.filter(l => ids.includes(l.id)); if (!rest.length || !away.length) return;
      if (at && ids.includes(at)) set({ list: (now.slice(here).find(l => !ids.includes(l.id)) ?? rest.at(-1)!).id });
      changeLists(held.current.filter(l => !ids.includes(l.id)), async () => { for (const l of away) await deleteWatchlist(l.id); });
    }, back = () => {
      const again = comeBack(held.current, gone); if (!again) return setNotice(`最多 ${MAX_LISTS} 张自选表，先删掉几张再撤销`);
      changeLists([...held.current, ...again], async () => { for (const l of again) await putWatchlist(l); });
      // 颜色和备注跟着表一起没的，也一起回来。这期间改过的以新的为准
      const mine = new Set(allSymbols(again)), { flags: f, notes: n, lists: now } = watchNow.current, own = <T,>(v: Readonly<Record<string, T>>) => Object.fromEntries(Object.entries(v).filter(([id]) => mine.has(id)));
      if (Object.keys(own(marked)).length) saveFlags({ ...own(marked), ...f } as Flags); if (Object.keys(own(said)).length) saveNotes({ ...own(said), ...n } as Notes);
      const ids2 = was.map(l => l.id); orderWatch([...ids2, ...now.map(l => l.id).filter(id => !ids2.includes(id))]); if (open && ids.includes(open)) set({ list: open });
    };
    drop(); setUndo({ text: gone.length > 1 ? `已删除 ${name}` : `已删除${name}`, back, mark: timeline.pushes }); timeline.push({ text: gone.length > 1 ? `删除 ${name}` : `删除${name}`, back, again: drop });
  };
  /** 从每一张表里拿走 */
  const wipeWatch = (ids: readonly SymbolId[]) => {
    const was = held.current.filter(l => l.items.some(x => ids.includes(x))); if (!was.length) return; for (const l of was) saveWatch({ ...l, items: l.items.filter(x => !ids.includes(x)) });
    logWatch(`移除 ${nameAll(ids)}`, was, `已从 ${was.length} 张表移除 ${nameAll(ids)}`);
  };
  const saveFlags = (next: Flags) => {
    setFlags(next);
    saving.current = saving.current.then(() => putFlags(next)).then(() => setError(''), async e => { setError(`颜色标记没有保存：${e.message}`); setFlags(await getFlags().catch(() => flags)); });
  };
  const saveNotes = (next: Notes) => {
    setNotes(next);
    saving.current = saving.current.then(() => putNotes(next)).then(() => setError(''), async e => { setError(`备注没有保存：${e.message}`); setNotes(await getNotes().catch(() => notes)); });
  };
  const nameAll = (ids: readonly SymbolId[]) => ids.length > 1 ? `${ids.length} 个品种` : byId.get(ids[0]!)?.code ?? ids[0]!;
  /** 几个品种放进另一张表，null 是新建一张。放不下就不动，返回那张表 */
  const placeWatch = (ids: readonly SymbolId[], to: string | null): WatchList | undefined => {
    const now = held.current, target = to === null ? { id: crypto.randomUUID(), name: freeName('新自选表', now.map(l => l.name)), items: [] } : now.find(l => l.id === to); if (!target) return undefined;
    const items = putInto(target.items, ids, null); if (items.length > MAX_LIST_ITEMS) return void setNotice(`“${target.name}”放不下了，一张表最多 ${MAX_LIST_ITEMS} 行`);
    if (items.length > target.items.length) saveWatch({ ...target, items }); return target;
  };
  const copyWatch = (ids: readonly SymbolId[], to: string | null) => { const l = placeWatch(ids, to); if (l) setInfo(`${nameAll(ids)} 已加到“${l.name}”`); };
  /** 先放进新表再从旧表拿走，颜色和备注才不会丢 */
  const moveWatch = (ids: readonly SymbolId[], to: string) => {
    const from = held.current.find(l => l.id === watchlist?.id), had = held.current.find(l => l.id === to), l = from && placeWatch(ids, to); if (!from || !l) return;
    saveWatch({ ...from, items: from.items.filter(x => !ids.includes(x)) }); const told = ids.every(id => l.items.includes(id)) ? `“${l.name}”里本来就有 ${nameAll(ids)}，已从这张表拿走` : `${nameAll(ids)} 已移到“${l.name}”`; if (had) logWatch(`移动 ${nameAll(ids)}`, [from, had], told); else setInfo(told);
  };
  /** 加品种时放在哪里，见 putInto */
  const [spot, setSpot] = useState<string | null>(null), [adding, setAdding] = useState(false), openAdd = (at?: string) => { setSpot(at ?? null); setAdding(true); };
  /** 没说放哪一组时，放进同一类的那一组 */
  const joined = (id: SymbolId) => putInto(list, [id], groupFor(list, classOf(byId.get(id)) ?? '', x => classOf(byId.get(x)), classNamed));
  const addWatch = (id: SymbolId) => { const next = spot === null ? joined(id) : putInto(list, [id], spot); if (next.length > MAX_LIST_ITEMS) return setNotice(`这张表放满了，最多 ${MAX_LIST_ITEMS} 行`); if (next.length === list.length) return; saveList(next); if (spot && !spot.startsWith('#')) setSpot(id); };
  /** TradingView 的“导入列表”认的格式 */
  const exportForeign = () => { if (!watchlist) return; const { text, count, lost } = foreignList(watchlist, id => byId.get(id)); if (!count) return setNotice('这张表里没有 TradingView 认得的品种'); saveFile(text, `${watchlist.name} TradingView.txt`); setInfo(`已导出 ${count} 个，在 TradingView 的自选列表菜单里选“导入列表”${lost ? `。有 ${lost} 个它没有，跳过了` : ''}`); };
  const exportWatch = () => { if (watchlist) { saveFile(listText(watchlist, flags, notes), `${watchlist.name}.txt`); setInfo('自选表已保存到浏览器的下载文件夹'); } };
  /** 返回导入的结果。没成是一句话，说明原因 */
  const importWatch = async (file: File | import('../lib/listFile.ts').LinkPreview): Promise<ImportDone | string> => {
    if (!(file instanceof File)) {
      if (held.current.length >= MAX_LISTS) return `最多 ${MAX_LISTS} 张自选表，先删掉一张`;
      if (file.items.length > MAX_LIST_ITEMS) return `这张表放满了，最多 ${MAX_LIST_ITEMS} 行`;
      const id = crypto.randomUUID(), name = freeName(file.name.trim() || '导入的自选', held.current.map(l => l.name));
      const list = { id, name, items: file.items };
      const pending = saving.current.then(async () => {
        await putWatchlist(list);
        held.current = [...held.current, list];
        setLists(held.current);
      });
      saving.current = pending.catch(() => {});
      await pending;
      const { group: _, ...manual } = view.watch;
      set({ list: id, watch: { ...manual, sort: null } });
      return { name, n: list.items.length - file.sections, unknown: [], same: 0, over: 0, sections: file.sections };
    }
    if (file.size > 1_000_000) return '这个文件太大，不像是自选表';
    if (held.current.length >= MAX_LISTS) return `最多 ${MAX_LISTS} 张自选表，先删掉一张`;
    const got = parseList(await file.text().catch(() => ''), instruments), n = got.items.filter(x => !x.startsWith('#')).length; if (!n) return '这个文件里没有认得的品种';
    const id = crypto.randomUUID(), names = held.current.map(l => l.name), name = freeName(file.name.replace(/\.[^.]*$/, '').trim() || '导入的自选', names); saveWatch({ id, name, items: got.items }); set({ list: id });
    // 已经标过的颜色和写过的备注不覆盖
    if (Object.keys(got.flags).length) saveFlags({ ...got.flags, ...flags }); if (Object.keys(got.notes).length) saveNotes({ ...got.notes, ...notes });
    return { name, n, unknown: got.unknown, same: got.same, over: got.over };
  };
  return { saving, watchlist, list, watchSet, saveWatch, saveList, orderWatch, dropWatch, wipeWatch, saveFlags, saveNotes, copyWatch, moveWatch, spot, adding, setAdding, openAdd, joined, addWatch, exportForeign, exportWatch, importWatch };
}
