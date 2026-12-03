import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTouchContracts, findCover, nearestMiss, quote } from '../src/cover.js';

const C = (strike, ask, direction = 'down', closes = 2e12) => ({ id: `${strike}`, symbol: 'SOL', direction, strike, ask, closes });
const long = { symbol: 'SOL', side: 'long', size: 10, mark: 70, liquidation: 57 };

test('keeps touch contracts, drops "above on date" ones', () => {
  const m = (title) => ({ marketId: 'x', title, status: 'open', closeTime: 2e9, pricing: { buyYesPriceUsd: 200000 } });
  const r = parseTouchContracts([
    { eventId: 'a', metadata: { title: 'What price will Solana hit in December?' }, markets: [m('↓ 60'), m('↑ 1,000')] },
    { eventId: 'b', metadata: { title: 'Solana above ___ on December 5?' }, markets: [m('60')] },
  ]);
  assert.deepEqual(r.map((c) => [c.direction, c.strike]), [['down', 60], ['up', 1000]]);
});

test('a long is covered only by strikes between liquidation and the price', () => {
  const found = findCover(long, [C(50, 0.1), C(60, 0.2), C(65, 0.4), C(80, 0.1, 'up')]);
  assert.deepEqual(found.map((c) => c.strike), [60]);
});

test('a short uses the upward contracts', () => {
  const short = { ...long, side: 'short', liquidation: 82 };
  const found = findCover(short, [C(80, 0.1, 'up'), C(90, 0.05, 'up'), C(60, 0.2)]);
  assert.deepEqual(found.map((c) => c.strike), [80]);
});

test('says how much margin makes cover possible', () => {
  const tight = { ...long, liquidation: 63 };
  assert.equal(findCover(tight, [C(60, 0.2)]).length, 0);
  assert.equal(nearestMiss(tight, [C(60, 0.2)]).addMargin, 30);
});

test('pays more when the cheap offers run out, and says when the book is too thin', () => {
  const thin = quote(long, C(60, 0.2), [[0.2, 50], [0.4, 1000]]);
  assert.ok(thin.full && thin.cost > quote(long, C(60, 0.2)).cost);
  assert.ok(Math.abs(thin.net - thin.loss) < 1e-9);
  assert.equal(quote(long, C(60, 0.2), [[0.2, 50]]).full, false);
});

test('a touch returns the whole loss after the cost of cover', () => {
  const q = quote(long, C(60, 0.2));
  assert.equal(q.loss, 130);
  assert.ok(Math.abs(q.net - q.loss) < 1e-9);
  assert.ok(q.marginInstead < long.liquidation);
});
