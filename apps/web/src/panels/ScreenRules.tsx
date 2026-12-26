import { useEffect, useState } from 'react';
import { SCAN_INTERVALS, scriptName, signalsOf, type ScanInterval, type Script } from '@om/shared';
import { everyName, FIELDS, MAX_RULES, PICKS, readNumber, ruleReady, scriptKey, type Field, type Got, type PickField, type Rule } from '../lib/screen.ts';
import { Icon } from '../ui/Icon.tsx';

const isPick = (k: string): k is PickField => Object.hasOwn(PICKS, k);
/** 自己打数字的格子。打完离开或按回车才算数，看不懂的标红 */
function Num({ label, hint, value, onSet }: { label: string; hint: string; value: number | null; onSet: (v: number | null) => void }) {
  const [text, setText] = useState(value === null ? '' : String(value)), read = readNumber(text), keep = () => { if (read !== undefined && read !== value) onSet(read); };
  useEffect(() => setText(t => readNumber(t) === value ? t : value === null ? '' : String(value)), [value]);
  return <input type="text" inputMode="decimal" aria-label={label} placeholder={hint} title={read === undefined ? '看不懂这个数。可以写 35、2.3、1000万、1.5亿' : '不填就是不限。可以写 1000万、1.5亿'} aria-invalid={read === undefined} value={text} onChange={e => setText(e.target.value)} onBlur={keep} onKeyDown={e => { if (e.key === 'Enter') keep(); }} />;
}
/** 自己加的条件，一行一个。any 是满足一个就行 */
export function ScreenRules({ rules, any, scripts, got, onAny, onClear, onChange }: { any: boolean; onAny: (any: boolean) => void; onClear: () => void; rules: readonly Rule[]; scripts: readonly Script[]; got: Got['scripts']; onChange: (rules: Rule[]) => void }) {
  const put = (i: number, r: Rule) => onChange(rules.map((x, n) => n === i ? r : x));
  /** 换成看别的，周期和填好的数能留就留 */
  const change = (i: number, what: string) => {
    const old = rules[i]!, { every } = old, range = { min: null, max: null }, script = what.startsWith('script:') ? scripts.find(s => s.id === what.slice(7)) : undefined;
    if (script) put(i, { what: 'script', script: script.id, name: scriptName(script.source), every, out: '', outName: '', ...range }); else if (isPick(what)) put(i, { what, every, is: 'any' }); else if (Object.hasOwn(FIELDS, what)) put(i, { what: what as Field, every, ...range });
  };
  return <div className="sbar rules" role="group" aria-label="自定义条件">
    {rules.length > 1 && <select className="mode" aria-label="几个条件之间" value={any ? 'any' : 'all'} onChange={e => onAny(e.target.value === 'any')}><option value="all">全部满足</option><option value="any">满足一个就行</option></select>}
    {rules.map((r, i) => {
      const script = r.what === 'script' ? scripts.find(s => s.id === r.script) : undefined, res = r.what === 'script' ? got[scriptKey(r)] : undefined, names = script ? signalsOf(script.source) : { titles: [], any: false };
      const outs = r.what === 'script' ? [...names.titles.map(t => [`s:${t}`, `触发“${t}”`] as const), ...names.any ? [['s:', '触发脚本里的 alert()'] as const] : [], ...(res?.lines ?? []).map(l => [`l:${l.key}`, l.name] as const)] : [], lost = r.what === 'script' && r.out && !outs.some(o => o[0] === r.out);
      const timed = r.what === 'script' || 'is' in r || 'every' in FIELDS[r.what], range = !('is' in r) && !(r.what === 'script' && !r.out.startsWith('l:')), unit = !('is' in r) && r.what !== 'script' ? FIELDS[r.what].unit : '';
      return <div key={i} className={`rule ${ruleReady(r) ? 'on' : ''}`} role="group" aria-label={`条件 ${i + 1}`}>
        {timed && <select aria-label="周期" value={r.every} onChange={e => put(i, { ...r, every: e.target.value as ScanInterval })}>{SCAN_INTERVALS.map(k => <option key={k} value={k}>{everyName(k)}</option>)}</select>}
        <select aria-label="看什么" value={r.what === 'script' ? `script:${r.script}` : r.what} onChange={e => change(i, e.target.value)}>
          <optgroup label="行情">{(Object.keys(FIELDS) as Field[]).filter(k => !('every' in FIELDS[k])).map(k => <option key={k} value={k}>{FIELDS[k].name}</option>)}</optgroup>
          <optgroup label="指标">{(Object.keys(FIELDS) as Field[]).filter(k => 'every' in FIELDS[k]).map(k => <option key={k} value={k}>{FIELDS[k].name}</option>)}{(Object.keys(PICKS) as PickField[]).map(k => <option key={k} value={k}>{PICKS[k].name}</option>)}</optgroup>
          {(scripts.length > 0 || r.what === 'script') && <optgroup label="我的 Pine 脚本">{scripts.map(s => <option key={s.id} value={`script:${s.id}`}>{scriptName(s.source)}</option>)}{r.what === 'script' && !script && <option value={`script:${r.script}`}>{r.name}（已删除）</option>}</optgroup>}
        </select>
        {'is' in r && <select aria-label="选哪一种" value={r.is} onChange={e => put(i, { ...r, is: e.target.value })}>{Object.entries(PICKS[r.what].all).map(([k, t]) => <option key={k} value={k}>{k === 'any' ? '请选择' : t}</option>)}</select>}
        {r.what === 'script' && script && <select aria-label="看脚本的哪一样" value={r.out} onChange={e => put(i, { ...r, out: e.target.value, outName: outs.find(o => o[0] === e.target.value)?.[1] ?? '' })}><option value="" disabled>{res?.lines.length || outs.length ? '选提醒或线' : res?.error ? '脚本没有算成' : '正在读脚本'}</option>{lost && <option value={r.out}>{r.outName}</option>}{outs.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}
        {range && <><Num key={`${r.what} min`} label="最低" hint="最低" value={r.min} onSet={min => put(i, { ...r, min })} /><span className="mute">到</span><Num key={`${r.what} max`} label="最高" hint="最高" value={r.max} onSet={max => put(i, { ...r, max })} />{unit && <span className="mute">{unit}</span>}</>}
        {range && r.min !== null && r.max !== null && r.min > r.max && <span className="bad" role="alert">最低比最高还大</span>}
        {res?.error && <span className="bad" role="alert" title={res.error}>{res.error}</span>}
        <button className="b ic" aria-label={`去掉条件 ${i + 1}`} title="去掉这个条件" onClick={() => onChange(rules.filter((_, n) => n !== i))}><Icon name="close" /></button>
      </div>;
    })}
    {rules.length < MAX_RULES && <button className="b text" onClick={() => onChange([...rules, NEW])}><Icon name="plus" />再加一个</button>}
    <button className="b text" onClick={onClear}><Icon name="trash" />清空</button>
  </div>;
}
export const NEW: Rule = { what: 'rsi', every: '1d', min: null, max: null };
