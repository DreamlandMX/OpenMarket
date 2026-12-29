/* 在这几个地方点了品种，就关掉面板回到图表 */
import type { ComponentProps } from 'react';
import { AlertPanel as Alerts, AlertPopups as Popups } from '../../../web/src/panels/Alerts.tsx';
import { go } from './state.ts';
export * from '../../../web/src/panels/Alerts.tsx';
export const AlertPanel = (p: ComponentProps<typeof Alerts>) => <Alerts {...p} onPick={(...a) => { p.onPick(...a); go('chart'); }} />;
export const AlertPopups = (p: ComponentProps<typeof Popups>) => <Popups {...p} onPick={(...a) => { p.onPick(...a); go('chart'); }} />;
