import { useEffect, useState, type ComponentType } from 'react';

const waiting: (() => Promise<unknown>)[] = [];
/** 用到时才加载的面板。加载过的马上显示，不会先空一下 */
export function later<P extends object>(get: () => Promise<ComponentType<P>>): ComponentType<P> {
  let ready: ComponentType<P> | undefined, going: Promise<unknown> | undefined;
  // 没取到就忘掉，下次打开再取
  const load = () => going ??= get().then(c => { ready = c; }, e => { going = undefined; throw e; });
  waiting.push(load);
  return function Later(p: P) {
    const [, again] = useState(0), [failed, setFailed] = useState(false);
    useEffect(() => { if (ready) return; let on = true; load().then(() => { if (on) again(n => n + 1); }, () => { if (on) setFailed(true); }); return () => { on = false; }; }, []);
    if (ready) { const C = ready; return <C {...p} />; }
    return failed ? <div className="laterfail" role="alert">这一块没加载出来，可能软件刚更新过。<button className="primary" onClick={() => location.reload()}>重新打开页面</button></div> : null;
  };
}
/** 图出来以后，趁页面闲着把这些面板先取好，点开时就不用等 */
export async function warmUp(): Promise<void> {
  for (const load of waiting.splice(0)) {
    await new Promise<void>(r => typeof requestIdleCallback === 'function' ? requestIdleCallback(() => r(), { timeout: 2000 }) : setTimeout(r, 50));
    await load().catch(() => {});
  }
}
