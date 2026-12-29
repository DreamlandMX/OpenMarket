import type { ComponentProps } from 'react';
import { WatchPage as Desktop } from '../../../web/src/panels/WatchPage.tsx';
import { go } from './state.ts';
export * from '../../../web/src/panels/WatchPage.tsx';
export const WatchPage = (p: ComponentProps<typeof Desktop>) => <Desktop {...p} onPick={(...a) => { p.onPick(...a); p.onClose(); go('chart'); }} />;
