import { useEffect, useRef, useState } from 'react';
import type { FeedStatus, Instrument } from '@om/shared';
import { noBook } from '../lib/labels.ts';
import { accountOf, canDo, handsOf, paper, told, usePaper } from '../lib/paper.ts';
import { Badge, Icon } from '../ui/Icon.tsx';
import { Menu } from '../ui/Menu.tsx';
import { BookPanel } from './Book.tsx';
import { Frozen, Ib, Ticket } from './PaperParts.tsx';

/** 右边栏的模拟下单 */
export function TradePanel({ instrument: i, price, status, replaying, onClose, onPanel, onDetails }: { instrument: Instrument | undefined; price: number | undefined; status: FeedStatus; replaying: boolean; onClose: () => void; /** 打开下面的账户面板 */ onPanel: () => void; onDetails: () => void }) {
  const { book, error, at, want, veiled } = usePaper(true), [page, setPage] = useState<'order' | 'book'>('order'), hands = handsOf(book), picked = accountOf({ book, at }), a = picked && !picked.run ? picked : undefined, deep = !!i && !i.legs && i.kind !== 'index' && !noBook(i);
  useEffect(() => { if (want) setPage('order'); }, [want?.n]); const start = want && i && want.symbol === i.id ? want.side : undefined;
  return <section className="tv t-side" aria-label="模拟下单"><div className="t-th">{i && <Badge code={i.code} id={i.id} />}<span>{i?.code ?? '模拟下单'}</span><Menu label="更多" width={200} trigger={<Icon name="dots" />}>{close => <><div className="item"><button onClick={() => { close(); onPanel(); }}>看账户和持仓</button></div><div className="item"><button onClick={() => { close(); onDetails(); }}>看品种详情</button></div></>}</Menu><Ib icon="close" label="关掉下单，回到自选" onClick={onClose} /></div>
    {deep && !replaying && <div className="t-seg" role="group" aria-label="下单还是盘口"><button type="button" className={page === 'order' ? 'on' : ''} aria-pressed={page === 'order'} onClick={() => setPage('order')}>下单</button><button type="button" className={page === 'book' ? 'on' : ''} aria-pressed={page === 'book'} onClick={() => setPage('book')}>盘口</button></div>}
    {replaying ? <p className="note">图正在回放，先不能模拟下单。退出回放就会回来。</p> : page === 'book' && deep && i ? <BookPanel key={i.id} instrument={i} price={price} status={status} /> : !book ? <p className={`note ${error ? 'bad' : ''}`} role="status">{error || '正在打开账本'}</p> : book.frozen ? <Frozen why={book.frozen} />
      : picked && !a ? <div className="note"><p>现在选的是策略的账户 {told(picked.name)}，它自己跟单，不能手动下单。</p><p>换一个手动账户：</p><p className="j-tags" style={{ marginTop: 8 }}>{hands.map(x => <button key={x.id} type="button" className="t-line" onClick={() => paper.pick(x.id)}>{told(x.name)}</button>)}</p></div>
      : !a ? <div className="note"><p>原来选的账户不在了，选一个再下单：</p><p className="j-tags" style={{ marginTop: 8 }}>{hands.map(x => <button key={x.id} type="button" className="t-line" onClick={() => paper.pick(x.id)}>{told(x.name)}</button>)}</p></div>
      : <Ticket key={`${i?.id} ${a.id} ${start ? want!.n : ''}`} account={a} accounts={hands} instrument={i} live newer={canDo(book)} start={start} veil={veiled} />}
  </section>;
}
/** 在图上改了止损、平了仓以后说一声结果。下面的面板或者下单开着时那里会写，就不用它 */
export function PaperSays({ panel, ticket }: { /** 下面的面板开着 */ panel: boolean; ticket: boolean }) {
  const { card } = usePaper(false), done = card?.state === 'done', /** 只说在这里等到的结果，早就看过的不再冒出来 */ waited = useRef(''), here = !!card && (card.act.do === 'order' ? !ticket : !panel), shown = here && (!done || waited.current === card.id); useEffect(() => { if (here && !done) waited.current = card!.id; }, [here, done, card]); useEffect(() => { if (!shown || !done || !card?.reply?.ok) return; const t = setTimeout(() => paper.clear(), 5000); return () => clearTimeout(t); }, [shown, done, card]);
  if (!card || !shown) return null; return <div className="tv pcard says" role="status"><b>{!done ? '正在处理' : card.reply?.ok ? told(card.reply.text) : `没有执行：${told(card.reply?.text ?? '')}`}</b><small>{card.what}</small>{done && <button type="button" className="b" onClick={() => paper.clear()}>知道了</button>}</div>;
}
