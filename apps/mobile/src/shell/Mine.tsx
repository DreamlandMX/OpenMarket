import { useState } from 'react';
import type { SyncState } from '@om/shared';
import { syncLine, useMe } from '../../../web/src/lib/me.ts';
import { MeDialog } from '../../../web/src/panels/Me.tsx';
import { pairByScan } from '../../../web/src/panels/Sync.tsx';
import { Face } from '../../../web/src/ui/Face.tsx';
import { Icon } from '../../../web/src/ui/Icon.tsx';
import { apple, standalone } from '../checks.ts';

/** “更多”页最上面：居中的头像和名字，连着时写同步的样子，没连时是扫码同步 */
export function Mine({ sync, onSync }: { sync: SyncState; onSync: () => void }) {
  const me = useMe(), [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [bad, setBad] = useState('');
  const scan = () => { setBusy(true); setBad(''); pairByScan().catch(e => setBad((e as Error).message)).finally(() => setBusy(false)); };
  return <div className="ph-mine">
    <button type="button" className="ph-who" onClick={() => setOpen(true)}><Face me={me} size={80} /><b>{me.name || '设置名字和头像'}</b></button>
    {sync.on ? <button type="button" className="ph-linked" onClick={onSync}><i className={sync.phase === 'ready' ? 'ok' : sync.phase === 'stopped' ? 'no' : ''} />{syncLine(sync)}<Icon name="right" /></button>
      : <div className="ph-card ph-link"><p>扫电脑上的码，自选、画线和提醒两边共用。</p><p className="how">电脑上还没有码？先在电脑的“设置”里点“同步”，照着设好中转，免费，大约五分钟。不同步也能用全部功能。</p>{apple && !standalone() && <p className="how">请先添加到主屏幕，从图标打开后再扫。在 Safari 里连上的，主屏幕版用不了。</p>}{bad && <p className="bad" role="alert">{bad}</p>}
        <button type="button" className="ph-main" disabled={busy} onClick={scan}><Icon name="camera" />{busy ? '正在连接' : '扫码同步'}</button><button type="button" className="ph-other" onClick={onSync}>用配对码，或者第一次设置</button></div>}
    {open && <MeDialog onClose={() => setOpen(false)} />}</div>;
}
