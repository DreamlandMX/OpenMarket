import type { Plugin } from 'vite';
import { apply, scan } from './scan.ts';

/** 打包时把网页和 packages/shared 里的中文换成查词表。跑测试时不换 */
export const words = (): Plugin => ({
  name: 'om-words', enforce: 'post',
  transform(code, id) {
    const file = id.replaceAll('\\', '/').split('?')[0]!; if (!/\/(apps\/web|packages\/shared)\/src\/.*\.tsx?$/.test(file) || file.endsWith('/words.ts') || !/[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/.test(code)) return null;
    const { edits } = scan(this.parse(code) as never); if (!edits.length) return null;
    return { code: `import { t as __t, tx as __tx } from '/src/lib/words.ts';\n${apply(code, edits)}`, map: null };
  },
});
