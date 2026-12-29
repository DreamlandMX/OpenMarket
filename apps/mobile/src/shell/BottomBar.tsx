import { useEffect, type ComponentProps } from 'react';
import { BottomBar as Desktop } from '../../../web/src/panels/BottomBar.tsx';
import { Box, useBox } from '../box.ts';
import { desk } from './state.ts';
/** 过几秒自己消失的一句话 */
const dismissed = new Box('');
/** 手机没有底栏，只把要说的话显示在图的下面。底栏的按钮在分析中心里 */
export function BottomBar(p: ComponentProps<typeof Desktop>) {
  desk.foot = p; const text = p.error || p.info, off = useBox(dismissed); useEffect(() => { if (!text) dismissed.set(''); }, [text]); if (!text || off === text) return null;
  return <div className={`ph-say ${p.error ? 'bad' : ''}`} role={p.error ? 'alert' : 'status'} onClick={() => dismissed.set(text)}>{text}</div>;
}
