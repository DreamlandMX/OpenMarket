/* 手机上代替 fastify。电脑版的接口原样用，只是请求从页面直接递过来，不经过网络 */
type Json = Record<string, unknown>;
export interface Asked { method: string; url: string; headers?: Record<string, string>; body?: string | ArrayBuffer }
export interface Answer { status: number; type: string; body: string | Uint8Array }
class Reply {
  statusCode = 200; type_ = ''; sent: unknown; done = false; readonly #close = new Set<() => void>();
  readonly raw = { once: (_: string, f: () => void) => { this.#close.add(f); }, off: (_: string, f: () => void) => { this.#close.delete(f); } };
  code(n: number) { this.statusCode = n; return this; }
  header() { return this; }
  type(t: string) { this.type_ = t; return this; }
  send(v: unknown) { this.sent = v; this.done = true; return this; }
  gone() { this.#close.forEach(f => f()); }
}
interface Request { method: string; url: string; headers: Record<string, string>; query: Record<string, string>; params: Record<string, string>; body: unknown }
type Handler = (req: any, reply: any) => unknown;
interface Route { method: string; parts: string[]; run: Handler }
/** 页面和引擎之间的一条长连接 */
export class Line {
  readonly OPEN = 1; readyState = 1; bufferedAmount = 0; readonly #on = new Map<string, (v?: any) => void>(); readonly #out: (text: string) => void;
  constructor(out: (text: string) => void) { this.#out = out; }
  on(what: string, f: (v?: any) => void) { this.#on.set(what, f); return this; }
  send(text: string) { this.#out(text); }
  hear(text: string) { this.#on.get('message')?.(text); }
  close() { if (this.readyState !== 1) return; this.readyState = 3; this.#on.get('close')?.(); }
}
export class App {
  readonly #routes: Route[] = []; readonly #hooks: Record<string, ((req: any, reply: any) => Promise<unknown>)[]> = {}; #socket: ((s: Line, req: any) => void) | undefined; #wrong: ((e: any, req: any, reply: any) => void) | undefined;
  async register() { /* 静态文件和长连接都不用另外装 */ }
  addHook(when: string, f: (req: any, reply: any) => Promise<unknown>) { (this.#hooks[when] ??= []).push(f); }
  setErrorHandler(f: (e: any, req: any, reply: any) => void) { this.#wrong = f; }
  addContentTypeParser() { /* 送来的不是文字时，就是图片 */ }
  #add = (method: string) => (path: string, a: unknown, b?: unknown) => { const run = (b ?? a) as Handler; if (b && (a as { websocket?: boolean }).websocket) { this.#socket = run as never; return; } this.#routes.push({ method, parts: path.split('/'), run }); };
  get = this.#add('GET') as any; put = this.#add('PUT') as any; post = this.#add('POST') as any; patch = this.#add('PATCH') as any; delete = this.#add('DELETE') as any;
  connect(url: string, out: (text: string) => void): Line { const line = new Line(out); this.#socket?.(line, { query: Object.fromEntries(new URL(url, 'http://localhost').searchParams) }); return line; }
  async ask(a: Asked, cut?: AbortSignal): Promise<Answer> {
    const url = new URL(a.url, 'http://localhost'), parts = url.pathname.split('/'), reply = new Reply(), params: Record<string, string> = {};
    const route = this.#routes.find(r => r.method === a.method && r.parts.length === parts.length && r.parts.every((p, i) => p.startsWith(':') || p === parts[i])); if (!route) return { status: 404, type: 'application/json', body: '{"error":"手机版没有这个功能"}' };
    route.parts.forEach((p, i) => { if (p.startsWith(':')) params[p.slice(1)] = decodeURIComponent(parts[i]!); });
    const req: Request = { method: a.method, url: a.url, headers: { ...a.headers, host: 'localhost' }, query: Object.fromEntries(url.searchParams), params, body: null }; cut?.addEventListener('abort', () => reply.gone(), { once: true });
    try {
      req.body = a.body === undefined ? null : typeof a.body === 'string' ? JSON.parse(a.body) as Json : Buffer.from(a.body);
      for (const f of this.#hooks.onRequest ?? []) { await f(req, reply); if (reply.done) break; }
      if (!reply.done) { const v = await route.run(req, reply); if (!reply.done) reply.send(v); }
    } catch (e) { if (!this.#wrong) throw e; reply.type_ = ''; this.#wrong(e, req, reply); }
    for (const f of this.#hooks.onResponse ?? []) await f(req, reply);
    const v = reply.sent; return v instanceof Uint8Array ? { status: reply.statusCode, type: reply.type_, body: v } : { status: reply.statusCode, type: 'application/json', body: JSON.stringify(v ?? null) };
  }
}
export default () => new App();
