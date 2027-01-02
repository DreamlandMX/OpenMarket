/* 从底下升起来的窗口：往下拖就关掉，关掉时滑下去。电脑版的窗口和菜单也一样，都在这里接上 */
const EASE = 'cubic-bezier(.32,.72,0,1)', FAR = 110, QUICK = 0.5;
const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
/** 这些地方自己要用手指拖 */
const OWN = 'input,textarea,select,canvas,[role=slider],.ph-grip,.ph-rule,.ph-drum,.mshell,.slider,.ph-own,.t-pop';

/** 松手时该不该关：拖得够远，或者往下甩得够快 */
export const shuts = (far: number, speed: number) => far > FAR || far > 24 && speed > QUICK;
/** 手指刚动时是不是在往下拖。0 是还看不出来 */
export const wayOf = (dx: number, dy: number): 'pull' | 'no' | 0 => Math.hypot(dx, dy) < 4 ? 0 : dy > Math.abs(dx) ? 'pull' : 'no';

/** el 往下拖时跟着手指走，松手关掉或弹回去。内容往上滚过的，先滚回最上面才算拖窗口 */
export function pullable(el: HTMLElement, close: () => void) {
  let x = 0, y = 0, way: 'pull' | 'no' | 0 = 'no', track: [number, number][] = [];
  const top = (from: Element) => { for (let n: Element | null = from; n && n !== el.parentElement; n = n.parentElement) if (n.scrollTop > 0) return false; return true; };
  const put = (d: number) => { el.style.transition = 'none'; el.style.transform = d ? `translateY(${d}px)` : ''; el.style.setProperty('--pull', String(Math.min(1, d / el.offsetHeight))); };
  el.addEventListener('touchstart', e => { const at = e.target as Element, t = e.touches[0]!; way = e.touches.length === 1 && /* 菜单开在窗口里面时，只拖菜单 */ at.closest('.menu, dialog') === el && !at.closest(OWN) && top(at) ? 0 : 'no'; x = t.clientX; y = t.clientY; track = [[e.timeStamp, y]]; }, { passive: true });
  el.addEventListener('touchmove', e => {
    const t = e.changedTouches[0]!; if (way === 0) { way = wayOf(t.clientX - x, t.clientY - y); if (way === 'pull') y = t.clientY; } if (way !== 'pull') return;
    if (e.cancelable) e.preventDefault(); track = [...track.filter(p => e.timeStamp - p[0] < 90), [e.timeStamp, t.clientY]]; put(Math.max(0, t.clientY - y));
  }, { passive: false });
  const end = (e: TouchEvent) => {
    if (way !== 'pull') return; way = 'no'; const a = track[0]!, b = track.at(-1)!, far = Math.max(0, b[1] - y), speed = b[0] === a[0] || e.timeStamp - b[0] > 80 ? 0 : (b[1] - a[1]) / (b[0] - a[0]);
    if (e.type === 'touchend' && shuts(far, speed)) { if (e.cancelable) e.preventDefault(); el.dataset.gone = ''; const done = () => { close(); /* 没关成的放回原处 */ if (el.isConnected) { put(0); delete el.dataset.gone; } }; if (calm()) return done(); el.style.transition = `transform .2s ${EASE}`; el.style.transform = 'translateY(100%)'; setTimeout(done, 190); return; }
    el.style.transition = `transform .26s ${EASE}`; el.style.transform = ''; el.style.setProperty('--pull', '0'); if (far > 3 && e.cancelable) e.preventDefault();
  };
  el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
}

/** 窗口已经关了，留一个影子滑下去。内容太多或者有录像的就直接消失 */
export function ghost(d: HTMLDialogElement) {
  if (calm() || 'gone' in d.dataset || !d.isConnected || d.querySelector('video')) return; const all = d.querySelectorAll('*'); if (all.length > 4000) return;
  const g = d.cloneNode(true) as HTMLDialogElement, veil = document.createElement('div'), left = [...all].flatMap((n, i) => n.scrollTop || n.scrollLeft ? [[i, n.scrollTop, n.scrollLeft] as const] : []);
  // 复制出来的画布是空的，把画面也抄过去
  const drawn = g.querySelectorAll('canvas'); d.querySelectorAll('canvas').forEach((c, i) => { if (c.width && c.height) drawn[i]!.getContext('2d')?.drawImage(c, 0, 0); });
  g.inert = true; g.setAttribute('aria-hidden', 'true'); g.removeAttribute('aria-label'); g.classList.add('ph-ghosted'); veil.className = 'ph-veil'; const drop = () => { g.remove(); veil.remove(); };
  // 等这一轮画完再看：接着又打开了一个窗口的话，就不用影子
  queueMicrotask(() => {
    if (document.querySelector('dialog:modal')) return; document.body.append(veil, g); if (left.length) { const now = g.querySelectorAll('*'); for (const [i, t, l] of left) { now[i]!.scrollTop = t; now[i]!.scrollLeft = l; } }
    veil.animate({ opacity: [1, 0] }, { duration: 200, fill: 'forwards' }); g.animate({ transform: [d.style.transform || 'none', 'translateY(100%)'] }, { duration: 220, easing: EASE, fill: 'forwards' }).finished.then(drop, drop); setTimeout(drop, 500);
  });
}

/** 和按 Esc 一样关，窗口自己可以拦下来 */
const dismiss = (d: HTMLDialogElement) => { if (d.dispatchEvent(new Event('cancel', { cancelable: true })) && d.open) d.close(); };
export function pullAll() {
  const known = new WeakSet<Element>(), opened = new WeakMap<Element, number>(), { showModal, close } = HTMLDialogElement.prototype; let last = 0;
  HTMLDialogElement.prototype.showModal = function () {
    // 从一层换到另一层时只淡入，不从头升一遍
    this.classList.toggle('ph-swap', performance.now() - last < 120); showModal.call(this); opened.set(this, performance.now()); if (known.has(this) || this.classList.contains('ph-scan')) return; known.add(this); pullable(this, () => dismiss(this));
  };
  HTMLDialogElement.prototype.close = function (v) { if (this.open && this.matches(':modal')) { last = performance.now(); ghost(this); } close.call(this, v); };
  addEventListener('om-sheet-off', () => { last = performance.now(); });
  // 点开窗口的那一下，松手后还会补一个 click。这时窗口刚从底下冒头，会被当成点了外面
  addEventListener('click', e => { const d = e.isTrusted && (e.target as Element).closest?.('dialog'); if (d && performance.now() - (opened.get(d) ?? -Infinity) < 250) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  // 菜单打开时才接上
  document.addEventListener('toggle', e => { const m = e.target as HTMLElement; if (!m.matches?.('.menu') || (e as ToggleEvent).newState !== 'open') return; m.style.transform = ''; delete m.dataset.gone; if (known.has(m)) return; known.add(m); pullable(m, () => m.hidePopover()); }, true);
}
