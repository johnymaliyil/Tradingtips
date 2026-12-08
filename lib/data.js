// Market data: daily OHLCV from Yahoo Finance's public chart endpoint and
// mutual-fund NAVs from mfapi.in. Results are cached in memory.
//
// DATA_MODE=live  -> always use real data
// DATA_MODE=demo  -> always use generated sample data (offline / testing)
// DATA_MODE=auto  -> (default) real data, falling back to sample data if the
//                    data source cannot be reached.

const MODE = (process.env.DATA_MODE || 'auto').toLowerCase();
const TTL_MS = 5 * 60 * 1000;
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';

const cache = new Map();
let liveOk = null; // null = unknown, true/false = last probe result
let liveCheckedAt = 0;

async function cached(key, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < TTL_MS) return hit.v;
  const v = await fn();
  cache.set(key, { t: Date.now(), v });
  return v;
}

async function fetchJson(url, timeoutMs = 10000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// ---------- Yahoo Finance ----------

async function yahooChart(symbol, range) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d&includePrePost=false`;
  const json = await fetchJson(url);
  const r = json?.chart?.result?.[0];
  if (!r || !r.timestamp) throw new Error(json?.chart?.error?.description || `No data for ${symbol}`);
  const q = r.indicators.quote[0];
  const bars = [];
  for (let i = 0; i < r.timestamp.length; i++) {
    const o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i];
    if ([o, h, l, c].some((x) => x == null)) continue;
    bars.push({ time: toDate(r.timestamp[i], r.meta.gmtoffset), open: o, high: h, low: l, close: c, volume: q.volume[i] || 0 });
  }
  // de-duplicate dates (Yahoo sometimes repeats today's bar)
  const byDate = new Map();
  for (const b of bars) byDate.set(b.time, b);
  const clean = [...byDate.values()];
  const m = r.meta;
  if (clean.length && m.regularMarketPrice) clean[clean.length - 1].close = m.regularMarketPrice;
  return {
    symbol,
    name: m.longName || m.shortName || symbol,
    currency: m.currency,
    exchange: m.exchangeName,
    bars: clean,
    demo: false,
  };
}

function toDate(ts, gmtoffset = 0) {
  return new Date((ts + gmtoffset) * 1000).toISOString().slice(0, 10);
}

async function isLive() {
  if (MODE === 'live') return true;
  if (MODE === 'demo') return false;
  if (liveOk !== null && Date.now() - liveCheckedAt < 5 * 60 * 1000) return liveOk;
  try {
    await yahooChart('^GSPC', '5d');
    liveOk = true;
  } catch (e) {
    console.warn('[data] Yahoo Finance unreachable, using sample data:', e.message);
    liveOk = false;
  }
  liveCheckedAt = Date.now();
  return liveOk;
}

const RANGE_DAYS = { '1mo': 22, '3mo': 64, '6mo': 127, '1y': 253, '2y': 505, '5y': 1260 };

async function getHistory(symbol, range = '1y') {
  return cached(`h|${symbol}|${range}`, async () => {
    if (await isLive()) return yahooChart(symbol, range);
    return demoHistory(symbol, RANGE_DAYS[range] || 253);
  });
}

// Fetch many symbols with limited concurrency; failures are reported, not thrown.
async function getMany(symbols, range = '1y', concurrency = 8) {
  const results = {};
  const errors = {};
  let idx = 0;
  async function worker() {
    while (idx < symbols.length) {
      const s = symbols[idx++];
      try { results[s] = await getHistory(s, range); } catch (e) { errors[s] = e.message; }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, symbols.length) }, worker));
  return { results, errors };
}

// ---------- Mutual funds (India) via mfapi.in ----------

function scoreFundName(query, name) {
  const words = query.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const n = name.toLowerCase();
  let s = words.filter((w) => n.includes(w)).length * 10;
  if (n.includes('direct')) s += 5;
  if (n.includes('growth')) s += 5;
  if (/idcw|dividend|bonus|segregated/.test(n)) s -= 20;
  if (n.includes('regular')) s -= 3;
  return s;
}

async function getFund(query) {
  return cached(`mf|${query}`, async () => {
    if (!(await isLive())) return demoFund(query);
    // mfapi's search can miss long names, so drop trailing words until something matches.
    let list = [];
    const words = query.split(/\s+/).filter(Boolean);
    for (let n = words.length; n >= 2 && !list.length; n--) {
      const res = await fetchJson(`https://api.mfapi.in/mf/search?q=${encodeURIComponent(words.slice(0, n).join(' '))}`);
      if (Array.isArray(res)) list = res;
    }
    if (!list.length) throw new Error(`No fund found for "${query}"`);
    const best = list
      .map((f) => ({ ...f, score: scoreFundName(query, f.schemeName) }))
      .sort((a, b) => b.score - a.score)[0];
    const nav = await fetchJson(`https://api.mfapi.in/mf/${best.schemeCode}`);
    const points = (nav.data || [])
      .map((d) => {
        const [dd, mm, yyyy] = d.date.split('-');
        return { time: `${yyyy}-${mm}-${dd}`, value: parseFloat(d.nav) };
      })
      .filter((p) => !Number.isNaN(p.value))
      .reverse();
    return { query, schemeCode: best.schemeCode, name: nav.meta?.scheme_name || best.schemeName, category: nav.meta?.scheme_category, points, demo: false };
  });
}

// ---------- Sample data (clearly flagged demo: true) ----------

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed) {
  let s = seed || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1e9) / 1e9; };
}
function businessDays(n) {
  const days = [];
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  while (days.length < n) {
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) days.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return days.reverse();
}

function demoHistory(symbol, n) {
  const total = 505; // generate a fixed 2y path, then slice, so ranges agree
  const rand = rng(hash(symbol));
  const days = businessDays(total);
  let price = 20 + rand() * 2000;
  const drift = (rand() - 0.42) * 0.0025;
  const vol = 0.01 + rand() * 0.02;
  const baseVol = Math.round(1e5 + rand() * 5e6);
  const period = 25 + rand() * 40;
  const bars = days.map((time, i) => {
    const regime = Math.sin(i / period) * 0.0015;
    const r = drift + regime + (rand() + rand() + rand() - 1.5) * vol;
    const open = price * (1 + (rand() - 0.5) * vol * 0.5);
    const close = Math.max(1, open * (1 + r));
    const high = Math.max(open, close) * (1 + rand() * vol * 0.8);
    const low = Math.min(open, close) * (1 - rand() * vol * 0.8);
    price = close;
    return { time, open, high, low, close, volume: Math.round(baseVol * (0.5 + rand() * 1.5 + (Math.abs(r) > vol ? 1 : 0))) };
  });
  return { symbol, name: `${symbol} (sample data)`, currency: symbol.endsWith('.NS') || symbol === '^NSEI' ? 'INR' : 'USD', exchange: 'DEMO', bars: bars.slice(-n), demo: true };
}

function demoFund(query) {
  const h = demoHistory(`MF:${query}`, 505);
  const scale = 100 / h.bars[0].close;
  return { query, schemeCode: null, name: `${query} (sample data)`, category: 'Sample', points: h.bars.map((b) => ({ time: b.time, value: b.close * scale })), demo: true };
}

module.exports = { getHistory, getMany, getFund, isLive };
