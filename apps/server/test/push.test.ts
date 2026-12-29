import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { isPushKeys, isPushSub, isPushUrl, PUSH_KEYS, type PushSub } from '@om/shared';
import { Store } from '../src/db/store.ts';
import { encrypt, newKeys, proof, Pusher } from '../src/sync/push.ts';
import { Sync } from '../src/sync/sync.ts';
// @ts-expect-error 中转是单独的 js 文件
import { startRelay } from '../../../relay/local.mjs';

const stops: (() => unknown)[] = []; afterEach(async () => { for (const s of stops.splice(0).reverse()) await s(); });
const until = async (ok: () => unknown, ms = 2500) => { const end = Date.now() + ms; while (!ok()) { if (Date.now() > end) throw new Error(`没有等到：${ok}`); await new Promise(r => setTimeout(r, 10)); } };
const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64url');
/** 假装是一台手机：订阅，并且能解开收到的 */
function phone(key: string, lang: 'zh' | 'en' = 'zh') {
  const e = createECDH('prime256v1'), pub = e.generateKeys(), auth = randomBytes(16), sub: PushSub = { endpoint: `https://web.push.apple.com/${b64(randomBytes(12))}`, keys: { p256dh: b64(pub), auth: b64(auth) }, key, lang };
  const read = (body: Uint8Array) => { const m = Buffer.from(body), salt = m.subarray(0, 16), n = m[20]!, theirs = m.subarray(21, 21 + n), rest = m.subarray(21 + n), ikm = Buffer.from(hkdfSync('sha256', e.computeSecret(theirs), auth, Buffer.concat([Buffer.from('WebPush: info\0'), pub, theirs]), 32)); const k = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16)), iv = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12)), d = createDecipheriv('aes-128-gcm', k, iv); d.setAuthTag(rest.subarray(-16)); const out = Buffer.concat([d.update(rest.subarray(0, -16)), d.final()]); expect(out.at(-1)).toBe(2); return JSON.parse(out.subarray(0, -1).toString()); };
  return { sub, read };
}
type Call = { url: string; init: RequestInit };
function pc(status: (n: number) => number = () => 201) {
  const store = new Store(':memory:'), calls: Call[] = [], changed = vi.fn(), s = { now: Date.now() }; store.setExtra(PUSH_KEYS, JSON.stringify(newKeys())); const key = JSON.parse(store.extras()[PUSH_KEYS]!).pub as string;
  const push = new Pusher(store, { now: () => s.now, waits: [5, 5], changed, words: (t, l) => l === 'en' ? `EN ${t}` : t, fetch: (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(null, { status: status(calls.length) }); }) as never }); stops.push(() => { push.stop(); store.close(); });
  return { store, push, calls, changed, key, s, add: (id: string, sub: PushSub) => store.setExtra(`push:${id}`, JSON.stringify(sub)) };
}
const note = (over = {}) => ({ title: 'BTC 1h 上穿 100', text: '看这里', time: Date.now(), symbol: 'hl:BTC', interval: '1h', price: '101', ...over });
const body = (c: Call) => c.init.body as Uint8Array;

it('加密和标准里的例子一个字不差', () => {
  // RFC 8291 附录 A
  const out = encrypt({ keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' } }, 'When I grow up, I want to be a watermelon', Buffer.from('DGv6ra1nlYgDCS1FRnbzlw', 'base64url'), Buffer.from('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', 'base64url'));
  expect(b64(out)).toBe('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});
it('证明的签名对得上，里面没有邮箱', () => {
  const k = newKeys(), m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(proof('https://fcm.googleapis.com/fcm/send/x', k))!, p = Buffer.from(k.pub, 'base64url'); expect(m[4]).toBe(k.pub);
  const claims = JSON.parse(Buffer.from(m[2]!, 'base64url').toString()); expect(claims.aud).toBe('https://fcm.googleapis.com'); expect(claims.sub).toMatch(/^https:\/\/github\.com\//); expect(claims.exp - Date.now() / 1000).toBeLessThan(86400);
  expect(verify('sha256', Buffer.from(`${m[1]}.${m[2]}`), { key: createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64(p.subarray(1, 33)), y: b64(p.subarray(33)) }, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(m[3]!, 'base64url'))).toBe(true);
  for (let i = 0; i < 300; i++) expect(isPushKeys(newKeys())).toBe(true);
});
it('只送给浏览器厂商的地址', () => {
  for (const u of ['https://web.push.apple.com/a', 'https://fcm.googleapis.com/fcm/send/a', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://wns2-by3p.notify.windows.com/w/?token=a']) expect(isPushUrl(u)).toBe(true);
  for (const u of ['http://web.push.apple.com/a', 'https://evil.com/a', 'https://web.push.apple.com.evil.com/a', 'https://evilpush.apple.com.cn/', 'https://127.0.0.1/a', 'https://fcm.googleapis.com:8080/a', 'https://a@fcm.googleapis.com/', 'https://xfcm.googleapis.com/', '', null]) expect(isPushUrl(u)).toBe(false);
  const { sub } = phone(newKeys().pub); expect(isPushSub(sub)).toBe(true); expect(isPushSub({ ...sub, endpoint: 'https://evil.com' })).toBe(false); expect(isPushSub({ ...sub, lang: 'x' })).toBe(false); expect(isPushSub(null)).toBe(false);
});
it('每台都送到，用各自的语言，别的设备解不开；同一分钟同一个提醒编号一样', async () => {
  const p = pc(), a = phone(p.key), b = phone(p.key, 'en'); p.add('phone-aaa', a.sub); p.add('phone-bbb', b.sub); expect(p.push.send(note())).toBe(2); await until(() => p.calls.length === 2);
  const at = (x: typeof a) => p.calls.find(c => c.url === x.sub.endpoint)!, one = a.read(body(at(a))); expect(one).toMatchObject({ t: 'BTC 1h 上穿 100', b: '现价 101\n看这里', symbol: 'hl:BTC', interval: '1h' }); expect(b.read(body(at(b))).t).toBe('EN BTC 1h 上穿 100'); expect(() => b.read(body(at(a)))).toThrow();
  const h = at(a).init.headers as Record<string, string>; expect(h).toMatchObject({ 'content-encoding': 'aes128gcm', urgency: 'high' }); expect(Buffer.from(body(at(a))).includes('BTC')).toBe(false);
});
it('很长的内容也不超过 4 KB', async () => { const p = pc(), a = phone(p.key); p.add('phone-aaa', a.sub); p.push.send(note({ title: '长'.repeat(500), text: '长"\\\n'.repeat(2000) })); await until(() => p.calls.length); expect(body(p.calls[0]!).length).toBeLessThanOrEqual(4096); });
it('手机关掉通知后就从名单里去掉，不再送', async () => { const p = pc(() => 410), a = phone(p.key); p.add('phone-aaa', a.sub); p.push.send(note()); await until(() => !p.store.extras()['push:phone-aaa']); expect(p.changed).toHaveBeenCalled(); expect(p.push.send(note())).toBe(0); expect(p.calls).toHaveLength(1); });
it('服务器忙时最多再试两次，拒收的不试；一分钟最多二十条', async () => {
  const busy = pc(() => 503), a = phone(busy.key); busy.add('phone-aaa', a.sub); busy.push.send(note()); await until(() => busy.calls.length === 3); await new Promise(r => setTimeout(r, 60)); expect(busy.calls).toHaveLength(3);
  const no = pc(() => 403), b = phone(no.key); no.add('phone-bbb', b.sub); no.push.send(note()); await new Promise(r => setTimeout(r, 60)); expect(no.calls).toHaveLength(1);
  const many = pc(), c = phone(many.key); many.add('phone-ccc', c.sub); for (let i = 0; i < 500; i++) many.push.send(note()); await new Promise(r => setTimeout(r, 60)); expect(many.calls).toHaveLength(20);
  for (let m = 0; m < 60; m++) { many.s.now += 61_000; for (let i = 0; i < 20; i++) many.push.send(note()); } await new Promise(r => setTimeout(r, 200)); expect(many.calls).toHaveLength(300);
});
it('换过钥匙的旧地址不送；点了“试一下”只送一次，太久以前的不送', async () => {
  const p = pc(), old = phone(newKeys().pub), a = phone(p.key); p.add('phone-old', old.sub); expect(p.push.send(note())).toBe(0);
  p.add('phone-aaa', { ...a.sub, test: p.s.now }); p.push.heard(); p.push.heard(); await until(() => p.calls.length); await new Promise(r => setTimeout(r, 30)); expect(p.calls).toHaveLength(1); expect(a.read(body(p.calls[0]!)).t).toContain('测试');
  p.add('phone-aaa', { ...a.sub, test: p.s.now - 600_000 }); p.push.heard(); await new Promise(r => setTimeout(r, 30)); expect(p.calls).toHaveLength(1);
});
it('走一遍真的同步：电脑建钥匙，手机订阅，电脑收到并送出；断开后都清掉，也不进备份', async () => {
  const r = await startRelay({ port: 0, code: 'c' }) as { port: number; stop: () => Promise<void> }; stops.push(() => r.stop()); const calls: Call[] = [];
  const make = (kind: 'pc' | 'phone') => { const store = new Store(':memory:'); store.setPage({ 'om.view': '{}' }); let push: Pusher | undefined; const sync: Sync = new Sync({ store, kind, has: () => true, ...(kind === 'pc' && { extra: () => push!.heard(), ready: () => push!.ready() }) }, { soon: 10 }); if (kind === 'pc') push = new Pusher(store, { changed: () => sync.touch(), fetch: (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(null, { status: 201 }); }) as never }); stops.push(() => { push?.stop(); sync.close(); store.close(); }); return { store, sync, push }; };
  const a = make('pc'), b = make('phone'), c = make('pc'); a.sync.create(`127.0.0.1:${r.port}`, 'c'); await until(() => a.store.extras()[PUSH_KEYS]); await until(() => a.sync.state.phase === 'ready' && !a.sync.state.left); const text = a.sync.pair!; b.sync.join(text); await until(() => b.store.extras()[PUSH_KEYS]); const key = JSON.parse(b.store.extras()[PUSH_KEYS]!).pub, p = phone(key);
  b.store.setExtra('push:phone-aaa', JSON.stringify(p.sub)); b.sync.touch(); await until(() => a.store.extras()['push:phone-aaa']); expect(a.push!.send(note())).toBe(1); await until(() => calls.length === 1); expect(p.read(body(calls[0]!)).symbol).toBe('hl:BTC');
  // 第二台电脑用同一对钥匙，不另建
  c.sync.join(text); await until(() => c.store.extras()['push:phone-aaa']); expect(JSON.parse(c.store.extras()[PUSH_KEYS]!).pub).toBe(key); expect(JSON.stringify(a.store.dump())).not.toContain(p.sub.endpoint);
  b.store.setExtra('push:phone-aaa', null); b.sync.touch(); await until(() => !a.store.extras()['push:phone-aaa'] && !c.store.extras()['push:phone-aaa']); a.sync.leave(); expect(a.store.extras()).toEqual({}); expect(c.store.extras()[PUSH_KEYS]).toBeTruthy();
});
