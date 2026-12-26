/** 用户的 Pine 脚本。inputs 只存改过的参数，键是脚本里的变量名 */
export interface Script { id: string; source: string; on: boolean; hidden: boolean; inputs: Record<string, string | number | boolean>; /** 用户给每条线改的样子，键是线在脚本里的名称。方框、文字这类按种类一起改，键是 ~ 开头的种类名；单独改的某一个，后面再加上它在哪里 */ looks?: Record<string, PlotLook> }
/** 只存改过的几样 */
export interface PlotLook { off?: true; color?: string; width?: number; dash?: 'solid' | 'dashed' | 'dotted'; /** 文字的颜色和大小 */ ink?: string; size?: TextSize }
export const TEXT_SIZES = { tiny: '很小', small: '小', normal: '普通', large: '大', huge: '很大' } as const;
export type TextSize = keyof typeof TEXT_SIZES;
const isHex = (v: unknown) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

export const MAX_SCRIPTS = 100, MAX_SOURCE = 400_000;

const isLook = (v: unknown): v is PlotLook => {
  const l = v as PlotLook; return !!l && typeof l === 'object' && !Array.isArray(l) && Object.keys(l).every(k => ['off', 'color', 'width', 'dash', 'ink', 'size'].includes(k)) && (l.off === undefined || l.off === true)
    && [l.color, l.ink].every(c => c === undefined || isHex(c)) && (l.size === undefined || Object.hasOwn(TEXT_SIZES, l.size)) && (l.width === undefined || [1, 2, 3, 4].includes(l.width)) && (l.dash === undefined || ['solid', 'dashed', 'dotted'].includes(l.dash));
};
export function isScript(v: unknown): v is Script {
  const s = v as Script;
  return !!s && typeof s === 'object' && typeof s.id === 'string' && /^[\w-]{1,64}$/.test(s.id)
    && typeof s.source === 'string' && s.source.length <= MAX_SOURCE && typeof s.on === 'boolean' && typeof s.hidden === 'boolean'
    && !!s.inputs && typeof s.inputs === 'object' && !Array.isArray(s.inputs) && Object.keys(s.inputs).length <= 500
    && Object.values(s.inputs).every(x => typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x)) || (typeof x === 'string' && x.length <= 10_000))
    && (s.looks === undefined || !!s.looks && typeof s.looks === 'object' && !Array.isArray(s.looks) && Object.keys(s.looks).length <= 500 && Object.keys(s.looks).every(k => k.length <= 500) && Object.values(s.looks).every(isLook));
}
/** 名称取自 indicator() 或 strategy() 的标题 */
export const scriptName = (source: string) => /^(?!\s*\/\/).*?\b(?:indicator|strategy|study)\s*\(\s*(?:title\s*=\s*)?(["'])(.+?)\1/m.exec(source)?.[2] ?? '未命名脚本';
