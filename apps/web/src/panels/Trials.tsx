import { useEffect, useMemo, useRef, useState } from 'react';
import type { Script } from '@om/shared';
import { fixed, signed, tone } from '../lib/labels.ts';
import { spawnWorker, type RunState, type ScriptEngine } from '../pine/engine.ts';
import { explain } from '../pine/messages.ts';
import type { Input, Score } from '../pine/result.ts';
import { canTry, gridOf, isNumber, MAX_TRIALS, rangeOf, runTrials, valuesOf, type Range, type Value } from '../pine/trial.ts';
import { Icon } from '../ui/Icon.tsx';

type Key = 'percent' | 'drawdown' | 'factor' | 'rate' | 'trades' | 'late';
const COLUMNS: [Key, string, string][] = [['percent', '净利润', '已经平仓的，占本金百分之几'], ['drawdown', '最大回撤', '资金从最高点最多跌掉百分之几，越小越好'], ['factor', '盈亏比', '总盈利除以总亏损'], ['rate', '胜率', '赚钱的占几成'], ['trades', '笔数', '已经平仓的笔数。太少的话结果靠运气'], ['late', '最近三成', '只看最后三成的时间，资金变化占本金百分之几。整段很好、这里很差的，多半只适合过去']];
interface Row { set: Record<string, Value>; score?: Score; error?: string }
const show = (i: Input, v: Value) => typeof v === 'boolean' ? v ? '开' : '关' : i.options ? i.names?.[(i.options as Value[]).indexOf(v)] ?? String(v) : String(v);
const span = (ms: number) => ms < 60_000 ? `${Math.max(1, Math.ceil(ms / 1000))} 秒` : `${Math.ceil(ms / 60_000)} 分钟`;

/** 自动试多组参数，列出来比较。只在这里算，不改图上的策略，点“用这组”才换 */
export function Trials({ engine, script, run, hidden }: { engine: ScriptEngine; script: Script; run: RunState; hidden: boolean }) {
  const inputs = run.inputs.filter(canTry), now = (i: Input) => (script.inputs[i.key] ?? i.defval) as Value;
  const [on, setOn] = useState<Record<string, Range | (string | number | boolean)[]>>({}), [rows, setRows] = useState<Row[]>([]), [used, setUsed] = useState<Input[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState(''), [sort, setSort] = useState<{ key: Key; down: boolean }>({ key: 'percent', down: true }), stop = useRef<() => void>(undefined), began = useRef(0);
  useEffect(() => () => stop.current?.(), []);
  const picked = inputs.filter(i => on[i.key]), axes = picked.map(i => { const v = on[i.key]!; return { i, values: Array.isArray(v) ? v.length ? v : `“${i.title || i.key}”至少选一个` : valuesOf(i, v) }; }), wrong = axes.find(a => typeof a.values === 'string')?.values as string | undefined, count = wrong || !axes.length ? 0 : axes.reduce((n, a) => n * a.values.length, 1), over = count > MAX_TRIALS;
  const start = () => {
    const job = engine.trial(script.id); if (!job) return setError('K 线还没有准备好，等图上的回测算完再试');
    const sets = gridOf(axes.map(a => ({ key: a.i.key, values: a.values as Value[] }))), all: Row[] = sets.map(set => ({ set })); setError(''); setUsed(picked); setRows(all); setBusy(true); began.current = Date.now(); let timer = 0;
    const tell = () => { timer = 0; setRows([...all]); };
    const end = runTrials(job, sets.map(s => ({ ...script.inputs, ...s })), spawnWorker, { done: (i, r) => { all[i] = { set: sets[i]!, ...(r.score && { score: r.score }), ...(r.error && { error: explain(r.error).text }) }; timer ||= window.setTimeout(tell, 200); }, end: () => { clearTimeout(timer); tell(); setBusy(false); } });
    stop.current = () => { end(); clearTimeout(timer); };
  };
  const halt = () => { stop.current?.(); setBusy(false); setRows(r => r.filter(x => x.score || x.error)); };
  const ready = rows.filter(r => r.score || r.error).length, failed = rows.filter(r => r.error), sorted = useMemo(() => rows.filter(r => r.score).sort((a, b) => { const x = a.score![sort.key], y = b.score![sort.key]; return x === undefined || y === undefined ? +(x === undefined) - +(y === undefined) : (x - y) * (sort.down ? -1 : 1); }), [rows, sort]);
  const same = (set: Row['set']) => used.every(i => set[i.key] === now(i)), left = busy && ready ? (Date.now() - began.current) / ready * (rows.length - ready) : 0;
  const use = (set: Row['set']) => { const next = { ...script.inputs }; for (const i of used) { if (set[i.key] === i.defval) delete next[i.key]; else next[i.key] = set[i.key]!; } const no = engine.put({ ...script, inputs: next }); setError(no); };
  const cell = (k: Key, s: Score) => { const v = s[k]; return v === undefined ? <span className="mute">{k === 'factor' && s.trades ? '没有亏损' : '无'}</span> : k === 'percent' || k === 'late' ? `${signed(v)}%` : k === 'factor' ? fixed(v, 2) : k === 'trades' ? v : `${fixed(v, k === 'rate' ? 1 : 2)}%`; };
  return <div className="trials" hidden={hidden}>
    {!inputs.length ? <p className="note">这个策略没有能自动试的参数。数字、开关和下拉的参数才能试。</p> : <>
      <fieldset disabled={busy}><legend>勾选要试的参数</legend>{inputs.map(i => { const v = on[i.key], name = i.title || i.key, put = (r: Range | Value[] | undefined) => setOn(o => { const { [i.key]: _, ...rest } = o; return r ? { ...rest, [i.key]: r } : rest; }), all: Value[] = i.options ? [...i.options] : [true, false]; return <div key={i.key} className="axis">
        <label><input type="checkbox" checked={!!v} onChange={e => put(!e.target.checked ? undefined : isNumber(i) ? rangeOf(i, Number(now(i)) || 0) : all)} /><span title={i.tooltip || undefined}>{name}</span></label>
        {!v ? <span className="mute">现在是 {show(i, now(i))}</span> : Array.isArray(v) ? <span className="picks">{all.map(x => <label key={String(x)}><input type="checkbox" checked={v.includes(x)} onChange={e => put(all.filter(y => y === x ? e.target.checked : v.includes(y)))} />{show(i, x)}</label>)}</span>
          : <span className="range">{([['from', '从'], ['to', '到'], ['step', '每次加']] as const).map(([k, t]) => <label key={k}>{t}<input type="number" step="any" aria-label={`${name}${t}`} value={v[k]} onChange={e => put({ ...v, [k]: e.target.value })} /></label>)}</span>}
      </div>; })}</fieldset>
      <div className="trun">{busy ? <button className="b" onClick={halt}><Icon name="close" />停止</button> : <button className="primary" disabled={!count || over} onClick={start}>{count && !over ? `开始试 ${count} 组` : '开始试'}</button>}
        <span role="status" className={wrong || over || error ? 'bad' : 'mute'}>{busy ? `已经试了 ${ready} / ${rows.length} 组${ready > 2 ? `，大约还要 ${span(left)}` : ''}` : wrong ?? (over ? `现在有 ${count.toLocaleString('en-US')} 组，一次最多 ${MAX_TRIALS} 组。少勾一个参数，或者把每次加的数改大些` : error || (!picked.length ? '至少勾一个' : rows.length ? '' : '每组都用同样的历史 K 线完整回测一遍'))}</span></div>
      {busy && <progress max={rows.length} value={ready} aria-label="进度" />}
      {sorted.length > 0 && <>
        <table className="deals"><thead><tr>{used.map(i => <th key={i.key}>{i.title || i.key}</th>)}{COLUMNS.map(([k, name, tip]) => <th key={k} title={tip} aria-sort={sort.key === k ? sort.down ? 'descending' : 'ascending' : undefined}><button onClick={() => setSort(s => ({ key: k, down: s.key === k ? !s.down : k !== 'drawdown' }))}>{name}{sort.key === k && <Icon name={sort.down ? 'down' : 'up'} />}</button></th>)}<th /></tr></thead>
          <tbody>{sorted.map(r => <tr key={used.map(i => String(r.set[i.key])).join('|')} className={same(r.set) ? 'on' : ''}>{used.map(i => <td key={i.key}>{show(i, r.set[i.key]!)}</td>)}{COLUMNS.map(([k]) => <td key={k} className={k === 'percent' || k === 'late' ? tone(r.score![k] ?? 0) : ''}>{cell(k, r.score!)}</td>)}<td>{same(r.set) ? <span className="mute">正在用</span> : <button className="b text" onClick={() => use(r.set)}>用这组</button>}</td></tr>)}</tbody></table>
        <p className="note">排第一的只是过去最好的，换一段时间往往没这么好。更可靠的是：旁边几组参数也不错、“最近三成”也赚钱、笔数不太少。</p>
      </>}
      {!busy && failed.length > 0 && <p className="note bad">{failed.length} 组没有算出来：{failed[0]!.error}</p>}
    </>}
  </div>;
}
