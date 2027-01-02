/** 加密和解密。密钥只在自己的设备上，中转拿到的是看不懂的内容。电脑和手机都用系统自带的加密 */
export interface Sealed { k: string; at: number; v: string }
const enc = new TextEncoder(), dec = new TextDecoder();
export const toText = (b: Uint8Array) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const toBytes = (s: string) => new Uint8Array(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64'));
export const newSecret = () => toText(crypto.getRandomValues(new Uint8Array(32)));
const through = async (b: Uint8Array, by: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([b as Uint8Array<ArrayBuffer>]).stream().pipeThrough(by as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer());

export class Box {
  /** 房间号和口令，也是从密钥算出来的 */
  readonly room: string; readonly token: string; readonly key: CryptoKey; readonly names: CryptoKey;
  constructor(room: string, token: string, key: CryptoKey, names: CryptoKey) { this.room = room; this.token = token; this.key = key; this.names = names; }
  static async open(secret: string): Promise<Box> {
    const base = await crypto.subtle.importKey('raw', toBytes(secret), 'HKDF', false, ['deriveBits']);
    const make = async (what: string, bytes: number) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: enc.encode(`openmarket-sync-1 ${what}`) }, base, bytes * 8));
    return new Box(Buffer.from(await make('room', 16)).toString('hex'), toText(await make('token', 32)), await crypto.subtle.importKey('raw', await make('content', 32), 'AES-GCM', false, ['encrypt', 'decrypt']), await crypto.subtle.importKey('raw', await make('names', 32), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']));
  }
  /** 连品种名都不让中转看到，所以名字也换掉 */
  async #name(key: string) { return toText(new Uint8Array(await crypto.subtle.sign('HMAC', this.names, enc.encode(key))).subarray(0, 24)); }
  /** 名字和时间一起封进去，中转换不了 */
  async seal(key: string, value: string | null, at: number, /** 日记的来历，旧版不看 */ line?: readonly string[]): Promise<Sealed> {
    const k = await this.#name(key), iv = crypto.getRandomValues(new Uint8Array(12)), body = await through(enc.encode(JSON.stringify(line?.length ? [key, value, line] : [key, value])), new CompressionStream('deflate-raw'));
    const made = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(`${k} ${at}`) }, this.key, body)), all = new Uint8Array(12 + made.length); all.set(iv); all.set(made, 12); return { k, at, v: toText(all) };
  }
  async unseal({ k, at, v }: Sealed): Promise<{ key: string; value: string | null; at: number; line?: unknown }> {
    const all = toBytes(v), body = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12), additionalData: enc.encode(`${k} ${at}`) }, this.key, all.subarray(12)));
    const [key, value, line] = JSON.parse(dec.decode(await through(body, new DecompressionStream('deflate-raw')))) as [string, string | null, unknown]; if (typeof key !== 'string' || value !== null && typeof value !== 'string' || await this.#name(key) !== k) throw new Error('同步的内容不对'); return { key, value, at, ...(line !== undefined && { line }) };
  }
}
