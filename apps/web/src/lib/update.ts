import { useSyncExternalStore } from 'react';
import { readReleases, type UpdateAct, type UpdatePrefs, type UpdateState } from '@om/shared';
import history from '../../../../packages/shared/src/releases.json' with { type: 'json' };
import { actUpdate, getUpdate } from './api.ts';
import { feed } from './feed.ts';

/** 每一版的更新说明，随软件带着的 */
export const HISTORY = readReleases(history);
let now: UpdateState | undefined, started = false; const readers = new Set<() => void>();
const put = (s: UpdateState | undefined) => { now = s; readers.forEach(f => f()); };
/** 从源码运行时没有软件外壳，不能更新，是 undefined */
const load = () => void getUpdate().then(s => put(s ?? undefined), () => { /* 重新连上时会再取 */ });
const watch = (f: () => void) => { readers.add(f); if (!started) { started = true; load(); feed.changed.on(({ what }) => { if (what === 'update' || what === 'all') load(); }); } return () => { readers.delete(f); }; };
export const useUpdate = () => useSyncExternalStore(watch, () => now);
export const act = (a: UpdateAct | Partial<UpdatePrefs>) => void actUpdate(typeof a === 'string' ? { act: a } : { set: a }).then(s => put(s ?? undefined), e => { if (now) put({ ...now, error: (e as Error).message }); });
