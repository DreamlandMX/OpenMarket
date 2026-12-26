import { describe, expect, it } from 'vitest';
import { pineProblem } from './community.ts';

describe('粘贴社区脚本', () => {
  const ok = '// 说明\n//@version=6\nindicator("甲", overlay = true)\nplot(close)';
  it('指标和策略能用', () => { for (const s of [ok, ok.replace('indicator', 'strategy'), ok.replace('indicator', 'study').replaceAll('\n', '\r\n')]) expect(pineProblem(s, 1000)).toBe(''); });
  it('别的内容说明原因', () => {
    expect(pineProblem('  ', 1000)).toContain('空的');
    expect(pineProblem('均线', 1000)).toContain('不是完整');
    expect(pineProblem('https://www.tradingview.com/script/abc/', 1000)).toContain('不是完整');
    expect(pineProblem('// indicator("甲")\nplot(close)', 1000)).toContain('不是完整');
    expect(pineProblem('//@version=6\nlibrary("乙")', 1000)).toContain('代码库');
    expect(pineProblem(ok, 10)).toContain('太长');
  });
});
