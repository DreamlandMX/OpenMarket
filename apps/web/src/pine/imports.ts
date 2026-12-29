import { MapImportResolver } from 'pinets';

/** 函数部分照抄 TradingView 公开的原版（https://www.tradingview.com/script/9l0ZpuQU-ConditionalAverages/），只去掉了说明和示例 */
const CONDITIONAL_AVERAGES = `// This Pine Script® code is subject to the terms of the Mozilla Public License 2.0 at https://mozilla.org/MPL/2.0/
// © PineCoders

//@version=6
library("ConditionalAverages")

export avgWhen(series float source, series bool condition) =>
    float result = ta.cum(condition ? source : 0.0) / ta.cum(condition ? 1 : 0)

export avgWhenLast(series float source, series bool condition, series int count) =>
    float result = ta.sma(condition ? source : na, count)

export avgWhenInLast(series float source, series bool condition, series int length) =>
    bool  cond   = condition and not na(source)
    float result = math.sum(cond ? source : 0.0, length) / math.sum(cond ? 1 : 0, length)

export avgSince(series float source, series bool condition) =>
    var float lastTotal = 0.0
    var int   lastIndex = na
    var float lastNaCt  = na
    float     total     = ta.cum(nz(source))
    float     naBars    = ta.cum(na(source) ? 1 : 0)
    float result = if condition
        lastTotal := nz(total[1])
        lastIndex := bar_index - 1
        lastNaCt  := nz(naBars[1])
        source
    else
        (total - lastTotal) / (bar_index - lastIndex - naBars + lastNaCt)

export avgForTimeWhen(series float source, simple int ms, series bool condition = true, simple int minBars = 1) =>
    var array<float> sources   = array.new<float>()
    var array<int>   times     = array.new<int>()
    var float        result    = na
    var float        numerator = 0.0
    if condition and not na(source)
        sources.push(source)
        times.push(time)
        numerator += source
        while sources.size() > math.max(minBars, 0) and time - times.first() >= ms
            numerator -= sources.shift()
            times.shift()
        result := numerator / sources.size()
    sources.size() < minBars ? na : result

export totalForTimeWhen(series float source, simple int ms, series bool condition = true, simple int minBars = 1) =>
    var array<float> sources   = array.new<float>(0)
    var array<int>   times     = array.new<int>(0)
    var float        result    = 0.0
    if condition and not na(source)
        sources.push(source)
        times.push(time)
        result += source
        while sources.size() > math.max(minBars, 0) and time - times.first() >= ms
            result -= sources.shift()
            times.shift()
    sources.size() < minBars ? na : result
`;

/** 脚本里 import 能用到的库。没有的库会报错说明 */
export const LIBRARIES: Record<string, string> = { 'PineCoders/ConditionalAverages/2': CONDITIONAL_AVERAGES };
export const resolver = new MapImportResolver({ libraries: LIBRARIES });
