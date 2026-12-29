import type { ComponentProps } from 'react';
import { CalendarPanel as Desktop } from '../../../web/src/panels/Calendar.tsx';
import { go } from './state.ts';
export * from '../../../web/src/panels/Calendar.tsx';
export const CalendarPanel = (p: ComponentProps<typeof Desktop>) => <Desktop {...p} onPick={(...a) => { p.onPick(...a); go('chart'); }} />;
