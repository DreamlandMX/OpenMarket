import { scriptName } from '@om/shared';

/** 自带的脚本，都是自己写的。加到图上就成了用户自己的一份，能改参数、样式和代码 */
export type LibraryGroup = '形态识别' | '自动画线' | '策略';
export interface LibraryItem { /** 收藏时记的，换了界面语言也不变 */ id: string; name: string; group: LibraryGroup; about: string; /** 搜索时也能匹配的叫法 */ alias: string; source: string }

/** 高低点交替的转折点，放在 px（第几根）、py（价格）、pd（1 高 -1 低）里 */
const TURNS = (size: number) => `len = input.int(${size}, "转折点左右各看几根", minval=2, maxval=50)
ph = ta.pivothigh(high, len, len)
pl = ta.pivotlow(low, len, len)
var px = array.new_int(0)
var py = array.new_float(0)
var pd = array.new_int(0)
turn(y, d) =>
    n = array.size(pd)
    if n > 0 and array.get(pd, math.max(n - 1, 0)) == d
        if (y - array.get(py, n - 1)) * d > 0
            array.set(py, n - 1, y)
            array.set(px, n - 1, bar_index - len)
    else
        array.push(px, bar_index - len)
        array.push(py, y)
        array.push(pd, d)
    n
if not na(ph)
    turn(ph, 1)
if not na(pl)
    turn(pl, -1)
`;
const CLEAR = `    for old in line.all
        line.delete(old)
    for old in label.all
        label.delete(old)
`;
const head = (title: string, more = '') => `//@version=6\nindicator("${title}", overlay=true${more})\n`;
const plan = (title: string) => `//@version=6\nstrategy("${title}", overlay=true, initial_capital=10000, default_qty_type=strategy.percent_of_equity, default_qty_value=99, commission_type=strategy.commission.percent, commission_value=0.05)\nshorts = input.bool(true, "也做空")\n`;
/** 一个信号做多，另一个做空或平仓 */
const FLIP = `if goLong
    strategy.entry("多", strategy.long)
if goShort
    if shorts
        strategy.entry("空", strategy.short)
    else
        strategy.close("多")
`;

/** 名字、参数名、条件。up 看涨，down 看跌，none 中性 */
const CANDLES: [string, 'up' | 'down' | 'none', string][] = [
  ['看涨吞没', 'up', 'dn and white and black[1] and close >= open[1] and open <= close[1] and body > body[1] and small[1]'],
  ['看跌吞没', 'down', 'up and black and white[1] and close <= open[1] and open >= close[1] and body > body[1] and small[1]'],
  ['看涨孕线', 'up', 'dn[1] and long[1] and black[1] and white and small and high <= open[1] and low >= close[1]'],
  ['看跌孕线', 'down', 'up[1] and long[1] and white[1] and black and small and high <= close[1] and low >= open[1]'],
  ['锤子线', 'up', 'dn and small and body > 0 and lower >= 2 * body and upper <= 0.1 * span and mid > (high + low) / 2'],
  ['上吊线', 'down', 'up and small and body > 0 and lower >= 2 * body and upper <= 0.1 * span and mid > (high + low) / 2'],
  ['倒锤子线', 'up', 'dn and small and body > 0 and upper >= 2 * body and lower <= 0.1 * span and mid < (high + low) / 2'],
  ['射击之星', 'down', 'up and small and body > 0 and upper >= 2 * body and lower <= 0.1 * span and mid < (high + low) / 2'],
  ['启明星', 'up', 'dn[2] and long[2] and black[2] and small[1] and math.max(open[1], close[1]) < mid[2] and white and long and close >= mid[2]'],
  ['黄昏星', 'down', 'up[2] and long[2] and white[2] and small[1] and math.min(open[1], close[1]) > mid[2] and black and long and close <= mid[2]'],
  ['十字启明星', 'up', 'dn[2] and long[2] and black[2] and doji[1] and math.max(open[1], close[1]) < mid[2] and white and long and close >= mid[2]'],
  ['十字黄昏星', 'down', 'up[2] and long[2] and white[2] and doji[1] and math.min(open[1], close[1]) > mid[2] and black and long and close <= mid[2]'],
  ['弃婴（看涨）', 'up', 'dn[2] and black[2] and doji[1] and high[1] < low[2] and white and low > high[1]'],
  ['弃婴（看跌）', 'down', 'up[2] and white[2] and doji[1] and low[1] > high[2] and black and high < low[1]'],
  ['刺透形态', 'up', 'dn[1] and black[1] and long[1] and white and open <= low[1] and close > mid[1] and close < open[1]'],
  ['乌云盖顶', 'down', 'up[1] and white[1] and long[1] and black and open >= high[1] and close < mid[1] and close > open[1]'],
  ['红三兵', 'up', 'long and long[1] and long[2] and white and white[1] and white[2] and close > close[1] and close[1] > close[2] and open < close[1] and open > open[1] and open[1] < close[2] and open[1] > open[2] and upper < 0.25 * span'],
  ['三只乌鸦', 'down', 'long and long[1] and long[2] and black and black[1] and black[2] and close < close[1] and close[1] < close[2] and open > close[1] and open < open[1] and open[1] > close[2] and open[1] < open[2] and lower < 0.25 * span'],
  ['上升三法', 'up', 'up[4] and long[4] and white[4] and small[3] and small[2] and small[1] and black[3] and black[1] and math.min(low[1], low[2], low[3]) > low[4] and math.max(high[1], high[2], high[3]) < high[4] and white and long and close > close[4]'],
  ['下降三法', 'down', 'dn[4] and long[4] and black[4] and small[3] and small[2] and small[1] and white[3] and white[1] and math.max(high[1], high[2], high[3]) < high[4] and math.min(low[1], low[2], low[3]) > low[4] and black and long and close < close[4]'],
  ['向上跳空并列', 'up', 'up[2] and long[2] and white[2] and white[1] and open[1] > close[2] and black and open < close[1] and close > close[2] and close < open[1]'],
  ['向下跳空并列', 'down', 'dn[2] and long[2] and black[2] and black[1] and open[1] < close[2] and white and open > close[1] and close < close[2] and close > open[1]'],
  ['看涨反冲', 'up', 'black[1] and long[1] and lower[1] <= 0.05 * span[1] and white and long and open > open[1] and lower <= 0.05 * span'],
  ['看跌反冲', 'down', 'white[1] and long[1] and upper[1] <= 0.05 * span[1] and black and long and open < open[1] and upper <= 0.05 * span'],
  ['镊子底', 'up', 'dn[1] and long[1] and black[1] and white and math.abs(low - low[1]) <= 0.05 * avg'],
  ['镊子顶', 'down', 'up[1] and long[1] and white[1] and black and math.abs(high - high[1]) <= 0.05 * avg'],
  ['蜻蜓十字', 'up', 'doji and upper <= 0.05 * span and lower >= 0.7 * span'],
  ['墓碑十字', 'down', 'doji and lower <= 0.05 * span and upper >= 0.7 * span'],
  ['光头光脚阳线', 'up', 'white and long and upper <= 0.03 * body and lower <= 0.03 * body'],
  ['光头光脚阴线', 'down', 'black and long and upper <= 0.03 * body and lower <= 0.03 * body'],
  ['长下影线', 'up', 'lower > 0.75 * span and not doji'],
  ['长上影线', 'down', 'upper > 0.75 * span and not doji'],
  ['纺锤线', 'none', 'small and not doji and upper >= 0.34 * span and lower >= 0.34 * span'],
  ['十字星', 'none', 'doji and upper > 0.05 * span and lower > 0.05 * span'],
];
/** 太常见，默认不标，免得满图都是 */
const NOISY = new Set(['长下影线', '长上影线', '纺锤线', '十字星', '光头光脚阳线', '光头光脚阴线']);

const candles = `${head('K 线形态', ', max_labels_count=500')}trendLen = input.int(50, "用多少根均线判断趋势", minval=5, maxval=200)
most = input.int(15, "最多标几处，从最近的算起", minval=1, maxval=400)
${CANDLES.map(([name, side], i) => `on${i} = input.bool(${!NOISY.has(name)}, "${name}", group="${{ up: '看涨', down: '看跌', none: '中性' }[side]}")`).join('\n')}

base = ta.sma(close, trendLen)
up = close > base
dn = close < base
body = math.abs(close - open)
avg = ta.ema(body, 14)
span = high - low
upper = high - math.max(open, close)
lower = math.min(open, close) - low
mid = (open + close) / 2
white = close > open
black = close < open
small = body < avg
long = body > avg
doji = span > 0 and body <= 0.05 * span

bullText = ""
bearText = ""
flatText = ""
${CANDLES.map(([name, side, test], i) => { const v = { up: 'bullText', down: 'bearText', none: 'flatText' }[side]; return `hit${i} = ${test}\nif on${i} and hit${i}\n    ${v} := ${v} == "" ? "${name}" : ${v} + "\\n${name}"`; }).join('\n')}

var marks = array.new_label(0)
keep(l) =>
    array.push(marks, l)
    if array.size(marks) > most
        label.delete(array.shift(marks))
    0
if bullText != ""
    keep(label.new(bar_index, low, bullText, style=label.style_label_up, color=color.teal, textcolor=color.white, size=size.small))
if bearText != ""
    keep(label.new(bar_index, high, bearText, style=label.style_label_down, color=color.red, textcolor=color.white, size=size.small))
if flatText != ""
    keep(label.new(bar_index, high, flatText, style=label.style_label_down, color=color.gray, textcolor=color.white, size=size.small))
alertcondition(bullText != "", "出现看涨形态")
alertcondition(bearText != "", "出现看跌形态")
`;

const shapes = `${head('图表形态', ', max_lines_count=500, max_labels_count=200')}${TURNS(6)}tol = input.float(20, "两个顶或底最多差百分之几（占形态高度）", minval=5, maxval=50) / 100
showTops = input.bool(true, "双顶双底、三重顶底")
showHead = input.bool(true, "头肩顶、头肩底")
showCup = input.bool(true, "杯柄")
showWedge = input.bool(true, "三角形、楔形、矩形")
showFlag = input.bool(true, "旗形、三角旗")
showWave = input.bool(false, "艾略特五浪")
most = input.int(12, "最多画几个，从最近的算起", minval=1, maxval=40)

seg(a, b, c) =>
    line.new(array.get(px, a), array.get(py, a), array.get(px, b), array.get(py, b), color=c, width=2)
name(k, t, c, d) =>
    label.new(array.get(px, k), array.get(py, k), t, color=c, textcolor=color.white, style=d > 0 ? label.style_label_down : label.style_label_up, size=size.small)

if barstate.islast
${CLEAR}    n = array.size(px)
    drawn = 0
    i = n - 1
    while i >= 4 and drawn < most
        used = 0
        d = array.get(pd, i)
        // 最后这个点已经越过颈线，形态才算走完
        e = array.get(py, i)
        p1 = array.get(py, i - 1)
        p2 = array.get(py, i - 2)
        p3 = array.get(py, i - 3)
        p4 = array.get(py, i - 4)
        tint = d < 0 ? color.red : color.teal
        // d 是 -1 时，p1 和 p3 是顶，p2 和 p4 是底；反过来同理
        if i >= 6 and showHead and used == 0
            p5 = array.get(py, i - 5)
            p6 = array.get(py, i - 6)
            tall = math.abs(p3 - (p2 + p4) / 2)
            neck = d < 0 ? math.min(p2, p4) : math.max(p2, p4)
            if (p1 - p3) * d > tall * 0.15 and (p5 - p3) * d > tall * 0.15 and math.abs(p1 - p5) <= tall * tol * 1.5 and math.abs(p2 - p4) <= tall * tol * 1.5 and (e - neck) * d > 0 and (p6 - p5) * d > 0
                used := 6
                for k = i - 6 to i - 1
                    seg(k, k + 1, tint)
                seg(i - 4, i - 2, color.gray)
                name(i - 3, d < 0 ? "头肩顶" : "头肩底", tint, -d)
        if i >= 6 and showTops and used == 0
            p5 = array.get(py, i - 5)
            p6 = array.get(py, i - 6)
            neck = d < 0 ? math.min(p2, p4) : math.max(p2, p4)
            tall = math.abs(p3 - neck)
            if math.abs(p1 - p3) <= tall * tol and math.abs(p3 - p5) <= tall * tol and (e - neck) * d > 0 and (p6 - neck) * d > 0
                used := 6
                for k = i - 6 to i - 1
                    seg(k, k + 1, tint)
                name(i - 3, d < 0 ? "三重顶" : "三重底", tint, -d)
        if showCup and used == 0 and i >= 5
            // 杯柄：两个杯沿差不多高，柄的回调比杯浅得多，然后突破
            p5 = array.get(py, i - 5)
            deep = math.abs(p3 - p2)
            wide = array.get(px, i - 2) - array.get(px, i - 4)
            if math.abs(p4 - p2) <= deep * tol and math.abs(p1 - p2) <= deep * 0.4 and (e - p2) * d > 0 and wide > 2 * (array.get(px, i) - array.get(px, i - 2)) and (p5 - p4) * d < 0
                used := 4
                for k = i - 4 to i - 1
                    seg(k, k + 1, tint)
                name(i - 3, d > 0 ? "杯柄" : "倒杯柄", tint, d > 0 ? -1 : 1)
        if showTops and used == 0
            tall = math.abs(p1 - p2)
            if math.abs(p1 - p3) <= tall * tol and (e - p2) * d > 0 and (p4 - p2) * d > 0
                used := 4
                for k = i - 4 to i - 1
                    seg(k, k + 1, tint)
                name(i - 1, d < 0 ? "双顶" : "双底", tint, -d)
        if i >= 5 and used == 0 and (showWedge or showFlag)
            p5 = array.get(py, i - 5)
            a1 = d > 0 ? p4 : p3
            a2 = d > 0 ? p2 : p1
            b1 = d > 0 ? p3 : p4
            b2 = d > 0 ? p1 : p2
            w1 = a1 - b1
            w2 = a2 - b2
            range1 = math.max(a1, a2) - math.min(b1, b2)
            ua = (a2 - a1) / range1
            ub = (b2 - b1) / range1
            pole = math.abs(p4 - p5)
            broke = d > 0 ? e > a2 : e < b2
            flag = showFlag and pole > range1 * 2
            narrow = w2 < w1 * 0.7
            even = w2 >= w1 * 0.7 and w2 <= w1 * 1.4
            word = ""
            if broke and w1 > 0 and w2 > 0
                if flag
                    word := narrow ? "三角旗" : even ? "旗形" : ""
                else if showWedge and narrow
                    word := ua < -0.12 and ub > 0.12 ? "对称三角形" : math.abs(ua) <= 0.12 and ub > 0.12 ? "上升三角形" : math.abs(ub) <= 0.12 and ua < -0.12 ? "下降三角形" : ua > 0.12 and ub > 0.12 ? "上升楔形" : ua < -0.12 and ub < -0.12 ? "下降楔形" : ""
                else if showWedge and even and math.abs(ua) <= 0.12 and math.abs(ub) <= 0.12
                    word := "矩形"
            if word != ""
                used := 4
                seg(i - 4, i - 2, tint)
                seg(i - 3, i - 1, tint)
                if flag
                    seg(i - 5, i - 4, tint)
                seg(i - 1, i, color.gray)
                name(d > 0 ? i - 1 : i - 1, word, tint, d > 0 ? -1 : 1)
        if i >= 5 and used == 0 and showWave
            p5 = array.get(py, i - 5)
            one = (p4 - p5) * d
            three = (p2 - p3) * d
            five = (e - p1) * d
            if one > 0 and (p3 - p5) * d > 0 and (p2 - p4) * d > 0 and (p1 - p4) * d > 0 and (e - p2) * d > 0 and not (three < one and three < five)
                used := 5
                for k = i - 5 to i - 1
                    seg(k, k + 1, color.orange)
                    name(k + 1, str.tostring(k - i + 6), color.orange, array.get(pd, k + 1))
        if used > 0
            drawn += 1
            i := i - used
        else
            i := i - 1
`;

const zig = `${head('之字转向', ', max_lines_count=500, max_labels_count=500')}${TURNS(8)}words = input.bool(true, "写出涨跌幅")
if barstate.islast
${CLEAR}    n = array.size(px)
    if n > 1
        for i = math.max(1, n - 240) to n - 1
            a = array.get(py, i - 1)
            b = array.get(py, i)
            line.new(array.get(px, i - 1), a, array.get(px, i), b, color=b > a ? color.teal : color.red, width=2)
            if words
                label.new(array.get(px, i), b, str.tostring((b - a) / a * 100, "#.##") + "%", style=b > a ? label.style_label_down : label.style_label_up, color=color.new(color.gray, 100), textcolor=b > a ? color.teal : color.red, size=size.small)
        // 最后一段还没走完，用虚线
        line.new(array.get(px, n - 1), array.get(py, n - 1), bar_index, close, color=color.gray, style=line.style_dashed)
`;
const trends = `${head('自动趋势线', ', max_lines_count=50')}${TURNS(10)}look = input.int(8, "最近多少个转折点里找", minval=3, maxval=30)
if barstate.islast
${CLEAR}    n = array.size(px)
    for d = -1 to 1 by 2
        // 从新到旧找两个点：连起来以后，中间和后面都没有收盘越过去
        done = false
        for i = n - 1 to math.max(0, n - look * 2)
            if i >= 0 and not done
                if array.get(pd, i) == d
                    for j = i - 1 to math.max(0, i - look * 2)
                        if j >= 0 and not done
                            if array.get(pd, j) == d
                                x1 = array.get(px, j)
                                y1 = array.get(py, j)
                                x2 = array.get(px, i)
                                y2 = array.get(py, i)
                                k = (y2 - y1) / (x2 - x1)
                                good = true
                                if (y2 - y1) * d < 0
                                    for x = x1 + 1 to bar_index - 1
                                        if (close[bar_index - x] - (y1 + k * (x - x1))) * d > 0
                                            good := false
                                            break
                                    if good
                                        done := true
                                        line.new(x1, y1, x2, y2, color=d > 0 ? color.red : color.teal, width=2, extend=extend.right)
`;
/** 最近一段走势的两头 */
const fibs = `${head('自动斐波那契回撤', ', max_lines_count=50')}${TURNS(12)}inks = input.bool(true, "写出比例和价格")
rung(x1, x2, a, b, r, c) =>
    y = b + (a - b) * r
    line.new(x1, y, x2, y, color=c)
    if inks
        label.new(x2, y, str.tostring(r, "#.###") + "（" + str.tostring(y, format.mintick) + "）", style=label.style_label_left, color=color.new(color.gray, 100), textcolor=c, size=size.small)
if barstate.islast
${CLEAR}    n = array.size(px)
    if n > 1
        a = array.get(py, n - 2)
        b = array.get(py, n - 1)
        x1 = array.get(px, n - 2)
        x2 = bar_index + 5
        line.new(x1, a, array.get(px, n - 1), b, color=color.gray, style=line.style_dashed)
        rung(x1, x2, a, b, 0, color.gray)
        rung(x1, x2, a, b, 0.236, color.red)
        rung(x1, x2, a, b, 0.382, color.orange)
        rung(x1, x2, a, b, 0.5, color.green)
        rung(x1, x2, a, b, 0.618, color.teal)
        rung(x1, x2, a, b, 0.786, color.blue)
        rung(x1, x2, a, b, 1, color.gray)
`;
const fibx = `${head('自动斐波那契扩展', ', max_lines_count=50')}${TURNS(12)}rung(x1, x2, from, move, r, c) =>
    y = from + move * r
    line.new(x1, y, x2, y, color=c)
    label.new(x2, y, str.tostring(r, "#.###") + "（" + str.tostring(y, format.mintick) + "）", style=label.style_label_left, color=color.new(color.gray, 100), textcolor=c, size=size.small)
if barstate.islast
${CLEAR}    n = array.size(px)
    if n > 2
        a = array.get(py, n - 3)
        b = array.get(py, n - 2)
        c = array.get(py, n - 1)
        x1 = array.get(px, n - 1)
        x2 = bar_index + 5
        line.new(array.get(px, n - 3), a, array.get(px, n - 2), b, color=color.gray, style=line.style_dashed)
        line.new(array.get(px, n - 2), b, x1, c, color=color.gray, style=line.style_dashed)
        rung(x1, x2, c, b - a, 0, color.gray)
        rung(x1, x2, c, b - a, 0.618, color.teal)
        rung(x1, x2, c, b - a, 1, color.green)
        rung(x1, x2, c, b - a, 1.618, color.orange)
        rung(x1, x2, c, b - a, 2.618, color.red)
`;
const fork = `${head('自动音叉', ', max_lines_count=50')}${TURNS(12)}if barstate.islast
${CLEAR}    n = array.size(px)
    if n > 2
        x1 = array.get(px, n - 3)
        y1 = array.get(py, n - 3)
        x2 = array.get(px, n - 2)
        y2 = array.get(py, n - 2)
        x3 = array.get(px, n - 1)
        y3 = array.get(py, n - 1)
        mx = (x2 + x3) / 2
        my = (y2 + y3) / 2
        k = (my - y1) / (mx - x1)
        far = bar_index + 20
        line.new(x1, y1, far, y1 + k * (far - x1), color=color.orange, width=2)
        line.new(x2, y2, far, y2 + k * (far - x2), color=color.blue)
        line.new(x3, y3, far, y3 + k * (far - x3), color=color.blue)
        line.new(x2, y2, x3, y3, color=color.gray, style=line.style_dashed)
`;
const levels = `${head('自动关键价位', ', max_lines_count=50, max_labels_count=50')}${TURNS(10)}count = input.int(6, "最多画几条", minval=1, maxval=15)
near = input.float(0.6, "差几倍平均波动算同一个价位", minval=0.1, maxval=3, step=0.1)
atr = ta.atr(14)
if barstate.islast
${CLEAR}    n = array.size(px)
    gone = array.new_int(0)
    for c = 1 to count
        // 每次挑附近转折点最多的一个价位，挑过的不再算
        best = 0
        at = -1
        if n > 0
            for i = n - 1 to math.max(0, n - 60)
                if not array.includes(gone, i)
                    hits = 0
                    for j = n - 1 to math.max(0, n - 60)
                        if not array.includes(gone, j) and math.abs(array.get(py, i) - array.get(py, j)) <= atr * near
                            hits += 1
                    if hits > best
                        best := hits
                        at := i
        if best >= 2
            total = 0.0
            from = bar_index
            y = array.get(py, at)
            for j = n - 1 to math.max(0, n - 60)
                if not array.includes(gone, j) and math.abs(y - array.get(py, j)) <= atr * near
                    total += array.get(py, j)
                    from := math.min(from, array.get(px, j))
                    array.push(gone, j)
            v = total / best
            tint = v > close ? color.red : color.teal
            line.new(from, v, bar_index, v, color=tint, width=best >= 4 ? 3 : 2, extend=extend.right)
            label.new(bar_index + 3, v, str.tostring(v, format.mintick) + "，碰过 " + str.tostring(best) + " 次", style=label.style_label_left, color=color.new(color.gray, 100), textcolor=tint, size=size.small)
`;
const regress = `${head('线性回归通道', ', max_lines_count=10')}size = input.int(100, "用多少根", minval=10, maxval=500)
mult = input.float(2, "上下边离中线几倍标准差", minval=0.5, maxval=5, step=0.5)
right = ta.linreg(close, size, 0)
left = ta.linreg(close, size, size - 1)
if barstate.islast and not na(right)
${CLEAR}    s = 0.0
    k = (right - left) / (size - 1)
    for i = 0 to size - 1
        s += math.pow(close[i] - (right - k * i), 2)
    dev = math.sqrt(s / size) * mult
    line.new(bar_index - size + 1, left, bar_index, right, color=color.orange, extend=extend.right)
    line.new(bar_index - size + 1, left + dev, bar_index, right + dev, color=color.blue, extend=extend.right)
    line.new(bar_index - size + 1, left - dev, bar_index, right - dev, color=color.blue, extend=extend.right)
`;
const fractals = `${head('分形', '')}n = input.int(2, "左右各看几根", minval=1, maxval=10)
top = ta.pivothigh(high, n, n)
bottom = ta.pivotlow(low, n, n)
plotshape(not na(top), "顶分形", shape.triangledown, location.abovebar, color.red, offset=-n, size=size.tiny)
plotshape(not na(bottom), "底分形", shape.triangleup, location.belowbar, color.teal, offset=-n, size=size.tiny)
alertcondition(not na(top), "出现顶分形")
alertcondition(not na(bottom), "出现底分形")
`;
const olds = `${head('前一天、周、月的高低点', '')}showDay = input.bool(true, "昨天")
showWeek = input.bool(true, "上周")
showMonth = input.bool(false, "上个月")
clip = input.bool(true, "离现在的价格太远时不画，免得 K 线被压扁")
track(fresh) =>
    var float h = na
    var float l = na
    var float ph = na
    var float pl = na
    if fresh
        ph := h
        pl := l
        h := high
        l := low
    else
        h := na(h) ? high : math.max(h, high)
        l := na(l) ? low : math.min(l, low)
    [ph, pl]
[dh, dl] = track(timeframe.change("D"))
[wh, wl] = track(timeframe.change("W"))
[mh, ml] = track(timeframe.change("M"))
top = ta.highest(high, 150)
floor = ta.lowest(low, 150)
room = (top - floor) * 0.25
seen(v, on) => on and (not clip or v <= top + room and v >= floor - room) ? v : na
plot(seen(dh, showDay), "昨天最高", color=color.red, style=plot.style_linebr)
plot(seen(dl, showDay), "昨天最低", color=color.teal, style=plot.style_linebr)
plot(seen(wh, showWeek), "上周最高", color=color.orange, style=plot.style_linebr, linewidth=2)
plot(seen(wl, showWeek), "上周最低", color=color.blue, style=plot.style_linebr, linewidth=2)
plot(seen(mh, showMonth), "上月最高", color=color.fuchsia, style=plot.style_linebr, linewidth=2)
plot(seen(ml, showMonth), "上月最低", color=color.purple, style=plot.style_linebr, linewidth=2)
`;
const peaks = `${head('新高新低', ', max_labels_count=10')}size = input.int(252, "看最近多少根。日线 252 根约一年", minval=5, maxval=1000)
h = ta.highest(high, size)
l = ta.lowest(low, size)
plot(h, "区间最高", color=color.red)
plot(l, "区间最低", color=color.teal)
newHigh = high >= h and high > nz(h[1], high)
newLow = low <= l and low < nz(l[1], low)
plotshape(newHigh, "创新高", shape.triangleup, location.belowbar, color.teal, size=size.tiny)
plotshape(newLow, "创新低", shape.triangledown, location.abovebar, color.red, size=size.tiny)
alertcondition(newHigh, "创新高")
alertcondition(newLow, "创新低")
`;
const cross = `${head('均线交叉信号', '')}a = input.int(9, "快线周期", minval=1, maxval=200)
b = input.int(21, "慢线周期", minval=2, maxval=400)
fast = ta.sma(close, a)
slow = ta.sma(close, b)
plot(fast, "快线", color=color.orange)
plot(slow, "慢线", color=color.blue)
plotshape(ta.crossover(fast, slow), "金叉", shape.labelup, location.belowbar, color.teal, text="金叉", textcolor=color.white)
plotshape(ta.crossunder(fast, slow), "死叉", shape.labeldown, location.abovebar, color.red, text="死叉", textcolor=color.white)
alertcondition(ta.crossover(fast, slow), "金叉")
alertcondition(ta.crossunder(fast, slow), "死叉")
`;

const nine = `${head('神奇九转', ', max_labels_count=500')}whole = input.bool(true, "只留数满 9 根的，和正在数的")
var up = 0
var dn = 0
up := close > close[4] ? up + 1 : 0
dn := close < close[4] ? dn + 1 : 0
var ups = array.new_label(0)
var dns = array.new_label(0)
if up == 0
    if whole and array.size(ups) < 9 and array.size(ups) > 0
        for l in ups
            label.delete(l)
    array.clear(ups)
if dn == 0
    if whole and array.size(dns) < 9 and array.size(dns) > 0
        for l in dns
            label.delete(l)
    array.clear(dns)
if up >= 1 and up <= 9
    array.push(ups, label.new(bar_index, high, str.tostring(up), yloc=yloc.abovebar, style=up == 9 ? label.style_label_down : label.style_none, color=color.red, textcolor=up == 9 ? color.white : color.red, size=size.small))
if dn >= 1 and dn <= 9
    array.push(dns, label.new(bar_index, low, str.tostring(dn), yloc=yloc.belowbar, style=dn == 9 ? label.style_label_up : label.style_none, color=color.teal, textcolor=dn == 9 ? color.white : color.teal, size=size.small))
alertcondition(up == 9, "上涨数到 9")
alertcondition(dn == 9, "下跌数到 9")
`;
const apart = `${head('背离', ', max_lines_count=200, max_labels_count=100')}kind = input.string("MACD", "和哪个指标比", options=["MACD", "RSI"])
len = input.int(5, "转折点左右各看几根", minval=2, maxval=30)
far = input.int(60, "两个转折点最多隔几根", minval=10, maxval=300)
[dif, dea, hist] = ta.macd(close, 12, 26, 9)
strength = ta.rsi(close, 14)
v = kind == "RSI" ? strength : dif
ph = ta.pivothigh(high, len, len)
pl = ta.pivotlow(low, len, len)
var float hp = na
var float hv = na
var int hx = na
var float lp = na
var float lv = na
var int lx = na
at = bar_index - len
topOff = not na(ph) and not na(hx) and at - hx <= far and ph > hp and v[len] < hv
lowOff = not na(pl) and not na(lx) and at - lx <= far and pl < lp and v[len] > lv
if topOff
    line.new(hx, hp, at, ph, color=color.red, width=2)
    label.new(at, ph, "顶背离", style=label.style_label_down, color=color.red, textcolor=color.white, size=size.small)
if lowOff
    line.new(lx, lp, at, pl, color=color.teal, width=2)
    label.new(at, pl, "底背离", style=label.style_label_up, color=color.teal, textcolor=color.white, size=size.small)
if not na(ph)
    hp := ph
    hv := v[len]
    hx := at
if not na(pl)
    lp := pl
    lv := v[len]
    lx := at
alertcondition(topOff, "出现顶背离")
alertcondition(lowOff, "出现底背离")
`;

const S = (title: string, body: string) => `${plan(title)}${body}${FLIP}`;
const strategies: [string, string, string, string, string][] = [
  ['s-moving-average-crossover', '双均线交叉策略', 'moving average crossover', '快线上穿慢线做多，下穿做空', `fast = ta.sma(close, input.int(9, "快线周期", minval=1))\nslow = ta.sma(close, input.int(21, "慢线周期", minval=2))\nplot(fast, "快线", color=color.orange)\nplot(slow, "慢线", color=color.blue)\ngoLong = ta.crossover(fast, slow)\ngoShort = ta.crossunder(fast, slow)\n`],
  ['s-macd', 'MACD 策略', 'macd', 'DIF 上穿 DEA 做多，下穿做空', `[dif, dea, hist] = ta.macd(close, input.int(12, "快线周期", minval=1), input.int(26, "慢线周期", minval=2), input.int(9, "信号周期", minval=1))\ngoLong = ta.crossover(dif, dea)\ngoShort = ta.crossunder(dif, dea)\n`],
  ['s-rsi', 'RSI 策略', 'rsi', 'RSI 从超卖区回来做多，从超买区回来做空', `r = ta.rsi(close, input.int(14, "周期", minval=2))\ngoLong = ta.crossover(r, input.int(30, "超卖", minval=1, maxval=50))\ngoShort = ta.crossunder(r, input.int(70, "超买", minval=50, maxval=99))\n`],
  ['s-stochastic-slow', '随机指标策略', 'stochastic slow', 'K 在低位上穿 D 做多，在高位下穿做空', `k = ta.sma(ta.stoch(close, high, low, input.int(14, "周期", minval=1)), 3)\nd = ta.sma(k, 3)\ngoLong = ta.crossover(k, d) and k < input.int(20, "超卖")\ngoShort = ta.crossunder(k, d) and k > input.int(80, "超买")\n`],
  ['s-bollinger-bands', '布林带策略', 'bollinger bands', '跌破下轨又收回来做多，突破上轨又跌回来做空', `[mid, top, low2] = ta.bb(close, input.int(20, "周期", minval=2), input.float(2, "倍数", minval=0.5, step=0.5))\nplot(top, "上轨", color=color.blue)\nplot(mid, "中轨", color=color.orange)\nplot(low2, "下轨", color=color.blue)\ngoLong = ta.crossover(close, low2)\ngoShort = ta.crossunder(close, top)\n`],
  ['s-supertrend', '超级趋势策略', 'supertrend', '超级趋势翻多做多，翻空做空', `[line1, dir] = ta.supertrend(input.float(3, "倍数", minval=0.5, step=0.5), input.int(10, "周期", minval=1))\nplot(line1, "超级趋势", color=dir < 0 ? color.teal : color.red, linewidth=2)\ngoLong = ta.change(dir) < 0\ngoShort = ta.change(dir) > 0\n`],
  ['s-parabolic-sar', '抛物线转向策略', 'parabolic sar', '点跑到价格下面做多，上面做空', `s = ta.sar(input.float(0.02, "起步", step=0.01), input.float(0.02, "每次加", step=0.01), input.float(0.2, "上限", step=0.05))\nplot(s, "SAR", style=plot.style_circles, color=color.orange)\ngoLong = ta.crossover(close, s)\ngoShort = ta.crossunder(close, s)\n`],
  ['s-channel-breakout-donchian', '通道突破策略', 'channel breakout donchian', '收盘突破前 N 根最高做多，跌破最低做空', `n = input.int(20, "看多少根", minval=2)\ntop = ta.highest(high, n)[1]\nbottom = ta.lowest(low, n)[1]\nplot(top, "前高", color=color.teal)\nplot(bottom, "前低", color=color.red)\ngoLong = close > top\ngoShort = close < bottom\n`],
  ['s-keltner-channels', '肯特纳通道策略', 'keltner channels', '收盘突破上轨做多，跌破下轨做空', `[mid, top, bottom] = ta.kc(close, input.int(20, "周期", minval=2), input.float(2, "倍数", minval=0.5, step=0.5))\nplot(top, "上轨", color=color.blue)\nplot(mid, "中轨", color=color.orange)\nplot(bottom, "下轨", color=color.blue)\ngoLong = ta.crossover(close, top)\ngoShort = ta.crossunder(close, bottom)\n`],
  ['s-momentum', '动量策略', 'momentum', '价格比 N 根前高、而且还在加速时做多，反过来做空', `n = input.int(12, "看多少根", minval=1)\nm = close - close[n]\ngoLong = m > 0 and ta.change(m) > 0\ngoShort = m < 0 and ta.change(m) < 0\n`],
  ['s-consecutive-up-down', '连续涨跌策略', 'consecutive up down', '连涨 N 根做多，连跌 N 根做空', `n = input.int(3, "连续几根", minval=1)\nrises = ta.barssince(close <= close[1])\nfalls = ta.barssince(close >= close[1])\ngoLong = rises >= n\ngoShort = falls >= n\n`],
  ['s-inside-bar', '内包线策略', 'inside bar', '整根包在前一根里，收阳做多，收阴做空', `inside = high < high[1] and low > low[1]\ngoLong = inside and close > open\ngoShort = inside and close < open\n`],
  ['s-outside-bar', '外包线策略', 'outside bar', '整根包住前一根，收阳做多，收阴做空', `outside = high > high[1] and low < low[1]\ngoLong = outside and close > open\ngoShort = outside and close < open\n`],
  ['s-pivot-reversal', '转折点反转策略', 'pivot reversal', '突破最近的高点做多，跌破最近的低点做空', `a = input.int(4, "左边几根", minval=1)\nb = input.int(2, "右边几根", minval=1)\ntop = fixnan(ta.pivothigh(high, a, b))\nbottom = fixnan(ta.pivotlow(low, a, b))\nplot(top, "最近高点", color=color.red, style=plot.style_stepline)\nplot(bottom, "最近低点", color=color.teal, style=plot.style_stepline)\ngoLong = ta.crossover(close, top)\ngoShort = ta.crossunder(close, bottom)\n`],
  ['s-volatility-expansion', '波动突破策略', 'volatility expansion', '收盘比前一根多涨出几倍平均波动做多，多跌做空', `w = ta.atr(input.int(14, "周期", minval=1))[1] * input.float(1.5, "几倍平均波动", minval=0.5, step=0.25)\ngoLong = close - close[1] > w\ngoShort = close[1] - close > w\n`],
  ['s-adx-dmi-breakout', 'ADX 趋势策略', 'adx dmi breakout', '趋势够强时，DI+ 上穿做多，DI- 上穿做空', `[plus, minus, adx] = ta.dmi(input.int(14, "周期", minval=1), 14)\nstrong = adx > input.int(20, "ADX 至少多少", minval=5, maxval=60)\ngoLong = strong and ta.crossover(plus, minus)\ngoShort = strong and ta.crossunder(plus, minus)\n`],
  ['s-triple-ema', '三均线策略', 'triple ema', '短中长三条均线由上到下排好做多，反过来做空', `a = ta.ema(close, input.int(10, "短线", minval=1))\nb = ta.ema(close, input.int(20, "中线", minval=1))\nc = ta.ema(close, input.int(50, "长线", minval=1))\nplot(a, "短线", color=color.orange)\nplot(b, "中线", color=color.blue)\nplot(c, "长线", color=color.purple)\ngoLong = a > b and b > c and not (a[1] > b[1] and b[1] > c[1])\ngoShort = a < b and b < c and not (a[1] < b[1] and b[1] < c[1])\n`],
];

export const LIBRARY: readonly LibraryItem[] = [
  { id: 'candlestick-patterns', name: 'K 线形态', group: '形态识别', alias: 'candlestick patterns 蜡烛 吞没 锤子 十字星 启明星 黄昏星 孕线 乌云 三只乌鸦 红三兵', about: '自动标出吞没、锤子线、启明星等 34 种，每种能单独开关', source: candles },
  { id: 'chart-patterns', name: '图表形态', group: '形态识别', alias: 'chart patterns 双顶 双底 头肩 三角形 楔形 旗形 矩形 杯柄 三重顶 艾略特', about: '自动找双顶双底、头肩、三角形、楔形、旗形、杯柄等', source: shapes },
  { id: 'magic-nine', name: '神奇九转', group: '形态识别', alias: 'td sequential setup 九转 序列 tom demark td9', about: '收盘连着 9 根比 4 根前高或低，就标到 9，提示可能要转', source: nine },
  { id: 'divergence', name: '背离', group: '形态识别', alias: 'divergence macd rsi 顶背离 底背离', about: '价格创新高、MACD 或 RSI 却没有，连线标出来。转折点要等几根才能确认', source: apart },
  { id: 'williams-fractals', name: '分形', group: '形态识别', alias: 'williams fractals 顶分形 底分形', about: '标出比左右都高或都低的那一根', source: fractals },
  { id: 'ma-cross', name: '均线交叉信号', group: '形态识别', alias: 'ma cross 金叉 死叉', about: '两条均线，交叉的地方标金叉和死叉', source: cross },
  { id: 'zigzag-zig-zag', name: '之字转向', group: '自动画线', alias: 'zigzag zig zag', about: '把主要的高点和低点连起来，写出每段涨跌多少', source: zig },
  { id: 'auto-trendlines', name: '自动趋势线', group: '自动画线', alias: 'auto trendlines', about: '自动画出最近的上升支撑线和下降压力线', source: trends },
  { id: 'auto-fib-retracement', name: '自动斐波那契回撤', group: '自动画线', alias: 'auto fib retracement', about: '在最近一段走势上画好回撤位', source: fibs },
  { id: 'auto-fib-extension', name: '自动斐波那契扩展', group: '自动画线', alias: 'auto fib extension', about: '用最近三个转折点，估计下一段的目标', source: fibx },
  { id: 'auto-pitchfork', name: '自动音叉', group: '自动画线', alias: 'auto pitchfork', about: '用最近三个转折点画安德鲁音叉', source: fork },
  { id: 'auto-key-levels', name: '自动关键价位', group: '自动画线', alias: 'auto key levels support resistance 支撑 压力 阻力', about: '找出多次碰到的支撑和压力，写出碰过几次', source: levels },
  { id: 'linear-regression-channel', name: '线性回归通道', group: '自动画线', alias: 'linear regression channel', about: '最近一段的中心线和上下边', source: regress },
  { id: 'previous-day-week', name: '前一天、周、月的高低点', group: '自动画线', alias: 'previous day week month high low 昨高 昨低', about: '把昨天、上周、上个月的最高最低画在图上', source: olds },
  { id: '52-week-high', name: '新高新低', group: '自动画线', alias: '52 week high low all time high rolling 年内新高 历史新高', about: '最近一年或任意根数里的最高最低，创新高新低时标出来', source: peaks },
  ...strategies.map(([id, name, alias, about, body]): LibraryItem => ({ id, name, group: '策略', alias, about, source: S(name, body) })),
];
const plain = (s: string) => s.toLowerCase();
/** 数字越小越靠前，-1 是不匹配 */
export function libraryScore(i: LibraryItem, q: string) { const t = plain(q.trim()); return !t ? 0 : plain(i.name).includes(t) ? 1 : plain(i.alias).includes(t) ? 2 : plain(i.about).includes(t) ? 4 : -1; }
/** 去掉引号里的字和说明，换了语言也认得出是同一个 */
const bones = (s: string) => s.replace(/"[^"\n]*"|\/\/[^\n]*/g, '"').trim(), shapesOf = new Map<string, LibraryItem | undefined>(); let byBones: Map<string, LibraryItem> | undefined;
/** 这份脚本是哪个自带的。换过界面语言、调过参数的也认得 */
export function kitOf(source: string): LibraryItem | undefined {
  if (shapesOf.has(source)) return shapesOf.get(source); byBones ??= new Map(LIBRARY.map(i => [bones(i.source), i])); if (shapesOf.size > 200) shapesOf.clear();
  const name = scriptName(source), kit = byBones.get(bones(source)) ?? LIBRARY.find(i => i.name === name || scriptName(i.source) === name); shapesOf.set(source, kit); return kit;
}
/** 脚本叫什么。自带的跟着现在的界面语言 */
export const titleOf = (source: string) => { const kit = kitOf(source); return kit ? kit.name : scriptName(source); };
export const kitKey = (i: LibraryItem) => `kit:${i.id}`;
/** 收藏自己的脚本时记什么。没改过的自带脚本算同一个，不会收藏出两条 */
export const starKey = (s: { id: string; source: string }) => { const kit = LIBRARY.find(i => i.source.trim() === s.source.trim()); return kit ? kitKey(kit) : `pine:${s.id}`; };
