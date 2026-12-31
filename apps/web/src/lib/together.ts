/** 几张图用同一套指标。group 是哪一套：存好的指标布局，或者同一屏一起变的几张图 */
export interface Member { key: string; group: string; /** 现在图上的指标写成一段文字 */ text: string }
/** 上一次看到的样子。own 是图上的，truth 是大家说好的那一份；wait 是刚换上去、还没全部生效，最多等到什么时候 */
export interface Held { group: string; own: string; truth: string | undefined; wait?: number }
export interface Moves { /** 这一套改成这张图现在的样子 */ push: Map<string, string>; /** 这几张图换成说好的那一份 */ take: string[]; /** 还有没生效的，过一会儿再看 */ later: boolean }
/**
 * 谁改了就以谁为准，没改的跟着换。members 里选中的那张放在最前面。
 * elsewhere 是别的窗口刚改过这几张图：指标布局马上也会送到，先不把它当成在这里改的
 */
export function settleTogether(members: readonly Member[], truths: ReadonlyMap<string, string>, held: Map<string, Held>, now: number, elsewhere = false): Moves {
  const push = new Map<string, string>(), take: string[] = [], agreed = new Map(truths); let later = false;
  for (const m of members) {
    const h = held.get(m.key), truth = agreed.get(m.group);
    if (truth === undefined) { push.set(m.group, m.key); agreed.set(m.group, m.text); held.set(m.key, { group: m.group, own: m.text, truth: m.text }); continue; }
    if (m.text === truth || !h || h.group !== m.group) continue;
    if (h.wait !== undefined && m.text !== h.own) { if (now < h.wait) { later = true; continue; } held.set(m.key, { group: m.group, own: m.text, truth: h.truth }); continue; }
    if (m.text === h.own) { if (h.wait !== undefined) held.set(m.key, { group: h.group, own: h.own, truth: h.truth }); continue; }
    if (elsewhere) { held.set(m.key, { group: m.group, own: m.text, truth }); continue; }
    if (push.has(m.group)) continue;
    push.set(m.group, m.key); agreed.set(m.group, m.text);
  }
  for (const m of members) {
    const h = held.get(m.key), truth = agreed.get(m.group)!;
    if (m.text === truth) held.set(m.key, { group: m.group, own: m.text, truth });
    else if (!h || h.group !== m.group) take.push(m.key);
    else if (h.wait !== undefined && m.text !== h.own) later = true;
    else if (h.truth !== truth) take.push(m.key);
  }
  return { push, take, later };
}
