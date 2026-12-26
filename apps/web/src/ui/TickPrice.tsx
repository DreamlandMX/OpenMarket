import { useRef } from 'react';
import { fixed } from '../lib/labels.ts';

/** 价格变动时，只给变化的那几位数字上色 */
export function TickPrice({ value, digits }: { value: number; digits: number }) {
  const s = useRef({ value, at: Infinity, tone: '' });
  const text = fixed(value, digits);
  if (s.current.value !== value) {
    const old = fixed(s.current.value, digits);
    let at = 0;
    if (old.length === text.length) while (at < text.length && old[at] === text[at]) at++;
    s.current = { value, at, tone: value > s.current.value ? 'up' : 'down' };
  }
  const { at, tone } = s.current;
  return <>{text.slice(0, at)}{at < text.length && <span className={tone}>{text.slice(at)}</span>}</>;
}
