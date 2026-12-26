/** 编辑器里的示例。选中后复制成一个新脚本，可以随便改 */
export const SAMPLES: string[] = [`//@version=6
indicator("均线带和买卖信号", shorttitle="均线带", overlay=true)
fastLen = input.int(9, "快线周期", minval=1, maxval=200, group="均线")
slowLen = input.int(21, "慢线周期", minval=1, maxval=400, group="均线")
upColor = input.color(color.teal, "上涨颜色", group="外观")
dnColor = input.color(color.red, "下跌颜色", group="外观")
showSig = input.bool(true, "显示买卖信号", group="外观")

fast = ta.ema(close, fastLen)
slow = ta.ema(close, slowLen)
trend = fast > slow ? upColor : dnColor

p1 = plot(fast, "快线", color=trend, linewidth=2)
p2 = plot(slow, "慢线", color=trend)
fill(p1, p2, color=color.new(trend, 80), title="均线带")

plotshape(showSig and ta.crossover(fast, slow), "买", shape.labelup, location.belowbar, color.teal, text="买", textcolor=color.white)
plotshape(showSig and ta.crossunder(fast, slow), "卖", shape.labeldown, location.abovebar, color.red, text="卖", textcolor=color.white)
`, `//@version=6
indicator("价格缺口（FVG）", shorttitle="FVG", overlay=true, max_boxes_count=60)
extendBars = input.int(12, "向右延长 K 线数", minval=1, maxval=100)
minPct = input.float(0.05, "最小缺口百分比", minval=0, step=0.01)

bull = low > high[2] and (low - high[2]) / close * 100 >= minPct
bear = high < low[2] and (low[2] - high) / close * 100 >= minPct

var int bulls = 0
var int bears = 0
if bull
    bulls += 1
    box.new(bar_index - 2, low, bar_index + extendBars, high[2], border_color=color.teal, bgcolor=color.new(color.teal, 80))
if bear
    bears += 1
    box.new(bar_index - 2, low[2], bar_index + extendBars, high, border_color=color.red, bgcolor=color.new(color.red, 80))

var table t = table.new(position.bottom_left, 2, 2, border_width=1)
if barstate.islast
    table.cell(t, 0, 0, "上涨缺口", text_color=color.white, bgcolor=color.teal)
    table.cell(t, 1, 0, str.tostring(bulls), text_color=color.white, bgcolor=color.teal)
    table.cell(t, 0, 1, "下跌缺口", text_color=color.white, bgcolor=color.red)
    table.cell(t, 1, 1, str.tostring(bears), text_color=color.white, bgcolor=color.red)
`, `//@version=6
indicator("RSI 加信号线", shorttitle="RSI+")
len = input.int(14, "周期", minval=1)
src = input.source(close, "数据来源")
maType = input.string("EMA", "信号线类型", options=["EMA", "SMA"])
r = ta.rsi(src, len)
sig = maType == "EMA" ? ta.ema(r, 9) : ta.sma(r, 9)
plot(r, "RSI", color=color.orange, linewidth=2)
plot(sig, "信号线", color=color.aqua)
h1 = hline(70, "超买", color=color.gray, linestyle=hline.style_dashed)
h2 = hline(30, "超卖", color=color.gray, linestyle=hline.style_dashed)
fill(h1, h2, color=color.new(color.gray, 92))
bgcolor(r > 70 ? color.new(color.red, 85) : r < 30 ? color.new(color.teal, 85) : na)
`, `//@version=6
strategy("均线交叉策略", shorttitle="均线策略", overlay=true, initial_capital=10000, default_qty_type=strategy.percent_of_equity, default_qty_value=50, commission_type=strategy.commission.percent, commission_value=0.05)
fastLen = input.int(20, "快线周期", minval=1, maxval=200, group="均线")
slowLen = input.int(60, "慢线周期", minval=2, maxval=400, group="均线")
allowShort = input.bool(true, "也做空", group="交易")
stopPct = input.float(3, "止损百分比", minval=0.1, step=0.1, group="交易")

fast = ta.ema(close, fastLen)
slow = ta.ema(close, slowLen)
plot(fast, "快线", color=color.teal)
plot(slow, "慢线", color=color.orange)

if ta.crossover(fast, slow)
    strategy.entry("多", strategy.long)
if ta.crossunder(fast, slow)
    if allowShort
        strategy.entry("空", strategy.short)
    else
        strategy.close("多")

// 持有哪个方向才设哪个方向的止损，否则反手时会用到旧仓位的价格
avg = strategy.position_avg_price
if strategy.position_size > 0
    strategy.exit("多止损", "多", stop=avg * (1 - stopPct / 100))
if strategy.position_size < 0
    strategy.exit("空止损", "空", stop=avg * (1 + stopPct / 100))
`];
