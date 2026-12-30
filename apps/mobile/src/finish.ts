/* 路径、多边形画几个点由用户定。电脑上双击结束，手机上点“完成”，做的是同一件事 */
import { DRAWING_POINTS, type DrawingTool } from '@om/shared';
import { pictures } from '../../web/src/chart/snapshot.ts';

interface Making { points: unknown[]; isDrawing(): boolean; forceComplete(): void; onDrawEnd?: ((e: object) => void) | null }
interface Inside { getChartStore(): { getProgressOverlayInfo(): { overlay: Making } | null; progressOverlayComplete(): void } }
/** 点得不够就不结束，返回还差几个点 */
export function finishOpen(tool: DrawingTool): number {
  for (const box of document.querySelectorAll('.canvas')) {
    const chart = pictures.get(box) as unknown as Inside | undefined, store = chart?.getChartStore(), o = store?.getProgressOverlayInfo()?.overlay; if (!store || !o?.points.length || !o.isDrawing()) continue;
    const less = DRAWING_POINTS[tool] - o.points.length; if (less > 0) return less;
    o.forceComplete(); store.progressOverlayComplete(); o.onDrawEnd?.({ chart, overlay: o }); return 0;
  }
  return DRAWING_POINTS[tool];
}
