import { useState } from 'react';
import { Icon } from '../../../web/src/ui/Icon.tsx';
import { APK, shell } from '../apk.ts';
import { Box, useBox } from '../box.ts';
import { askFree, free, watching, watchOn } from '../keepwatch.ts';
import { lackOf } from '../lack.ts';
import { allowed, askNotice } from '../sound.ts';
import { Sheet } from './ui.tsx';

/* 安卓上建好提醒，人一离开就收不到的两种情况：没允许通知、没打开后台盯盘。建完当场说清楚，提醒页上也一直写着 */
const LATER = 'om.phone.heed', asking = new Box(false);
/** 刚建好一条新提醒。后台盯盘说过“先不开”就不再追着问，没有通知权限每次都说 */
export function heed(): boolean { if (!APK) return false; const lack = lackOf(allowed.get(), watching.get()); if (lack === 'notice' || lack === 'watch' && !localStorage.getItem(LATER)) { asking.set(true); return true; } return false; }

export function Heed() { return useBox(asking) ? <Ask onClose={() => asking.set(false)} /> : null; }
function Ask({ onClose }: { onClose: () => void }) {
  const notice = useBox(allowed), on = useBox(watching), eased = useBox(free), lack = lackOf(notice, on), [busy, setBusy] = useState(false), [bad, setBad] = useState('');
  const act = (f: () => Promise<unknown>) => { if (busy) return; setBusy(true); setBad(''); f().catch(e => setBad((e as Error).message)).finally(() => setBusy(false)); };
  const later = () => { if (lack === 'watch') localStorage.setItem(LATER, '1'); onClose(); };
  return <Sheet title="提醒建好了" onClose={later}><div className="ph-scroll ph-heed">
    {lack === 'notice' ? <><h3>还没有允许通知</h3><p>现在切到别的软件，或者锁屏，就看不到提醒。</p>{notice === 'denied' ? <button type="button" className="ph-main" onClick={() => void shell('noticeSettings')}>去系统设置里打开</button> : <button type="button" className="ph-main" disabled={busy} onClick={() => act(askNotice)}>允许通知</button>}</>
      : lack === 'watch' ? <><h3>离开以后也要提醒吗？</h3><p>打开“后台盯盘”，锁屏、切到别的软件，提醒也照样看。会更费电，通知栏会一直有一条。</p><p>要一直开着它：从最近任务里划掉 OpenMarket，就不会再看了。</p><button type="button" className="ph-main" disabled={busy} onClick={() => act(watchOn)}>打开后台盯盘</button></>
      : <><h3>都打开了</h3><p>锁屏、切到别的软件，也会提醒你。从最近任务里划掉 OpenMarket，就不会再看。</p>{eased ? <button type="button" className="ph-main" onClick={onClose}>好</button> : <><p>系统为了省电可能会停掉它。点下面，再选“允许”。</p><button type="button" className="ph-main" disabled={busy} onClick={() => act(askFree)}>让系统别关掉它</button></>}</>}
    {bad && <p className="bad" role="alert">{bad}</p>}{(lack || !eased) && <button type="button" className="ph-other" onClick={later}>以后再说</button>}
  </div></Sheet>;
}
/** 提醒页最上面一直写着的那一条 */
export function Lack({ running }: { /** 有几条开着的提醒 */ running: number }) {
  const lack = lackOf(useBox(allowed), useBox(watching)); if (!APK || !lack || !running) return null;
  return <button type="button" className="ph-card ph-warn ph-lack" onClick={() => asking.set(true)}><Icon name="bell" /><span><b>{lack === 'notice' ? '没有允许通知，离开就收不到提醒' : '离开 OpenMarket 就收不到提醒'}</b><small>{lack === 'notice' ? '点这里允许' : '点这里打开后台盯盘'}</small></span><Icon name="right" /></button>;
}
