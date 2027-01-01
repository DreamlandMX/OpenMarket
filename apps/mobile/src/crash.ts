import { still } from '../../web/src/pine/still.ts';

/* 脚本太占内存时，系统会直接关掉页面。重开又算同一批脚本，就一直崩，再也进不去。
   所以开着时留一个记号，正常离开就擦掉。打开时记号还在，就是上次崩了，这次先不算脚本 */
/** 不以 om. 开头，不然启动时会和后台存的设置对齐，记号被擦掉，或者换回旧的 */
const OPEN = 'openmarket-open', CALM = 'openmarket-calm';
/** 开着这么久没崩，就算没事了 */
export const SAFE = 120_000;
export class Guard {
  readonly #box: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>; readonly #seen: () => boolean; #timer: ReturnType<typeof setTimeout> | undefined;
  constructor(box: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, seen: () => boolean) { this.#box = box; this.#seen = seen; }
  /** alone 是没有别的页面正开着。有的话，记号是它的，不是崩了 */
  begin(alone: boolean) { if (alone && this.#box.getItem(OPEN)) this.#box.setItem(CALM, '1'); still.set(this.#box.getItem(CALM) === '1'); this.look(); }
  /** 露出来、收起来时都看一遍。收起来以后被系统关掉很平常，不算崩 */
  look() {
    clearTimeout(this.#timer); if (!this.#seen()) return this.leave();
    this.#box.setItem(OPEN, '1'); this.#timer = setTimeout(() => { this.leave(); /* 脚本都算着也没崩，下次照常 */ if (!still.on()) this.#box.removeItem(CALM); }, SAFE);
  }
  leave() { clearTimeout(this.#timer); this.#box.removeItem(OPEN); }
  /** 人点了才算。再崩，下次还是先不算 */
  run() { still.set(false); this.look(); }
}
export const guard = new Guard(localStorage, () => document.visibilityState === 'visible');
export async function guardStart() {
  const locks = navigator.locks, held = async () => !!(await locks?.query().catch(() => undefined))?.held?.some(l => l.name === OPEN);
  // 刚崩完马上重开时，系统可能还没放开上一页占着的，等一等再看
  let other = await held(); for (let i = 0; other && i < 4 && localStorage.getItem(OPEN); i++) { await new Promise(r => setTimeout(r, 250)); other = await held(); }
  guard.begin(!other); void locks?.request(OPEN, { mode: 'shared' }, () => new Promise(() => { /* 开着就一直占着，崩了会自己放开 */ })).catch(() => {});
  document.addEventListener('visibilitychange', () => guard.look()); addEventListener('pagehide', () => guard.leave()); addEventListener('pageshow', e => { if (e.persisted) guard.look(); });
}
