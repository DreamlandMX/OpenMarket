import { useSyncExternalStore } from 'react';

/** 能改的快捷键。一组按键写成 Ctrl+Alt+Shift+键的编号，空的是没有快捷键 */
const list = [
  ['find', '常用', '搜功能', 'Ctrl+KeyK'], ['save', '常用', '保存布局', 'Ctrl+KeyS'], ['open', '常用', '打开布局', 'Period'], ['indicators', '常用', '打开指标窗口', 'Slash'], ['keys', '常用', '打开这张表', 'Shift+Slash'],
  ['nextSymbol', '常用', '自选表里的下一个品种', 'Space'], ['prevSymbol', '常用', '自选表里的上一个品种', 'Shift+Space'], ['shot', '常用', '截图并保存', 'Alt+KeyS'], ['copyShot', '常用', '截图并复制', 'Ctrl+Shift+KeyS'], ['watch', '常用', '把现在的品种加进自选，或者拿掉', 'Alt+KeyW'], ['memo', '常用', '给现在的品种写备注', 'Alt+KeyN'], ['newTab', '常用', '新开一个标签页', 'Alt+Shift+KeyT'], ['closeTab', '常用', '关掉这个标签页', 'Alt+Shift+KeyW'], ['nextTab', '常用', '到右边的标签页', 'Alt+PageDown'], ['prevTab', '常用', '到左边的标签页', 'Alt+PageUp'], ['nextList', '常用', '换下一张自选表', 'Shift+KeyW'], ['data', '常用', '打开或关掉数据窗口', 'Alt+KeyD'],
  ['left', '图表', '往左移一根，看更早的', 'ArrowLeft'], ['right', '图表', '往右移一根', 'ArrowRight'], ['farLeft', '图表', '往左移 10 根', 'Ctrl+ArrowLeft'], ['farRight', '图表', '往右移 10 根', 'Ctrl+ArrowRight'], ['first', '图表', '到已加载的第一根', 'Alt+Shift+ArrowLeft'], ['last', '图表', '到最新一根', 'Alt+Shift+ArrowRight'], ['zoomIn', '图表', '放大', 'Ctrl+ArrowUp'], ['zoomOut', '图表', '缩小', 'Ctrl+ArrowDown'],
  ['reset', '图表', '恢复默认的缩放和位置', 'Alt+KeyR'], ['goto', '图表', '跳到某一天', 'Alt+KeyG'], ['log', '图表', '对数坐标', 'Alt+KeyL'], ['percent', '图表', '百分比坐标', 'Alt+KeyP'], ['flip', '图表', '上下翻转', 'Alt+KeyI'], ['alert', '图表', '新建提醒', 'Alt+KeyA'], ['replay', '图表', '开始或结束回放', ''], ['compare', '图表', '对比品种', ''], ['full', '常用', '全屏', 'Shift+KeyF'], ['solo', '图表', '几张图时放大选中的那张，再按恢复', 'Alt+Enter'],
  ['trend', '画线', '趋势线', 'Alt+KeyT'], ['hline', '画线', '水平线', 'Alt+KeyH'], ['hray', '画线', '水平射线', 'Alt+KeyJ'], ['vline', '画线', '垂直线', 'Alt+KeyV'], ['cross', '画线', '十字线', 'Alt+KeyC'], ['fib', '画线', '斐波那契回撤', 'Alt+KeyF'], ['rect', '画线', '矩形', 'Alt+Shift+KeyR'], ['long', '画线', '做多仓位', ''], ['short', '画线', '做空仓位', ''], ['text', '画线', '文字', ''], ['hide', '画线', '隐藏或显示全部画线', 'Ctrl+Alt+KeyH'],
] as const;
export type KeyId = (typeof list)[number][0];
export const ACTIONS: readonly { id: KeyId; group: string; name: string; usual: string }[] = list.map(([id, group, name, usual]) => ({ id, group, name, usual }));
const BY_ID = new Map<string, (typeof ACTIONS)[number]>(ACTIONS.map(a => [a.id, a]));

type Pressed = Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;
const PAD: Record<string, string> = { NumpadDivide: 'Slash', NumpadDecimal: 'Period', NumpadAdd: 'Equal', NumpadSubtract: 'Minus' };
/** 按下的是哪一组。只按着 Ctrl 这类键时是空的 */
export function comboOf(e: Pressed): string {
  if (!e.code || /^(Control|Shift|Alt|Meta|OS)|Lock$/.test(e.code)) return '';
  return `${e.ctrlKey || e.metaKey ? 'Ctrl+' : ''}${e.altKey ? 'Alt+' : ''}${e.shiftKey ? 'Shift+' : ''}${PAD[e.code] ?? e.code}`;
}
const NAMES: Record<string, string> = { Space: '空格', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Slash: '/', Period: '.', Comma: ',', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Backquote: '`', Minus: '-', Equal: '=', Escape: 'Esc' };
export const comboText = (combo: string) => combo.split('+').map(k => NAMES[k] ?? k.replace(/^(Key|Digit)/, '').replace(/^Numpad/, '小键盘 ')).join(' + ');

const BROWSER = new Set(['KeyT', 'KeyN', 'KeyW', 'KeyR', 'KeyF', 'KeyP', 'KeyL', 'KeyD', 'KeyJ', 'KeyH', 'KeyO', 'KeyU', 'KeyG', 'KeyE', 'Minus', 'Equal', 'Tab', 'PageUp', 'PageDown', 'F4']), EDIT = new Set(['KeyZ', 'KeyY', 'KeyC', 'KeyV', 'KeyX', 'KeyA']), TOP = new Set(['F1', 'F3', 'F5', 'F6', 'F7', 'F10', 'F11', 'F12']);
/** 这组按键为什么不能用。能用就是空的 */
export function refuseCombo(combo: string): string {
  const parts = combo.split('+'), key = parts.at(-1)!, ctrl = parts.includes('Ctrl'), alt = parts.includes('Alt');
  if (combo === 'Alt+Enter' || combo === 'Shift+KeyF' || combo === 'Shift+KeyW' || /^Alt\+Shift\+Arrow(Left|Right)$/.test(combo)) return ''; if (/^(Escape|Delete|Backspace|Enter|Tab|NumpadEnter|ContextMenu)$/.test(key)) return `${comboText(key)} 有固定的用处，换一组`;
  if (!ctrl && !alt && /^Key[A-Z]$/.test(key)) return '单按字母是搜品种，加上 Ctrl 或 Alt'; if (!ctrl && !alt && /^(Digit|Numpad)\d$/.test(key)) return '单按数字是换周期，加上 Ctrl 或 Alt';
  if (ctrl && !alt && EDIT.has(key)) return '撤销、复制和粘贴要用这一组，换一组'; if (ctrl && !alt && (BROWSER.has(key) || /^(Digit|Numpad)\d$/.test(key)) || !alt && TOP.has(key)) return '浏览器自己要用这一组，换一组';
  if (alt && !ctrl && (key === 'F4' || key === 'Space' || key === 'Tab')) return '系统要用这一组，换一组';
  if (/^Arrow/.test(key) && (alt || parts.includes('Shift'))) return '挪画线和给列表排序要用这一组，换一组'; return '';
}

const KEEP = 'om.keys', subs = new Set<() => void>();
/** 改过的。空的是去掉了快捷键 */
let own: Partial<Record<KeyId, string>> = {};
export function parseKeys(text: string | null): typeof own {
  try {
    const v = JSON.parse(text ?? '{}') as unknown; if (typeof v !== 'object' || v === null || Array.isArray(v)) return {}; const out: typeof own = {}, used = new Set<string>();
    for (const [id, c] of Object.entries(v)) if (BY_ID.has(id) && typeof c === 'string' && /^(Ctrl\+)?(Alt\+)?(Shift\+)?\w*$/.test(c) && (!c || !refuseCombo(c) && !used.has(c))) { out[id as KeyId] = c; if (c) used.add(c); }
    return out;
  } catch { return {}; }
}
const lookup = () => { const all = new Map<string, KeyId>(); for (const a of ACTIONS) { const c = own[a.id]; if (c === undefined && a.usual && !all.has(a.usual)) all.set(a.usual, a.id); else if (c) all.set(c, a.id); } return all; };
let found = lookup();
const put = (next: typeof own, save = true) => { own = next; found = lookup(); if (save) try { if (Object.keys(own).length) localStorage.setItem(KEEP, JSON.stringify(own)); else localStorage.removeItem(KEEP); } catch { /* 存不下就只在这次有效 */ } for (const f of subs) f(); };
export const loadKeys = (text: string | null) => put(parseKeys(text), false);
try { loadKeys(localStorage.getItem(KEEP)); } catch { /* 测试时没有 localStorage */ }

export const comboFor = (id: KeyId) => own[id] ?? BY_ID.get(id)!.usual;
/** 这组按键现在归谁 */
export const actionOf = (combo: string) => found.get(combo);
export const pressedAction = (e: Pressed) => { const c = comboOf(e); return found.get(c) ?? (c === 'Ctrl+Slash' ? 'keys' : undefined); };
/** 写在按钮旁边的快捷键，没有就是 undefined */
export const keyText = (id: string): string | undefined => { const a = BY_ID.get(id), c = a && comboFor(a.id); return c ? comboText(c) : undefined; };
/** 名字后面带上快捷键 */
export const withKey = (name: string, id: string) => { const k = keyText(id); return k ? `${name}（${k}）` : name; };
/** 给 id 换一组。原来用这组的就没有快捷键了 */
export function setKey(id: KeyId, combo: string) {
  const next = { ...own }, before = combo ? found.get(combo) : undefined; if (before && before !== id) next[before] = '';
  if (combo === BY_ID.get(id)!.usual) delete next[id]; else next[id] = combo; put(next);
}
export const resetKeys = () => put({});
export const changedKeys = () => own;
/** 改了快捷键，写着快捷键的地方跟着变 */
export const useKeys = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, changedKeys);
