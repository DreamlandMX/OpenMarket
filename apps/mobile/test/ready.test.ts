import { expect, it } from 'vitest';

it('旧一点的 iPhone 没有 AbortSignal.any，补上的要一样能用', async () => {
  const had = AbortSignal.any; (AbortSignal as any).any = undefined;
  try {
    await import('../src/node/ready.ts'); const any = AbortSignal.any; expect(any).not.toBe(had);
    const a = new AbortController(), b = new AbortController(), s = any([a.signal, b.signal]); expect(s.aborted).toBe(false); b.abort('停'); expect(s.aborted).toBe(true); expect(s.reason).toBe('停'); expect(any([a.signal, AbortSignal.abort('早')]).reason).toBe('早');
  } finally { AbortSignal.any = had; }
});
