import { PHASE_LABEL } from '@om/shared';
import { usePhaseEnd, useSession } from '../lib/closes.ts';

/** 美股现在是什么时段 */
export function PhaseChip() { const { phase } = useSession(), rest = usePhaseEnd(); return <em className={`d-phase ${phase}`} title={`美股${PHASE_LABEL[phase]}，${rest}。合约 24 小时都能交易`}>{PHASE_LABEL[phase]}</em>; }
