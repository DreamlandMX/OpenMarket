/* 在这几个地方点了品种，就关掉面板回到图表 */
import type { ComponentProps } from 'react';
import { AlertDialog as Dialog, AlertPanel as Alerts, AlertPopups as Popups } from '../../../web/src/panels/Alerts.tsx';
import { heed, Lack } from './Heed.tsx';
import { say } from './say.ts';
import { desk, go } from './state.ts';
export * from '../../../web/src/panels/Alerts.tsx';
export const AlertPanel = (p: ComponentProps<typeof Alerts>) => <><Lack running={p.state.alerts.filter(a => a.on).length} /><Alerts {...p} onPick={(...a) => { p.onPick(...a); go('chart'); }} /></>;
/** 新建好的，顺便看离开以后收不收得到 */
export const AlertDialog = (p: ComponentProps<typeof Dialog>) => {
  // 电脑版存好以后会打开提醒那一栏。手机上一次只看得到一页，从哪里来的就留在哪里
  const saved = () => { const { side, showDetails } = desk.top!.view, fresh = !p.alert || p.copied; p.onSaved(); desk.top!.set({ side, showDetails }); if (!(fresh && heed())) say(fresh ? '提醒建好了' : '提醒改好了', side === 'alerts' ? undefined : { name: '看提醒', run: () => go('alerts') }); };
  return <Dialog {...p} onSaved={saved} />;
};
export const AlertPopups = (p: ComponentProps<typeof Popups>) => <Popups {...p} onPick={(...a) => { p.onPick(...a); go('chart'); }} />;
