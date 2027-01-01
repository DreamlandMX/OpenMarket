import { useSyncExternalStore } from 'react';
import { still } from '../../../web/src/pine/still.ts';
import { guard } from '../crash.ts';

/** 上次崩了，这次先没算脚本。图和自选照常能用，要不要算由人决定。没有开着的脚本就不出现 */
export function Halt() {
  if (!useSyncExternalStore(still.hear, still.wanted)) return null;
  return <div className="ph-fresh ph-lost ph-halt" role="status"><span>上次打开时崩溃了，脚本先没有运行。可以先隐藏几个再运行</span><button type="button" className="ph-main" onClick={() => guard.run()}>运行脚本</button></div>;
}
