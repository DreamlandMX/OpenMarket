import type { Follow } from './follow.ts';
/** 脚本算完后要画的东西。颜色 null 表示不画，空字符串表示用默认颜色 */
export type Color = string | null;
export type PlotStyle = 'line' | 'step' | 'area' | 'columns' | 'histogram' | 'circles' | 'cross' | 'hline';
interface Item { key: string; title: string; /** 画在 K 线上，否则画在自己那一格 */ main: boolean; offset: number }
export interface Plot extends Item { kind: 'plot'; style: PlotStyle; /** 没有值的地方断开 */ broken: boolean; width: number; base: number; dash: string; hidden: boolean; values: number[]; colors: Color[] }
export interface Bars extends Item { kind: 'bars'; values: (number[] | null)[]; colors: Color[] }
export interface Fill extends Item { kind: 'fill'; a: string; b: string; colors: (Color | Gradient)[] }
export interface Gradient { top: number; bottom: number; from: Color; to: Color }
/** 背景色和 K 线颜色 */
export interface Tint extends Item { kind: 'background' | 'candle'; colors: Color[] }
export interface Mark { i: number; value: number; shape: string; char: string; place: string; color: Color; text: string; ink: Color; size: string }
export interface Marks extends Item { kind: 'marks'; marks: Mark[] }
export type Layer = Plot | Bars | Fill | Tint | Marks;

/** 单独改样子时靠它认出是哪一个，看 looks.ts 的 marked */
interface Drawn { mark?: string }
/** time 为真时 x 是时间，否则是第几根 K 线 */
export interface Line extends Drawn { time: boolean; x1: number; y1: number; x2: number; y2: number; extend: string; color: Color; style: string; width: number }
export interface Box extends Drawn { time: boolean; left: number; top: number; right: number; bottom: number; extend: string; border: Color; dash: string; width: number; fill: Color; text: string; ink: Color; size: string | number; h: string; v: string }
export interface Label extends Drawn { time: boolean; x: number; y: number; place: string; text: string; color: Color; ink: Color; style: string; size: string | number }
export interface Poly extends Drawn { time: boolean; points: [x: number, y: number][]; curved: boolean; closed: boolean; line: Color; fill: Color; dash: string; width: number }
export interface Cell { text: string; ink: Color; fill: Color; size: string | number; align: string; /** 指定的宽高，占图的百分之几 */ w?: number; h?: number; /** 合并了几列几行 */ cols?: number; rows?: number }
export interface Table extends Drawn { place: string; fill: Color; border: Color; width: number; frame: Color; frameWidth: number; /** 被合并的格子是 null */ rows: (Cell | null)[][] }
export interface Drawings { lines: Line[]; bands: ({ a: Line; b: Line; color: Color } & Drawn)[]; boxes: Box[]; labels: Label[]; polys: Poly[]; tables: Table[] }

export interface Input { key: string; type: string; title: string; group: string; tooltip: string; value: unknown; defval: unknown; options?: string[] | number[]; /** 选项显示的文字 */ names?: string[]; min?: number; max?: number; step?: number }
/** 一笔买卖。没有 exit 的还没平仓，profit 按最后一根的收盘价算。At 是第几根，含预热的 */
export interface Deal { buy: boolean; name: string; size: number; entry: number; entryAt: number; entryTime: number; exitName?: string; exit?: number; exitAt?: number; exitTime?: number; profit: number; percent: number; fee: number }
export interface Backtest {
  capital: number; currency: string; /** 已平仓的净利润 */ net: number; /** 还没平仓的盈亏 */ open: number; gross: number; loss: number; drawdown: number; drawdownPercent: number;
  wins: number; losses: number; evens: number; fees: number; /** 没有设手续费和滑点 */ free: boolean; /** 第一次开仓时全部买入并一直拿着 */ hold?: number; holdPercent?: number;
  from: number; to: number; bars: number; times: Float64Array; equity: Float64Array; deals: Deal[];
}
/** order 是策略的买卖，title 是 buy 或 sell */
export interface Signal { kind: 'alert' | 'alertcondition' | 'order'; title: string; message: string; time: number }
export interface Result {
  strategy: boolean; title: string; short: string; main: boolean; /** 脚本指定的小数位 */ digits?: number;
  layers: Layer[]; drawings: { main: Drawings; sub: Drawings }; inputs: Input[]; warnings: string[];
  /** 从哪根开始算、算了多少根。太慢的脚本只算最近一段 */ first?: number; count?: number; /** 前面多少根只是预热，不画。first 和 count 已经不含它们 */ skip?: number;
  /** 模拟账户跟单时才有 */ follow?: Follow;
  /** 后台检查提醒时才有。time 是触发的那根 K 线 */ alerts?: Signal[];
  /** 策略脚本才有 */ backtest?: Backtest;
}

/** 主线程和运行线程之间的消息 */
export interface Info { ticker: string; name: string; tick: number; digits: number; currency: string; stock: boolean; /** 总股数，脚本用到时才取 */ shares?: number }
/** 每根 K 线 7 个数：开盘时间、收盘时间、开、高、低、收、量 */
export type Packed = Float64Array;
/** 一组参数的结果。late 是最后三成时间里赚了本金的百分之几 */
export interface Score { net: number; percent: number; drawdown: number; trades: number; rate?: number; factor?: number; late?: number }
/** 脚本太重时只算最近一段：从哪根开始，别的周期有没有少取 */
export interface Cut { from?: number; brief: boolean }
export type ToWorker = { type: 'run'; id: number; source: string; inputs: Record<string, unknown>; bars: Packed; /** bars 开头有多少根是图左边之外的预热 */ warm?: number; /** 上次截到了哪里，这次照旧 */ cut?: Cut; info: Info; timeframe: string; /** 只要几个结果数字，自动试参数用 */ brief?: boolean } | { type: 'bars'; key: number; bars?: Packed; info?: Info; error?: string };
export type FromWorker = { type: 'need'; id: number; key: number; ticker: string; timeframe: string; from?: number; to?: number } | { type: 'step'; id: number; done: number } | { type: 'done'; id: number; ms: number; result: Result; /** 线程里留着状态，下次只算最后一根 */ kept?: boolean; cut?: Cut } | { type: 'score'; id: number; score: Score } | { type: 'fail'; id: number; error: string };
