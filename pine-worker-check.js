/* 试一下和 Pine 一样受限的线程能不能联网。拦住了才对 */
fetch(new URL('manifest.webmanifest', self.location.href)).then(() => postMessage('open'), () => postMessage('sealed'));
