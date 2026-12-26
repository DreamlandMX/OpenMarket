/** 浏览器里存的页面设置，都以 om. 开头 */
export type PageSettings = Record<string, string>;
export const isPageSettings = (v: unknown): v is PageSettings => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 200 && Object.entries(v).every(([k, x]) => /^om\.[\w.-]{1,60}$/.test(k) && typeof x === 'string') && JSON.stringify(v).length <= 4_000_000;
/** 页面设置改了哪几项。只送改过的，软件窗口和网页同时开着时不会互相盖掉 */
export interface PagePatch { set: PageSettings; drop: string[] }
export const isPagePatch = (v: unknown): v is PagePatch => { const p = v as PagePatch; return !!v && typeof v === 'object' && isPageSettings(p.set) && Array.isArray(p.drop) && p.drop.length <= 200 && p.drop.every(k => typeof k === 'string' && /^om\.[\w.-]{1,60}$/.test(k)); };
/** 后台存的页面设置。rev 变了就是有改动，还没存过时 page 是 null */
export interface SavedPage { page: PageSettings | null; rev: number }
export interface BackupInfo { id: string; at: number; /** 恢复之前自动存的 */ before: boolean; lists: number; drawings: number; scripts: number; alerts: number; templates: number; /** 有没有页面设置 */ page: boolean }
export const isBackupId = (v: unknown): v is string => typeof v === 'string' && /^(day-\d{4}-\d\d-\d\d|before-\d{13})$/.test(v);
