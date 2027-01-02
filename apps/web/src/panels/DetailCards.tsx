import { memo, useEffect, useMemo, useState, type PointerEvent, type ReactNode } from 'react';
import { dividendOf, GRADE_LABEL, industryOf, isSpread, nextReport, lastYear, rateBars, type Candle, type Company, type Instrument } from '@om/shared';
import { getCompany } from '../lib/api.ts';
import { compact, fixed, signed } from '../lib/labels.ts';
import { seasons } from '../lib/season.ts';
import { useTerm } from '../ui/Term.tsx';
import type { Card as CardId } from '../lib/view.ts';

const Card = ({ title, children }: { title: string; children: ReactNode }) => <><h3>{title}</h3><div className="d-card">{children}</div></>;
/** key 是解释里用的词，名字会变的时候才写 */
export const Facts = ({ items }: { items: [string, string, string?][] }) => <dl>{items.map(([k, v, key]) => <Fact key={k} name={k} value={v} term={key} />)}</dl>;
function Fact({ name, value, term }: { name: string; value: string; term?: string | undefined }) { const { label, note } = useTerm(name, term); return <><div><dt>{label}</dt><dd>{value}</dd></div>{note}</>; }
const Key = ({ color, children }: { color: string; children: ReactNode }) => <span><i style={{ background: color }} />{children}</span>;

export function useCompany(id: string, want: boolean) {
  const [state, setState] = useState<{ id: string; company?: Company | null; error?: boolean }>({ id });
  useEffect(() => {
    if (!want) return; const abort = new AbortController(); let timer: number;
    const go = () => { getCompany(id, abort.signal).then(company => setState({ id, company }), () => { if (abort.signal.aborted) return; setState({ id, error: true }); timer = window.setTimeout(go, 60_000); }); };
    // 快速翻看列表时不必每个都去取
    timer = window.setTimeout(go, 400); return () => { abort.abort(); clearTimeout(timer); };
  }, [id, want]);
  return state.id === id ? state : { id };
}
/** 市值、市盈率、股息率。用合约价算，和美股原价会差一点 */
export function companyFacts(c: Company, price: number | undefined): [string, string, string?][] {
  const eps = lastYear(c, 'eps'), pay = dividendOf(c), out: [string, string, string?][] = []; if (!price) return out;
  if (c.shares) out.push(['市值', compact(c.shares * price), '市值']);
  if (eps !== undefined) out.push(['市盈率（近一年）', eps > 0 ? fixed(price / eps, 2) : '亏损', '市盈率']);
  if (pay) out.push(['股息率（近一年）', `${fixed(pay / price * 100, 2)}%`, '股息率']);
  return out;
}
const quarter = (end: string) => `${end.slice(2, 4)}年${+end.slice(5, 7)}月`;

/** 公司资料，放在最下面 */
export function About({ company: c, ticker }: { company: Company; ticker: string }) {
  const p = c.profile, items = ([['公司', c.name], ['行业', industryOf(p?.sic)], ['股票在哪上市', p?.exchange], ['总部', p?.city], ['财年结束', p?.yearEnd && `${p.yearEnd} 月`], ['股本', c.shares && `${compact(c.shares)}股`]] as [string, string | undefined][]).filter((x): x is [string, string] => !!x[1]);
  return p ? <Card title={`公司资料：${ticker}`}><Facts items={items} /></Card> : null;
}
export function CompanyCards({ company: c, price, show }: { company: Company; price: number | undefined; show: (k: CardId) => boolean }) {
  if (!(['dates', 'eps', 'dividend', 'income'] as const).some(show)) return null;
  const eps = c.quarters.filter(q => q.eps !== undefined), year = lastYear(c, 'eps'), pay = dividendOf(c), one = c.quarters.at(-1)?.dividend, coming = c.profile && nextReport(c.profile, Date.now()), told = c.profile?.reports[0], income = lastYear(c, 'income'), paid = lastYear(c, 'paid'), rate = pay && year && year > 0 ? pay / year : paid && income && income > 0 ? paid / income : undefined;
  if (!c.quarters.length) return <p className="note flush">这家公司没有能用的季度财报数据。</p>;
  const last = c.quarters.at(-1)!, margin = (q: typeof last) => q.revenue && q.income !== undefined ? `${fixed(q.income / q.revenue * 100, 1)}%` : '—', bars = c.quarters.filter(q => q.revenue !== undefined || q.income !== undefined);
  return <>
    {show('dates') && (coming || told) && <Card title="财报日期"><Facts items={[...(coming ? [['下次（按去年推算）', `${dayOf(coming)}，${Math.max(0, Math.round((Date.parse(coming) - Date.now()) / 864e5))} 天后`] as [string, string]] : []), ...(told ? [['上次发布', told] as [string, string]] : [])]} /></Card>}
    {show('eps') && eps.length > 1 && <Card title="每股收益"><Facts items={[['最近一季', `${fixed(eps.at(-1)!.eps!, 2)} 美元`], ...(year === undefined ? [] : [['近一年', `${fixed(year, 2)} 美元`] as [string, string]])]} /><Columns rows={eps.map(q => ({ name: quarter(q.end), bars: [{ v: q.eps!, color: q.eps! < 0 ? 'var(--down)' : 'var(--up)', text: fixed(q.eps!, 2) }] }))} /></Card>}
    {show('dividend') && pay !== undefined && <Card title="分红">{rate !== undefined && <div className="d-ring"><Ring value={Math.min(1, rate)} text={`${fixed(rate * 100, 1)}%`} /><p className="d-keys"><Key color="var(--up)">利润拿来分红</Key><Key color="var(--line)">留在公司</Key></p></div>}
      <Facts items={[['近一年每股分红', `${fixed(pay, 2)} 美元`], ...(one ? [['最近一季每股分红', `${fixed(one, 2)} 美元`] as [string, string], ...(price ? [['股息率（按最近一季推算）', `${fixed(one * 4 / price * 100, 2)}%`] as [string, string]] : [])] : [])]} /></Card>}
    {show('income') && bars.length > 1 && <Card title="利润表"><Columns rows={bars.map(q => ({ name: quarter(q.end), hint: `营收 ${q.revenue === undefined ? '—' : compact(q.revenue)}，净利润 ${q.income === undefined ? '—' : compact(q.income)}，净利率 ${margin(q)}`, bars: [{ v: q.revenue ?? 0, color: 'var(--cmp1)' }, { v: q.income ?? 0, color: 'var(--cmp2)' }] }))} />
      <p className="d-keys"><Key color="var(--cmp1)">营收</Key><Key color="var(--cmp2)">净利润</Key></p>
      <Facts items={[['最近一季营收', last.revenue === undefined ? '—' : compact(last.revenue)], ['最近一季净利润', last.income === undefined ? '—' : compact(last.income)], ['净利率', margin(last)]]} /></Card>}
    <p className="note flush">财报来自美国证监会，{c.filed} 提交，金额是美元。</p>
  </>;
}
/** 一季一组柱子，负数往下 */
function Columns({ rows }: { rows: { name: string; hint?: string; bars: { v: number; color: string; text?: string }[] }[] }) {
  const all = rows.flatMap(r => r.bars.map(b => b.v)), top = Math.max(0, ...all), low = Math.min(0, ...all), size = top - low || 1;
  return <div className="d-cols">{rows.map(r => <div key={r.name} title={`${r.name}${r.hint ? `\n${r.hint}` : ''}`}><div className="d-bars">
    <u style={{ top: `${top / size * 100}%` }} />{r.bars.map((b, i) => <i key={i} style={{ top: `${(top - Math.max(b.v, 0)) / size * 100}%`, height: `${Math.max(Math.abs(b.v) / size * 100, 1)}%`, background: b.color, left: `${(i + 0.5) / r.bars.length * 60 + 20}%` }}>{b.text && <b>{b.text}</b>}</i>)}
  </div><small>{r.name}</small></div>)}</div>;
}
function Ring({ value, text }: { value: number; text: string }) {
  const r = 38, len = 2 * Math.PI * r;
  return <svg viewBox="0 0 100 100" role="img" aria-label={`分红占利润 ${text}`}><circle cx="50" cy="50" r={r} style={{ stroke: 'var(--line)' }} /><circle cx="50" cy="50" r={r} style={{ stroke: 'var(--up)' }} strokeDasharray={`${len * value} ${len}`} transform="rotate(-90 50 50)" /><text x="50" y="51">{text}</text></svg>;
}

const dayOf = (t: number | string) => { const d = new Date(t); return `${d.getUTCMonth() + 1} 月 ${d.getUTCDate()} 日`; };
const LINES = ['var(--cmp1)', 'var(--cmp2)', 'var(--cmp3)'], W = 320, H = 150;
export const Seasonals = memo(function Seasonals({ bars, instrument: i }: { bars: Candle[]; instrument: Instrument }) {
  const list = useMemo(() => isSpread(i.id) ? [] : seasons(bars), [bars, i.id]), [at, setAt] = useState<number | null>(null);
  if (!list.length) return null;
  const all = list.flatMap(s => s.points.map(p => p.pct)), top = Math.max(...all), low = Math.min(...all), gap = (top - low || 1) * 0.06, y = (v: number) => (top + gap - v) / (top - low + gap * 2) * H;
  const near = (s: (typeof list)[number]) => at === null ? s.points.at(-1)! : at > s.points.at(-1)!.x + 0.01 || at < s.points[0]!.x - 0.01 ? undefined : s.points.reduce((a, b) => Math.abs(b.x - at) < Math.abs(a.x - at) ? b : a);
  const move = (e: PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))); };
  const day = at === null ? '' : ((d: Date) => `${d.getUTCMonth() + 1} 月 ${d.getUTCDate()} 日，`)(new Date(Date.UTC(2023, 0, 1 + Math.min(364, Math.round(at * 365)))));
  return <Card title="季节走势">
    <div className="d-season" onPointerMove={move} onPointerLeave={() => setAt(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`从年初算起的涨跌：${list.map(s => `${s.year} 年 ${signed(s.points.at(-1)!.pct)}%`).join('，')}`}>
        {[0.25, 0.5, 0.75].map(x => <line key={x} x1={x * W} x2={x * W} y1="0" y2={H} strokeDasharray="3 4" />)}<line x1="0" x2={W} y1={y(0)} y2={y(0)} className="zero" />
        {list.map((s, n) => <polyline key={s.year} points={s.points.map(p => `${(p.x * W).toFixed(1)},${y(p.pct).toFixed(1)}`).join(' ')} style={{ stroke: LINES[n], strokeWidth: n ? 1.2 : 2.4 }} />).reverse()}
        {at !== null && <line x1={at * W} x2={at * W} y1="0" y2={H} className="zero" />}
      </svg>
      <div className="d-months">{['1 月', '4 月', '7 月', '10 月'].map(m => <small key={m}>{m}</small>)}</div>
    </div>
    <p className="d-keys">{list.map((s, n) => { const p = near(s); return <Key key={s.year} color={LINES[n]!}>{s.year}　{p ? `${signed(p.pct, 1)}%` : '—'}</Key>; })}</p>
    <p className="note flush">{day}从每年年初算起的涨跌。{list.map(s => s.from && `${s.year} 年从 ${dayOf(s.from)}合约上市算起。`)}{list.length < 3 && '更早没有数据。'}</p>
  </Card>;
});

export const Technicals = memo(function Technicals({ bars }: { bars: Candle[] }) {
  const r = useMemo(() => rateBars(bars), [bars]); if (!r) return null;
  const arc = (n: number) => { const p = (d: number) => { const a = Math.PI * (1 - d); return `${(100 + 80 * Math.cos(a)).toFixed(1)} ${(92 - 80 * Math.sin(a)).toFixed(1)}`; }; return `M${p(n / 5 + 0.012)}A80 80 0 0 1 ${p((n + 1) / 5 - 0.012)}`; };
  // 指针停在对应那一段的中间，和文字一致
  const turn = r.all.grade * 36, colors = ['var(--down)', 'color-mix(in srgb,var(--down) 60%,var(--panel))', 'var(--mute)', 'color-mix(in srgb,var(--up) 60%,var(--panel))', 'var(--up)'];
  const count = (x: { up: number; flat: number; down: number }) => `${x.up} 多　${x.flat} 中　${x.down} 空`;
  return <Card title="技术评级（日线）">
    <svg className="d-gauge" viewBox="0 0 200 100" role="img" aria-label={GRADE_LABEL[r.all.grade]}>{colors.map((c, n) => <path key={n} d={arc(n)} style={{ stroke: c }} />)}<path className="needle" d="M96 92L100 34L104 92A4 4 0 0 1 96 92Z" transform={`rotate(${turn} 100 92)`} /></svg>
    <p className="d-grade">{GRADE_LABEL[r.all.grade]}</p>
    <Facts items={[[`均线：${GRADE_LABEL[r.averages.grade]}`, count(r.averages), '均线'], [`震荡指标：${GRADE_LABEL[r.swings.grade]}`, count(r.swings), '震荡指标']]} />
    <p className="note flush">按常见指标投票统计，不是买卖建议。</p>
  </Card>;
});
