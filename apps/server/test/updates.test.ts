import { expect, it } from 'vitest';
import { readReleases, UPDATE_USUAL } from '@om/shared';
import releases from '../../../packages/shared/src/releases.json' with { type: 'json' };
import { buildApp } from '../src/app.ts';
import { Store } from '../src/db/store.ts';
import { Market } from '../src/market/market.ts';
import { Updates } from '../src/updates.ts';
import { Fake } from './fake.ts';

it('页面点的更新转给软件外壳，没有外壳时不能更新', async () => {
  const sent: unknown[] = [], updates = new Updates(m => sent.push(m)), store = new Store(':memory:'), app = await buildApp(new Market(store, [new Fake()]), store, undefined, undefined, undefined, undefined, undefined, undefined, { updates }), headers = { host: '127.0.0.1:4310' };
  const post = (payload: object, more = {}) => app.inject({ method: 'POST', url: '/api/update', headers: { ...headers, ...more }, payload }), get = async () => (await app.inject({ url: '/api/update', headers })).json();
  expect(await get()).toBeNull(); expect((await post({ act: 'install' })).statusCode).toBe(409); updates.hear({ x: 1 }); updates.hear(null); expect(await get()).toBeNull();
  updates.hear({ update: { version: '0.1.4', phase: 'idle', prefs: UPDATE_USUAL } }); expect(await get()).toMatchObject({ version: '0.1.4' });
  expect((await post({ act: 'check' })).statusCode).toBe(200); expect((await post({ act: 'rm' })).statusCode).toBe(400); expect((await post({ set: { every: 2, url: 'http://x' } })).statusCode).toBe(400); expect((await post({ act: 'install' }, { origin: 'https://evil.example' })).statusCode).toBe(403);
  expect((await post({ set: { every: 24, pop: false, url: 'x' } })).json().prefs).toEqual({ ...UPDATE_USUAL, every: 24, pop: false }); expect(sent).toEqual([{ act: 'check' }, { set: { every: 24, pop: false } }]); await app.close(); store.close();
});
it('每一版的说明都写全了，最新的在最前面', () => expect(readReleases(releases)).toEqual(releases));
