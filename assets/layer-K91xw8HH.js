import{l as e}from"./words-B1QIv9NR.js";import{kt as t}from"./src-BLWlsc4i.js";import{d as n,l as r}from"./labels-DuQWxV5K.js";import{U as i,et as a,nt as o,tt as s,x as c}from"./indicators-KbmwVtSn.js";import{i as l}from"./index.esm-CYCWH7wA.js";var u=t=>e(`len = input.int({0}, "转折点左右各看几根", minval=2, maxval=50)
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
`,[t]),d=`    for old in line.all
        line.delete(old)
    for old in label.all
        label.delete(old)
`,f=(e,t=``)=>`//@version=6
indicator("${e}", overlay=true${t})
`,p=t=>e(`//@version=6
strategy("{0}", overlay=true, initial_capital=10000, default_qty_type=strategy.percent_of_equity, default_qty_value=99, commission_type=strategy.commission.percent, commission_value=0.05)
shorts = input.bool(true, "也做空")
`,[t]),m=e(`if goLong
    strategy.entry("多", strategy.long)
if goShort
    if shorts
        strategy.entry("空", strategy.short)
    else
        strategy.close("多")
`),h=[[e(`看涨吞没`),`up`,`dn and white and black[1] and close >= open[1] and open <= close[1] and body > body[1] and small[1]`],[e(`看跌吞没`),`down`,`up and black and white[1] and close <= open[1] and open >= close[1] and body > body[1] and small[1]`],[e(`看涨孕线`),`up`,`dn[1] and long[1] and black[1] and white and small and high <= open[1] and low >= close[1]`],[e(`看跌孕线`),`down`,`up[1] and long[1] and white[1] and black and small and high <= close[1] and low >= open[1]`],[e(`锤子线`),`up`,`dn and small and body > 0 and lower >= 2 * body and upper <= 0.1 * span and mid > (high + low) / 2`],[e(`上吊线`),`down`,`up and small and body > 0 and lower >= 2 * body and upper <= 0.1 * span and mid > (high + low) / 2`],[e(`倒锤子线`),`up`,`dn and small and body > 0 and upper >= 2 * body and lower <= 0.1 * span and mid < (high + low) / 2`],[e(`射击之星`),`down`,`up and small and body > 0 and upper >= 2 * body and lower <= 0.1 * span and mid < (high + low) / 2`],[e(`启明星`),`up`,`dn[2] and long[2] and black[2] and small[1] and math.max(open[1], close[1]) < mid[2] and white and long and close >= mid[2]`],[e(`黄昏星`),`down`,`up[2] and long[2] and white[2] and small[1] and math.min(open[1], close[1]) > mid[2] and black and long and close <= mid[2]`],[e(`十字启明星`),`up`,`dn[2] and long[2] and black[2] and doji[1] and math.max(open[1], close[1]) < mid[2] and white and long and close >= mid[2]`],[e(`十字黄昏星`),`down`,`up[2] and long[2] and white[2] and doji[1] and math.min(open[1], close[1]) > mid[2] and black and long and close <= mid[2]`],[e(`弃婴（看涨）`),`up`,`dn[2] and black[2] and doji[1] and high[1] < low[2] and white and low > high[1]`],[e(`弃婴（看跌）`),`down`,`up[2] and white[2] and doji[1] and low[1] > high[2] and black and high < low[1]`],[e(`刺透形态`),`up`,`dn[1] and black[1] and long[1] and white and open <= low[1] and close > mid[1] and close < open[1]`],[e(`乌云盖顶`),`down`,`up[1] and white[1] and long[1] and black and open >= high[1] and close < mid[1] and close > open[1]`],[e(`红三兵`),`up`,`long and long[1] and long[2] and white and white[1] and white[2] and close > close[1] and close[1] > close[2] and open < close[1] and open > open[1] and open[1] < close[2] and open[1] > open[2] and upper < 0.25 * span`],[e(`三只乌鸦`),`down`,`long and long[1] and long[2] and black and black[1] and black[2] and close < close[1] and close[1] < close[2] and open > close[1] and open < open[1] and open[1] > close[2] and open[1] < open[2] and lower < 0.25 * span`],[e(`上升三法`),`up`,`up[4] and long[4] and white[4] and small[3] and small[2] and small[1] and black[3] and black[1] and math.min(low[1], low[2], low[3]) > low[4] and math.max(high[1], high[2], high[3]) < high[4] and white and long and close > close[4]`],[e(`下降三法`),`down`,`dn[4] and long[4] and black[4] and small[3] and small[2] and small[1] and white[3] and white[1] and math.max(high[1], high[2], high[3]) < high[4] and math.min(low[1], low[2], low[3]) > low[4] and black and long and close < close[4]`],[e(`向上跳空并列`),`up`,`up[2] and long[2] and white[2] and white[1] and open[1] > close[2] and black and open < close[1] and close > close[2] and close < open[1]`],[e(`向下跳空并列`),`down`,`dn[2] and long[2] and black[2] and black[1] and open[1] < close[2] and white and open > close[1] and close < close[2] and close > open[1]`],[e(`看涨反冲`),`up`,`black[1] and long[1] and lower[1] <= 0.05 * span[1] and white and long and open > open[1] and lower <= 0.05 * span`],[e(`看跌反冲`),`down`,`white[1] and long[1] and upper[1] <= 0.05 * span[1] and black and long and open < open[1] and upper <= 0.05 * span`],[e(`镊子底`),`up`,`dn[1] and long[1] and black[1] and white and math.abs(low - low[1]) <= 0.05 * avg`],[e(`镊子顶`),`down`,`up[1] and long[1] and white[1] and black and math.abs(high - high[1]) <= 0.05 * avg`],[e(`蜻蜓十字`),`up`,`doji and upper <= 0.05 * span and lower >= 0.7 * span`],[e(`墓碑十字`),`down`,`doji and lower <= 0.05 * span and upper >= 0.7 * span`],[e(`光头光脚阳线`),`up`,`white and long and upper <= 0.03 * body and lower <= 0.03 * body`],[e(`光头光脚阴线`),`down`,`black and long and upper <= 0.03 * body and lower <= 0.03 * body`],[e(`长下影线`),`up`,`lower > 0.75 * span and not doji`],[e(`长上影线`),`down`,`upper > 0.75 * span and not doji`],[e(`纺锤线`),`none`,`small and not doji and upper >= 0.34 * span and lower >= 0.34 * span`],[e(`十字星`),`none`,`doji and upper > 0.05 * span and lower > 0.05 * span`]],g=new Set([e(`长下影线`),e(`长上影线`),e(`纺锤线`),e(`十字星`),e(`光头光脚阳线`),e(`光头光脚阴线`)]),_=e(`{0}trendLen = input.int(50, "用多少根均线判断趋势", minval=5, maxval=200)
most = input.int(15, "最多标几处，从最近的算起", minval=1, maxval=400)
{1}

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
{2}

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
`,[f(e(`K 线形态`),`, max_labels_count=500`),h.map(([t,n],r)=>`on${r} = input.bool(${!g.has(t)}, "${t}", group="${{up:e(`看涨`),down:e(`看跌`),none:e(`中性`)}[n]}")`).join(`
`),h.map(([e,t,n],r)=>{let i={up:`bullText`,down:`bearText`,none:`flatText`}[t];return`hit${r} = ${n}
if on${r} and hit${r}
    ${i} := ${i} == "" ? "${e}" : ${i} + "\\n${e}"`}).join(`
`)]),v=e(`{0}{1}tol = input.float(20, "两个顶或底最多差百分之几（占形态高度）", minval=5, maxval=50) / 100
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
{2}    n = array.size(px)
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
`,[f(e(`图表形态`),`, max_lines_count=500, max_labels_count=200`),u(6),d]),y=e(`{0}{1}words = input.bool(true, "写出涨跌幅")
if barstate.islast
{2}    n = array.size(px)
    if n > 1
        for i = math.max(1, n - 240) to n - 1
            a = array.get(py, i - 1)
            b = array.get(py, i)
            line.new(array.get(px, i - 1), a, array.get(px, i), b, color=b > a ? color.teal : color.red, width=2)
            if words
                label.new(array.get(px, i), b, str.tostring((b - a) / a * 100, "#.##") + "%", style=b > a ? label.style_label_down : label.style_label_up, color=color.new(color.gray, 100), textcolor=b > a ? color.teal : color.red, size=size.small)
        // 最后一段还没走完，用虚线
        line.new(array.get(px, n - 1), array.get(py, n - 1), bar_index, close, color=color.gray, style=line.style_dashed)
`,[f(e(`之字转向`),`, max_lines_count=500, max_labels_count=500`),u(8),d]),b=e(`{0}{1}look = input.int(8, "最近多少个转折点里找", minval=3, maxval=30)
if barstate.islast
{2}    n = array.size(px)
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
`,[f(e(`自动趋势线`),`, max_lines_count=50`),u(10),d]),x=e(`{0}{1}inks = input.bool(true, "写出比例和价格")
rung(x1, x2, a, b, r, c) =>
    y = b + (a - b) * r
    line.new(x1, y, x2, y, color=c)
    if inks
        label.new(x2, y, str.tostring(r, "#.###") + "（" + str.tostring(y, format.mintick) + "）", style=label.style_label_left, color=color.new(color.gray, 100), textcolor=c, size=size.small)
if barstate.islast
{2}    n = array.size(px)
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
`,[f(e(`自动斐波那契回撤`),`, max_lines_count=50`),u(12),d]),S=e(`{0}{1}rung(x1, x2, from, move, r, c) =>
    y = from + move * r
    line.new(x1, y, x2, y, color=c)
    label.new(x2, y, str.tostring(r, "#.###") + "（" + str.tostring(y, format.mintick) + "）", style=label.style_label_left, color=color.new(color.gray, 100), textcolor=c, size=size.small)
if barstate.islast
{2}    n = array.size(px)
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
`,[f(e(`自动斐波那契扩展`),`, max_lines_count=50`),u(12),d]),C=`${f(e(`自动音叉`),`, max_lines_count=50`)}${u(12)}if barstate.islast
${d}    n = array.size(px)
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
`,w=e(`{0}{1}count = input.int(6, "最多画几条", minval=1, maxval=15)
near = input.float(0.6, "差几倍平均波动算同一个价位", minval=0.1, maxval=3, step=0.1)
atr = ta.atr(14)
if barstate.islast
{2}    n = array.size(px)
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
`,[f(e(`自动关键价位`),`, max_lines_count=50, max_labels_count=50`),u(10),d]),T=e(`{0}size = input.int(100, "用多少根", minval=10, maxval=500)
mult = input.float(2, "上下边离中线几倍标准差", minval=0.5, maxval=5, step=0.5)
right = ta.linreg(close, size, 0)
left = ta.linreg(close, size, size - 1)
if barstate.islast and not na(right)
{1}    s = 0.0
    k = (right - left) / (size - 1)
    for i = 0 to size - 1
        s += math.pow(close[i] - (right - k * i), 2)
    dev = math.sqrt(s / size) * mult
    line.new(bar_index - size + 1, left, bar_index, right, color=color.orange, extend=extend.right)
    line.new(bar_index - size + 1, left + dev, bar_index, right + dev, color=color.blue, extend=extend.right)
    line.new(bar_index - size + 1, left - dev, bar_index, right - dev, color=color.blue, extend=extend.right)
`,[f(e(`线性回归通道`),`, max_lines_count=10`),d]),E=e(`{0}n = input.int(2, "左右各看几根", minval=1, maxval=10)
top = ta.pivothigh(high, n, n)
bottom = ta.pivotlow(low, n, n)
plotshape(not na(top), "顶分形", shape.triangledown, location.abovebar, color.red, offset=-n, size=size.tiny)
plotshape(not na(bottom), "底分形", shape.triangleup, location.belowbar, color.teal, offset=-n, size=size.tiny)
alertcondition(not na(top), "出现顶分形")
alertcondition(not na(bottom), "出现底分形")
`,[f(e(`分形`),``)]),D=e(`{0}showDay = input.bool(true, "昨天")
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
`,[f(e(`前一天、周、月的高低点`),``)]),O=e(`{0}size = input.int(252, "看最近多少根。日线 252 根约一年", minval=5, maxval=1000)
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
`,[f(e(`新高新低`),`, max_labels_count=10`)]),k=e(`{0}a = input.int(9, "快线周期", minval=1, maxval=200)
b = input.int(21, "慢线周期", minval=2, maxval=400)
fast = ta.sma(close, a)
slow = ta.sma(close, b)
plot(fast, "快线", color=color.orange)
plot(slow, "慢线", color=color.blue)
plotshape(ta.crossover(fast, slow), "金叉", shape.labelup, location.belowbar, color.teal, text="金叉", textcolor=color.white)
plotshape(ta.crossunder(fast, slow), "死叉", shape.labeldown, location.abovebar, color.red, text="死叉", textcolor=color.white)
alertcondition(ta.crossover(fast, slow), "金叉")
alertcondition(ta.crossunder(fast, slow), "死叉")
`,[f(e(`均线交叉信号`),``)]),A=e(`{0}whole = input.bool(true, "只留数满 9 根的，和正在数的")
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
`,[f(e(`神奇九转`),`, max_labels_count=500`)]),j=e(`{0}kind = input.string("MACD", "和哪个指标比", options=["MACD", "RSI"])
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
`,[f(e(`背离`),`, max_lines_count=200, max_labels_count=100`)]),M=(e,t)=>`${p(e)}${t}${m}`,ee=[[`s-moving-average-crossover`,e(`双均线交叉策略`),`moving average crossover`,e(`快线上穿慢线做多，下穿做空`),e(`fast = ta.sma(close, input.int(9, "快线周期", minval=1))
slow = ta.sma(close, input.int(21, "慢线周期", minval=2))
plot(fast, "快线", color=color.orange)
plot(slow, "慢线", color=color.blue)
goLong = ta.crossover(fast, slow)
goShort = ta.crossunder(fast, slow)
`)],[`s-macd`,e(`MACD 策略`),`macd`,e(`DIF 上穿 DEA 做多，下穿做空`),e(`[dif, dea, hist] = ta.macd(close, input.int(12, "快线周期", minval=1), input.int(26, "慢线周期", minval=2), input.int(9, "信号周期", minval=1))
goLong = ta.crossover(dif, dea)
goShort = ta.crossunder(dif, dea)
`)],[`s-rsi`,e(`RSI 策略`),`rsi`,e(`RSI 从超卖区回来做多，从超买区回来做空`),e(`r = ta.rsi(close, input.int(14, "周期", minval=2))
goLong = ta.crossover(r, input.int(30, "超卖", minval=1, maxval=50))
goShort = ta.crossunder(r, input.int(70, "超买", minval=50, maxval=99))
`)],[`s-stochastic-slow`,e(`随机指标策略`),`stochastic slow`,e(`K 在低位上穿 D 做多，在高位下穿做空`),e(`k = ta.sma(ta.stoch(close, high, low, input.int(14, "周期", minval=1)), 3)
d = ta.sma(k, 3)
goLong = ta.crossover(k, d) and k < input.int(20, "超卖")
goShort = ta.crossunder(k, d) and k > input.int(80, "超买")
`)],[`s-bollinger-bands`,e(`布林带策略`),`bollinger bands`,e(`跌破下轨又收回来做多，突破上轨又跌回来做空`),e(`[mid, top, low2] = ta.bb(close, input.int(20, "周期", minval=2), input.float(2, "倍数", minval=0.5, step=0.5))
plot(top, "上轨", color=color.blue)
plot(mid, "中轨", color=color.orange)
plot(low2, "下轨", color=color.blue)
goLong = ta.crossover(close, low2)
goShort = ta.crossunder(close, top)
`)],[`s-supertrend`,e(`超级趋势策略`),`supertrend`,e(`超级趋势翻多做多，翻空做空`),e(`[line1, dir] = ta.supertrend(input.float(3, "倍数", minval=0.5, step=0.5), input.int(10, "周期", minval=1))
plot(line1, "超级趋势", color=dir < 0 ? color.teal : color.red, linewidth=2)
goLong = ta.change(dir) < 0
goShort = ta.change(dir) > 0
`)],[`s-parabolic-sar`,e(`抛物线转向策略`),`parabolic sar`,e(`点跑到价格下面做多，上面做空`),e(`s = ta.sar(input.float(0.02, "起步", step=0.01), input.float(0.02, "每次加", step=0.01), input.float(0.2, "上限", step=0.05))
plot(s, "SAR", style=plot.style_circles, color=color.orange)
goLong = ta.crossover(close, s)
goShort = ta.crossunder(close, s)
`)],[`s-channel-breakout-donchian`,e(`通道突破策略`),`channel breakout donchian`,e(`收盘突破前 N 根最高做多，跌破最低做空`),e(`n = input.int(20, "看多少根", minval=2)
top = ta.highest(high, n)[1]
bottom = ta.lowest(low, n)[1]
plot(top, "前高", color=color.teal)
plot(bottom, "前低", color=color.red)
goLong = close > top
goShort = close < bottom
`)],[`s-keltner-channels`,e(`肯特纳通道策略`),`keltner channels`,e(`收盘突破上轨做多，跌破下轨做空`),e(`[mid, top, bottom] = ta.kc(close, input.int(20, "周期", minval=2), input.float(2, "倍数", minval=0.5, step=0.5))
plot(top, "上轨", color=color.blue)
plot(mid, "中轨", color=color.orange)
plot(bottom, "下轨", color=color.blue)
goLong = ta.crossover(close, top)
goShort = ta.crossunder(close, bottom)
`)],[`s-momentum`,e(`动量策略`),`momentum`,e(`价格比 N 根前高、而且还在加速时做多，反过来做空`),e(`n = input.int(12, "看多少根", minval=1)
m = close - close[n]
goLong = m > 0 and ta.change(m) > 0
goShort = m < 0 and ta.change(m) < 0
`)],[`s-consecutive-up-down`,e(`连续涨跌策略`),`consecutive up down`,e(`连涨 N 根做多，连跌 N 根做空`),e(`n = input.int(3, "连续几根", minval=1)
rises = ta.barssince(close <= close[1])
falls = ta.barssince(close >= close[1])
goLong = rises >= n
goShort = falls >= n
`)],[`s-inside-bar`,e(`内包线策略`),`inside bar`,e(`整根包在前一根里，收阳做多，收阴做空`),`inside = high < high[1] and low > low[1]
goLong = inside and close > open
goShort = inside and close < open
`],[`s-outside-bar`,e(`外包线策略`),`outside bar`,e(`整根包住前一根，收阳做多，收阴做空`),`outside = high > high[1] and low < low[1]
goLong = outside and close > open
goShort = outside and close < open
`],[`s-pivot-reversal`,e(`转折点反转策略`),`pivot reversal`,e(`突破最近的高点做多，跌破最近的低点做空`),e(`a = input.int(4, "左边几根", minval=1)
b = input.int(2, "右边几根", minval=1)
top = fixnan(ta.pivothigh(high, a, b))
bottom = fixnan(ta.pivotlow(low, a, b))
plot(top, "最近高点", color=color.red, style=plot.style_stepline)
plot(bottom, "最近低点", color=color.teal, style=plot.style_stepline)
goLong = ta.crossover(close, top)
goShort = ta.crossunder(close, bottom)
`)],[`s-volatility-expansion`,e(`波动突破策略`),`volatility expansion`,e(`收盘比前一根多涨出几倍平均波动做多，多跌做空`),e(`w = ta.atr(input.int(14, "周期", minval=1))[1] * input.float(1.5, "几倍平均波动", minval=0.5, step=0.25)
goLong = close - close[1] > w
goShort = close[1] - close > w
`)],[`s-adx-dmi-breakout`,e(`ADX 趋势策略`),`adx dmi breakout`,e(`趋势够强时，DI+ 上穿做多，DI- 上穿做空`),e(`[plus, minus, adx] = ta.dmi(input.int(14, "周期", minval=1), 14)
strong = adx > input.int(20, "ADX 至少多少", minval=5, maxval=60)
goLong = strong and ta.crossover(plus, minus)
goShort = strong and ta.crossunder(plus, minus)
`)],[`s-triple-ema`,e(`三均线策略`),`triple ema`,e(`短中长三条均线由上到下排好做多，反过来做空`),e(`a = ta.ema(close, input.int(10, "短线", minval=1))
b = ta.ema(close, input.int(20, "中线", minval=1))
c = ta.ema(close, input.int(50, "长线", minval=1))
plot(a, "短线", color=color.orange)
plot(b, "中线", color=color.blue)
plot(c, "长线", color=color.purple)
goLong = a > b and b > c and not (a[1] > b[1] and b[1] > c[1])
goShort = a < b and b < c and not (a[1] < b[1] and b[1] < c[1])
`)]],N=[{id:`candlestick-patterns`,name:e(`K 线形态`),group:e(`形态识别`),alias:e(`candlestick patterns 蜡烛 吞没 锤子 十字星 启明星 黄昏星 孕线 乌云 三只乌鸦 红三兵`),about:e(`自动标出吞没、锤子线、启明星等 34 种，每种能单独开关`),source:_},{id:`chart-patterns`,name:e(`图表形态`),group:e(`形态识别`),alias:e(`chart patterns 双顶 双底 头肩 三角形 楔形 旗形 矩形 杯柄 三重顶 艾略特`),about:e(`自动找双顶双底、头肩、三角形、楔形、旗形、杯柄等`),source:v},{id:`magic-nine`,name:e(`神奇九转`),group:e(`形态识别`),alias:e(`td sequential setup 九转 序列 tom demark td9`),about:e(`收盘连着 9 根比 4 根前高或低，就标到 9，提示可能要转`),source:A},{id:`divergence`,name:e(`背离`),group:e(`形态识别`),alias:e(`divergence macd rsi 顶背离 底背离`),about:e(`价格创新高、MACD 或 RSI 却没有，连线标出来。转折点要等几根才能确认`),source:j},{id:`williams-fractals`,name:e(`分形`),group:e(`形态识别`),alias:e(`williams fractals 顶分形 底分形`),about:e(`标出比左右都高或都低的那一根`),source:E},{id:`ma-cross`,name:e(`均线交叉信号`),group:e(`形态识别`),alias:e(`ma cross 金叉 死叉`),about:e(`两条均线，交叉的地方标金叉和死叉`),source:k},{id:`zigzag-zig-zag`,name:e(`之字转向`),group:e(`自动画线`),alias:`zigzag zig zag`,about:e(`把主要的高点和低点连起来，写出每段涨跌多少`),source:y},{id:`auto-trendlines`,name:e(`自动趋势线`),group:e(`自动画线`),alias:`auto trendlines`,about:e(`自动画出最近的上升支撑线和下降压力线`),source:b},{id:`auto-fib-retracement`,name:e(`自动斐波那契回撤`),group:e(`自动画线`),alias:`auto fib retracement`,about:e(`在最近一段走势上画好回撤位`),source:x},{id:`auto-fib-extension`,name:e(`自动斐波那契扩展`),group:e(`自动画线`),alias:`auto fib extension`,about:e(`用最近三个转折点，估计下一段的目标`),source:S},{id:`auto-pitchfork`,name:e(`自动音叉`),group:e(`自动画线`),alias:`auto pitchfork`,about:e(`用最近三个转折点画安德鲁音叉`),source:C},{id:`auto-key-levels`,name:e(`自动关键价位`),group:e(`自动画线`),alias:e(`auto key levels support resistance 支撑 压力 阻力`),about:e(`找出多次碰到的支撑和压力，写出碰过几次`),source:w},{id:`linear-regression-channel`,name:e(`线性回归通道`),group:e(`自动画线`),alias:`linear regression channel`,about:e(`最近一段的中心线和上下边`),source:T},{id:`previous-day-week`,name:e(`前一天、周、月的高低点`),group:e(`自动画线`),alias:e(`previous day week month high low 昨高 昨低`),about:e(`把昨天、上周、上个月的最高最低画在图上`),source:D},{id:`52-week-high`,name:e(`新高新低`),group:e(`自动画线`),alias:e(`52 week high low all time high rolling 年内新高 历史新高`),about:e(`最近一年或任意根数里的最高最低，创新高新低时标出来`),source:O},...ee.map(([t,n,r,i,a])=>({id:t,name:n,group:e(`策略`),alias:r,about:i,source:M(n,a)}))],P=e=>e.toLowerCase();function te(e,t){let n=P(t.trim());return n?P(e.name).includes(n)?1:P(e.alias).includes(n)?2:P(e.about).includes(n)?4:-1:0}var ne=e=>e.replace(/"[^"\n]*"|\/\/[^\n]*/g,`"`).trim(),F=new Map,re;function ie(e){if(F.has(e))return F.get(e);re??=new Map(N.map(e=>[ne(e.source),e])),F.size>200&&F.clear();let n=t(e),r=re.get(ne(e))??N.find(e=>e.name===n||t(e.source)===n);return F.set(e,r),r}var ae=e=>{let n=ie(e);return n?n.name:t(e)},I=e=>`kit:${e.id}`,oe=e=>{let t=N.find(t=>t.source.trim()===e.source.trim());return t?I(t):`pine:${e.id}`},se=1e4,ce=e=>/^[ \t]*strategy[ \t]*\(/m.test(e);e(`本金`),e(`每次下单`),e(`固定数量`),e(`固定金额`),e(`资金的百分比`),e(`脚本下单时自己写了数量的，以脚本为准`),e(`下单量`),e(`手续费算法`),e(`按成交金额的百分比`),e(`每一份收固定金额`),e(`每次成交收固定金额`),e(`手续费（% 或美元，看上一行）`),e(`开仓和平仓各收一次。按百分比时，填 0.1 就是 0.1%`),e(`滑点（几个最小价位）`),e(`成交价比理想价格差几个最小价位`);var le=e=>/strategy\.(?:entry|order)\s*\([^\n]*?(?:\bqty\s*=|,\s*strategy\.(?:long|short)\s*,(?!\s*\w+\s*=))/.test(e);function ue(e){let t=e.deals.map(t=>({size:t.size,share:Math.abs(t.entry*t.size)/e.capital*100})).sort((e,t)=>e.share-t.share),n=t[t.length>>1];return n&&n.share<20?n:void 0}var de={"@default_qty_type":`percent_of_equity`,"@default_qty_value":99},L=new WeakMap;function et(e){let t=L.get(e);if(t)return t;let n=new Map,r=(e,t,r,i,a,o)=>{let s=`${e} ${t} ${r} ${o===void 0} ${a}`,c=n.get(s);c?(c.size+=i,o!==void 0&&(c.profit+=o)):n.set(s,{at:e,buy:t,price:r,size:i,name:a,...o!==void 0&&{profit:o}})};for(let t of e.deals)r(t.entryAt,t.buy,t.entry,t.size,t.name),t.exit!==void 0&&r(t.exitAt,!t.buy,t.exit,t.size,t.exitName,t.profit);return t=[...n.values()].sort((e,t)=>e.at-t.at||Number(e.profit===void 0)-Number(t.profit===void 0)),L.set(e,t),t}var R=new WeakMap;function tt(t){let n=et(t),r=R.get(n);return r||R.set(n,r=n.map(t=>t.name.startsWith(`Close entry(s) order`)?{...t,name:e(`平仓`)}:t)),r}var z=(e,t,n,r)=>{let i=Math.min(e,e+n)-3,a=Math.min(t,t+r)-3,o=Math.max(e,e+n)+3,s=Math.max(t,t+r)+3;return{size:(o-i)*(s-a),on:(e,t)=>e>=i&&e<=o&&t>=a&&t<=s}},nt=(e,t,n)=>{let r=n.x-t.x,i=n.y-t.y,a=r*r+i*i,o=a?Math.max(0,Math.min(1,((e.x-t.x)*r+(e.y-t.y)*i)/a)):0;return Math.hypot(e.x-t.x-o*r,e.y-t.y-o*i)},B=(e,t=!1)=>({size:0,on:(n,r)=>e.some((i,a)=>{let o=e[a+1]??(t?e[0]:void 0);return!!o&&nt({x:n,y:r},i,o)<=5})}),V=e=>{let t=e.map(e=>e.x),n=e.map(e=>e.y);return{size:(Math.max(...t)-Math.min(...t))*(Math.max(...n)-Math.min(...n)),on:(t,n)=>{let r=!1;return e.forEach((i,a)=>{let o=e[(a+1)%e.length];i.y>n!=o.y>n&&t<(o.x-i.x)*(n-i.y)/(o.y-i.y)+i.x&&(r=!r)}),r||B(e,!0).on(t,n)}}},rt={tiny:10,small:11,normal:12,auto:12,large:16,huge:22},H=e=>typeof e==`number`?Math.min(40,Math.max(8,e||12)):rt[String(e??``).replace(`size_`,``)]??12,U=(e,t=``)=>`${t} ${e}px "Segoe UI","Microsoft YaHei UI",sans-serif`,W=Number.isFinite;function G(e,t){let n=e.length;if(!n)return 0;let r=e[0].timestamp,i=e[n-1].timestamp,a=n>1?i-e[n-2].timestamp:1;if(t>=i)return n-1+(t-i)/a;if(t<=r)return(t-r)/a;let o=0,s=n-1;for(;o<s;){let n=o+s+1>>1;e[n].timestamp<=t?o=n:s=n-1}return o}function it(e,t,n){let r=[],i=-1;for(let n=t-1;n>=Math.max(0,t-500);n--)if(W(e.values[n])){i=n;break}else if(e.broken)break;for(let a=Math.max(0,t);a<n;a++){if(!W(e.values[a])){e.broken&&(i=-1);continue}let t=e.colors[a],n=r.at(-1);i>=0&&t!=null&&(n?.color===t&&n.at.at(-1)===i?n.at.push(a):r.push({color:t,at:[i,a]})),i=a}return r}function at(e,t,n){let{g:r,width:i,height:c,theme:l,x:u,y:d,bars:f,shift:p,space:m}=e,h=t.layers.filter(e=>e.main===n),g=n?t.drawings.main:t.drawings.sub,_=(e,t=l.accent)=>e===null?null:ct(e,l)||t,v=e=>r.setLineDash(/dash/.test(e)?[6,4]:/dot/.test(e)?[2,3]:[]),y=t=>[Math.max(0,e.from-1-p-t.offset),e.to+1-p-t.offset],b=(e,t)=>u(t+p+e.offset),x=(e,t)=>u(e?G(f,t):t+p),S=e=>{r.beginPath(),e.forEach((e,t)=>t?r.lineTo(e.x,e.y):r.moveTo(e.x,e.y))},C=(t,n,r)=>{n.mark&&e.hits?.push({art:t,mark:n.mark,...r})};r.save(),r.beginPath(),r.rect(0,0,i,c),r.clip(),r.lineJoin=`round`,r.setLineDash([]);for(let e of h)if(e.kind===`background`){let[t,n]=y(e);for(let i=t;i<Math.min(n,e.colors.length);i++){let t=e.colors[i];t&&(r.fillStyle=t,r.fillRect(b(e,i)-m/2,0,m+.5,c))}}let w=new Map(t.layers.flatMap(e=>e.kind===`plot`?[[e.key,e]]:[]));for(let e of h)if(e.kind===`fill`){let t=w.get(e.a),n=w.get(e.b);if(!t||!n)continue;let[i,a]=y(t),o=Math.min(a,t.values.length),s=e=>W(t.values[e])&&W(n.values[e]);for(let a=Math.max(1,i);a<o;a++){let i=e.colors[a];if(typeof i==`string`&&i&&s(a-1)&&s(a)){let c=a-1;for(;a+1<o&&e.colors[a+1]===i&&s(a+1);)a++;let l=Array.from({length:a-c+1},(e,t)=>c+t);r.fillStyle=i,S([...l.map(e=>({x:b(t,e),y:d(t.values[e])})),...l.reverse().map(e=>({x:b(t,e),y:d(n.values[e])}))]),r.fill();continue}if(!i||typeof i==`string`||!s(a-1)||!s(a)||!W(i.top)||!W(i.bottom)||i.top===i.bottom)continue;let c=e=>!!e&&typeof e!=`string`&&e.top===i.top&&e.bottom===i.bottom&&e.from===i.from&&e.to===i.to,l=a-1;for(;a+1<o&&c(e.colors[a+1])&&s(a+1);)a++;let u=Array.from({length:a-l+1},(e,t)=>l+t),f=r.createLinearGradient(0,d(i.top),0,d(i.bottom));f.addColorStop(0,i.from||`transparent`),f.addColorStop(1,i.to||`transparent`),r.fillStyle=f,S([...u.map(e=>({x:b(t,e),y:d(t.values[e])})),...u.reverse().map(e=>({x:b(t,e),y:d(n.values[e])}))]),r.fill()}}let T=(e,t,n,i,a,o=`center`,s=``)=>{r.font=U(i,s),r.fillStyle=a,r.textAlign=o,r.textBaseline=`middle`;let c=e.split(`
`);c.forEach((e,a)=>r.fillText(e,t,n+(a-(c.length-1)/2)*(i+4)))};for(let e of g.boxes){let t=x(e.time,e.left),n=x(e.time,e.right),a=d(e.top),o=d(e.bottom);if((e.extend===`r`||e.extend===`b`)&&(n=i+5),(e.extend===`l`||e.extend===`b`)&&(t=-5),n<0||t>i||![t,n,a,o].every(W))continue;let s=_(e.fill),c=_(e.border);if(C(`boxes`,e,z(t,a,n-t,o-a)),s&&(r.fillStyle=s,r.fillRect(t,a,n-t,o-a)),c&&e.width&&(r.strokeStyle=c,r.lineWidth=e.width,v(e.dash),r.strokeRect(t,a,n-t,o-a),r.setLineDash([])),e.text&&e.ink!==null){let r=H(e.size),i=e.text.split(`
`).length*(r+4)/2;T(e.text,e.h===`left`?t+4:e.h===`right`?n-4:(t+n)/2,e.v===`top`?a+i+2:e.v===`bottom`?o-i-2:(a+o)/2,r,K(e.ink,l),e.h===`left`?`left`:e.h===`right`?`right`:`center`)}}let E=e=>{let t={x:x(e.time,e.x1),y:d(e.y1)},n={x:x(e.time,e.x2),y:d(e.y2)},r=(e,t)=>{let n=t.x-e.x,r=t.y-e.y;if(Math.abs(n)<1e-6)return{x:t.x,y:r<0?-10:c+10};let a=((n>0?i+10:-10)-e.x)/n;return a>1?{x:e.x+n*a,y:e.y+r*a}:t};return[e.extend===`l`||e.extend===`b`?r(n,t):t,e.extend===`r`||e.extend===`b`?r(t,n):n]};for(let e of g.bands){if(!e.color)continue;let[t,n]=E(e.a),[i,a]=E(e.b);[t,n,i,a].every(e=>W(e.x)&&W(e.y))&&(r.fillStyle=e.color,S([t,n,a,i]),r.fill(),C(`bands`,e,V([t,n,a,i])))}let D=(e,t,n)=>{let[i,a,o,s]=t,c=Math.min(d(i),d(s)),l=Math.max(d(i),d(s)),u=Math.max(1,m*.7);r.fillStyle=n,r.fillRect(e-.5,d(a),1,d(o)-d(a)),r.fillRect(e-u/2,c,u,Math.max(1,l-c))};for(let e of h)if(e.kind===`candle`){let[t,n]=y(e);for(let r=t;r<Math.min(n,e.colors.length);r++){let t=e.colors[r],n=f[r+p+e.offset];t&&n&&D(b(e,r),[n.open,n.high,n.low,n.close],t)}}for(let e of h){let[t,n]=y(e);if(e.kind===`bars`){for(let r=t;r<Math.min(n,e.values.length);r++){let t=_(e.colors[r]),n=e.values[r];n&&t&&D(b(e,r),n,t)}continue}if(e.kind!==`plot`||e.hidden)continue;let u=Math.min(n,e.values.length);if(e.style===`hline`){let t=e.values.find(W),n=_(e.colors.at(-1),l.mute);if(t===void 0||!n)continue;r.strokeStyle=n,r.lineWidth=e.width,v(e.dash),S([{x:0,y:d(t)},{x:i,y:d(t)}]),r.stroke(),r.setLineDash([])}else if(e.style===`columns`||e.style===`histogram`){let n=d(e.base),i=o(r);for(let o=t;o<u;o++){let t=_(e.colors[o]);if(!t||!W(e.values[o]))continue;let c=s(n,d(e.values[o]),i),l=a(b(e,o-1),b(e,o),b(e,o+1),i);r.fillStyle=t,r.fillRect(l.x,c.y,l.width,c.height)}}else if(e.style===`circles`||e.style===`cross`)for(let n=t;n<u;n++){let t=_(e.colors[n]);t&&W(e.values[n])&&J(r,e.style===`circles`?`circle`:`cross`,b(e,n),d(e.values[n]),1+e.width,t)}else{r.lineWidth=e.width;for(let n of it(e,t,u)){let t=_(n.color),i=n.at.flatMap((t,r)=>{let i={x:b(e,t),y:d(e.values[t])};return r&&e.style===`step`?[{x:i.x,y:d(e.values[n.at[r-1]])},i]:[i]});if(e.style===`area`){let n=Math.min(c,Math.max(0,d(e.base)));r.fillStyle=t,r.globalAlpha=.3,S([{x:i[0].x,y:n},...i,{x:i.at(-1).x,y:n}]),r.fill(),r.globalAlpha=1}r.strokeStyle=t,v(e.dash),S(i),r.stroke(),r.setLineDash([])}}}for(let e of g.lines){let t=_(e.color),[n,a]=E(e);if(!t||![n.x,n.y,a.x,a.y].every(W)||Math.max(n.x,a.x)<0||Math.min(n.x,a.x)>i)continue;r.strokeStyle=t,r.lineWidth=e.width,v(e.style),C(`lines`,e,B([n,a])),S([n,a]),r.stroke(),r.setLineDash([]);let o=(e,t)=>{let n=Math.atan2(t.y-e.y,t.x-e.x);S([-.45,0,.45].map(e=>e?{x:t.x-9*Math.cos(n+e),y:t.y-9*Math.sin(n+e)}:t)),r.stroke()};/arrow_(right|both)/.test(e.style)&&o(n,a),/arrow_(left|both)/.test(e.style)&&o(a,n)}for(let e of g.polys){let t=e.points.map(([t,n])=>({x:x(e.time,t),y:d(n)})).filter(e=>W(e.x)&&W(e.y));if(t.length<2)continue;C(`polys`,e,e.fill?V(t):B(t,e.closed)),r.beginPath(),r.moveTo(t[0].x,t[0].y),t.slice(1).forEach((n,i)=>{let a=t[i+2];e.curved&&a?r.quadraticCurveTo(n.x,n.y,(n.x+a.x)/2,(n.y+a.y)/2):r.lineTo(n.x,n.y)}),e.closed&&r.closePath(),e.fill&&(r.fillStyle=e.fill,r.fill());let n=_(e.line);n&&(r.strokeStyle=n,r.lineWidth=e.width,v(e.dash),r.stroke(),r.setLineDash([]))}let O=e.flip?-1:1,k=e=>O>0?e:e.replace(/up|down/,e=>e===`up`?`down`:`up`),A=(e,t,n,i,a,o,s)=>{r.font=U(s,`600`);let c=i.split(`
`),l=Math.max(10,...c.map(e=>r.measureText(e).width))+10,u=c.length*(s+4)+6,d=n===`left`?6:n===`right`?-l-6:-l/2,f=n===`up`?6:n===`down`?-u-6:-u/2;if(a){let i={up:[[-5,7],[5,7]],down:[[-5,-7],[5,-7]],left:[[7,-5],[7,5]],right:[[-7,-5],[-7,5]]}[n];if(r.fillStyle=a,r.beginPath(),i){r.moveTo(e,t);for(let[n,a]of i)r.lineTo(e+n,t+a);r.closePath()}r.roundRect(e+d,t+f,l,u,3),r.fill()}return T(i,e+d+l/2,t+f+u/2,s,o,`center`,`600`),z(e+d,t+f,l,u)};for(let t of h)if(t.kind===`marks`)for(let n of t.marks){let i=n.i+p+t.offset,a=f[i];if(i<e.from-1||i>e.to+1||!a)continue;let o=_(n.color),s=_(n.ink,l.panel),m=(O>0?/below|bottom/:/above|bottom/).test(n.place),h={tiny:3.5,small:5,large:9,huge:12}[n.size]??6,g=u(i),v=/above/.test(n.place)?d(a.high)-O*(h+6):/below/.test(n.place)?d(a.low)+O*(h+6):/top/.test(n.place)?14:/bottom/.test(n.place)?c-14:d(n.value);/^label/.test(n.shape)?o&&A(g,/absolute/.test(n.place)?v:/below|bottom/.test(n.place)?d(a.low)+O*3:d(a.high)-O*3,/up/.test(n.shape)===O>0?`up`:`down`,n.text,o,s??`transparent`,n.size===`tiny`?10:11):(o&&(n.char?T(n.char,g,v,h*2+4,o):J(r,k(n.shape),g,v,h,o)),n.text&&n.ink!==null&&T(n.text,g,v+(m?1:-1)*(h+3+n.text.split(`
`).length*7.5),11,n.ink||o||l.ink))}if(n&&e.deals&&t.backtest){let n=NaN,i=NaN,a={up:0,down:0},o={up:-1/0,down:-1/0},s=m<4?3:5;for(let c of tt(t.backtest)){let t=c.at+p,h=f[t];if(t<e.from-1||t>e.to+1||!h)continue;t!==n&&(n=t,a.up=a.down=0);let g=c.buy?`up`:`down`,_=c.buy?l.up:l.down,v=(c.buy?1:-1)*O,y=u(t),b=d(c.buy?h.low:h.high),x=b+v*(a[g]+4+s*1.3);J(r,k(c.buy?`arrowup`:`arrowdown`),y,x,s,_),a[g]+=s*2.6+4,m>=6&&(r.fillStyle=_,r.fillRect(y-m/2,d(c.price)-1,m,2));let S=[c.name,`${c.buy?`+`:`−`}${ot(c.size)}`,...c.profit===void 0?[]:[st(c.profit)]].filter(Boolean);r.font=U(11);let C=Math.max(...S.map(e=>r.measureText(e).width))/2;if(m<4||y-C<o[g]+4&&i!==t)continue;i=t,r.lineWidth=3,r.strokeStyle=l.panel,r.textAlign=`center`,r.textBaseline=`middle`,o[g]=Math.max(o[g],y+C);let w=S.length*14,E=b+v*(a[g]+2+w/2)-(S.length-1)*7;S.forEach((e,t)=>r.strokeText(e,y,E+t*14)),S.forEach((e,t)=>T(e,y,E+t*14,11,t===2?c.profit>0?l.up:c.profit<0?l.down:l.mute:l.ink)),a[g]+=w+2}}let j=[],M=(e,t,n,a,o,s,c)=>{r.font=U(c,`600`);let u=a.split(`
`),d=Math.max(10,...u.map(e=>r.measureText(e).width))+10,f=u.length*(c+4)+6,p=!!o&&/^#[0-9a-f]{6}00$/i.test(o),m=n===`left`?e+6:n===`right`?e-d-6:e-d/2,h=n===`up`?t+6:n===`down`?t-f-6:t-f/2,g=Math.max(0,m+d+4-i);return p?j.some(([e,t,n,r])=>m-g<n&&m-g+d>e&&h<r&&h+f>t)?z(e-2,t-2,4,4):(j.push([m-g,h,m-g+d,h+f]),A(e-g,t,n,a,l.panel,s,c)):j.some(([e,t,n,r])=>m<n&&m+d>e&&h<r&&h+f>t)?(o&&(r.fillStyle=o,r.beginPath(),r.arc(e,t+(n===`up`?5:n===`down`?-5:0),3,0,Math.PI*2),r.fill()),z(e-4,t-8,8,16)):(j.push([m,h,m+d,h+f]),A(e,t,n,a,o,s,c))};for(let e of l.kit?g.labels.toReversed():g.labels){let t=e.time?G(f,e.x):e.x+p,n=u(t),a=f[Math.min(f.length-1,Math.max(0,Math.round(t)))];if(!(n>-300&&n<i+300)||!a)continue;let o=e.place===`ab`?d(a.high)-O*4:e.place===`be`?d(a.low)+O*4:d(e.y),s=_(e.color),c=H(e.size),m=/^label_(?:(?:upper|lower)_)?(\w+)$/.exec(e.style)?.[1];if(W(o)){if(/^label_/.test(e.style))C(`labels`,e,(l.kit?M:A)(n,o,k(/upper/.test(e.style)?`up`:/lower/.test(e.style)?`down`:m),e.text,s,_(e.ink,l.panel)??`transparent`,c));else{let t=/^(none|text_outline)$/.test(e.style),i=e.text.split(`
`),a=e.text&&e.ink!==null?i.length*(c+4):0;r.font=U(c);let u=Math.max(8,a?Math.max(...i.map(e=>r.measureText(e).width))/2:0);C(`labels`,e,t?z(n-u,o-a/2,u*2,a):z(n-u,o-8,u*2,16+a)),!t&&s&&J(r,e.style.replaceAll(`_`,``),n,o,6,s),e.text&&e.ink!==null&&T(e.text,n,t?o:o+8+e.text.split(`
`).length*(c+4)/2,c,K(e.ink,l))}}}ut(e,g,n,C),r.restore()}var ot=e=>e>=1e5?r(e):Number(e.toPrecision(5)).toLocaleString(`en-US`,{maximumFractionDigits:8}),st=e=>`${e>0?`+`:e<0?`−`:``}${Math.abs(e)>=1e5?r(Math.abs(e)):n(Math.abs(e),2)}`,K=(e,t)=>!e||/^#0{6}(ff)?$/i.test(e)?t.ink:ct(e,t),ct=(e,t)=>e&&t.kit&&t.up&&t.down&&/^#(089981|f23645)/i.test(e)?(/^#0/.test(e)?t.up:t.down)+e.slice(7):e&&/^#d1d4dc([0-9a-f]{2})?$/i.test(e)&&/^#[0-9a-f]{6}$/i.test(t.ink)?t.ink+e.slice(7):e,q=(e,t,n=1)=>e.slice(t,t+n).reduce((e,t)=>e+t,0);function lt(e,t,n,r){let i=Array(Math.max(0,...e.rows.map(e=>e.length))).fill(0),a=e.rows.map(()=>0),o=[];e.rows.forEach((e,s)=>e.forEach((e,c)=>{if(!e)return;let l=!!(e.text||e.fill),u=e.text?Math.ceil(r(e))+14:l&&!e.w?14:0;e.w&&(i[c]=Math.max(i[c],Math.round(t*e.w/100))),(e.cols??1)>1?o.push([c,e.cols,u]):i[c]=Math.max(i[c],u),(e.rows??1)===1&&(a[s]=Math.max(a[s],e.h&&!e.text?Math.max(2,Math.round(n*e.h/100)):l||e.w?Math.max(e.text.split(`
`).length*(H(e.size)+4)+6,e.h?Math.round(n*e.h/100):0):0))}));for(let[e,t,n]of o){let r=n-q(i,e,t);if(r>0)for(let n=0;n<t;n++)i[e+n]=(i[e+n]??0)+Math.floor(r/t)+ +(n<r%t)}return{w:i,h:a}}function ut({g:e,width:t,height:n,theme:r},i,a,o){for(let s of i.tables){let i=e=>e.split(`
`),{w:c,h:l}=lt(s,t,n,t=>(e.font=U(H(t.size)),Math.max(...i(t.text).map(t=>e.measureText(t).width)))),u=c.reduce((e,t)=>e+t,0),d=l.reduce((e,t)=>e+t,0);if(!u||!d)continue;let f=a&&!/right/.test(s.place)&&/top/.test(s.place)?84:16,p=Math.max(.6,Math.min(1,(n-f)/d,t*.7/u)),m=u*p,h=d*p,g=/right/.test(s.place)?Math.round(t-m-8):/center/.test(s.place)?Math.round((t-m)/2):8,_=/top/.test(s.place)?/right/.test(s.place)?a&&g<560?36:8:a?76:26:/middle/.test(s.place)?Math.round((n-h)/2):Math.round(n-h-8);o(`tables`,s,z(g,_,m,h)),e.save(),e.translate(g,_),e.scale(p,p),e.fillStyle=s.fill??r.raise,e.fillRect(0,0,u,d);let v=0;s.rows.forEach((t,n)=>{let a=0;t.forEach((t,o)=>{let u=t?q(c,o,t.cols):0,d=t?q(l,n,t.rows):0;if(t&&u&&d&&(t.fill&&(e.fillStyle=t.fill,e.fillRect(a,v,u,d)),s.width&&s.border!==null&&(e.strokeStyle=s.border||r.line,e.lineWidth=s.width,e.strokeRect(a,v,u,d)),t.ink!==null)){let n=H(t.size),o=i(t.text);e.font=U(n),e.fillStyle=t.fill&&t.ink?t.ink:K(t.ink,r),e.textBaseline=`middle`,e.textAlign=t.align===`left`||t.align===`right`?t.align:`center`,o.forEach((r,i)=>e.fillText(r,t.align===`left`?a+7:t.align===`right`?a+u-7:a+u/2,v+d/2+(i-(o.length-1)/2)*(n+4)))}a+=c[o]}),v+=l[n]}),s.frame&&s.frameWidth&&(e.strokeStyle=s.frame,e.lineWidth=s.frameWidth,e.strokeRect(0,0,u,d)),e.restore()}}var dt={square:[[-1,-1],[1,-1],[1,1],[-1,1]],diamond:[[0,-1.2],[1.2,0],[0,1.2],[-1.2,0]],triangleup:[[0,-1],[1,1],[-1,1]],triangledown:[[0,1],[1,-1],[-1,-1]],arrowup:[[0,-1.3],[1,0],[.35,0],[.35,1.3],[-.35,1.3],[-.35,0],[-1,0]],arrowdown:[[0,1.3],[1,0],[.35,0],[.35,-1.3],[-.35,-1.3],[-.35,0],[-1,0]],flag:[[-.6,-1.3],[1,-.7],[-.4,-.1],[-.4,1.3],[-.6,1.3]]};function J(e,t,n,r,i,a){e.fillStyle=e.strokeStyle=a,e.beginPath();let o=dt[t];t===`circle`?e.arc(n,r,i,0,7):o&&(o.forEach(([t,a],o)=>o?e.lineTo(n+t*i,r+a*i):e.moveTo(n+t*i,r+a*i)),e.closePath()),t===`circle`||o?e.fill():(e.lineWidth=2,t===`cross`?(e.moveTo(n-i,r),e.lineTo(n+i,r),e.moveTo(n,r-i),e.lineTo(n,r+i)):(e.moveTo(n-i,r-i),e.lineTo(n+i,r+i),e.moveTo(n+i,r-i),e.lineTo(n-i,r+i)),e.stroke())}var Y=new Map,X=new Map,en=0,Z=`pine_script`,tn=e=>`pine_${e}`,Q=Number.isFinite,$=(e,t,n)=>Math.round(G(e,t))-(n.skip??0);function nn(e,t,n){let r=new Float64Array(n).fill(NaN),i=new Float64Array(n).fill(NaN),a=(e,t)=>{e>=0&&e<n&&Q(t)&&(r[e]<=t||(r[e]=t),i[e]>=t||(i[e]=t))};for(let n of e.layers)if(n.main===t){if(n.kind===`plot`&&!n.hidden&&!(t&&n.style===`hline`)){let e=n.style===`columns`||n.style===`histogram`;n.values.forEach((t,r)=>{a(r+n.offset,t),e&&Q(t)&&a(r+n.offset,n.base)})}else if(n.kind===`bars`)n.values.forEach((e,t)=>e?.forEach(e=>a(t+n.offset,e)));else if(n.kind===`marks`&&!t)for(let e of n.marks)e.place===`absolute`&&a(e.i+n.offset,e.value)}if(!t){let t=e.drawings.sub,r=(e,t,r)=>{e||a(Math.min(n-1,Math.round(t)),r)};for(let e of t.lines)r(e.time,e.x1,e.y1),r(e.time,e.x2,e.y2);for(let e of t.boxes)r(e.time,e.left,e.top),r(e.time,e.right,e.bottom);for(let e of t.labels)/^(ab|be)/.test(e.place)||r(e.time,e.x,e.y);for(let e of t.polys)for(let[t,n]of e.points)r(e.time,t,n)}return{low:r,high:i}}var rn=(e,t,n,r,i,a=!1)=>({result:e,first:n,count:r,theme:i,main:t,deals:a,...nn(e,t,r+(e.skip??0))});l({name:Z,shortName:`Pine`,extendData:0,figures:[{key:`low`,type:`line`},{key:`high`,type:`line`}],shouldUpdate:(e,t)=>{let n=e.extendData!==t.extendData;return{calc:n,draw:n||e.visible!==t.visible||e.zLevel!==t.zLevel}},calc:(e,{id:t})=>{let n=Y.get(t);if(!n||!e.length)return e.map(()=>({}));let r=$(e,n.first,n.result);return e.map((e,t)=>{let i=n.low[t-r],a=n.high[t-r];return Q(i)?{low:i,high:a}:{}})},draw:({ctx:e,chart:t,indicator:n,bounding:r,xAxis:i,yAxis:a})=>{let o=Y.get(n.id),s=t.getDataList();if(!o||!s.length)return X.delete(n.id),!0;let c=[];X.set(n.id,c);let l=t.getVisibleRange();return at({g:e,width:r.width,height:r.height,bars:s,from:Math.max(0,l.from-1),to:Math.max(l.to,l.realTo)+1,space:t.getBarSpace().bar,shift:$(s,o.first,o.result),x:e=>i.convertToPixel(e),y:e=>a.convertToPixel(e),theme:o.theme,deals:o.deals,hits:c,flip:a.reverse},o.result,o.main),!0}});function an(e,t){if(e.main)return t;if(e.result.digits!==void 0)return e.result.digits;let n=0;for(let t of e.high)Math.abs(t)>n&&(n=Math.abs(t));return n>=10||!n?2:Math.min(8,3-Math.floor(Math.log10(n)))}function on(e,t,n,r,a,o,s=new Map){let{fresh:c,at:l}=i(e,t,n,s);Y.set(t,r);let u={id:t,name:Z,...l,extendData:++en,visible:a,series:r.main?`price`:`normal`,precision:an(r,o),shouldFormatBigNumber:!r.main&&r.result.digits===void 0};c?e.createIndicator(u,!0):e.overrideIndicator(u)}var sn=(e,t)=>{X.delete(t),Y.delete(t)&&e.getIndicators({id:t}).length&&e.overrideIndicator({id:t,extendData:++en})},cn=(e,t)=>{Y.delete(t),X.delete(t),e.getIndicators({id:t}).length&&e.removeIndicator({id:t})};function ln(e,t,n,r){let i=e.getIndicators({paneId:t}).flatMap(e=>e.name===Z&&e.visible?(X.get(e.id)??[]).filter(e=>e.on(n,r)).reverse().map(t=>({...t,id:e.id.replace(/^pine_/,``).replace(/_main$/,``)})):[]).sort((e,t)=>e.size-t.size);return i.filter((e,t)=>i.findIndex(t=>t.art===e.art)===t).slice(0,3).map(({id:e,art:t,mark:n})=>({id:e,art:t,mark:n}))}var un=e=>e.layers.filter(e=>e.kind===`plot`&&!e.hidden&&e.style!==`hline`);function dn(e,t,r,i,a,o=8){let s=e.getDataList(),l=(s[i]?i:s.length-1)-$(s,r,t);return t.layers.flatMap(e=>{if(e.kind!==`plot`||e.hidden||e.style===`hline`)return[];let r=e.values[l-e.offset],i=e.colors[l-e.offset];return r===void 0||!Q(r)?[]:[{key:e.key,value:r,main:t.main||e.main,label:e.title,text:t.digits===void 0?t.main||e.main?n(r,a):c({unit:`free`},r,a):n(r,t.digits),color:i?.replace(/^(#[0-9a-f]{6})[0-9a-f]{2}$/i,`$1`)||(i===``?`var(--accent)`:`var(--mute)`)}]}).slice(0,o)}export{oe as C,te as S,le as _,un as a,I as b,on as c,G as d,st as f,ce as g,de as h,tn as i,rn as l,se as m,sn as n,dn as o,H as p,cn as r,$ as s,ln as t,ot as u,ue as v,ae as w,ie as x,N as y};