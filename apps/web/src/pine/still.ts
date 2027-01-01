/* 所有脚本先都不算的总开关。手机上次开着时崩了，这次先不算，等人点了再算。只管这一次打开，不改脚本自己的开关，所以不会同步出去。电脑上一直是关的 */
let on = false, wanted = false; const all = new Set<() => void>(), tell = () => { for (const f of all) f(); };
export const still = {
  on: () => on,
  /** 有脚本本来要算，被拦下了 */
  wanted: () => on && wanted,
  set(v: boolean) { if (v === on) return; on = v; wanted = false; tell(); },
  missed() { if (wanted) return; wanted = true; tell(); },
  hear: (f: () => void) => { all.add(f); return () => { all.delete(f); }; },
};
