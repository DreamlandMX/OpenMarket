/* 手机的空间满了时，数据库写不进新的 K 线。K 线能重新下载，先清掉旧的腾出地方，再来一次 */
export const isFull = (e: unknown) => /SQLITE_(FULL|IOERR)|quota/i.test(String((e as Error | undefined)?.message));

/** 每次都是同一个 clear 时，几张图同时存不下也只清一次 */
export function roomy(clear: () => Promise<void>) {
  let clearing: Promise<void> | undefined;
  return async <T>(run: () => Promise<T>): Promise<T> => {
    try { return await run(); } catch (e) { if (!isFull(e)) throw e; }
    clearing ??= clear().finally(() => { clearing = undefined; });
    try { await clearing; return await run(); } catch (e) { throw isFull(e) ? new Error('这台手机的空间满了，K 线存不下。先清出一点空间，再试一次') : e; }
  };
}
