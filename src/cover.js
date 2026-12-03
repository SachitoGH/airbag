// Pure cover maths: no network, no DOM. Prices in USD, contracts pay $1 when the price touches the strike.

const ASSETS = { Bitcoin: 'BTC', Ethereum: 'ETH', Solana: 'SOL', XRP: 'XRP', Hyperliquid: 'HYPE', Zcash: 'ZEC', Dogecoin: 'DOGE', BNB: 'BNB' };

/** Keep only the contracts that pay as soon as a price is touched ("What price will Solana hit ..."). */
export function parseTouchContracts(events) {
  const out = [];
  for (const e of events) {
    const title = e.metadata?.title ?? '';
    const symbol = ASSETS[title.match(/^What price will (\w+) hit\b/)?.[1]];
    if (!symbol) continue;
    for (const m of e.markets ?? []) {
      const t = m.title.match(/^([↑↓])\s*\$?([\d,.]+)$/);
      const ask = (m.pricing?.buyYesPriceUsd ?? 0) / 1e6;
      if (!t || m.status !== 'open' || ask <= 0 || ask >= 0.95) continue;
      out.push({
        id: m.marketId, eventId: e.eventId, symbol, title, ask,
        direction: t[1] === '↓' ? 'down' : 'up',
        strike: Number(t[2].replaceAll(',', '')),
        closes: m.closeTime * 1000,
      });
    }
  }
  return out;
}

/** Estimated trading fee per contract: highest near $0.50, as Jupiter describes it. */
export const feePerContract = (p) => 0.07 * p * (1 - p);

/** What the trader loses if the price goes from here to their liquidation price. */
export const lossAtLiquidation = (pos) => pos.size * Math.abs(pos.mark - pos.liquidation);

const sameBet = (pos, c, now) =>
  c.symbol === pos.symbol && c.closes > now && c.direction === (pos.side === 'long' ? 'down' : 'up');

/** Contracts that pay before (or exactly when) this position is liquidated: the cheapest per expiry. */
export function findCover(pos, contracts, now = Date.now()) {
  const inTime = (c) => (pos.side === 'long'
    ? c.strike < pos.mark && c.strike >= pos.liquidation
    : c.strike > pos.mark && c.strike <= pos.liquidation);
  const best = new Map();
  for (const c of contracts) {
    if (!sameBet(pos, c, now) || !inTime(c)) continue;
    if (!best.has(c.closes) || c.ask < best.get(c.closes).ask) best.set(c.closes, c);
  }
  return [...best.values()].sort((a, b) => a.closes - b.closes);
}

/** When nothing pays in time: the nearest later strike, and the margin that moves liquidation behind it. */
export function nearestMiss(pos, contracts, now = Date.now()) {
  const tooLate = (c) => (pos.side === 'long' ? c.strike < pos.liquidation : c.strike > pos.liquidation);
  const gap = (c) => Math.abs(c.strike - pos.liquidation);
  const later = contracts.filter((c) => sameBet(pos, c, now) && tooLate(c));
  if (!later.length) return null;
  later.sort((a, b) => gap(a) - gap(b) || a.ask - b.ask);
  return { contract: later[0], addMargin: pos.size * gap(later[0]) };
}

/** YES offers as [price, amount], cheapest first. A bid for NO at p is an offer of YES at 1 - p. */
export const offersFromBook = (book) => (book.no_dollars ?? [])
  .map(([p, n]) => [1 - Number(p), Number(n)])
  .filter(([p, n]) => p > 0 && p < 1 && n > 0)
  .sort((a, b) => a[0] - b[0]);

/**
 * Buy through the real offers until a touch pays back the whole loss and the cost of cover.
 * Without offers, assumes everything is for sale at the best price. `full` is false if the book runs out.
 */
export function quote(pos, contract, offers = [[contract.ask, Infinity]]) {
  const loss = lossAtLiquidation(pos);
  let contracts = 0, cost = 0;
  for (const [price, amount] of offers) {
    const unit = price + feePerContract(price);
    if (unit >= 0.95) break;
    const take = Math.min(amount, (loss - (contracts - cost)) / (1 - unit));
    contracts += take;
    cost += take * unit;
    if (contracts - cost >= loss - 1e-9) break;
  }
  const net = contracts - cost;
  // The honest alternative: put the same money in as margin instead.
  const shift = (cost / pos.size) * (pos.side === 'long' ? -1 : 1);
  return { loss, contracts, cost, payout: contracts, net, full: net >= loss - 1e-6, marginInstead: Math.max(0, pos.liquidation + shift) };
}
