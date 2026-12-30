import { createHmac } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { createTransport } from 'nodemailer';
import { CHANNELS, OUTSIDE_FIELDS, type Channel, type OutsideState, type SentLog, type SentState } from '@om/shared';

/** 一条要发出去的。经济数据的提醒没有品种 */
export interface Away { title: string; text: string; time: number; symbol?: string; code?: string; interval?: string; price?: string; /** 提醒记录里的编号 */ event?: number }
type Values = Record<string, string>;
interface Saved { all: boolean; /** 自己动过“所有提醒都发” */ chose?: boolean; channels: Partial<Record<Channel, { on: boolean; values: Values }>> }
interface Job { note: Away; tries: number; log?: SentLog }
interface Line { jobs: Job[]; busy: boolean; timer?: NodeJS.Timeout | undefined; sent?: number; error?: string }
/** 重试也没用的错，比如密码不对 */
class Refused extends Error { readonly after: number | undefined; readonly final: boolean; constructor(text: string, final: boolean, after?: number) { super(text); this.final = final; this.after = after; } }

const WAITS = [5_000, 30_000, 120_000, 600_000], MOST = 50, LOGS = 100, NAMES = Object.keys(CHANNELS) as Channel[];
const isUrl = (v: string, secure: boolean) => { try { const u = new URL(v); return (u.protocol === 'https:' || !secure && u.protocol === 'http:') && !u.username; } catch { return false; } };
const isMail = (v: string) => /^[^\s@,;<>"]+@[^\s@,;<>"]+$/.test(v);
/** 填得对不对，返回哪里不对 */
export function wrongValues(c: Channel, v: Values): string {
  for (const [k, f] of Object.entries(OUTSIDE_FIELDS[c])) { if (!v[k] && !f.optional) return `还没填${f.name}`; if (f.options && v[k] && !Object.hasOwn(f.options, v[k])) return `${f.name}不对`; }
  if (c === 'mail') { if (!/^[\w.-]+$/.test(v.host!)) return '发信服务器不对，例如 smtp.qq.com'; if (!/^\d{1,5}$/.test(v.port!) || +v.port! < 1 || +v.port! > 65535) return '端口不对，一般是 465 或 587'; if (!isMail(v.user!) || v.to && !v.to.split(/[,，;；\s]+/).filter(Boolean).every(isMail)) return '邮箱地址不对'; }
  if (c === 'push') { if (!isUrl(v.server!, false)) return '服务器要写完整的网址'; if (!/^[\w-]{1,64}$/.test(v.topic!)) return '主题名只能用字母、数字、横线和下划线'; }
  if (c === 'hook' && !isUrl(v.url!, false)) return '网址要以 https:// 或 http:// 开头';
  if (c === 'telegram') { if (!/^\d+:[\w-]{20,}$/.test(v.token!)) return '机器人令牌不对，要从 @BotFather 完整复制'; if (!/^(-?\d+|@\w+)$/.test(v.chat!)) return '聊天编号是一串数字，或者 @ 开头的频道名'; }
  if (c === 'discord' && !/^https:\/\/(\w+\.)?discord(app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(v.url!)) return 'Webhook 网址不对，要从 Discord 完整复制';
  return '';
}
export type SendMail = (v: Values, subject: string, text: string) => Promise<void>;
const sendMail: SendMail = async (v, subject, text) => {
  // 465 一开始就加密，别的端口先连上再加密。不加密的不发
  const secure = v.port === '465', t = createTransport({ host: v.host!, port: +v.port!, secure, requireTLS: !secure, auth: { user: v.user!, pass: v.pass! }, connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 20_000, disableFileAccess: true, disableUrlAccess: true });
  try { await t.sendMail({ from: { name: 'OpenMarket', address: v.user! }, to: (v.to || v.user!).split(/[,，;；\s]+/).filter(Boolean), subject, text }); } catch (e) {
    const { code, responseCode } = e as { code?: string; responseCode?: number };
    if (code === 'EAUTH' || responseCode === 535) throw new Refused('邮箱不认这个授权码。多数邮箱要在网页里开启 SMTP，再用它给的授权码，不是登录密码', true);
    if (responseCode && responseCode >= 500) throw new Refused(`邮箱拒收，代码 ${responseCode}`, true);
    throw new Refused(code === 'EDNS' || code === 'ENOTFOUND' ? '找不到这个发信服务器' : '连不上发信服务器', false);
  } finally { t.close(); }
};

/** 把提醒发到邮箱、手机这些地方。默认全关，自己填好才会发。填的内容只存在本机单独的一个文件里，不进备份，也不再发给页面 */
export class Outside {
  readonly #file: string | undefined; readonly #fetch: typeof fetch; readonly #mail: SendMail; readonly #waits: readonly number[]; #saved: Saved = { all: false, channels: {} }; readonly #lines = new Map<Channel, Line>(NAMES.map(c => [c, { jobs: [], busy: false }])); #stopped = false;
  constructor(file?: string, get: typeof fetch = fetch, mail: SendMail = sendMail, waits: readonly number[] = WAITS) {
    this.#file = file; this.#fetch = get; this.#mail = mail; this.#waits = waits;
    if (file) try { const old = JSON.parse(readFileSync(`${file}.log`, 'utf8')) as SentLog[]; if (Array.isArray(old)) this.#logs = old.slice(-LOGS).map(l => ({ ...l, to: Object.fromEntries(Object.entries(l.to).map(([c, x]) => [c, x.state === 'wait' || x.state === 'retry' ? { ...x, state: 'off' as const, error: '软件关掉了，没有发完' } : x])) })); this.#next = Math.max(0, ...this.#logs.map(l => l.id)) + 1; } catch { /* 还没有发过 */ }
    if (file) try { const v = JSON.parse(readFileSync(file, 'utf8')) as Saved; this.#saved = { all: v.all === true, ...(v.chose && { chose: true }), channels: Object.fromEntries(NAMES.flatMap(c => { const s = v.channels?.[c]; return s?.values ? [[c, { on: s.on === true, values: Object.fromEntries(Object.entries(s.values).filter(([k, x]) => Object.hasOwn(OUTSIDE_FIELDS[c], k) && typeof x === 'string')) }]] : []; })) }; } catch { /* 第一次用，还没有 */ }
  }
  /** 最近每次触发发得怎么样，新的在前 */
  #logs: SentLog[] = []; #next = 1; #later: NodeJS.Timeout | undefined;
  logs(): SentLog[] { return [...this.#logs].reverse(); }
  clearLogs() { this.#logs = this.#logs.filter(l => Object.values(l.to).some(x => x.state === 'wait' || x.state === 'retry')); this.#store(); }
  #mark(job: Job | undefined, c: Channel, state: SentState, error?: string) { if (!job?.log) return; job.log.to[c] = { state, tries: job.tries, at: Date.now(), ...(error && { error }) }; this.#later ??= setTimeout(() => this.#store(), 500).unref(); }
  #store() { clearTimeout(this.#later); this.#later = undefined; if (this.#file) try { mkdirSync(dirname(this.#file), { recursive: true }); writeFileSync(`${this.#file}.log`, JSON.stringify(this.#logs)); } catch (e) { console.warn('发送记录没有存下来', (e as Error).message); } }
  #keep(next: Saved) { if (this.#file) { mkdirSync(dirname(this.#file), { recursive: true }); writeFileSync(`${this.#file}.new`, JSON.stringify(next)); renameSync(`${this.#file}.new`, this.#file); } this.#saved = next; }

  state(): OutsideState {
    return { all: this.#saved.all, channels: Object.fromEntries(NAMES.map(c => {
      const s = this.#saved.channels[c], l = this.#lines.get(c)!, fields = Object.entries(OUTSIDE_FIELDS[c]);
      return [c, { on: !!s?.on, values: Object.fromEntries(fields.filter(([, f]) => !f.secret).map(([k, f]) => [k, s?.values[k] ?? f.usual ?? ''])), filled: fields.filter(([k, f]) => f.secret && s?.values[k]).map(([k]) => k), waiting: l.jobs.length, ...(l.sent && { sent: l.sent }), ...(l.error && { error: l.error }) }];
    })) as OutsideState['channels'] };
  }
  setAll(all: boolean) { this.#keep({ ...this.#saved, all, chose: true }); }
  /** 没送来的秘密照旧，空的是清掉。返回哪里不对。关着的时候可以没填完 */
  set(c: Channel, on: boolean, given: Values): string {
    const fields = OUTSIDE_FIELDS[c], old = this.#saved.channels[c]?.values ?? {}, values: Values = {};
    for (const [k, f] of Object.entries(fields)) { const v = given[k]?.trim(); values[k] = v ?? old[k] ?? f.usual ?? ''; }
    // 换了服务器，原来的密码不能跟着送过去
    const place = c === 'mail' ? 'host' : c === 'push' ? 'server' : c === 'hook' ? 'url' : ''; if (place && old[place] && values[place] !== old[place]) for (const [k, f] of Object.entries(fields)) if (f.secret && k !== place && given[k] === undefined) values[k] = '';
    const bad = wrongValues(c, values); if (on && bad) return bad;
    // 填好第一个就默认都发，不然试发收得到，真的提醒却不来。自己选过的照他选的
    const first = on && !this.#saved.chose && !NAMES.some(n => this.#saved.channels[n]?.on);
    this.#keep({ ...this.#saved, ...(first && { all: true }), channels: { ...this.#saved.channels, [c]: { on, values } } }); const l = this.#lines.get(c)!; delete l.error; if (!on) this.#drop(c, l); return '';
  }
  /** 清空这一项填过的全部内容 */
  forget(c: Channel) { const { [c]: _, ...channels } = this.#saved.channels; this.#keep({ ...this.#saved, channels }); const l = this.#lines.get(c)!; this.#drop(c, l); delete l.error; delete l.sent; }
  #drop(c: Channel, l: Line) { clearTimeout(l.timer); l.timer = undefined; for (const j of l.jobs) this.#mark(j, c, 'off', this.#stopped ? '软件关掉了，没有发完' : '这种通知关掉了'); l.jobs = []; }
  stop() { this.#stopped = true; for (const [c, l] of this.#lines) this.#drop(c, l); this.#store(); }

  /** forced 是这条提醒自己勾了要发 */
  send(note: Away, forced: boolean) {
    if (!forced && !this.#saved.all) return;
    const on = NAMES.filter(c => this.#saved.channels[c]?.on); if (!on.length) return; const log: SentLog = { id: this.#next++, ...(note.event !== undefined && { event: note.event }), time: note.time, title: note.title.slice(0, 200), to: {} }; this.#logs = [...this.#logs, log].slice(-LOGS);
    for (const c of on) { const l = this.#lines.get(c)!, job: Job = { note, tries: 0, log }; if (l.jobs.length >= MOST) { l.error = '积压太多，有几条没有发'; this.#mark(job, c, 'bad', '积压太多，没有发'); continue; } l.jobs.push(job); this.#mark(job, c, 'wait'); void this.#run(c, l); }
  }
  /** 马上发一条试试，不重试。返回没发成的原因 */
  async test(c: Channel, note: Away): Promise<string> {
    const v = this.#saved.channels[c]?.values ?? {}, bad = wrongValues(c, v), l = this.#lines.get(c)!; if (bad) return bad;
    try { await this.#one(c, v, note); l.sent = Date.now(); delete l.error; return ''; } catch (e) { return this.#clean((e as Error).message, v, c); }
  }
  /** 给 Telegram 机器人发过消息的人和群，用来填聊天编号 */
  async chats(): Promise<{ chats: { id: string; name: string }[]; error: string }> {
    const v = this.#saved.channels.telegram?.values ?? {}; if (!v.token) return { chats: [], error: '先填机器人令牌并保存' };
    try {
      const all = JSON.parse(await this.#post(`https://api.telegram.org/bot${v.token}/getUpdates`, '{}')) as { result?: Record<string, { chat?: { id?: number; title?: string; first_name?: string; username?: string } }>[] }, out = new Map<string, string>();
      for (const u of all.result ?? []) for (const x of Object.values(u)) { const c = x?.chat; if (c?.id) out.set(String(c.id), (c.title ?? c.first_name ?? c.username ?? '').slice(0, 60)); }
      return { chats: [...out].map(([id, name]) => ({ id, name })), error: out.size ? '' : '没有找到。先在 Telegram 里给你的机器人发一句话，再点一次' };
    } catch (e) { return { chats: [], error: this.#clean((e as Error).message, v, 'telegram') }; }
  }
  async #run(c: Channel, l: Line) {
    if (l.busy || l.timer) return; l.busy = true;
    try {
      while (l.jobs.length && !this.#stopped) {
        const job = l.jobs[0]!, s = this.#saved.channels[c]; if (!s?.on) break;
        try { await this.#one(c, s.values, job.note); job.tries++; this.#mark(job, c, 'ok'); l.sent = Date.now(); delete l.error; if (l.jobs[0] === job) l.jobs.shift(); } catch (e) {
          if (l.jobs[0] !== job) continue; const { final, after } = e as Refused, why = this.#clean((e as Error).message, s.values, c), wait = this.#waits[job.tries++];
          if (final || wait === undefined) { l.error = `没有发成：${why}`; this.#mark(job, c, 'bad', why); l.jobs.shift(); continue; }
          l.error = `正在重试：${why}`; this.#mark(job, c, 'retry', why); l.timer = setTimeout(() => { l.timer = undefined; void this.#run(c, l); }, Math.max(wait, Math.min(after ?? 0, 6e5))); l.timer.unref(); return;
        }
      }
    } finally { l.busy = false; }
  }
  /** 原因里不能带出密码和网址 */
  #clean(text: string, v: Values, c: Channel) { let t = text; for (const [k, f] of Object.entries(OUTSIDE_FIELDS[c])) if (f.secret && v[k]) t = t.replaceAll(v[k], '***'); return t.slice(0, 300); }
  async #post(url: string, body: string, headers: Record<string, string> = {}) {
    let r: Response; try { r = await this.#fetch(url, { method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json', 'user-agent': 'OpenMarket/1.0', ...headers }, body, signal: AbortSignal.timeout(15_000) }); } catch (e) { throw new Refused((e as Error).name === 'TimeoutError' ? '等了 15 秒没有回应' : '连不上对方的服务器', false); }
    const text = await r.text().catch(() => ''); if (r.ok) return text;
    const after = Number(r.headers.get('retry-after')); throw new Refused(r.status === 401 || r.status === 403 || r.status === 404 ? `对方不认，代码 ${r.status}。检查填的内容对不对` : `对方返回错误，代码 ${r.status}`, r.status < 500 && r.status !== 429 && r.status !== 408, after > 0 ? after * 1000 : undefined);
  }
  async #one(c: Channel, v: Values, n: Away) {
    const title = n.title.replace(/[\r\n]+/g, ' '), when = new Date(n.time).toLocaleString('sv-SE', { hour12: false }), body = [...n.price ? [`现价 ${n.price.replace(/\B(?=(\d{3})+(?!\d))(?<!\.\d*)/g, ',')}`] : [], n.text, when].filter(Boolean).join('\n'), all = `${title}\n${body}`;
    if (c === 'mail') return this.#mail(v, title, body);
    if (c === 'push') { await this.#post(v.server!.replace(/\/+$/, ''), JSON.stringify({ topic: v.topic, title, message: body, tags: ['bell'] }), v.token ? { authorization: `Bearer ${v.token}` } : {}); return; }
    if (c === 'telegram') { await this.#post(`https://api.telegram.org/bot${v.token}/sendMessage`, JSON.stringify({ chat_id: v.chat, text: all.slice(0, 4000) })); return; }
    // 不让消息里的 @everyone 真的去叫人
    if (c === 'discord') { await this.#post(v.url!, JSON.stringify({ content: all.slice(0, 1900), allowed_mentions: { parse: [] } })); return; }
    const data = v.format === 'feishu' ? { msg_type: 'text', content: { text: all } } : v.format === 'wecom' ? { msgtype: 'text', text: { content: all } } : { app: 'OpenMarket', title, text: n.text, ...(n.symbol && { symbol: n.symbol, ticker: n.code, interval: n.interval, price: Number(n.price) }), time: new Date(n.time).toISOString() }, json = JSON.stringify(data);
    const got = await this.#post(v.url!, json, v.key ? { 'x-openmarket-signature': `sha256=${createHmac('sha256', v.key).update(json).digest('hex')}` } : {});
    // 这几家出错时也返回 200，要看内容
    if (v.format === 'json') return; let code: unknown; try { const a = JSON.parse(got) as { errcode?: number; code?: number }; code = a.errcode ?? a.code; } catch { /* 不是 JSON 就当成了 */ } if (code) throw new Refused(`机器人没有收下，代码 ${String(code)}`, true);
  }
}
