import { useEffect, useState } from 'react';
import { houseOf, KEY_HOUSES, type KeyBoard, type KeyId } from '@om/shared';
import { dropKey, getKeys } from '../../../web/src/lib/api.ts';
import { feed } from '../../../web/src/lib/feed.ts';
import { nowOf } from '../../../web/src/panels/Keys.tsx';

/** 手机上的数据密钥：只看有哪几家、能不能用。密钥在电脑上填，同步过来 */
export function KeysPage({ onSync }: { onSync: () => void }) {
  const [b, setB] = useState<KeyBoard>(), [error, setError] = useState(''), [asking, setAsking] = useState<KeyId | null>(null);
  useEffect(() => { let gone = false; const load = () => getKeys().then(v => { if (!gone) { setB(v); setError(''); } }, e => { if (!gone) setError((e as Error).message); }); void load(); const t = setInterval(load, 5000), off = feed.changed.on(() => void load()); return () => { gone = true; clearInterval(t); off(); }; }, []);
  if (!b) return <p className="ph-note" role="status">{error || '正在读取'}</p>;
  const on = b.keys.filter(k => k.on), drop = (id: KeyId) => { setAsking(null); dropKey(id).then(setB, e => setError((e as Error).message)); };
  return <div className="ph-vault">{error && <p className="ph-note bad" role="alert">{error}</p>}
    {on.length ? <><div className="ph-card">{on.map(k => { const h = houseOf(k.id)!; return <div key={k.id} className="ph-line"><span>{h.name}<small className={k.stuck ? 'bad' : ''}>{k.id === b.using && !k.stuck ? <>股票正在用这家，</> : null}{nowOf(k)}</small></span>{asking === k.id ? <span className="ph-vask"><button type="button" onClick={() => setAsking(null)}>取消</button><button type="button" className="bad" onClick={() => drop(k.id)}>确定删掉</button></span> : <button type="button" className="ph-vdrop" aria-label={`从这台手机删掉 ${h.name}`} onClick={() => setAsking(k.id)}>删掉</button>}</div>; })}</div>
      <p className="ph-note">密钥是从电脑加密同步过来的，只存在这台手机里。电脑关着也能看。上面的次数只算这台手机问的，免费额度是电脑和手机一起用的。</p>
      <p className="ph-note">在这里删掉，电脑上的还在。想拿回来，在电脑的“数据密钥”里把“同步到我的手机”关掉再打开。</p></>
      : <><p className="ph-how">有了数据密钥，就能看美股正股、期货和外汇。密钥在电脑上填一次，再同步到这台手机。</p>
        <ol className="ph-vsteps">{!b.synced && <li>先让这台手机和电脑同步</li>}<li>在电脑上打开“设置”，点“数据密钥”，填一家免费的</li><li>在同一页把“同步到我的手机”打开</li><li>这里会自己出来</li></ol>{!b.synced && <button type="button" className="ph-main" onClick={onSync}>和电脑同步</button>}</>}
    <p className="ph-note">能用的有：{KEY_HOUSES.map(h => h.name).join('、')}。都是免费的，只用来看行情。</p></div>;
}
