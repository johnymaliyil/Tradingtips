// Rule-based analysis: per-stock technical snapshot, market regime, regime-aware
// recommendation scores and swing-trade setups. These are screening rules, not
// financial advice.

const { sma, ema, rsi, atr, pctChange } = require('./indicators');

const last = (a) => a[a.length - 1];
const round = (x, d = 2) => (x == null || Number.isNaN(x) ? null : Math.round(x * 10 ** d) / 10 ** d);

function analyze(hist) {
  const bars = hist.bars;
  if (!bars || bars.length < 30) return null;
  const closes = bars.map((b) => b.close);
  const vols = bars.map((b) => b.volume);
  const n = bars.length;
  const s20 = sma(closes, 20), s50 = sma(closes, 50), s200 = sma(closes, 200);
  const e20 = ema(closes, 20);
  const r = rsi(closes, 14);
  const a = atr(bars, 14);
  const v20 = sma(vols, 20);
  const close = closes[n - 1];
  const prev = closes[n - 2];
  const prior20High = Math.max(...bars.slice(-21, -1).map((b) => b.high));
  const high52 = Math.max(...bars.slice(-252).map((b) => b.high));
  const low52 = Math.min(...bars.slice(-252).map((b) => b.low));
  const low5 = Math.min(...bars.slice(-5).map((b) => b.low));
  const ago = (k) => (n > k ? closes[n - 1 - k] : null);
  // Base / consolidation measures for "about to break out" detection
  const last15 = bars.slice(-15);
  const baseHigh = Math.max(...bars.slice(-30).map((b) => b.high));
  const baseLow15 = Math.min(...last15.map((b) => b.low));
  const range15Pct = ((Math.max(...last15.map((b) => b.high)) - baseLow15) / close) * 100;
  const avg = (arr) => arr.reduce((x, y) => x + y, 0) / (arr.length || 1);
  const volDryUp = avg(vols.slice(-10)) / (avg(vols.slice(-50)) || 1);
  const atrThen = a[n - 31];

  return {
    symbol: hist.symbol,
    name: hist.name,
    currency: hist.currency,
    demo: hist.demo,
    date: last(bars).time,
    close: round(close),
    prevClose: round(prev),
    change: round(close - prev),
    changePct: round(pctChange(prev, close)),
    ret1w: round(pctChange(ago(5), close)),
    ret1m: round(pctChange(ago(21), close)),
    ret3m: round(pctChange(ago(63), close)),
    ret6m: round(pctChange(ago(126), close)),
    volume: last(vols),
    volRatio: round(v20[n - 2] ? last(vols) / v20[n - 2] : null),
    turnover: last(vols) * close,
    sma20: round(last(s20)), sma50: round(last(s50)), sma200: round(last(s200)), ema20: round(last(e20)),
    rsi: round(last(r), 1),
    rsiPrev: round(r[n - 2], 1),
    atr: round(last(a)),
    atrPct: round(last(a) != null ? (last(a) / close) * 100 : null),
    prior20High: round(prior20High),
    baseHigh: round(baseHigh), baseLow15: round(baseLow15), range15Pct: round(range15Pct, 1),
    volDryUp: round(volDryUp), atrContraction: round(atrThen ? last(a) / atrThen : null),
    high52: round(high52), low52: round(low52), low5: round(low5),
    offHighPct: round(pctChange(high52, close)),
    trend: trendLabel(close, last(s50), last(s200)),
  };
}

function trendLabel(c, s50, s200) {
  if (s50 == null) return 'n/a';
  if (s200 == null) return c > s50 ? 'Up' : 'Down';
  if (c > s50 && s50 > s200) return 'Strong up';
  if (c > s200 && c <= s50) return 'Pullback';
  if (c < s50 && s50 < s200) return 'Down';
  if (c > s50 && s50 <= s200) return 'Recovering';
  return 'Weak';
}

// Market regime from the index trend plus breadth (% of universe above its 50-day average).
function marketRegime(indexAnalysis, stocks) {
  const withS50 = stocks.filter((s) => s.sma50 != null);
  const breadth = withS50.length ? (withS50.filter((s) => s.close > s.sma50).length / withS50.length) * 100 : 50;
  const i = indexAnalysis;
  let score = 0;
  const notes = [];
  if (i) {
    if (i.sma50 && i.close > i.sma50) { score++; notes.push(`Index above its 50-day average`); } else { score--; notes.push(`Index below its 50-day average`); }
    if (i.sma200) { if (i.close > i.sma200) { score++; notes.push('Index above its 200-day average'); } else { score--; notes.push('Index below its 200-day average'); } }
    if (i.ret1m != null) notes.push(`Index 1-month change ${i.ret1m > 0 ? '+' : ''}${i.ret1m}%`);
  }
  if (breadth >= 60) score++; else if (breadth <= 40) score--;
  notes.push(`${Math.round(breadth)}% of tracked stocks above their 50-day average`);
  const label = score >= 2 ? 'Bullish' : score <= -2 ? 'Bearish' : 'Neutral';
  const guidance = {
    Bullish: 'Uptrend: favour momentum leaders near highs and pullbacks to rising averages.',
    Neutral: 'Mixed market: favour relative strength, smaller position sizes, tighter stops.',
    Bearish: 'Downtrend: favour defensive, low-volatility stocks holding above the 200-day average; keep cash.',
  }[label];
  return { label, score, breadth: round(breadth, 0), notes, guidance, index: i };
}

// 0-100 score whose weights change with the market regime.
function recommend(stocks, regime, limit = 12) {
  const idx3m = regime.index?.ret3m ?? 0;
  const scored = stocks.map((s) => {
    const reasons = [];
    let sc = 0;
    const rs = s.ret3m != null ? s.ret3m - idx3m : 0;
    const upTrend = s.sma50 && s.sma200 && s.close > s.sma50 && s.sma50 > s.sma200;
    const above200 = s.sma200 ? s.close > s.sma200 : s.sma50 && s.close > s.sma50;

    if (regime.label === 'Bullish') {
      if (upTrend) { sc += 30; reasons.push('Price above rising 50 & 200-day averages'); }
      sc += clamp(rs, -10, 25); if (rs > 5) reasons.push(`Beating index by ${round(rs, 1)}% over 3 months`);
      if (s.rsi >= 50 && s.rsi <= 70) { sc += 15; reasons.push(`Healthy momentum (RSI ${s.rsi})`); }
      if (s.rsi > 75) { sc -= 10; reasons.push(`Overbought (RSI ${s.rsi}) – wait for a dip`); }
      if (s.offHighPct != null && s.offHighPct > -10) { sc += 15; reasons.push('Within 10% of 52-week high'); }
      if (s.volRatio > 1.2) { sc += 5; reasons.push('Above-average volume'); }
    } else if (regime.label === 'Bearish') {
      if (above200) { sc += 25; reasons.push('Holding above 200-day average'); }
      sc += clamp(rs, -10, 25); if (rs > 5) reasons.push(`Outperforming a weak index by ${round(rs, 1)}%`);
      if (s.atrPct != null && s.atrPct < 2) { sc += 20; reasons.push('Low volatility'); }
      if (s.rsi >= 40 && s.rsi <= 60) { sc += 15; reasons.push(`Stable momentum (RSI ${s.rsi})`); }
      if (s.offHighPct != null && s.offHighPct > -15) { sc += 10; reasons.push('Small drawdown from high'); }
    } else {
      if (upTrend) { sc += 20; reasons.push('Primary uptrend intact'); } else if (above200) { sc += 10; reasons.push('Above 200-day average'); }
      sc += clamp(rs, -10, 25); if (rs > 5) reasons.push(`Relative strength +${round(rs, 1)}% vs index`);
      if (s.rsi >= 45 && s.rsi <= 65) { sc += 15; reasons.push(`Balanced momentum (RSI ${s.rsi})`); }
      if (s.atrPct != null && s.atrPct < 2.5) { sc += 10; reasons.push('Moderate volatility'); }
      if (s.offHighPct != null && s.offHighPct > -12) { sc += 10; reasons.push('Near 52-week high'); }
    }
    return { ...s, score: clamp(Math.round(sc + 25), 0, 100), relStrength: round(rs, 1), reasons };
  });
  return scored.filter((s) => s.score >= 50).sort((a, b) => b.score - a.score).slice(0, limit);
}

// Swing setups (holding period: days to a few weeks).
function swingSetups(stocks, regime) {
  const out = [];
  for (const s of stocks) {
    if (!s.atr || !s.sma50) continue;
    const upTrend = s.close > s.sma50 && (!s.sma200 || s.sma50 > s.sma200);

    // 1. Pullback to the 20-day EMA inside an uptrend
    if (upTrend && s.ema20 && Math.abs(s.close - s.ema20) / s.ema20 < 0.03 && s.rsi >= 38 && s.rsi <= 58) {
      const stop = Math.min(s.low5, s.ema20 - s.atr);
      out.push(plan(s, 'Pullback to 20 EMA', stop, 2, ['Uptrend: price above 50 & 200-day averages', `Price within 3% of 20-day EMA`, `RSI cooled to ${s.rsi}`]));
    }
    // 2. Breakout above the prior 20-day high on volume
    if (s.close > s.prior20High && s.volRatio >= 1.4 && s.close > s.sma50) {
      const stop = Math.max(s.prior20High - s.atr * 0.5, s.close - s.atr * 2);
      out.push(plan(s, 'Breakout (20-day high)', stop, 2, [`Closed above 20-day high ${s.prior20High}`, `Volume ${s.volRatio}× its 20-day average`]));
    }
    // 3. Oversold bounce in a long-term uptrend
    if (s.sma200 && s.close > s.sma200 && s.rsiPrev != null && s.rsiPrev < 35 && s.rsi > s.rsiPrev) {
      const stop = s.low5 - s.atr * 0.5;
      const target = Math.max(s.sma20 || 0, s.close + (s.close - stop) * 1.5);
      out.push(plan(s, 'Oversold bounce', stop, null, ['Above 200-day average', `RSI turning up from ${s.rsiPrev}`], target));
    }
  }
  const regimePenalty = regime.label === 'Bearish' ? 15 : regime.label === 'Neutral' ? 5 : 0;
  const valid = out.filter(Boolean);
  for (const p of valid) p.quality = clamp(Math.round(p.quality - regimePenalty), 0, 100);
  return valid.sort((a, b) => b.quality - a.quality);
}

// Stocks in a quality uptrend, coiling in a tight range just under resistance
// (volatility contraction + volume drying up): candidates to break out soon.
function breakoutWatch(stocks, regime) {
  const idx6m = regime.index?.ret6m ?? 0;
  const out = [];
  for (const s of stocks) {
    if (!s.sma50 || !s.sma200 || !s.atr || !s.baseHigh) continue;
    const reasons = [];
    const uptrend = s.close > s.sma50 && s.sma50 > s.sma200;
    const distPct = ((s.baseHigh - s.close) / s.close) * 100;
    if (!uptrend || distPct < 0 || distPct > 6) continue; // must be just below the pivot
    if (s.range15Pct > Math.max(12, s.atrPct * 6)) continue; // must be a tight base
    if (s.rsi < 48 || s.rsi > 70) continue;
    let sc = 40;
    reasons.push('Uptrend: above rising 50 & 200-day averages');
    reasons.push(`${round(distPct, 1)}% below pivot ${s.baseHigh} (30-day high)`);
    reasons.push(`Tight 3-week range: ${s.range15Pct}%`);
    if (s.atrContraction != null && s.atrContraction < 0.85) { sc += 15; reasons.push('Volatility contracting'); }
    if (s.volDryUp < 0.85) { sc += 15; reasons.push('Volume drying up in the base'); }
    const rs = (s.ret6m ?? 0) - idx6m;
    if (rs > 10) { sc += 15; reasons.push(`Strong relative strength (+${round(rs, 0)}% vs index, 6M)`); }
    if (s.offHighPct > -8) { sc += 10; reasons.push('Near 52-week high'); }
    if (distPct < 3) sc += 5;
    if (regime.label === 'Bearish') sc -= 15;
    const trigger = s.baseHigh * 1.002;
    const stop = Math.max(s.baseLow15, trigger - s.atr * 2.5);
    out.push({
      symbol: s.symbol, name: s.name, close: s.close, changePct: s.changePct, pivot: round(trigger), distPct: round(distPct, 1),
      stop: round(stop), target: round(trigger + (trigger - stop) * 2), riskPct: round(((trigger - stop) / trigger) * 100, 1),
      range15Pct: s.range15Pct, rsi: s.rsi, score: clamp(sc, 0, 100), reasons,
    });
  }
  return out.sort((a, b) => b.score - a.score);
}

function plan(s, setup, stop, rr, reasons, targetOverride) {
  const entry = s.close;
  const risk = entry - stop;
  if (!(risk > 0)) return null;
  const target = targetOverride ?? entry + risk * rr;
  const reward = round((target - entry) / risk, 2);
  let quality = 50 + Math.min(20, (reward - 1) * 10);
  if (s.volRatio > 1.5) quality += 10;
  if (s.atrPct > 4) quality -= 10;
  if (s.ret3m > 0) quality += 10;
  return {
    symbol: s.symbol, name: s.name, setup, entry: round(entry), stop: round(stop), target: round(target),
    riskPct: round((risk / entry) * 100), rewardRisk: reward, rsi: s.rsi, changePct: s.changePct, quality, reasons,
  };
}

function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }

module.exports = { analyze, marketRegime, recommend, swingSetups, breakoutWatch };
