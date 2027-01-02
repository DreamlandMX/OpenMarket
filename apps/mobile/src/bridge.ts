/* 电脑版的页面用 fetch、WebSocket 和 /api 开头的图片找后台。手机上后台就在旁边的线程里，这里把三样都接过去。必须在电脑版的代码之前加载 */
import { quoted, type Ask, type Beat, type Calls, type Tell } from './talk.ts';
import { guarded } from './pine.ts';
import { APK, shell } from './apk.ts';

const worker = new Worker(new URL('./engine.ts', import.meta.url), { type: 'module', name: 'engine' }), waiting = new Map<number, { done: (v: any) => void; fail: (e: Error) => void }>(), lines = new Map<number, Line>();
let next = 0; const post = (m: Ask, move?: Transferable[]) => worker.postMessage(m, move ?? []);
export const hooks: { broken: (why: string) => void; note: (n: Extract<Tell, { note: unknown }>['note']) => void; play: (b: ArrayBuffer) => void; stop: () => void; beat: (b: Beat) => void; hurt: () => void } = { broken() {}, note() {}, play() {}, stop() {}, beat() {}, hurt() {} };
/** 每个品种最后一次收到报价的时间，检查用 */
export const beats = new Map<string, number>();
worker.onmessage = ({ data: m }: MessageEvent<Tell>) => {
  if ('line' in m) { const q = quoted(m.text); if (q) beats.set(q, performance.now()); /* 名单刚变，路上那份是旧的 */ if (/^\{"type":"changed","what":"(instruments|all)"/.test(m.text)) same.clear(); lines.get(m.line)?.hear(m.text); return; }
  if (APK && 'far' in m) { if ('drop' in m) { void shell('cut', { id: String(m.far) }); return; } shell('get', { ...m.ask, id: String(m.far) }).then(got => post({ far: m.far, got }), e => post({ far: m.far, error: String((e as { code?: string })?.code ?? (e as Error)?.message ?? e) })); return; }
  if ('beat' in m) return hooks.beat(m.beat); if ('far' in m) return;
  if ('hurt' in m) return hooks.hurt();
  if ('note' in m) return hooks.note(m.note); if ('play' in m) return hooks.play(m.play); if ('stop' in m) return hooks.stop();
  const w = waiting.get(m.id); waiting.delete(m.id); if ('answer' in m) w?.done(m.answer); else if (m.error !== undefined) w?.fail(new Error(m.error)); else w?.done(m.value);
};
worker.onerror = e => hooks.broken(e.message || '');
export const stopEngine = () => { worker.terminate(); for (const l of [...lines.values()]) l.close(); };
const wait = <T,>(send: (id: number) => void) => { const id = ++next; return { id, answer: new Promise<T>((done, fail) => { waiting.set(id, { done, fail }); send(id); }) }; };
export const engine = new Proxy({} as Calls, { get: (_, call: keyof Calls) => (...args: unknown[]) => wait(id => post({ id, call, args })).answer });

/** 品种名单很大，几处同时要时只问一次。别的不共用：正在路上的可能已经是旧的 */
const same = new Map<string, Promise<{ status: number; type: string; body: string | Uint8Array }>>();
const real = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url; if (!url.startsWith('/api/')) return real(input, init);
  const signal = init?.signal, method = init?.method ?? 'GET'; signal?.throwIfAborted(); const raw = init?.body, body = raw instanceof Blob ? await raw.arrayBuffer() : raw as string | undefined;
  const share = method === 'GET' && !signal && url === '/api/instruments', had = share ? same.get(url) : undefined, { id, answer } = had ? { id: 0, answer: had } : wait<{ status: number; type: string; body: string | Uint8Array }>(id => post({ id, ask: { method, url, headers: Object.fromEntries(new Headers(init?.headers)), ...(body !== undefined && { body }) } }));
  if (share && !had) { same.set(url, answer); const drop = () => { if (same.get(url) === answer) same.delete(url); }; answer.then(drop, drop); }
  const got = await (signal ? Promise.race([answer, new Promise<never>((_, no) => signal.addEventListener('abort', () => { post({ cut: id }); no(signal.reason); }, { once: true }))]) : answer);
  return new Response(got.body as BodyInit, { status: got.status === 499 ? 409 : got.status, headers: { 'content-type': got.type } });
};

/** 和 WebSocket 一样用，另一头是引擎 */
class Line extends EventTarget {
  readyState = 0; onopen: (() => void) | null = null; onmessage: ((e: { data: string }) => void) | null = null; onclose: (() => void) | null = null; readonly #id = ++next;
  constructor(url: string) { super(); lines.set(this.#id, this); const { pathname, search } = new URL(url); post({ line: this.#id, open: pathname + search }); queueMicrotask(() => { this.readyState = 1; this.onopen?.(); }); }
  hear(data: string) { this.onmessage?.({ data }); }
  send(text: string) { post({ line: this.#id, text }); }
  close() { if (this.readyState === 3) return; this.readyState = 3; lines.delete(this.#id); post({ line: this.#id, close: true }); this.onclose?.(); }
}
const Sock = globalThis.WebSocket;
globalThis.WebSocket = new Proxy(Sock, { construct: (T, [url, ...more]: [string, ...unknown[]]) => new URL(url).pathname === '/ws' ? new Line(url) as object : new T(url, ...more as []) });

/* 离线缓存那一层接管以后，跑 Pine 脚本的线程才真的不能联网。没接管之前先等着，不运行 */
class Sealed {
  onmessage: ((e: MessageEvent) => void) | null = null; onerror: ((e: ErrorEvent) => void) | null = null; onmessageerror = null; #w: Worker | undefined; #off = false; #held: [unknown, Transferable[]?][] = [];
  constructor(make: () => Worker) {
    guarded().then(() => { if (this.#off) return; const w = this.#w = make(); w.onmessage = e => this.onmessage?.(e); w.onerror = e => this.onerror?.(e); for (const [m, t] of this.#held.splice(0)) w.postMessage(m, t ?? []); }, e => this.onerror?.(new ErrorEvent('error', { message: (e as Error).message })));
  }
  postMessage(m: unknown, t?: Transferable[]) { if (this.#w) this.#w.postMessage(m, t ?? []); else this.#held.push([m, t]); }
  terminate() { this.#off = true; this.#w?.terminate(); }
}
const Work = globalThis.Worker;
globalThis.Worker = new Proxy(Work, { construct: (T, a: [URL, WorkerOptions?]) => a[1]?.name === 'pine' ? new Sealed(() => new T(...a)) as object : new T(...a) });

/* 图标和图上的图片。图标直接从图标站显示，一个个试；自己放的图片从引擎里拿 */
const found = new Map<string, Promise<string>>(), NONE = 'data:,';
/** 图标站答应别的网页用的（OPEN 里的），截图里也能画 */
const OPEN = new Set<string>(), /** 试过，这两家不答应。安卓软件里由外壳取来，存在自己手里就能画 */ CLOSED = ['app.hyperliquid.xyz', 'bin.bnbstatic.com'];
const fetched = async (url: string) => { const r = await shell('get', { url, method: 'GET', headers: {} }), type = r.type.split(';')[0]!; if (r.status !== 200 || !type.startsWith('image/')) throw new Error(`HTTP ${r.status}`); return URL.createObjectURL(new Blob([Uint8Array.from(atob(r.data), c => c.charCodeAt(0))], { type })); };
const tried = (url: string, open: boolean) => new Promise<boolean>(done => { const i = new Image(); if (open) i.crossOrigin = 'anonymous'; i.onload = () => done(true); i.onerror = () => done(false); i.referrerPolicy = 'no-referrer'; put.call(i, 'src', url); });
async function pictureOf(url: string): Promise<string> {
  if (url.startsWith('/api/images/')) { const r = await fetch(url); return r.ok ? URL.createObjectURL(await r.blob()) : NONE; }
  for (const u of await engine.icons(new URL(url, location.href).searchParams.get('symbol') ?? '')) { if (APK && CLOSED.includes(new URL(u).hostname)) try { return await fetched(u); } catch { /* 取不到就照网页那样直接显示 */ } if (!CLOSED.includes(new URL(u).hostname) && await tried(u, true)) { OPEN.add(u); return u; } if (await tried(u, false)) return u; } return NONE;
}
const put = Element.prototype.setAttribute, own = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')!;
function point(i: HTMLImageElement, url: string) {
  i.dataset.from = url; let p = found.get(url); if (!p) { const got = p = pictureOf(url).catch(() => NONE); found.set(url, got); /* 没取到的过一会再试：可能刚才没有网，或者画线先同步过来、图片还在路上 */ void got.then(to => { if (to === NONE) setTimeout(() => { if (found.get(url) === got) found.delete(url); }, 30_000); }); } void p.then(to => { if (i.dataset.from !== url) return; i.crossOrigin = OPEN.has(to) ? 'anonymous' : null; own.set!.call(i, to); });
}
HTMLImageElement.prototype.setAttribute = function (name: string, v: string) { if (name === 'src' && v.startsWith('/api/')) point(this, v); else put.call(this, name, v); };
Object.defineProperty(HTMLImageElement.prototype, 'src', { ...own, set(this: HTMLImageElement, v: string) { if (v.startsWith('/api/')) point(this, v); else own.set!.call(this, v); } });
/* 别的图标画进截图以后浏览器就不让存了，截图里换成代码的第一个字 */
const draw = CanvasRenderingContext2D.prototype.drawImage as (...a: unknown[]) => void;
CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...a: unknown[]) {
  const i = a[0]; if (!(i instanceof HTMLImageElement) || !/^https?:/.test(i.src) || new URL(i.src).origin === location.origin || i.crossOrigin !== null) return draw.apply(this, a);
  const [, x, y, w, h] = a as number[], id = new URL(i.dataset.from ?? '', location.href).searchParams.get('symbol') ?? ''; this.save(); this.fillStyle = '#5d6465'; this.fillRect(x!, y!, w!, h!); this.fillStyle = '#fff'; this.font = `600 ${h! * 0.6}px system-ui`; this.textAlign = 'center'; this.textBaseline = 'middle'; this.fillText(id.split(':')[1]?.[0] ?? '', x! + w! / 2, y! + h! / 2); this.restore();
} as never;
