import { useEffect, useRef, useState } from 'react';
import type { SymbolId } from '@om/shared';
import { sparkLine, useSpark } from '../lib/sparks.ts';

/** 滑到屏幕附近了没有。几百行共用一个观察器 */
const told = new WeakMap<Element, (near: boolean) => void>(); let eye: IntersectionObserver | undefined;
export function useNear<T extends Element>() {
  const box = useRef<T>(null), [near, setNear] = useState(false);
  useEffect(() => { const el = box.current!, o = eye ??= new IntersectionObserver(list => { for (const e of list) told.get(e.target)?.(e.isIntersecting); }, { rootMargin: '120px' }); told.set(el, setNear); o.observe(el); return () => { told.delete(el); o.unobserve(el); }; }, []);
  return [box, near] as const;
}
const W = 46, H = 18;
/** 最近 24 小时的小走势图。滑进屏幕才取，几百行的自选也不会一下子全问。tone 是涨跌的颜色，和旁边的数字一致 */
export function Spark({ id, last, tone, want = true }: { id: SymbolId; last: number | undefined; tone: string; want?: boolean }) {
  const [box, near] = useNear<SVGSVGElement>();
  const line = sparkLine(useSpark(id, want && near), last, W, H);
  return <svg ref={box} className={`spark ${tone}`} viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true">{line && <polyline points={line} />}</svg>;
}
