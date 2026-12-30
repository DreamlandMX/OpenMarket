import { useEffect, useRef, type ComponentProps } from 'react';
import { BottomBar as Desktop } from '../../../web/src/panels/BottomBar.tsx';
import { Box, useBox } from '../box.ts';
import { said, say } from './say.ts';
import { desk } from './state.ts';
/** 过几秒自己消失的一句话 */
const dismissed = new Box('');
/** 手机没有底栏，只把要说的话显示在图的下面。底栏的按钮在分析中心里 */
export function BottomBar(p: ComponentProps<typeof Desktop>) {
  desk.foot = p; const own = useBox(said), had = useRef(p.testing !== undefined), text = p.error || p.info, off = useBox(dismissed); useEffect(() => { if (!text) dismissed.set(''); }, [text]);
  // 刚加上第一个策略，说一声去哪里看结果。打开软件时读出来的不算
  useEffect(() => { const has = p.testing !== undefined, fresh = has && !had.current; had.current = has; if (fresh && document.querySelector('dialog[open], .main > .pine')) say('策略加好了，回测结果在分析中心的“策略回测”里', { name: '看回测', run: () => desk.foot?.onTest() }); }, [p.testing]);
  if (own && !p.error) return <div className="ph-say" role="status"><span>{own.text}</span>{own.act && <button type="button" className="ph-main" onClick={() => { said.set(null); own.act!.run(); }}>{own.act.name}</button>}</div>;
  if (!text || off === text) return null;
  return <div className={`ph-say ${p.error ? 'bad' : ''}`} role={p.error ? 'alert' : 'status'} onClick={() => dismissed.set(text)}>{text}</div>;
}
