import { Box } from '../box.ts';
/** 手机自己要说的一句话，显示在下面，过一会儿消失。act 是旁边的按钮 */
export interface Said { text: string; act?: { name: string; run: () => void } }
export const said = new Box<Said | null>(null); let timer: ReturnType<typeof setTimeout> | undefined;
export function say(text: string, act?: Said['act']) {
  clearTimeout(timer); const v = { text, ...(act && { act }) }; said.set(v);
  // 有窗口盖着的时候看不见，等它关了再开始数
  const end = () => { if (said.get() !== v) return; if (document.querySelector('dialog[open]')) { timer = setTimeout(end, 1500); return; } said.set(null); }; timer = setTimeout(end, act ? 8000 : 4000);
}
