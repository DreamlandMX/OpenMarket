/* 必须最先执行。脚本来自别处，运行它的线程不能联网，也不能读写浏览器里的数据。正式版另有服务端的安全头再拦一层 */
for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'WebSocketStream', 'EventSource', 'WebTransport', 'importScripts', 'indexedDB', 'caches', 'BroadcastChannel', 'Worker', 'RTCPeerConnection']) {
  for (let o: object | null = globalThis; o; o = Object.getPrototypeOf(o)) if (Object.hasOwn(o, name)) try { Object.defineProperty(o, name, { value: undefined, configurable: false, writable: false }); } catch { /* 改不了的由安全头拦 */ }
}
export {};
