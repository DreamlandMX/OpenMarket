import { isListId, isListName } from './watchlists.ts';

/** 设置模板。look 是图表外观，indicators 是一组指标，layout 是整套图，drawstyle 是画线的颜色和粗细。body 的内容由页面读写，读的时候再逐项检查 */
export const TEMPLATE_KINDS = ['look', 'indicators', 'layout', 'drawstyle'] as const;
export type TemplateKind = typeof TEMPLATE_KINDS[number];
export interface Template { id: string; kind: TemplateKind; name: string; body: Record<string, unknown> }
/** 每一种最多存几个 */
export const MAX_TEMPLATES = 50, MAX_TEMPLATE_SIZE = 64_000, MAX_LAYOUT_SIZE = 200_000;
export function isTemplate(v: unknown): v is Template {
  const t = v as Template;
  return !!t && typeof t === 'object' && typeof t.id === 'string' && isListId(t.id) && TEMPLATE_KINDS.includes(t.kind) && isListName(t.name)
    && !!t.body && typeof t.body === 'object' && !Array.isArray(t.body) && JSON.stringify(t.body).length <= (t.kind === 'layout' ? MAX_LAYOUT_SIZE : MAX_TEMPLATE_SIZE);
}
