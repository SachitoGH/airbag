# Airbag

**Get paid before your leveraged position is liquidated.**

Airbag reads a [Phoenix](https://phoenix.trade) perps position and finds the Jupiter prediction contract that pays $1 as soon as the price touches a level *before* your liquidation. It works out how many contracts cover the loss, using what is really for sale.

Example, 3 December 2026: for a $3,000 SOL long at 3x, about $78 covered a $950 loss until 7 December.

## Why it's different from a stop loss or more margin

- A stop loss closes you out on a short dip. With Airbag you get paid on the dip and can keep the position.
- The same money added as margin barely moves your liquidation price. Airbag shows both, so you can choose.

## How it works

1. Paste a wallet address, or type your position.
2. Airbag keeps only "touch" contracts whose level sits between the current price and your liquidation price.
3. It prices each one from the live order book and shows the cost for each end date.
4. You open the contract on Jupiter and buy it yourself. Airbag never holds money or keys.

## Run it

No build step, server or API key.

```
npm start      # then open http://localhost:8123
npm test
npm run live   # what cover costs right now
```

## Limits

- Contracts settle on Binance prices, while Phoenix uses its own mark price, so a payout can differ from your liquidation.
- A typed position uses an estimated liquidation price. A wallet uses Phoenix's own.
- Fees are estimates. Cover suits roughly 2x to 5x leverage; at 10x there is often none, and Airbag says so.
- Prediction markets are restricted in some countries. Check yours before buying.

Built during the Solana "Perps and Prediction Markets" hackathon, December 2026, with AI-written code. MIT licence.
