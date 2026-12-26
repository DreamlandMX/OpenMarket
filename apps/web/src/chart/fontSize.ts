/** 文字的字号，对应 width 的 1 到 4 */
export const FONT_SIZES = [14, 18, 24, 32] as const;
export const fontSize = (width: number) => FONT_SIZES[width - 1] ?? 14;
