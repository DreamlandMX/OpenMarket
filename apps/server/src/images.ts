import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isImageId, MAX_IMAGE } from '@om/shared';

const MOST = 2000, bad = (message: string, statusCode: number) => Object.assign(new Error(message), { statusCode });
/** 只认内容，不看对方说是什么 */
export function pictureType(b: Buffer): string | null {
  if (b.subarray(0, 8).toString('latin1') === '\x89PNG\r\n\x1a\n') return 'image/png';
  if (b.subarray(0, 3).toString('hex') === 'ffd8ff') return 'image/jpeg';
  return b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' ? 'image/webp' : null;
}
/** 放在图上的图片，一张一个文件，只在本机。画线删掉后也留着，撤销和恢复备份时还要用 */
export class Images {
  readonly #dir: string; constructor(dir: string) { this.#dir = dir; }
  async put(body: Buffer): Promise<string> {
    if (body.length > MAX_IMAGE) throw bad('图片太大', 413); if (!pictureType(body)) throw bad('只能放 PNG、JPG 和 WebP 图片', 400);
    const id = createHash('sha256').update(body).digest('hex').slice(0, 32), to = join(this.#dir, id); if (await this.get(id)) return id;
    await mkdir(this.#dir, { recursive: true }); if ((await readdir(this.#dir)).length >= MOST) throw bad(`最多存 ${MOST} 张图片`, 400);
    // 先写到旁边再换过去，写到一半断电也不会留下坏的
    await writeFile(`${to}.tmp`, body); await rename(`${to}.tmp`, to); return id;
  }
  async get(id: string): Promise<{ type: string; body: Buffer } | null> {
    if (!isImageId(id)) return null;
    try { const body = await readFile(join(this.#dir, id)), type = pictureType(body); return type ? { type, body } : null; } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e; }
  }
}
