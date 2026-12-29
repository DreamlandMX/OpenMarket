import '../src/node/ready.ts';
import { expect, it } from 'vitest';
import Fastify from '../src/node/fastify.ts';
const text = (v: string | Uint8Array) => typeof v === 'string' ? v : new TextDecoder().decode(v);
it('电脑版的接口写法在手机上一样能用', async () => {
  const app = Fastify(), seen: string[] = []; app.setErrorHandler((e: any, _q: unknown, r: any) => { r.code(e.statusCode ?? 502).send({ error: e.message }); });
  app.addHook('onResponse', async (q: any, r: any) => { seen.push(`${q.method} ${r.statusCode}`); });
  app.get('/api/a/:id', (q: any) => ({ id: q.params.id, x: q.query.x })); app.put('/api/a/:id', { bodyLimit: 9 }, async (q: any, r: any) => q.body.ok ? { saved: true } : r.code(400).send({ error: '不对' }));
  app.get('/api/bad', () => { throw Object.assign(new Error('坏了'), { statusCode: 404 }); }); app.get('/api/pic', (_q: any, r: any) => r.type('image/png').send(Buffer.from([1, 2])));
  expect(await app.ask({ method: 'GET', url: '/api/a/%E4%B8%80?x=1' })).toEqual({ status: 200, type: 'application/json', body: '{"id":"一","x":"1"}' });
  expect((await app.ask({ method: 'PUT', url: '/api/a/1', body: '{"ok":true}' })).status).toBe(200); expect((await app.ask({ method: 'PUT', url: '/api/a/1', body: '{}' })).status).toBe(400);
  const bad = await app.ask({ method: 'GET', url: '/api/bad' }); expect([bad.status, text(bad.body)]).toEqual([404, '{"error":"坏了"}']); expect((await app.ask({ method: 'GET', url: '/api/none' })).status).toBe(404);
  const pic = await app.ask({ method: 'GET', url: '/api/pic' }); expect([pic.type, [...pic.body as Uint8Array]]).toEqual(['image/png', [1, 2]]); expect(seen).toEqual(['GET 200', 'PUT 200', 'PUT 400', 'GET 404', 'GET 200']);
});
it('页面不等了，后台就收到取消', async () => { const app = Fastify(), cut = new AbortController(); let closed = false; app.get('/api/slow', (_q: any, r: any) => new Promise(done => r.raw.once('close', () => { closed = true; done({}); }))); const p = app.ask({ method: 'GET', url: '/api/slow' }, cut.signal); cut.abort(); await p; expect(closed).toBe(true); });
