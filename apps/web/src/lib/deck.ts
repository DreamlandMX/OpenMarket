import type { CrossSync, TimeSync } from '../chart/crossSync.ts';
import type { DrawingLayer } from '../chart/drawings.ts';
import type { Readout } from '../chart/readout.ts';
import type { Replay } from '../chart/replay.ts';
import type { Together } from '../chart/together.ts';
import type { ScriptEngine } from '../pine/engine.ts';
import type { Timeline } from './timeline.ts';

export interface Part { layer: DrawingLayer; engine: ScriptEngine; replay: Replay; readout: Readout }
/** 一个标签页里正在运行的东西。每个标签页一套，切走以后照常更新 */
export interface Deck<A = unknown> { readonly id: string; readonly parts: readonly Part[]; readonly together: Together; /** 撤销记录 */ readonly timeline: Timeline; readonly cross: CrossSync; readonly time: TimeSync; actions?: readonly A[]; close: () => void }
