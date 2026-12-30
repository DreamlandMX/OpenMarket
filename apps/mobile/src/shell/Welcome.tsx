import type { ComponentProps } from 'react';
import { Welcome as Desktop } from '../../../web/src/panels/Welcome.tsx';
import { go } from './state.ts';

/** 手机第一次打开停在自选页，点“直接看图”和“加一个指标”要到图表页才看得见 */
export function Welcome(p: ComponentProps<typeof Desktop>) {
  return <div onClickCapture={e => { if ((e.target as Element).closest('.go .primary')) go('chart'); }}><Desktop {...p} onIndicator={() => { go('chart'); p.onIndicator(); }} /></div>;
}
