/* 认出手机，按钮换成对应的。认不出就当电脑，什么都不上报 */
const ua = navigator.userAgent, pad = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
document.documentElement.dataset.os = pad || /iPhone|iPad|iPod/.test(ua) ? 'ios' : /Android/.test(ua) ? 'android' : 'pc';
