import { useEffect, useMemo, useState } from 'react';
import { COUNTRIES, IMPACTS, REMIND_MINUTES, type EconRemind, type Impact } from '@om/shared';
import { getRemind, putRemind } from '../lib/api.ts';
import { awayText } from '../lib/calendar.ts';
import { day, offsetName, showClock, showDay, useZone, weekdayOf } from '../lib/dates.ts';
import { econDays, useEcon } from '../lib/econ.ts';
import { useElsewhere } from '../lib/elsewhere.ts';
import { feed } from '../lib/feed.ts';
import { termOf } from '../lib/terms.ts';
import { say, word } from '../lib/words.ts';
import { Check } from '../ui/Check.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Menu } from '../ui/Menu.tsx';

const KEY = 'om.econ';
interface Pick { impact: Impact; /** 看哪些国家，空的是全部 */ countries: string[]; next: boolean }
/** 以前只能选一个国家 */
const nations = (v: { countries?: unknown; country?: unknown }) => { const known = (c: unknown): c is string => typeof c === 'string' && Object.hasOwn(COUNTRIES, c); return Array.isArray(v.countries) ? [...new Set(v.countries.filter(known))] : v.country === '' ? [] : known(v.country) ? [v.country] : ['USD']; };
const load = (): Pick => { let v: Partial<Pick> & { country?: unknown } = {}; try { v = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* 存坏了就用默认 */ } return { impact: [1, 2, 3].includes(v.impact as number) ? v.impact! : 2, countries: nations(v), next: true }; };
const WHY = { load: '正在取实际值', wait: '实际值：来源还没更新', none: '实际值：没有免费来源', failed: '实际值：没有取到，会再试' };
/** 经济数据什么时候公布，市场预测多少，上次多少 */
export function EconList({ onAway }: { onAway: () => void }) {
  useZone(); const { events, failed, loading, error, ready } = useEcon(), [pick, setPick] = useState(load), put = (v: Partial<Pick>) => { const n = { ...pick, ...v }; setPick(n); localStorage.setItem(KEY, JSON.stringify({ impact: n.impact, countries: n.countries })); };
  const [told, setTold] = useState('');
  useElsewhere(keys => { if (keys.has(KEY)) setPick(p => ({ ...load(), next: p.next })); });
  const now = Date.now(), days = econDays(events, pick, now), countries = useMemo(() => Object.keys(COUNTRIES).filter(c => c === 'USD' || pick.countries.includes(c) || events.some(e => e.country === c)), [events, pick.countries]), away = (d: string) => Math.round((Date.parse(d) - Date.parse(day(now, false))) / 864e5);
  return <>
    <div className="efilter"><select aria-label="看以后的还是以前的" value={pick.next ? 'next' : 'past'} onChange={e => put({ next: e.target.value === 'next' })}><option value="next">接下来</option><option value="past">过去 30 天</option></select>
      <select aria-label="多重要" value={pick.impact} onChange={e => put({ impact: +e.target.value as Impact })}><option value={3}>只看重要</option><option value={2}>中等以上</option><option value={1}>全部</option></select>
      <Menu label="国家或地区" width={220} className="text nations" trigger={<><span>{!pick.countries.length ? '全部国家' : pick.countries.length === 1 ? COUNTRIES[pick.countries[0]!] : `${pick.countries.length} 个国家`}</span><Icon name="down" /></>}>{() => <><Check on={!pick.countries.length} name="全部国家" onClick={() => put({ countries: [] })} /><hr />{countries.map(c => <Check key={c} on={pick.countries.includes(c)} name={COUNTRIES[c]!} onClick={() => put({ countries: pick.countries.includes(c) ? pick.countries.filter(x => x !== c) : [...pick.countries, c] })} />)}</>}</Menu><Remind onAway={onAway} /></div>
    <div className="scroll">
      <p className="note">时间是{offsetName(now)}的，可以在图右下角换时区。点一条能看它是什么。</p>
      {error && <p className="note bad" role="alert">没有取到，会自动重试：{error}</p>}{(loading || !ready) && !error && <p className="note" role="status">正在取日程，第一次要半分钟左右</p>}
      {ready && !days.length && !loading && <p className="note">没有符合的。换成“全部”试试。</p>}
      {days.map(d => <div key={d.day}><h3>{showDay(d.time, false, false)} {weekdayOf(d.time, false)}<small>{awayText(away(d.day))}</small></h3><ul>{d.rows.map(e => <li key={e.id} className={`erow ${e.time < now ? 'gone' : ''} ${told === e.id ? 'told' : ''}`} role="button" tabIndex={0} aria-expanded={told === e.id} onClick={() => setTold(t => t === e.id ? '' : e.id)} onKeyDown={k => { if (k.key === 'Enter' || k.key === ' ') { k.preventDefault(); setTold(t => t === e.id ? '' : e.id); } }}>
        <time>{showClock(e.time)}</time><span className={`impact i${e.impact}`} role="img" aria-label={IMPACTS[e.impact]} title={IMPACTS[e.impact]}><i /><i /><i /></span>
        <div><b>{pick.countries.length !== 1 && <em>{COUNTRIES[e.country]}</em>}{say(e.name)}</b>{(e.parts ?? []).filter(p => p.forecast || p.previous || p.actual).map(p => <small key={p.name}>{e.parts!.length > 1 && <span>{word(p.name)}</span>}{p.actual && <strong>实际 {p.actual}</strong>}{(p.forecast || !p.actual) && <span>预测 {p.forecast || '无'}</span>}<span>上次 {p.previous || '无'}{p.revised && <>，修正为 {p.revised}</>}</span></small>)}{e.time < now && e.actual && <small className="why">{WHY[e.actual]}</small>}{told === e.id && <small className="why" role="note">{termOf(e.name) ?? e.parts?.map(p => termOf(p.name)).find(Boolean) ?? '还没有写它的说明。实际值高过或低过预测很多时，行情容易大动。'}</small>}</div>
      </li>)}</ul></div>)}
      {ready && <p className="note">时间按图上选的时区显示。美国的日程来自美联储、经济分析局、普查局和劳工统计局，能看到几个月以后；市场预测和别的国家只有这一周的，来自 Forex Factory。美国主要数据公布以后的实际值和修正来自圣路易斯联储，通常当天更新；别的国家没有免费来源。{failed.length > 0 && ` 这次没有取到：${failed.map(word).join('、')}，会自动再试。`}</p>}
    </div>
  </>;
}
/** 公布前提醒，存在后台，网页关掉也会响 */
function Remind({ onAway }: { onAway: () => void }) {
  const [r, setR] = useState<EconRemind>(), [error, setError] = useState(''); useEffect(() => { const go = () => void getRemind().then(v => { setR(v); setError(''); }, e => setError((e as Error).message)); go(); return feed.changed.on(({ what }) => { if (what === 'econ-remind' || what === 'all') go(); }); }, []);
  const put = (v: Partial<EconRemind>) => { if (!r) return; setError(''); const next = { ...r, ...v }; setR(next); putRemind(next).then(setR, e => { setR(r); setError((e as Error).message); }); };
  return <Menu label={r?.on ? '公布前提醒，已打开' : '公布前提醒'} width={272} className={`ic ${r?.on ? 'on' : ''}`} trigger={<Icon name="bell" />}>{close => <div className="eremind"><h3>公布前提醒</h3>
    {r && <><Check on={r.on} name="公布前发桌面通知" onClick={() => put({ on: !r.on })} />
      <label><span>提前多久</span><select disabled={!r.on} value={r.minutes} onChange={e => put({ minutes: +e.target.value })}>{REMIND_MINUTES.map(n => <option key={n} value={n}>{n} 分钟</option>)}</select></label>
      <label><span>哪些</span><select disabled={!r.on} value={r.impact} onChange={e => put({ impact: +e.target.value as Impact })}><option value={3}>只提醒重要的</option><option value={2}>比较重要以上</option><option value={1}>全部</option></select></label>
      <Check on={r.us} off={!r.on} name="只提醒美国的" onClick={() => put({ us: !r.us })} /><Check on={r.away} off={!r.on} name="也发到外部通知" onClick={() => put({ away: !r.away })} />
      <hr /><Check on={r.earn === true} name="自选公司财报前一天提醒" onClick={() => put({ earn: !r.earn })} /><p className="note">日期按去年同一季推算，可能差几天。</p>
      <p className="note">外部通知是邮箱、手机这些，要先填好。<button type="button" className="textlink" onClick={() => { close(); onAway(); }}>去设置</button></p></>}
    {error && <p className="note bad" role="alert">{error}</p>}</div>}</Menu>;
}
