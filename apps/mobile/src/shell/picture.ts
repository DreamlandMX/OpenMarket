/* 保存和分享图片。电脑上是下载，手机上：安卓软件直接存进相册，网页交给系统的分享窗口或浏览器下载。真的存好了才说存好了 */
import { savePicture as download } from '../../../web/src/chart/snapshot.ts';
import { APK, base64, shell } from '../apk.ts';
import { say } from './say.ts';
export * from '../../../web/src/chart/snapshot.ts';

/** 下一张图片拿去做什么。截图的事由电脑版的代码做，这里只换掉最后一步 */
let next: 'save' | 'share' = 'save'; export const nextShare = () => { next = 'share'; };
/** 这个浏览器能不能把图片交给别的软件 */
export const canShare = APK || (() => { try { return !!navigator.canShare?.({ files: [new File([new Uint8Array(1)], 'a.png', { type: 'image/png' })] }); } catch { return false; } })();
const called = (e: unknown, name: string) => (e as Error)?.name === name;

/** 返回要显示的那句话，空的就不用说 */
export async function savePicture(made: Promise<Blob>, name: string): Promise<string> {
  const share = next === 'share'; next = 'save'; const b = await made;
  if (share) return give(b, name);
  if (!APK) { await download(Promise.resolve(b), name); return '图片已交给浏览器保存'; }
  const data = await base64(b);
  try { await shell('album', { name, type: 'image/png', data }); return '图片已存进相册'; } catch { /* 旧系统不让直接放进相册，由用户选地方 */ }
  return (await shell('save', { name, type: 'image/png', data })).saved ? '图片已保存' : '没有保存图片';
}
async function give(b: Blob, name: string): Promise<string> {
  if (APK) { await shell('share', { name, type: 'image/png', data: await base64(b) }); return ''; }
  const files = [new File([b], name, { type: 'image/png' })];
  try { await navigator.share({ files }); } catch (e) {
    if (called(e, 'AbortError')) return '没有分享'; if (!called(e, 'NotAllowedError')) throw e;
    // 图片做得慢了一点，浏览器要求再点一次
    say('图片准备好了', { name: '分享', run: () => void navigator.share({ files }).catch(() => {}) });
  }
  return '';
}
/** 分享一个网址 */
export async function giveLink(url: string) {
  if (APK) return void await shell('share', { text: url });
  if (navigator.share) try { return await navigator.share({ url }); } catch (e) { if (called(e, 'AbortError')) return; }
  await navigator.clipboard.writeText(url).then(() => say('链接已复制，发给别人也能打开'), () => say('链接没有复制成功'));
}
