import type { UpdateAct, UpdatePrefs, UpdateState } from '@om/shared';

/** 查更新和安装都由软件外壳做，这里只在外壳和页面之间传话。从源码运行时没有外壳，state 一直是空的 */
export class Updates {
  state: UpdateState | null = null; on: () => void = () => {};
  readonly #send: (m: { act: UpdateAct } | { set: Partial<UpdatePrefs> }) => void;
  constructor(send: (m: { act: UpdateAct } | { set: Partial<UpdatePrefs> }) => void) { this.#send = send; }
  /** 外壳说的话 */
  hear(m: unknown) { const s = (m as { update?: UpdateState } | null)?.update; if (s && typeof s.version === 'string') { this.state = s; this.on(); } }
  act(a: UpdateAct) { if (this.state) this.#send({ act: a }); }
  /** 外壳存好以后会把新的情况说回来，这里先改上，开关不会慢半拍 */
  set(v: Partial<UpdatePrefs>) { if (this.state) { this.state = { ...this.state, prefs: { ...this.state.prefs, ...v } }; this.#send({ set: v }); this.on(); } }
}
