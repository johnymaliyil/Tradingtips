// Market data: daily OHLCV from Yahoo Finance's public chart endpoint and
// mutual-fund NAVs from mfapi.in. Results are cached in memory.
//
// DATA_MODE=live  -> (default) real data only; errors are shown, never fake prices
// DATA_MODE=demo  -> generated sample data (offline / testing: `npm run demo`)
// DATA_MODE=auto  -> real data, falling back to sample data if unreachable

const MODE = process.argv.includes('--demo') ? 'demo' : (process.env.DATA_MODE || 'live').toLowerCase();
const TTL_MS = 5 * 60 * 1000;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const cache = new Map();
let liveOk = null; // null = unknown, true/false = last probe result
let liveCheckedAt = 0;
let lastError = null;

async function cached(key, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < TTL_MS) return hit.v;
  const v = await fn();
  cache.set(key, { t: Date.now(), v });
  return v;
}

async function fetchRaw(url, headers = {}, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json,text/plain,*/*', 'Accept-Language': 'en-US,en;q=0.9', ...headers }, signal: ctrl.signal, redirect: 'follow' });
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? `Timed out contacting ${new URL(url).host}` : `Cannot reach ${new URL(url).host}: ${e.cause?.code || e.message}`);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson(url, headers) {
  const res = await fetchRaw(url, headers);
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  return res.json();
}

// ---------- Yahoo Finance ----------

// Yahoo sometimes refuses plain requests (401/403/429). In that case get a
// session cookie + "crumb" the way a browser does, and retry on both hosts.
let yahooAuth = null; // { cookie, crumb }

async function getYahooAuth() {
  const res = await fetchRaw('https://fc.yahoo.com/', { Accept: 'text/html' });
  const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [res.headers.get('set-cookie')].filter(Boolean);
  const cookie = setCookies.map((c) => c.split(';')[0]).join('; ');
  if (!cookie) throw new Error('Yahoo did not return a session cookie');
  const cr = await fetchRaw('https://query1.finance.yahoo.com/v1/test/getcrumb', { Cookie: cookie, Accept: 'text/plain' });
  const crumb = (await cr.text()).trim();
  if (!cr.ok || !crumb || crumb.includes('<')) throw new Error(`Yahoo crumb request failed (HTTP ${cr.status})`);
  return { cookie, crumb };
}

async function yahooJson(path) {
  const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    const host = hosts[attempt % 2];
    const auth = attempt > 0 || yahooAuth ? (yahooAuth ||= await getYahooAuth().catch((e) => { lastErr = e; return null; })) : null;
    const url = `https://${host}${path}${auth ? `&crumb=${encodeURIComponent(auth.crumb)}` : ''}`;
    const res = await fetchRaw(url, auth ? { Cookie: auth.cookie } : {});
    if (res.ok) return res.json();
    if (res.status === 404) {
      const j = await res.json().catch(() => null);
      throw new Error(j?.chart?.error?.description || 'Symbol not found');
    }
    lastErr = new Error(`HTTP ${res.status} from ${host}`);
    if ([401, 403, 429].includes(res.status)) { yahooAuth = null; if (attempt === 0) continue; await new Promise((r) => setTimeout(r, 800)); }
  }
  throw lastErr;
}

async function yahooChart(symbol, range) {
  const json = await yahooJson(`/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d&includePrePost=false`);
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
    await yahooChart('^NSEI', '5d');
    liveOk = true;
  } catch (e) {
    console.warn('[data] Yahoo Finance unreachable, using sample data:', e.message);
    lastError = e.message;
    liveOk = false;
  }
  liveCheckedAt = Date.now();
  return liveOk;
}

// Quick connectivity check for the status page / startup log.
async function status() {
  if (MODE === 'demo') return { mode: MODE, ok: true, note: 'Sample data mode' };
  try {
    const h = await yahooChart('YESBANK.NS', '5d');
    return { mode: MODE, ok: true, sample: { symbol: 'YESBANK.NS', price: h.bars[h.bars.length - 1]?.close } };
  } catch (e) {
    lastError = e.message;
    return { mode: MODE, ok: false, error: e.message };
  }
}

const RANGE_DAYS = { '1mo': 22, '3mo': 64, '6mo': 127, '1y': 253, '2y': 505, '5y': 1260 };

async function getHistory(symbol, range = '1y') {
  return cached(`h|${symbol}|${range}`, async () => {
    if (await isLive()) return yahooChart(symbol, range);
    return demoHistory(symbol, RANGE_DAYS[range] || 253);
  });
}

// Fetch many symbols with limited concurrency; failures are reported, not thrown.
async function getMany(symbols, range = '1y', concurrency = 4) {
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

module.exports = { getHistory, getMany, getFund, isLive, status, MODE };
