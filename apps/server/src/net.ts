import http from 'node:http';
import https from 'node:https';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { NetMode, NetState, NetTry } from '@om/shared';
import { redial } from './providers/stream.ts';

/** 代理只认 http://地址:端口。前面的 http:// 可以不写 */
export function proxyUrl(text: string): string | undefined {
  const m = /^(?:http:\/\/)?([\w.-]+):(\d{1,5})\/?$/.exec(text.trim()); return m && +m[2]! > 0 && +m[2]! < 65536 ? `http://${m[1]}:${m[2]}` : undefined;
}
const TRY: [string, string][] = [['Bitget', 'https://api.bitget.com/api/v2/public/time'], ['Binance', 'https://data-api.binance.vision/api/v3/ping'], ['Hyperliquid', 'https://api.hyperliquid.xyz/info'], ['Gate', 'https://api.gateio.ws/api/v4/spot/time']];

/** 连行情网站走不走代理。auto 跟着系统，软件外壳会把系统的代理说过来；浏览器能上、软件上不去就是少了这一步 */
export class Net {
  readonly #file: string; #mode: NetMode = 'auto'; #url = ''; #system = ''; #using = ''; #back: (() => void) | undefined;
  constructor(file: string, system = '') { this.#file = file; this.#system = system; try { const v = JSON.parse(readFileSync(file, 'utf8')) as { mode?: NetMode; url?: string }; if (v.mode === 'off' || v.mode === 'manual' && proxyUrl(v.url ?? '')) { this.#mode = v.mode; } this.#url = proxyUrl(v.url ?? '') ?? ''; } catch { /* 没有改过 */ } this.#apply(); }
  /** 外壳说的系统代理。socks 是系统里只填了 SOCKS，用不了 */
  hear(m: unknown) { const p = (m as { proxy?: unknown } | null)?.proxy; if (typeof p === 'string' && p !== this.#system) { this.#system = p; this.#apply(); } }
  state(): NetState { return { mode: this.#mode, url: this.#url, using: this.#using, socks: this.#mode === 'auto' && this.#system === 'socks' }; }
  set(mode: NetMode, text: string): string {
    const url = proxyUrl(text); if (mode === 'manual' && !url) return '代理地址要写成 127.0.0.1:7890 这样，只支持 HTTP 代理';
    this.#mode = mode; if (url) this.#url = url; mkdirSync(dirname(this.#file), { recursive: true }); writeFileSync(`${this.#file}.new`, JSON.stringify({ mode, url: this.#url })); renameSync(`${this.#file}.new`, this.#file); this.#apply(); return '';
  }
  #apply() {
    const to = this.#mode === 'manual' ? this.#url : this.#mode === 'auto' ? proxyUrl(this.#system) ?? '' : ''; if (to === this.#using) return;
    this.#back?.(); this.#back = undefined; this.#using = to;
    if (to) this.#back = http.setGlobalProxyFromEnv({ HTTP_PROXY: to, HTTPS_PROXY: to, NO_PROXY: 'localhost,127.0.0.1,::1' });
    console.info(to ? '行情改走代理' : '行情不走代理'); redial(to ? https.globalAgent : undefined);
  }
  /** 几家行情网站各试一次 */
  test(): Promise<NetTry[]> {
    return Promise.all(TRY.map(async ([name, url]): Promise<NetTry> => { const at = Date.now(); try { const r = await fetch(url, { ...(url.endsWith('/info') && { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"type":"exchangeStatus"}' }), signal: AbortSignal.timeout(8000) }); await r.body?.cancel(); return { name, ok: r.status < 400, ms: Date.now() - at, ...(r.status >= 400 && { shut: true }) }; } catch { return { name, ok: false, ms: Date.now() - at }; } }));
  }
}
