/* 手机上代替 node:crypto。只做用到的几种，都要同步算 */
import { hmac } from '@noble/hashes/hmac.js';
import { sha1 } from '@noble/hashes/legacy.js';
import { sha256 } from '@noble/hashes/sha2.js';
const KINDS = { sha1, sha256 }, bytes = (v: string | Uint8Array) => typeof v === 'string' ? new TextEncoder().encode(v) : new Uint8Array(v);
interface Making { update(v: Uint8Array): unknown; digest(): Uint8Array }
const wrap = (h: Making) => { const me = { update: (v: string | Uint8Array) => { h.update(bytes(v)); return me; }, digest: (how: 'hex' | 'base64') => Buffer.from(h.digest()).toString(how) }; return me; };
export const createHash = (kind: keyof typeof KINDS) => wrap(KINDS[kind].create());
export const createHmac = (kind: keyof typeof KINDS, key: string) => wrap(hmac.create(KINDS[kind], bytes(key)));
