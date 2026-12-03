// Is there enough for sale at the shown price? Compares the quoted cost with the live order book.
import { loadContracts, loadMark, loadPositions } from '../src/sources.js';
import { findCover, quote } from '../src/cover.js';

const contracts = await loadContracts();
const wallet = process.argv[2];
let positions;
if (wallet) {
  ({ positions } = await loadPositions(wallet, new Set(contracts.map((c) => c.symbol))));
} else {
  const mark = await loadMark('SOL');
  positions = [{ symbol: 'SOL', side: 'long', mark, size: 3000 / mark, liquidation: mark * (1 - 0.95 / 3) }];
}

for (const pos of positions) {
  const covers = findCover(pos, contracts);
  console.log(`${pos.symbol} ${pos.side} $${(pos.size * pos.mark).toFixed(0)}, liquidated at ${pos.liquidation}: ${covers.length} covers`);
  if (wallet) continue;
  for (const c of covers) {
    await new Promise((r) => setTimeout(r, 2500)); // keyless limit: 1 request per 2 s
    const book = await (await fetch(`https://api.jup.ag/prediction/v1/orderbook/${c.id}`)).json();
    // A bid for NO at price p is an offer of YES at 1 - p.
    const offers = (book.no_dollars ?? []).map(([p, n]) => [1 - Number(p), Number(n)]).sort((a, b) => a[0] - b[0]);
    const q = quote(pos, c);
    let got = 0, paid = 0;
    for (const [price, n] of offers) {
      const take = Math.min(n, q.contracts - got);
      got += take;
      paid += take * price;
      if (got >= q.contracts) break;
    }
    console.log(`  ${new Date(c.closes).toISOString().slice(0, 10)} at $${c.strike}: need ${q.contracts.toFixed(0)}, for sale ${got.toFixed(0)}, real cost $${paid.toFixed(0)} before fees, shown $${q.cost.toFixed(0)}`);
  }
}
