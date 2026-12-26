import { useState } from 'react';
import { useElsewhere } from '../lib/elsewhere.ts';

/** 面板里的分页，记住上次看的那页 */
export function useTab<T extends string>(key: string, all: readonly T[]): [T, (t: T) => void] {
  const read = () => { const t = localStorage.getItem(key) as T; return all.includes(t) ? t : all[0]!; };
  const [tab, setTab] = useState<T>(read);
  useElsewhere(keys => { if (keys.has(key)) setTab(read()); });
  return [tab, t => { localStorage.setItem(key, t); setTab(t); }];
}
export function Tabs<T extends string>({ label, items, value, onPick }: { label: string; items: readonly { id: T; name: string; badge?: number }[]; value: T; onPick: (t: T) => void }) {
  return <div className="seg" role="group" aria-label={label}>{items.map(t => <button key={t.id} aria-pressed={t.id === value} className={t.id === value ? 'on' : ''} onClick={() => onPick(t.id)}>{t.name}{!!t.badge && <Count n={t.badge} />}</button>)}</div>;
}
/** 没看过的次数 */
export const Count = ({ n }: { n: number }) => <i className="count" aria-label={`${n} 条没看过`}>{n > 99 ? '99+' : n}</i>;
