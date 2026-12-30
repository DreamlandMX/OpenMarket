import { useEffect, useState } from 'react';
import type { DiskUse } from '@om/shared';
import { clearDisk, getDisk } from '../lib/api.ts';
import { sizeText } from '../lib/size.ts';

/** 数据占了多少硬盘，能清掉重新下载得到的 K 线 */
export function DiskPage() {
  const [use, setUse] = useState<DiskUse | null>(null), [error, setError] = useState(''), [asking, setAsking] = useState(false), [busy, setBusy] = useState(false), [done, setDone] = useState('');
  useEffect(() => { getDisk().then(setUse, e => setError((e as Error).message)); }, []);
  const clear = () => { setBusy(true); setError(''); setDone(''); clearDisk().then(({ freed, ...now }) => { setUse(now); setDone(`已清理，空出 ${sizeText(freed)}`); }, e => setError((e as Error).message)).finally(() => { setBusy(false); setAsking(false); }); };
  const row = (name: string, note: string, size: number) => <div><span><b>{name}</b><small>{note}</small></span><span className="size">{sizeText(size)}</span></div>;
  return <>
    <p className="note">这里算的是这台电脑上的数据文件夹，不含软件本身。</p>
    {error && <p className="note bad" role="alert">{error}</p>}
    {use && <div className="backups">
      {row('一共占用', '下面几项加起来', use.total)}
      {row('能清理的 K 线', 'Binance、Bitget、OKX、Coinbase 和 Bybit 的，再看时会重新下载', use.bars)}
      {row('留着的 K 线', 'Hyperliquid 只提供最近的，早一点的删了就找不回来', use.kept)}
      {row('其他', '足迹图的成交、图标、备份，和你的自选、画线、脚本', Math.max(0, use.total - use.bars - use.kept))}
      <div>{asking ? <><span><b>清理这些 K 线？</b><small>自选、画线、脚本和提醒都不动。数据多的时候可能要几分钟。</small></span><button className="b text" autoFocus disabled={busy} onClick={() => setAsking(false)}>取消</button><button className="primary" disabled={busy} onClick={clear}>{busy ? '正在清理' : '清理'}</button></>
        : <><span role="status">{done || (use.bars ? '' : '现在没有能清理的')}</span><button className="b text" disabled={!use.bars} onClick={() => { setDone(''); setAsking(true); }}>清理 K 线</button></>}</div>
    </div>}
  </>;
}
