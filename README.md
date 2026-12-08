# TradingTips – stock tracker

A web app for tracking stocks with charts. It has six sections:

| Tab | What it shows |
|---|---|
| **Top Stocks** | Today's top gainers, top losers, most active (by traded value), and 3-month leaders. There's also a sortable table of every tracked stock. |
| **Recommended** | Stocks scored 0–100. The scoring rules change with the current **market mood** (Bullish / Neutral / Bearish), which comes from the index trend and market breadth. |
| **Swing Trades** | *My swing ideas*: your own buy/sell levels with live status (in buy zone, target hit, stop hit, expired). *Scanner setups*: pullbacks to the 20 EMA, 20-day breakouts on volume, and oversold bounces, each with an entry, stop and target. |
| **My Portfolio** | Your holdings with live price, value, total and daily P&L, trend, and a hold/add signal. Holdings can be exported and imported as JSON. |
| **Long-term List** | Your long-term picks (starts with the ATF Top 60) with 1M/3M/6M returns, distance from the 52-week high, trend, and an accumulate/wait signal. The list is editable. |
| **Funds & ETFs** | Indian mutual fund and ETF NAVs with 1M/3M/1Y/3Y returns and a NAV chart. |

Click any stock to open the chart. It shows candlesticks, SMA 20/50/200, volume, and RSI(14), with range buttons from 3M to 5Y. Your swing levels, or the scanner's entry, stop and target, are drawn as lines on the chart.

The market switch at the top changes between **India (NSE)** and **United States**.

## Run it

You need Node.js 18 or newer.

```bash
npm install
npm start
```

Open http://localhost:3000.

To try the app offline with generated sample data, run `npm run demo`. A yellow banner marks sample data.

## Data

- Stock prices come from Yahoo Finance's public daily chart endpoint. Data is delayed and is cached for 5 minutes.
- Fund NAVs come from [mfapi.in](https://www.mfapi.in/). Each fund is found by name, preferring the *Direct Growth* plan.
- If prices can't be fetched, the app shows the reason instead of numbers. It never shows fake prices unless you start it with `npm run demo`.
- To check the connection, open http://localhost:3000/api/status. The terminal also prints a live-price check when the app starts.

## Customising

- **Stocks scanned per market:** `lib/universe.js`
- **Starting lists** (long-term list, swing ideas, funds): `public/defaults.js`. You can also edit these in the app; the changes are saved in your browser.
- **Scoring and setup rules:** `lib/strategy.js`

NSE symbols end in `.NS` and BSE symbols end in `.BO`. When the India market is selected, `.NS` is added automatically if you leave it out.

## Disclaimer

This app is for education and tracking only. It is not investment advice. Signals are simple rule-based screens on daily data. Do your own research and use stop losses.
