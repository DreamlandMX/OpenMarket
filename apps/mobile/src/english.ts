import shared from '../../../packages/shared/src/en.json' with { type: 'json' };
import own from './en.json' with { type: 'json' };
import { phoneWords } from './phrases.ts';
/** 电脑版的词表，加上手机外壳自己的几句，和换成手机说法的几句 */
export default { ...shared, ...own, ...phoneWords(shared) };
