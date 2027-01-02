import { useEffect, useRef, useState } from 'react';

/** 每次报价都变、但慢一点也看不出来的东西，最多隔一会儿换一次。key 变了（换了品种）马上换 */
export function useCalm<T>(value: T, key: string, gap = 2000): T {
  const shown = useRef({ value, key, at: 0 }), [, again] = useState(0), s = shown.current;
  if (s.key !== key || Date.now() - s.at >= gap) shown.current = { value, key, at: Date.now() };
  const late = shown.current.value !== value;
  useEffect(() => { if (!late) return; const t = setTimeout(() => again(n => n + 1), Math.max(0, shown.current.at + gap - Date.now())); return () => clearTimeout(t); }, [late, gap]);
  return shown.current.value;
}
