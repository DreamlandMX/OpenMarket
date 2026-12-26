import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/* 直接从源码运行，和打包成软件以后，文件的位置不一样，都在这里算好 */
const own = fileURLToPath(import.meta.url), packed = basename(own) === 'server.js', here = dirname(own), root = join(here, '../../..');
/** 个人数据和缓存放在哪 */
export const DATA = process.env.OM_DATA ?? join(packed ? here : root, 'data');
export const WEB = packed ? join(here, 'web') : join(root, 'apps/web/dist');
export const SOUNDS = packed ? join(here, 'assets') : join(here, '../assets');
/** 单独跑脚本的那个进程，和允许它读的地方。别的文件它都读不到 */
export const CHILD = packed ? join(here, 'child.js') : join(here, 'alerts/child.ts');
export const CHILD_READS = packed ? [CHILD] : ['node_modules', 'packages', 'apps/web/src', 'apps/web/package.json', 'apps/server/src', 'apps/server/package.json', 'package.json'].map(p => join(root, p));
