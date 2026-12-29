/** 停在顶上的分组标题（.stick）收起或展开以前，先滚回这一组的开头。不然下面的行一下子没了，会跳到别的组 */
export function toStart(from: Element) {
  const head = from.closest<HTMLElement>('.stick'), box = head?.closest('.scroll'); if (!head || !box) return;
  const at = head.getBoundingClientRect().top; head.style.position = 'relative'; head.style.top = '0'; const home = head.getBoundingClientRect().top; head.style.position = head.style.top = '';
  if (home < at) box.scrollTop -= at - home;
}
