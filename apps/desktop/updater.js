import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import electronUpdater from 'electron-updater';
import { isVersion, newer, readReleases, readUpdatePrefs, UPDATE_USUAL } from '../../packages/shared/src/updates.ts';
import history from '../../packages/shared/src/releases.json' with { type: 'json' };

/* 查新版本、下载和安装。只从 app-update.yml 里写的 GitHub 仓库取，文件的校验值不对就不装。
   打包时和用到的组件合成一个文件 dist/updater.js */
const HOUR = 36e5, IDLE = 600, AGAIN = HOUR / 2;
/** 发布页上还没有能自动更新的版本 */
const NONE = new Set(['ERR_UPDATER_CHANNEL_FILE_NOT_FOUND', 'ERR_UPDATER_NO_PUBLISHED_VERSIONS']);
const notesIn = v => { try { return readReleases(JSON.parse(v)); } catch { return []; } };

/**
 * version 是现在这一版；saved 是上次存的设置；save 存设置；tell 把情况告诉页面；
 * idleFor 是电脑多少秒没人动；stop 收尾停掉服务，back 是没装成时再启动起来
 */
export function makeUpdater({ version, saved, save, tell, idleFor, stop, back, engine = electronUpdater.autoUpdater, now = Date.now, cache = process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'openmarket-desktop-updater', 'pending') }) {
  let prefs = { ...UPDATE_USUAL, ...readUpdatePrefs(saved.prefs) }, tried = 0, failed = false, later = saved.later, said = 0;
  const seen = isVersion(saved.seen) ? saved.seen : undefined, all = readReleases(history), fresh = saved.old && seen !== version && (!seen || newer(version, seen));
  let state = { version, phase: 'idle', prefs, ...(fresh && { fresh: true, notes: seen ? all.filter(r => newer(r.version, seen)) : all.slice(0, 1) }) };
  if (!fresh && seen !== version) save({ seen: version });
  // 装好以后，下载的安装包就用不着了
  if (fresh && cache) setTimeout(() => { /* 刚打开时安装程序还没退出，删不掉 */ if (!['downloading', 'ready', 'installing'].includes(state.phase)) void rm(cache, { recursive: true, force: true, maxRetries: 5, retryDelay: 1000 }).catch(() => {}); }, 30_000).unref?.();
  const put = v => { state = { ...state, ...v }; for (const k of Object.keys(state)) if (state[k] === undefined) delete state[k]; tell(state); };
  engine.autoDownload = false; engine.autoInstallOnAppQuit = false; engine.allowDowngrade = false; engine.logger = null; engine.allowPrerelease = prefs.channel === 'beta';
  engine.on('error', e => { if (state.phase === 'installing') void undo(e); });
  engine.on('download-progress', p => { const n = Math.max(0, Math.min(100, +p.percent || 0)); if (state.phase === 'downloading' && (now() - said > 400 || n >= 100)) { said = now(); put({ percent: n }); } });

  async function check(byHand) {
    if (state.phase !== 'idle' && state.phase !== 'found') return; tried = now(); const before = state.phase === 'found' ? state.next : undefined;
    if (byHand && !before) put({ phase: 'checking', error: undefined });
    try {
      const got = await engine.checkForUpdates(), info = got?.updateInfo, next = info?.version; failed = false; if (state.phase === 'downloading' || state.phase === 'installing') return;
      if (isVersion(next) && newer(next, version)) {
        const notes = notesIn(info.releaseNotes).filter(r => newer(r.version, version) && !newer(r.version, next));
        put({ phase: 'found', next, notes, later: later === next || undefined, fresh: undefined, error: undefined, checked: now() }); if (prefs.download) void download();
      } else put({ phase: 'idle', next: undefined, notes: state.fresh ? state.notes : undefined, error: undefined, checked: now() });
    } catch (e) {
      if (NONE.has(e?.code)) { failed = false; return put({ phase: 'idle', next: undefined, error: undefined, checked: now() }); }
      failed = true; console.warn('更新没有查到', e?.code ?? '', String(e?.message ?? e).split('\n')[0]); put({ phase: before ? 'found' : 'idle', error: byHand ? 'offline' : undefined });
    }
  }
  async function download() {
    if (state.phase !== 'found') return; put({ phase: 'downloading', percent: 0, error: undefined });
    try { await engine.downloadUpdate(); put({ phase: 'ready', percent: undefined }); }
    catch (e) { console.warn('新版本没有下载成功', String(e?.message ?? e).split('\n')[0]); put({ phase: 'found', percent: undefined, error: /sha512|checksum/i.test(String(e?.message)) ? 'checksum' : 'download' }); }
  }
  let guard;
  async function install() {
    if (state.phase !== 'ready') return; put({ phase: 'installing', error: undefined });
    // 等页面看到“正在安装”，再收尾。数据库要先好好关上
    await new Promise(r => setTimeout(r, 600)); await stop(); guard = setTimeout(() => void undo(new Error('安装程序没有启动')), 20_000);
    engine.quitAndInstall(true, true);
  }
  async function undo(e) { clearTimeout(guard); if (state.phase !== 'installing') return; console.warn('更新没有装上', String(e?.message ?? e).split('\n')[0]); state = { ...state, phase: 'found', error: 'install' }; engine.quitAndInstallCalled = false; await back(); tell(state); }

  const acts = { check: () => check(true), download, install, seen: () => { save({ seen: version }); put({ fresh: undefined, ...(state.phase === 'idle' && { notes: undefined }) }); }, later: () => { later = state.next; save({ later }); put({ later: true }); } };
  function set(v) {
    const was = prefs; prefs = { ...prefs, ...readUpdatePrefs(v) }; save({ prefs }); put({ prefs }); engine.allowPrerelease = prefs.channel === 'beta';
    if (was.channel !== prefs.channel && (state.phase === 'idle' || state.phase === 'found')) { put({ phase: 'idle', next: undefined, notes: undefined }); void check(true); }
    else if (prefs.download && !was.download) void download();
  }
  /** 每分钟看一次。电脑睡过去再醒来也能接上 */
  function tick() {
    if (prefs.auto && now() - tried >= (failed ? Math.min(AGAIN, prefs.every * HOUR) : prefs.every * HOUR)) void check(false);
    if (prefs.download && prefs.restart && state.phase === 'ready' && idleFor() >= IDLE) void install();
  }
  return { hear: m => { if (m && typeof m.act === 'string' && Object.hasOwn(acts, m.act)) void acts[m.act](); else if (m?.set) set(m.set); }, say: () => tell(state), tick, get state() { return state; } };
}
