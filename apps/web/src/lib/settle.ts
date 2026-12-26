import type { PageSettings } from '@om/shared';

/* 两个窗口的写法不一样时（比如旧页面不认识新加的一项），会你改过去我改回来，没完没了，页面一直闪。
   所以别处改来的设置，这里没人动过却自己变了样，只送一次；再变成同样的就不送了，当成和后台一致 */
const SOON = 5000;
export class Settle {
  readonly #took = new Map<string, number>(); readonly #sent = new Map<string, string>(); readonly #same = new Map<string, { mine: string; theirs: string }>(); #touched = 0;
  /** 有人点了或者按了键 */
  touch(now = Date.now()) { this.#touched = now; }
  took(keys: Iterable<string>, now = Date.now()) { for (const k of keys) { this.#took.set(k, now); this.#same.delete(k); } }
  /** 现在的设置，不用送的几项换成后台里的写法 */
  read(raw: PageSettings, last: PageSettings, now = Date.now()): PageSettings {
    const out = { ...raw };
    for (const [k, v] of Object.entries(raw)) {
      const was = last[k]; if (v === was || was === undefined) continue; const same = this.#same.get(k); if (same?.mine === v && same.theirs === was) { out[k] = was; continue; }
      const at = this.#took.get(k); if (at !== undefined && now - at < SOON && this.#touched < at && this.#sent.get(k) === v) { this.#same.set(k, { mine: v, theirs: was }); out[k] = was; }
    }
    return out;
  }
  sent(set: PageSettings) { for (const [k, v] of Object.entries(set)) this.#sent.set(k, v); }
}
