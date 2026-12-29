/* color-mix 要 Chrome 111 才认。打包时给每一处配一条只在旧系统上生效的规则，用现成的颜色顶上：
   写在前面当后备没有用，因为里面有 var()，旧系统会先收下，用的时候才发现不认 */
const NOT = '@supports not (color:color-mix(in srgb,red,red))';
/** 顶替的颜色：混得多的用原色；混得少的，彩色的留给文字和边框去分，底色用分隔线那种灰，深浅两套主题里和三种底色都分得开 */
export const plain = (mix: string) => {
  const [, a = '', part = '', b = ''] = /^color-mix\(in srgb,\s*(var\(--\w+(?:,var\(--\w+\))?\)|currentColor)\s+([^,]+(?:,\d+%\))?)\s*,\s*(.+)\)$/.exec(mix) ?? []; if (!a) throw new Error(`unknown color-mix: ${mix}`);
  const p = Number(/(\d+)%/.exec(part)?.[1]); return p >= 50 ? a : b === 'transparent' || a !== 'currentColor' ? 'var(--line)' : b;
};
/** 从 at 处的 color-mix( 找到配对的右括号 */
const whole = (s: string, at: number) => { let deep = 0; for (let i = at; i < s.length; i++) { if (s[i] === '(') deep++; else if (s[i] === ')' && !--deep) return s.slice(at, i + 1); } throw new Error('unbalanced parentheses'); };
export const swapMixes = (value: string) => { let out = value; for (let i; (i = out.indexOf('color-mix(')) >= 0;) { const m = whole(out, i); out = out.replace(m, plain(m)); } return out; };
/** 给样式表里每条用了混色的规则，后面跟一条后备 */
export const withPlain = (css: string) => css.replace(/([^{}]+)\{([^{}]*color-mix\([^{}]*)\}/g, (all, before: string, body: string) => {
  const on = before.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[\s\S]*;/, '').trim(), put = body.split(';').filter(d => d.includes('color-mix(')).map(swapMixes).join(';'); return `${all}${NOT}{${on}{${put}}}`;
}) + (css.includes('.ph-nav') ? /* 直接写在元素上的两处：热力图和评级表盘。放大框盖在图上，只留边框 */ `\n${NOT}{.heat button[style*="color-mix"]{background:var(--raise)!important}.zoomer>i{background:none}.heat button[style*="--up"]{box-shadow:inset 0 0 0 2px var(--up)}.heat button[style*="--down"]{box-shadow:inset 0 0 0 2px var(--down)}.d-gauge path[style*="--up"]{stroke:var(--up)!important}.d-gauge path[style*="--down"]{stroke:var(--down)!important}.d-gauge path[style*="color-mix"]{opacity:.6}}` : '');
