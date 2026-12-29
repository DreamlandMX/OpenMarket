import { useEffect, useState, type ComponentProps } from 'react';
import { Commands as Desktop } from '../../../web/src/panels/Commands.tsx';
import { pending } from './state.ts';
export * from '../../../web/src/panels/Commands.tsx';
/** 手机的按钮直接指名要哪个功能时，做完就关，不显示搜索框 */
export function Commands({ all, onClose }: ComponentProps<typeof Desktop>) {
  const [id] = useState(pending.get);
  useEffect(() => { if (id === null) return; pending.set(null); onClose(); const c = all.find(x => x.id === id); if (c && !c.off) c.run(); }, []);
  return id === null ? <Desktop all={all} onClose={onClose} /> : null;
}
