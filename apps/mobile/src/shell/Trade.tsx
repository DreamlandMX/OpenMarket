import { useEffect, type ComponentProps } from 'react';
import { createPortal } from 'react-dom';
import { paper, usePaper } from '../../../web/src/lib/paper.ts';
import { TradePanel as Desktop } from '../../../web/src/panels/Trade.tsx';
import { Badge } from '../../../web/src/ui/Icon.tsx';
import { Lost, Nothing, paperOpen, ticketOpen, useGoKey } from './Paper.tsx';
import { useKeyboard } from './keyboard.ts';
import { desk, wide } from './state.ts';
import { Sheet } from './ui.tsx';

/** 模拟下单，单独占一屏。里面和电脑右边栏是同一份 */
export function TradePanel(p: ComponentProps<typeof Desktop>) {
  const { book, card } = usePaper(false), i = p.instrument, close = () => desk.top!.set({ side: wide.get() ? 'list' : null }); useKeyboard(); useGoKey();
  useEffect(() => { ticketOpen.set(true); return () => ticketOpen.set(false); }, []);
  // 上一单已经有结果的，不留到这次
  useEffect(() => { if (card?.act.do === 'order' && card.state === 'done') paper.clear(); }, []);
  // 下单以后的结果在最下面，滚过去
  useEffect(() => { if (card?.act.do === 'order') requestAnimationFrame(() => document.querySelector('.ph-ticket .pcard')?.scrollIntoView({ block: 'nearest' })); }, [card?.id, card?.state]);
  const account = () => { close(); if (!paperOpen.get()) p.onPanel(); };
  return createPortal(<Sheet title="模拟下单" tall kind="ph-ticket ph-up" onClose={close} head={<><span className="ph-what2">{i && <Badge code={i.code} id={i.id} />}<h2>{i?.code ?? '模拟下单'}</h2></span><button type="button" className="ph-acc" onClick={account}>看账户</button></>}>
    <Lost onClose={close} />{book && !book.accounts.length && !book.frozen ? <Nothing onClose={close} /> : <Desktop {...p} onClose={close} />}</Sheet>, document.body);
}
/** 手机上由图下面的小条和提示来说，不再多弹一张 */
export const PaperSays = (_: object) => null;
