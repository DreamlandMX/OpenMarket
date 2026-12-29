import type { SharedList } from '@om/shared';

export function publicListId(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 2048) return;
  return /^https:\/\/(?:[a-z]{2,6}\.)?tradingview\.com\/watchlists\/([1-9]\d{0,15})\/?(?:[?#][^\s]*)?$/i.exec(value.trim())?.[1];
}

export function parseSharedList(html: string, id: string): SharedList | undefined {
  for (const m of html.matchAll(/<script\b[^>]*\btype=["']application\/prs\.init-data\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi)) {
    let list;
    try { list = JSON.parse(m[1]!).sharedWatchlist?.list; } catch { continue; }
    if (!list || String(list.id) !== id || list.shared !== true) continue;
    const { name, symbols } = list;
    if (typeof name !== 'string' || !Array.isArray(symbols) || symbols.length > 10000 ||
        !symbols.every((s: unknown) => typeof s === 'string' && s.length > 0 && s.length <= 512 && !/\p{Cc}/u.test(s))) return;
    return { name, symbols };
  }
}

export async function readPublicList(id: string, get = fetch): Promise<SharedList | undefined> {
  if (!/^[1-9]\d{0,15}$/.test(id)) return;
  const res = await get('https://www.tradingview.com/watchlists/' + id + '/', {
    credentials: 'omit', redirect: 'manual', signal: AbortSignal.timeout(12000)
  });
  if (!res.ok || !res.body) { await res.body?.cancel(); return; }
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for await (const chunk of res.body) {
    bytes += chunk.byteLength;
    if (bytes > 5 * 1024 * 1024) return;
    chunks.push(chunk);
  }
  return parseSharedList(Buffer.concat(chunks).toString('utf8'), id);
}
