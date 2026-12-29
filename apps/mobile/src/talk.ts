import type { Asked, Answer } from './node/fastify.ts';

/** 上次打开和这次打开之间发生了什么，用来判断重启手机后数据还在不在 */
export interface Past { launches: number; first: number; last: number | undefined; /** 上次切到后台后就没回来过，多半是被系统关掉了 */ killed: boolean; bars: number }
export interface Started { sqlite: string; journal: string; ms: number; past: Past }

/** 电脑版的接口以外，手机自己要引擎做的事 */
export interface Calls {
  start(): Promise<Started>;
  hidden(): Promise<void>;
  /** 从后台回来，返回断开重连了几条 */
  shown(): Promise<number>;
  /** 写进去再读出来 */
  write(rows: number): Promise<{ ms: number; ok: boolean }>;
  /** 电脑最近一次送来新数据是什么时候。0 是没有 */
  fromPc(): Promise<number>;
  /** 去哪里找这个品种的图标，一个个试 */
  icons(id: string): Promise<string[]>;
}
/** 主线程替引擎取回来的东西 */
export interface FarGot { status: number; type: string; after?: string; data: string }
export interface FarAsk { url: string; method: string; headers: Record<string, string>; body?: string }
/** 引擎每分钟报一次：开着几条提醒，最后一次收到行情是什么时候 */
export interface Beat { alerts: number; heard: number }
export type Ask = { far: number; got?: FarGot; error?: string } | { id: number; call: keyof Calls; args: unknown[] } | { id: number; ask: Asked } | { cut: number } | { line: number; open: string } | { line: number; text: string } | { line: number; close: true };
export type Tell =
  /** 不让网页读的网站，请外壳去取 */
  | { far: number; ask: FarAsk } | { far: number; drop: true } | { beat: Beat }
  | { id: number; value?: unknown; error?: string }
  | { id: number; answer: Answer }
  | { line: number; text: string }
  | { note: { title: string; text: string; sound: boolean; /** 点了以后打开哪张图 */ open?: string; every?: string } }
  /** 要放的声音，是一段 wav。stop 是马上停 */
  | { play: ArrayBuffer } | { stop: true };
