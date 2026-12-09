/* TradingTips frontend */
(() => {
  'use strict';

  // ---------- state & storage ----------
  const LS_KEY = 'tradingtips.lists.v1';
  const MARKET_KEY = 'tradingtips.market';
  const state = {
    market: localStorage.getItem(MARKET_KEY) || 'IN',
    scan: null,
    tab: 'top',
    lists: loadLists(),
    sort: {},
  };

  function loadLists() {
    try {
      const saved = JSON.parse(localStorage.getItem(LS_KEY));
      if (saved) return { ...structuredClone(window.DEFAULT_LISTS), ...saved };
    } catch (_) { /* ignore */ }
    return structuredClone(window.DEFAULT_LISTS);
  }
  function saveLists() { localStorage.setItem(LS_KEY, JSON.stringify(state.lists)); }

  // ---------- helpers ----------
  const $ = (sel, el = document) => el.querySelector(sel);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const api = async (url) => {
    const r = await fetch(url);
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || r.statusText);
    return j;
  };
  const curSym = (c) => ({ INR: '₹', USD: '$', EUR: '€', GBP: '£' }[c] || '');
  const num = (v, d = 2) => (v == null || Number.isNaN(v) ? '–' : Number(v).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d }));
  const money = (v, c) => (v == null ? '–' : `${curSym(c)}${num(v)}`);
  const pct = (v) => {
    if (v == null || Number.isNaN(v)) return '<span class="muted">–</span>';
    const cls = v > 0 ? 'up' : v < 0 ? 'down' : '';
    const arrow = v > 0 ? '▲' : v < 0 ? '▼' : '';
    return `<span class="${cls}">${arrow} ${v > 0 ? '+' : ''}${num(v)}%</span>`;
  };
  const signed = (v, c) => {
    if (v == null) return '–';
    const cls = v > 0 ? 'up' : v < 0 ? 'down' : '';
    return `<span class="${cls}">${v > 0 ? '+' : v < 0 ? '−' : ''}${curSym(c)}${num(Math.abs(v))}</span>`;
  };
  const shortSym = (s) => s.replace(/\.(NS|BO)$/, '');
  const normalizeSymbol = (s) => {
    s = s.trim().toUpperCase();
    if (!s) return s;
    if (state.market === 'IN' && !s.includes('.') && !s.startsWith('^')) s += '.NS';
    return s;
  };
  const trendBadge = (t) => {
    const tone = { 'Strong up': 'good', Recovering: 'good', Up: 'good', Pullback: 'warning', Down: 'critical', Weak: 'critical' }[t] || 'neutral';
    const icon = { good: '↗', warning: '↘', critical: '↓', neutral: '•' }[tone];
    return `<span class="badge tone-${tone}">${icon} ${esc(t)}</span>`;
  };

  // Long-term holding guidance from trend + RSI (rule-based).
  function holdSignal(a) {
    if (!a) return { text: 'No data', tone: 'neutral' };
    if (a.rsi > 75) return { text: 'Extended – don’t chase', tone: 'warning' };
    if (a.trend === 'Strong up') return { text: 'Hold / add on dips', tone: 'good' };
    if (a.trend === 'Pullback' || a.trend === 'Recovering') return { text: 'Accumulate zone', tone: 'good' };
    if (a.trend === 'Down') return { text: 'Wait – downtrend', tone: 'critical' };
    return { text: 'Neutral', tone: 'neutral' };
  }
  const signalBadge = (s) => `<span class="badge tone-${s.tone}">${esc(s.text)}</span>`;

  // Generic sortable table. cols: [{key,label,fmt,left,sortVal}]
  function table(id, cols, rows, { onRow = true, empty = 'Nothing to show.' } = {}) {
    if (!rows.length) return `<div class="empty">${empty}</div>`;
    const s = state.sort[id];
    if (s) {
      const col = cols.find((c) => c.key === s.key);
      const val = col?.sortVal || ((r) => r[s.key]);
      rows = [...rows].sort((a, b) => {
        const x = val(a), y = val(b);
        if (x == null) return 1; if (y == null) return -1;
        return (x > y ? 1 : x < y ? -1 : 0) * s.dir;
      });
    }
    const head = cols.map((c) => {
      const arrow = s?.key === c.key ? (s.dir > 0 ? ' ▲' : ' ▼') : '';
      return `<th class="${c.left ? 'left' : ''} ${c.nosort ? '' : 'sortable'}" data-table="${id}" data-key="${c.key}">${c.label}${arrow}</th>`;
    }).join('');
    const body = rows.map((r) => `<tr class="${onRow ? 'clickable' : ''}" data-symbol="${esc(r.symbol || '')}">${cols.map((c) => `<td class="${c.left ? 'left' : ''}">${c.fmt ? c.fmt(r) : esc(r[c.key])}</td>`).join('')}</tr>`).join('');
    return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }
  const symCol = { key: 'symbol', label: 'Stock', fmt: (r) => `<span class="sym">${esc(shortSym(r.symbol))}</span><span class="name">${esc(r.name || '')}</span>` };
  const priceCol = (c) => ({ key: 'close', label: 'Price', fmt: (r) => money(r.close, c || r.currency) });
  const chgCol = { key: 'changePct', label: 'Day', fmt: (r) => pct(r.changePct) };

  document.addEventListener('click', (e) => {
    const th = e.target.closest('th.sortable');
    if (th) {
      const id = th.dataset.table, key = th.dataset.key;
      const cur = state.sort[id];
      state.sort[id] = { key, dir: cur?.key === key ? -cur.dir : -1 };
      render(state.tab);
      return;
    }
    const tr = e.target.closest('tr.clickable');
    if (tr && tr.dataset.symbol && !e.target.closest('button')) openChart(tr.dataset.symbol);
  });

  // ---------- tabs ----------
  document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('active', x === b));
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${b.dataset.tab}`));
    state.tab = b.dataset.tab;
    render(state.tab);
  }));

  const marketSel = $('#market');
  marketSel.value = state.market;
  marketSel.addEventListener('change', () => { state.market = marketSel.value; localStorage.setItem(MARKET_KEY, state.market); loadScan(); });
  $('#refresh').addEventListener('click', () => { analyzeCache.clear(); loadScan(); });

  // ---------- market scan ----------
  async function loadScan() {
    state.scan = null;
    $('#regime').innerHTML = '<span class="muted">Scanning the market…</span>';
    ['top', 'recommended', 'swing'].forEach((t) => { $(`#tab-${t}`).innerHTML = '<div class="loading">Loading market data…</div>'; });
    render(state.tab);
    try {
      const extra = state.market === 'IN' ? state.lists.longTerm.symbols.join(',') : '';
      state.scan = await api(`/api/scan?market=${state.market}&extra=${encodeURIComponent(extra)}`);
      $('#demo-banner').hidden = !state.scan.demo;
      renderRegime();
      render(state.tab);
    } catch (e) {
      $('#regime').innerHTML = `<span class="tone-critical">✕ ${esc(e.message)}</span>`;
      ['top', 'recommended', 'swing'].forEach((t) => { const el = $(`#tab-${t} .loading`); if (el) el.textContent = 'No live data – see the message above.'; });
    }
  }

  function renderRegime() {
    const r = state.scan.regime;
    const tone = { Bullish: 'good', Bearish: 'critical', Neutral: 'warning' }[r.label];
    const icon = { Bullish: '▲', Bearish: '▼', Neutral: '◆' }[r.label];
    const i = r.index;
    $('#regime').innerHTML = `
      <div class="kpi"><span class="muted small">Market mood · ${esc(state.scan.marketName)}</span><span class="label tone-${tone}">${icon} ${r.label}</span></div>
      ${i ? `<div class="kpi"><span class="muted small">${esc(i.name)}</span><span class="v">${num(i.close)} ${pct(i.changePct)}</span></div>` : ''}
      <div class="kpi"><span class="muted small">Breadth</span><span class="v">${r.breadth}% above 50-day avg</span></div>
      <div class="notes">${esc(r.guidance)}<br><span class="small">${r.notes.map(esc).join(' · ')}</span></div>`;
  }

  // ---------- per-tab renderers ----------
  function render(tab) {
    ({ top: renderTop, recommended: renderReco, swing: renderSwing, portfolio: renderPortfolio, longterm: renderLongTerm, funds: renderFunds }[tab])();
  }

  function renderTop() {
    const el = $('#tab-top');
    if (!state.scan) return;
    const c = state.scan.currency;
    const cols = [symCol, priceCol(c), chgCol, { key: 'ret1m', label: '1M', fmt: (r) => pct(r.ret1m) }, { key: 'volRatio', label: 'Vol ×avg', fmt: (r) => num(r.volRatio, 1) }];
    const leaderCols = [symCol, priceCol(c), { key: 'ret3m', label: '3M', fmt: (r) => pct(r.ret3m) }, { key: 'offHighPct', label: 'From 52W high', fmt: (r) => pct(r.offHighPct) }, { key: 'trend', label: 'Trend', fmt: (r) => trendBadge(r.trend) }];
    const m = state.scan.movers;
    el.innerHTML = `
      <div class="grid">
        <div class="card"><h3>Top gainers today</h3>${table('gainers', cols, m.gainers)}</div>
        <div class="card"><h3>Top losers today</h3>${table('losers', cols, m.losers)}</div>
        <div class="card"><h3>Most active <span class="muted">by traded value</span></h3>${table('active', cols, m.active)}</div>
        <div class="card"><h3>3-month leaders <span class="muted">relative strength</span></h3>${table('leaders', leaderCols, m.leaders)}</div>
      </div>
      <div class="card" style="margin-top:16px">
        <h3>All tracked stocks <span class="muted">${state.scan.stocks.length} stocks · click a column to sort · click a row for the chart</span></h3>
        ${table('all', [symCol, priceCol(c), chgCol,
          { key: 'ret1w', label: '1W', fmt: (r) => pct(r.ret1w) }, { key: 'ret1m', label: '1M', fmt: (r) => pct(r.ret1m) },
          { key: 'ret3m', label: '3M', fmt: (r) => pct(r.ret3m) }, { key: 'rsi', label: 'RSI', fmt: (r) => num(r.rsi, 0) },
          { key: 'trend', label: 'Trend', fmt: (r) => trendBadge(r.trend) }], state.scan.stocks)}
        ${errorsNote(state.scan.errors)}
      </div>`;
  }

  function errorsNote(errors) {
    const keys = Object.keys(errors || {});
    if (!keys.length) return '';
    return `<details class="errors"><summary>${keys.length} symbol(s) returned no data</summary>${keys.map((k) => `${esc(k)}: ${esc(errors[k])}`).join('<br>')}<br>Check the ticker (NSE symbols end in .NS) and edit your lists if needed.</details>`;
  }

  function renderReco() {
    const el = $('#tab-recommended');
    if (!state.scan) return;
    const r = state.scan.regime;
    const recs = state.scan.recommendations;
    const c = state.scan.currency;
    el.innerHTML = `
      <div class="section-head"><h2>Recommended for a ${r.label.toLowerCase()} market</h2><span class="muted">${esc(r.guidance)}</span></div>
      ${recs.length ? `<div class="reco">${recs.map((s) => `
        <div class="card" data-open="${esc(s.symbol)}">
          <div style="display:flex;justify-content:space-between;align-items:start">
            <div><span class="sym">${esc(shortSym(s.symbol))}</span><span class="name">${esc(s.name)}</span></div>
            <div style="text-align:right"><div class="score">${s.score}</div><div class="muted small">score / 100</div></div>
          </div>
          <div class="meter" role="img" aria-label="Score ${s.score} of 100"><span style="width:${s.score}%"></span></div>
          <div>${money(s.close, c)} ${pct(s.changePct)} · ${trendBadge(s.trend)}</div>
          <ul class="reasons">${s.reasons.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
        </div>`).join('')}</div>` : '<div class="empty">No stocks pass the filters in the current market. Cash is a position too.</div>'}
      <p class="muted small">Scores are recalculated for the current market mood: momentum is rewarded in bullish markets, while stability and relative strength are rewarded in bearish ones.</p>`;
    el.querySelectorAll('[data-open]').forEach((card) => card.addEventListener('click', () => openChart(card.dataset.open)));
  }

  // ----- swing -----
  async function renderSwing() {
    const el = $('#tab-swing');
    const ideas = state.lists.swingIdeas;
    const c = state.scan?.currency || (state.market === 'IN' ? 'INR' : 'USD');
    el.innerHTML = `
      <div class="card">
        <div class="section-head"><h2>My swing ideas</h2><span class="muted small">Your own buy and sell levels; status updates with live price</span></div>
        <form class="inline" id="swing-form">
          <label>Symbol<input name="symbol" required placeholder="${state.market === 'IN' ? 'YESBANK' : 'AAPL'}"></label>
          <label>Buy level(s)<input name="buy" required placeholder="15, 17"></label>
          <label>Sell level(s)<input name="sell" placeholder="20.5, 23.5"></label>
          <label>Stop loss<input name="stop" placeholder="optional"></label>
          <label>Valid until<input name="until" type="date"></label>
          <button class="btn">Add idea</button>
        </form>
        <div id="swing-ideas"><div class="loading">Loading prices…</div></div>
      </div>
      <div class="card" style="margin-top:16px">
        <div class="section-head"><h2>Breakout watch</h2><span class="muted small">Quality uptrends coiling in a tight range just below resistance · buy only if it closes above the pivot on strong volume</span></div>
        <div id="swing-watch">${state.scan ? '' : '<div class="loading">Loading market data…</div>'}</div>
      </div>
      <div class="card" style="margin-top:16px">
        <div class="section-head"><h2>Scanner setups</h2><span class="muted small">Pullbacks, breakouts and oversold bounces found in tracked stocks · entry = last close · target set for at least 2:1 reward-to-risk</span></div>
        <div id="swing-scan">${state.scan ? '' : '<div class="loading">Loading market data…</div>'}</div>
      </div>`;

    $('#swing-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const nums = (v) => String(v || '').split(/[,\s]+/).map(parseFloat).filter((x) => !Number.isNaN(x));
      const idea = { symbol: normalizeSymbol(f.get('symbol')), buy: nums(f.get('buy')), sell: nums(f.get('sell')), until: f.get('until') || null };
      const stop = parseFloat(f.get('stop')); if (!Number.isNaN(stop)) idea.stop = stop;
      if (!idea.buy.length) return;
      state.lists.swingIdeas.push(idea); saveLists(); renderSwing();
    });

    if (state.scan) {
      $('#swing-scan').innerHTML = table('swingscan', [
        symCol, { key: 'setup', label: 'Setup', left: true },
        { key: 'entry', label: 'Entry', fmt: (r) => money(r.entry, c) },
        { key: 'stop', label: 'Stop', fmt: (r) => money(r.stop, c) },
        { key: 'target', label: 'Target', fmt: (r) => money(r.target, c) },
        { key: 'riskPct', label: 'Risk', fmt: (r) => `${num(r.riskPct, 1)}%` },
        { key: 'rewardRisk', label: 'R:R', fmt: (r) => `${num(r.rewardRisk, 1)}` },
        { key: 'rsi', label: 'RSI', fmt: (r) => num(r.rsi, 0) },
        { key: 'quality', label: 'Quality', fmt: (r) => `${r.quality}` },
        { key: 'reasons', label: 'Why', left: true, nosort: true, fmt: (r) => `<span class="muted small">${r.reasons.map(esc).join(' · ')}</span>` },
      ], state.scan.swing, { empty: 'No swing setups right now. They appear when a stock pulls back in an uptrend, breaks out on volume, or bounces from oversold.' });
      swingPlans = Object.fromEntries(state.scan.swing.map((s) => [s.symbol, s]));
      $('#swing-watch').innerHTML = table('watch', [
        symCol, { key: 'close', label: 'Price', fmt: (r) => money(r.close, c) }, chgCol,
        { key: 'pivot', label: 'Buy above', fmt: (r) => money(r.pivot, c) },
        { key: 'distPct', label: 'To pivot', fmt: (r) => `${num(r.distPct, 1)}%` },
        { key: 'stop', label: 'Stop', fmt: (r) => money(r.stop, c) },
        { key: 'target', label: 'Target', fmt: (r) => money(r.target, c) },
        { key: 'riskPct', label: 'Risk', fmt: (r) => `${num(r.riskPct, 1)}%` },
        { key: 'score', label: 'Score', fmt: (r) => `${r.score}` },
        { key: 'reasons', label: 'Why', left: true, nosort: true, fmt: (r) => `<span class="muted small">${r.reasons.map(esc).join(' · ')}</span>` },
      ], state.scan.breakoutWatch || [], { empty: 'No stock is coiling just below a breakout level right now.' });
      for (const w of state.scan.breakoutWatch || []) if (!swingPlans[w.symbol]) swingPlans[w.symbol] = { setup: 'Breakout watch', entry: w.pivot, stop: w.stop, target: w.target };
    }

    if (!ideas.length) { $('#swing-ideas').innerHTML = '<div class="empty">No swing ideas yet. Add one above.</div>'; return; }
    const data = await analyzeSymbols(ideas.map((i) => i.symbol));
    const today = new Date().toISOString().slice(0, 10);
    const rows = ideas.map((idea, idx) => {
      const a = data.items[idea.symbol];
      return { ...idea, idx, name: a?.name, close: a?.close, changePct: a?.changePct, rsi: a?.rsi, trend: a?.trend, currency: a?.currency || c, st: levelStatus(a?.close, idea.buy, idea.sell, idea.stop), expired: idea.until && idea.until < today };
    });
    $('#swing-ideas').innerHTML = table('ideas', [
      symCol, { key: 'close', label: 'Price', fmt: (r) => money(r.close, r.currency) }, chgCol,
      { key: 'buy', label: 'Buy', nosort: true, fmt: (r) => r.buy.map((x) => num(x)).join(', ') },
      { key: 'sell', label: 'Sell', nosort: true, fmt: (r) => r.sell.map((x) => num(x)).join(', ') || '–' },
      { key: 'upside', label: 'To target 1', sortVal: (r) => upside(r), fmt: (r) => pct(upside(r)) },
      { key: 'status', label: 'Status', left: true, sortVal: (r) => r.st.status, fmt: (r) => `<span class="badge tone-${r.st.tone}">${esc(r.st.status)}</span>${r.expired ? ' <span class="badge tone-neutral">expired</span>' : ''}` },
      { key: 'trend', label: 'Trend', fmt: (r) => (r.trend ? trendBadge(r.trend) : '–') },
      { key: 'until', label: 'Valid until', fmt: (r) => esc(r.until || '–') },
      { key: 'x', label: '', nosort: true, fmt: (r) => `<button class="btn danger small" data-del-idea="${r.idx}" aria-label="Remove">Remove</button>` },
    ], rows) + errorsNote(data.errors);
    el.querySelectorAll('[data-del-idea]').forEach((b) => b.addEventListener('click', () => { state.lists.swingIdeas.splice(+b.dataset.delIdea, 1); saveLists(); renderSwing(); }));
  }
  const upside = (r) => (r.close && r.sell?.length ? ((Math.min(...r.sell) - r.close) / r.close) * 100 : null);
  let swingPlans = {};

  function levelStatus(price, buy, sell, stop) {
    if (price == null || !buy?.length) return { status: 'No data', tone: 'neutral' };
    const lowBuy = Math.min(...buy), highBuy = Math.max(...buy);
    const s1 = sell?.length ? Math.min(...sell) : null, sN = sell?.length ? Math.max(...sell) : null;
    if (stop && price <= stop) return { status: '✕ Stop hit', tone: 'critical' };
    if (sN && price >= sN) return { status: '✓ All targets hit', tone: 'good' };
    if (s1 && price >= s1) return { status: '✓ Target 1 hit', tone: 'good' };
    if (price <= highBuy * 1.02 && price >= lowBuy * 0.97) return { status: '● In buy zone', tone: 'warning' };
    if (price < lowBuy * 0.97) return { status: '↓ Below buy zone', tone: 'critical' };
    return { status: '↑ Above buy zone – wait', tone: 'neutral' };
  }

  // ----- analyze cache for lists -----
  const analyzeCache = new Map();
  async function analyzeSymbols(symbols) {
    const key = symbols.slice().sort().join(',');
    if (analyzeCache.has(key)) return analyzeCache.get(key);
    const p = api(`/api/analyze?symbols=${encodeURIComponent(symbols.join(','))}`);
    analyzeCache.set(key, p);
    p.catch(() => analyzeCache.delete(key));
    return p;
  }

  // ----- portfolio -----
  async function renderPortfolio() {
    const el = $('#tab-portfolio');
    const holdings = state.lists.portfolio;
    el.innerHTML = `
      <div class="card">
        <div class="section-head"><h2>My portfolio</h2><span class="muted small">Saved in this browser only · <a href="#" id="pf-export" class="muted">export</a> · <a href="#" id="pf-import" class="muted">import</a></span></div>
        <form class="inline" id="pf-form">
          <label>Symbol<input name="symbol" required placeholder="${state.market === 'IN' ? 'RELIANCE' : 'AAPL'}"></label>
          <label>Quantity<input name="qty" type="number" step="any" min="0" required></label>
          <label>Avg buy price<input name="avg" type="number" step="any" min="0" required></label>
          <button class="btn">Add holding</button>
          <span class="muted small">${state.market === 'IN' ? '.NS is added automatically for NSE; type .BO for BSE.' : ''}</span>
        </form>
        <div id="pf-body">${holdings.length ? '<div class="loading">Loading prices…</div>' : '<div class="empty">Add your first holding above to track profit and loss.</div>'}</div>
      </div>`;
    $('#pf-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const symbol = normalizeSymbol(f.get('symbol'));
      const qty = parseFloat(f.get('qty')), avg = parseFloat(f.get('avg'));
      const existing = holdings.find((h) => h.symbol === symbol);
      if (existing) { // average in
        const total = existing.qty + qty;
        existing.avg = (existing.avg * existing.qty + avg * qty) / total;
        existing.qty = total;
      } else holdings.push({ symbol, qty, avg });
      saveLists(); renderPortfolio();
    });
    $('#pf-export').addEventListener('click', (e) => {
      e.preventDefault();
      const blob = new Blob([JSON.stringify(state.lists, null, 2)], { type: 'application/json' });
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'tradingtips-lists.json' });
      a.click();
    });
    $('#pf-import').addEventListener('click', (e) => {
      e.preventDefault();
      const inp = Object.assign(document.createElement('input'), { type: 'file', accept: 'application/json' });
      inp.onchange = async () => {
        try { const j = JSON.parse(await inp.files[0].text()); state.lists = { ...state.lists, ...j }; saveLists(); analyzeCache.clear(); render(state.tab); } catch (err) { alert('Could not import: ' + err.message); }
      };
      inp.click();
    });
    if (!holdings.length) return;

    const data = await analyzeSymbols(holdings.map((h) => h.symbol));
    let invested = 0, value = 0, dayPnl = 0;
    const rows = holdings.map((h, idx) => {
      const a = data.items[h.symbol];
      const cost = h.qty * h.avg;
      const val = a ? h.qty * a.close : null;
      invested += cost;
      if (val != null) { value += val; dayPnl += h.qty * a.change; }
      return { ...h, idx, name: a?.name, close: a?.close, changePct: a?.changePct, currency: a?.currency, cost, val, pnl: val != null ? val - cost : null, pnlPct: val != null ? ((val - cost) / cost) * 100 : null, trend: a?.trend, rsi: a?.rsi, signal: holdSignal(a) };
    });
    const c = rows.find((r) => r.currency)?.currency || state.scan?.currency;
    const totalPnl = value - invested;
    $('#pf-body').innerHTML = `
      <div class="totals">
        <div><div class="muted small">Invested</div><div class="v">${money(invested, c)}</div></div>
        <div><div class="muted small">Current value</div><div class="v">${money(value, c)}</div></div>
        <div><div class="muted small">Total P&amp;L</div><div class="v">${signed(totalPnl, c)} ${pct(invested ? (totalPnl / invested) * 100 : null)}</div></div>
        <div><div class="muted small">Today</div><div class="v">${signed(dayPnl, c)}</div></div>
      </div>
      ${table('portfolio', [
        symCol,
        { key: 'qty', label: 'Qty', fmt: (r) => num(r.qty, r.qty % 1 ? 2 : 0) },
        { key: 'avg', label: 'Avg cost', fmt: (r) => money(r.avg, r.currency || c) },
        { key: 'close', label: 'LTP', fmt: (r) => money(r.close, r.currency || c) }, chgCol,
        { key: 'val', label: 'Value', fmt: (r) => money(r.val, r.currency || c) },
        { key: 'pnl', label: 'P&L', fmt: (r) => signed(r.pnl, r.currency || c) },
        { key: 'pnlPct', label: 'P&L %', fmt: (r) => pct(r.pnlPct) },
        { key: 'trend', label: 'Trend', fmt: (r) => (r.trend ? trendBadge(r.trend) : '–') },
        { key: 'signal', label: 'Signal', left: true, sortVal: (r) => r.signal.text, fmt: (r) => signalBadge(r.signal) },
        { key: 'x', label: '', nosort: true, fmt: (r) => `<button class="btn danger small" data-del-pf="${r.idx}">Remove</button>` },
      ], rows)}${errorsNote(data.errors)}`;
    el.querySelectorAll('[data-del-pf]').forEach((b) => b.addEventListener('click', () => { holdings.splice(+b.dataset.delPf, 1); saveLists(); renderPortfolio(); }));
  }

  // ----- long-term list -----
  async function renderLongTerm() {
    const el = $('#tab-longterm');
    const lt = state.lists.longTerm;
    el.innerHTML = `
      <div class="card">
        <div class="section-head"><h2>${esc(lt.title)}</h2><span class="muted small">${lt.symbols.length} stocks · signals suggest timing for adding, not whether to own</span></div>
        <details style="margin-bottom:12px"><summary>Edit list</summary>
          <p class="muted small">One symbol per line or comma-separated. NSE symbols end in .NS.</p>
          <textarea id="lt-edit">${esc(lt.symbols.join('\n'))}</textarea>
          <div style="margin-top:8px;display:flex;gap:8px"><button class="btn" id="lt-save">Save list</button><button class="btn ghost" id="lt-reset">Reset to default</button></div>
        </details>
        <div id="lt-body"><div class="loading">Loading ${lt.symbols.length} stocks…</div></div>
      </div>`;
    $('#lt-save').addEventListener('click', () => {
      lt.symbols = [...new Set($('#lt-edit').value.split(/[\s,]+/).map((s) => s.trim().toUpperCase()).filter(Boolean))];
      saveLists(); renderLongTerm();
    });
    $('#lt-reset').addEventListener('click', () => { state.lists.longTerm = structuredClone(window.DEFAULT_LISTS.longTerm); saveLists(); renderLongTerm(); });
    if (!lt.symbols.length) { $('#lt-body').innerHTML = '<div class="empty">List is empty.</div>'; return; }
    const data = await analyzeSymbols(lt.symbols);
    const rows = lt.symbols.filter((s) => data.items[s]).map((s) => ({ ...data.items[s], signal: holdSignal(data.items[s]) }));
    $('#lt-body').innerHTML = table('longterm', [
      symCol, priceCol(), chgCol,
      { key: 'ret1m', label: '1M', fmt: (r) => pct(r.ret1m) },
      { key: 'ret3m', label: '3M', fmt: (r) => pct(r.ret3m) },
      { key: 'ret6m', label: '6M', fmt: (r) => pct(r.ret6m) },
      { key: 'offHighPct', label: 'From 52W high', fmt: (r) => pct(r.offHighPct) },
      { key: 'rsi', label: 'RSI', fmt: (r) => num(r.rsi, 0) },
      { key: 'trend', label: 'Trend', fmt: (r) => trendBadge(r.trend) },
      { key: 'signal', label: 'Signal', left: true, sortVal: (r) => r.signal.text, fmt: (r) => signalBadge(r.signal) },
    ], rows) + errorsNote(data.errors);
  }

  // ----- funds -----
  const fundCache = new Map();
  async function renderFunds() {
    const el = $('#tab-funds');
    const funds = state.lists.funds;
    el.innerHTML = `
      <div class="card">
        <div class="section-head"><h2>Mutual funds &amp; ETFs</h2><span class="muted small">Indian fund NAVs (published daily, after market close)</span></div>
        <form class="inline" id="fund-form">
          <label>Fund name<input name="q" required style="width:340px" placeholder="e.g. Parag Parikh Flexi Cap Direct Growth"></label>
          <button class="btn">Add fund</button>
        </form>
        <div id="fund-body">${funds.length ? '<div class="loading">Loading NAVs…</div>' : '<div class="empty">No funds tracked.</div>'}</div>
      </div>`;
    $('#fund-form').addEventListener('submit', (e) => { e.preventDefault(); funds.push(new FormData(e.target).get('q').trim()); saveLists(); renderFunds(); });
    if (!funds.length) return;
    const results = await Promise.all(funds.map((q) => {
      if (!fundCache.has(q)) fundCache.set(q, api(`/api/fund?q=${encodeURIComponent(q)}`).catch((err) => { fundCache.delete(q); return { query: q, error: err.message }; }));
      return fundCache.get(q);
    }));
    const rows = results.map((f, idx) => ({ ...f, idx, symbol: `fund:${idx}` }));
    $('#fund-body').innerHTML = table('funds', [
      { key: 'name', label: 'Fund', left: true, fmt: (r) => `<span class="sym">${esc(r.name || r.query)}</span><span class="name">${esc(r.error ? 'Not found – try a different name' : r.category || '')}</span>` },
      { key: 'nav', label: 'NAV', fmt: (r) => (r.nav ? `₹${num(r.nav, 2)}` : '–') },
      { key: 'navDate', label: 'As of', fmt: (r) => esc(r.navDate || '–') },
      { key: 'ret1m', label: '1M', fmt: (r) => pct(r.ret1m) },
      { key: 'ret3m', label: '3M', fmt: (r) => pct(r.ret3m) },
      { key: 'ret1y', label: '1Y', fmt: (r) => pct(r.ret1y) },
      { key: 'ret3y', label: '3Y', fmt: (r) => pct(r.ret3y) },
      { key: 'x', label: '', nosort: true, fmt: (r) => `<button class="btn danger small" data-del-fund="${r.idx}">Remove</button>` },
    ], rows);
    $('#fund-body').querySelectorAll('tr.clickable').forEach((tr) => {
      tr.classList.remove('clickable'); tr.style.cursor = 'pointer';
      tr.addEventListener('click', (e) => { if (!e.target.closest('button')) { const f = rows[+tr.dataset.symbol.split(':')[1]]; if (f.points) openFundChart(f); } });
    });
    el.querySelectorAll('[data-del-fund]').forEach((b) => b.addEventListener('click', () => { funds.splice(+b.dataset.delFund, 1); saveLists(); renderFunds(); }));
  }

  // ---------- chart drawer ----------
  const LWC = window.LightweightCharts;
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  let charts = [];
  let current = null;

  function closeDrawer() {
    $('#drawer').hidden = true; $('#scrim').hidden = true;
    charts.forEach((c) => c.remove()); charts = [];
  }
  $('#ch-close').addEventListener('click', closeDrawer);
  $('#scrim').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });
  $('#ch-ranges').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !current) return;
    $('#ch-ranges').querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
    current.range = b.dataset.r;
    current.fund ? drawFund(current.fund, current.range) : drawStock(current.symbol, current.range);
  });

  function baseChart(el, height) {
    return LWC.createChart(el, {
      height,
      autoSize: true,
      layout: { background: { color: css('--surface-1') }, textColor: css('--text-secondary'), fontSize: 11 },
      grid: { vertLines: { color: 'rgba(255,255,255,0.04)' }, horzLines: { color: 'rgba(255,255,255,0.05)' } },
      rightPriceScale: { borderColor: css('--border') },
      timeScale: { borderColor: css('--border'), rightOffset: 3 },
      crosshair: { mode: LWC.CrosshairMode.Normal },
    });
  }

  function openDrawer(title, sub) {
    closeDrawer();
    $('#ch-title').textContent = title;
    $('#ch-sub').textContent = sub || '';
    $('#ch-legend').innerHTML = '';
    $('#ch-info').innerHTML = '';
    $('#drawer').hidden = false; $('#scrim').hidden = false;
    $('#ch-ranges').querySelectorAll('button').forEach((x) => x.classList.toggle('active', x.dataset.r === '1y'));
  }

  function openChart(symbol) {
    current = { symbol, range: '1y' };
    openDrawer(shortSym(symbol), 'Loading…');
    $('#ch-rsi').style.display = ''; $('.pane-label').style.display = '';
    drawStock(symbol, '1y');
  }

  function openFundChart(f) {
    current = { fund: f, range: '1y' };
    openDrawer(f.name, f.category || '');
    $('#ch-rsi').style.display = 'none'; $('.pane-label').style.display = 'none';
    drawFund(f, '1y');
  }

  async function drawStock(symbol, range) {
    let d;
    try { d = await api(`/api/history/${encodeURIComponent(symbol)}?range=${range}`); } catch (e) { $('#ch-sub').textContent = `Could not load chart: ${e.message}`; return; }
    if (current?.symbol !== symbol) return;
    charts.forEach((c) => c.remove()); charts = [];
    $('#ch-sub').textContent = `${d.name}${d.demo ? ' · SAMPLE DATA' : ''}`;
    const up = css('--up'), down = css('--down');

    const main = baseChart($('#ch-main'), 420);
    const candles = main.addCandlestickSeries({ upColor: up, downColor: down, borderUpColor: up, borderDownColor: down, wickUpColor: up, wickDownColor: down });
    candles.setData(d.bars);
    const volume = main.addHistogramSeries({ priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
    main.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    volume.setData(d.bars.map((b) => ({ time: b.time, value: b.volume, color: b.close >= b.open ? 'rgba(60,207,85,0.35)' : 'rgba(240,113,114,0.35)' })));
    const lines = [['SMA 20', d.sma20, css('--series-1')], ['SMA 50', d.sma50, css('--series-2')], ['SMA 200', d.sma200, css('--series-3')]].map(([name, data, color]) => {
      const s = main.addLineSeries({ color, lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
      s.setData(data); return { name, s, color };
    });

    // Level lines: user's swing idea or scanner plan.
    const idea = state.lists.swingIdeas.find((i) => i.symbol === symbol);
    const plan = swingPlans[symbol];
    const addLine = (price, color, title, style = LWC.LineStyle.Dashed) => candles.createPriceLine({ price, color, title, lineWidth: 1, lineStyle: style, axisLabelVisible: true });
    if (idea) {
      idea.buy.forEach((p, i) => addLine(p, css('--accent'), `Buy ${idea.buy.length > 1 ? i + 1 : ''}`.trim()));
      idea.sell.forEach((p, i) => addLine(p, up, `Sell ${idea.sell.length > 1 ? i + 1 : ''}`.trim()));
      if (idea.stop) addLine(idea.stop, down, 'Stop');
    } else if (plan) {
      addLine(plan.entry, css('--accent'), 'Entry', LWC.LineStyle.Solid);
      addLine(plan.stop, down, 'Stop');
      addLine(plan.target, up, 'Target');
    }
    main.timeScale().fitContent();

    const rsiChart = baseChart($('#ch-rsi'), 130);
    const rsiSeries = rsiChart.addLineSeries({ color: '#9887ef', lineWidth: 2, priceLineVisible: false });
    rsiSeries.setData(d.rsi);
    [70, 30].forEach((v) => rsiSeries.createPriceLine({ price: v, color: 'rgba(255,255,255,0.25)', lineWidth: 1, lineStyle: LWC.LineStyle.Dotted, axisLabelVisible: true, title: '' }));
    rsiChart.timeScale().fitContent();
    charts = [main, rsiChart];

    // keep the two panes in sync
    let syncing = false;
    const sync = (from, to) => from.timeScale().subscribeVisibleLogicalRangeChange((r) => { if (syncing || !r) return; syncing = true; to.timeScale().setVisibleLogicalRange(r); syncing = false; });
    sync(main, rsiChart); sync(rsiChart, main);

    // legend / crosshair readout
    const barByTime = new Map(d.bars.map((b) => [b.time, b]));
    const rsiByTime = new Map(d.rsi.map((p) => [p.time, p.value]));
    const legend = (time) => {
      const b = barByTime.get(time) || d.bars[d.bars.length - 1];
      if (!b) return;
      const lineVal = (arr) => arr.find((p) => p.time === b.time)?.value;
      const chg = ((b.close - b.open) / b.open) * 100;
      $('#ch-legend').innerHTML = `
        <span><b>${esc(b.time)}</b></span>
        <span>O <b>${num(b.open)}</b></span><span>H <b>${num(b.high)}</b></span><span>L <b>${num(b.low)}</b></span><span>C <b>${num(b.close)}</b> ${pct(chg)}</span>
        <span>Vol <b>${Number(b.volume).toLocaleString()}</b></span>
        ${lines.map((l, i) => `<span class="key"><span class="swatch" style="background:${l.color}"></span>${l.name} <b>${num(lineVal([d.sma20, d.sma50, d.sma200][i]))}</b></span>`).join('')}
        <span class="key"><span class="swatch" style="background:#9887ef"></span>RSI <b>${num(rsiByTime.get(b.time), 1)}</b></span>`;
    };
    legend(null);
    main.subscribeCrosshairMove((p) => legend(p.time || null));

    // info panel
    const last = d.bars[d.bars.length - 1];
    const a = (await analyzeSymbols([symbol]).catch(() => ({ items: {} }))).items[symbol];
    const kpis = [];
    if (a) {
      kpis.push(['Last close', money(a.close, a.currency)], ['Day', pct(a.changePct)], ['1 month', pct(a.ret1m)], ['3 months', pct(a.ret3m)],
        ['52W high', money(a.high52, a.currency)], ['52W low', money(a.low52, a.currency)], ['RSI (14)', num(a.rsi, 1)], ['ATR (14)', `${num(a.atr)} (${num(a.atrPct, 1)}%)`],
        ['Trend', trendBadge(a.trend)], ['Long-term signal', signalBadge(holdSignal(a))]);
    } else if (last) kpis.push(['Last close', num(last.close)]);
    if (plan) kpis.push(['Swing setup', esc(plan.setup)], ['Entry / Stop / Target', `${num(plan.entry)} / ${num(plan.stop)} / ${num(plan.target)}`]);
    if (idea) kpis.push(['My idea', `Buy ${idea.buy.join(', ')} → Sell ${idea.sell.join(', ') || '–'}`]);
    $('#ch-info').innerHTML = kpis.map(([k, v]) => `<div class="kpi"><div class="k">${k}</div><div class="v">${v}</div></div>`).join('');
  }

  function drawFund(f, range) {
    charts.forEach((c) => c.remove()); charts = [];
    const days = { '3mo': 92, '6mo': 183, '1y': 365, '2y': 730, '5y': 1826 }[range];
    const from = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
    const pts = f.points.filter((p) => p.time >= from);
    const ch = baseChart($('#ch-main'), 420);
    const s = ch.addAreaSeries({ lineColor: css('--accent'), topColor: 'rgba(51,140,237,0.28)', bottomColor: 'rgba(51,140,237,0.02)', lineWidth: 2 });
    s.setData(pts);
    ch.timeScale().fitContent();
    charts = [ch];
    const legend = (time) => {
      const p = pts.find((x) => x.time === time) || pts[pts.length - 1];
      if (!p) return;
      const chg = pts[0] ? ((p.value - pts[0].value) / pts[0].value) * 100 : null;
      $('#ch-legend').innerHTML = `<span><b>${esc(p.time)}</b></span><span>NAV <b>₹${num(p.value, 4)}</b></span><span>Since start of view ${pct(chg)}</span>`;
    };
    legend(null);
    ch.subscribeCrosshairMove((p) => legend(p.time || null));
    $('#ch-info').innerHTML = [['NAV', `₹${num(f.nav, 4)}`], ['As of', esc(f.navDate)], ['1 month', pct(f.ret1m)], ['3 months', pct(f.ret3m)], ['1 year', pct(f.ret1y)], ['3 years', pct(f.ret3y)]]
      .map(([k, v]) => `<div class="kpi"><div class="k">${k}</div><div class="v">${v}</div></div>`).join('');
  }

  // ---------- boot ----------
  loadScan();
})();
