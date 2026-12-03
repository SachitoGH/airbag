import { findCover, nearestMiss, quote } from './cover.js';
import { loadContracts, loadMark, loadOffers, loadPositions } from './sources.js';
import { drawLadder, usd } from './ladder.js';

const $ = (s) => document.querySelector(s);
const dollars = (n) => '$' + Math.round(n).toLocaleString('en-US');
const day = (t) => new Date(t).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const MIN_ORDER = 5;

let contracts = [];
let current = null;
let chosen = null;
const marks = {};

const markOf = async (symbol) => (marks[symbol] ??= await loadMark(symbol));

/** A position typed by hand: liquidation is an estimate, a wallet gives the exact one. */
async function typedPosition() {
  const f = new FormData($('#position'));
  const leverage = Math.min(25, Math.max(1.5, Number(f.get('leverage')) || 3));
  const margin = Math.max(10, Number(f.get('margin')) || 1000);
  const symbol = f.get('symbol'), side = f.get('side'), mark = await markOf(symbol);
  return { symbol, side, mark, size: (margin * leverage) / mark, liquidation: mark * (1 + (side === 'long' ? -1 : 1) * (0.95 / leverage)) };
}

const offers = {};
const asked = new Set();

/** Fetch the real order books behind the shown covers, the selected one first. */
function askForOffers(covers) {
  for (const c of [...covers].sort((a, b) => (b.id === chosen) - (a.id === chosen))) {
    if (asked.has(c.id)) continue;
    asked.add(c.id);
    loadOffers(c.id).then((o) => { offers[c.id] = o; render(); }, () => asked.delete(c.id));
  }
}

const costLabel = (c) => {
  if (!offers[c.id]) return 'checking';
  const q = quote(current, c, offers[c.id]);
  return q.full ? dollars(q.cost) : 'not enough for sale';
};

function render() {
  const covers = findCover(current, contracts).filter((c) => {
    const q = quote(current, c, offers[c.id]);
    return q.cost < q.loss && q.cost >= MIN_ORDER;
  });
  if (!covers.some((c) => c.id === chosen)) chosen = (covers[1] ?? covers[0])?.id;
  const pick = covers.find((c) => c.id === chosen);
  $('#ladder').innerHTML = drawLadder(current, pick);
  askForOffers(covers);

  if (!pick) {
    const fits = findCover(current, contracts);
    if (fits.length && fits.every((c) => quote(current, c, offers[c.id]).cost < MIN_ORDER)) {
      $('#result').innerHTML = `<p class="answer">This position is too small to cover.</p><p class="quiet">Cover would cost less than $${MIN_ORDER}, the smallest order Jupiter accepts.</p>`;
      return;
    }
    const miss = nearestMiss(current, contracts);
    $('#result').innerHTML = `<p class="answer">No worthwhile cover for this position right now.</p><p class="quiet">${miss
      ? `The nearest contract pays at ${usd(miss.contract.strike)}, after your liquidation. Adding about ${dollars(miss.addMargin)} of margin would move your liquidation behind it.`
      : 'Lower leverage gives the price more room and makes cover cheaper.'}</p>`;
    return;
  }
  const q = quote(current, pick, offers[pick.id]), { cost } = q;
  const answer = !offers[pick.id] ? 'Checking what is for sale right now.'
    : `Pay ${dollars(cost)}. If ${current.symbol} touches ${usd(pick.strike)} by ${day(pick.closes)}, you receive ${dollars(q.payout)}.${q.full ? '' : ` That covers ${dollars(q.net)} of your ${dollars(q.loss)} loss: no more is for sale.`}`;
  $('#result').innerHTML = `
    <p class="answer">${answer}</p>
    <fieldset class="terms"><legend>Covered until</legend>${covers.map((c) => `
      <label><input type="radio" name="term" value="${c.id}" ${c.id === chosen ? 'checked' : ''}><span>${day(c.closes)}, opens at ${usd(c.strike)}</span><b>${costLabel(c)}</b></label>`).join('')}
    </fieldset>
    <a class="buy" href="https://jup.ag/prediction/${encodeURIComponent(pick.eventId)}" target="_blank" rel="noopener">Open this contract on Jupiter</a>
    <p class="quiet">Adding the same ${dollars(cost)} as margin would only move your liquidation from ${usd(current.liquidation)} to ${usd(q.marginInstead)}.</p>`;
}

async function update() {
  try {
    current = await typedPosition();
    render();
  } catch (e) {
    $('#result').innerHTML = `<p class="answer">Live prices didn't load.</p><p class="quiet">${e.message}. Reload the page in a few seconds.</p>`;
  }
}

$('#position').addEventListener('input', () => { $('#loaded').hidden = true; update(); });
$('#position').addEventListener('submit', (e) => e.preventDefault());
$('#result').addEventListener('change', (e) => { chosen = e.target.value; render(); });

$('#wallet').addEventListener('submit', async (e) => {
  e.preventDefault();
  const box = $('#loaded');
  box.hidden = false;
  box.textContent = 'Reading positions';
  try {
    const known = new Set(contracts.map((c) => c.symbol));
    const { positions: list, others } = await loadPositions($('#address').value.trim(), known);
    list.sort((a, b) => b.value - a.value);
    if (!list.length) {
      box.textContent = others.length ? `No cover exists yet for ${others.slice(0, 5).join(', ')}.` : 'This wallet has no Phoenix position that can be liquidated. Describe one above instead.';
      return;
    }
    box.innerHTML = list.map((p, i) => `<button type="button" data-i="${i}">${p.symbol} ${p.side} ${dollars(p.value)}</button>`).join('');
    const show = (i) => {
      current = list[i];
      box.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.i === String(i)));
      render();
    };
    box.onclick = (ev) => ev.target.dataset.i && show(Number(ev.target.dataset.i));
    show(0);
  } catch (err) {
    box.textContent = /answered 4(00|04|22)/.test(err.message)
      ? 'That address could not be read. Check that it is a Solana wallet address.'
      : 'Phoenix is busy. Try again in a few seconds.';
  }
});

try {
  contracts = await loadContracts();
  const order = ['SOL', 'BTC', 'ETH'];
  const symbols = [...new Set([...order, ...contracts.map((c) => c.symbol)])].filter((s) => contracts.some((c) => c.symbol === s));
  $('#position').elements.symbol.innerHTML = symbols.map((s) => `<option>${s}</option>`).join('');
  await update();
} catch (e) {
  $('#result').innerHTML = `<p class="answer">Live prices didn't load.</p><p class="quiet">${e.message}. Reload the page in a few seconds.</p>`;
}
