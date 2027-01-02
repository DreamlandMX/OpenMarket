const KEY = 'om.pine';
export interface Saved { height: number; /** 还没运行或保存的修改，键是脚本编号 */ drafts: Record<string, string> }
export function loadDrafts(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { height: Number(v.height) || 300, drafts: Object.fromEntries(Object.entries(v.drafts ?? {}).filter((e): e is [string, string] => typeof e[1] === 'string')) };
  } catch { return { height: 300, drafts: {} }; }
}
/** 只写这个窗口改过的那几份，别的窗口正在写的不动。was 是上次写进去时的样子，返回新的样子 */
export function saveDrafts(mine: Saved, was: Saved): Saved {
  const keys = [...new Set([...Object.keys(mine.drafts), ...Object.keys(was.drafts)])].filter(k => mine.drafts[k] !== was.drafts[k]); if (!keys.length && mine.height === was.height) return was;
  const now = loadDrafts(); if (mine.height !== was.height) now.height = mine.height; for (const k of keys) if (mine.drafts[k] === undefined) delete now.drafts[k]; else now.drafts[k] = mine.drafts[k]!;
  localStorage.setItem(KEY, JSON.stringify(now)); return mine;
}
/** 脚本删掉以后，没保存的修改也不留 */
export function forget(id: string): void { const s = loadDrafts(); if (id in s.drafts) { delete s.drafts[id]; localStorage.setItem(KEY, JSON.stringify(s)); } }
