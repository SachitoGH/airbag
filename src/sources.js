// Public, read-only data. No keys.
import { offersFromBook, parseTouchContracts } from './cover.js';

const PHOENIX = 'https://perp-api.phoenix.trade/v1';
const JUPITER = 'https://api.jup.ag/prediction/v1';

async function get(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return r.json();
}

export async function loadContracts() {
  const d = await get(`${JUPITER}/events?limit=50&category=crypto&includeMarkets=true`);
  return parseTouchContracts(d.data);
}

// Keyless access allows one request every 2 seconds, so order books load one at a time.
let queue = Promise.resolve();
const books = new Map();
export function loadOffers(id) {
  if (!books.has(id)) {
    const job = queue.then(() => get(`${JUPITER}/orderbook/${id}`)).then(offersFromBook);
    queue = job.catch(() => books.delete(id)).then(() => new Promise((r) => setTimeout(r, 2100)));
    books.set(id, job);
    setTimeout(() => books.delete(id), 60_000);
  }
  return books.get(id);
}

export async function loadMark(symbol) {
  const d = await get(`${PHOENIX}/market/${symbol}/mark-price`);
  return d.markPrice.price;
}

/** A wallet's open positions that can be liquidated: those on `symbols` with live prices, and the names of the others. */
export async function loadPositions(wallet, symbols) {
  const d = await get(`${PHOENIX}/trader/state/${encodeURIComponent(wallet)}`);
  const found = [];
  for (const sub of d.snapshot.subaccounts) {
    for (const [symbol, m] of Object.entries(sub.margin?.positions ?? {})) {
      const liquidation = Number(m.liquidationPrice.ui);
      const value = Number(m.positionValue.ui);
      if (liquidation > 0 && value) found.push({ symbol, side: value > 0 ? 'long' : 'short', value: Math.abs(value), liquidation });
    }
  }
  const marks = {}, positions = [];
  for (const p of found.filter((f) => symbols.has(f.symbol))) {
    const mark = (marks[p.symbol] ??= await loadMark(p.symbol));
    positions.push({ ...p, mark, size: p.value / mark });
  }
  return { positions, others: found.filter((f) => !symbols.has(f.symbol)).map((f) => f.symbol) };
}
