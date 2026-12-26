import { useState } from 'react';
import { useElsewhere } from '../lib/elsewhere.ts';
import { loadPins, PINS, putPins, type PinId, type PinTool } from '../lib/pins.ts';
import { Icon } from '../ui/Icon.tsx';
import { Menu } from '../ui/Menu.tsx';

/** 侧栏下面固定的工具，和“更多工具”。每样都能固定或拿掉 */
export function MoreTools({ tools }: { tools: readonly PinTool[] }) {
  const [pins, setPins] = useState(loadPins); useElsewhere(keys => { if (keys.has(PINS)) setPins(loadPins()); });
  const turn = (id: PinId) => { const next = pins.includes(id) ? pins.filter(p => p !== id) : [...pins, id]; setPins(next); putPins(next); };
  return <>
    {pins.flatMap(id => tools.find(t => t.id === id) ?? []).map(t => <button key={t.id} className={`b pinned ${t.on ? 'on' : ''}`} aria-label={t.name} aria-pressed={t.on} title={t.name} disabled={t.off} onClick={t.run}><Icon name={t.icon} /></button>)}
    <Menu label="更多工具" width={300} className="moretools" side trigger={<Icon name="dots" />}>{close => <><h4>更多工具</h4>{tools.map(t => { const on = pins.includes(t.id); return <div key={t.id} className="item pinrow"><button disabled={t.off} onClick={() => { close(); t.run(); }}><Icon name={t.icon} /><span title={t.name}>{t.name}</span></button>
      <button className="b ic" aria-pressed={on} aria-label={`${on ? '从侧栏拿掉' : '固定到侧栏'}：${t.name}`} title={on ? '从侧栏拿掉' : '固定到侧栏'} onClick={() => turn(t.id)}><Icon name="pin" /></button></div>; })}</>}</Menu>
  </>;
}
