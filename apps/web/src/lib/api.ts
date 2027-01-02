import { via } from './via.ts';
import { takeEarly } from './early.ts';
import type { Me, SyncState, UpdateAct, UpdatePrefs, UpdateState, Channel, EconPage, EconRemind, OptionBoard, OptionCoin, OutsideState, Payouts, YieldDay, YieldArea, Dividend, Ipo, SentLog, DrawingPatch, FlowPage, Alert, AlertEvent, AlertInput, Candle, Drawing, Flags, HistoryPage, Instrument, Notes, Script, SymbolId, Template, WatchList, Company, Earning, OiPeriod, PointPage, QuoteBoard, Tone, BackupInfo, DiskFreed, DiskUse, PagePatch, PageSettings, SavedPage, ScanInterval, ScanResult, ScriptScan } from '@om/shared';
import { WINDOW } from './elsewhere.ts';
import { EN, house, houseBack, say } from './words.ts';
import { plainError } from '../../../../packages/shared/src/words.ts';

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try { res = (init ? undefined : await takeEarly(path)) ?? await fetch(path, { ...init, headers: { ...init?.headers, 'x-om-window': WINDOW } }); } catch { throw new Error('连不上本机服务，请确认 OpenMarket 正在运行'); }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error((body?.error && say(plainError(body.error))) ?? `请求失败（${res.status}）`);
  return body as T;
}
const query = (o: Record<string, string | number>) => new URLSearchParams(Object.entries(o).map(([k, v]) => [k, String(v)])).toString();

export const getInstruments = () => request<Instrument[]>('/api/instruments').then(all => EN ? all.map(named) : all);
/** 美股正股要自己填的密钥。给的是状态，密钥本身不会送回来 */
type Board = import('@om/shared').KeyBoard;
export const getKeys = () => request<Board>('/api/keys');
export const putKey = (id: string, key: string, secret: string) => request<Board>(`/api/keys/${id}`, send('PUT', { key, secret }));
export const dropKey = (id: string) => request<Board>(`/api/keys/${id}`, { method: 'DELETE' });
/** 股票先用哪家，空着是原来的次序 */
/** 把密钥加密同步到自己的手机 */
export const shareKeys = (on: boolean) => request<Board>('/api/keys-share', send('PUT', { on }));
export const firstKey = (id = '') => request<Board>('/api/keys-first', send('POST', { id }));
export const findStocks = (q: string, signal?: AbortSignal) => request<Instrument[]>(`/api/stocks/find?${query({ q })}`, { ...(signal && { signal }) }).then(all => EN ? all.map(named) : all);
export const pickStock = (code: string) => request<Instrument>('/api/stocks/pick', send('POST', { code })).then(i => EN ? named(i) : i);
const named = (i: Instrument): Instrument => ({ ...i, name: say(i.name) });
/** 比值和价差不在品种列表里，单独问后台，小数位才准 */
export const getRatio = (symbol: SymbolId) => request<Instrument>(`/api/ratio?${query({ symbol })}`).then(i => EN ? named(i) : i);
export const getPage = (symbol: SymbolId, interval: string, to?: number, signal?: AbortSignal, limit = 1000, quiet = false) => request<HistoryPage>(`/api/candles?${query({ symbol, interval, limit, ...(to === undefined ? {} : { to }), ...(quiet && { quiet: 1 }) })}`, { signal }).then(p => via.note(symbol, interval, p));
/** 只要本机存着的，不等交易所。没有就是空的 */
export const getStored = async (symbol: SymbolId, interval: string, signal?: AbortSignal): Promise<Candle[]> => via.note(symbol, interval, await request<HistoryPage>(`/api/candles?${query({ symbol, interval, stored: 1 })}`, { signal })).candles;
export const getSince = async (symbol: SymbolId, interval: string, from: number): Promise<Candle[]> => via.note(symbol, interval, await request<HistoryPage>(`/api/candles?${query({ symbol, interval, from })}`)).candles;
export const getPush = (id?: string) => request<import('@om/shared').PushState>(`/api/push${id ? `?${query({ id })}` : ''}`);
export const testPush = () => request<{ sent: number }>('/api/push-test', { method: 'POST' });
/** 最近 24 小时每小时的收盘价。null 是还在取 */
export const getSparks = (symbols: SymbolId[]) => request<Record<SymbolId, number[] | null>>('/api/sparks', send('POST', { symbols }));
export const getDrawings = (symbol: SymbolId) => request<Drawing[]>(`/api/drawings?${query({ symbol })}`);
/** 送改过的几条，拿回合好的全部 */
export const patchDrawings = (symbol: SymbolId, patch: DrawingPatch) => request<Drawing[]>(`/api/drawings?${query({ symbol })}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(patch) });
/** 图片存在本机，按内容取名 */
export const putImage = (body: Blob) => request<{ id: string }>('/api/images', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body });
export const getScripts = () => request<Script[]>('/api/scripts');
export const putScript = (s: Script) => { const body = JSON.stringify(s); return request<unknown>(`/api/scripts/${s.id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body, keepalive: body.length < 20_000 }); };
export const deleteScript = (id: string) => request<unknown>(`/api/scripts/${id}`, { method: 'DELETE' });
export interface AlertState { alerts: Alert[]; /** 最新的在前 */ events: AlertEvent[]; /** 桌面通知发不出去的原因 */ toast: string; /** 提醒声音多大，0 到 100 */ volume: number; /** 最近一次行情中断。left 是没法补查的条数 */ gap?: { from: number; to: number; hits: number; left: number } }
export const getAlerts = () => request<AlertState>('/api/alerts').then(s => ({ ...s, toast: say(s.toast), events: s.events.map(eventIn), alerts: s.alerts.map(a => a.error ? { ...a, error: say(a.error) } : a) }));
/** 触发时后台写好的中文，换成现在的语言 */
export const eventIn = (e: AlertEvent): AlertEvent => ({ ...e, title: say(e.title), text: say(e.text) });
export const putAlert = (a: AlertInput) => request<unknown>(`/api/alerts/${a.id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(a) });
export const deleteAlert = (id: string) => request<unknown>(`/api/alerts/${id}`, { method: 'DELETE' });
export const clearEvents = () => request<unknown>('/api/alert-events', { method: 'DELETE' });
export const stopTone = () => request<unknown>('/api/alert-sound', { method: 'DELETE' });
export const playTone = (tone: Tone, seconds: number, volume?: number) => request<{ error: string }>('/api/alert-sound', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tone, seconds, volume }) });
export const putVolume = (volume: number) => request<unknown>('/api/alert-volume', send('PUT', { volume }));
/** 没有季报的是 null */
export const getCompany = async (symbol: SymbolId, signal?: AbortSignal) => (await request<{ company: Company | null }>(`/api/company?${query({ symbol })}`, { signal })).company;
export const testAlert = () => request<{ error: string }>('/api/alert-test', { method: 'POST' }).then(r => ({ error: say(r.error) }));
export const getWatchlists = () => request<WatchList[]>('/api/watchlists').then(all => EN ? all.map(l => l.id === 'main' ? { ...l, name: house(l.name), items: l.items.map(house) } : l) : all);
export const getFlags = () => request<Flags>('/api/flags');
export const putFlags = (flags: Flags) => request<Flags>('/api/flags', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(flags) });
export const getNotes = () => request<Notes>('/api/notes');
export const putNotes = (notes: Notes) => request<Notes>('/api/notes', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(notes) });
export const putWatchlist = ({ id, name, items }: WatchList) => request<unknown>(`/api/watchlists/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(EN && id === 'main' ? { name: houseBack(name), items: items.map(houseBack) } : { name, items }) });
export const deleteWatchlist = (id: string) => request<unknown>(`/api/watchlists/${id}`, { method: 'DELETE' });
/** 品种的行业编号。先返回知道的，left 是还在取的 */
/** 每个价位的真实买卖量。have 是已经有了多早的，after 是新的从哪一分钟开始要 */
export const getFlow = (symbol: SymbolId, from: number, have?: number, after?: number, signal?: AbortSignal) => request<FlowPage>(`/api/flow?${query({ symbol, from, ...(have !== undefined && { have }), ...(after !== undefined && { after }) })}`, signal && { signal });
/** 一批品种的财报日期，边取边给，left 是还剩几家 */
export const getEarnings = (symbols: SymbolId[], signal?: AbortSignal) => request<{ rows: Record<SymbolId, Earning | null>; left: number }>('/api/earnings', send('POST', { symbols }, signal));
/** 资金费率和持仓量的历史，早于 to 的一页 */
export const getPoints = (symbol: SymbolId, kind: 'funding' | 'oi', period: OiPeriod, to?: number, signal?: AbortSignal) => request<PointPage>(`/api/points?${query({ symbol, kind, ...(kind === 'oi' && { period }), ...(to !== undefined && { to }) })}`, { signal });
export const getIndustries = (symbols: SymbolId[], signal?: AbortSignal) => request<{ rows: Record<SymbolId, string | null>; left: number }>('/api/industries', send('POST', { symbols }, signal));
export const getQuotes = (signal?: AbortSignal) => request<QuoteBoard>('/api/quotes', signal && { signal });
const send = (method: string, body: unknown, signal?: AbortSignal): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), ...(signal && { signal }) });
/** 让后台算一批品种的指标，先返回已经算好的，过一会儿再来问 */
export const scan = (symbols: SymbolId[], interval: ScanInterval, signal?: AbortSignal) => request<ScanResult>('/api/scan', send('POST', { symbols, interval }, signal));
/** 用脚本算一批品种，和上面一样边算边问 */
export const getPayouts = (symbol: SymbolId, signal?: AbortSignal) => request<{ payouts: Payouts | null }>(`/api/payouts?${query({ symbol })}`, signal ? { signal } : {});
export const getEcon = () => request<EconPage>('/api/econ');
export const getRemind = () => request<EconRemind>('/api/econ-remind');
export const putRemind = (r: EconRemind) => request<EconRemind>('/api/econ-remind', send('PUT', r));
/** 不写日期是最近的，写了是那天和它前面十天的 */
export const getYields = (area: YieldArea = 'us', day?: string, signal?: AbortSignal) => request<YieldDay[]>(`/api/yields?area=${area}${day ? `&day=${day}` : ''}`, signal ? { signal } : {});
export const getDividends = (symbols: SymbolId[], signal?: AbortSignal) => request<{ rows: Record<SymbolId, Dividend | null>; left: number }>('/api/dividends', send('POST', { symbols }, signal));
export const getIpos = () => request<{ at: number; list: Ipo[] }>('/api/ipos');
export const getOutsideLog = () => request<SentLog[]>('/api/outside-log');
export const clearOutsideLog = () => request<SentLog[]>('/api/outside-log', { method: 'DELETE' });
export const getOptions = (coin: OptionCoin, signal?: AbortSignal) => request<OptionBoard>(`/api/options?${query({ coin })}`, signal ? { signal } : {});
/** 发到邮箱、手机这些地方的设置。填过的密码不会再送回来 */
export const getOutside = () => request<OutsideState>('/api/outside');
export const putOutsideAll = (all: boolean) => request<OutsideState>('/api/outside', send('PUT', { all }));
export const putOutside = (id: Channel, on: boolean, values: Record<string, string>) => request<OutsideState>(`/api/outside/${id}`, send('PUT', { on, values }));
export const forgetOutside = (id: Channel) => request<OutsideState>(`/api/outside/${id}`, { method: 'DELETE' });
export const testOutside = (id: Channel) => request<{ error: string }>(`/api/outside/${id}/test`, { method: 'POST' });
export const findChats = () => request<{ chats: { id: string; name: string }[]; error: string }>('/api/outside-chats');
export const scanScript = (script: string, symbols: SymbolId[], interval: ScanInterval, signal?: AbortSignal) => request<ScriptScan>('/api/scan-script', send('POST', { script, symbols, interval }, signal));
export const getNet = () => request<import('@om/shared').NetState>('/api/net');
export const putNet = (mode: import('@om/shared').NetMode, url: string) => request<import('@om/shared').NetState>('/api/net', send('PUT', { mode, url }));
export const testNet = () => request<import('@om/shared').NetTry[]>('/api/net/test', { method: 'POST' });
/** 还没连上的几家马上再试 */
export const retryMarket = () => request<{ done: true }>('/api/retry', { method: 'POST' });
export const getRecovered = () => request<{ got: import('@om/shared').Recovered | null }>('/api/recovered');
export const dropRecovered = () => request<unknown>('/api/recovered', { method: 'DELETE' });
/** 全部内容做成一个文件，能带到别的电脑或手机 */
export const getBackupFile = () => request<{ app: 'openmarket'; at: number }>('/api/backup-file');
export const takeBackupFile = (file: unknown) => request<{ page: PageSettings | null }>('/api/backup-file', send('POST', file));
export const getBackups = () => request<{ list: BackupInfo[]; /** 自动备份没存成的原因 */ error: string }>('/api/backups');
export const getUpdate = () => request<UpdateState | null>('/api/update');
export const actUpdate = (body: { act: UpdateAct } | { set: Partial<UpdatePrefs> }) => request<UpdateState | null>('/api/update', send('POST', body));
export const getMe = () => request<Me>('/api/me');
export const putMe = (patch: Partial<Me>) => request<Me>('/api/me', send('PUT', patch));
export const getSync = () => request<SyncState>('/api/sync');
export const getPair = () => request<{ text: string }>('/api/sync/pair');
export const createSync = (host: string, code: string) => request<SyncState>('/api/sync/create', send('POST', { host, code }));
export const joinSync = (text: string) => request<SyncState>('/api/sync/join', send('POST', { text }));
export const getInvite = () => request<{ text: string }>('/api/sync/invite');
export const acceptSync = (text: string) => request<SyncState>('/api/sync/accept', send('POST', { text }));
export const leaveSync = () => request<SyncState>('/api/sync/leave', send('POST', {}));
export const endSync = () => request<SyncState>('/api/sync/end', send('POST', {}));
export const getDisk = () => request<DiskUse>('/api/disk');
export const clearDisk = () => request<DiskFreed>('/api/disk/clear', { method: 'POST' });
export const saveBackup = () => request<unknown>('/api/backups', { method: 'POST' });
export const getSettings = () => request<SavedPage>('/api/page', { signal: AbortSignal.timeout(4000) });
/** keepalive 是页面关掉后也要送到 */
export const patchSettings = (v: PagePatch, keepalive = false) => request<{ was: number; rev: number }>('/api/page', { ...send('PATCH', v), keepalive });
export const restoreBackup = (id: string) => request<{ page: PageSettings | null }>(`/api/backups/${id}/restore`, { method: 'POST' });
export const getTemplates = () => request<Template[]>('/api/templates');
export const putTemplate = (t: Template) => request<unknown>(`/api/templates/${t.id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(t), keepalive: JSON.stringify(t).length < 20_000 });
export const deleteTemplate = (id: string) => request<unknown>(`/api/templates/${id}`, { method: 'DELETE' });

export const readTradingView = (url: string, signal: AbortSignal) =>
  request<import('@om/shared').SharedList>('/api/import/tradingview', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url }), signal
  });
