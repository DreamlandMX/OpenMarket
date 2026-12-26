import { useEffect, useRef } from 'react';

/** 这个窗口的编号。自己存的东西，后台不用再通知自己 */
export const WINDOW = crypto.randomUUID();
/* 软件窗口和网页看的是同一份设置。别处改了哪几项 om.xxx，写进这里的 localStorage 以后告诉要用的地方 */
type Heard = (keys: ReadonlySet<string>) => unknown;
const heard = new Set<Heard>();
export const onElsewhere = (f: Heard) => { heard.add(f); return () => { heard.delete(f); }; };
export async function tellElsewhere(keys: ReadonlySet<string>) { if (keys.size) for (const f of [...heard]) await f(keys); }
export function useElsewhere(f: Heard) { const now = useRef(f); now.current = f; useEffect(() => onElsewhere(k => now.current(k)), []); }
