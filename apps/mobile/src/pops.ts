/** 贴底的小窗（.t-pop）开着时，点外面只是关掉它，不能顺便按到下面的按钮 */
let eat = false;
export function holdPops() {
  addEventListener('pointerdown', e => { eat = !!document.querySelector('.t-pop') && !(e.target as Element).closest?.('.t-pop'); }, true);
  // 点的就是打开它的那个按钮时，小窗还在，由按钮自己关
  addEventListener('click', e => { if (!eat) return; eat = false; if (document.querySelector('.t-pop')) return; e.stopPropagation(); e.preventDefault(); }, true);
}
