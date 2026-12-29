import { EventEmitter } from 'node:events';
import { expect, it, vi } from 'vitest';
import releases from '../../packages/shared/src/releases.json' with { type: 'json' };
// @ts-expect-error 软件外壳是普通的 js
import { makeUpdater } from './updater.js';

const note = (version: string) => ({ version, date: '2027-01-01', new: [[`新 ${version}`, `new ${version}`]] });
class Engine extends EventEmitter {
  [k: string]: unknown; info: unknown = { version: '0.1.6', releaseNotes: JSON.stringify([note('0.1.7'), note('0.1.6'), note('0.1.5'), note('0.1.4'), { version: '<b>' }]) }; wrong: Error | undefined; downloads = 0; asked = 0;
  async checkForUpdates() { this.asked++; if (this.wrong) throw this.wrong; return { updateInfo: this.info }; }
  async downloadUpdate() { this.downloads++; this.emit('download-progress', { percent: 100 }); if (this.wrong) throw this.wrong; }
  quitAndInstall = vi.fn();
}
function make(saved: object = { old: true, seen: '0.1.4' }) {
  const engine = new Engine(), log: any[] = [], kept: any = {}, env = { idle: 0, now: 1e12, stop: vi.fn(async () => {}), back: vi.fn(async () => {}) };
  const u = makeUpdater({ version: '0.1.4', saved, save: (v: object) => Object.assign(kept, v), tell: (s: object) => log.push(s), idleFor: () => env.idle, stop: env.stop, back: env.back, engine, now: () => env.now, cache: '' }); return { u, engine, log, kept, env };
}
const soon = () => new Promise(r => setTimeout(r, 5));

it('查到新版只告诉页面，不自己下载；说明只留中间的几版', async () => {
  const { u, engine, kept } = make(); expect(engine.autoDownload).toBe(false); expect(engine.autoInstallOnAppQuit).toBe(false); u.tick(); await soon();
  expect(u.state).toMatchObject({ phase: 'found', next: '0.1.6' }); expect(u.state.notes.map((n: any) => n.version)).toEqual(['0.1.6', '0.1.5']); expect(engine.downloads).toBe(0);
  u.hear({ act: 'later' }); expect(u.state.later).toBe(true); expect(kept.later).toBe('0.1.6'); u.hear({ act: 'check' }); await soon(); expect(u.state.later).toBe(true);
  engine.info = { version: '0.1.7' }; u.hear({ act: 'check' }); await soon(); expect(u.state).toMatchObject({ next: '0.1.7', notes: [] }); expect(u.state.later).toBeUndefined();
});
it('旧的、一样的和写法不对的版本都不算', async () => { for (const version of ['0.1.4', '0.1.3', '0.2.0-beta.1', '../x']) { const { u, engine } = make(); engine.info = { version }; u.tick(); await soon(); expect(u.state.phase).toBe('idle'); expect(u.state.checked).toBeTruthy(); } });
it('按间隔检查，关掉自动检查就不查；查不到半小时后再试', async () => {
  const { u, engine, env } = make(); u.tick(); await soon(); env.now += 5 * 36e5; u.tick(); await soon(); expect(engine.asked).toBe(1); env.now += 36e5; u.tick(); await soon(); expect(engine.asked).toBe(2);
  vi.spyOn(console, 'warn').mockImplementation(() => {}); engine.wrong = new Error('断网'); env.now += 6 * 36e5; u.tick(); await soon(); expect(u.state).toMatchObject({ phase: 'found' }); expect(u.state.error).toBeUndefined(); env.now += 31 * 6e4; u.tick(); await soon(); expect(engine.asked).toBe(4);
  u.hear({ set: { auto: false } }); env.now += 99 * 36e5; u.tick(); await soon(); expect(engine.asked).toBe(4); u.hear({ act: 'check' }); await soon(); expect(u.state.error).toBe('offline');
});
it('发布页上还没有能自动更新的版本，算是最新', async () => { const { u, engine } = make(); engine.wrong = Object.assign(new Error('404'), { code: 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND' }); u.hear({ act: 'check' }); await soon(); expect(u.state).toMatchObject({ phase: 'idle' }); expect(u.state.error).toBeUndefined(); });
it('下载坏了说明原因，还能再试；没下载好不能安装', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {}); const { u, engine } = make(); u.tick(); await soon(); u.hear({ act: 'install' }); expect(engine.quitAndInstall).not.toHaveBeenCalled();
  engine.wrong = new Error('sha512 checksum mismatch'); u.hear({ act: 'download' }); await soon(); expect(u.state).toMatchObject({ phase: 'found', error: 'checksum' }); engine.wrong = undefined; u.hear({ act: 'download' }); await soon(); expect(u.state.phase).toBe('ready'); expect(u.state.error).toBeUndefined();
});
it('安装前先收尾；没装上就恢复原来的', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {}); const { u, engine, env } = make(); u.tick(); await soon(); u.hear({ act: 'download' }); await soon(); u.hear({ act: 'install' }); expect(u.state.phase).toBe('installing'); await new Promise(r => setTimeout(r, 700));
  expect(env.stop).toHaveBeenCalledBefore(engine.quitAndInstall); expect(engine.quitAndInstall).toHaveBeenCalledWith(true, true); engine.emit('error', new Error('x')); await soon(); expect(env.back).toHaveBeenCalled(); expect(u.state).toMatchObject({ phase: 'found', error: 'install' });
});
it('自动下载和自动重启：电脑 10 分钟没人用才重启', async () => {
  const { u, engine, env, kept } = make({ old: true, seen: '0.1.4', prefs: { download: true, restart: true, every: 5, x: 1 } }); expect(u.state.prefs).toEqual({ auto: true, every: 6, channel: 'stable', pop: true, download: true, restart: true }); u.tick(); await soon(); expect(u.state.phase).toBe('ready');
  env.idle = 599; u.tick(); expect(u.state.phase).toBe('ready'); env.idle = 600; u.tick(); expect(u.state.phase).toBe('installing'); await new Promise(r => setTimeout(r, 700)); expect(engine.quitAndInstall).toHaveBeenCalled(); engine.emit('error', new Error('收尾')); await soon();
  u.hear({ set: { channel: 'beta' } }); expect(engine.allowPrerelease).toBe(true); expect(kept.prefs.channel).toBe('beta');
});
it('更新后第一次打开给看说明，新装的不给', async () => {
  const a = make({ old: true, seen: '0.1.2' }); expect(a.u.state.fresh).toBe(true); expect(a.u.state.notes.map((n: any) => n.version)).toEqual(releases.map(r => r.version).filter(v => !['0.1.0', '0.1.1', '0.1.2'].includes(v))); a.u.hear({ act: 'seen' }); expect(a.kept.seen).toBe('0.1.4'); expect(a.u.state.fresh).toBeUndefined();
  expect(make({ old: true }).u.state.notes).toHaveLength(1); const c = make({ old: false }); expect(c.u.state.fresh).toBeUndefined(); expect(c.kept.seen).toBe('0.1.4');
});
