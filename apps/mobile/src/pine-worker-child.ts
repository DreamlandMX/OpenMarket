/* 给提醒和筛选器算脚本的线程。文件名以 pine-worker 开头，离线缓存那一层会给它加上“不能联网”。加之前先试一次，能联网就不算 */
import './node/ready.ts';
const g = globalThis as any, held: unknown[] = []; let on: ((m: unknown) => void) | undefined;
self.onmessage = e => { if (on) on(e.data); else held.push(e.data); };
const open = await fetch(location.href, { cache: 'no-store' }).then(() => true, () => false);
g.process = { ...g.process, permission: { has: () => open }, send: (m: unknown) => postMessage(m), on: (what: string, f: (m: unknown) => void) => { if (what !== 'message') return; on = f; for (const m of held.splice(0)) f(m); } };
await import('../../server/src/alerts/child.ts');
export {};
