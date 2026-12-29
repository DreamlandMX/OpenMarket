import { expect, it } from 'vitest';
import { readPeek } from '../src/shell/peeked.ts';
it('小图记住自己的品种和周期', () => { expect(readPeek('{"base":"a","symbol":"b","interval":"4h"}', 'a')).toEqual({ base: 'a', symbol: 'b', interval: '4h' }); });
it('大图换了品种，小图跟着换，周期留着', () => { expect(readPeek('{"base":"a","symbol":"b","interval":"4h"}', 'c')).toEqual({ base: 'c', symbol: 'c', interval: '4h' }); });
it('没存过或存坏了，用大图的品种和 15 分', () => { for (const raw of [null, '{', '5', '{"base":"a","symbol":7,"interval":"2h"}']) expect(readPeek(raw, 'a')).toEqual({ base: 'a', symbol: 'a', interval: '15m' }); });
