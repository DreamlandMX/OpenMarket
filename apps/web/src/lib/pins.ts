import type { IconName } from '../ui/Icon.tsx';

/** 能固定到侧栏的工具 */
export const PIN_IDS = ['today', 'yields', 'options', 'watch', 'replay', 'compare', 'shot', 'goto', 'keys'] as const;
export type PinId = typeof PIN_IDS[number];
export interface PinTool { id: PinId; name: string; icon: IconName; on?: boolean; off?: boolean; run: () => void }
export const PINS = 'om.pins';
/** 没存过时先放收益率和期权。存坏了的去掉，重复的只留一个 */
export function readPins(text: string | null): PinId[] { let v: unknown; try { v = JSON.parse(text ?? 'null'); } catch { v = null; } return Array.isArray(v) ? [...new Set(v.filter((x): x is PinId => (PIN_IDS as readonly unknown[]).includes(x)))] : ['yields', 'options']; }
export const loadPins = () => readPins(localStorage.getItem(PINS));
export const putPins = (v: readonly PinId[]) => localStorage.setItem(PINS, JSON.stringify(v));
/** 自选整页藏起来的列。没改过时先藏几列，免得太挤 */
export const readHidden = (text: string | null): string[] => { try { const v = JSON.parse(text ?? 'null') as unknown; return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : ['high', 'low', 'year']; } catch { return ['high', 'low', 'year']; } };
