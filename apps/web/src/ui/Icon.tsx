import { useRef, useState } from 'react';
import { capCoin, pairOf } from '@om/shared';
import { drawn, type ToolIcon as ToolIconName } from './toolIcons.ts';

const PATHS = {
  coords: 'M3.500 2.500v12h12M6.500 11.500 14 5M6.500 10a1.500 1.500 0 1 0 .01 0M14 3.500a1.500 1.500 0 1 0 .01 0',
  search: 'M8 3a5 5 0 1 0 0 10A5 5 0 0 0 8 3M12 12l4 4',
  down: 'm6 8 3 3 3-3',
  up: 'm6 10 3-3 3 3',
  totop: 'M4 3.500h10M9 15V6.500M5.500 10 9 6.500l3.500 3.500',
  tobottom: 'M4 14.500h10M9 3v8.500M5.500 8 9 11.500 12.500 8',
  fold: 'm4.500 11 4.500-4 4.500 4',
  unfold: 'm4.500 7 4.500 4 4.500-4',
  memo: 'M3.500 2.500h11v13h-11zM6 6h6M6 9h6M6 12h3.500',
  moveto: 'M2.500 4h5l1.500 2h6.500v8.500h-13zM7 10.200h5M10 8l2.200 2.200L10 12.400',
  importfile: 'M9 2.500v8M6 7.500l3 3 3-3M3 11v4h12v-4',
  exportfile: 'M9 10.500v-8M6 5.500l3-3 3 3M3 11v4h12v-4',
  style: 'M4 3h10v4H4zM14 5h1.500v3.500H9V11M7.700 11h2.600v4.500H7.700z',
  wave: 'M2 11.500c2.200-7 4.200-7 7-2.500s4.800 4.500 7-2.500',
  newgroup: 'M9.500 14.500h-7V4h5l1.500 2h6.500v3.500M13 10.500v5M10.500 13h5',
  order: 'M5.500 15V3.500M3 6l2.500-2.500L8 6M12.500 3v11.500M10 12l2.500 2.500L15 12',
  manage: 'M3 5h6M12 5h3M3 9h2M8 9h7M3 13h7M13 13h2M9 3.500h3v3H9zM5 7.500h3v3H5zM10 11.500h3v3h-3z',
  group: 'M2.500 4h5l1.500 2h6.500v8.500h-13z',
  ungroup: 'M2.500 4h5l1.500 2h6.500v8.500h-13zM6.500 10.200h5',
  above: 'M9 14V6M6 9l3-3 3 3M3 3h12',
  below: 'M9 4v8M6 9l3 3 3-3M3 15h12',
  paste: 'M6.500 4H4v12h10V4h-2.500M6.500 2.500h5v3h-5zM6.500 9h5M6.500 12h5',
  grow: 'M10.500 3H15v4.500M15 3l-5 5M7.500 15H3v-4.500M3 15l5-5',
  shrink: 'M14.500 7.500H10.500V3.500M10.500 7.500L15 3M3.500 10.500h4v4M7.500 10.500L3 15',
  join: 'M3 3h12v7H3zM3 15h12M9 14.500V7M6.500 9.500 9 7l2.500 2.500',
  part: 'M3 3h12v4H3zM3 15h12M9 6v6.500M6.500 10 9 12.500l2.500-2.500',
  higher: 'M9 14V4M5.500 7.500 9 4l3.500 3.500',
  lower: 'M9 4v10M5.500 10.500 9 14l3.500-3.500',
  allcharts: 'M3 3h5v5H3zM10 3h5v5h-5zM3 10h5v5H3zM12.500 10v5M10 12.500h5',
  picks: 'M3 3.500h4v4H3zM3 10.500h4v4H3zM10 5.500h5.500M10 12.500h5.500M4 5.500l.8.8L6.300 4.700',
  link: 'M7.500 10.500a3 3 0 0 0 4.200 0l2.500-2.500a3 3 0 0 0-4.200-4.200L9 4.800M10.500 7.500a3 3 0 0 0-4.200 0L3.800 10A3 3 0 0 0 8 14.200l1-1',
  right: 'm8 6 3 3-3 3',
  photo: 'M3 4h12v10H3zM3 12l3.500-3.500 2.500 2.500 2-2 4 4M11.500 7h.010',
  swap: 'M6 15V4M3 7l3-3 3 3M12 3v11M9 11l3 3 3-3',
  plus: 'M9 3v12M3 9h12',
  pluscircle: 'M9 2.500a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13M9 6v6M6 9h6',
  section: 'M3 4h12M3 14h7M13 11v6M10 14h6M3 9h12',
  close: 'm5 5 8 8M13 5l-8 8',
  edit: 'M3 15l1-4 8-8 3 3-8 8zM10 5l3 3',
  settings: 'M3 5h6M13 5h2M3 13h2M9 13h6M11 3v4M7 11v4',
  list: 'M3 4h12M3 9h12M3 14h12',
  footprint: 'M9 2.500v13M9 4H6.500M9 7H3M9 10H5M9 13H7.500M9 4h3M9 7h2M9 10h6M9 13h2.500',
  tpo: 'M3 2.500h4v3.250H3zM3 5.750h8V9H3zM7 5.750V9M3 9h12v3.250H3zM7 9v3.250M11 9v3.250M3 12.250h4v3.250H3z',
  table: 'M2.500 3.500h13v11h-13zM2.500 7.200h13M2.500 10.900h13M7 3.500v11',
  check: 'm4 9.500 3.500 3.500L14 5.500',
  blank: '',
  gear: 'M6 2.500h6l3.700 6.500-3.700 6.500H6L2.300 9zM9 11.300a2.300 2.300 0 1 0 0-4.600 2.300 2.300 0 0 0 0 4.600',
  braces: 'M7 3C5 3 5.300 4.500 5.300 6S4.800 9 3 9c1.800 0 2.300 1.500 2.300 3S5 15 7 15M11 3c2 0 1.700 1.500 1.700 3S13.200 9 15 9c-1.800 0-2.300 1.500-2.300 3s.300 3-1.700 3',
  dots: 'M3.500 9h1M8.500 9h1M13.500 9h1',
  layers: 'M9 2.500l7 3.800-7 3.800-7-3.800zM2 9.300l7 3.800 7-3.800M2 12.300l7 3.800 7-3.800',
  details: 'M3 3h12v12H3zM6 7h6M6 11h3',
  candle_solid: 'M5 2v3M5 12v4M13 1v3M13 10v4M3 5h4v7H3zM11 4h4v6h-4z',
  candle_stroke: 'M5 2v3M5 12v4M13 1v3M13 10v4M3 5h4v7H3zM11 4h4v6h-4z',
  heikin: 'M4 9v3M4 15v2M9 6v2M9 13v2M14 1v2M14 9v2M2.500 12h3v3h-3zM7.500 8h3v5h-3zM12.500 3h3v6h-3z',
  ohlc: 'M5 3v12M2 12h3M5 6h3M13 2v11M10 5h3M13 10h3',
  area: 'M2 12l4-5 4 3 6-7v12H2z',
  volume: 'M4 2v3M4 11v4M3 5h2v6H3zM12 2v2M12 12v3M8 4h8v8H8z',
  line: 'M2 13l4-6 4 3 6-7',
  markers: 'M2.500 13l4-6 4 3 5-6M2.500 13.800a.8.8 0 1 0 0-1.600.8.8 0 0 0 0 1.600M6.500 7.800a.8.8 0 1 0 0-1.600.8.8 0 0 0 0 1.600M10.500 10.800a.8.8 0 1 0 0-1.600.8.8 0 0 0 0 1.600M15.500 4.800a.8.8 0 1 0 0-1.600.8.8 0 0 0 0 1.600',
  stairs: 'M2 13h4V8h4v2.500h3V4h3',
  hlc: 'M2 8l4-4 4 2 6-4M2 11l4-3 4 2 6-4M2 15l4-3 4 1.500 6-4',
  baseline: 'M2 9.500h1.500M5.500 9.500H7M9 9.500h1.500M12.500 9.500H14M2 13l3.500-7 4 7L16 4',
  columns: 'M3 15.500V10h2.500v5.500zM7.750 15.500V6h2.500v9.500zM12.500 15.500V3H15v12.500z',
  highlow: 'M3 13V7h2.500v6zM7.750 11V4h2.500v7zM12.500 15V6H15v9z',
  renko: 'M2.500 10.500h4v4h-4zM6.500 6.500h4v4h-4zM10.500 2.500h4v4h-4z',
  linebreak: 'M2.500 10h3v5h-3zM5.500 6h3v4h-3zM8.500 2.500h3V6h-3zM11.500 6h3v6h-3z',
  range: 'M2.500 9h3v6h-3zM7.500 5h3v6h-3zM12.500 2.500h3v6h-3z',
  kagi: 'M3 6v8h4V4h4v7h4V3',
  points: 'M3 8.500l4 4M7 8.500l-4 4M3 3l4 4M7 3 3 7M13 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4M13 12.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
  vlock: 'M6 2.500v13M10 9.500h5.500v5H10zM11.250 9.500V8a1.500 1.500 0 0 1 3 0v1.500',
  axisleft: 'M2.500 3.500h13v11h-13zM7 3.500v11M4 7h1.500M4 11h1.500',
  scale_index: 'M4 2v14h12M4 9h2M8 9h2M12 9h2M5 12l4-5 3 2 4-5',
  replay: 'M8.500 4.500 3 9l5.500 4.500zM15 4.500 9.500 9l5.500 4.500z',
  step: 'M4 4 11 9l-7 5zM14 4v10', stepback: 'M14 4 7 9l7 5zM4 4v10',
  keys: 'M2.500 5h13v8.500h-13zM5 8h.01M7.700 8h.01M10.400 8h.01M13 8h.01M6 11h6',
  filter: 'M2.500 4h13l-5 6v4.500l-3-1.500v-3z',
  bookmark: 'M5 2.500h8v13l-4-3-4 3z',
  star: 'M9 2.500l2 4.200 4.500.600-3.300 3.200.800 4.500L9 12.800 5 15l.800-4.500L2.500 7.300 7 6.700z',
  grip: 'M7 4.500h.01M11 4.500h.01M7 9h.01M11 9h.01M7 13.500h.01M11 13.500h.01',
  pen: 'M3 15l1-4 8-8 3 3-8 8zM10.500 4.500l3 3',
  more: 'M7 5l4 4-4 4',
  eye: 'M1.500 9S4 4 9 4s7.500 5 7.500 5S14 14 9 14 1.500 9 1.500 9M9 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
  eyeoff: 'M1.500 9S4 4 9 4s7.500 5 7.500 5S14 14 9 14 1.500 9 1.500 9M3 15L15 3',
  undo: 'M6 3L3 6l3 3M3 6h7a4 4 0 0 1 0 8H7',
  redo: 'M12 3l3 3-3 3M15 6H8a4 4 0 0 0 0 8h3',
  trash: 'M3 5h12M7 5V3h4v2M5 5l.700 10h6.600L13 5M8 8v4M10 8v4',
  trade: 'M6 15V4M3 7l3-3 3 3M12 3v11M9 11l3 3 3-3', home: 'M3 8.500 9 3l6 5.500V15h-4v-4H7v4H3z',
  head: 'M4 3.500v11M14 3.500v11M4 9h10', bold: 'M5.500 3.500h4a2.700 2.700 0 0 1 0 5.400h-4zM5.500 8.900h4.700a2.800 2.800 0 0 1 0 5.600H5.500z', ital: 'M7.500 3.500h5M5.500 14.500h5M10.500 3.500l-3 11', nums: 'M7.500 4.500H15M7.500 9H15M7.500 13.500H15M3 3.500l1-.500v3.500M3 11.500h1.500L3 14.500h1.800',
  lock: 'M4 8h10v7H4zM6 8V5.500a3 3 0 0 1 6 0V8M9 10.500v2',
  unlock: 'M4 8h10v7H4zM6 8V5.500a3 3 0 0 1 5.800-1M9 10.500v2',
  copy: 'M6.500 6.500H15V15H6.500zM11.500 6.500V3H3v8.500h3.500',
  eraser: 'M6.500 15l-4-4 8-8 5 5-7 7zM6 7.500l5 5M6.500 15H16',
  pin: 'M6 2.500h6M7 2.500v5L4.500 10.500h9L11 7.500v-5M9 10.500v5',
  keep: 'M2.500 12.500l1-3.500 6-6L12 5.500l-6 6zM13 10.500v5M10.500 13h5',
  code: 'M6 5L2 9l4 4M12 5l4 4-4 4M10.500 3.500l-3 11',
  indicator: 'M2 15.500h14M2.500 11.500l3.500-5 3 3.500 3-7 3.500 5',
  chart: 'M2.500 15.500h13M3 12l3.500-4 3 2.500L15 4',
  book: 'M9 2.500v13M9 4.500H3M9 8H5.500M9 10h6M9 13.500h3.500',
  left: 'm10 6-3 3 3 3', farback: 'm9 5-4 4 4 4M13.500 5l-4 4 4 4',
  minus: 'M3 9h12',
  reset: 'M4 9a5 5 0 1 0 1.700-3.750M4 3.500V6.500h3',
  full: 'M3 7V3h4M11 3h4v4M15 11v4h-4M7 15H3v-4',
  moon: 'M14.500 11A6.500 6.500 0 0 1 7 3.500a6.200 6.200 0 1 0 7.500 7.500z',
  rail: 'M3 3h12v12H3zM6.500 3v12',
  quit: 'M8 3H3.500v12H8M7 9h8.500M12.500 6l3 3-3 3',
  axes: 'M4 2.500v11.500h11.500M2.500 4 4 2.500 5.500 4M14 12.500l1.500 1.500-1.500 1.500',
  tagline: 'M2.500 9h6M8.500 9l2.500-3h4.500v6H11z',
  flow: 'M3 3h5v3H3zM3 7.500h8v3H3zM3 12h6v3H3z',
  speaker: 'M3 7v4h2.500L9 14V4L5.500 7zM11.500 6.500a3.500 3.500 0 0 1 0 5M13.500 4.500a6.300 6.300 0 0 1 0 9',
  monitor: 'M2.500 3.500h13v9h-13zM6.500 15.500h5M9 12.500v3',
  globe: 'M9 1.750a7.250 7.250 0 1 0 0 14.500a7.250 7.250 0 1 0 0-14.500M1.750 9h14.500M9 1.750c2.200 2 3.200 4.500 3.200 7.250S11.200 14.250 9 16.250M9 1.750C6.800 3.750 5.800 6.250 5.800 9S6.800 14.250 9 16.250',
  browser: 'M2.500 4h13v10.500h-13zM2.500 7.500h13M4.800 5.750h.010M6.800 5.750h.010',
  bell: 'M4.500 12.500V8a4.500 4.500 0 0 1 9 0v4.500l1.500 1.500H3zM7.500 16h3',
  play: 'M6 4l8 5-8 5z',
  pause: 'M6.500 4v10M11.500 4v10',
  dash: 'M2 9h3M7.500 9h3M13 9h3',
  latest: 'M3 9h9M8.500 5l4 4-4 4M15.500 4v10',
  calendar: 'M2.500 4h13v11.500h-13zM2.500 7.500h13M6 2v3.500M12 2v3.500M8 11.500h2',
  camera: 'M2 5.500h3.500L7 3.500h4l1.500 2H16v9H2zM9 12.500a2.750 2.750 0 1 0 0-5.500 2.750 2.750 0 0 0 0 5.500',
  update: 'M14.500 9a5.500 5.500 0 1 1-1.600-3.900M14.500 2.500v3h-3',
  disk: 'M3 4.500c0-1.200 2.700-2 6-2s6 .8 6 2-2.700 2-6 2-6-.8-6-2M3 4.500v9c0 1.200 2.700 2 6 2s6-.8 6-2v-9M3 9c0 1.200 2.700 2 6 2s6-.8 6-2',
  save: 'M9 2.500v8.500M5.500 7.500 9 11l3.500-3.500M3 12.500v3h12v-3',
  compare: 'M2 13.500c3 0 3.500-7 7-7s4 4 7 1M2 7c3 0 4 6 7 6s4-9 7-9',
  scale_normal: 'M4 2v14h12M4 13L15 4',
  scale_log: 'M4 2v14h12M4 14C5 8 8 5 15 4',
  scale_percent: 'M14 4L4 14M5 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4M13 15a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
  folder: 'M2 14.500V4h5l1.500 2H16v8.500z',
  signal: 'M2.500 7.500a9.200 9.200 0 0 1 13 0M5 10.200a5.700 5.700 0 0 1 8 0M7.400 12.700a2.300 2.300 0 0 1 3.200 0M9 15v.200',
  flip: 'M6 15V3M3 6l3-3 3 3M12 3v12M9 12l3 3 3-3',
  fit: 'M9 2v5M6.500 4.500L9 2l2.500 2.500M9 16v-5M6.500 13.500L9 16l2.500-2.500M3 9h12',
} as const;
export type IconName = keyof typeof PATHS | ToolIconName;
/** 界面上的小图标。这里没有的名字，用画图工具的那一套 */
export const Icon = ({ name }: { name: IconName }) => name in PATHS ? <svg viewBox="0 0 18 18" aria-hidden="true" className={name === 'candle_solid' ? 'solid' : undefined}><path d={PATHS[name as keyof typeof PATHS]} /></svg> : <ToolIcon name={name as ToolIconName} />;
/** 画图工具的图标，画法见 toolIcons.ts */
export function ToolIcon({ name }: { name: ToolIconName }) {
  const i = drawn(name);
  return <svg viewBox="0 0 28 28" aria-hidden="true" className="drawn">{i.tint && <path className="tint" d={i.tint} />}{i.soft && <path className="soft" d={i.soft} />}{i.dash && <path className="dash" d={i.dash} />}{i.main && <path d={i.main} />}{i.dots && <path d={i.dots} />}{i.solid && <path className="solid" d={i.solid} />}{i.label && <text x="3" y="10.5">{i.label}</text>}</svg>;
}

const STAR = 'M9 2.500l2 4.200 4.500.600-3.300 3.200.800 4.500L9 12.800 5 15l.800-4.500L2.500 7.300 7 6.700z';
export const Star = ({ on, label, hint = ['显示在顶栏', '从顶栏移除'], onClick }: { on: boolean; label: string; hint?: [add: string, remove: string]; onClick: () => void }) =>
  <button className={`star ${on ? 'on' : ''}`} aria-pressed={on} aria-label={`${hint[+on]} ${label}`} title={hint[+on]} onClick={onClick}><svg viewBox="0 0 18 18"><path d={STAR} /></svg></button>;

/** 没有品牌图标的授权，统一用首字母 */
/** 公司或币种的图标。没有图标或者还没取到时显示首字母 */
/** 比值和价差把前两个的图标叠在一起 */
export function Badge({ code, id }: { code: string; id?: string }) {
  const coin = id ? capCoin(id) : undefined; if (coin) return <OneBadge {...coin} />;
  const pair = id ? pairOf(id) : undefined; if (pair) { const { legs } = pair, [a, b] = code.split(/[-+*/()]+/).filter(x => x && !/^[\d.]+$/.test(x)); if (!legs[1]) return <OneBadge code={a || '÷'} id={legs[0]} />; return <i className="badge pair" aria-hidden="true"><OneBadge code={a || '÷'} id={legs[0]} /><OneBadge code={b || '÷'} id={legs[1]} /></i>; }
  return <OneBadge code={code} {...(id && { id })} />;
}
function OneBadge({ code, id }: { code: string; id?: string }) {
  const [state, setState] = useState<{ id: string | undefined; ok: boolean | null }>({ id, ok: null }), ok = state.id === id ? state.ok : null, again = useRef(false);
  return <i className={`badge ${ok ? 'logo' : ''}`} aria-hidden="true">{!ok && code[0]}
    {id && ok !== false && <img key={id} src={`/api/icon?symbol=${encodeURIComponent(id)}`} alt="" loading="lazy" draggable={false} onLoad={() => setState({ id, ok: true })} onError={() => { setState({ id, ok: false }); /* 断网时没取到，过一会儿再取一次 */ if (!again.current) { again.current = true; setTimeout(() => setState(s => s.id === id && s.ok === false ? { id, ok: null } : s), 30_000); } }} />}</i>;
}
