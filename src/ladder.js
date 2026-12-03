// The price ladder: where you are, where the airbag opens, where you would be liquidated.
export const usd = (n) => '$' + n.toLocaleString('en-US', { maximumFractionDigits: n < 10 ? 3 : n < 1000 ? 2 : 0 });

const W = 420, H = 560, X = 70, PAD = 60;

const marker = (y) => `<g transform="translate(${X} ${y})"><circle r="15" class="q1" stroke-width="2"/><path d="M0 0V-15A15 15 0 0 1 15 0ZM0 0V15A15 15 0 0 1-15 0Z" class="q2"/></g>`;

export function drawLadder(pos, contract) {
  const stops = [pos.mark, pos.liquidation, ...(contract ? [contract.strike] : [])];
  const hi = Math.max(...stops), lo = Math.min(...stops);
  const y = (p) => PAD + ((hi - p) / (hi - lo)) * (H - 2 * PAD);
  const yMark = y(pos.mark), yLiq = y(pos.liquidation);
  // Keep the two labels readable when the strike sits almost on the liquidation price.
  const away = Math.sign(yMark - yLiq);
  let yBag = contract ? y(contract.strike) : null;
  if (contract && Math.abs(yBag - yLiq) < 96) yBag = yLiq + away * 96;

  const bag = contract ? `
    <g class="bag">
      <rect x="${X}" y="${yBag - 52}" width="318" height="104" rx="52" fill="var(--cushion)" stroke="var(--ink)" stroke-width="2"/>
      <path d="M${X + 22} ${yBag - 22} q 14 22 0 44 M${X + 296} ${yBag - 14} q -14 16 0 30" fill="none" stroke="var(--steel)" stroke-width="1.500"/>
    </g>
    <text x="${X + 56}" y="${yBag - 4}">Airbag opens at ${usd(contract.strike)}</text>
    <text x="${X + 56}" y="${yBag + 17}" class="sub">Your contracts pay out</text>` : '';

  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${pos.symbol} is at ${usd(pos.mark)}. ${contract ? `Cover pays at ${usd(contract.strike)}. ` : ''}Liquidation at ${usd(pos.liquidation)}.">
    <line x1="${X}" x2="${X}" y1="${yMark}" y2="${yLiq}" stroke="var(--ink)" stroke-width="4"/>
    ${bag}${marker(yMark)}
    <text x="${X + 30}" y="${yMark - 3}">${pos.symbol} now ${usd(pos.mark)}</text>
    <text x="${X + 30}" y="${yMark + 17}" class="sub">${pos.side === 'long' ? 'Long' : 'Short'} ${usd(pos.size * pos.mark)}</text>
    <rect x="${X - 34}" y="${yLiq - 5}" width="68" height="10" class="belt"/>
    <text x="${X + 46}" y="${yLiq - 1}" class="belt">Liquidated at ${usd(pos.liquidation)}</text>
    <text x="${X + 46}" y="${yLiq + 19}" class="sub">You lose ${usd(pos.size * Math.abs(pos.mark - pos.liquidation))}</text>
  </svg>`;
}
