/** 选中打开着的弹出菜单。Chrome 114、Safari 17 之前不认 :popover-open，写进选择器会报错，那时由手机版的替补标在这个属性上 */
export const OPEN = typeof CSS !== 'undefined' && !CSS.supports('selector(:popover-open)') ? '[data-popover-open]' : ':popover-open';
