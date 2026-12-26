import { Menu } from './Menu.tsx';

/** 颜色可以是色值，也可以是 -- 开头的主题色名 */
export const cssColor = (c: string) => c.startsWith('--') ? `var(${c})` : c;

const COLORS: [string | null, string][] = [[null, '默认'], ['#e5605c', '红'], ['#d9923f', '橙'], ['#35b58a', '绿'], ['#4f9fc0', '青'], ['#6f8fd0', '蓝'], ['#c07f9a', '粉'], ['#9aa0a2', '灰']];

export const Swatches = ({ value, own, onPick }: { value: string | null; own: string; onPick: (color: string | null) => void }) => <div className="swatches">{COLORS.map(([c, name]) =>
  <button key={name} type="button" aria-label={name} title={name} aria-pressed={c === value} className={c === value ? 'on' : ''} onClick={() => onPick(c)}><i className="swatch" style={{ background: cssColor(c ?? own) }} /></button>)}</div>;

/** own 是“默认”对应的颜色 */
export function ColorMenu({ label = '颜色', value, own, letter = false, onPick }: { label?: string; /** 改的是文字的颜色，画成一个字 */ letter?: boolean; value: string | null; own: string; onPick: (color: string | null) => void }) {
  return <Menu label={label} width={164} className="ic" trigger={letter ? <b className="inkpick" style={{ borderColor: cssColor(value ?? own) }}>A</b> : <i className="swatch" style={{ background: cssColor(value ?? own) }} />}>{close => <Swatches value={value} own={own} onPick={c => { onPick(c); close(); }} />}</Menu>;
}
