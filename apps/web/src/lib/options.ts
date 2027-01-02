import { useEffect, useMemo, useState } from 'react';
import { isOptionCoin, type OptionBoard, type OptionCoin, type OptionQuote } from '@om/shared';
import { getOptions } from './api.ts';

export interface Strike { strike: number; C?: OptionQuote; P?: OptionQuote }
export const strikesOf = (list: readonly OptionQuote[], expiry: string): Strike[] => { const out = new Map<number, Strike>(); for (const o of list) if (o.expiry === expiry) { const s = out.get(o.strike) ?? { strike: o.strike }; s[o.type] = o; out.set(o.strike, s); } return [...out.values()].sort((a, b) => a.strike - b.strike); };
/** 离现价最近的行权价 */
export const nearest = (rows: readonly Strike[], spot: number) => rows.reduce<number | undefined>((best, r) => best === undefined || Math.abs(r.strike - spot) < Math.abs(best - spot) ? r.strike : best, undefined);
/** 价格和数量写成几位。没有的写 none */
export const optionPrice = (n: number | undefined, none = '') => n === undefined ? none : n >= 1000 ? Math.round(n).toLocaleString('en-US') : n.toFixed(n < 10 ? 2 : 1), optionSize = (n: number | undefined, none = '') => n ? n >= 1000 ? Math.round(n).toLocaleString('en-US') : String(+n.toFixed(1)) : none;
/** 期权链的数据：选币、选到期日、定时取。电脑和手机共用，只是排法不同 */
export function useOptionBoard(first: string | undefined) {
  const [coin, setCoin] = useState<OptionCoin>(isOptionCoin(first) ? first : 'BTC'), [got, setGot] = useState<{ coin: OptionCoin; b: OptionBoard }>(), [error, setError] = useState(''), [chosen, setChosen] = useState('');
  useEffect(() => {
    const gone = new AbortController(); let timer = 0, busy = false;
    // 窗口藏起来就不取了，回来马上取
    const go = (): void => { clearTimeout(timer); if (busy || document.hidden) return; busy = true; void getOptions(coin, gone.signal).then(b => { setGot({ coin, b }); setError(''); return 20_000; }, e => { if (!gone.signal.aborted) setError((e as Error).message); return 10_000; }).then(ms => { busy = false; if (!gone.signal.aborted) timer = window.setTimeout(go, ms); }); };
    go(); document.addEventListener('visibilitychange', go); return () => { gone.abort(); clearTimeout(timer); document.removeEventListener('visibilitychange', go); };
  }, [coin]);
  const b = got?.coin === coin ? got.b : undefined, dates = useMemo(() => [...new Set(b?.list.map(o => o.expiry))].sort(), [b]), expiry = dates.includes(chosen) ? chosen : dates[0] ?? '', rows = useMemo(() => strikesOf(b?.list ?? [], expiry), [b, expiry]), near = b && nearest(rows, b.spot);
  const sum = (t: 'C' | 'P') => rows.reduce((n, r) => n + (r[t]?.oi ?? 0), 0), calls = sum('C'), puts = sum('P');
  return { coin, setCoin, board: b, error, dates, expiry, setExpiry: setChosen, rows, near, calls, puts };
}
