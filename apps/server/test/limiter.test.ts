import { expect, it, vi } from 'vitest';
import { WeightLimiter } from '../src/providers/http.ts';

it('一分钟内的总用量不超过额度，后台任务给前台留余量', async () => {
  vi.useFakeTimers();
  try {
    const l = new WeightLimiter(540, 600); let fore = 0, back = 0;
    for (let i = 0; i < 50; i++) void l.acquire(104, { background: true }).then(() => { back += 104; });
    await vi.advanceTimersByTimeAsync(0);
    expect(back).toBeLessThanOrEqual(300);
    for (let i = 0; i < 8; i++) void l.acquire(37).then(() => { fore += 37; });
    await vi.advanceTimersByTimeAsync(50);
    expect(fore).toBe(8 * 37);
    await vi.advanceTimersByTimeAsync(59_900);
    expect(fore + back).toBeLessThanOrEqual(1200);
  } finally { vi.useRealTimers(); }
});

it('正在看的图排在回测的长历史前面，取消的不占额度，也不影响后面的', async () => {
  vi.useFakeTimers();
  try {
    const l = new WeightLimiter(600, 1), order: string[] = [], gone = new AbortController();
    await l.acquire(1);
    for (let i = 0; i < 100; i++) void l.acquire(1, { quiet: true, signal: gone.signal }).then(() => order.push('旧'), () => order.push('取消'));
    void l.acquire(1, { quiet: true }).then(() => order.push('长')); void l.acquire(1).then(() => order.push('图'));
    await vi.advanceTimersByTimeAsync(110); expect(order).toEqual(['图']);
    gone.abort(); await vi.advanceTimersByTimeAsync(110);
    expect(order.filter(x => x === '取消')).toHaveLength(100); expect(order.at(-1)).toBe('长');
  } finally { vi.useRealTimers(); }
});

it('系统时间往回调，不会卡住很久', async () => { vi.useFakeTimers(); try { vi.setSystemTime(2e12); const l = new WeightLimiter(60, 10); let n = 0; void l.acquire(5).then(() => { n++; }); await vi.advanceTimersByTimeAsync(0); vi.setSystemTime(2e12 - 1_800_000); void l.acquire(5).then(() => { n++; }); await vi.advanceTimersByTimeAsync(1000); expect(n).toBe(2); } finally { vi.useRealTimers(); } });
