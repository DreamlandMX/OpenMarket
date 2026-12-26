// 页面只拿得到这三样：读软件设置、改软件设置、退出
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('openmarketApp', { get: () => ipcRenderer.invoke('prefs'), set: v => ipcRenderer.invoke('prefs', v), quit: () => ipcRenderer.send('quit') });
