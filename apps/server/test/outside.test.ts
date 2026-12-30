import { mkdtemp, readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTransport } from 'nodemailer';
import { expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.ts';
import { Alerts } from '../src/alerts/watch.ts';
import { Store } from '../src/db/store.ts';
import { Market } from '../src/market/market.ts';
import { Fake } from './fake.ts';
import { Outside, wrongValues, type SendMail } from '../src/alerts/outside.ts';

const note = { title: 'NVDA 1h 上穿 100', text: '注意', time: Date.parse('2026-12-25T12:00:00Z'), symbol: 'bitget:NVDAUSDT', code: 'NVDA', interval: '1h', price: '100.50' }, discord = 'https://discord.com/api/webhooks/123/SECRET-abc';
type Call = { url: string; headers: Record<string, string>; body: any };
const web = (answer: (n: number) => Response | Error) => { const calls: Call[] = []; return { calls, get: (async (url: string, o: RequestInit) => { calls.push({ url, headers: o.headers as Record<string, string>, body: JSON.parse(o.body as string) }); const a = answer(calls.length); if (a instanceof Error) throw a; return a; }) as unknown as typeof fetch }; }, none: SendMail = async () => {}, ok = () => new Response('{}');
it('默认全关，没勾的不发；勾了或者全部都发时才发', async () => {
  const w = web(ok), o = new Outside(undefined, w.get, none); o.send(note, true); expect(o.set('discord', true, {})).toBe('还没填Webhook 网址'); expect(o.set('discord', true, { url: 'https://evil.example/api/webhooks/1/x' })).toContain('不对'); expect(o.set('discord', true, { url: discord })).toBe('');
  expect(o.state().all).toBe(true); o.setAll(false); o.send(note, false); expect(w.calls).toHaveLength(0); o.send(note, true); await vi.waitFor(() => expect(w.calls).toHaveLength(1)); expect(w.calls[0]!.body.content).toContain('现价 100.50'); expect(w.calls[0]!.body.allowed_mentions).toEqual({ parse: [] }); o.setAll(true); o.send(note, false); await vi.waitFor(() => expect(w.calls).toHaveLength(2)); o.set('discord', false, {}); o.send(note, true); expect(w.calls).toHaveLength(2);
});
it('填好第一个地方就默认所有提醒都发；自己关过的，以后再填别的也不会替他打开', () => {
  const o = new Outside(undefined, web(ok).get, none); expect(o.state().all).toBe(false); o.set('discord', false, { url: discord }); expect(o.state().all).toBe(false); o.set('discord', true, {}); expect(o.state().all).toBe(true);
  o.setAll(false); o.set('discord', false, {}); o.set('discord', true, {}); expect(o.state().all).toBe(false);
});
it('秘密只存在自己的文件里，不还给页面；换了服务器就清掉', async () => {
  const file = join(await mkdtemp(join(tmpdir(), 'om-')), 'outside.json'), o = new Outside(file, web(ok).get, none), mail = { host: 'smtp.qq.com', port: '465', user: 'a@b.example', pass: 'hunter2' }; expect(o.set('mail', true, mail)).toBe(''); expect(await readFile(file, 'utf8')).toContain('hunter2');
  const again = new Outside(file, web(ok).get, none), s = again.state(); expect(s.channels.mail).toMatchObject({ on: true, filled: ['pass'], values: { host: 'smtp.qq.com', user: 'a@b.example' } }); expect(JSON.stringify(s)).not.toContain('hunter2');
  expect(again.set('mail', true, { user: 'c@b.example' })).toBe(''); expect(again.set('mail', true, { host: 'smtp.evil.example' })).toBe('还没填授权码'); again.forget('mail'); expect(await readFile(file, 'utf8')).not.toContain('hunter2'); expect(again.state().channels.mail).toMatchObject({ on: false, filled: [] });
});
it('没发成会重试，按对方说的等；密码不对就不再试；原因里没有秘密', async () => {
  const w = web(n => n < 3 ? n === 1 ? new Error(`fetch ${discord}`) : new Response('', { status: 503 }) : ok()), o = new Outside(undefined, w.get, none, [5, 5]); o.set('discord', true, { url: discord }); o.send(note, true); await vi.waitFor(() => expect(o.state().channels.discord.sent).toBeDefined()); expect(w.calls).toHaveLength(3); expect(o.state().channels.discord).toMatchObject({ waiting: 0 }); expect(o.state().channels.discord.error).toBeUndefined();
  const bad = web(() => new Response('', { status: 404 })), p = new Outside(undefined, bad.get, none, [5, 5]); p.set('discord', true, { url: discord }); p.send(note, true); await vi.waitFor(() => expect(p.state().channels.discord.error).toContain('404')); expect(bad.calls).toHaveLength(1);
  const down = web(() => new Response('', { status: 500 })), q = new Outside(undefined, down.get, none, [5, 5]); q.set('discord', true, { url: discord }); q.send(note, true); await vi.waitFor(() => expect(q.state().channels.discord.error).toContain('没有发成')); expect(down.calls).toHaveLength(3); expect(JSON.stringify(q.state())).not.toContain('SECRET');
});
it('Webhook 的几种格式和签名，机器人回 200 也看内容；手机推送和 Telegram', async () => {
  const w = web(() => new Response('{"errcode":0}')), o = new Outside(undefined, w.get, none), url = 'http://127.0.0.1:9/x'; o.set('hook', true, { url, key: 'k' }); expect(await o.test('hook', note)).toBe(''); expect(w.calls[0]!.body).toEqual({ app: 'OpenMarket', title: note.title, text: '注意', symbol: 'bitget:NVDAUSDT', ticker: 'NVDA', interval: '1h', price: 100.5, time: '2026-12-25T12:00:00.000Z' }); expect(w.calls[0]!.headers['x-openmarket-signature']).toMatch(/^sha256=[0-9a-f]{64}$/);
  o.set('hook', true, { format: 'feishu' }); await o.test('hook', note); expect(w.calls[1]!.body.msg_type).toBe('text'); o.set('hook', true, { format: 'wecom' }); await o.test('hook', note); expect(w.calls[2]!.body.text.content).toContain(note.title);
  o.set('push', true, { topic: 'om-test' }); await o.test('push', note); expect(w.calls[3]).toMatchObject({ url: 'https://ntfy.sh', body: { topic: 'om-test', title: note.title } }); o.set('telegram', true, { token: '12345:abcdefghijklmnopqrstuvwxyz', chat: '-100' }); await o.test('telegram', note); expect(w.calls[4]!.body.chat_id).toBe('-100');
  const no = new Outside(undefined, web(() => new Response('{"errcode":93000}')).get, none); no.set('hook', true, { url, format: 'wecom' }); expect(await no.test('hook', note)).toContain('93000');
  expect(wrongValues('push', { server: 'x', topic: 'a' })).toContain('网址'); expect(wrongValues('mail', { host: 'h', port: '465', user: 'a@b.example', pass: 'p', to: 'x@y.example，bad' })).toBe('邮箱地址不对');
});
it('邮件真的按 SMTP 发出去', async () => {
  let got = ''; const server = createServer(s => { s.write('220 x\r\n'); let data = false; s.on('data', d => { const t = String(d); got += t; if (data) { if (got.includes('\r\n.\r\n')) { data = false; s.write('250 ok\r\n'); } return; } if (/^(EHLO|HELO)/.test(t)) s.write('250 x\r\n'); else if (/^DATA/.test(t)) { data = true; s.write('354 go\r\n'); } else if (/^QUIT/.test(t)) s.end('221 bye\r\n'); else s.write('250 ok\r\n'); }); s.on('error', () => {}); });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r)); const port = (server.address() as { port: number }).port;
  const o = new Outside(undefined, web(ok).get, async (v, subject, text) => { const t = createTransport({ host: '127.0.0.1', port, secure: false, ignoreTLS: true }); await t.sendMail({ from: v.user!, to: v.to || v.user!, subject, text }); t.close(); }); o.set('mail', true, { host: 'x.example', port: '465', user: 'a@b.example', pass: 'p' }); expect(await o.test('mail', note)).toBe(''); expect(got).toContain('RCPT TO:<a@b.example>'); expect(got).toContain('Subject: '); server.close();
});
it('接口：不送回秘密，乱填的拒绝；提醒记得住勾没勾', async () => {
  const fake = new Fake(), store = new Store(':memory:'), market = new Market(store, [fake]), w = web(ok), outside = new Outside(undefined, w.get, none), alerts = new Alerts(store, market, async () => '', { run: async () => ({ signals: [], lines: {} }), drop() {}, stop() {} } as never, Date.now, Object.assign(async () => '', { stop() {} })); market.start(); await market.instruments();
  const app = await buildApp(market, store, undefined, alerts, undefined, undefined, undefined, undefined, { outside, econ: { get: async () => ({ events: [], failed: [], loading: false }) } as never }), headers = { host: '127.0.0.1:4310' }, ask = async (method: 'GET' | 'PUT' | 'POST' | 'DELETE', url: string, payload?: object) => { const r = await app.inject({ method, url, headers, ...(payload && { payload }) }); return { code: r.statusCode, body: r.json() }; };
  expect((await ask('PUT', '/api/outside/discord', { on: true, values: { url: discord } })).code).toBe(200); expect(JSON.stringify((await ask('GET', '/api/outside')).body)).not.toContain('SECRET'); expect((await ask('POST', '/api/outside/discord/test')).body).toEqual({ error: '' }); expect(w.calls).toHaveLength(1);
  for (const [url, body] of [['/api/outside/nope', { on: true, values: {} }], ['/api/outside/toString', { on: true, values: {} }], ['/api/outside/discord', { on: 1, values: {} }], ['/api/outside/discord', { on: true, values: { other: 'x' } }], ['/api/outside', { all: 'x' }]] as const) expect((await ask('PUT', url, body)).code).toBeGreaterThanOrEqual(400);
  expect(JSON.stringify(store.dump?.() ?? {})).not.toContain('SECRET'); expect((await ask('DELETE', '/api/outside/discord')).body.channels.discord.on).toBe(false);
  expect((await ask('PUT', '/api/econ-remind', { on: true, minutes: 30, impact: 2, us: false, away: true })).code).toBe(200); expect((await ask('GET', '/api/econ-remind')).body.minutes).toBe(30); expect((await ask('PUT', '/api/econ-remind', { on: true, minutes: 7, impact: 2, us: false, away: true })).code).toBe(400);
  const a = { id: 'a', symbol: 'hl:BTC', interval: '1m', rule: { kind: 'price', cross: 'up', value: 1 }, when: 'once', note: '', sound: false, on: true }; const r = await ask('PUT', '/api/alerts/a', { ...a, away: true }); expect(r.code).toBe(200); expect((await ask('GET', '/api/alerts')).body.alerts[0].away).toBe(true); expect((await ask('PUT', '/api/alerts/a', { ...a, away: 'x' })).code).toBe(400);
  alerts.stop(); market.stop?.(); await app.close();
});
it('每次触发记下发到哪、成没成；关掉的写明没发；存下来的没有地址和密码', async () => {
  const file = join(await mkdtemp(join(tmpdir(), 'om-')), 'outside.json'), w = web(n => n === 1 ? new Response('', { status: 503 }) : ok()), o = new Outside(file, w.get, none, [200]); o.set('discord', true, { url: discord }); o.send({ ...note, event: 7 }, true); expect(o.logs()[0]).toMatchObject({ event: 7, title: note.title });
  await vi.waitFor(() => expect(o.logs()[0]!.to.discord).toMatchObject({ state: 'retry' })); await vi.waitFor(() => expect(o.logs()[0]!.to.discord).toMatchObject({ state: 'ok', tries: 2 }));
  o.stop(); const down = web(() => new Response('', { status: 500 })), p = new Outside(file, down.get, none, [60_000]); expect(p.logs()).toHaveLength(1); p.send(note, true); await vi.waitFor(() => expect(p.logs()[0]!.to.discord!.state).toBe('retry')); p.set('discord', false, {}); expect(p.logs()[0]!.to.discord).toMatchObject({ state: 'off', error: '这种通知关掉了' });
  p.stop(); const text = await readFile(`${file}.log`, 'utf8'); expect(text).not.toContain('SECRET'); expect(text).not.toContain('discord.com'); p.clearLogs(); expect(p.logs()).toEqual([]);
});
