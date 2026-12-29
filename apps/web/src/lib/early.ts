/** 页面还在加载时就先去要的东西，每样只用一次。放太久的不用 */
const KEEP = 10_000; const asked = new Map<string, { at: number; res: Promise<Response> }>();
export function askEarly(path: string) { const res = fetch(path); res.catch(() => { /* 用到时会再要一次 */ }); asked.set(path, { at: Date.now(), res }); }
export async function takeEarly(path: string): Promise<Response | undefined> {
  const v = asked.get(path); if (!v) return undefined; asked.delete(path); if (Date.now() - v.at > KEEP) return undefined;
  try { const r = await v.res; return r.ok ? r : undefined; } catch { return undefined; }
}
