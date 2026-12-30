import { useEffect, useState } from 'react';
import type { Recovered } from '@om/shared';
import { dropRecovered, getRecovered } from '../lib/api.ts';
import { stamp } from '../lib/dates.ts';

/** 数据文件坏过、已经自动换好了，说清楚换成了什么时候的。点了知道才不再说 */
export function RecoveredBar({ onBackup }: { onBackup: () => void }) {
  const [got, setGot] = useState<Recovered | null>(null); useEffect(() => { getRecovered().then(r => setGot(r.got), () => { /* 旧的服务没有 */ }); }, []);
  if (!got) return null; const end = () => { setGot(null); void dropRecovered().catch(() => {}); };
  return <div className="warn told" role="alert"><span>{got.from === null ? '数据文件坏了，又没有找到备份，所以从头开始。' : got.from ? `数据文件坏了或者不见了，已自动换成 ${stamp(got.from, false)} 的备份，之后改的可能不在。` : '数据文件有一部分坏了，已自动换新。自选、画线、脚本和提醒都还在，K 线会重新下载。'}坏的那份留在数据文件夹里，没有删。</span><button className="b text" onClick={() => { end(); onBackup(); }}>看备份</button><button className="b text" onClick={end}>知道了</button></div>;
}
