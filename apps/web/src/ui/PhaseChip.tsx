import { PHASE_LABEL } from '@om/shared';
import { usePhaseEnd, useSession } from '../lib/closes.ts';

/** 美股现在是什么时段 */
export function PhaseChip({ spot }: { /** 正股，只在盘中交易 */ spot?: boolean }) { const { phase } = useSession(), rest = usePhaseEnd(); return <em className={`d-phase ${phase}`} title={spot ? `美股${PHASE_LABEL[phase]}，${rest}` : `美股${PHASE_LABEL[phase]}，${rest}。合约 24 小时都能交易`}>{PHASE_LABEL[phase]}</em>; }
