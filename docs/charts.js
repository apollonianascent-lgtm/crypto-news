/* Crypto Charts terminal: Lightweight Charts + Coinbase Exchange public data */
(function () {
  'use strict';

  const COINS = ['BTC', 'SOL', 'ZEC', 'ALGO', 'MON', 'GRASS', 'ENA', 'ZRO'];
  const NAMES = { BTC: 'Bitcoin', SOL: 'Solana', ZEC: 'Zcash', ALGO: 'Algorand', MON: 'Monad', GRASS: 'Grass', ENA: 'Ethena', ZRO: 'LayerZero' };
  const TFS = {
    '1m': { sec: 60, gran: 60, label: '1m' },
    '5m': { sec: 300, gran: 300, label: '5m' },
    '15m': { sec: 900, gran: 900, label: '15m' },
    '1h': { sec: 3600, gran: 3600, label: '1h' },
    '4h': { sec: 14400, gran: 3600, agg: 4, label: '4h' },
    '1D': { sec: 86400, gran: 86400, label: '1D' },
  };
  const TF_KEYS = Object.keys(TFS);
  const REST = 'https://api.exchange.coinbase.com';
  const WS_URL = 'wss://ws-feed.exchange.coinbase.com';
  const DEFAULT_PANES = [
    { coin: 'BTC', tf: '1h' }, { coin: 'SOL', tf: '1h' }, { coin: 'ZEC', tf: '1h' }, { coin: 'MON', tf: '1h' },
  ];
  const DEFAULT_IND = { vol: true, ema20: true, ema50: true, ema200: true, rsi: true, trend: true, structure: false, heat: false };
  const BULL = '#3fb950', BEAR = '#f85149';
  const ST_PERIOD = 10, ST_MULT = 3, PIVOT_LR = 5, MAX_BOS = 8;
  const EMA_COLORS = { ema20: '#f7b731', ema50: '#4ea1ff', ema200: '#c084fc' };
  const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
  const FIB_COLORS = ['#9aa0a6', '#f85149', '#f7b731', '#3fb950', '#2dd4bf', '#4ea1ff', '#9aa0a6'];
  const LS = { layout: 'cn_charts_layout_v1', panes: 'cn_charts_panes_v1', draw: (c) => 'cn_charts_draw_v1_' + c };

  const $ = (id) => document.getElementById(id);
  const store = {
    get(k, fb) { try { const v = localStorage.getItem(k); return v == null ? fb : JSON.parse(v); } catch (e) { return fb; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } },
  };

  /* ---------- formatting ---------- */
  // Coinbase quote increments: BTC/SOL/ZEC 0.01, GRASS/ZRO 0.0001, ALGO/ENA 0.00001, MON 0.000001
  const COIN_DECIMALS = { BTC: 2, SOL: 2, ZEC: 2, ALGO: 5, MON: 6, GRASS: 4, ENA: 5, ZRO: 4 };
  let fmtCoin = null; // coin whose precision the axis/labels should use (set per pane before formatting)
  function decimalsFor(p) {
    if (fmtCoin && COIN_DECIMALS[fmtCoin]) return COIN_DECIMALS[fmtCoin];
    const a = Math.abs(p);
    if (!isFinite(a) || a === 0) return 2;
    if (a >= 1000) return 2;
    if (a >= 100) return 2;
    if (a >= 1) return 4;
    if (a >= 0.1) return 5;
    if (a >= 0.001) return 6;
    return 8;
  }
  function fmtPrice(p, ref) {
    if (p == null || !isFinite(p)) return '—';
    const d = decimalsFor(ref != null ? ref : p);
    return p.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function fmtVol(v) {
    if (v == null || !isFinite(v)) return '—';
    if (v >= 1e9) return (v / 1e9).toFixed(2) + 'B';
    if (v >= 1e6) return (v / 1e6).toFixed(2) + 'M';
    if (v >= 1e3) return (v / 1e3).toFixed(2) + 'K';
    return v.toFixed(v >= 10 ? 1 : 3);
  }
  const NY = 'America/New_York';
  const fmtTick = {
    time: new Intl.DateTimeFormat('en-US', { timeZone: NY, hour: '2-digit', minute: '2-digit', hour12: false }),
    day: new Intl.DateTimeFormat('en-US', { timeZone: NY, month: 'short', day: 'numeric' }),
    month: new Intl.DateTimeFormat('en-US', { timeZone: NY, month: 'short' }),
    year: new Intl.DateTimeFormat('en-US', { timeZone: NY, year: 'numeric' }),
    full: new Intl.DateTimeFormat('en-US', { timeZone: NY, month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }),
  };
  function tickMarkFormatter(time, type) {
    const d = new Date(time * 1000);
    if (type === 0) return fmtTick.year.format(d);
    if (type === 1) return fmtTick.month.format(d);
    if (type === 2) return fmtTick.day.format(d);
    return fmtTick.time.format(d).replace('24:', '00:');
  }
  function timeFormatter(time) { return fmtTick.full.format(new Date(time * 1000)).replace('24:', '00:') + ' ET'; }

  /* ---------- indicators ---------- */
  function emaCalc(vals, n) {
    const out = new Array(vals.length).fill(null);
    if (vals.length < n) return out;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += vals[i];
    let prev = sum / n;
    out[n - 1] = prev;
    const k = 2 / (n + 1);
    for (let i = n; i < vals.length; i++) { prev = vals[i] * k + prev * (1 - k); out[i] = prev; }
    return out;
  }
  function rsiCalc(vals, n) {
    const out = new Array(vals.length).fill(null);
    if (vals.length <= n) return out;
    let g = 0, l = 0;
    for (let i = 1; i <= n; i++) { const d = vals[i] - vals[i - 1]; if (d >= 0) g += d; else l -= d; }
    let ag = g / n, al = l / n;
    const rv = () => (al === 0 ? (ag === 0 ? 50 : 100) : 100 - 100 / (1 + ag / al));
    out[n] = rv();
    for (let i = n + 1; i < vals.length; i++) {
      const d = vals[i] - vals[i - 1];
      ag = (ag * (n - 1) + (d > 0 ? d : 0)) / n;
      al = (al * (n - 1) + (d < 0 ? -d : 0)) / n;
      out[i] = rv();
    }
    return out;
  }

  /* ---------- Supertrend (ATR 10, multiplier 3, Wilder/RMA ATR) ---------- */
  // Returns { line: number|null[], dir: 1 (bullish) | -1 (bearish) | 0 (not ready)[] }
  function supertrendCalc(cs, period, mult) {
    const n = cs.length;
    const line = new Array(n).fill(null);
    const dir = new Array(n).fill(0);
    if (n <= period) return { line, dir };
    const tr = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      const hl = cs[i].high - cs[i].low;
      if (i === 0) { tr[i] = hl; continue; }
      const pc = cs[i - 1].close;
      tr[i] = Math.max(hl, Math.abs(cs[i].high - pc), Math.abs(cs[i].low - pc));
    }
    let atr = 0;
    for (let i = 0; i < period; i++) atr += tr[i];
    atr /= period;
    let fUp = null, fLo = null, prevDir = 0;
    for (let i = period - 1; i < n; i++) {
      if (i >= period) atr = (atr * (period - 1) + tr[i]) / period;
      const hl2 = (cs[i].high + cs[i].low) / 2;
      const bUp = hl2 + mult * atr;
      const bLo = hl2 - mult * atr;
      if (fUp == null) {
        fUp = bUp; fLo = bLo;
        prevDir = cs[i].close >= hl2 ? 1 : -1;
      } else {
        const prevClose = cs[i - 1].close;
        const pUp = fUp, pLo = fLo;
        // trailing bands: only tighten unless the previous close broke the band
        fUp = (bUp < pUp || prevClose > pUp) ? bUp : pUp;
        fLo = (bLo > pLo || prevClose < pLo) ? bLo : pLo;
        let d = prevDir;
        if (prevDir === -1 && cs[i].close > pUp) d = 1;
        else if (prevDir === 1 && cs[i].close < pLo) d = -1;
        prevDir = d;
      }
      dir[i] = prevDir;
      line[i] = prevDir === 1 ? fLo : fUp;
    }
    return { line, dir };
  }

  /* ---------- Market structure (pivots left/right = 5) ---------- */
  // A swing at bar i is only confirmed once 'right' later bars exist (no look-ahead repaint).
  // Returns { swings: [{ i, kind: 'high'|'low', price, label }], bos: [{ from, to, price, dir }] }
  function structureCalc(cs, lr) {
    const n = cs.length;
    const swings = [];
    const bosAll = [];
    let prevHigh = null, prevLow = null;
    let lastHigh = null, lastLow = null; // most recent confirmed swing, with broken flag
    for (let j = 0; j < n; j++) {
      const p = j - lr;
      if (p >= lr) {
        let isHigh = true, isLow = true;
        for (let k = p - lr; k <= p + lr && (isHigh || isLow); k++) {
          if (k === p) continue;
          // ties: keep the first bar of a plateau (strict on the left, tolerant on the right)
          if (k < p ? cs[k].high >= cs[p].high : cs[k].high > cs[p].high) isHigh = false;
          if (k < p ? cs[k].low <= cs[p].low : cs[k].low < cs[p].low) isLow = false;
        }
        if (isHigh) {
          let label = null;
          if (prevHigh) label = cs[p].high > prevHigh.price ? 'HH' : cs[p].high < prevHigh.price ? 'LH' : null;
          const sw = { i: p, kind: 'high', price: cs[p].high, label, broken: false };
          swings.push(sw); prevHigh = sw; lastHigh = sw;
        }
        if (isLow) {
          let label = null;
          if (prevLow) label = cs[p].low > prevLow.price ? 'HL' : cs[p].low < prevLow.price ? 'LL' : null;
          const sw = { i: p, kind: 'low', price: cs[p].low, label, broken: false };
          swings.push(sw); prevLow = sw; lastLow = sw;
        }
      }
      // Break of structure: candle close beyond the most recent confirmed swing (once per swing)
      const c = cs[j].close;
      if (lastHigh && !lastHigh.broken && j >= lastHigh.i + lr && c > lastHigh.price) {
        lastHigh.broken = true;
        bosAll.push({ from: lastHigh.i, to: j, price: lastHigh.price, dir: 1 });
      }
      if (lastLow && !lastLow.broken && j >= lastLow.i + lr && c < lastLow.price) {
        lastLow.broken = true;
        bosAll.push({ from: lastLow.i, to: j, price: lastLow.price, dir: -1 });
      }
    }
    return { swings, bos: bosAll.slice(-MAX_BOS) };
  }

  /* ---------- Heatmap Volume ---------- */
  // Ordered from lowest to highest volume. Pine's default standard deviation is population-based.
  const HEAT_LEN = 610, HEAT_MIN = 20;
  const HEAT_LEVELS = [
    { label: 'Low', color: '#1f9cac', rule: 'z ≤ -0.5' },
    { label: 'Normal', color: '#a0d6dc', rule: '-0.5 < z ≤ 1' },
    { label: 'Medium', color: '#ffcf03', rule: '1 < z ≤ 2.5' },
    { label: 'High', color: '#ff7800', rule: '2.5 < z ≤ 4' },
    { label: 'Extra High', color: '#ff0000', rule: '4 < z' },
  ];
  const HEAT_TIP = 'Heatmap Volume: volume compared with up to 610 bars (adaptive with shorter history). Colors from low to high: ' +
    HEAT_LEVELS.map((l) => l.label + ' (' + l.rule + ')').join(', ');
  const HEAT_KEY = '<span class="heatkey" aria-label="Heatmap Volume colors from low to high">' +
    HEAT_LEVELS.map((l) => '<i style="background:' + l.color + '" title="' + l.label + ': ' + l.rule + '"></i>').join('') + '</span>';

  function heatLevel(z) {
    return z > 4 ? 4 : z > 2.5 ? 3 : z > 1 ? 2 : z > -0.5 ? 1 : 0;
  }

  function heatCalc(cs) {
    const out = new Array(cs.length);
    const vol = (i) => { const v = +cs[i].volume; return isFinite(v) && v > 0 ? v : 0; };
    let sum = 0, sumSq = 0;
    for (let i = 0; i < cs.length; i++) {
      const v = vol(i);
      const start = Math.max(0, i - HEAT_LEN + 1);
      const n = i - start + 1;
      sum += v; sumSq += v * v;
      if (i >= HEAT_LEN) { const old = vol(i - HEAT_LEN); sum -= old; sumSq -= old * old; }
      // Recompute occasionally to limit floating-point drift during long live sessions.
      if (i > 0 && i % 512 === 0) {
        sum = 0; sumSq = 0;
        for (let j = start; j <= i; j++) { const x = vol(j); sum += x; sumSq += x * x; }
      }
      const mean = sum / n;
      let variance = sumSq / n - mean * mean;
      if (variance <= 1e-12 * Math.max(1, mean * mean)) variance = 0;
      const std = Math.sqrt(variance);
      const z = std > 0 ? (v - mean) / std : 0;
      // The first few bars have too little history to classify reliably.
      if (i + 1 < HEAT_MIN) out[i] = null;
      else out[i] = { z, level: heatLevel(z), n };
    }
    // Very short histories: use all available bars if the whole chart is under the minimum.
    if (cs.length < HEAT_MIN && cs.length > 0) {
      const mean = cs.reduce((a, c, i) => a + vol(i), 0) / cs.length;
      const std = Math.sqrt(cs.reduce((a, c, i) => a + (vol(i) - mean) ** 2, 0) / cs.length);
      for (let i = 0; i < cs.length; i++) {
        const z = std > 0 ? (vol(i) - mean) / std : 0;
        out[i] = { z, level: heatLevel(z), n: cs.length };
      }
    }
    return out;
  }

  /* ---------- data ---------- */
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
  async function fetchJson(url) {
    // Coinbase public REST allows ~10 req/s per IP; rapid coin/timeframe switching can hit 429.
    // Retry those (and transient 5xx) with a short backoff instead of failing the chart.
    for (let attempt = 0; ; attempt++) {
      const r = await fetch(url, { cache: 'no-store' });
      if (r.ok) return r.json();
      if ((r.status === 429 || r.status >= 500) && attempt < 3) { await sleep(500 * Math.pow(2, attempt) + Math.random() * 300); continue; }
      throw new Error('HTTP ' + r.status);
    }
  }
  // Coinbase rows: [time, low, high, open, close, volume], newest first, max 300 per request.
  async function fetchRange(coin, gran, start, end) {
    const u = REST + '/products/' + coin + '-USD/candles?granularity=' + gran +
      '&start=' + new Date(start * 1000).toISOString() + '&end=' + new Date(end * 1000).toISOString();
    const rows = await fetchJson(u);
    if (!Array.isArray(rows)) throw new Error('Bad candle response');
    return rows;
  }
  // Short-lived cache + in-flight sharing: re-selecting a coin/timeframe (or showing the same
  // coin in several panes) reuses recent candles instead of re-requesting every page.
  const candleCache = new Map();
  const CANDLE_TTL = 20000;
  function loadCandles(coin, tfKey) {
    const key = coin + '|' + tfKey;
    const hit = candleCache.get(key);
    if (hit && Date.now() - hit.at < CANDLE_TTL) return hit.promise.then((a) => a.map((c) => ({ ...c })));
    const promise = fetchCandles(coin, tfKey);
    candleCache.set(key, { at: Date.now(), promise });
    promise.catch(() => { if (candleCache.get(key) && candleCache.get(key).promise === promise) candleCache.delete(key); });
    if (candleCache.size > 40) { const oldest = candleCache.keys().next().value; candleCache.delete(oldest); }
    return promise.then((a) => a.map((c) => ({ ...c })));
  }
  async function fetchCandles(coin, tfKey) {
    const tf = TFS[tfKey];
    const pages = tf.agg ? 4 : 2;
    const now = Math.floor(Date.now() / 1000);
    const span = tf.gran * 299;
    const reqs = [];
    for (let p = 0; p < pages; p++) {
      const end = now - p * span;
      reqs.push(fetchRange(coin, tf.gran, end - span, end).catch((e) => { if (p === 0) throw e; return []; }));
    }
    const parts = await Promise.all(reqs);
    const map = new Map();
    for (const rows of parts) for (const r of rows) {
      const t = +r[0];
      if (!isFinite(t)) continue;
      map.set(t, { time: t, open: +r[3], high: +r[2], low: +r[1], close: +r[4], volume: +r[5] || 0 });
    }
    let arr = [...map.values()].sort((a, b) => a.time - b.time);
    if (tf.agg) arr = aggregate(arr, tf.sec);
    return continuous(arr, tf.sec);
  }
  function aggregate(arr, sec) {
    const out = [];
    let cur = null;
    for (const c of arr) {
      const b = Math.floor(c.time / sec) * sec;
      if (!cur || cur.time !== b) {
        cur = { time: b, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume };
        out.push(cur);
      } else {
        cur.high = Math.max(cur.high, c.high); cur.low = Math.min(cur.low, c.low);
        cur.close = c.close; cur.volume += c.volume;
      }
    }
    return out;
  }
  async function loadStats(coin) {
    const s = await fetchJson(REST + '/products/' + coin + '-USD/stats');
    return { open: +s.open, last: +s.last };
  }

  // Coinbase omits buckets with no trades (ZRO 1m: ~40% of minutes missing, ~half of the
  // rest are single-trade dojis), so thin coins render as scattered dashes.
  // Fill empty buckets with flat zero-volume candles at the previous close and open each
  // candle at the previous close, so every price change shows as a visible candle body.
  function continuous(arr, sec) {
    if (arr.length < 2) return arr;
    const out = [{ ...arr[0] }];
    for (let i = 1; i < arr.length; i++) {
      let prev = out[out.length - 1];
      let t = prev.time + sec;
      let guard = 0;
      while (t < arr[i].time && guard < 3000) {
        out.push({ time: t, open: prev.close, high: prev.close, low: prev.close, close: prev.close, volume: 0, filled: true });
        t += sec; guard++;
      }
      prev = out[out.length - 1];
      const c = { ...arr[i] };
      c.open = prev.close;
      c.high = Math.max(c.high, c.open);
      c.low = Math.min(c.low, c.open);
      out.push(c);
    }
    return out;
  }

  /* ---------- drawings storage (per coin) ---------- */
  function getDrawings(coin) {
    const d = store.get(LS.draw(coin), []);
    return Array.isArray(d) ? d.filter((x) => x && typeof x === 'object' && x.type) : [];
  }
  function setDrawings(coin, list) { store.set(LS.draw(coin), list); }

  /* ---------- state ---------- */
  let layout = store.get(LS.layout, 1);
  if (![1, 2, 4].includes(layout)) layout = 1;
  let savedPanes = store.get(LS.panes, null);
  if (!Array.isArray(savedPanes)) savedPanes = [];
  const paneCfg = DEFAULT_PANES.map((d, i) => {
    const s = savedPanes[i] || {};
    return {
      coin: COINS.includes(s.coin) ? s.coin : d.coin,
      tf: TF_KEYS.includes(s.tf) ? s.tf : d.tf,
      ind: Object.assign({}, DEFAULT_IND, s.ind && typeof s.ind === 'object' ? s.ind : {}),
    };
  });
  function savePanes() { store.set(LS.panes, paneCfg); }
  let activeIdx = 0;
  let tool = 'cursor';
  const panes = [];

  const visibleCount = () => layout;

  /* ---------- pane DOM ---------- */
  function buildPaneDom(i) {
    const el = document.createElement('section');
    el.className = 'pane';
    el.dataset.idx = String(i);
    el.setAttribute('aria-label', 'Chart ' + (i + 1));
    el.innerHTML =
      '<div class="phead">' +
        '<select class="coinpick" aria-label="Coin for chart ' + (i + 1) + '">' +
          COINS.map((c) => '<option value="' + c + '">' + c + '</option>').join('') +
        '</select>' +
        '<span class="pair">/ USD · Coinbase</span>' +
        '<div class="tfs" role="group" aria-label="Timeframe">' +
          TF_KEYS.map((t) => '<button type="button" data-tf="' + t + '" aria-pressed="false">' + t + '</button>').join('') +
        '</div>' +
        '<div class="inds" role="group" aria-label="Indicators">' +
          '<button type="button" data-ind="vol" aria-pressed="false" title="Volume">Vol</button>' +
          '<button type="button" data-ind="heat" aria-pressed="false" title="' + HEAT_TIP + '">Heat</button>' +
          '<button type="button" data-ind="ema20" aria-pressed="false" title="EMA 20">EMA 20</button>' +
          '<button type="button" data-ind="ema50" aria-pressed="false" title="EMA 50">EMA 50</button>' +
          '<button type="button" data-ind="ema200" aria-pressed="false" title="EMA 200">EMA 200</button>' +
          '<button type="button" data-ind="rsi" aria-pressed="false" title="RSI 14">RSI</button>' +
          '<span class="isep" aria-hidden="true"></span>' +
          '<button type="button" data-ind="trend" aria-pressed="false" title="Trend: Supertrend (ATR 10, multiplier 3) with Bullish/Bearish flips">Trend</button>' +
          '<button type="button" data-ind="structure" aria-pressed="false" title="Structure: swing labels HH / HL / LH / LL and Break of Structure (BOS)">Structure</button>' +
          '<span class="isep" aria-hidden="true"></span>' +
          '<button type="button" class="fitbtn" title="Reset zoom: fit the latest candles and auto-scale price (or double-click the chart)" aria-label="Reset zoom">Auto</button>' +
        '</div>' +
        '<div class="quote"><span class="live" title="Live"></span><span class="px">—</span><span class="chg"></span></div>' +
      '</div>' +
      '<div class="charts">' +
        '<div class="mainwrap"><div class="mainchart"></div><canvas class="draw" aria-hidden="true"></canvas><div class="legend"></div>' +
        '<div class="dstool" hidden role="toolbar" aria-label="Selected drawing style"></div>' +
        '<div class="drawhint" hidden aria-hidden="true"></div></div>' +
        '<div class="rsiwrap"><div class="rsichart"></div><div class="rsilabel">RSI 14 <b></b></div></div>' +
        '<div class="status" hidden></div>' +
      '</div>';
    return el;
  }

  const baseChartOpts = () => ({
    layout: { background: { type: 'solid', color: 'rgba(0,0,0,0)' }, textColor: '#a3a3a3', fontSize: 11 },
    grid: { vertLines: { color: 'rgba(255,255,255,0.045)' }, horzLines: { color: 'rgba(255,255,255,0.045)' } },
    rightPriceScale: { borderColor: '#242424', scaleMargins: { top: 0.08, bottom: 0.22 } },
    timeScale: { borderColor: '#242424', timeVisible: true, secondsVisible: false, rightOffset: 6, barSpacing: 7, tickMarkFormatter },
    crosshair: { mode: 0, vertLine: { color: 'rgba(255,255,255,0.3)', labelBackgroundColor: '#2a2a2a' }, horzLine: { color: 'rgba(255,255,255,0.3)', labelBackgroundColor: '#2a2a2a' } },
    localization: { timeFormatter },
    handleScroll: true,
    handleScale: true,
  });

  class Pane {
    constructor(i, el) {
      this.i = i;
      this.el = el;
      this.cfg = paneCfg[i];
      this.candles = [];
      this.loadSeq = 0;
      this.dayOpen = null;
      this.lastPrice = null;
      this.pending = null; // first point while drawing
      this.hover = null;
      this.selected = -1;
      this.hoverHit = null;
      this.drag = null;
      this.rafDraw = 0;
      this.mainEl = el.querySelector('.mainchart');
      this.rsiEl = el.querySelector('.rsichart');
      this.rsiWrap = el.querySelector('.rsiwrap');
      this.canvas = el.querySelector('.draw');
      this.legend = el.querySelector('.legend');
      this.status = el.querySelector('.status');
      this.ctx = this.canvas.getContext('2d');
      this.styleBar = el.querySelector('.dstool');
      this.drawHint = el.querySelector('.drawhint');
      this.pointerType = 'mouse';
      this.buildStyleBar();

      const o = baseChartOpts();
      this.chart = LightweightCharts.createChart(this.mainEl, o);
      this.candleSeries = this.chart.addCandlestickSeries({
        upColor: '#26a69a', downColor: '#ef5350', borderVisible: false, wickUpColor: '#26a69a', wickDownColor: '#ef5350',
      });
      this.volSeries = this.chart.addHistogramSeries({ priceFormat: { type: 'volume' }, priceScaleId: 'vol', lastValueVisible: false, priceLineVisible: false });
      this.chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.84, bottom: 0 }, visible: false });
      this.ema = {};
      for (const k of ['ema20', 'ema50', 'ema200']) {
        this.ema[k] = this.chart.addLineSeries({ color: EMA_COLORS[k], lineWidth: k === 'ema200' ? 2 : 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
      }
      // Supertrend: one line series per regime so the line never connects across a flip
      const stOpts = { lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, visible: false };
      this.stBull = this.chart.addLineSeries(Object.assign({ color: BULL }, stOpts));
      this.stBear = this.chart.addLineSeries(Object.assign({ color: BEAR }, stOpts));
      this.st = null;
      this.ms = null;
      const ro = baseChartOpts();
      ro.rightPriceScale = { borderColor: '#242424', scaleMargins: { top: 0.12, bottom: 0.12 } };
      ro.timeScale = Object.assign({}, ro.timeScale, { visible: true });
      this.rsiChart = LightweightCharts.createChart(this.rsiEl, ro);
      this.rsiSeries = this.rsiChart.addLineSeries({ color: '#e879f9', lineWidth: 1, priceLineVisible: false, lastValueVisible: true });
      this.rsiSeries.createPriceLine({ price: 70, color: 'rgba(248,81,73,.6)', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '' });
      this.rsiSeries.createPriceLine({ price: 30, color: 'rgba(63,185,80,.6)', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '' });
      this.rsiSeries.applyOptions({ autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }) });

      this.syncScales();
      this.bindEvents();
      this.applyIndicatorVisibility();

      const resize = () => this.resize();
      this.ro = new ResizeObserver(resize);
      this.ro.observe(this.mainEl);
      this.ro.observe(this.rsiEl);
    }

    get coin() { return this.cfg.coin; }
    get tf() { return this.cfg.tf; }
    isVisible() { return this.i < visibleCount(); }

    syncScales() {
      let lock = false;
      const link = (src, dst) => {
        src.timeScale().subscribeVisibleLogicalRangeChange((r) => {
          if (lock || !r) return;
          lock = true;
          try { dst.timeScale().setVisibleLogicalRange(r); } catch (e) { /* ignore */ }
          lock = false;
          this.scheduleStructureRefresh();
          this.scheduleDraw();
        });
      };
      link(this.chart, this.rsiChart);
      link(this.rsiChart, this.chart);
      // crosshair sync
      let chLock = false;
      this.chart.subscribeCrosshairMove((p) => {
        this.updateLegend(p && p.time != null ? p.time : null);
        if (chLock) return;
        chLock = true;
        try {
          if (p && p.time != null && this.cfg.ind.rsi) {
            const v = this.rsiAt(p.time);
            if (v != null) this.rsiChart.setCrosshairPosition(v, p.time, this.rsiSeries);
          } else this.rsiChart.clearCrosshairPosition();
        } catch (e) { /* ignore */ }
        chLock = false;
      });
    }

    rsiAt(time) {
      const idx = this.candles.findIndex((c) => c.time === time);
      return idx >= 0 && this.rsiVals ? this.rsiVals[idx] : null;
    }

    resize() {
      const mw = this.mainEl.clientWidth, mh = this.mainEl.clientHeight;
      if (mw > 0 && mh > 0) this.chart.resize(mw, mh);
      const rw = this.rsiEl.clientWidth, rh = this.rsiEl.clientHeight;
      if (rw > 0 && rh > 0) this.rsiChart.resize(rw, rh);
      this.alignScales();
      this.scheduleDraw();
    }

    alignScales() {
      try { this.legend.style.right = ((this.chart.priceScale('right').width() || 68) + 8) + 'px'; } catch (e) { /* ignore */ }
      try {
        const a = this.chart.priceScale('right').width();
        const b = this.rsiChart.priceScale('right').width();
        const m = Math.max(a, b);
        if (m > 0) {
          this.chart.applyOptions({ rightPriceScale: { minimumWidth: m } });
          this.rsiChart.applyOptions({ rightPriceScale: { minimumWidth: m } });
        }
      } catch (e) { /* ignore */ }
    }

    bindEvents() {
      this.el.addEventListener('pointerdown', () => setActive(this.i), true);
      const sel = this.el.querySelector('.coinpick');
      sel.value = this.coin;
      sel.addEventListener('change', () => { this.cfg.coin = sel.value; this.selected = -1; savePanes(); this.pending = null; this.queueLoad(); refreshDrawModes(); });
      this.el.querySelectorAll('.tfs button').forEach((b) => b.addEventListener('click', () => {
        if (b.dataset.tf === this.tf) return;
        this.cfg.tf = b.dataset.tf; savePanes(); this.pending = null;
        this.el.querySelectorAll('.tfs button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.tf === this.tf)));
        this.queueLoad();
      }));
      this.el.querySelectorAll('.inds button').forEach((b) => b.addEventListener('click', () => {
        const k = b.dataset.ind;
        this.cfg.ind[k] = !this.cfg.ind[k];
        savePanes();
        this.applyIndicatorVisibility();
        this.renderIndicators();
        this.updateLegend(null);
        this.scheduleDraw();
        requestAnimationFrame(() => this.resize());
      }));
      this.el.querySelector('.fitbtn').addEventListener('click', () => { setActive(this.i); this.resetView(); });
      const cv = this.canvas;
      cv.addEventListener('pointerdown', (e) => this.onDrawDown(e));
      cv.addEventListener('pointermove', (e) => this.onDrawMove(e));
      cv.addEventListener('pointerleave', () => { if (this.hover) { this.hover = null; this.scheduleDraw(); } });
      const wrap = this.el.querySelector('.mainwrap');
      this.wrap = wrap;
      wrap.addEventListener('dblclick', (e) => {
        if (e.target && e.target.closest && e.target.closest('.dstool')) return;
        if (tool !== 'cursor' || this.drag) return;
        this.resetView();
      });
      wrap.addEventListener('pointerdown', (e) => this.onEditDown(e), true);
      wrap.addEventListener('pointermove', (e) => this.onEditMove(e), true);
      wrap.addEventListener('pointerup', (e) => this.onEditUp(e), true);
      wrap.addEventListener('pointercancel', (e) => this.onEditUp(e), true);
      wrap.addEventListener('pointerleave', () => { if (this.hoverHit && !this.drag) { this.hoverHit = null; wrap.style.cursor = ''; this.scheduleDraw(); } });
    }

    applyIndicatorVisibility() {
      const ind = this.cfg.ind;
      this.volSeries.applyOptions({ visible: !!(ind.vol || ind.heat) });
      for (const k of ['ema20', 'ema50', 'ema200']) this.ema[k].applyOptions({ visible: !!ind[k] });
      this.rsiWrap.hidden = !ind.rsi;
      this.chart.applyOptions({ timeScale: { visible: !ind.rsi } });
      this.stBull.applyOptions({ visible: !!ind.trend });
      this.stBear.applyOptions({ visible: !!ind.trend });
      this.el.querySelectorAll('.inds button').forEach((b) => b.setAttribute('aria-pressed', String(!!ind[b.dataset.ind])));
      this.el.querySelectorAll('.tfs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tf === this.tf)));
      this.el.querySelector('.coinpick').value = this.coin;
    }

    setStatus(msg, retry) {
      if (!msg) { this.status.hidden = true; return; }
      this.status.hidden = false;
      this.status.textContent = msg;
      if (retry) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'tbtn'; b.textContent = 'Retry';
        b.onclick = () => { candleCache.delete(this.coin + '|' + this.tf); this.load(true); };
        this.status.appendChild(document.createElement('br'));
        this.status.appendChild(b);
      }
    }

    // Structure labels are decluttered by pixel spacing, so re-space them after zoom/pan.
    scheduleStructureRefresh() {
      if (!this.cfg.ind.structure || this.structRaf) return;
      this.structRaf = requestAnimationFrame(() => { this.structRaf = 0; if (this.candles.length) this.renderTrendStructure(); });
    }

    defaultVisibleRange() {
      const n = this.candles.length;
      const show = Math.min(n, window.innerWidth < 760 ? 90 : 160);
      return { from: n - show, to: n + 6 };
    }

    resetView() {
      if (!this.candles.length) return;
      try {
        this.chart.priceScale('right').applyOptions({ autoScale: true });
        this.chart.timeScale().setVisibleLogicalRange(this.defaultVisibleRange());
        this.rsiChart.timeScale().setVisibleLogicalRange(this.defaultVisibleRange());
      } catch (e) { /* ignore */ }
      this.scheduleDraw();
    }

    // Coalesce bursts of coin/timeframe changes: invalidate any in-flight response right away,
    // then load only the final selection.
    queueLoad() {
      this.loadSeq++;
      this.setStatus('Loading ' + this.coin + ' ' + this.tf + '…');
      clearTimeout(this.loadTimer);
      this.loadTimer = setTimeout(() => { this.loadTimer = 0; this.load(true); }, 180);
    }

    async load(resetView) {
      clearTimeout(this.loadTimer);
      const seq = ++this.loadSeq;
      const coin = this.coin, tf = this.tf;
      this.setStatus('Loading ' + coin + ' ' + tf + '…');
      try {
        const [candles, stats] = await Promise.all([loadCandles(coin, tf), loadStats(coin).catch(() => null)]);
        if (seq !== this.loadSeq) return;
        if (!candles.length) throw new Error('No candles');
        this.candles = candles;
        this.dayOpen = stats && isFinite(stats.open) ? stats.open : null;
        this.lastPrice = candles[candles.length - 1].close;
        const ref = this.lastPrice;
        fmtCoin = coin;
        const d = decimalsFor(ref);
        const pf = { type: 'price', precision: d, minMove: Math.pow(10, -d) };
        this.candleSeries.applyOptions({ priceFormat: pf });
        for (const k of Object.keys(this.ema)) this.ema[k].applyOptions({ priceFormat: pf });
        this.candleSeries.setData(candles.map((c) => ({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close })));
        this.renderIndicators();
        if (resetView) this.chart.timeScale().setVisibleLogicalRange(this.defaultVisibleRange());
        this.setStatus(null);
        this.updateQuote();
        this.updateLegend(null);
        this.applyIndicatorVisibility();
        requestAnimationFrame(() => { this.resize(); this.scheduleDraw(); });
        this.loaded = { coin, tf };
      } catch (e) {
        if (seq !== this.loadSeq) return;
        this.setStatus('Could not load ' + coin + ' data. ' + (e && e.message ? e.message : ''), true);
      }
    }

    renderIndicators() {
      const cs = this.candles;
      if (!cs.length) return;
      const closes = cs.map((c) => c.close);
      const heat = !!this.cfg.ind.heat;
      this.heatVals = heat ? heatCalc(cs) : null;
      this.volSeries.setData(cs.map((c, i) => {
        if (heat) {
          const hv = this.heatVals[i];
          return { time: c.time, value: c.volume, color: hv ? HEAT_LEVELS[hv.level].color : 'rgba(160,160,160,.4)' };
        }
        return { time: c.time, value: c.volume, color: c.close >= c.open ? 'rgba(38,166,154,.5)' : 'rgba(239,83,80,.5)' };
      }));
      this.emaVals = {};
      for (const [k, n] of [['ema20', 20], ['ema50', 50], ['ema200', 200]]) {
        const v = emaCalc(closes, n);
        this.emaVals[k] = v;
        const data = [];
        for (let i = 0; i < cs.length; i++) data.push(v[i] == null ? { time: cs[i].time } : { time: cs[i].time, value: v[i] });
        this.ema[k].setData(data);
      }
      const r = rsiCalc(closes, 14);
      this.rsiVals = r;
      this.rsiSeries.setData(cs.map((c, i) => (r[i] == null ? { time: c.time } : { time: c.time, value: r[i] })));
      const lastR = [...r].reverse().find((x) => x != null);
      this.el.querySelector('.rsilabel b').textContent = lastR != null ? lastR.toFixed(2) : '—';
      this.renderTrendStructure();
      this.alignScales();
    }

    /* Supertrend line + merged Bullish/Bearish and HH/HL/LH/LL markers */
    renderTrendStructure() {
      const cs = this.candles;
      if (!cs.length) return;
      const ind = this.cfg.ind;
      this.st = supertrendCalc(cs, ST_PERIOD, ST_MULT);
      this.ms = structureCalc(cs, PIVOT_LR);
      const bull = [], bear = [];
      const markers = [];
      const st = this.st;
      for (let i = 0; i < cs.length; i++) {
        const t = cs[i].time;
        if (st.line[i] == null) { bull.push({ time: t }); bear.push({ time: t }); continue; }
        if (st.dir[i] === 1) { bull.push({ time: t, value: st.line[i] }); bear.push({ time: t }); }
        else { bear.push({ time: t, value: st.line[i] }); bull.push({ time: t }); }
        if (ind.trend && i > 0 && st.dir[i - 1] !== 0 && st.dir[i] !== st.dir[i - 1]) {
          markers.push(st.dir[i] === 1
            ? { time: t, position: 'belowBar', color: BULL, shape: 'arrowUp', text: 'Bullish', _o: 0 }
            : { time: t, position: 'aboveBar', color: BEAR, shape: 'arrowDown', text: 'Bearish', _o: 0 });
        }
      }
      this.stBull.setData(bull);
      this.stBear.setData(bear);
      if (ind.structure) {
        // Declutter: on narrow panes (mobile, 4-chart) skip labels that would overlap a newer one.
        const narrow = (this.mainEl.clientWidth || 1000) < 560;
        const minGap = narrow ? 34 : 22;
        const kept = { high: [], low: [] };
        for (let k = this.ms.swings.length - 1; k >= 0; k--) {
          const sw = this.ms.swings[k];
          if (!sw.label) continue;
          const x = this.timeToX(cs[sw.i].time);
          if (x != null && kept[sw.kind].some((kx) => Math.abs(kx - x) < minGap)) continue;
          if (x != null) kept[sw.kind].push(x);
          const up = sw.label === 'HH' || sw.label === 'HL';
          markers.push({ time: cs[sw.i].time, position: sw.kind === 'high' ? 'aboveBar' : 'belowBar', color: up ? BULL : BEAR, shape: 'circle', text: sw.label, _o: 1 });
        }
      }
      // Lightweight Charts requires markers strictly ascending by time
      markers.sort((a, b) => (a.time - b.time) || (a._o - b._o));
      this.candleSeries.setMarkers(markers.map((m) => ({ time: m.time, position: m.position, color: m.color, shape: m.shape, text: m.text })));
    }

    trendRegime() {
      if (!this.st) return 0;
      for (let i = this.st.dir.length - 1; i >= 0; i--) if (this.st.dir[i] !== 0) return this.st.dir[i];
      return 0;
    }

    /* live trade from websocket */
    onTrade(price, size, tsMs) {
      if (!this.candles.length || !this.loaded || this.loaded.coin !== this.coin) return;
      const sec = TFS[this.tf].sec;
      const t = Math.floor((tsMs || Date.now()) / 1000);
      const bucket = Math.floor(t / sec) * sec;
      const cs = this.candles;
      const last = cs[cs.length - 1];
      let c;
      if (bucket > last.time) {
        let t = last.time + sec, guard = 0;
        while (t < bucket && guard < 3000) {
          const pc = cs[cs.length - 1].close;
          cs.push({ time: t, open: pc, high: pc, low: pc, close: pc, volume: 0, filled: true });
          t += sec; guard++;
        }
        const pc = cs[cs.length - 1].close;
        c = { time: bucket, open: pc, high: Math.max(pc, price), low: Math.min(pc, price), close: price, volume: size || 0 };
        cs.push(c);
        this.candleSeries.setData(cs.map((k) => ({ time: k.time, open: k.open, high: k.high, low: k.low, close: k.close })));
      } else if (bucket === last.time) {
        c = last;
        c.close = price; c.high = Math.max(c.high, price); c.low = Math.min(c.low, price); c.volume += size || 0;
      } else {
        // late trade inside an older bucket: only update price readout
        this.lastPrice = price; this.updateQuote(); return;
      }
      this.lastPrice = price;
      this.candleSeries.update({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close });
      this.liveDirty = true;
      this.scheduleLive();
      this.updateQuote();
    }

    scheduleLive() {
      if (this.liveRaf) return;
      this.liveRaf = requestAnimationFrame(() => {
        this.liveRaf = 0;
        if (!this.liveDirty) return;
        this.liveDirty = false;
        this.renderIndicators();
        this.updateLegend(null);
        this.scheduleDraw();
      });
    }

    /* polling fallback / gap repair: merge latest REST candles */
    async refreshTail() {
      if (!this.candles.length) return this.load(true);
      const seq = this.loadSeq;
      const tf = TFS[this.tf];
      try {
        const now = Math.floor(Date.now() / 1000);
        const rows = await fetchRange(this.coin, tf.gran, now - tf.gran * 299, now);
        if (seq !== this.loadSeq) return;
        let fresh = rows.map((r) => ({ time: +r[0], open: +r[3], high: +r[2], low: +r[1], close: +r[4], volume: +r[5] || 0 })).sort((a, b) => a.time - b.time);
        if (tf.agg) fresh = aggregate(fresh, tf.sec);
        if (!fresh.length) return;
        const map = new Map(this.candles.map((c) => [c.time, c]));
        for (const c of fresh) map.set(c.time, c);
        // keep previously filled (no-trade) buckets that the exchange still omits
        for (const c of this.candles) if (c.filled && !map.has(c.time)) map.set(c.time, c);
        // drop filled buckets inside the refreshed window (continuous() rebuilds them); keep older history
        const freshStart = fresh[0].time;
        const merged = [...map.values()].sort((a, b) => a.time - b.time).filter((c) => !(c.filled && c.time >= freshStart));
        this.candles = continuous(merged, tf.sec);
        this.lastPrice = this.candles[this.candles.length - 1].close;
        this.candleSeries.setData(this.candles.map((c) => ({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close })));
        this.renderIndicators();
        this.updateQuote();
        this.updateLegend(null);
        this.scheduleDraw();
      } catch (e) { /* keep current data */ }
    }

    updateQuote() {
      fmtCoin = this.coin;
      const px = this.el.querySelector('.px');
      const chg = this.el.querySelector('.chg');
      px.textContent = fmtPrice(this.lastPrice);
      if (this.dayOpen && this.lastPrice) {
        const pct = (this.lastPrice - this.dayOpen) / this.dayOpen * 100;
        chg.textContent = (pct >= 0 ? '+' : '') + pct.toFixed(2) + '% 24h';
        chg.className = 'chg ' + (pct >= 0 ? 'up' : 'down');
      } else { chg.textContent = ''; chg.className = 'chg'; }
    }

    updateLegend(time) {
      fmtCoin = this.coin;
      const cs = this.candles;
      if (!cs.length) { this.legend.innerHTML = ''; return; }
      let idx = cs.length - 1;
      if (time != null) { const j = cs.findIndex((c) => c.time === time); if (j >= 0) idx = j; }
      const c = cs[idx];
      const up = c.close >= c.open;
      const ref = c.close;
      let h = '<div class="ohlc ' + (up ? 'up' : 'down') + '"><span><b>' + this.coin + '</b> · ' + this.tf + '</span>' +
        '<span>O <b>' + fmtPrice(c.open, ref) + '</b></span><span>H <b>' + fmtPrice(c.high, ref) + '</b></span>' +
        '<span>L <b>' + fmtPrice(c.low, ref) + '</b></span><span>C <b>' + fmtPrice(c.close, ref) + '</b></span>';
      if (this.cfg.ind.vol || this.cfg.ind.heat) h += '<span>Vol <b>' + fmtVol(c.volume) + '</b></span>';
      if (this.cfg.ind.trend) {
        const rg = this.trendRegime();
        if (rg !== 0) h += '<span class="trendpill ' + (rg === 1 ? 'bull' : 'bear') + '" title="Supertrend (ATR 10, multiplier 3)">' + (rg === 1 ? 'BULLISH' : 'BEARISH') + '</span>';
      }
      h += '</div><div class="iv">';
      for (const [k, lbl] of [['ema20', 'EMA 20'], ['ema50', 'EMA 50'], ['ema200', 'EMA 200']]) {
        if (!this.cfg.ind[k]) continue;
        const v = this.emaVals && this.emaVals[k] ? this.emaVals[k][idx] : null;
        h += '<span style="color:' + EMA_COLORS[k] + '">' + lbl + ' ' + (v == null ? 'n/a' : fmtPrice(v, ref)) + '</span>';
      }
      if (this.cfg.ind.trend && this.st && this.st.line[idx] != null) {
        h += '<span style="color:' + (this.st.dir[idx] === 1 ? BULL : BEAR) + '">Supertrend ' + fmtPrice(this.st.line[idx], ref) + '</span>';
      }
      if (this.cfg.ind.heat && this.heatVals) {
        const hv = this.heatVals[idx];
        const lv = hv ? HEAT_LEVELS[hv.level] : null;
        const tip = HEAT_TIP + (hv ? '. This bar: ' + hv.n + ' bars.' : '');
        h += '<span class="heatlegend" title="' + tip + '"><span style="color:' + (lv ? lv.color : '#a3a3a3') + '">Heat: ' +
          (hv ? lv.label + ' (z ' + (Math.abs(hv.z) < 0.05 ? '0.0' : hv.z.toFixed(1)) + ')' : 'n/a') + '</span>' + HEAT_KEY + '</span>';
      }
      h += '</div>';
      this.legend.innerHTML = h;
      if (this.cfg.ind.rsi && this.rsiVals) {
        const rv = this.rsiVals[idx];
        this.el.querySelector('.rsilabel b').textContent = rv != null ? rv.toFixed(2) : '—';
      }
    }

    /* ---------- coordinate mapping (time <-> x), robust across timeframes ---------- */
    timeToX(t) {
      const cs = this.candles;
      if (!cs.length) return null;
      const ts = this.chart.timeScale();
      const n = cs.length;
      const sec = TFS[this.tf].sec;
      let logical;
      if (t <= cs[0].time) logical = (t - cs[0].time) / sec;
      else if (t >= cs[n - 1].time) logical = n - 1 + (t - cs[n - 1].time) / sec;
      else {
        let lo = 0, hi = n - 1;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cs[mid].time <= t) lo = mid; else hi = mid; }
        const span = cs[hi].time - cs[lo].time || sec;
        logical = lo + (t - cs[lo].time) / span;
      }
      return ts.logicalToCoordinate(logical);
    }
    xToTime(x) {
      const cs = this.candles;
      if (!cs.length) return null;
      const logical = this.chart.timeScale().coordinateToLogical(x);
      if (logical == null) return null;
      const n = cs.length;
      const sec = TFS[this.tf].sec;
      if (logical <= 0) return Math.round(cs[0].time + logical * sec);
      if (logical >= n - 1) return Math.round(cs[n - 1].time + (logical - (n - 1)) * sec);
      const lo = Math.floor(logical), f = logical - lo;
      return Math.round(cs[lo].time + f * (cs[lo + 1].time - cs[lo].time));
    }
    priceToY(p) { return this.candleSeries.priceToCoordinate(p); }
    yToPrice(y) { return this.candleSeries.coordinateToPrice(y); }

    plotArea() {
      const w = this.mainEl.clientWidth, h = this.mainEl.clientHeight;
      let pw = 0, th = 0;
      try { pw = this.chart.priceScale('right').width(); } catch (e) { /* ignore */ }
      try { th = this.cfg.ind.rsi ? 0 : this.chart.timeScale().height(); } catch (e) { /* ignore */ }
      return { w, h, plotW: Math.max(0, w - pw), plotH: Math.max(0, h - th), axisW: pw };
    }

    /* ---------- drawing ---------- */
    scheduleDraw() {
      if (this.rafDraw) return;
      this.rafDraw = requestAnimationFrame(() => { this.rafDraw = 0; this.drawOverlay(); });
    }

    drawOverlay() {
      const cv = this.canvas, ctx = this.ctx;
      const area = this.plotArea();
      const dpr = window.devicePixelRatio || 1;
      if (cv.width !== Math.round(area.w * dpr) || cv.height !== Math.round(area.h * dpr)) {
        cv.width = Math.round(area.w * dpr); cv.height = Math.round(area.h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, area.w, area.h);
      if (!this.candles.length) { this.syncStyleBar(); return; }
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, area.plotW, area.plotH);
      ctx.clip();
      if (this.cfg.ind.structure && this.ms) this.paintBos(area);
      const list = getDrawings(this.coin);
      list.forEach((d, idx) => this.paintDrawing(d, area, false, idx));
      if (this.pending && this.hover) {
        this.paintDrawing({ type: this.pending.type, a: this.pending.a, b: this.hover }, area, true);
      } else if (this.pending) {
        this.paintAnchor(this.pending.a);
      }
      if (tool !== 'cursor' && this.hover && this.i === activeIdx && !this.pending) {
        // small crosshair hint
      }
      ctx.restore();
      // price labels on the axis (outside clip)
      for (const d of getDrawings(this.coin)) this.paintAxisLabels(d, area);
      this.syncStyleBar();
    }

    paintBos(area) {
      const ctx = this.ctx;
      const cs = this.candles;
      ctx.save();
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      const bosLabels = [];
      const narrowBos = (this.mainEl.clientWidth || 1000) < 560;
      for (const b of this.ms.bos) {
        const x1 = this.timeToX(cs[b.from].time), x2 = this.timeToX(cs[b.to].time), y = this.priceToY(b.price);
        if (x1 == null || x2 == null || y == null) continue;
        const col = b.dir === 1 ? BULL : BEAR;
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = hexA(col, 0.85);
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x1, y + 0.5); ctx.lineTo(x2, y + 0.5); ctx.stroke();
        ctx.restore();
        const txt = 'BOS';
        const tw = ctx.measureText(txt).width + 8;
        const lx = Math.max(tw / 2, Math.min((x1 + x2) / 2, area.plotW - tw / 2));
        const ly = b.dir === 1 ? y - 8 : y + 8;
        if (ly < 6 || ly > area.plotH - 6) continue;
        if (narrowBos && bosLabels.some((q) => Math.abs(q[0] - lx) < 30 && Math.abs(q[1] - ly) < 13)) continue;
        bosLabels.push([lx, ly]);
        ctx.fillStyle = 'rgba(0,0,0,.7)';
        ctx.fillRect(lx - tw / 2, ly - 6, tw, 12);
        ctx.fillStyle = col;
        ctx.fillText(txt, lx, ly + 0.5);
      }
      ctx.restore();
    }

    paintAnchor(pt) {
      const x = this.timeToX(pt.t), y = this.priceToY(pt.p);
      if (x == null || y == null) return;
      this.ctx.fillStyle = '#f7b731';
      this.ctx.beginPath(); this.ctx.arc(x, y, 4, 0, Math.PI * 2); this.ctx.fill();
    }

    paintDrawing(d, area, preview, idx) {
      fmtCoin = this.coin;
      const ctx = this.ctx;
      ctx.save();
      if (preview) ctx.setLineDash([5, 4]);
      const selected = idx != null && idx === this.selected && tool === 'cursor';
      const hovered = idx != null && this.hoverHit && this.hoverHit.idx === idx && !selected && tool === 'cursor';
      if (selected || hovered) { ctx.shadowColor = 'rgba(255,255,255,.85)'; ctx.shadowBlur = selected ? 8 : 5; }
      if (d.type === 'hline') {
        const y = this.priceToY(d.price);
        if (y != null) {
          ctx.strokeStyle = drawingColor(d); ctx.lineWidth = 1.2;
          if (d.dashed && !preview) ctx.setLineDash([6, 4]);
          ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(area.plotW, y + 0.5); ctx.stroke();
          if (d.dashed && !preview) ctx.setLineDash([]);
        }
      } else if (d.type === 'trend' && d.a && d.b) {
        const x1 = this.timeToX(d.a.t), y1 = this.priceToY(d.a.p), x2 = this.timeToX(d.b.t), y2 = this.priceToY(d.b.p);
        if ([x1, y1, x2, y2].every((v) => v != null)) {
          const tcol = drawingColor(d);
          ctx.strokeStyle = tcol; ctx.lineWidth = 1.6;
          if (d.dashed && !preview) ctx.setLineDash([6, 4]);
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          if (d.dashed && !preview) ctx.setLineDash([]);
          if (!preview) {
            ctx.fillStyle = tcol;
            for (const [x, y] of [[x1, y1], [x2, y2]]) { ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill(); }
          }
        }
      } else if (d.type === 'fib' && d.a && d.b) {
        const xa = this.timeToX(d.a.t), xb = this.timeToX(d.b.t);
        if (xa != null && xb != null) {
          const left = Math.min(xa, xb), right = area.plotW;
          const levelPrice = (lv) => d.b.p + (d.a.p - d.b.p) * lv;
          const ys = FIB_LEVELS.map((lv) => this.priceToY(levelPrice(lv)));
          const fibCustom = normColor(d.color);
          const fibCol = (i) => fibCustom || FIB_COLORS[i];
          // shaded bands
          for (let i = 0; i < ys.length - 1; i++) {
            if (ys[i] == null || ys[i + 1] == null) continue;
            ctx.fillStyle = hexA(fibCustom || FIB_COLORS[i + 1], 0.07);
            ctx.fillRect(left, Math.min(ys[i], ys[i + 1]), right - left, Math.abs(ys[i + 1] - ys[i]));
          }
          // anchor connector
          const ya = this.priceToY(d.a.p), yb = this.priceToY(d.b.p);
          if (ya != null && yb != null) {
            ctx.save(); ctx.setLineDash([3, 3]); ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(xa, ya); ctx.lineTo(xb, yb); ctx.stroke(); ctx.restore();
          }
          ctx.font = '11px system-ui, sans-serif';
          ctx.textBaseline = 'middle';
          ctx.textAlign = 'right';
          const placed = [];
          FIB_LEVELS.forEach((lv, i) => {
            const y = ys[i];
            if (y == null) return;
            ctx.strokeStyle = fibCol(i); ctx.lineWidth = 1;
            if (d.dashed && !preview) ctx.setLineDash([6, 4]);
            ctx.beginPath(); ctx.moveTo(left, y + 0.5); ctx.lineTo(right, y + 0.5); ctx.stroke();
            if (d.dashed && !preview) ctx.setLineDash([]);
            // label at the right end; skip it when it would overlap a label already drawn
            if (y < 8 || y > area.plotH - 6) return;
            if (placed.some((py) => Math.abs(py - y) < 13)) return;
            placed.push(y);
            const txt = lv.toFixed(3).replace(/0+$/, '').replace(/\.$/, '') + '  ' + fmtPrice(levelPrice(lv));
            const tw = ctx.measureText(txt).width;
            ctx.fillStyle = 'rgba(0,0,0,.72)';
            ctx.fillRect(right - tw - 10, y - 7, tw + 7, 14);
            ctx.fillStyle = fibCol(i);
            ctx.fillText(txt, right - 6, y + 0.5);
          });
          ctx.textAlign = 'left';
        }
      }
      ctx.restore();
      if (selected) this.paintHandles(d);
    }

    paintHandles(d) {
      const ctx = this.ctx;
      const pts = [];
      if (d.type === 'hline') {
        const y = this.priceToY(d.price);
        if (y != null) { const a = this.plotArea(); pts.push([a.plotW * 0.5, y]); }
      } else if (d.a && d.b) {
        pts.push([this.timeToX(d.a.t), this.priceToY(d.a.p)], [this.timeToX(d.b.t), this.priceToY(d.b.p)]);
      }
      ctx.save();
      for (const [x, y] of pts) {
        if (x == null || y == null) continue;
        ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff'; ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = d.type === 'fib' && !normColor(d.color) ? '#f7b731' : drawingColor(d);
        ctx.stroke();
      }
      ctx.restore();
    }

    /* ---------- floating drawing style toolbar ---------- */
    buildStyleBar() {
      const bar = this.styleBar;
      bar.innerHTML =
        '<div class="dsswatches">' +
          DRAW_SWATCHES.map((s) => '<button type="button" class="dsswatch" data-color="' + s.color + '" title="' + s.name + '" aria-label="' + s.name + '" style="--sw:' + s.color + '"></button>').join('') +
        '</div>' +
        '<label class="dscustom" title="Custom color"><input type="color" value="#f7b731" aria-label="Custom color" title="Custom color"><span class="dscustom-ring" aria-hidden="true"></span></label>' +
        '<span class="dssep" aria-hidden="true"></span>' +
        '<button type="button" class="dsbtn dsstyle" title="Line style: Solid / Dashed" aria-label="Toggle solid or dashed line" aria-pressed="false">' +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="dsstyle-solid" d="M3 12h18" fill="none" stroke="currentColor" stroke-width="2.4"/><path class="dsstyle-dash" d="M3 12h4M10 12h4M17 12h4" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>' +
        '</button>' +
        '<button type="button" class="dsbtn dsdel" title="Delete drawing" aria-label="Delete selected drawing">' +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" fill="none" stroke="currentColor" stroke-width="2"/></svg>' +
        '</button>';
      const stop = (e) => e.stopPropagation();
      ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'touchstart', 'wheel'].forEach((ev) => bar.addEventListener(ev, stop));
      bar.querySelectorAll('.dsswatch').forEach((b) => b.addEventListener('click', (e) => {
        e.stopPropagation();
        this.updateSelected({ color: b.dataset.color });
      }));
      const inp = bar.querySelector('input[type=color]');
      this.styleInput = inp;
      const onCustom = (e) => { e.stopPropagation(); this.updateSelected({ color: inp.value }); };
      inp.addEventListener('input', onCustom);
      inp.addEventListener('change', onCustom);
      bar.querySelector('.dsstyle').addEventListener('click', (e) => {
        e.stopPropagation();
        const d = this.selectedDrawing();
        if (d) this.updateSelected({ dashed: !d.dashed });
      });
      bar.querySelector('.dsdel').addEventListener('click', (e) => {
        e.stopPropagation();
        this.deleteSelected();
      });
    }

    selectedDrawing() {
      if (this.selected < 0 || tool !== 'cursor') return null;
      const list = getDrawings(this.coin);
      return this.selected < list.length ? list[this.selected] : null;
    }

    updateSelected(patch) {
      if (this.selected < 0) return;
      const list = getDrawings(this.coin);
      const d = list[this.selected];
      if (!d) return;
      Object.assign(d, patch);
      if (patch.dashed === false) delete d.dashed;
      setDrawings(this.coin, list);
      redrawCoin(this.coin);
    }

    deleteSelected() {
      if (this.selected < 0) return;
      const list = getDrawings(this.coin);
      if (this.selected < list.length) { list.splice(this.selected, 1); setDrawings(this.coin, list); }
      this.selected = -1;
      this.hoverHit = null;
      setHint('Drawing deleted.');
      redrawCoin(this.coin);
    }

    syncStyleBar() {
      const bar = this.styleBar;
      if (!bar) return;
      const d = this.isVisible() ? this.selectedDrawing() : null;
      if (!d) { if (!bar.hidden) bar.hidden = true; return; }
      bar.hidden = false;
      const custom = normColor(d.color);
      const shown = custom || (d.type === 'fib' ? null : drawingColor(d));
      bar.querySelectorAll('.dsswatch').forEach((b) => {
        const on = !!shown && b.dataset.color.toLowerCase() === shown;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
      });
      const pick = shown || '#f7b731';
      if (document.activeElement !== this.styleInput && this.styleInput.value.toLowerCase() !== pick) this.styleInput.value = pick;
      bar.querySelector('.dscustom').classList.toggle('on', !!custom && !DRAW_SWATCHES.some((s) => s.color === custom));
      bar.querySelector('.dscustom-ring').style.background = custom || pick;
      const sb = bar.querySelector('.dsstyle');
      sb.classList.toggle('dashed', !!d.dashed);
      sb.setAttribute('aria-pressed', String(!!d.dashed));
      sb.title = d.dashed ? 'Line style: Dashed (click for Solid)' : 'Line style: Solid (click for Dashed)';
      const area = this.plotArea();
      const bw = bar.offsetWidth || 0;
      const maxLeft = Math.max(4, area.plotW - bw - 4);
      const left = Math.max(4, Math.min((area.plotW - bw) / 2, maxLeft));
      bar.style.left = Math.round(left) + 'px';
      bar.style.transform = 'none';
      // keep the bar clear of the legend: if they would overlap horizontally, drop the bar below the legend
      let top = 8;
      try {
        const lr = this.legend.getBoundingClientRect();
        const wr = this.wrap.getBoundingClientRect();
        const lLeft = lr.left - wr.left, lRight = lr.right - wr.left, lBottom = lr.bottom - wr.top;
        const legendHasContent = this.legend.childElementCount > 0 && lr.width > 0;
        if (legendHasContent && left < lRight + 6 && left + bw > lLeft - 6) top = Math.max(8, Math.round(lBottom + 6));
      } catch (e) { /* ignore */ }
      bar.style.top = top + 'px';
    }

    /* ---------- editing drawings in cursor mode ---------- */
    localXY(e) {
      const r = this.canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    hitTest(x, y) {
      const list = getDrawings(this.coin);
      const area = this.plotArea();
      if (x > area.plotW || y > area.plotH) return null;
      const coarse = this.pointerType === 'touch' || this.pointerType === 'pen' || window.innerWidth < 760;
      const R = coarse ? 20 : 13, L = coarse ? 16 : 11;
      for (let i = list.length - 1; i >= 0; i--) {
        const d = list[i];
        if ((d.type === 'trend' || d.type === 'fib') && d.a && d.b) {
          for (const k of ['a', 'b']) {
            const px = this.timeToX(d[k].t), py = this.priceToY(d[k].p);
            if (px != null && py != null && Math.hypot(px - x, py - y) <= R) return { idx: i, part: k };
          }
        }
      }
      for (let i = list.length - 1; i >= 0; i--) {
        const d = list[i];
        if (d.type === 'hline') {
          const py = this.priceToY(d.price);
          if (py != null && Math.abs(py - y) <= L) return { idx: i, part: 'body' };
        } else if (d.type === 'trend' && d.a && d.b) {
          const x1 = this.timeToX(d.a.t), y1 = this.priceToY(d.a.p), x2 = this.timeToX(d.b.t), y2 = this.priceToY(d.b.p);
          if ([x1, y1, x2, y2].every((v) => v != null) && distToSeg(x, y, x1, y1, x2, y2) <= L) return { idx: i, part: 'body' };
        } else if (d.type === 'fib' && d.a && d.b) {
          const xa = this.timeToX(d.a.t), xb = this.timeToX(d.b.t);
          const ya = this.priceToY(d.a.p), yb = this.priceToY(d.b.p);
          if (xa == null || xb == null) continue;
          if (ya != null && yb != null && distToSeg(x, y, xa, ya, xb, yb) <= L) return { idx: i, part: 'body' };
          const left = Math.min(xa, xb);
          if (x >= left - L) {
            for (const lv of FIB_LEVELS) {
              const py = this.priceToY(d.b.p + (d.a.p - d.b.p) * lv);
              if (py != null && Math.abs(py - y) <= L) return { idx: i, part: 'body' };
            }
          }
        }
      }
      return null;
    }

    lockPan(lock) {
      this.chart.applyOptions(lock ? { handleScroll: false, handleScale: false } : { handleScroll: true, handleScale: true });
    }

    onEditDown(e) {
      if (e.pointerType) this.pointerType = e.pointerType;
      if (e.target && e.target.closest && e.target.closest('.dstool')) return;
      if (tool !== 'cursor' || e.button > 0 || !this.candles.length) return;
      const { x, y } = this.localXY(e);
      const hit = this.hitTest(x, y);
      if (!hit) {
        if (this.selected !== -1) { this.selected = -1; this.scheduleDraw(); }
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      setActive(this.i);
      const list = getDrawings(this.coin);
      const d = list[hit.idx];
      const pt = this.pointFromEvent(e);
      this.selected = hit.idx;
      this.drag = {
        idx: hit.idx, part: hit.part, startX: x, startY: y, startPt: pt, moved: false,
        orig: JSON.parse(JSON.stringify(d)), pointerId: e.pointerId,
      };
      this.lockPan(true);
      this.wrap.classList.add('dragging');
      try { this.wrap.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      this.wrap.style.cursor = 'grabbing';
      this.scheduleDraw();
    }

    onEditMove(e) {
      if (e.pointerType && !this.drag) this.pointerType = e.pointerType;
      if (e.target && e.target.closest && e.target.closest('.dstool') && !this.drag) return;
      if (tool !== 'cursor') return;
      const { x, y } = this.localXY(e);
      if (this.drag) {
        e.preventDefault();
        e.stopPropagation();
        const list = getDrawings(this.coin);
        const d = list[this.drag.idx];
        if (!d) return;
        const o = this.drag.orig;
        if (Math.abs(x - this.drag.startX) + Math.abs(y - this.drag.startY) > 2) this.drag.moved = true;
        if (d.type === 'hline') {
          const p = this.yToPrice(y);
          if (p != null) d.price = +p;
        } else if (this.drag.part === 'a' || this.drag.part === 'b') {
          const pt = this.pointFromEvent(e);
          if (pt) d[this.drag.part] = { t: pt.t, p: pt.p };
        } else {
          const pt = this.pointFromEvent(e);
          if (pt && this.drag.startPt) {
            const dt = pt.t - this.drag.startPt.t;
            const dp = pt.p - this.drag.startPt.p;
            d.a = { t: Math.round(o.a.t + dt), p: o.a.p + dp };
            d.b = { t: Math.round(o.b.t + dt), p: o.b.p + dp };
          }
        }
        setDrawings(this.coin, list);
        redrawCoin(this.coin);
        return;
      }
      const hit = this.hitTest(x, y);
      const prev = this.hoverHit;
      this.hoverHit = hit;
      if (hit) {
        const d = getDrawings(this.coin)[hit.idx];
        this.wrap.style.cursor = d && d.type === 'hline' ? 'ns-resize' : (hit.part === 'body' ? 'grab' : 'pointer');
      } else if (prev) {
        this.wrap.style.cursor = '';
      }
      if ((prev && prev.idx) !== (hit && hit.idx) || (!!prev !== !!hit)) this.scheduleDraw();
    }

    onEditUp(e) {
      if (!this.drag) return;
      e.stopPropagation();
      const moved = this.drag.moved;
      this.drag = null;
      this.lockPan(false);
      this.wrap.classList.remove('dragging');
      try { this.wrap.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      setDrawings(this.coin, getDrawings(this.coin));
      const { x, y } = this.localXY(e);
      const hit = this.hitTest(x, y);
      this.wrap.style.cursor = hit ? 'grab' : '';
      if (moved) setHint('Drawing moved and saved.');
      redrawCoin(this.coin);
    }

    paintAxisLabels(d, area) {
      fmtCoin = this.coin;
      if (d.type !== 'hline' || !area.axisW) return;
      const y = this.priceToY(d.price);
      if (y == null || y < 0 || y > area.plotH) return;
      const ctx = this.ctx;
      const txt = fmtPrice(d.price);
      ctx.save();
      ctx.font = '11px system-ui, sans-serif';
      const tw = Math.min(area.axisW - 2, ctx.measureText(txt).width + 8);
      const acol = drawingColor(d);
      ctx.fillStyle = acol;
      ctx.fillRect(area.plotW + 1, y - 8, tw, 16);
      ctx.fillStyle = contrastText(acol);
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, area.plotW + 5, y + 0.5);
      ctx.restore();
    }

    pointFromEvent(e) {
      const r = this.canvas.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      const t = this.xToTime(x), p = this.yToPrice(y);
      if (t == null || p == null) return null;
      return { t, p: +p };
    }

    onDrawDown(e) {
      setActive(this.i);
      if (tool === 'cursor' || !this.candles.length) return;
      e.preventDefault();
      const pt = this.pointFromEvent(e);
      if (!pt) return;
      const list = getDrawings(this.coin);
      if (tool === 'hline') {
        list.push({ type: 'hline', price: pt.p });
        setDrawings(this.coin, list);
        this.finishDrawing(list.length - 1);
        return;
      } else if (tool === 'trend' || tool === 'fib') {
        if (!this.pending || this.pending.type !== tool) {
          this.pending = { type: tool, a: pt };
          this.hover = pt;
          setHint(tool === 'trend' ? 'Trendline: click the second point (Esc to cancel).' : 'Fibonacci: click the second point (Esc to cancel).');
          refreshDrawModes();
        } else {
          list.push({ type: tool, a: this.pending.a, b: pt });
          setDrawings(this.coin, list);
          this.pending = null;
          this.finishDrawing(list.length - 1);
          return;
        }
      }
      redrawCoin(this.coin);
    }

    // TradingView-style: after finishing a drawing, return to Cursor and select it so the
    // handles and the color/style bar appear right away.
    finishDrawing(idx) {
      setTool('cursor');
      panes.forEach((p) => { if (p !== this && p.coin === this.coin) p.selected = -1; });
      this.selected = idx;
      setHint('Drawing selected: pick a color or style in the toolbar, drag to move, Esc to deselect.');
      redrawCoin(this.coin);
    }

    onDrawMove(e) {
      if (tool === 'cursor') return;
      const pt = this.pointFromEvent(e);
      if (!pt) return;
      this.hover = pt;
      this.scheduleDraw();
    }
  }

  function distToSeg(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    let t = len2 ? ((px - x1) * dx + (py - y1) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  const DRAW_SWATCHES = [
    { name: 'Gold', color: '#f5c451' },
    { name: 'Bullish Green', color: '#3fb950' },
    { name: 'Bearish Red', color: '#f85149' },
    { name: 'Blue', color: '#3b82f6' },
    { name: 'Cyan', color: '#06b6d4' },
    { name: 'Purple', color: '#a855f7' },
    { name: 'Orange', color: '#f97316' },
    { name: 'White', color: '#f3f4f6' },
  ];
  function normColor(c) {
    if (typeof c !== 'string') return null;
    let s = c.trim().toLowerCase();
    if (/^#[0-9a-f]{3}$/.test(s)) s = '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
    return /^#[0-9a-f]{6}$/.test(s) ? s : null;
  }
  function drawingColor(d) {
    return normColor(d && d.color) || (d && d.type === 'trend' ? '#4ea1ff' : '#f7b731');
  }
  function contrastText(hex) {
    const n = parseInt(hex.slice(1), 16);
    const lum = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
    return lum > 0.55 ? '#111111' : '#ffffff';
  }

  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  function redrawCoin(coin) { panes.forEach((p) => { if (p.coin === coin) p.scheduleDraw(); }); }
  function redrawAll() { panes.forEach((p) => p.scheduleDraw()); }

  /* ---------- toolbar ---------- */
  const hintEl = $('toolhint');
  const defaultHint = 'Drawings apply to the highlighted chart and are saved per coin. In Cursor mode, drag a drawing to move it.';
  function setHint(s) { hintEl.textContent = s || defaultHint; }
  function setActive(i) {
    if (i >= visibleCount()) return;
    activeIdx = i;
    panes.forEach((p) => p.el.classList.toggle('active', p.i === activeIdx));
    refreshDrawModes();
  }
  function refreshDrawModes() {
    panes.forEach((p) => {
      const armed = tool !== 'cursor' && p.i === activeIdx;
      p.canvas.classList.toggle('armed', armed);
      if (!p.drawHint) return;
      p.drawHint.hidden = !armed;
      if (armed) {
        const second = p.pending && (tool === 'trend' || tool === 'fib');
        p.drawHint.textContent = tool === 'hline' ? 'Click on chart to place H-Line · Esc to cancel'
          : second ? 'Click the second point · Esc to cancel'
          : tool === 'trend' ? 'Click 2 points to draw Trendline · Esc to cancel'
          : 'Click 2 points to draw Fibonacci · Esc to cancel';
      }
    });
  }
  function setTool(t) {
    tool = t;
    panes.forEach((p) => { p.pending = null; if (t !== 'cursor') p.selected = -1; });
    document.querySelectorAll('.tool').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === t)));
    refreshDrawModes();
    const hints = {
      cursor: defaultHint,
      trend: 'Trendline: click two points on the highlighted chart.',
      hline: 'Horizontal line: click once on the highlighted chart.',
      fib: 'Fibonacci: click the start point, then the end point.',
    };
    setHint(hints[t]);
    redrawAll();
  }
  function setLayout(n) {
    layout = n;
    store.set(LS.layout, n);
    const grid = $('grid');
    grid.classList.remove('layout-1', 'layout-2', 'layout-4');
    grid.classList.add('layout-' + n);
    document.querySelectorAll('.lay').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.layout === n)));
    if (activeIdx >= n) setActive(0);
    panes.forEach((p) => {
      if (p.isVisible() && !p.loaded) p.load(true);
    });
    requestAnimationFrame(() => panes.forEach((p) => { if (p.isVisible()) { p.resize(); p.scheduleDraw(); } }));
  }

  /* ---------- websocket ---------- */
  const live = { ws: null, state: 'off', retry: 0, lastMsg: 0, timer: 0 };
  function setLiveState(s) {
    live.state = s;
    panes.forEach((p) => {
      const d = p.el.querySelector('.live');
      d.className = 'live' + (s === 'live' ? ' on' : s === 'poll' ? ' poll' : '');
      d.title = s === 'live' ? 'Live (WebSocket)' : s === 'poll' ? 'Updating by polling' : 'Connecting…';
    });
  }
  function connectWs() {
    clearTimeout(live.timer);
    let ws;
    try { ws = new WebSocket(WS_URL); } catch (e) { scheduleReconnect(); return; }
    live.ws = ws;
    ws.onopen = () => {
      live.retry = 0;
      live.lastMsg = Date.now();
      ws.send(JSON.stringify({ type: 'subscribe', product_ids: COINS.map((c) => c + '-USD'), channels: ['matches', 'ticker', 'heartbeat'] }));
      setLiveState('live');
      // repair any gap after a reconnect
      panes.forEach((p) => { if (p.isVisible() && p.loaded) p.refreshTail(); });
    };
    ws.onmessage = (ev) => {
      live.lastMsg = Date.now();
      let m;
      try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.type === 'match') {
        const coin = String(m.product_id || '').replace('-USD', '');
        const price = +m.price, size = +m.size;
        const ts = Date.parse(m.time);
        if (!isFinite(price)) return;
        panes.forEach((p) => { if (p.coin === coin) p.onTrade(price, isFinite(size) ? size : 0, isFinite(ts) ? ts : Date.now()); });
      } else if (m.type === 'ticker') {
        const coin = String(m.product_id || '').replace('-USD', '');
        const price = +m.price;
        if (!isFinite(price)) return;
        panes.forEach((p) => {
          if (p.coin !== coin) return;
          if (isFinite(+m.open_24h) && +m.open_24h > 0) p.dayOpen = +m.open_24h;
          // ticker carries the latest trade; update price display even if no match arrives
          if (p.lastPrice !== price && p.loaded) p.onTrade(price, 0, Date.parse(m.time) || Date.now());
          else p.updateQuote();
        });
      } else if (m.type === 'error') {
        console.warn('Coinbase WS error', m.message);
      }
    };
    ws.onclose = () => { if (live.ws === ws) scheduleReconnect(); };
    ws.onerror = () => { try { ws.close(); } catch (e) { /* ignore */ } };
  }
  function scheduleReconnect() {
    setLiveState('poll');
    live.retry++;
    const delay = Math.min(30000, 1000 * Math.pow(2, Math.min(live.retry, 5)));
    clearTimeout(live.timer);
    live.timer = setTimeout(connectWs, delay);
  }
  // watchdog: stale socket -> reconnect; polling fallback while not live
  setInterval(() => {
    if (live.state === 'live' && Date.now() - live.lastMsg > 45000) {
      try { live.ws.close(); } catch (e) { /* ignore */ }
    }
  }, 15000);
  setInterval(() => {
    if (live.state === 'live') return;
    panes.forEach((p) => { if (p.isVisible() && p.loaded) p.refreshTail(); });
  }, 15000);
  // periodic tail refresh keeps candles authoritative (volume) even while live
  setInterval(() => {
    if (document.hidden) return;
    panes.forEach((p) => { if (p.isVisible() && p.loaded) p.refreshTail(); });
  }, 120000);
  // refresh 24h open periodically
  setInterval(() => {
    panes.forEach(async (p) => {
      if (!p.isVisible() || !p.loaded) return;
      const coin = p.coin;
      try { const s = await loadStats(coin); if (p.coin === coin && isFinite(s.open)) { p.dayOpen = s.open; p.updateQuote(); } } catch (e) { /* ignore */ }
    });
  }, 300000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      panes.forEach((p) => { if (p.isVisible() && p.loaded) p.refreshTail(); });
      if (!live.ws || live.ws.readyState > 1) connectWs();
    }
  });

  /* ---------- init ---------- */
  function init() {
    if (typeof LightweightCharts === 'undefined') {
      $('grid').innerHTML = '<p style="padding:20px;color:#a3a3a3">Chart library failed to load. Check your connection and reload.</p>';
      return;
    }
    const grid = $('grid');
    for (let i = 0; i < 4; i++) {
      const el = buildPaneDom(i);
      grid.appendChild(el);
      panes.push(new Pane(i, el));
    }
    document.querySelectorAll('.lay').forEach((b) => b.addEventListener('click', () => setLayout(+b.dataset.layout)));
    document.querySelectorAll('.tool').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
    $('undo').addEventListener('click', () => {
      const p = panes[activeIdx];
      if (p.pending) { p.pending = null; redrawAll(); return; }
      const list = getDrawings(p.coin);
      list.pop();
      setDrawings(p.coin, list);
      if (p.selected >= list.length) p.selected = -1;
      redrawCoin(p.coin);
    });
    $('clear').addEventListener('click', () => {
      const p = panes[activeIdx];
      p.pending = null;
      p.selected = -1;
      setDrawings(p.coin, []);
      redrawCoin(p.coin);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const p = panes[activeIdx];
        if (p && p.pending) {
          // cancel an in-progress 2-point drawing but keep the tool armed
          p.pending = null; p.hover = null;
          refreshDrawModes();
          redrawAll();
        } else if (tool !== 'cursor') {
          setTool('cursor');
        } else {
          let any = false;
          panes.forEach((q) => { if (q.selected !== -1) { q.selected = -1; any = true; } });
          if (any) { setHint(defaultHint); redrawAll(); }
        }
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && tool === 'cursor') {
        const tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
        const p = panes[activeIdx];
        if (p && p.selected >= 0) {
          const list = getDrawings(p.coin);
          if (p.selected < list.length) { list.splice(p.selected, 1); setDrawings(p.coin, list); }
          p.selected = -1;
          e.preventDefault();
          redrawCoin(p.coin);
        }
      }
    });
    window.addEventListener('storage', (e) => { if (e.key && e.key.startsWith('cn_charts_draw_v1_')) redrawAll(); });
    window.addEventListener('resize', () => panes.forEach((p) => { if (p.isVisible()) p.resize(); }));

    setLayout(layout);
    setActive(0);
    setTool('cursor');
    panes.forEach((p) => { if (p.isVisible()) p.load(true); });
    setLiveState('off');
    connectWs();

    // debug/testing hook
    window.__charts = {
      panes,
      state: () => ({ layout, activeIdx, tool, live: live.state }),
      drawings: (coin) => getDrawings(coin),
      panesCfg: () => paneCfg,
    };
  }
  init();
})();
