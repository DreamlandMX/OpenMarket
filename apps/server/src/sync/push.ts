import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from 'node:crypto';
import { isPushKeys, isPushSub, PUSH_KEYS, type PushKeys, type PushNote, type PushSub } from '@om/shared';
import type { Store } from '../db/store.ts';

const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64url'), un = (s: string) => Buffer.from(s, 'base64url');
/** 联系人只写项目网址，不写邮箱 */
const ABOUT = 'https://github.com/DreamlandMX/OpenMarket', HOUR = 3_600_000, TTL = 12 * 3600, WAITS = [5000, 30_000], /** 防止出错时送个不停 */ LIMITS = { minute: 20, day: 300 };

export function newKeys(): PushKeys { const e = createECDH('prime256v1'); e.generateKeys(); return { pub: b64(e.getPublicKey()), priv: b64(Buffer.concat([Buffer.alloc(32), e.getPrivateKey()]).subarray(-32)) }; }

/** 按 RFC 8291 加密，只有那台手机的浏览器解得开。salt 和 mine 只在测试时给 */
export function encrypt(sub: Pick<PushSub, 'keys'>, text: string, salt: Buffer = randomBytes(16), mine?: Buffer): Buffer {
  const theirs = un(sub.keys.p256dh), e = createECDH('prime256v1'); if (mine) e.setPrivateKey(mine); else e.generateKeys(); const own = e.getPublicKey();
  const ikm = Buffer.from(hkdfSync('sha256', e.computeSecret(theirs), un(sub.keys.auth), Buffer.concat([Buffer.from('WebPush: info\0'), theirs, own]), 32));
  const key = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16)), nonce = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12));
  const c = createCipheriv('aes-128-gcm', key, nonce), body = Buffer.concat([c.update(text, 'utf8'), c.update(Buffer.from([2])), c.final(), c.getAuthTag()]), size = Buffer.alloc(4); size.writeUInt32BE(4096);
  return Buffer.concat([salt, size, Buffer.from([own.length]), own, body]);
}
/** 证明是同一把钥匙订的那一方在送 */
export function proof(endpoint: string, { pub, priv }: PushKeys, now = Date.now()): string {
  const at = un(pub), head = b64(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))), body = b64(Buffer.from(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: ABOUT })));
  const key = createPrivateKey({ key: { kty: 'EC', crv: 'P-256', x: b64(at.subarray(1, 33)), y: b64(at.subarray(33, 65)), d: priv }, format: 'jwk' }); return `vapid t=${head}.${body}.${b64(sign('sha256', Buffer.from(`${head}.${body}`), { key, dsaEncoding: 'ieee-p1363' }))}, k=${pub}`;
}

export interface PushTools { fetch?: typeof fetch; now?: () => number; waits?: readonly number[]; /** 换成那台手机的语言 */ words?: (s: string, lang: PushSub['lang']) => string; /** 名单变了，要同步出去 */ changed?: () => void }
/** 电脑这边：提醒触发时送给每台开了通知的手机 */
export class Pusher {
  readonly #store: Pick<Store, 'extras' | 'setExtra' | 'syncSaved'>; readonly #tools: PushTools; readonly #times = new Map<string, number[]>(); readonly #tested = new Map<string, number>(); readonly #waiting = new Set<NodeJS.Timeout>(); #off = false; #n = 0;
  constructor(store: Pick<Store, 'extras' | 'setExtra' | 'syncSaved'>, tools: PushTools = {}) { this.#store = store; this.#tools = tools; }
  #now() { return (this.#tools.now ?? Date.now)(); }
  #read<T>(raw: string | undefined, ok: (v: unknown) => v is T): T | undefined { try { const v: unknown = JSON.parse(raw ?? 'null'); return ok(v) ? v : undefined; } catch { return undefined; } }
  #subs(keys: PushKeys): [id: string, sub: PushSub][] { return Object.entries(this.#store.extras()).flatMap(([k, raw]) => { const s = k.startsWith('push:') && k !== PUSH_KEYS && this.#read(raw, isPushSub); return s && s.key === keys.pub ? [[k, s] as [string, PushSub]] : []; }); }
  /** 连上同步、对过第一次以后才建钥匙，不然会和已有的那对打架 */
  ready() {
    const saved = this.#store.syncSaved<{ fresh: boolean; make?: boolean }>(); if (!saved || saved.fresh || saved.make) return;
    if (!this.#read(this.#store.extras()[PUSH_KEYS], isPushKeys)) { this.#store.setExtra(PUSH_KEYS, JSON.stringify(newKeys())); this.#tools.changed?.(); }
  }
  /** 手机上点了“试一下”。两分钟以前的不管，免得一开电脑就响 */
  heard() {
    const keys = this.#read(this.#store.extras()[PUSH_KEYS], isPushKeys), now = this.#now(); if (!keys) return;
    for (const [id, s] of this.#subs(keys)) if (s.test && s.test !== this.#tested.get(id)) { this.#tested.set(id, s.test); if (Math.abs(now - s.test) < 120_000) void this.#to(id, s, keys, { t: 'OpenMarket 通知测试', b: '能看到这条，手机关着也能收到提醒。', id: `test-${s.test}`, at: now }); }
  }
  /** 送给开了通知的每一台。返回有几台 */
  send(note: { title: string; text: string; time: number; symbol?: string; interval?: string; price?: string; event?: number }): number {
    const keys = this.#read(this.#store.extras()[PUSH_KEYS], isPushKeys); if (!keys) return 0; const all = this.#subs(keys);
    for (const [id, s] of all) void this.#to(id, s, keys, { t: note.title, b: [note.price && `现价 ${note.price}`, note.text].filter(Boolean).join('\n'), /* 家里开着两台电脑时会各送一次，编号一样手机就只留一条 */ id: note.event !== undefined && note.event < 0 ? `test${note.event}` : `${note.symbol ?? 'econ'}|${note.title.slice(0, 80)}|${Math.floor(note.time / 60_000)}`, at: note.time, ...(note.symbol && { symbol: note.symbol }), ...(note.interval && { interval: note.interval }) });
    return all.length;
  }
  test(): number { return this.send({ title: 'OpenMarket 通知测试', text: '能看到这条，手机关着也能收到提醒。', time: this.#now(), event: -++this.#n }); }
  /** 一台一分钟和一天最多送几条 */
  #allow(id: string) { const now = this.#now(), had = (this.#times.get(id) ?? []).filter(t => now - t < 24 * HOUR); this.#times.set(id, had); if (had.length >= LIMITS.day || had.filter(t => now - t < 60_000).length >= LIMITS.minute) return false; had.push(now); return true; }
  async #to(id: string, s: PushSub, keys: PushKeys, n: PushNote, tries = 0): Promise<void> {
    if (this.#off || !tries && !this.#allow(id)) return; const say = this.#tools.words ?? ((x: string) => x); let again = false;
    try {
      // 一条最多 4 KB，中文一个字 3 个字节
      const body = encrypt(s, JSON.stringify({ ...n, t: say(n.t, s.lang).slice(0, 200), b: say(n.b, s.lang).slice(0, 700) }));
      const res = await (this.#tools.fetch ?? fetch)(s.endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15_000), headers: { authorization: proof(s.endpoint, keys, this.#now()), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: String(TTL), urgency: 'high' }, body: new Uint8Array(body) });
      await res.body?.cancel().catch(() => {});
      // 那边说已经没有这个地址了：手机关掉了通知，或者删掉了软件
      if (res.status === 404 || res.status === 410) { if (this.#store.extras()[id] && this.#read(this.#store.extras()[id], isPushSub)?.endpoint === s.endpoint) { this.#store.setExtra(id, null); this.#tools.changed?.(); } return; }
      if (!res.ok) { console.warn('手机通知没有送到', res.status); again = res.status === 429 || res.status >= 500; }
    } catch (e) { console.warn('手机通知没有送到', (e as Error).name); again = true; }
    const wait = (this.#tools.waits ?? WAITS)[tries]; if (!again || wait === undefined || this.#off) return;
    const t = setTimeout(() => { this.#waiting.delete(t); void this.#to(id, s, keys, n, tries + 1); }, wait); this.#waiting.add(t);
  }
  stop() { this.#off = true; for (const t of this.#waiting) clearTimeout(t); this.#waiting.clear(); }
}
