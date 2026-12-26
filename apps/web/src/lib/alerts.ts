import type { Alert, AlertInput } from '@om/shared';
import { useCallback, useEffect, useState } from 'react';
import { getAlerts, type AlertState } from './api.ts';
import { feed } from './feed.ts';
import { useElsewhere } from './elsewhere.ts';

/** 去掉后台自己记的内容，剩下的可以再存回去 */
export const inputOf = ({ created: _c, hit: _h, bar: _b, error: _e, marks: _m, held: _d, ...a }: Alert): AlertInput => a;
/** 只改数值，其他照旧。low 是改通道的下边 */
export const moved = (a: Alert, value: number, low = false): AlertInput => ({ ...inputOf(a), rule: a.rule.kind !== 'script' && a.rule.kind !== 'drawing' ? { ...a.rule, ...(low ? { low: value } : { value }) } : a.rule });

const SEEN = 'om.alertseen';
export interface Alerts extends AlertState { /** 取失败的原因 */ error: string; loaded: boolean; /** 没看过的触发次数 */ fresh: number; seen: () => void }

/** 提醒都在后台，页面只负责显示 */
export function useAlerts(connected: boolean): Alerts {
  const [state, setState] = useState<AlertState>({ alerts: [], events: [], toast: '', volume: 100 }), [error, setError] = useState(''), [loaded, setLoaded] = useState(false);
  const [last, setLast] = useState(() => Number(localStorage.getItem(SEEN)) || 0);
  useElsewhere(keys => { if (keys.has(SEEN)) setLast(Number(localStorage.getItem(SEEN)) || 0); });
  useEffect(() => {
    if (!connected) return;
    let turn = 0, stop = false;
    const load = () => { const mine = ++turn; getAlerts().then(s => { if (!stop && mine === turn) { setState(s); setError(''); setLoaded(true); } }, e => { if (!stop && mine === turn) setError((e as Error).message); }); };
    load(); const off = feed.alertsChanged.on(load);
    return () => { stop = true; off(); };
  }, [connected]);
  const top = state.events[0]?.id ?? 0;
  const seen = useCallback(() => { if (top) { localStorage.setItem(SEEN, String(top)); setLast(top); } }, [top]);
  return { ...state, error, loaded, fresh: state.events.filter(e => e.id > last).length, seen };
}
