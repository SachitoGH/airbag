// Prints what cover costs right now for typical positions, with live prices.
import { loadContracts, loadMark } from '../src/sources.js';
import { findCover, nearestMiss, quote } from '../src/cover.js';

const contracts = await loadContracts();
console.log(contracts.length, 'touch contracts:', [...new Set(contracts.map((c) => c.symbol))].join(' '));
for (const symbol of ['SOL', 'BTC', 'ETH']) {
  const mark = await loadMark(symbol);
  for (const leverage of [2, 3, 5, 10]) {
    const pos = { symbol, side: 'long', mark, size: (1000 * leverage) / mark, liquidation: mark * (1 - 0.95 / leverage) };
    const covers = findCover(pos, contracts).map((c) => {
      const q = quote(pos, c);
      return `${new Date(c.closes).toISOString().slice(5, 10)} at $${c.strike}: $${q.cost.toFixed(0)} for $${q.loss.toFixed(0)}`;
    });
    const miss = covers.length ? null : nearestMiss(pos, contracts);
    const none = miss ? `none, add $${miss.addMargin.toFixed(0)} margin to use $${miss.contract.strike}` : 'none';
    console.log(`${symbol} ${leverage}x, liquidated at ${pos.liquidation.toFixed(0)} | ${covers.join(' ; ') || none}`);
  }
}
