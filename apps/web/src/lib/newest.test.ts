import { expect, it } from 'vitest';
import { Newest } from './newest.ts';

it('先点的后回来，不算；不同的事互不影响', () => { const n = new Newest(), a = n.begin('图一'), b = n.begin('图二'), c = n.begin('图一'); expect([a(), b(), c()]).toEqual([false, true, true]); });
