/** 粘来的是不是能画的 Pine 代码。能用返回空，不能用返回原因 */
export function pineProblem(source: string, max: number): string {
  // 注释里提到的不算
  const code = source.replace(/^\s*\/\/.*$/gm, '');
  if (!source.trim()) return '剪贴板是空的，先去复制代码';
  if (/^\s*library\s*\(/m.test(code)) return '这是给别的脚本用的代码库，自己画不出东西';
  if (!/^\s*(?:indicator|strategy|study)\s*\(/m.test(code)) return '复制的不是完整的 Pine 代码，请用代码右上角的复制按钮';
  return source.length > max ? `代码太长，最多 ${max.toLocaleString('en-US')} 个字符` : '';
}
