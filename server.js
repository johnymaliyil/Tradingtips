const path = require('path');
const express = require('express');
const { MARKETS } = require('./lib/universe');
const { getHistory, getMany, getFund, status, MODE } = require('./lib/data');
const { analyze, marketRegime, recommend, swingSetups, breakoutWatch } = require('./lib/strategy');
const { sma, rsi } = require('./lib/indicators');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, 'public')));
app.get('/vendor/lightweight-charts.js', (req, res) =>
  res.sendFile(path.join(__dirname, 'node_modules/lightweight-charts/dist/lightweight-charts.standalone.production.js')));

const SYMBOL_RE = /^[A-Za-z0-9^.&=\-]{1,25}$/;
const parseSymbols = (str) => [...new Set(String(str || '').split(',').map((s) => s.trim().toUpperCase()).filter((s) => SYMBOL_RE.test(s)))].slice(0, 150);
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => { console.error(e); res.status(500).json({ error: e.message }); });

app.get('/api/markets', (req, res) => {
  res.json(Object.fromEntries(Object.entries(MARKETS).map(([k, m]) => [k, { name: m.name, index: m.index, indexName: m.indexName, currency: m.currency }])));
});

app.get('/api/status', wrap(async (req, res) => res.json(await status())));

// Full market scan: regime, movers, recommendations, swing setups.
app.get('/api/scan', wrap(async (req, res) => {
  const key = String(req.query.market || 'IN').toUpperCase();
  const m = MARKETS[key];
  if (!m) return res.status(400).json({ error: 'Unknown market' });
  const symbols = [...new Set([...m.symbols, ...(m.smallMid || []), ...parseSymbols(req.query.extra)])];
  const [{ results, errors }, indexHist] = await Promise.all([
    getMany(symbols, '1y'),
    getHistory(m.index, '1y').catch(() => null),
  ]);
  const stocks = Object.values(results).map(analyze).filter(Boolean);
  if (!stocks.length) {
    const why = Object.values(errors)[0] || 'unknown error';
    return res.status(503).json({ error: `Could not get live prices from Yahoo Finance (${why}). Check your internet connection, then click Refresh.` });
  }
  const indexA = indexHist ? analyze(indexHist) : null;
  if (indexA) indexA.name = m.indexName;
  const regime = marketRegime(indexA, stocks);
  const byChange = [...stocks].filter((s) => s.changePct != null).sort((a, b) => b.changePct - a.changePct);
  res.json({
    market: key, marketName: m.name, currency: m.currency,
    asOf: new Date().toISOString(),
    demo: stocks.some((s) => s.demo),
    regime,
    movers: {
      gainers: byChange.slice(0, 10),
      losers: byChange.slice(-10).reverse(),
      active: [...stocks].sort((a, b) => b.turnover - a.turnover).slice(0, 10),
      leaders: [...stocks].filter((s) => s.ret3m != null).sort((a, b) => b.ret3m - a.ret3m).slice(0, 10),
    },
    recommendations: recommend(stocks, regime),
    swing: swingSetups(stocks, regime),
    breakoutWatch: breakoutWatch(stocks, regime),
    stocks,
    errors,
  });
}));

// Technical snapshot for any list of symbols (portfolio, watchlists).
app.get('/api/analyze', wrap(async (req, res) => {
  const symbols = parseSymbols(req.query.symbols);
  const { results, errors } = await getMany(symbols, '1y');
  const items = {};
  for (const [s, h] of Object.entries(results)) { const a = analyze(h); if (a) items[s] = a; else errors[s] = 'Not enough history'; }
  res.json({ items, errors });
}));

// Chart data with indicator overlays.
app.get('/api/history/:symbol', wrap(async (req, res) => {
  const symbol = String(req.params.symbol).toUpperCase();
  if (!SYMBOL_RE.test(symbol)) return res.status(400).json({ error: 'Bad symbol' });
  const range = ['3mo', '6mo', '1y', '2y', '5y'].includes(req.query.range) ? req.query.range : '1y';
  // Always fetch at least 2y so the 200-day average exists across the visible range.
  const fetchRange = range === '5y' ? '5y' : '2y';
  const h = await getHistory(symbol, fetchRange);
  const closes = h.bars.map((b) => b.close);
  const series = (arr) => arr.map((v, i) => (v == null ? null : { time: h.bars[i].time, value: v })).filter(Boolean);
  const visible = { '3mo': 64, '6mo': 127, '1y': 253, '2y': 505, '5y': 1260 }[range];
  const from = h.bars[Math.max(0, h.bars.length - visible)]?.time;
  const cut = (arr) => arr.filter((p) => p.time >= from);
  res.json({
    symbol, name: h.name, currency: h.currency, demo: h.demo,
    bars: cut(h.bars),
    sma20: cut(series(sma(closes, 20))),
    sma50: cut(series(sma(closes, 50))),
    sma200: cut(series(sma(closes, 200))),
    rsi: cut(series(rsi(closes, 14))),
  });
}));

// Mutual fund NAV history (India).
app.get('/api/fund', wrap(async (req, res) => {
  const q = String(req.query.q || '').slice(0, 120).trim();
  if (!q) return res.status(400).json({ error: 'Missing fund name' });
  const f = await getFund(q);
  const pts = f.points;
  const lastP = pts[pts.length - 1];
  const back = (days) => {
    if (!lastP) return null;
    const t = new Date(lastP.time); t.setDate(t.getDate() - days);
    const iso = t.toISOString().slice(0, 10);
    const p = [...pts].reverse().find((x) => x.time <= iso);
    return p ? Math.round(((lastP.value - p.value) / p.value) * 10000) / 100 : null;
  };
  res.json({ ...f, nav: lastP?.value, navDate: lastP?.time, ret1m: back(30), ret3m: back(91), ret1y: back(365), ret3y: back(1095), points: pts.slice(-1300) });
}));

app.listen(PORT, async () => {
  console.log(`TradingTips running at http://localhost:${PORT}  (data: ${MODE})`);
  const s = await status();
  if (s.ok) console.log(s.sample ? `Live prices OK – e.g. YESBANK = ${s.sample.price}` : s.note);
  else console.log(`WARNING: cannot get live prices: ${s.error}`);
});
