import { useEffect } from 'react';
/** 电脑上打开就能打字。手机上键盘会弹出来挡住大半屏，先不要，点搜索框再弹 */
export const useQuiet = () => useEffect(() => { const at = document.activeElement; if (at instanceof HTMLInputElement) at.blur(); }, []);
