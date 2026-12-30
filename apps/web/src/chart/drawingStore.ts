import { cleanOptions, diffDrawings, mergeDrawings, type DrawingPatch, type Drawing, type DrawingOptions, type DrawingTool, type SymbolId } from '@om/shared';

const UNDO_LIMIT = 100;
export interface DrawingApi { load(symbol: SymbolId): Promise<Drawing[]>; /** 送改过的，拿回合好的全部 */ save(symbol: SymbolId, patch: DrawingPatch): Promise<Drawing[]> }
/** 一个品种的画线。几格看同一个品种时用的是同一份，不会互相覆盖 */
export interface Book { items: Drawing[]; undo: Drawing[][]; redo: Drawing[][]; /** 已从后台读到 */ ready: boolean; loading: Promise<void>; readers: Set<Reader> }
/** 记在浏览器里的开关，几格一起变 */
export interface DrawingPrefs { magnet: boolean; /** 强磁吸：离得再远也吸到开高低收 */ strong: boolean; /** 也吸到 K 线上的指标线 */ snap: boolean; keep: boolean; locked: boolean }
export interface Reader { /** 别的格子改了画线 */ changed: () => void; prefs: (p: DrawingPrefs) => void; /** 空的表示刚才的问题好了 */ say: (error: string) => void }

/** 尺子量完就消失，橡皮擦点一条删一条，都不算画线 */
export type Tool = DrawingTool | 'ruler' | 'eraser';
/** 上次用的样式按类别分开记，免得选了 32 号字，下一条线就变粗 */
export const styleKind = (tool: Tool) => tool === 'text' || tool === 'marker' || tool === 'image' ? tool : tool === 'brush' ? 'pen' : tool === 'aup' || tool === 'adown' ? 'mark' : 'line';
export type Style = Partial<Pick<Drawing, 'color' | 'width' | 'dash'>>;
const PLAIN: Required<Style> = { color: null, width: 1, dash: false };

/** 没改过颜色时，不同种类用不同的颜色，一眼分得清。深浅两套背景上都看得清 */
const HUES: [string, readonly string[]][] = [['#3f9bd8', ['channel', 'regress', 'flat', 'disjoint', 'pitchfork', 'schiff', 'mschiff']], ['#3aa58a', ['xabcd', 'butterfly', 'cypher', 'hs', 'abcd', 'tri', 'drives', 'cyclic', 'tcycle', 'sine']], ['#d9703a', ['ew5', 'ew3', 'ewt', 'ewx', 'ewz']], ['#c9648f', ['rect', 'rrect', 'path', 'circle', 'ellipse', 'poly', 'triangle', 'arc', 'curve', 'dcurve']], ['#3f9bd8', ['brush', 'marker', 'arrow', 'arrowm']]];
const hueOf = (tool: Tool) => HUES.find(([, all]) => all.includes(tool as string))?.[0] ?? null;
export const usualStyle = (tool: Tool): Required<Style> => ({ ...PLAIN, color: hueOf(tool), ...(styleKind(tool) === 'pen' && { width: 2 }) });
export const emptyBook = (): Book => ({ items: [], undo: [], redo: [], ready: false, loading: Promise.resolve(), readers: new Set() });

/** 画线的数据：读取、撤销重做、保存。每格的显示在 DrawingLayer */
export class DrawingStore {
  readonly #api: DrawingApi; readonly #retry: number;
  readonly #books = new Map<SymbolId, Book>(); readonly #readers = new Set<Reader>(); readonly #unsaved = new Map<SymbolId, Drawing[]>(); /** 后台里现在的样子 */ readonly #base = new Map<SymbolId, Drawing[]>(); /** 别处改过，要重新取的 */ readonly #stale = new Set<SymbolId>(); #saving = false; #failing = false;
  prefs: DrawingPrefs = { magnet: false, strong: false, snap: false, keep: false, locked: false };
  /** 上次用的样式，画新的时沿用 */
  readonly style: Record<ReturnType<typeof styleKind>, Required<Style>> = { line: { ...PLAIN }, text: { ...PLAIN }, mark: { ...PLAIN }, marker: { ...PLAIN }, image: { ...PLAIN }, pen: { ...PLAIN, width: 2 } };
  /** 选了“以后新画的也这样”的设置，每种工具一份 */
  options: Partial<Record<DrawingTool, DrawingOptions>> = {}; onOptions: ((all: DrawingStore['options']) => void) | undefined;
  remember(tool: DrawingTool, o: DrawingOptions) { const same = tool === 'long' || tool === 'short' ? ['long', 'short'] as const : [tool]; this.options = { ...this.options, ...Object.fromEntries(same.map(t => [t, cleanOptions(t, o)])) }; this.onOptions?.(this.options); }
  /** 每改一次说一声，好记进整个页面的撤销里 */
  onCommit: ((symbol: SymbolId, before: Drawing[], after: Drawing[]) => void) | undefined;
  constructor(api: DrawingApi, retry = 3000) { this.#api = api; this.#retry = retry; }

  join(r: Reader) { this.#readers.add(r); }
  leave(r: Reader) { this.#readers.delete(r); }
  set(p: Partial<DrawingPrefs>) { this.prefs = { ...this.prefs, ...p }; for (const r of this.#readers) r.prefs(this.prefs); }

  open(symbol: SymbolId, r: Reader): Book {
    let book = this.#books.get(symbol);
    if (!book) { this.#books.set(symbol, book = emptyBook()); book.readers.add(r); book.loading = this.#load(symbol, book); }
    book.readers.add(r); return book;
  }
  /** 没有格子在看了就丢掉，下次重新读 */
  close(symbol: SymbolId, r: Reader) { const b = this.#books.get(symbol); if (b?.readers.delete(r) && !b.readers.size) this.#books.delete(symbol); }
  async #load(symbol: SymbolId, book: Book) {
    while (this.#books.get(symbol) === book) {
      try {
        // 上次的修改还没保存成功，就以本地的为准
        let items = this.#unsaved.get(symbol); if (!items) { const got = await this.#api.load(symbol); items = this.#unsaved.get(symbol); if (!items) this.#base.set(symbol, items = got); }
        book.items = items; book.ready = true; return;
      } catch (e) {
        for (const r of book.readers) r.say(`画线没有读到，正在重试：${(e as Error).message}`);
        await new Promise(r => setTimeout(r, this.#retry));
      }
    }
  }
  get failing() { return this.#failing; }

  commit(symbol: SymbolId, book: Book, next: Drawing[], by: Reader) {
    book.undo.push(book.items); if (book.undo.length > UNDO_LIMIT) book.undo.shift();
    const before = book.items; book.redo = []; this.#write(symbol, book, next, by); this.onCommit?.(symbol, before, next);
  }
  /** 把 from 到 to 的这一步做一遍，别处后来画的不动。没有格子在看这个品种时直接存 */
  restore(symbol: SymbolId, from: Drawing[], to: Drawing[]) {
    const book = this.#books.get(symbol); if (book?.ready) { this.#write(symbol, book, mergeDrawings(from, to, book.items)); return; }
    if (!this.#base.has(symbol)) this.#base.set(symbol, from); this.#unsaved.set(symbol, mergeDrawings(from, to, this.#unsaved.get(symbol) ?? this.#base.get(symbol)!)); void this.#save();
  }
  /** 别的窗口改了画线，重新取。不写品种就是全部 */
  refresh(symbol?: SymbolId) { for (const s of symbol ? [symbol] : this.#books.keys()) if (this.#books.get(s)?.ready) this.#stale.add(s); void this.#save(); }
  /** 后台从 was 变成了 now。这里还没存的修改和撤销记录都接到新的上面 */
  #adopt(symbol: SymbolId, was: Drawing[], now: Drawing[]) {
    this.#base.set(symbol, now); if (!diffDrawings(was, now)) return; const over = (mine: Drawing[]) => mergeDrawings(was, mine, now), waiting = this.#unsaved.get(symbol); if (waiting) this.#unsaved.set(symbol, over(waiting));
    const book = this.#books.get(symbol); if (!book?.ready) return; book.items = this.#unsaved.get(symbol) ?? now; book.undo = book.undo.map(over); book.redo = book.redo.map(over); for (const r of book.readers) r.changed();
  }
  /** 撤销或重做一步。撤销记录按品种算，在哪一格都能撤销 */
  travel(symbol: SymbolId, book: Book, back: boolean, by: Reader) {
    const [from, to] = back ? [book.undo, book.redo] : [book.redo, book.undo], next = from.pop(); if (!next) return false;
    to.push(book.items); this.#write(symbol, book, next, by); return true;
  }
  #write(symbol: SymbolId, book: Book, next: Drawing[], by?: Reader) {
    book.items = next; this.#unsaved.set(symbol, next); void this.#save();
    for (const r of book.readers) if (r !== by) r.changed();
  }
  /** 存和取都排在这里，一次只发一个请求，失败后一直重试，期间的修改合并成最新的一份 */
  async #save() {
    if (this.#saving) return;
    this.#saving = true;
    for (let next; (next = this.#unsaved.entries().next().value ?? this.#stale.keys().next().value);) {
      const [symbol, items] = typeof next === 'string' ? [next] : next;
      try {
        const was = this.#base.get(symbol) ?? [];
        if (!items) { this.#stale.delete(symbol); try { this.#adopt(symbol, was, await this.#api.load(symbol)); } catch (e) { this.#stale.add(symbol); throw e; } }
        else { const patch = diffDrawings(was, items), all = patch ? await this.#api.save(symbol, patch) : was; if (this.#unsaved.get(symbol) === items) this.#unsaved.delete(symbol); this.#adopt(symbol, items, all); }
        this.#failing = false; for (const r of this.#readers) r.say('');
      } catch (e) {
        this.#failing = true; for (const r of this.#readers) r.say(items ? `画线没有保存，正在重试：${(e as Error).message}` : `画线没有读到，正在重试：${(e as Error).message}`);
        await new Promise(r => setTimeout(r, this.#retry));
      }
    }
    this.#saving = false;
  }
}
/** 存着的“以后新画的也这样”，只留还认得的 */
export const cleanKeep = (v: unknown): DrawingStore['options'] => Object.fromEntries((typeof v === 'object' && v !== null ? Object.entries(v) : []).flatMap(([t, o]) => { const ok = cleanOptions(t as DrawingTool, o); return Object.keys(ok).length ? [[t, ok]] : []; }));
