import { useEffect, useState, type ComponentProps } from 'react';
import { createPortal } from 'react-dom';
import { Search as Desktop } from '../../../web/src/panels/Search.tsx';
import { Icon } from '../../../web/src/ui/Icon.tsx';
import { go } from './state.ts';
export * from '../../../web/src/panels/Search.tsx';

/** 手机上一次只看得到一页：搜到品种点进去就是想看它的图。往自选里加、加对比时不换页 */
export function Search(p: ComponentProps<typeof Desktop>) {
  const stay = !!(p.adding || p.compare || p.title), [spot, setSpot] = useState<Element | null>(null), [open, setOpen] = useState(false);
  // 键盘弹出来以后地方很小，来源、类型和算式先收着
  useEffect(() => { setSpot(document.querySelector('dialog.tall[open] > .find')); }, []); useEffect(() => { spot?.parentElement?.toggleAttribute('data-more', open); }, [spot, open]);
  return <><Desktop {...p} onPick={id => { p.onPick(id); if (!stay) go('chart'); }} />{spot && createPortal(<button type="button" className={`b ic ph-narrow ${open ? 'on' : ''}`} aria-expanded={open} aria-label="来源、类型和算式" onClick={() => setOpen(!open)}><Icon name="filter" /></button>, spot)}</>;
}
