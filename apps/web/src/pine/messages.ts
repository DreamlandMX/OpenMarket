/** 把 PineTS 的报错改成看得懂的话，line 是出错的行 */
export function explain(raw: string): { text: string; line?: number } {
  let m: RegExpExecArray | null;
  if (raw === 'ALIEN') return { text: '这不像 Pine 脚本。请把整段代码从头复制过来，开头一般是 //@version=5 或 //@version=6。' };
  if (raw === 'TIMEOUT') return { text: '有一根 K 线算了超过 8 秒，已停止。请检查循环，或减少计算量。' };
  if (raw === 'TOO_LONG') return { text: '算了很久还没有算完，已停止。请减少计算量。' };
  if (raw === 'STRATEGY_SLOW') return { text: '这个策略算得太慢，80 秒内算不完全部 K 线，所以没有给出回测结果。请减少脚本的计算量。' };
  if (raw === 'NOT_STRATEGY') return { text: '这是指标，不是策略，没有买卖可以跟。' };
  if (raw === 'FEW_BARS') return { text: '还没有收盘的 K 线，暂时不能回测。' };
  if (raw === 'NO_HISTORY') return { text: '回测要用的历史 K 线没有取到，请检查网络后重新运行。' };
  if (raw === 'SLOW_DATA') return { text: '脚本要的行情等了很久还没取到，请检查网络后再运行。' };
  if (raw === 'PANES') return { text: '自己占一格的指标已经满了，请先删除一些再更新图表。' };
  if (raw === 'NO_DECLARATION') return { text: '缺少 indicator() 或 strategy()。library() 库脚本不能直接放到图上。' };
  if ((m = /Unsupported Pine Script version (\d+)/.exec(raw))) return { text: `这是 Pine v${m[1]} 脚本，只支持 v5 和 v6。旧写法已经自动换过一遍，还是有认不出的地方，可以先在 TradingView 的编辑器里转换版本。` };
  if (/^study is not defined/.test(raw)) return { text: '这是旧版 Pine 脚本，自动换成新写法以后还是有认不出的地方。可以先在 TradingView 的编辑器里转换版本。' };
  if (/maximum iterations/.test(raw)) return { text: '循环次数超过上限，可能是死循环。' };
  if ((m = /imports? "([^"]+)"/i.exec(raw))) return { text: `脚本用到了外部库 ${m[1]}，目前不支持。可以把库里的函数直接复制进脚本。` };
  if ((m = /Undeclared identifier "([^"]+)"/.exec(raw))) return { text: `没有定义“${m[1]}”，请检查拼写。` };
  if ((m = /^([\w.]+) is not a function/.exec(raw))) return { text: `不支持“${m[1]}”，或者名称写错了。` };
  if ((m = /Index (-?\d+) is out of bounds, array size is (\d+)/.exec(raw))) return { text: `数组只有 ${m[2]} 个元素，却读取了第 ${m[1]} 个。` };
  // 没写版本号时，报的行号多一行
  if ((m = /Unexpected character '(.)' (?:at (\d+):|\((\d+):)/u.exec(raw))) {
    const line = m[2] ? Number(m[2]) : Math.max(1, Number(m[3]) - 1), mark = /[，。；：、？！“”‘’（）【】《》]/.test(m[1]!);
    return { text: mark ? `第 ${line} 行用了中文标点“${m[1]}”，代码里要换成英文标点。` : `第 ${line} 行的“${m[1]}”不是 Pine 代码。说明文字前面要加 //。`, line };
  }
  if ((m = /Unterminated string at (\d+):/.exec(raw))) return { text: `第 ${m[1]} 行的引号没有成对。`, line: Number(m[1]) };
  if ((m = /Unexpected token EOF .*\bat (\d+):/.exec(raw))) return { text: `代码到第 ${m[1]} 行就结束了，像是没写完，可能少了右括号。`, line: Number(m[1]) };
  if ((m = /\bat (\d+):(\d+)/.exec(raw))) return { text: `第 ${m[1]} 行第 ${m[2]} 列附近有语法错误。`, line: Number(m[1]) };
  return { text: `脚本出错：${raw}` };
}
