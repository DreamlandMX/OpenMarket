import { useEffect, useState } from 'react';
import { NOBODY, SYNC_OFF, type Me, type SyncState } from '@om/shared';
import { getMe, getSync, putMe } from './api.ts';
import { feed } from './feed.ts';

/* 名字和头像。几个地方一起显示，只取一份 */
let me: Me = NOBODY, asked = false, turn = 0, saving: Promise<unknown> = Promise.resolve(); const seen = new Set<() => void>();
const show = (v: Me) => { me = v; for (const f of seen) f(); };
/** 取的时候又改了，取回来的就是旧的，不用 */
const load = () => { const n = ++turn; void saving.then(getMe).then(v => { if (n === turn) show(v); }, () => { asked = false; }); };
feed.changed.on(({ what }) => { if (asked && (what === 'me' || what === 'all')) load(); });

export function useMe(): Me {
  const [now, set] = useState(me);
  useEffect(() => { const f = () => set(me); seen.add(f); f(); if (!asked) { asked = true; load(); } return () => { seen.delete(f); }; }, []); return now;
}
/** 马上显示，再一个一个存。没存成就换回来，并把原因抛出去 */
export function saveMe(patch: Partial<Me>): Promise<void> {
  turn++; show({ ...me, ...patch }); const one = saving.then(() => putMe(patch)).then(() => {}, e => { load(); throw e; }); saving = one.catch(() => {}); return one;
}

/** 同步到哪一步了，变了就跟着变 */
export function useSyncState(): SyncState {
  const [s, set] = useState<SyncState>(SYNC_OFF);
  useEffect(() => { let on = true; const load = () => void getSync().then(v => { if (on) set(v); }, () => {}); load(); const off = feed.changed.on(({ what }) => { if (what === 'sync' || what === 'all') load(); }); return () => { on = false; off(); }; }, []); return s;
}
/** 一句话说清楚同步的样子 */
export const syncLine = (s: SyncState) => !s.on ? '还没有连上别的设备' : s.phase === 'ready' ? s.left ? `还有 ${s.left} 项正在送` : s.devices > 1 ? `已连着 ${s.devices} 台设备` : '同步开着，别的设备不在线' : s.phase === 'connecting' ? '正在连接' : s.phase === 'stopped' ? '同步停了' : '没有连上，会自动再试';
