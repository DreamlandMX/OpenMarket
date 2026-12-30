import { useEffect, useState, type ComponentProps } from 'react';
import { createPortal } from 'react-dom';
import { IndicatorDialog as Desktop } from '../../../web/src/panels/Indicators.tsx';
import { Icon } from '../../../web/src/ui/Icon.tsx';
import { useQuiet } from './quiet.ts';
export * from '../../../web/src/panels/Indicators.tsx';
/** 指标窗口的搜索框旁边放一个“自己写”，不用先翻到“我的脚本” */
export function IndicatorDialog(p: ComponentProps<typeof Desktop>) {
  useQuiet(); const [spot, setSpot] = useState<Element | null>(null); useEffect(() => { setSpot([...document.querySelectorAll('dialog.tall[open] .sf')].find(x => x.nextElementSibling?.matches('.ibody')) ?? null); }, []);
  return <><Desktop {...p} />{!p.on && spot && createPortal(<button type="button" className="ph-second ph-write" onClick={() => p.onCode(null)}><Icon name="code" />自己写</button>, spot)}</>;
}
