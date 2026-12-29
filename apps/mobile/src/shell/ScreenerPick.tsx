import { useState, type ComponentProps } from 'react';
import { Screener as Desktop } from '../../../web/src/panels/Screener.tsx';
import { Icon } from '../../../web/src/ui/Icon.tsx';
import { go } from './state.ts';
export * from '../../../web/src/panels/Screener.tsx';
/** 手机上先看结果，条件收在一个按钮后面。用着条件时按钮上有个点 */
export function Screener(p: ComponentProps<typeof Desktop>) {
  const [open, setOpen] = useState(false);
  return <div className={`ph-screen ${open ? 'ph-open' : ''}`}><Desktop {...p} onPick={(...a) => { p.onPick(...a); p.onClose(); go('chart'); }} /><button type="button" className={`b ic ph-filter ${open ? 'on' : ''}`} aria-expanded={open} aria-label={open ? '收起条件' : '筛选条件'} onClick={() => setOpen(!open)}><Icon name="filter" /></button></div>;
}
