import { useEffect } from 'react';

/* 手机键盘弹出来时，还剩多高。--vt 是上面让出多少，--vb 是键盘挡住多少，--vh 是看得见多高 */
let users = 0, off = () => {};
function start() {
  const root = document.documentElement, v = visualViewport, fit = () => { if (!v) return; const under = Math.max(0, innerHeight - v.offsetTop - v.height); root.style.setProperty('--vt', `${Math.max(0, v.offsetTop)}px`); root.style.setProperty('--vb', `${under}px`); root.style.setProperty('--vh', `${v.height}px`); const was = root.hasAttribute('data-typing'); root.toggleAttribute('data-typing', under > 120);
    // 窗口刚变矮，正在写的那一格可能跑到看不见的地方
    if (!was && under > 120) requestAnimationFrame(() => { const el = document.activeElement; if (el?.closest('.ph-up')) el.scrollIntoView({ block: 'nearest' }); }); };
  fit(); v?.addEventListener('resize', fit); v?.addEventListener('scroll', fit);
  return () => { v?.removeEventListener('resize', fit); v?.removeEventListener('scroll', fit); for (const k of ['--vt', '--vb', '--vh']) root.style.removeProperty(k); root.removeAttribute('data-typing'); };
}
/** 开着的时候跟着键盘走。几个窗口一起开时只算一份 */
export function useKeyboard() { useEffect(() => { if (!users++) off = start(); return () => { if (!--users) off(); }; }, []); }
