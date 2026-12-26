/** 能撤销的一步 */
export interface Step { text: string; back: () => void; again: () => void; /** 连着改同一样东西时算一步，例如拖颜色、在格子里打数字 */ key?: string | undefined }
export interface TimelineState { /** 下一次撤销会撤掉什么，空的就是没有了 */ undo: string; redo: string }

const LIMIT = 200, /** 一个动作同时动了几样东西 */ TOGETHER = 150, /** 接着改同一样东西 */ SAME = 1000;
/** 整个页面的撤销和重做。画线、指标、脚本、品种和周期按先后排在一起 */
export class Timeline {
  #undo: (Step & { at: number })[] = []; #redo: Step[] = []; #state: TimelineState = { undo: '', redo: '' }; readonly #now: () => number; readonly #listeners = new Set<() => void>();
  /** 一共记过几步。用来看某个动作之后还有没有别的 */
  pushes = 0;
  constructor(now: () => number = Date.now) { this.#now = now; }
  subscribe = (f: () => void) => { this.#listeners.add(f); return () => { this.#listeners.delete(f); }; };
  state = () => this.#state;
  #tell() { this.#state = { undo: this.#undo.at(-1)?.text ?? '', redo: this.#redo.at(-1)?.text ?? '' }; this.#listeners.forEach(f => f()); }

  push(s: Step) {
    const at = this.#now(), last = this.#undo.at(-1), gap = last ? at - last.at : Infinity; this.#redo = [];
    if (last && (gap < TOGETHER || s.key !== undefined && s.key === last.key && gap < SAME)) {
      const text = last.text.split('，').includes(s.text) ? last.text : `${last.text}，${s.text}`;
      this.#undo[this.#undo.length - 1] = { text, key: s.key === last.key ? s.key : undefined, at, back: () => { s.back(); last.back(); }, again: () => { last.again(); s.again(); } };
    } else { this.#undo.push({ ...s, at }); this.pushes++; if (this.#undo.length > LIMIT) this.#undo.shift(); }
    this.#tell();
  }
  /** 退一步，返回退掉的是什么。没有了返回空的 */
  undo() { const s = this.#undo.pop(), last = this.#undo.at(-1); if (!s) return ''; if (last) last.at = 0; this.#redo.push(s); s.back(); this.#tell(); return s.text; }
  // 时间写 0：重做回来的那一步，不和接下来的动作并在一起
  redo() { const s = this.#redo.pop(); if (!s) return ''; this.#undo.push({ ...s, at: 0 }); s.again(); this.#tell(); return s.text; }
  clear() { this.#undo = []; this.#redo = []; this.#tell(); }
}
