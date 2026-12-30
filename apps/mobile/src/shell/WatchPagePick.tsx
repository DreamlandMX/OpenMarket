import type { ComponentProps } from 'react';
import { WatchPage as Desktop } from '../../../web/src/panels/WatchPage.tsx';
import { useQuiet } from './quiet.ts';
import { go } from './state.ts';
export * from '../../../web/src/panels/WatchPage.tsx';
export const WatchPage = (p: ComponentProps<typeof Desktop>) => { useQuiet(); return <Desktop {...p} onPick={(...a) => { p.onPick(...a); p.onClose(); go('chart'); }} />; };
