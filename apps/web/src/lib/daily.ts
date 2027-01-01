import { useEffect, useState } from 'react';
import type { Candle } from '@om/shared';
import { followLive } from '../chart/live.ts';
import { getPage } from './api.ts';
import { via } from './via.ts';

/** 最近的日线，默认一年，最后一根实时更新。id 是 null 时不取 */
export function useDaily(id: string | null, count = 400) {
  const [turn, setTurn] = useState(0); useEffect(() => via.onMove((symbol, interval) => { if (symbol === id && interval === '1d') setTurn(n => n + 1); }), [id]);
  const [state, setState] = useState<{ id: string | null; bars: Candle[]; error?: boolean }>({ id, bars: [] });
  useEffect(() => {
    if (id === null) return;
    const abort = new AbortController(); let stop: (() => void) | undefined, timer: number;
    const load = async () => {
      try {
        const bars = (await getPage(id, '1d', undefined, abort.signal, count)).candles;
        if (abort.signal.aborted) return;
        setState({ id, bars });
        stop = followLive(id, '1d', bars.at(-1)?.time, c => setState(s => ({ id, bars: [...(s.bars.at(-1)?.time === c.time ? s.bars.slice(0, -1) : s.bars), c] })));
      } catch { if (!abort.signal.aborted) { setState({ id, bars: [], error: true }); timer = window.setTimeout(load, 5000); } }
    };
    // 快速翻看列表时不必每个都下载
    timer = window.setTimeout(load, 300);
    return () => { abort.abort(); clearTimeout(timer); stop?.(); };
  }, [id, count, turn]);
  return state.id === id ? state : { id, bars: [] };
}
