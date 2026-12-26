import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { MAX_IMAGE } from '@om/shared';
import { buildApp } from '../src/app.ts';
import { Store } from '../src/db/store.ts';
import { Images } from '../src/images.ts';
import { Market } from '../src/market/market.ts';
import { Fake } from './fake.ts';

let dir: string, app: FastifyInstance; const headers = { host: '127.0.0.1:4310' }, PNG = Buffer.from('\x89PNG\r\n\x1a\nabc', 'latin1');
beforeEach(async () => { dir = mkdtempSync(join(tmpdir(), 'om-images-')); const store = new Store(':memory:'); app = await buildApp(new Market(store, [new Fake()]), store, undefined, undefined, undefined, undefined, undefined, new Images(join(dir, 'images'))); });
afterEach(async () => { await app.close(); rmSync(dir, { recursive: true, force: true }); });
const post = (payload: Buffer, type = 'application/octet-stream') => app.inject({ method: 'POST', url: '/api/images', headers: { ...headers, 'content-type': type }, payload });

it('存一张、读回来，同一张只存一份', async () => {
  const a = (await post(PNG)).json().id, b = (await post(PNG)).json().id; expect(a).toMatch(/^[0-9a-f]{32}$/); expect(b).toBe(a); expect(readdirSync(join(dir, 'images'))).toEqual([a]);
  const got = await app.inject({ url: `/api/images/${a}`, headers }); expect(got.headers['content-type']).toBe('image/png'); expect(got.headers['x-content-type-options']).toBe('nosniff'); expect(got.rawPayload.equals(PNG)).toBe(true);
});
it('不是图片、太大、编号不对、别的网站发来的都不收', async () => {
  expect((await post(Buffer.from('<svg onload="x"/>'))).statusCode).toBe(400); expect((await post(PNG, 'application/json')).statusCode).toBeGreaterThanOrEqual(400); expect((await post(Buffer.concat([PNG, Buffer.alloc(MAX_IMAGE)]))).statusCode).toBe(413);
  for (const id of ['x', '..%2f..%2fopenmarket.db', 'a'.repeat(32)]) expect((await app.inject({ url: `/api/images/${id}`, headers })).statusCode).toBe(404);
  expect((await app.inject({ method: 'POST', url: '/api/images', headers: { ...headers, origin: 'https://evil.example', 'content-type': 'application/octet-stream' }, payload: PNG })).statusCode).toBe(403);
});
