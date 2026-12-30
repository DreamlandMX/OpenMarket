/* 切到后台以后，页面上的报价和 K 线没人看，却还在下载，自选页一小时一百多 MB。先替页面退订，回来再订上。提醒要看的品种是它自己订的，不受影响 */
interface Line { hear(text: string): void }
type Sub = { op: string } & Record<string, unknown>;

export class Rest<L extends Line> {
  readonly #lines = new Map<L, Map<string, Sub>>(); #timer: ReturnType<typeof setTimeout> | undefined; #asleep = false; readonly #wait: number; readonly #back: (line: L) => void;
  /** wait：离开多久才停，切出去回个消息不用重来。back：回来重新订上以后调用，让页面补上缺的 */
  constructor(wait: number, back: (line: L) => void) { this.#wait = wait; this.#back = back; }
  get asleep() { return this.#asleep; }
  /** 页面说的每一句都经过这里 */
  hear(line: L, text: string) {
    let subs = this.#lines.get(line); if (!subs) this.#lines.set(line, subs = new Map());
    let m: Sub; try { m = JSON.parse(text) as Sub; } catch { return line.hear(text); }
    const { op, ...topic } = m, key = JSON.stringify(topic); if (op === 'sub') subs.set(key, m); else if (op === 'unsub') subs.delete(key);
    if (!this.#asleep) line.hear(text);
  }
  drop(line: L) { this.#lines.delete(line); }
  hidden() { clearTimeout(this.#timer); this.#timer = setTimeout(() => { if (this.#asleep) return; this.#asleep = true; this.#say('unsub'); }, this.#wait); }
  shown() { clearTimeout(this.#timer); if (!this.#asleep) return; this.#asleep = false; this.#say('sub'); for (const l of this.#lines.keys()) this.#back(l); }
  #say(op: 'sub' | 'unsub') { for (const [line, subs] of this.#lines) for (const m of subs.values()) line.hear(JSON.stringify({ ...m, op })); }
}
