import { putImage } from './api.ts';

/** 太大的图缩到这么大再存，屏幕上看不出差别 */
const MOST = 1600;
/** 粘贴或拖进来的东西里的第一张图片 */
export const pictureIn = (d: Pick<DataTransfer, 'files'> | null): File | null => [...d?.files ?? []].find(f => f.type.startsWith('image/')) ?? null;
/** 缩到最长的一边不超过 most */
export const fitWithin = (w: number, h: number, most = MOST) => { const s = Math.min(1, most / Math.max(w, h)); return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) }; };
/** 重新压缩后存到本机。重画一遍也去掉了照片里的拍摄地点这些信息 */
export async function keepImage(file: Blob): Promise<{ id: string; width: number; height: number }> {
  let source: ImageBitmap; try { source = await createImageBitmap(file); } catch { throw new Error('这个文件不是能打开的图片'); }
  const size = fitWithin(source.width, source.height), canvas = document.createElement('canvas'); canvas.width = size.width; canvas.height = size.height;
  const ctx = canvas.getContext('2d')!; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(source, 0, 0, size.width, size.height); source.close();
  const body = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/webp', 0.92)); if (!body) throw new Error('图片没有处理成，换一张试试');
  return { ...await putImage(body), ...size };
}
