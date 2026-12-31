import { useEffect, useRef } from 'react';
import { Icon } from './Icon.tsx';

/** 图下方的一条提示，能把刚才那一步退回去。3 秒后自己消失，鼠标放在上面时不消失，移开再数 3 秒。消失后按 Ctrl + Z 照样能退 */
export function UndoBar({ text, onUndo, onClose }: { text: string; onUndo: () => void; onClose: () => void }) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined), close = useRef(onClose); close.current = onClose;
  const stop = () => clearTimeout(timer.current), start = () => { stop(); timer.current = setTimeout(() => close.current(), 3000); };
  useEffect(() => { start(); return stop; }, []);
  return <div className="undobar" role="status" onPointerEnter={stop} onPointerLeave={start}><span>{text}</span><button className="primary" onClick={onUndo}>撤销</button><button className="b ic" aria-label="关闭提示" title="关闭" onClick={onClose}><Icon name="close" /></button></div>;
}
