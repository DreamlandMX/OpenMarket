import { useEffect, useMemo, useRef, useState } from 'react';
import type { Instrument, PaperAct } from '@om/shared';
import { fixed } from '../lib/labels.ts';
import { accountOf, paper as desk, usePaper } from '../lib/paper.ts';
import { PaperLines, paperRows } from './paperLines.ts';
import { PaperTags } from './PaperTags.tsx';

/** 模拟账户在这张图上的持仓和挂单。拖过止损或止盈以后，先问一下再改 */
export function usePaperHeld(instrument: Instrument, past: boolean, css: (name: string) => string, digitsNow: () => number) {
  const digits = useRef(digitsNow); digits.current = digitsNow;
  const { book: paperBook, at: paperAt } = usePaper(false), paperOwn = useMemo(() => paperRows(accountOf({ book: paperBook, at: paperAt }), instrument.id), [paperBook, paperAt, instrument.id]), [paperMove, setPaperMove] = useState<{ text: string; what: string; act: PaperAct } | null>(null), paperName = useRef(instrument.code); paperName.current = instrument.code; usePaper(paperOwn.length > 0 && !past);
  // 换了品种，问的还是上一个的，收起来
  useEffect(() => setPaperMove(null), [instrument.id]);
  const [paperLines] = useState(() => new PaperLines(t => css(`--${t}`), (drag, value) => { const text = drag.what === 'stop' ? '止损' : '止盈'; setPaperMove({ text: `把模拟${text}改成 ${fixed(value, digits.current())}？`, what: `修改 ${paperName.current} 的止损止盈`, act: { do: 'guard', account: drag.account, pos: drag.pos, [drag.what]: value } as PaperAct }); }));
  return { rows: paperOwn, lines: paperLines, move: paperMove, setMove: setPaperMove };
}
/** 横线右边的标签，和改之前问的那一句 */
export function PaperHeld({ held: { rows: paperOwn, lines: paperLines, move: paperMove, setMove: setPaperMove }, instrument, show, past, top, right }: { held: ReturnType<typeof usePaperHeld>; instrument: Instrument; /** 图画好了，而且这里该显示 */ show: boolean; past: boolean; top: number; right: number }) {
  return <>
    {paperOwn.length > 0 && show && <PaperTags rows={paperOwn} lines={paperLines} top={top} right={right} onShut={(r, what) => setPaperMove({ text: r.what === 'hold' ? `按市价平掉 ${instrument.code} 的全部仓位？` : `${what}？`, what: `${what} ${instrument.code}`, act: r.shut! })} />}
    {paperMove && !past && <div className="undobar" role="alertdialog" aria-label="确认模拟交易的改动"><span>{paperMove.text}</span><button className="primary" autoFocus onClick={() => { const { act, what } = paperMove; setPaperMove(null); void desk.send(act, what); }}>确认</button><button className="b" onClick={() => setPaperMove(null)}>取消</button></div>}
  </>;
}
