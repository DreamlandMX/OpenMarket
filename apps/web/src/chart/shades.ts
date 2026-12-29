import type { Chart } from 'klinecharts';
import { columnAt, columnFrom, ratioOf } from './columns.ts';

/** 比前一根多多少。周期比图大的指标占着好几根，要事先算好 */
export const TURN = '$turn ';
type Row = Readonly<Record<string, number | undefined>>;
/** 离 0 越来越近，就是力道在变弱 */
export const weaker = (v: number, step: number) => v > 0 ? step <= 0 : v < 0 && step >= 0;
/** 变弱的柱子用浅色，变强的用原色。认不出的颜色不动 */
export const shade = (color: string, weak: boolean) => { const c = /^#([\da-f]{6})/i.exec(color)?.[1]; return !c ? color : weak ? `#${[0, 2, 4].map(i => Math.round(parseInt(c.slice(i, i + 2), 16) * 0.35 + 255 * 0.65).toString(16).padStart(2, '0')).join('')}` : `#${c}`; };
export const stepOf = (key: string, prev: Row | null | undefined, now: Row | null | undefined) => { const v = now?.[key] ?? 0, was = prev?.[key]; return now?.[TURN + key] ?? (was === undefined ? v : v - was); };

/** 在 0 上下来回的，线和 0 之间涂上颜色：零上涨色，零下跌色，变强深，变弱浅 */
const ZERO: Record<string, string> = { LRSLOPE: 'v', DMA: 'v', TRIX: 'v', DPO: 'v', KST: 'v', COPPOCK: 'v', MTM: 'v', ROC: 'v', TSI: 'v', FISHER: 'v', RVGI: 'v', BOP: 'v', CMF: 'v', EMV: 'v', ADOSC: 'v', VOSC: 'v', EFI: 'v', KVO: 'v', CHV: 'v' };
/** 有超买超卖线的，超出去的那一截涂上颜色，超得越多颜色越多 */
const ZONE: Record<string, readonly [key: string, top: number, low: number]> = { RSI: ['v', 70, 30], KDJ: ['j', 80, 20], STOCHRSI: ['k', 80, 20], CCI: ['v', 100, -100], WR: ['v', -20, -80], PSY: ['v', 75, 25], STOCH: ['k', 80, 20], WT: ['v', 60, -60], CMO: ['v', 50, -50], SMI: ['v', 40, -40], UO: ['v', 70, 30], CRSI: ['v', 90, 10], MFI: ['v', 80, 20], PB: ['v', 1, 0] };
/** 没有方向、只说强度大小的，变弱时这条线变淡 */
const EASE: Record<string, string> = { DMI: 'adx', MASS: 'v', ADR: 'v', ATR: 'v', BBW: 'v', NATR: 'v', HV: 'v', STDDEV: 'v', ULCER: 'v' };
/** 两条线一条说涨一条说跌的，默认就用涨跌色，还是能自己改 */
const HUES: Record<string, Record<string, '--up' | '--down'>> = { DMI: { plus: '--up', minus: '--down' }, AROON: { up: '--up', down: '--down' }, VORTEX: { plus: '--up', minus: '--down' }, ERAY: { bull: '--up', bear: '--down' }, CHANDELIER: { long: '--up', short: '--down' }, CKSTOP: { long: '--up', short: '--down' }, ICHIMOKU: { a: '--up', b: '--down' } };
export const hueOf = (code: string, key: string) => HUES[code]?.[key];
export const easeOf = (code: string) => EASE[code];
/** 要知道比前一根多多少的几条线 */
export const turning = (code: string) => [ZERO[code], EASE[code]].filter(k => k !== undefined);

interface Place { ctx: CanvasRenderingContext2D; chart: Chart; rows: readonly Row[]; width: number; height: number; x: (i: number) => number; y: (v: number) => number; up: string; down: string }
/** 画在线的下面。颜色只取前 6 位，深浅用透明度，深色和浅色主题都看得清 */
export function drawShade(code: string, { ctx, chart, rows, width, height, x, y, up, down }: Place) {
  const zero = ZERO[code], zone = ZONE[code], cloud = code === 'ICHIMOKU'; if (!zero && !zone && !cloud) return;
  const r = chart.getVisibleRange(), from = Math.max(0, r.from - 1), to = Math.min(rows.length, r.to + 1), { bar } = chart.getBarSpace(), solid = (c: string) => shade(c, false);
  ctx.save(); ctx.setLineDash([]);
  if (zero) {
    const base = y(0), ratio = ratioOf(ctx);
    for (let i = from; i < to; i++) { const v = rows[i]?.[zero]; if (!v) continue; const at = columnAt(x(i - 1), x(i), x(i + 1), ratio); const tall = columnFrom(base, y(v), ratio); ctx.fillStyle = shade(v > 0 ? up : down, weaker(v, stepOf(zero, rows[i - 1], rows[i]))); ctx.fillRect(at.x, tall.y, at.width, tall.height); }
  }
  if (zone) {
    const [key, top, low] = zone; ctx.globalAlpha = 0.45;
    for (const [level, color, above] of [[top, up, true], [low, down, false]] as const) {
      const edge = y(level); ctx.save(); ctx.beginPath(); if (above) ctx.rect(0, 0, width, Math.max(0, edge)); else ctx.rect(0, edge, width, Math.max(0, height - edge)); ctx.clip(); ctx.fillStyle = solid(color); ctx.beginPath();
      let last: number | undefined; const end = () => { if (last !== undefined) { ctx.lineTo(x(last), edge); ctx.closePath(); last = undefined; } };
      for (let i = from; i < to; i++) { const v = rows[i]?.[key]; if (v === undefined) { end(); continue; } if (last === undefined) ctx.moveTo(x(i), edge); ctx.lineTo(x(i), y(v)); last = i; }
      end(); ctx.fill(); ctx.restore();
    }
  }
  if (cloud) {
    ctx.globalAlpha = 0.14; const half = bar / 2;
    for (let i = from; i < to; i++) { const a = rows[i]?.a, b = rows[i]?.b; if (a === undefined || b === undefined) continue; const p = y(a), q = y(b); ctx.fillStyle = solid(a >= b ? up : down); ctx.fillRect(x(i) - half, Math.min(p, q), bar, Math.abs(p - q)); }
  }
  ctx.restore();
}
