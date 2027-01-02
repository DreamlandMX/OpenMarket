import { expect, it } from 'vitest';
import { paperSplit, isPaperRequest, newPaper, paperCopy, paperLimit, paperNotes, paperReset, type PaperCtx, type PaperLimits, type PaperOrder, paperBar, paperCancel, paperClose, paperGuard, paperMoney, paperMost, paperMove, paperOrder, paperQty, paperSize, type PaperAccount, type PaperFill, type PaperMove, type PaperSide } from './paper.ts';

import { paperTrades } from './paperstats.ts';

const S = 'hl:BTC', T = 1.8e12;
const make = (set: Partial<PaperAccount> = {}) => ({ ...newPaper('account-1', '手动', T, { fee: 0, slip: 0 }), ...set });
const setup = (set: Partial<PaperAccount> = {}) => {
  const a = make(set), fills: PaperFill[] = [], c = { digits: () => 4, fills }; let n = 0;
  return { a, fills, buy: (qty: number, price: number, more: object = {}, side: PaperSide = 1) => paperOrder(a, { id: `o-${++n}`, symbol: S, side, type: 'market', qty, why: 'hand', ...more }, { price, wait: false }, { ...c, at: T, how: 'live' }),
    limit: (qty: number, price: number, now: number, more: object = {}, side: PaperSide = 1) => paperOrder(a, { id: `o-${++n}`, symbol: S, side, type: 'limit', qty, price, why: 'hand', ...more }, { price: now, wait: false }, { ...c, at: T, how: 'live' }),
    close: (price: number, qty?: number) => paperClose(a, a.positions[0]!.id, qty, 'hand', { price, wait: false, order: `c-${++n}` }, { ...c, at: T, how: 'live' }),
    move: (e: Partial<PaperMove> & { last: number }) => paperMove(a, { symbol: S, at: T + 1, hi: e.last, lo: e.last, how: 'live', ...e }, c) };
};
const why = (f: PaperFill[]) => f.map(x => `${x.why} ${x.side > 0 ? '买' : '卖'} ${x.qty}@${x.price}`);

it('买入再卖出，赚的钱、手续费和滑点都对得上', () => {
  const t = setup({ fee: 0.0005, slip: 0.0002 }); t.buy(10, 100); t.move({ last: 110 }); expect(paperMoney(t.a).equity).toBeCloseTo(10_000 + 10 * (110 - 100.02) - 100.02 * 10 * 0.0005, 6);
  t.close(110); const out = 110 * (1 - 0.0002), fee = (1000.2 + out * 10) * 0.0005; expect(t.a.balance).toBeCloseTo(10_000 + (out - 100.02) * 10 - fee, 6); expect(t.fills[1]!.profit).toBeCloseTo((out - 100.02) * 10 - fee, 6); expect(t.a).toMatchObject({ trades: 1, wins: 1, positions: [], count: 2 });
});
it('满仓时把滑点和手续费算进去，不会变成负的', () => {
  const t = setup({ fee: 0.0005, slip: 0.0002 }); expect(t.buy(100, 100)).toMatchObject({ text: expect.stringContaining('钱不够') }); expect(t.fills[0]!.qty).toBeLessThan(100); expect(t.fills[0]!.qty).toBeGreaterThan(99.9);
  const m = paperMoney(t.a); expect(m.free).toBeGreaterThanOrEqual(0); expect(m.free).toBeLessThan(0.02); expect(t.buy(1, 100)).toBe('可用的钱不够');
});
it('满仓以后照样能挂止损和止盈，不占资金，平掉以后一起消失', () => {
  const t = setup(); t.buy(100, 100); expect(paperGuard(t.a, t.a.positions[0]!.id, { stop: 95, take: 110 }, 100)).toMatchObject({ text: '改好了' }); expect(paperMoney(t.a).held).toBe(0);
  t.move({ last: 94, lo: 94 }); expect(why(t.fills)).toEqual(['hand 买 100@100', 'stop 卖 100@94']); t.move({ last: 120 }); expect(t.a.positions).toEqual([]); expect(t.fills).toHaveLength(2);
});
it('实时先冲到止盈再跌，按先后算止盈；只买了以后才出现的价才算', () => {
  const t = setup(); t.buy(100, 100, { stop: 95, take: 105 }); t.move({ last: 106, hi: 106 }); t.move({ last: 94, lo: 94 }); expect(why(t.fills)[1]).toBe('take 卖 100@105'); expect(t.a.balance).toBe(10_500);
});
it('一次更新里两个都碰到，看不出先后就按止损算', () => {
  const t = setup(); t.buy(100, 100, { stop: 95, take: 105 }); t.move({ last: 100, hi: 106, lo: 94 }); expect(why(t.fills)[1]).toBe('stop 卖 100@95'); expect(t.fills[1]!.note).toContain('看不出先后');
});
it('开盘就越过的，按开盘价：止盈拿到更好的，止损拿到更差的', () => {
  const t = setup(); t.buy(10, 100, { stop: 95, take: 105 }); t.move({ first: 108, hi: 108, lo: 90, last: 91, how: 'late' }); expect(why(t.fills)[1]).toBe('take 卖 10@108');
  const u = setup({ slip: 0.01 }); u.buy(10, 100, { stop: 95 }); u.move({ first: 80, hi: 82, lo: 78, last: 81, how: 'late' }); expect(u.fills[1]).toMatchObject({ why: 'stop', price: 80 * 0.99 });
});
it('限价要越过才成交，只碰到不算；挂单先占钱，过期就撤', () => {
  const t = setup(); t.limit(50, 90, 100); expect(paperMoney(t.a)).toMatchObject({ held: 4500, free: 5500 }); t.move({ last: 90, lo: 90 }); expect(t.fills).toEqual([]); t.move({ last: 91, lo: 89.9 }); expect(why(t.fills)).toEqual(['hand 买 50@90']);
  const u = setup(); u.limit(1, 90, 100, { until: T }); expect(u.move({ last: 80 })).toBe(true); expect(u.fills).toEqual([]); expect(u.a.orders).toEqual([]);
});
it('刚买到的同一段里又碰到止损，算止损；碰到止盈不算', () => {
  const t = setup(); t.limit(10, 90, 100, { stop: 85, take: 95 }); t.move({ last: 99, hi: 99, lo: 84, how: 'late' }); expect(why(t.fills)).toEqual(['hand 买 10@90', 'stop 卖 10@85']);
  const u = setup(); u.limit(10, 90, 100, { stop: 80, take: 95 }); u.move({ last: 92, hi: 99, lo: 89, how: 'late' }); expect(u.fills).toHaveLength(1); expect(u.a.positions).toHaveLength(1);
});
it('做空按全额占用，亏光就强制平仓，跳空亏成负的照实记', () => {
  const t = setup(); t.buy(90, 100, {}, -1); expect(paperMoney(t.a).free).toBe(1000); t.move({ last: 205, hi: 212 }); expect(t.a.positions).toEqual([]); expect(t.a.balance).toBeCloseTo(0, 3); expect(t.a.halted).toBeTruthy(); expect(t.buy(1, 1)).toBe(t.a.halted);
  const u = setup(); u.buy(90, 100, {}, -1); u.move({ first: 220, hi: 220, lo: 219, last: 219 }); expect(u.a.balance).toBeCloseTo(-800, 6); expect(u.a.worst).toBe(1);
});
it('持仓跌到不值 1 美元也能平掉，但不能开', () => { const t = setup(); t.buy(1, 1.2); t.move({ last: 0.8 }); expect(t.close(0.8)).toMatchObject({ text: expect.stringContaining('亏 0.40') }); expect(t.buy(1, 0.8)).toContain('至少'); });
it('只平一部分时手续费按比例摊', () => {
  const t = setup({ fee: 0.001 }); t.buy(10, 100); t.close(110, 4); expect(t.fills[1]!.profit).toBeCloseTo(40 - 0.44 - 0.4, 6); expect(t.a.positions[0]!.qty).toBe(6); expect(t.a.trades).toBe(0); t.close(110); expect(t.a.trades).toBe(1);
});
it('价格已经走过去的止损不让挂；撤已经成交的单会说来不及', () => { const t = setup(); t.buy(1, 100); expect(paperGuard(t.a, t.a.positions[0]!.id, { stop: 101 }, 100)).toContain('低于现价'); expect(paperCancel(t.a, 'o-1')).toContain('来不及'); });
it('休市时市价单等开盘，平仓也等', () => {
  const t = setup(), c = { digits: () => 4, fills: t.fills, at: T, how: 'live' as const }; paperOrder(t.a, { id: 'wait-1', symbol: S, side: 1, type: 'market', qty: 10, why: 'hand' }, { price: 100, wait: true }, c); expect(t.fills).toEqual([]); t.move({ first: 120, hi: 121, lo: 119, last: 120 });
  expect(t.fills[0]).toMatchObject({ qty: 10, price: 120, open: true });
});
it('按预计亏损算数量，包含手续费和滑点', () => { const t = setup({ fee: 0.0005, slip: 0.0002 }), q = paperSize(t.a, 1, 100, 99, 50)!; t.buy(q, 100, { stop: 99 }); t.move({ last: 99, lo: 99 }); expect(t.a.balance).toBeCloseTo(9950, 0); expect(paperSize(t.a, 1, 100, 101, 50)).toBeUndefined(); });
it('取整不会被小数误差少算一格', () => { expect(paperQty(0.3, 1)).toBe(0.3); expect(paperQty(1.15 * 100 / 100, 2)).toBe(1.15); expect(paperQty(0.29999, 1)).toBe(0.2); });
it('乱下一千次单，钱永远对得上，做多从来不透支', () => {
  let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let round = 0; round < 20; round++) {
    const t = setup({ fee: 0.0005, slip: 0.0002 }); let price = 100;
    for (let i = 0; i < 1000 && !t.a.halted; i++) {
      const was = price; price = Math.max(1, price * (1 + (rnd() - 0.5) * 0.04)); const r = rnd();
      if (r < 0.1) t.buy(rnd() * 120, was, { ...(rnd() < 0.5 && { stop: was * 0.97, take: was * 1.03 }) }); else if (r < 0.15) t.buy(rnd() * 60, was, {}, -1); else if (r < 0.25) t.limit(rnd() * 50, was * (1 - rnd() * 0.03), was); else if (r < 0.35 && t.a.positions.length) t.close(was, rnd() * 30 + 0.001); else if (r < 0.4 && t.a.orders.length) paperCancel(t.a, t.a.orders[0]!.id);
      t.move({ hi: Math.max(was, price), lo: Math.min(was, price), last: price });
      const made = t.fills.reduce((n, f) => n + (f.profit ?? 0), 0), fees = t.a.positions.reduce((n, p) => n + p.fee, 0), m = paperMoney(t.a); expect(t.a.balance).toBeCloseTo(10_000 + made - fees, 4); expect(t.a.positions.length).toBeLessThanOrEqual(1);
      if (t.a.positions.every(p => p.side > 0)) expect(t.a.balance - m.used).toBeGreaterThan(-0.01);
      for (const p of t.a.positions) expect(p.qty).toBeGreaterThan(0);
    }
    expect(paperMost(t.a, price, 4)).toBeGreaterThanOrEqual(0); expect(t.fills.map(f => f.n)).toEqual(t.fills.map((_, i) => i + 1));
  }
});
it('哪些品种能做', () => {
  const i = (id: string, kind: string, code = 'BTC', more = {}) => ({ id, kind, code, underlying: code, ...more }) as never;
  expect(paperBar(i('hl:BTC', 'crypto-perp'))).toBeUndefined(); expect(paperBar(i('binance:BTCUSDT', 'crypto-spot', 'BTC/USDT'))).toBeUndefined(); expect(paperBar(i('binance:BTCEUR', 'crypto-spot', 'BTC/EUR'))).toContain('美元'); expect(paperBar(i('gate:NVDA_USDT', 'stock-perp', 'NVDA', { marked: true }))).toContain('标记价');
  expect(paperBar(i('us:AAPL', 'stock', 'AAPL'), 'alpaca')).toBeUndefined(); expect(paperBar(i('us:AAPL', 'stock', 'AAPL'), 'fmp')).toContain('收盘后'); expect(paperBar(i('us:AAPL', 'stock', 'AAPL'))).toContain('密钥'); for (const [id, k] of [['cme:ES', 'future'], ['oanda:EUR_USD', 'otc'], ['cboe:SPX', 'index']] as const) expect(paperBar(i(id, k))).toBeTruthy();
});
it('请求的格式不对就不收', () => {
  const ok = { id: 'request-1', at: T, act: { do: 'order', account: 'account-1', symbol: S, side: 1, type: 'market', qty: 1 } }; expect(isPaperRequest(ok)).toBe(true);
  for (const bad of [{ qty: -1 }, { qty: NaN }, { side: 2 }, { type: 'limit' }, { symbol: 'x' }, { stop: 'a' }, { do: 'real' }]) expect(isPaperRequest({ ...ok, act: { ...ok.act, ...bad } })).toBe(false); expect(isPaperRequest(null)).toBe(false); expect(isPaperRequest({ ...ok, id: '<x>' })).toBe(false);
});

// ---- 0.2.9.3：反手、触发单、每日限额 ----
const DAY = 864e5, day = (t: number) => new Date(t).toISOString().slice(0, 10), T0 = Math.floor(T / DAY) * DAY + 36e5;
/** 每一步都像柜台那样：抄一份、改、整理出记录，对不上就会抛错 */
const desk = (set: Partial<PaperAccount> = {}, limits?: PaperLimits) => {
  const box = { a: make(set), fills: [] as PaperFill[], past: [] as ReturnType<typeof paperNotes>['past'], logs: [] as ReturnType<typeof paperNotes>['logs'] }; let n = 0, at = T0;
  const step = <R>(f: (a: PaperAccount, c: PaperCtx) => R): R => { const a = paperCopy(box.a), c = { at, how: 'live' as const, digits: () => 4, fills: [] as PaperFill[], gone: [], made: [], logs: [], day }, got = f(a, c); if (typeof got === 'string') return got; const notes = paperNotes(box.a.orders, a, c, at); box.a = a; box.fills.push(...c.fills); box.past.push(...notes.past); box.logs.push(...notes.logs); return got; };
  const order = (side: PaperSide, qty: number, now: number, more: object = {}) => step((a, c) => paperOrder(a, { id: `order-${++n}`, symbol: S, side, type: 'market', qty, why: 'hand', ...more }, { price: now, wait: false }, c));
  const d = { box, step, order, later: (ms: number) => { at += ms; }, move: (last: number, more: object = {}) => step((a, c) => paperMove(a, { symbol: S, at: c.at, hi: last, lo: last, last, how: 'live', ...more }, c)), limit: (l: PaperLimits) => step((a, c) => paperLimit(a, l, c)) }; if (limits) d.limit(limits); return d;
};
it('反方向的单先平掉原来的，多出来的才反手；全部用来平仓的不看止损价', () => {
  const t = desk(); t.order(1, 10, 100); expect(t.order(-1, 4, 110, { stop: 50 })).toMatchObject({ text: '模拟卖出成交 4，平掉多单，赚 40.00 美元' }); expect(t.box.a.positions).toMatchObject([{ side: 1, qty: 6 }]);
  expect(t.order(-1, 10, 110)).toMatchObject({ text: expect.stringContaining('反手做空 4') }); expect(t.box.a.positions).toMatchObject([{ side: -1, qty: 4, price: 110 }]); expect(t.box.a.balance).toBe(10_100); expect(t.box.past.map(p => [p.no, p.state, p.done])).toEqual([[1, 'done', 10], [2, 'done', 4], [3, 'done', 10]]); expect(t.box.fills.slice(-2).map(f => f.order)).toEqual(['order-3', 'order-3']);
});
it('挂着的反方向单只给多出来的部分占钱，碰到了也先平仓', () => {
  const t = desk(); t.order(1, 50, 100); expect(paperMoney(t.box.a).free).toBe(5000); t.order(-1, 50, 100, { type: 'limit', price: 120 }); expect(paperMoney(t.box.a).held).toBe(0); t.order(-1, 20, 100, { type: 'limit', price: 130 }); expect(paperMoney(t.box.a).held).toBe(2600);
  t.move(121); expect(t.box.a.positions).toEqual([]); expect(t.box.past.at(-1)).toMatchObject({ state: 'done', close: true, paid: 120 }); t.move(131); expect(t.box.a.positions).toMatchObject([{ side: -1, qty: 20 }]);
});
it('满仓时反手的最大数量，包括先平掉的那部分', () => { const t = desk(); t.order(1, 100, 100); const most = paperMost(t.box.a, 100, 4, true, { symbol: S, side: -1 }); expect(most).toBe(200); t.order(-1, most, 100); expect(t.box.a.positions).toMatchObject([{ side: -1, qty: 100 }]); expect(paperMost(t.box.a, 100, 4, true, { symbol: S, side: -1 })).toBe(0); });
it('触发单碰到价才按市价成交，价格已经走过去的不收', () => {
  const t = desk({ slip: 0.001 }); expect(t.order(1, 1, 100, { type: 'stop', price: 99 })).toContain('高于现价'); expect(t.order(-1, 1, 100, { type: 'stop', price: 101 })).toContain('低于现价'); t.order(1, 1, 100, { type: 'stop', price: 105, stop: 95 }); t.move(104.9); expect(t.box.a.positions).toEqual([]); t.move(106); expect(t.box.a.positions[0]).toMatchObject({ price: 106 * 1.001, stop: 95 }); expect(t.box.past).toMatchObject([{ type: 'stop', price: 105, state: 'done' }]);
});
it('一天最多开几笔：同一下碰到的两张挂单只成交一张，平仓照样可以，不能反手', () => {
  const t = desk({}, { deals: 1 }); t.order(1, 1, 100, { type: 'limit', price: 90 }); t.order(1, 1, 100, { type: 'limit', price: 91 }); t.move(80); expect(t.box.fills).toHaveLength(1); expect(t.box.a.orders).toEqual([]); expect(t.box.a.day!.locked).toBe('deals'); expect(t.box.past.at(-1)).toMatchObject({ state: 'cancel', why: expect.stringContaining('最多开 1 笔') });
  expect(t.order(1, 1, 80)).toContain('最多开 1 笔'); expect(t.order(-1, 3, 80)).toMatchObject({ text: expect.stringContaining('没有反手') }); expect(t.box.a.positions).toEqual([]); expect(t.box.past.at(-1)).toMatchObject({ state: 'part', done: 1 }); t.later(DAY); expect(t.order(1, 1, 80)).toMatchObject({ text: expect.any(String) });
});
it('亏到限额就锁上，涨回来也不解开；只是重新存一次不行，放宽到今天最糟的以上才行', () => {
  const t = desk({}, { loss: 100 }); t.order(1, 10, 100, { stop: 50 }); t.order(1, 1, 100, { type: 'limit', price: 85 }); t.move(90); expect(t.box.a.day).toMatchObject({ locked: 'loss', lost: 100 }); expect(t.box.a.orders).toEqual([]); expect(t.box.fills).toHaveLength(1); t.move(120); expect(t.box.a.day!.locked).toBe('loss');
  expect(t.limit({ loss: 100 }).text).toContain('继续锁着'); expect(t.limit({ loss: 101 }).text).toBe('限额改好了'); expect(t.order(1, 1, 120)).toMatchObject({ text: expect.any(String) });
});
it('回撤、连亏和目标利润', () => {
  const t = desk({}, { drop: 50, goal: 30 }); t.order(1, 10, 100); t.move(104); expect(t.box.logs.filter(l => l.do === 'goal')).toHaveLength(1); expect(t.box.a.day!.locked).toBeUndefined(); t.move(99); expect(t.box.a.day!.locked).toBe('drop');
  const u = desk({}, { streak: 2 }); for (let i = 0; i < 2; i++) { u.order(1, 1, 100); u.order(-1, 1, 99); } expect(u.box.a.day).toMatchObject({ streak: 2, locked: 'streak' }); const v = desk({}, { streak: 2 }); for (const p of [99, 101, 99]) { v.order(1, 1, 100); v.order(-1, 1, p); } expect(v.box.a.day!.locked).toBeUndefined();
});
it('只有日期更晚才换天；补算昨天的成交不算到今天头上', () => {
  const t = desk({}, { deals: 2, loss: 500 }); t.order(1, 10, 100, { stop: 90 }); t.later(DAY); t.move(100); expect(t.box.a.day).toMatchObject({ date: day(T0 + DAY), deals: 0 }); t.move(80, { at: T0 + 1000, how: 'late' }); expect(t.box.fills.at(-1)!.why).toBe('stop'); expect(t.box.a.day).toMatchObject({ streak: 0, lost: 0 }); expect(paperMoney(t.box.a).equity - t.box.a.day!.equity).toBeCloseTo(0, 6);
});
it('时钟跳错又调回来：锁和用掉的还在，限额照样管用', () => {
  const t = desk({}, { deals: 1, loss: 50 }); t.order(1, 1, 100); expect(t.box.a.day!.locked).toBe('deals'); t.later(30 * DAY); t.move(100); expect(t.box.a.day!.locked).toBeUndefined(); t.later(-30 * DAY); t.move(100); expect(t.box.a.day).toMatchObject({ date: day(T0), locked: 'deals', deals: 1 }); expect(t.order(1, 1, 100)).toContain('最多开 1 笔');
  t.later(DAY); t.move(100); expect(t.box.a.day).toMatchObject({ date: day(T0 + DAY), deals: 0 }); expect(t.box.a.day!.was!.was).toBeUndefined();
  const u = desk({}, { deals: 1 }); u.order(1, 1, 100); u.later(-9000 * DAY); u.move(100); expect(u.box.a.day!.locked).toBe('deals'); u.later(9000 * DAY); u.move(100); expect(u.box.a.day).toMatchObject({ date: day(T0), locked: 'deals' });
  const v = desk({}, { loss: 50 }); v.later(30 * DAY); v.move(100); v.later(-30 * DAY); v.order(1, 10, 100); v.move(90); expect(v.box.a.day!.locked).toBe('loss');
});
it('零点前后时钟往回校准一秒，昨天的锁不带到今天', () => { const t = desk({}, { deals: 1 }), left = DAY - 36e5; t.order(1, 1, 100); t.later(left); t.move(100); expect(t.box.a.day!.locked).toBeUndefined(); t.later(-1000); t.move(100); expect(t.box.a.day).toMatchObject({ date: day(T0), locked: 'deals' }); t.later(1000); t.move(100); expect(t.box.a.day).toMatchObject({ date: day(T0 + DAY), deals: 0 }); expect(t.box.a.day!.locked).toBeUndefined(); });
it('补算到零点整的那一根，算前一天的', () => { const t = desk({}, { loss: 50 }), end = T0 - 36e5 + DAY; t.order(1, 10, 100, { stop: 90 }); t.later(DAY); t.move(85, { at: end, how: 'late', hi: 100, lo: 85 }); expect(t.box.a.day).toMatchObject({ date: day(T0), locked: 'loss' }); t.move(85); expect(t.box.a.day).toMatchObject({ date: day(T0 + DAY), lost: 0 }); expect(t.box.a.day!.locked).toBeUndefined(); });
it('重置带着限额和今天用掉的，绕不过去', () => { const t = desk({}, { loss: 100, deals: 5 }); t.order(1, 10, 100); t.move(95); const next = paperReset(t.box.a, newPaper('account-9', '手动', T, { start: 500, fee: 0, slip: 0 })); expect(next).toMatchObject({ root: 'account-1', limits: { loss: 100 }, day: { deals: 1, lost: 50, equity: 550 } }); t.box.a = next; t.order(1, 4, 100); t.move(87); expect(t.box.a.day!.locked).toBe('loss'); });
it('挂单不见了却没写明结果，就不让记', () => { const t = desk(); t.order(1, 1, 100, { type: 'limit', price: 90 }); const a = paperCopy(t.box.a), o = a.orders as PaperOrder[]; o.pop(); expect(() => paperNotes(t.box.a.orders, a, { fills: [] }, T)).toThrow('没有写明结果'); });
it('乱下几千次单，每笔成交后的余额都接得上，委托一张不漏', () => {
  let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; for (let round = 0; round < 12; round++) {
    const t = desk({ fee: 0.0005, slip: 0.0002 }, round % 3 ? { deals: 9, loss: 300 } : undefined); let price = 100, sent = 0; for (let i = 0; i < 700 && !t.box.a.halted; i++) {
      const was = price; price = Math.max(1, price * (1 + (rnd() - 0.5) * 0.04)); t.later(6e5); const r = rnd(), side = rnd() < 0.5 ? 1 : -1 as PaperSide, ok = (v: unknown) => { if (typeof v !== 'string') sent++; };
      if (r < 0.15) ok(t.order(side, rnd() * 90, was)); else if (r < 0.25) ok(t.order(side, rnd() * 50, was, { type: 'limit', price: was * (1 - side * rnd() * 0.03) })); else if (r < 0.33) ok(t.order(side, rnd() * 50, was, { type: 'stop', price: was * (1 + side * (0.001 + rnd() * 0.03)) })); else if (r < 0.37 && t.box.a.orders.length) t.step((a, c) => paperCancel(a, a.orders[0]!.id, c));
      t.move(price, { hi: Math.max(was, price), lo: Math.min(was, price) }); expect(t.box.a.positions.length).toBeLessThanOrEqual(1);
    }
    let b = 10_000; for (const f of t.box.fills) { b += (f.open ? 0 : -f.side * (f.price - f.entry!) * f.qty) - f.fee; expect(Math.abs(b - f.balance!)).toBeLessThan(1e-3); } expect(t.box.a.balance).toBe(t.box.fills.at(-1)!.balance);
    expect(t.box.past.filter(p => p.id.startsWith('order-')).length + t.box.a.orders.length).toBe(sent); const ns = [...t.box.past, ...t.box.logs].map(x => x.n).sort((a, b) => a - b); expect(ns).toEqual(ns.map((_, i) => i + 1));
  }
});
it('新的几种请求也查格式', () => { const ok = (act: object) => isPaperRequest({ id: 'request-1', at: T, act }), m = { start: 1000, fee: 0, slip: 0 }, account = 'account-1'; expect(ok({ do: 'open', name: '练习二', ...m })).toBe(true); expect(ok({ do: 'open', name: ' ', ...m })).toBe(false); expect(ok({ do: 'rename', account, name: 'x'.repeat(21) })).toBe(false); expect(ok({ do: 'limits', account, limits: { loss: 5, deals: 2 } })).toBe(true); expect(ok({ do: 'limits', account, limits: {} })).toBe(true); for (const limits of [{ deals: 1.5 }, { loss: -1 }, { other: 1 }, null]) expect(ok({ do: 'limits', account, limits })).toBe(false); expect(ok({ do: 'order', account, symbol: S, side: 1, type: 'stop', qty: 1, price: 5, v: 2 })).toBe(true); });

it('拆股：数量乘、价格除，钱不变；平掉以后还算同一笔，合股也一样', () => {
  for (const ratio of [10, 0.1]) {
    const t = setup(); t.buy(10, 100, { stop: 80, take: 150 }); const was = paperMoney(t.a).equity; expect(paperSplit(t.a, S, ratio)).toBe(true); const p = t.a.positions[0]!; expect(p).toMatchObject({ qty: 10 * ratio, price: 100 / ratio, stop: 80 / ratio, take: 150 / ratio }); expect(paperMoney(t.a).equity).toBeCloseTo(was, 6);
    paperClose(t.a, p.id, undefined, 'hand', { price: 110 / ratio, wait: false, order: 'x' }, { digits: () => 4, fills: t.fills, at: T + 1, how: 'live' }); const [one, ...rest] = paperTrades(t.fills, 'a'); expect(rest).toEqual([]); expect(one!.made).toBeCloseTo(100, 4); expect(one!.qty).toBeCloseTo(10 * ratio, 6); expect(one!.entry).toBeCloseTo(100 / ratio, 6);
  }
  expect(paperSplit(setup().a, S, 2)).toBe(false);
});
it('补算时，下单以前的那一段不算，下单那一段只认最后的价', () => {
  const t = setup(); t.buy(1, 100, { stop: 95 }); const go = (from: number, at: number, lo: number, last: number) => paperMove(t.a, { symbol: S, from, at, first: 100, hi: 100, lo, last, how: 'late' }, { digits: () => 4, fills: t.fills });
  go(T - 100, T - 50, 90, 99); go(T - 10, T + 50, 90, 99); expect(t.a.positions).toHaveLength(1); go(T + 50, T + 100, 90, 99); expect(t.a.positions).toEqual([]);
});
