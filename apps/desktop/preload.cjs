// 页面只拿得到这几样：读软件设置、改软件设置、打开备份文件夹、退出
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('openmarketApp', { get: () => ipcRenderer.invoke('prefs'), set: v => ipcRenderer.invoke('prefs', v), folder: () => ipcRenderer.send('folder'), quit: () => ipcRenderer.send('quit') });
