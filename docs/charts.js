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
  const LS = { layout: 'cn_charts_layout_v1', panes: 'cn_charts_panes_v1', draw: (c, tf) => 'cn_charts_draw_v2_' + c + '_' + tf, legacyDraw: (c) => 'cn_charts_draw_v1_' + c };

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
  // Every calculator can resume from 'start', reusing the unchanged prefix on live ticks.
  function emaCalc(vals, n, start = 0, previous = null) {
    const resume = !!previous && start >= n;
    const out = resume ? previous : new Array(vals.length).fill(null);
    out.length = vals.length;
    if (vals.length < n) { out.fill(null); return out; }
    let i0 = start;
    if (!resume) {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += vals[i];
      out[n - 1] = sum / n;
      i0 = n;
    }
    const k = 2 / (n + 1);
    for (let i = i0; i < vals.length; i++) out[i] = vals[i] * k + out[i - 1] * (1 - k);
    return out;
  }

  function rsiCalc(vals, n, start = 0, previous = null) {
    const resume = !!previous && !!previous.gains && start > n;
    const out = resume ? previous : new Array(vals.length).fill(null);
    out.length = vals.length;
    if (vals.length <= n) { out.fill(null); return out; }
    const gains = resume ? out.gains : new Array(vals.length);
    const losses = resume ? out.losses : new Array(vals.length);
    gains.length = vals.length; losses.length = vals.length;
    let i0 = start, ag, al;
    if (resume) { ag = gains[start - 1]; al = losses[start - 1]; }
    else {
      let g = 0, l = 0;
      for (let i = 1; i <= n; i++) { const d = vals[i] - vals[i - 1]; if (d >= 0) g += d; else l -= d; }
      ag = g / n; al = l / n;
      gains[n] = ag; losses[n] = al;
      out[n] = rsiValue(ag, al);
      i0 = n + 1;
    }
    for (let i = i0; i < vals.length; i++) {
      const d = vals[i] - vals[i - 1];
      ag = (ag * (n - 1) + (d > 0 ? d : 0)) / n;
      al = (al * (n - 1) + (d < 0 ? -d : 0)) / n;
      gains[i] = ag; losses[i] = al;
      out[i] = rsiValue(ag, al);
    }
    out.gains = gains; out.losses = losses;
    return out;
  }
  function rsiValue(ag, al) {
    return al === 0 ? (ag === 0 ? 50 : 100) : 100 - 100 / (1 + ag / al);
  }

  // TradingView's default RSI smoothing: a 14-period simple moving average of RSI.
  function rsiMaCalc(vals, start = 0, previous = null) {
    const n = 14, resume = !!previous && start > 0;
    const out = resume ? previous : new Array(vals.length).fill(null);
    out.length = vals.length;
    for (let i = resume ? start : 0; i < vals.length; i++) {
      let sum = 0, valid = i >= n - 1;
      if (valid) {
        for (let j = i - n + 1; j <= i; j++) {
          if (vals[j] == null || !Number.isFinite(vals[j])) { valid = false; break; }
          sum += vals[j];
        }
      }
      out[i] = valid ? sum / n : null;
    }
    return out;
  }

  /* ---------- Supertrend (ATR 10, multiplier 3, Wilder/RMA ATR) ---------- */
  // Returns { line: number|null[], dir: 1 (bullish) | -1 (bearish) | 0 (not ready)[] }
  function supertrendCalc(cs, period, mult, start = 0, previous = null) {
    const n = cs.length;
    const resume = !!previous && !!previous.atr && start >= period;
    const st = resume ? previous : { line: new Array(n).fill(null), dir: new Array(n).fill(0), atr: new Array(n), upper: new Array(n), lower: new Array(n) };
    const { line, dir } = st;
    for (const k of ['line', 'dir', 'atr', 'upper', 'lower']) st[k].length = n;
    if (n <= period) { line.fill(null); dir.fill(0); return st; }
    const tr = (i) => {
      const hl = cs[i].high - cs[i].low;
      if (i === 0) return hl;
      const pc = cs[i - 1].close;
      return Math.max(hl, Math.abs(cs[i].high - pc), Math.abs(cs[i].low - pc));
    };
    let atr, fUp = null, fLo = null, prevDir = 0, i0;
    if (resume) {
      i0 = start;
      atr = st.atr[start - 1]; fUp = st.upper[start - 1]; fLo = st.lower[start - 1]; prevDir = dir[start - 1];
    } else {
      atr = 0;
      for (let i = 0; i < period; i++) atr += tr(i);
      atr /= period;
      i0 = period - 1;
    }
    for (let i = i0; i < n; i++) {
      if (i >= period) atr = (atr * (period - 1) + tr(i)) / period;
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
        // TradingView flips when the close crosses the current, updated band.
        let d = prevDir;
        if (prevDir === -1 && cs[i].close > fUp) d = 1;
        else if (prevDir === 1 && cs[i].close < fLo) d = -1;
        prevDir = d;
      }
      dir[i] = prevDir;
      line[i] = prevDir === 1 ? fLo : fUp;
      st.atr[i] = atr; st.upper[i] = fUp; st.lower[i] = fLo;
    }
    return st;
  }

  /* ---------- Market structure (pivots left/right = 5) ---------- */
  // A swing is confirmed only after five later candles have closed. The newest candle is
  // still open, so it cannot confirm a swing that its own later ticks could remove.
  function structureCalc(cs, lr, start = 0, previous = null) {
    const n = cs.length;
    const resume = !!previous && !!previous.states && start > 0 && !!previous.states[start - 1];
    const swings = resume ? previous.swings : [];
    const bosAll = resume ? previous.allBos : [];
    const states = resume ? previous.states : [];
    let lastHigh = null, lastLow = null, highBroken = false, lowBroken = false;
    let j0 = 0;
    if (resume) {
      const s0 = states[start - 1];
      lastHigh = s0.high; lastLow = s0.low; highBroken = s0.highBroken; lowBroken = s0.lowBroken;
      swings.length = s0.swings; bosAll.length = s0.bos; states.length = start;
      j0 = start;
    }
    for (let j = j0; j < n; j++) {
      // Wait one extra bar so the fifth bar to the right is closed.
      const p = j - lr - 1;
      if (p >= lr) {
        let isHigh = true, isLow = true;
        for (let k = p - lr; k <= p + lr && (isHigh || isLow); k++) {
          if (k === p) continue;
          // ties: keep the first bar of a plateau (strict on the left, tolerant on the right)
          if (k < p ? cs[k].high >= cs[p].high : cs[k].high > cs[p].high) isHigh = false;
          if (k < p ? cs[k].low <= cs[p].low : cs[k].low < cs[p].low) isLow = false;
        }
        // A perfectly flat plateau (often gap-filled no-trade bars) is not a swing.
        if (cs[p].high === cs[p].low && isHigh && isLow) { isHigh = false; isLow = false; }
        if (isHigh) {
          let label = null;
          if (lastHigh) label = cs[p].high > lastHigh.price ? 'HH' : cs[p].high < lastHigh.price ? 'LH' : null;
          const sw = { i: p, kind: 'high', price: cs[p].high, label };
          swings.push(sw); lastHigh = sw; highBroken = false;
        }
        if (isLow) {
          let label = null;
          if (lastLow) label = cs[p].low > lastLow.price ? 'HL' : cs[p].low < lastLow.price ? 'LL' : null;
          const sw = { i: p, kind: 'low', price: cs[p].low, label };
          swings.push(sw); lastLow = sw; lowBroken = false;
        }
      }
      // Break of structure: candle close beyond the most recent confirmed swing (once per swing)
      const c = cs[j].close;
      if (lastHigh && !highBroken && j > lastHigh.i + lr && c > lastHigh.price) {
        highBroken = true;
        bosAll.push({ from: lastHigh.i, to: j, price: lastHigh.price, dir: 1 });
      }
      if (lastLow && !lowBroken && j > lastLow.i + lr && c < lastLow.price) {
        lowBroken = true;
        bosAll.push({ from: lastLow.i, to: j, price: lastLow.price, dir: -1 });
      }
      states[j] = { high: lastHigh, low: lastLow, highBroken, lowBroken, swings: swings.length, bos: bosAll.length };
    }
    return { swings, bos: bosAll.slice(-MAX_BOS), allBos: bosAll, states };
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
  const HEAT_TIP = 'Heatmap Volume: volume compared with up to 610 bars (adaptive with shorter history), excluding intervals with no trades. Colors from low to high: ' +
    HEAT_LEVELS.map((l) => l.label + ' (' + l.rule + ')').join(', ');
  const HEAT_KEY = '<span class="heatkey" aria-label="Heatmap Volume colors from low to high">' +
    HEAT_LEVELS.map((l) => '<i style="background:' + l.color + '" title="' + l.label + ': ' + l.rule + '"></i>').join('') + '</span>';

  function heatLevel(z) {
    return z > 4 ? 4 : z > 2.5 ? 3 : z > 1 ? 2 : z > -0.5 ? 1 : 0;
  }

  function heatCalc(cs, start = 0, previous = null) {
    const vol = (i) => { const v = +cs[i].volume; return isFinite(v) && v > 0 ? v : 0; };
    const resume = !!previous && !!previous.stats && start > 0 && !!previous.stats[start - 1];
    const out = resume ? previous : new Array(cs.length);
    const stats = resume ? previous.stats : new Array(cs.length);
    out.length = cs.length; stats.length = cs.length;
    let n = 0, mean = 0, m2 = 0;
    if (resume) { const q = stats[start - 1]; n = q.n; mean = q.mean; m2 = q.m2; }

    // Compare each bar with the preceding traded bars. Empty, gap-filled intervals do not
    // lower the baseline, and the bar being judged does not dampen its own spike.
    for (let i = resume ? start : 0; i < cs.length; i++) {
      if (i > 0) {
        const add = vol(i - 1);
        if (add > 0) {
          n++;
          const d = add - mean;
          mean += d / n;
          m2 += d * (add - mean);
        }
        const removeAt = i - 1 - HEAT_LEN;
        if (removeAt >= 0) {
          const rem = vol(removeAt);
          if (rem > 0) {
            if (n === 1) { n = 0; mean = 0; m2 = 0; }
            else {
              const oldMean = mean;
              mean = (mean * n - rem) / (n - 1);
              m2 -= (rem - oldMean) * (rem - mean);
              n--;
            }
          }
        }
      }
      // Periodically use a direct two-pass calculation to prevent accumulated drift.
      if (i > 0 && (i % 256 === 0 || m2 < 0)) {
        let count = 0, sum = 0;
        const a = Math.max(0, i - HEAT_LEN);
        for (let j = a; j < i; j++) { const x = vol(j); if (x > 0) { count++; sum += x; } }
        n = count; mean = count ? sum / count : 0; m2 = 0;
        for (let j = a; j < i; j++) { const x = vol(j); if (x > 0) { const d = x - mean; m2 += d * d; } }
      }
      stats[i] = { n, mean, m2 };
      if (n < HEAT_MIN) { out[i] = null; continue; }
      const v = vol(i);
      let variance = Math.max(0, m2 / n);
      if (variance <= 1e-14 * mean * mean) variance = 0;
      const std = Math.sqrt(variance);
      if (v === 0) {
        out[i] = { z: std > 0 ? -mean / std : 0, level: 0, n, empty: true };
      } else {
        const z = std > 0 ? (v - mean) / std : 0;
        out[i] = { z, level: std > 0 ? heatLevel(z) : (v > mean ? 2 : v < mean ? 0 : 1), n };
      }
    }
    out.stats = stats;
    return out;
  }

  /* ---------- data ---------- */
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
  // Share one request budget across all panes, including retries and 24h stats.
  let restQueue = Promise.resolve();
  const restTimes = [];
  let restPauseUntil = 0;
  function restSlot() {
    const slot = restQueue.then(async () => {
      for (;;) {
        const now = Date.now();
        if (now < restPauseUntil) { await sleep(restPauseUntil - now); continue; }
        const last = restTimes[restTimes.length - 1];
        if (last != null && now - last < 130) { await sleep(130 - (now - last)); continue; }
        while (restTimes.length && now - restTimes[0] >= 1000) restTimes.shift();
        if (restTimes.length < 8) { restTimes.push(now); return; }
        await sleep(Math.max(1, 1000 - (now - restTimes[0])));
      }
    });
    restQueue = slot.catch(() => {});
    return slot;
  }
  // A queued candle request is cancelled if only the bot wanted it and the bot
  // no longer needs that market. A chart that shares the request keeps it alive.
  function makeRequestOwner(need) {
    return typeof need === 'function' ? { chart: false, needs: [need] } : { chart: true, needs: [] };
  }
  function joinRequest(entry, need) {
    if (!entry || !entry.owner) return;
    if (typeof need !== 'function') entry.owner.chart = true;
    else if (!entry.owner.chart && !entry.owner.needs.includes(need)) entry.owner.needs.push(need);
  }
  function checkRequest(owner) {
    if (!owner || owner.chart || owner.needs.some((need) => need())) return;
    const e = new Error('Unused bot request cancelled');
    e.name = 'BotCancelled';
    throw e;
  }
  function botNeed(need) { return typeof need === 'function' ? () => checkRequest(makeRequestOwner(need)) : () => {}; }

  async function fetchJson(url, owner) {
    // Coinbase public REST allows ~10 req/s per IP; rapid coin/timeframe switching can hit 429.
    // Retry those (and transient 5xx) with a short backoff instead of failing the chart.
    for (let attempt = 0; ; attempt++) {
      checkRequest(owner);
      await restSlot();
      checkRequest(owner);
      const r = await fetch(url, { cache: 'no-store' });
      if (r.ok) return r.json();
      if (r.status === 429 && attempt < 3) restPauseUntil = Math.max(restPauseUntil, Date.now() + 500 * Math.pow(2, attempt));
      if ((r.status === 429 || r.status >= 500) && attempt < 3) { await sleep(500 * Math.pow(2, attempt) + Math.random() * 300); continue; }
      throw new Error('HTTP ' + r.status);
    }
  }
  // Coinbase rows: [time, low, high, open, close, volume], newest first, max 300 per request.
  async function fetchRange(coin, gran, start, end, owner) {
    const u = REST + '/products/' + coin + '-USD/candles?granularity=' + gran +
      '&start=' + new Date(start * 1000).toISOString() + '&end=' + new Date(end * 1000).toISOString();
    const rows = await fetchJson(u, owner);
    if (!Array.isArray(rows)) throw new Error('Bad candle response');
    return rows;
  }
  // Short-lived cache + in-flight sharing: re-selecting a coin/timeframe (or showing the same
  // coin in several panes) reuses recent candles instead of re-requesting every page.
  const candleCache = new Map();
  const CANDLE_TTL = 20000;
  function loadCandles(coin, tfKey, need) {
    const key = coin + '|' + tfKey;
    const hit = candleCache.get(key);
    if (hit && Date.now() - hit.at < CANDLE_TTL) {
      joinRequest(hit, need);
      return hit.promise.then((a) => a.map((c) => ({ ...c })));
    }
    const owner = makeRequestOwner(need);
    const promise = fetchCandles(coin, tfKey, owner);
    candleCache.set(key, { at: Date.now(), promise, owner });
    promise.catch(() => { if (candleCache.get(key) && candleCache.get(key).promise === promise) candleCache.delete(key); });
    if (candleCache.size > 64) { const oldest = candleCache.keys().next().value; candleCache.delete(oldest); }
    return promise.then((a) => a.map((c) => ({ ...c })));
  }
  async function fetchCandles(coin, tfKey, owner) {
    const tf = TFS[tfKey];
    // Extra history lets EMA 200 settle: about 600 bars on 4h and 900 on other timeframes.
    const pages = tf.agg ? 8 : 3;
    const now = Math.floor(Date.now() / 1000);
    const span = tf.gran * 299;
    const reqs = [];
    for (let p = 0; p < pages; p++) {
      const end = now - p * span;
      reqs.push(fetchRange(coin, tf.gran, end - span, end, owner).catch((e) => { if (p === 0 || e.name === 'BotCancelled') throw e; return null; }));
    }
    const parts = await Promise.all(reqs);
    const map = new Map();
    let used = 0;
    for (const rows of parts) {
      // Never bridge a failed older page with hundreds of artificial flat candles.
      if (rows === null) break;
      used++;
      for (const r of rows) {
        const t = +r[0];
        if (!isFinite(t)) continue;
        map.set(t, { time: t, open: +r[3], high: +r[2], low: +r[1], close: +r[4], volume: +r[5] || 0 });
      }
    }
    let arr = [...map.values()].sort((a, b) => a.time - b.time);
    if (tf.agg) {
      arr = aggregate(arr, tf.sec);
      const requestedStart = now - used * span;
      // The oldest 4h bucket may begin partway through the bucket.
      if (arr.length > 1 && arr[0].time < requestedStart) arr = arr.slice(1);
    }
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
  const statsCache = new Map();
  function loadStats(coin) {
    const hit = statsCache.get(coin);
    if (hit && Date.now() - hit.at < CANDLE_TTL) return hit.promise;
    const promise = fetchJson(REST + '/products/' + coin + '-USD/stats').then((s) => ({ open: +s.open, last: +s.last }));
    statsCache.set(coin, { at: Date.now(), promise });
    promise.catch(() => { if (statsCache.get(coin) && statsCache.get(coin).promise === promise) statsCache.delete(coin); });
    return promise;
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

  // Shared recent candle pages for chart panes and the Paper Bot.
  // 1h and 4h share the same hourly source.
  const tailCache = new Map();
  function sharedTail(coin, tfKey, closedAt, need) {
    const tf = TFS[tfKey];
    const key = coin + '|' + tf.gran;
    const nowMs = Date.now();
    const end = Math.floor(nowMs / 1000);
    const boundary = closedAt || Math.floor(end / tf.sec) * tf.sec;
    const hit = tailCache.get(key);
    if (hit && nowMs - hit.at < CANDLE_TTL && hit.at >= boundary * 1000) {
      joinRequest(hit, need);
      return hit.promise;
    }
    const requestStart = end - tf.gran * 299;
    const owner = makeRequestOwner(need);
    const promise = fetchRange(coin, tf.gran, requestStart, end, owner).then((rows) => ({ rows, requestStart }));
    const entry = { at: nowMs, promise, owner };
    tailCache.set(key, entry);
    promise.catch(() => { if (tailCache.get(key) === entry) tailCache.delete(key); });
    if (tailCache.size > 64) tailCache.delete(tailCache.keys().next().value);
    return promise;
  }

  function mergeBotCandles(cs, fresh, sec) {
    if (!fresh.length) return cs;
    const map = new Map(cs.map((c) => [c.time, c]));
    for (const c of fresh) map.set(c.time, { ...c });
    const freshStart = fresh[0].time;
    const merged = [...map.values()].sort((a, b) => a.time - b.time).filter((c) => !(c.filled && c.time >= freshStart));
    return continuous(merged, sec);
  }

  // Background data for the Paper Bot. Initial load shares the chart cache;
  // later candle closes need only the most recent page.
  async function loadBotCandles(coin, tfKey, previous, closedAt, hourly, need) {
    const check = botNeed(need);
    check();
    const tf = TFS[tfKey];
    if (!tf || !COINS.includes(coin)) throw new Error('Unknown market');
    const now = Math.floor(Date.now() / 1000);
    const key = coin + '|' + tfKey;
    let cs = previous && previous.length ? previous.map((c) => ({ ...c })) : null;
    let needsTail = !!cs && now - cs[cs.length - 1].time < tf.gran * 290;
    let fetchedAt = Date.now();

    // If a chart or another scan already refreshed this market after the close,
    // reuse that complete series.
    const shared = candleCache.get(key);
    if (cs && shared && Date.now() - shared.at < CANDLE_TTL && closedAt && shared.at >= closedAt * 1000) {
      try {
        const cached = await shared.promise;
        if (cached && cached.length) {
          cs = cached.map((c) => ({ ...c }));
          needsTail = false;
          fetchedAt = shared.at;
        }
      } catch (e) { /* fall back to the tail request */ }
    } else if (!needsTail) {
      const hit = candleCache.get(key);
      const cachedAt = hit && Date.now() - hit.at < CANDLE_TTL ? hit.at : Date.now();
      check();
      cs = await loadCandles(coin, tfKey, need);
      fetchedAt = cachedAt;
      needsTail = !!closedAt && cachedAt < closedAt * 1000;
    }

    let derived = false;
    if (needsTail && tf.agg && hourly && hourly.length && cs && cs.length) {
      let fresh = aggregate(hourly, tf.sec);
      if (fresh.length && hourly[0].time > fresh[0].time) fresh = fresh.slice(1);
      const last = cs[cs.length - 1].time;
      // Only derive when the hourly series overlaps the stored 4h history.
      if (fresh.length && fresh[0].time <= last && fresh.some((c) => c.time === last)) {
        fresh = fresh.filter((c) => c.time >= last);
        cs = mergeBotCandles(cs, fresh, tf.sec);
        derived = true;
        fetchedAt = Date.now();
      }
    }

    if (needsTail && !derived) {
      check();
      const { rows, requestStart } = await sharedTail(coin, tfKey, closedAt, need);
      let fresh = rows.map((r) => ({ time: +r[0], open: +r[3], high: +r[2], low: +r[1], close: +r[4], volume: +r[5] || 0 })).sort((a, b) => a.time - b.time);
      if (tf.agg) {
        fresh = aggregate(fresh, tf.sec);
        if (fresh.length && fresh[0].time < requestStart && cs.some((c) => c.time === fresh[0].time)) fresh.shift();
      }
      cs = mergeBotCandles(cs, fresh, tf.sec);
      fetchedAt = Date.now();
    }
    check();
    // Thin markets can omit the newest intervals. Treat missing intervals as flat,
    // no-trade candles, as the chart does for gaps inside its history.
    if (cs.length) {
      const current = Math.floor(Date.now() / 1000 / tf.sec) * tf.sec;
      let guard = 0;
      while (cs[cs.length - 1].time < current && guard++ < 3000) {
        const prev = cs[cs.length - 1];
        cs.push({ time: prev.time + tf.sec, open: prev.close, high: prev.close, low: prev.close, close: prev.close, volume: 0, filled: true });
      }
      if (cs.length > 1000) cs = cs.slice(-1000);
      // Let a chart that opens this market reuse the bot's fresh candles.
      const existing = candleCache.get(key);
      if (!existing || existing.at <= fetchedAt) {
        const copy = cs.map((c) => ({ ...c }));
        candleCache.set(key, { at: fetchedAt, promise: Promise.resolve(copy) });
        if (candleCache.size > 64) candleCache.delete(candleCache.keys().next().value);
      }
    }
    return cs;
  }

  async function loadBotTicker(coin) {
    const t = await fetchJson(REST + '/products/' + coin + '-USD/ticker');
    const price = +t.price;
    if (!(price > 0)) throw new Error('Bad ticker response');
    const ts = Date.parse(t.time);
    return { price, time: isFinite(ts) ? ts : Date.now() };
  }

  /* ---------- Anchored Volume Profile ---------- */
  const AVP_ROWS = [12, 24, 48, 72];
  const AVP_UP = '#26a69a', AVP_DOWN = '#ef5350', AVP_EVEN = '#a1a1aa';
  // Treat rows within 45–55% as balanced.
  function avpSide(up, down) {
    const total = up + down;
    if (!(total > 0)) return 0;
    const diff = (up - down) / total;
    return Math.abs(diff) < 0.10 ? 0 : diff > 0 ? 1 : -1;
  }
  function avpRows(d) { return AVP_ROWS.includes(d.rows) ? d.rows : 24; }
  function isProfile(d) { return !!d && (d.type === 'avp' || d.type === 'frvp'); }
  function lowerBoundTime(cs, t) {
    let lo = 0, hi = cs.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cs[mid].time < t) lo = mid + 1; else hi = mid;
    }
    return lo;
  }
  function calcVolumeProfile(cs, anchorTime, count, limit = cs.length) {
    if (!cs.length || !isFinite(anchorTime) || anchorTime > cs[cs.length - 1].time) return null;
    const start = lowerBoundTime(cs, anchorTime);
    if (start >= cs.length) return null;
    let low = Infinity, high = -Infinity;
    for (let i = start; i < limit; i++) {
      const c = cs[i];
      if (c.low < low) low = c.low;
      if (c.high > high) high = c.high;
    }
    if (!isFinite(low) || !isFinite(high)) return null;
    const flat = high === low;
    if (flat) {
      const pad = Math.max(Math.abs(low) * 0.0005, 1e-9);
      low -= pad; high += pad;
    }
    const step = (high - low) / count;
    const rows = Array.from({ length: count }, (_, i) => ({
      low: low + i * step, high: i === count - 1 ? high : low + (i + 1) * step, up: 0, down: 0, total: 0,
    }));
    const bin = (p) => Math.max(0, Math.min(count - 1, Math.floor((p - low) / step)));
    let total = 0;
    for (let i = start; i < limit; i++) {
      const c = cs[i], v = +c.volume;
      if (!(v > 0) || !isFinite(v)) continue;
      const side = c.close >= c.open ? 'up' : 'down';
      total += v;
      const range = c.high - c.low;
      if (flat || !(range > 0)) {
        rows[flat ? Math.floor(count / 2) : bin(c.close)][side] += v;
        continue;
      }
      const first = bin(c.low), last = bin(c.high);
      for (let j = first; j <= last; j++) {
        const overlap = Math.min(c.high, rows[j].high) - Math.max(c.low, rows[j].low);
        if (overlap > 0) rows[j][side] += v * overlap / range;
      }
    }
    let poc = 0;
    for (let j = 0; j < count; j++) rows[j].total = rows[j].up + rows[j].down;
    const center = (count - 1) / 2;
    for (let j = 1; j < count; j++) {
      if (rows[j].total > rows[poc].total ||
          (rows[j].total === rows[poc].total && Math.abs(j - center) < Math.abs(poc - center))) poc = j;
    }
    let up = 0, down = 0;
    for (const r of rows) { up += r.up; down += r.down; }
    const base = { start, up, down, partial: anchorTime < cs[0].time, low, high, rows, total, max: rows[poc].total, pocIndex: poc };
    if (!(total > 0)) return Object.assign(base, { empty: true });

    // Expand outward from the POC, adding the larger neighboring row while it fits within 70%.
    let vaLow = poc, vaHigh = poc, included = rows[poc].total;
    const target = total * 0.70;
    while (included < target) {
      const below = vaLow > 0 ? vaLow - 1 : -1;
      const above = vaHigh < count - 1 ? vaHigh + 1 : -1;
      if (below < 0 && above < 0) break;
      let pick;
      if (below < 0) pick = above;
      else if (above < 0) pick = below;
      else if (rows[above].total !== rows[below].total) pick = rows[above].total > rows[below].total ? above : below;
      else pick = (poc - below) < (above - poc) ? below : above;
      if (included + rows[pick].total > target + total * 1e-10) break;
      included += rows[pick].total;
      if (pick === above) vaHigh = pick; else vaLow = pick;
    }
    return Object.assign(base, {
      empty: false, vaLow, vaHigh, valueVolume: included,
      poc: (rows[poc].low + rows[poc].high) / 2,
      vah: rows[vaHigh].high, val: rows[vaLow].low,
    });
  }

  /* ---------- drawings storage (per coin and timeframe) ---------- */
  function getDrawings(coin, tf) {
    const d = store.get(LS.draw(coin, tf), []);
    return Array.isArray(d) ? d.filter((x) => x && typeof x === 'object' && x.type) : [];
  }
  function setDrawings(coin, tf, list) { store.set(LS.draw(coin, tf), list); }

  /* ---------- state ---------- */
  let layout = store.get(LS.layout, 1);
  if (![1, 2, 4].includes(layout)) layout = 1;
  let savedPanes = store.get(LS.panes, null);
  if (!Array.isArray(savedPanes)) savedPanes = [];
  const paneCfg = DEFAULT_PANES.map((d, i) => {
    const s = savedPanes[i] && typeof savedPanes[i] === 'object' ? savedPanes[i] : {};
    const ind = Object.assign({}, DEFAULT_IND);
    if (s.ind && typeof s.ind === 'object') {
      for (const k of Object.keys(DEFAULT_IND)) if (typeof s.ind[k] === 'boolean') ind[k] = s.ind[k];
    }
    return {
      coin: COINS.includes(s.coin) ? s.coin : d.coin,
      tf: TF_KEYS.includes(s.tf) ? s.tf : d.tf,
      ind,
    };
  });
  // While the mascot autopilot drives a chart, Lee's saved layout/panes stay untouched.
  let autopilotActive = false;
  let autopilotOverlay = null; // { pane, coin, tf, list } temporary drawings, never stored
  function savePanes() { if (autopilotActive) return; store.set(LS.panes, paneCfg); }

  // One-time migration from the previous per-coin storage.
  (function migrateDrawings() {
    for (const coin of COINS) {
      try {
        const oldKey = LS.legacyDraw(coin);
        const raw = localStorage.getItem(oldKey);
        if (raw == null) continue;
        let old;
        try { old = JSON.parse(raw); } catch (e) { continue; } // preserve unreadable data
        const open = paneCfg.slice(0, layout).find((p) => p.coin === coin);
        const tf = open ? open.tf : '4h';
        if (Array.isArray(old) && old.length) {
          const existing = getDrawings(coin, tf);
          const merged = existing.slice();
          // Avoid duplicating entries if a previous migration wrote the new key but
          // could not remove the old one.
          for (const d of old) {
            if (!existing.some((x) => JSON.stringify(x) === JSON.stringify(d))) merged.push(d);
          }
          localStorage.setItem(LS.draw(coin, tf), JSON.stringify(merged));
        }
        localStorage.removeItem(oldKey);
      } catch (e) { /* keep legacy data if storage is unavailable or full */ }
    }
  })();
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

  // On mobile, vertical swipes over empty chart space scroll the page.
  // Horizontal swipes still pan, and the price axis remains adjustable.
  const defaultHandleScroll = () => window.innerWidth < 760
    ? { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false }
    : true;

  const baseChartOpts = () => ({
    layout: { background: { type: 'solid', color: 'rgba(0,0,0,0)' }, textColor: '#a3a3a3', fontSize: 11 },
    grid: { vertLines: { color: 'rgba(255,255,255,0.045)' }, horzLines: { color: 'rgba(255,255,255,0.045)' } },
    rightPriceScale: { borderColor: '#242424', scaleMargins: { top: 0.08, bottom: 0.22 } },
    timeScale: { borderColor: '#242424', timeVisible: true, secondsVisible: false, rightOffset: 6, barSpacing: 7, tickMarkFormatter },
    crosshair: { mode: 0, vertLine: { color: 'rgba(255,255,255,0.3)', labelBackgroundColor: '#2a2a2a' }, horzLine: { color: 'rgba(255,255,255,0.3)', labelBackgroundColor: '#2a2a2a' } },
    localization: { timeFormatter },
    handleScroll: defaultHandleScroll(),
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

      this.createCharts();
      window.matchMedia('(max-width: 759px)').addEventListener('change', () => {
        if (!this.drag) this.chart.applyOptions({ handleScroll: defaultHandleScroll() });
        this.rsiChart.applyOptions({ handleScroll: defaultHandleScroll() });
      });

      this.heatBands = { bounds: null, bands: [] };

      this.syncScales();
      this.bindEvents();
      this.applyIndicatorVisibility();

      const resize = () => this.resize();
      this.ro = new ResizeObserver(resize);
      this.ro.observe(this.mainEl);
      this.ro.observe(this.rsiEl);
    }

    // Builds the Lightweight Charts instances. Also used to recreate a chart that broke.
    createCharts() {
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
      this.rsiSeries = this.rsiChart.addLineSeries({ color: '#e879f9', lineWidth: 2, priceLineVisible: false, lastValueVisible: true, priceFormat: { type: 'price', precision: 1, minMove: 0.1 } });
      this.rsiSeries.createPriceLine({ price: 70, color: 'rgba(248,81,73,.85)', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '' });
      this.rsiSeries.createPriceLine({ price: 50, color: 'rgba(163,163,163,.25)', lineWidth: 1, lineStyle: 3, axisLabelVisible: false, title: '' });
      this.rsiSeries.createPriceLine({ price: 30, color: 'rgba(63,185,80,.85)', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '' });
      this.rsiSeries.applyOptions({ autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }) });
      this.rsiMaSeries = this.rsiChart.addLineSeries({
        color: '#f7d02c', lineWidth: 1, priceLineVisible: false, lastValueVisible: true,
        priceFormat: { type: 'price', precision: 1, minMove: 0.1 },
        autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }),
      });

      const heatView = {
        zOrder: () => 'bottom',
        renderer: () => ({ draw: (target) => target.useMediaCoordinateSpace((scope) => this.paintHeatBands(scope.context, scope.mediaSize)) }),
      };
      const heatViews = [heatView];
      this.volSeries.attachPrimitive({
        attached: ({ requestUpdate }) => { this.requestHeatUpdate = requestUpdate; },
        detached: () => { this.requestHeatUpdate = null; },
        paneViews: () => heatViews,
        autoscaleInfo: () => null,
      });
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
          try {
            const other = dst.timeScale().getVisibleLogicalRange();
            if (!other || Math.abs(other.from - r.from) > 0.001 || Math.abs(other.to - r.to) > 0.001) dst.timeScale().setVisibleLogicalRange(r);
          } catch (e) { /* ignore */ }
          lock = false;
          this.scheduleAlign();
          this.scheduleStructureRefresh();
          this.scheduleDraw();
        });
      };
      link(this.chart, this.rsiChart);
      link(this.rsiChart, this.chart);
      // Crosshair and legend follow the pointer in either the price chart or RSI pane.
      let chLock = false;
      const cross = (src, dst, fromRsi) => {
        src.subscribeCrosshairMove((ev) => {
          if (chLock) return;
          const time = ev && ev.time != null ? ev.time : null;
          this.crossTime = time;
          this.updateLegend(time);
          chLock = true;
          try {
            const idx = time == null ? -1 : this.indexAt(time);
            const value = idx < 0 ? null : fromRsi ? this.candles[idx].close : (this.rsiVals ? this.rsiVals[idx] : null);
            if (idx >= 0 && value != null && this.cfg.ind.rsi) dst.setCrosshairPosition(value, time, fromRsi ? this.candleSeries : this.rsiSeries);
            else dst.clearCrosshairPosition();
          } catch (e) { /* ignore */ }
          chLock = false;
        });
      };
      cross(this.chart, this.rsiChart, false);
      cross(this.rsiChart, this.chart, true);
    }

    // Axis widths settle after the chart paints; align both panes once that happens.
    scheduleAlign() {
      if (this.alignRaf) return;
      this.alignRaf = requestAnimationFrame(() => {
        this.alignRaf = 0;
        this.alignScales();
        this.syncRsiTime();
      });
    }

    syncRsiTime() {
      if (!this.candles.length || !this.cfg.ind.rsi) return;
      try {
        const a = this.chart.timeScale().getVisibleLogicalRange();
        const b = this.rsiChart.timeScale().getVisibleLogicalRange();
        if (a && (!b || Math.abs(a.from - b.from) > 0.001 || Math.abs(a.to - b.to) > 0.001)) this.rsiChart.timeScale().setVisibleLogicalRange(a);
      } catch (e) { /* ignore */ }
    }

    indexAt(time) {
      const cs = this.candles;
      let lo = 0, hi = cs.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (cs[mid].time === time) return mid;
        if (cs[mid].time < time) lo = mid + 1;
        else hi = mid - 1;
      }
      return -1;
    }

    rsiAt(time) {
      const idx = this.indexAt(time);
      return idx >= 0 && this.rsiVals ? this.rsiVals[idx] : null;
    }

    resize() {
      const mw = this.mainEl.clientWidth, mh = this.mainEl.clientHeight;
      if (mw > 0 && mh > 0) this.chart.resize(mw, mh);
      const rw = this.rsiEl.clientWidth, rh = this.rsiEl.clientHeight;
      if (rw > 0 && rh > 0) this.rsiChart.resize(rw, rh);
      this.alignScales();
      this.syncRsiTime();
      this.updateMargins();
      this.scheduleStructureRefresh();
      this.scheduleDraw();
    }

    alignScales() {
      try {
        const right = ((this.chart.priceScale('right').width() || 68) + 8) + 'px';
        if (this.legend.style.right !== right) this.legend.style.right = right;
      } catch (e) { /* ignore */ }
      try {
        const a = this.chart.priceScale('right').width();
        const b = this.rsiChart.priceScale('right').width();
        const m = Math.max(a, b);
        if (m > 0 && a !== b) {
          this.chart.applyOptions({ rightPriceScale: { minimumWidth: m } });
          this.rsiChart.applyOptions({ rightPriceScale: { minimumWidth: m } });
        } else if (m > 0 && !this.axisAligned) {
          this.chart.applyOptions({ rightPriceScale: { minimumWidth: m } });
          this.rsiChart.applyOptions({ rightPriceScale: { minimumWidth: m } });
        }
        this.axisAligned = true;
      } catch (e) { /* ignore */ }
    }

    // Reserve room for the legend above and the volume histogram below the price candles.
    updateMargins() {
      const h = this.plotArea().plotH;
      if (!h) return;
      const lh = this.legend.offsetHeight || 0;
      const top = Math.round(Math.max(0.08, Math.min(0.32, (lh + 8) / h)) * 100) / 100;
      const showVol = !!(this.cfg.ind.vol || this.cfg.ind.heat);
      const bottom = showVol ? (h < 300 ? 0.24 : 0.22) : 0.06;
      const key = top + ':' + bottom;
      if (this.marginKey === key) return;
      this.marginKey = key;
      this.chart.priceScale('right').applyOptions({ scaleMargins: { top, bottom } });
      this.chart.priceScale('vol').applyOptions({ scaleMargins: { top: h < 300 ? 0.82 : 0.84, bottom: 0 } });
      this.scheduleStructureRefresh();
      this.scheduleDraw();
    }

    bindEvents() {
      this.el.addEventListener('pointerdown', () => setActive(this.i), true);
      this.el.querySelector('.charts').addEventListener('pointerdown', () => { this.viewTouched = true; }, true);
      this.el.querySelector('.charts').addEventListener('wheel', () => { this.viewTouched = true; }, { capture: true, passive: true });
      const sel = this.el.querySelector('.coinpick');
      sel.value = this.coin;
      sel.addEventListener('change', () => { this.resetDrawingInteraction(); this.cfg.coin = sel.value; savePanes(); this.queueLoad(); this.scheduleDraw(); refreshDrawModes(); });
      this.el.querySelectorAll('.tfs button').forEach((b) => b.addEventListener('click', () => {
        if (b.dataset.tf === this.tf) return;
        this.resetDrawingInteraction();
        this.cfg.tf = b.dataset.tf; savePanes(); this.scheduleDraw(); refreshDrawModes();
        this.el.querySelectorAll('.tfs button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.tf === this.tf)));
        this.queueLoad();
      }));
      this.el.querySelectorAll('.inds button[data-ind]').forEach((b) => b.addEventListener('click', () => {
        const k = b.dataset.ind;
        this.cfg.ind[k] = !this.cfg.ind[k];
        savePanes();
        this.applyIndicatorVisibility();
        if (this.candles.length) {
          if (k === 'heat') {
            this.heatVals = this.cfg.ind.heat ? heatCalc(this.candles) : null;
            this.renderVolume();
          }
          if (k === 'trend' || k === 'structure') this.renderMarkers();
        }
        this.updateLegend(null);
        this.scheduleDraw();
        requestAnimationFrame(() => this.resize());
      }));
      this.el.querySelector('.fitbtn').addEventListener('click', () => { setActive(this.i); this.resetView(); });
      const cv = this.canvas;
      cv.addEventListener('pointerdown', (e) => this.onDrawDown(e));
      cv.addEventListener('pointermove', (e) => this.onDrawMove(e));
      cv.addEventListener('pointerleave', (e) => {
        if (e.pointerType === 'touch' && this.pending && this.pending.type === 'frvp') return;
        if (this.hover) { this.hover = null; this.scheduleDraw(); }
      });
      const wrap = this.el.querySelector('.mainwrap');
      this.wrap = wrap;
      wrap.addEventListener('dblclick', (e) => {
        if (e.target && e.target.closest && e.target.closest('.dstool')) return;
        if (tool !== 'cursor' || this.drag) return;
        if (this.frvpFinishedAt && Date.now() - this.frvpFinishedAt < 600) return;
        this.resetView();
      });
      wrap.addEventListener('pointerdown', (e) => this.onEditDown(e), true);
      wrap.addEventListener('pointermove', (e) => this.onEditMove(e), true);
      wrap.addEventListener('pointerup', (e) => this.onEditUp(e), true);
      wrap.addEventListener('pointercancel', (e) => this.onEditUp(e), true);
      // A movable drawing owns the whole touch gesture, through the final touchend.
      const holdDrawingTouch = (e) => {
        if (e.type === 'touchstart' && e.touches.length === 1) {
          const d = this.drag;
          this.touchDrawing = !!(d && d.touch && !(d.orig.type === 'avp' && d.part !== 'a'));
        }
        if (!this.touchDrawing) return;
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
        if (e.type === 'touchcancel') {
          const drag = this.drag;
          if (drag && drag.touch) this.onEditUp({ type: 'pointercancel', pointerId: drag.pointerId, clientX: 0, clientY: 0, stopPropagation() {} });
        } else if (e.type === 'touchend' && e.touches.length === 0) {
          // Pointer events normally finish first; this also releases a drag if one was missed.
          const drag = this.drag;
          if (drag && drag.touch) {
            const t = e.changedTouches && e.changedTouches[0];
            this.onEditUp({ type: 'pointerup', pointerId: drag.pointerId, clientX: t ? t.clientX : 0, clientY: t ? t.clientY : 0, stopPropagation() {} });
          }
        }
        if (e.type === 'touchcancel' || (e.type === 'touchend' && e.touches.length === 0)) this.touchDrawing = false;
      };
      ['touchstart', 'touchmove', 'touchend', 'touchcancel'].forEach((ev) => wrap.addEventListener(ev, holdDrawingTouch, { capture: true, passive: false }));
      window.addEventListener('pointermove', (e) => {
        if (this.drag && !wrap.contains(e.target)) this.onEditMove(e);
      }, true);
      const finishOutside = (e) => {
        if (this.drag && !wrap.contains(e.target)) this.onEditUp(e);
      };
      window.addEventListener('pointerup', finishOutside, true);
      window.addEventListener('pointercancel', finishOutside, true);
      window.addEventListener('blur', () => {
        if (this.drag) this.onEditUp({ type: 'pointercancel', pointerId: this.drag.pointerId, clientX: 0, clientY: 0, stopPropagation() {} });
      });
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
      this.el.querySelectorAll('.inds button[data-ind]').forEach((b) => b.setAttribute('aria-pressed', String(!!ind[b.dataset.ind])));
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
      this.structRaf = requestAnimationFrame(() => { this.structRaf = 0; if (this.candles.length) { this.renderMarkers(); this.scheduleDraw(); } });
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
        this.rsiChart.priceScale('right').applyOptions({ autoScale: true });
        this.chart.timeScale().setVisibleLogicalRange(this.defaultVisibleRange());
        this.rsiChart.timeScale().setVisibleLogicalRange(this.defaultVisibleRange());
      } catch (e) { /* ignore */ }
      this.scheduleDraw();
    }

    // Coalesce bursts of coin/timeframe changes: invalidate any in-flight response right away,
    // then load only the final selection.
    resetDrawingInteraction() {
      this.selected = -1;
      this.pending = null;
      this.hover = null;
      this.hoverHit = null;
      if (this.drag) {
        this.drag = null;
        this.lockPan(false);
      }
      if (this.wrap) {
        this.wrap.classList.remove('dragging');
        this.wrap.style.cursor = '';
      }
      this.syncStyleBar();
    }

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
        this.avpCache = new Map();
        this.avpVersion = (this.avpVersion || 0) + 1;
        this.dayOpen = stats && isFinite(stats.open) ? stats.open : null;
        this.lastPrice = candles[candles.length - 1].close;
        const ref = this.lastPrice;
        fmtCoin = coin;
        const d = decimalsFor(ref);
        const pf = { type: 'price', precision: d, minMove: Math.pow(10, -d) };
        this.candleSeries.applyOptions({ priceFormat: pf });
        for (const k of Object.keys(this.ema)) this.ema[k].applyOptions({ priceFormat: pf });
        this.stBull.applyOptions({ priceFormat: pf });
        this.stBear.applyOptions({ priceFormat: pf });
        if (!this.loaded || this.loaded.coin !== coin) {
          this.chart.applyOptions({ rightPriceScale: { minimumWidth: 0 } });
          this.rsiChart.applyOptions({ rightPriceScale: { minimumWidth: 0 } });
          this.axisAligned = false;
        }
        this.crossTime = null;
        // Dragging the price axis turns auto-scale off and locks the visible price range.
        // That range belongs to the previous market, so a different coin (or timeframe)
        // would be drawn far outside it and look like the chart disappeared.
        const marketChanged = !this.loaded || this.loaded.coin !== coin || this.loaded.tf !== tf;
        if (marketChanged) this.restoreAutoScale();
        this.candleSeries.setData(candles.map((c) => ({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close })));
        this.renderIndicators();
        if (resetView) {
          this.chart.timeScale().setVisibleLogicalRange(this.defaultVisibleRange());
          this.rsiChart.timeScale().setVisibleLogicalRange(this.defaultVisibleRange());
        }
        this.syncRsiTime();
        this.setStatus(null);
        this.updateQuote();
        this.updateLegend(null);
        this.scheduleStructureRefresh();
        this.applyIndicatorVisibility();
        requestAnimationFrame(() => { this.resize(); this.scheduleDraw(); });
        clearTimeout(this.initialSyncTimer);
        if (resetView) {
          this.viewTouched = false;
          // Reapply the initial view after both charts have settled their final widths.
          this.initialSyncTimer = setTimeout(() => {
            this.initialSyncTimer = 0;
            if (seq !== this.loadSeq || this.viewTouched || !this.isVisible()) return;
            const a = this.chart.timeScale().getVisibleLogicalRange();
            const b = this.rsiChart.timeScale().getVisibleLogicalRange();
            const d = this.defaultVisibleRange();
            const different = (x, y) => !x || !y || Math.abs(x.from-y.from) > 0.1 || Math.abs(x.to-y.to) > 0.1;
            if ((this.cfg.ind.rsi && different(a, b)) || different(a, d)) {
              this.chart.timeScale().setVisibleLogicalRange(d);
              this.rsiChart.timeScale().setVisibleLogicalRange(d);
            }
          }, 300);
        }
        this.loaded = { coin, tf };
      } catch (e) {
        if (seq !== this.loadSeq) return;
        if (this.candles.length && this.chartBroken()) {
          this.recoverChart('load failed: ' + (e && e.message ? e.message : e));
          return;
        }
        this.setStatus('Could not load ' + coin + ' data. ' + (e && e.message ? e.message : ''), true);
      }
    }

    restoreAutoScale() {
      this.frozenScale = false;
      for (const c of [this.chart, this.rsiChart]) {
        try { c.priceScale('right').applyOptions({ autoScale: true }); } catch (e) { /* ignore */ }
      }
    }

    // True when the chart library lost its canvases or they collapsed to no size.
    chartBroken() {
      try {
        if (!this.mainEl.isConnected) return false;
        const cs = [...this.mainEl.querySelectorAll('canvas')];
        if (!cs.length || !this.rsiEl.querySelector('canvas')) return true;
        const w = this.mainEl.clientWidth, h = this.mainEl.clientHeight;
        if (w > 0 && h > 0 && !cs.some((c) => c.width > 0 && c.height > 0 && c.getBoundingClientRect().width > 0)) return true;
        return false;
      } catch (e) { return true; }
    }

    // Safety net: rebuild this pane's charts and reload its data.
    recoverChart(reason) {
      const now = Date.now();
      if (this.recovering || (this.lastRecover && now - this.lastRecover < 5000)) return false;
      this.recovering = true;
      this.lastRecover = now;
      try {
        console.warn('Recreating chart ' + (this.i + 1) + ' (' + this.coin + ' ' + this.tf + '): ' + reason);
        try { this.chart.remove(); } catch (e) { /* ignore */ }
        try { this.rsiChart.remove(); } catch (e) { /* ignore */ }
        this.mainEl.replaceChildren();
        this.rsiEl.replaceChildren();
        this.createCharts();
        this.syncScales();
        this.marginKey = null;
        this.axisAligned = false;
        this.indicatorCs = null;
        this.liveDirty = false;
        this.liveFrom = null;
        this.applyIndicatorVisibility();
        this.loaded = null;
        this.resize();
        this.load(true);
        return true;
      } catch (e) {
        console.warn('Chart recovery failed', e);
        return false;
      } finally {
        this.recovering = false;
      }
    }

    healthCheck() {
      if (!this.isVisible() || document.hidden) return;
      if (this.chartBroken()) {
        const w = this.mainEl.clientWidth, h = this.mainEl.clientHeight;
        if (w > 0 && h > 0) { try { this.resize(); } catch (e) { /* ignore */ } }
        if (this.chartBroken()) this.recoverChart('chart canvas missing or zero-sized');
        return;
      }
    }

    volumePoint(i) {
      const c = this.candles[i];
      if (this.cfg.ind.heat) {
        const hv = this.heatVals && this.heatVals[i];
        return { time: c.time, value: c.volume, color: hv ? HEAT_LEVELS[hv.level].color : 'rgba(160,160,160,.4)' };
      }
      return { time: c.time, value: c.volume, color: c.close >= c.open ? 'rgba(38,166,154,.5)' : 'rgba(239,83,80,.5)' };
    }

    renderVolume() {
      this.volSeries.setData(this.candles.map((c, i) => this.volumePoint(i)));
      if (this.requestHeatUpdate) this.requestHeatUpdate();
    }

    // HMV [xdecow] background zones. This primitive is visual only and never changes the volume scale.
    paintHeatBands(ctx, size) {
      this.heatBands = { bounds: null, bands: [] };
      if (!this.cfg.ind.heat || !this.heatVals || !this.candles.length) return;
      const stats = this.heatVals.stats && this.heatVals.stats[this.candles.length - 1];
      if (!stats || stats.n < HEAT_MIN) return;
      const mean = stats.mean;
      const variance = Math.max(0, stats.m2 / stats.n);
      const std = variance <= 1e-14 * mean * mean ? 0 : Math.sqrt(variance);
      if (!(mean > 0) || !Number.isFinite(mean) || !Number.isFinite(std)) return;

      const margins = this.chart.priceScale('vol').options().scaleMargins;
      const top = Math.max(0, size.height * margins.top);
      const bottom = Math.min(size.height, size.height * (1 - margins.bottom));
      if (bottom <= top) return;
      const levels = [0, ...[-0.5, 1, 2.5, 4, 5.5].map((k) => Math.max(0, mean + k * std))];
      const clamp = (y) => Math.max(top, Math.min(bottom, y));
      this.heatBands.bounds = { top, bottom, width: size.width };
      this.heatBands.mean = mean;
      this.heatBands.std = std;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, top, size.width, bottom - top);
      ctx.clip();
      for (let i = 0; i < HEAT_LEVELS.length; i++) {
        const low = levels[i], high = levels[i + 1];
        if (high <= low) continue;
        const yLow = this.volSeries.priceToCoordinate(low), yHigh = this.volSeries.priceToCoordinate(high);
        if (yLow == null || yHigh == null || !Number.isFinite(yLow) || !Number.isFinite(yHigh)) continue;
        const y1 = clamp(yHigh), y2 = clamp(yLow);
        if (y2 <= y1) continue;
        const color = hexA(HEAT_LEVELS[i].color, 0.15);
        ctx.fillStyle = color;
        ctx.fillRect(0, y1, size.width, y2 - y1);
        this.heatBands.bands.push({ level: i, low, high, top: y1, bottom: y2, color });
      }
      ctx.restore();
    }

    // Full render on load/refresh; live ticks recalculate and redraw only the changed tail.
    renderIndicators(from) {
      const cs = this.candles;
      if (!cs.length) return;
      const inc = from != null && from > 0 && from < cs.length && this.indicatorCs === cs && !!this.closeVals;
      const start = inc ? from : 0;
      if (!inc) this.closeVals = cs.map((c) => c.close);
      else {
        this.closeVals.length = cs.length;
        for (let i = start; i < cs.length; i++) this.closeVals[i] = cs[i].close;
      }
      const closes = this.closeVals;
      const heat = !!this.cfg.ind.heat;
      this.heatVals = heat ? heatCalc(cs, start, inc ? this.heatVals : null) : null;
      if (!inc) this.renderVolume();
      else for (let i = start; i < cs.length; i++) this.volSeries.update(this.volumePoint(i));

      const point = (i, v) => v == null ? { time: cs[i].time } : { time: cs[i].time, value: v };
      const put = (series, values, valueAt) => {
        const get = valueAt || ((i) => values[i]);
        if (inc) {
          for (let i = start; i < cs.length; i++) series.update(point(i, get(i)));
        } else {
          const data = new Array(cs.length);
          for (let i = 0; i < cs.length; i++) data[i] = point(i, get(i));
          series.setData(data);
        }
      };
      if (!inc) this.emaVals = {};
      for (const [k, n] of [['ema20', 20], ['ema50', 50], ['ema200', 200]]) {
        this.emaVals[k] = emaCalc(closes, n, start, inc ? this.emaVals[k] : null);
        put(this.ema[k], this.emaVals[k]);
      }
      this.rsiVals = rsiCalc(closes, 14, start, inc ? this.rsiVals : null);
      put(this.rsiSeries, this.rsiVals);
      this.rsiMaVals = rsiMaCalc(this.rsiVals, start, inc ? this.rsiMaVals : null);
      put(this.rsiMaSeries, this.rsiMaVals);

      this.st = supertrendCalc(cs, ST_PERIOD, ST_MULT, start, inc ? this.st : null);
      this.ms = structureCalc(cs, PIVOT_LR, start, inc ? this.ms : null);
      const st = this.st;
      put(this.stBull, null, (i) => st.dir[i] === 1 ? st.line[i] : null);
      put(this.stBear, null, (i) => st.dir[i] === -1 ? st.line[i] : null);
      if (!inc) this.flipMarkers = [];
      else {
        const changed = cs[start].time;
        while (this.flipMarkers.length && this.flipMarkers[this.flipMarkers.length - 1].time >= changed) this.flipMarkers.pop();
      }
      for (let i = Math.max(1, start); i < cs.length; i++) {
        if (st.line[i] != null && st.dir[i - 1] !== 0 && st.dir[i] !== st.dir[i - 1]) {
          this.flipMarkers.push(st.dir[i] === 1
            ? { time: cs[i].time, position: 'belowBar', color: BULL, shape: 'arrowUp', text: 'Bullish', _o: 0, i }
            : { time: cs[i].time, position: 'aboveBar', color: BEAR, shape: 'arrowDown', text: 'Bearish', _o: 0, i });
        }
      }
      this.indicatorCs = cs;
      this.liveDirty = false;
      this.liveFrom = null;
      this.renderMarkers();
      if (!inc) {
        this.alignScales();
        this.syncRsiTime();
        this.updateMargins();
      }
    }

    /* Merged Bullish/Bearish and HH/HL/LH/LL markers */
    renderMarkers() {
      const cs = this.candles;
      if (!cs.length || !this.st || !this.ms) return;
      const ind = this.cfg.ind;
      const trendMarkers = ind.trend ? (this.flipMarkers || []) : [];
      const markers = trendMarkers.slice();
      const boxes = [];
      const area = this.plotArea();
      const range = this.chart.timeScale().getVisibleLogicalRange();
      const inside = (i) => !range || (i >= Math.floor(range.from) - 1 && i <= Math.ceil(range.to) + 1);
      if (ind.structure && this.ms) {
        const narrow = (this.mainEl.clientWidth || 1000) < 560;
        const legendH = (this.legend.offsetTop || 0) + (this.legend.offsetHeight || 0);
        const legendRight = this.legend ? Math.max(0, ...[...this.legend.children].map((el) => el.offsetLeft + el.offsetWidth)) : 0;
        for (const m of trendMarkers) {
          if (!inside(m.i)) continue;
          const x = this.timeToX(m.time);
          const c = cs[m.i];
          const y = this.priceToY(m.position === 'aboveBar' ? c.high : c.low);
          if (x == null || y == null) continue;
          boxes.push({ x, y: y + (m.position === 'aboveBar' ? -22 : 22), w: 42 });
        }
        // Newest visible swings win. Avoid overlap between highs, lows and trend arrows.
        for (let k = this.ms.swings.length - 1; k >= 0; k--) {
          const sw = this.ms.swings[k];
          if (!sw.label || !inside(sw.i)) continue;
          const x = this.timeToX(cs[sw.i].time);
          const baseY = this.priceToY(sw.price);
          const y = baseY == null ? null : baseY + (sw.kind === 'high' ? -21 : 21);
          if (x != null) {
            if (x < 8 || x > area.plotW - 8) continue;
            if (y != null) {
              if (y < 6 || y > area.plotH - 6) continue;
              if (y < legendH && x < legendRight + 10) continue;
            }
            const gap = narrow ? 34 : 28;
            if (boxes.some((b) => Math.abs(b.x - x) < Math.max(gap, (b.w + 20) / 2) &&
                (y == null || Math.abs(b.y - y) < 27))) continue;
            boxes.push({ x, y: y == null ? -1000 : y, w: 20 });
          }
          const up = sw.label === 'HH' || sw.label === 'HL';
          markers.push({ time: cs[sw.i].time, position: sw.kind === 'high' ? 'aboveBar' : 'belowBar', color: up ? BULL : BEAR, shape: 'circle', text: sw.label, _o: 1 });
        }
      }
      this.markerBoxes = boxes;
      markers.sort((a, b) => (a.time - b.time) || (a._o - b._o));
      const clean = markers.map((m) => ({ time: m.time, position: m.position, color: m.color, shape: m.shape, text: m.text }));
      const old = this.lastMarkers;
      let same = !!old && old.length === clean.length;
      if (same) for (let i = 0; i < clean.length; i++) {
        const a = old[i], b = clean[i];
        if (a.time !== b.time || a.position !== b.position || a.color !== b.color || a.shape !== b.shape || a.text !== b.text) { same = false; break; }
      }
      if (!same) {
        this.candleSeries.setMarkers(clean);
        this.lastMarkers = clean;
      }
    }

    trendRegime() {
      if (!this.st || !this.st.dir.length) return 0;
      return this.st.dir[this.st.dir.length - 1] || 0;
    }

    /* live trade from websocket */
    onTrade(price, size, tsMs) {
      try { this.applyTrade(price, size, tsMs); } catch (e) {
        console.warn('Live chart update failed', e);
        if (this.chartBroken()) this.recoverChart('live update failed');
      }
    }

    applyTrade(price, size, tsMs) {
      if (!this.candles.length || !this.loaded || this.loaded.coin !== this.coin || this.loaded.tf !== this.tf) return;
      const sec = TFS[this.tf].sec;
      const t = Math.floor((tsMs || Date.now()) / 1000);
      const bucket = Math.floor(t / sec) * sec;
      const cs = this.candles;
      const last = cs[cs.length - 1];
      const changed = cs.length - 1;
      let c;
      if (bucket > last.time) {
        let t = last.time + sec, guard = 0;
        while (t < bucket && guard < 3000) {
          const pc = cs[cs.length - 1].close;
          cs.push({ time: t, open: pc, high: pc, low: pc, close: pc, volume: 0, filled: true });
          this.candleSeries.update({ time: t, open: pc, high: pc, low: pc, close: pc });
          t += sec; guard++;
        }
        const pc = cs[cs.length - 1].close;
        c = { time: bucket, open: pc, high: Math.max(pc, price), low: Math.min(pc, price), close: price, volume: size || 0 };
        cs.push(c);
      } else if (bucket === last.time) {
        c = last;
        c.close = price; c.high = Math.max(c.high, price); c.low = Math.min(c.low, price); c.volume += size || 0;
      } else {
        // Ignore late trades so an older price cannot overwrite the latest quote.
        return;
      }
      this.avpVersion = (this.avpVersion || 0) + 1;
      this.lastPrice = price;
      this.candleSeries.update({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close });
      this.liveFrom = this.liveDirty && this.liveFrom != null ? Math.min(this.liveFrom, changed) : changed;
      this.liveDirty = true;
      this.scheduleLive();
      this.updateQuote();
    }

    scheduleLive() {
      if (this.liveRaf) return;
      this.liveRaf = requestAnimationFrame(() => {
        this.liveRaf = 0;
        if (!this.liveDirty) return;
        const from = this.liveFrom;
        this.liveDirty = false;
        this.liveFrom = null;
        this.renderIndicators(from == null ? undefined : from);
        this.refreshLegend();
        this.alignScales();
        this.syncRsiTime();
        this.scheduleDraw();
      });
    }

    /* polling fallback / gap repair: merge latest REST candles */
    async refreshTail() {
      if (!this.candles.length) return this.load(true);
      if (this.loaded && (this.loaded.coin !== this.coin || this.loaded.tf !== this.tf)) return;
      const seq = this.loadSeq;
      const tf = TFS[this.tf];
      try {
        const now = Math.floor(Date.now() / 1000);
        const tail = await sharedTail(this.coin, this.tf);
        const rows = tail.rows;
        if (seq !== this.loadSeq) return;
        let fresh = rows.map((r) => ({ time: +r[0], open: +r[3], high: +r[2], low: +r[1], close: +r[4], volume: +r[5] || 0 })).sort((a, b) => a.time - b.time);
        if (tf.agg) {
          fresh = aggregate(fresh, tf.sec);
          // The refresh window can start in the middle of a 4h candle. Keep the complete
          // candle already loaded instead of replacing it with a partial one.
          const requestStart = tail.requestStart;
          if (fresh.length && fresh[0].time < requestStart && this.indexAt(fresh[0].time) >= 0) fresh.shift();
        }
        if (!fresh.length) return;
        const map = new Map(this.candles.map((c) => [c.time, c]));
        for (const c of fresh) map.set(c.time, c);
        // keep previously filled (no-trade) buckets that the exchange still omits
        for (const c of this.candles) if (c.filled && !map.has(c.time)) map.set(c.time, c);
        // drop filled buckets inside the refreshed window (continuous() rebuilds them); keep older history
        const freshStart = fresh[0].time;
        const merged = [...map.values()].sort((a, b) => a.time - b.time).filter((c) => !(c.filled && c.time >= freshStart));
        const next = continuous(merged, tf.sec);
        candleCache.set(this.coin + '|' + this.tf, { at: Date.now(), promise: Promise.resolve(next.map((c) => ({ ...c }))) });
        const prev = this.candles;
        let unchanged = next.length === prev.length;
        if (unchanged) for (let i = 0; i < next.length; i++) {
          const a = next[i], b = prev[i];
          if (a.time !== b.time || a.open !== b.open || a.high !== b.high || a.low !== b.low || a.close !== b.close || a.volume !== b.volume || !!a.filled !== !!b.filled) { unchanged = false; break; }
        }
        if (unchanged && !this.liveDirty) { this.updateQuote(); return; }
        this.candles = next;
        this.avpVersion = (this.avpVersion || 0) + 1;
        this.lastPrice = this.candles[this.candles.length - 1].close;
        this.candleSeries.setData(this.candles.map((c) => ({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close })));
        this.renderIndicators();
        this.updateQuote();
        this.refreshLegend();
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

    refreshLegend() {
      this.updateLegend(this.crossTime != null && this.indexAt(this.crossTime) >= 0 ? this.crossTime : null);
    }

    updateLegend(time) {
      fmtCoin = this.coin;
      const cs = this.candles;
      if (!cs.length) { this.legend.innerHTML = ''; this.legendHtml = ''; return; }
      let idx = cs.length - 1;
      if (time != null) { const j = this.indexAt(time); if (j >= 0) idx = j; }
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
        const tip = HEAT_TIP + (hv ? '. Compared with the previous ' + hv.n + ' traded bars.' : '');
        h += '<span class="heatlegend" title="' + tip + '"><span style="color:' + (lv ? lv.color : '#a3a3a3') + '">Heat: ' +
          (hv ? lv.label + ' (z ' + (Math.abs(hv.z) < 0.05 ? '0.0' : hv.z.toFixed(1)) + ')' : 'n/a') + '</span>' + HEAT_KEY + '</span>';
      }
      h += '</div>';
      if (this.legendHtml !== h) {
        this.legend.innerHTML = h;
        this.legendHtml = h;
        const lh = this.legend.offsetHeight;
        if (lh !== this.legendHeight) { this.legendHeight = lh; this.updateMargins(); }
      }
      if (this.cfg.ind.rsi && this.rsiVals) {
        const rv = this.rsiVals[idx];
        const label = this.el.querySelector('.rsilabel');
        const value = rv != null ? rv.toFixed(2) : '—';
        const zone = rv == null ? '' : rv >= 70 ? 'Overbought' : rv <= 30 ? 'Oversold' : '';
        const b = label.querySelector('b');
        if (b.textContent !== value) b.textContent = value;
        let ma = label.querySelector('.rsima');
        if (!ma) {
          ma = document.createElement('span');
          ma.className = 'rsima';
          ma.style.color = '#f7d02c';
          ma.style.marginLeft = '6px';
          ma.title = 'RSI-based moving average: SMA 14 of RSI';
          label.appendChild(ma);
        }
        const mv = this.rsiMaVals ? this.rsiMaVals[idx] : null;
        const maText = 'SMA 14 ' + (mv != null ? mv.toFixed(2) : '—');
        if (ma.textContent !== maText) ma.textContent = maText;
        let z = label.querySelector('.rsizone');
        if (!z) { z = document.createElement('span'); z.className = 'rsizone'; label.appendChild(z); }
        if (z.textContent !== zone) z.textContent = zone;
        z.style.color = zone === 'Overbought' ? '#ff8a84' : '#7ee08c';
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
      try {
        this.paintOverlay();
        this.overlayErrors = 0;
      } catch (e) {
        // Never leave the overlay half-drawn or stop later redraws because of one bad frame.
        this.overlayErrors = (this.overlayErrors || 0) + 1;
        console.warn('Chart overlay draw failed', e);
        try { this.ctx.restore(); } catch (e2) { /* ignore */ }
        if (this.overlayErrors >= 3 && this.chartBroken()) this.recoverChart('overlay errors');
      }
    }

    paintOverlay() {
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
      this.botPositionBoxes = [];
      if (window.__paperBotPaintBoxes) {
        try { window.__paperBotPaintBoxes(this, ctx, area); } catch (e) { /* bot overlay must not break drawings */ }
      }
      if (this.cfg.ind.structure && this.ms) this.paintBos(area);
      const list = getDrawings(this.coin, this.tf);
      // Profiles sit behind the user's lines so those lines stay easy to read.
      this.avpLabelBoxes = [];
      this.avpBadgeBoxes = [];
      this.frvpBadges = new Map();
      this.positionLabelBoxes = [];
      list.forEach((d, idx) => { if (isProfile(d) && idx !== this.selected) this.paintDrawing(d, area, false, idx); });
      list.forEach((d, idx) => { if (isProfile(d) && idx === this.selected) this.paintDrawing(d, area, false, idx); });
      list.forEach((d, idx) => { if (!isProfile(d)) this.paintDrawing(d, area, false, idx); });
      const ap = autopilotOverlay;
      if (ap && ap.pane === this.i && ap.coin === this.coin && ap.tf === this.tf && this.avpReady()) {
        for (const d of ap.list) {
          try { if (d.type === 'zone') this.paintAutopilotZone(d, area); else this.paintDrawing(d, area, false, null); } catch (e) { /* overlay must not break drawings */ }
        }
      }
      if (tool === 'avp' && this.hover && this.i === activeIdx && this.avpReady()) {
        const hx = this.timeToX(this.hover.t);
        const hi = hx == null ? -1 : this.avpIndexAtX(hx);
        const px = hi < 0 ? null : this.timeToX(this.candles[hi].time);
        if (px != null) {
          ctx.save();
          ctx.strokeStyle = 'rgba(247,183,49,.65)'; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.moveTo(Math.round(px) + 0.5, 0); ctx.lineTo(Math.round(px) + 0.5, area.plotH); ctx.stroke();
          ctx.restore();
        }
      }
      if (this.pending && this.hover) {
        this.paintDrawing({ type: this.pending.type, a: this.pending.a, b: this.hover }, area, true);
      } else if (this.pending) {
        this.paintAnchor(this.pending.a);
      }
      if (tool !== 'cursor' && this.hover && this.i === activeIdx && !this.pending) {
        // small crosshair hint
      }
      this.botClosedMarkers = [];
      if (window.__paperBotPaint) {
        area.sec = TFS[this.tf].sec;
        try { window.__paperBotPaint(this, ctx, area); } catch (e) { /* bot overlay must not break drawings */ }
      }
      ctx.restore();
      // price labels on the axis (outside clip)
      for (const d of getDrawings(this.coin, this.tf)) this.paintAxisLabels(d, area);
      this.syncStyleBar();
    }

    paintAutopilotZone(d, area) {
      const ctx = this.ctx;
      const y1 = this.priceToY(d.high), y2 = this.priceToY(d.low);
      if (y1 == null || y2 == null) return;
      const tx = this.timeToX(d.t);
      const x0 = tx == null ? 0 : Math.max(0, tx);
      const col = d.kind === 'support' ? '38,166,154' : '239,83,80';
      ctx.save();
      ctx.fillStyle = 'rgba(' + col + ',.16)';
      ctx.fillRect(x0, Math.min(y1, y2), Math.max(0, area.plotW - x0), Math.max(2, Math.abs(y2 - y1)));
      ctx.strokeStyle = 'rgba(' + col + ',.7)'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      for (const y of [y1, y2]) { ctx.beginPath(); ctx.moveTo(x0, Math.round(y) + 0.5); ctx.lineTo(area.plotW, Math.round(y) + 0.5); ctx.stroke(); }
      ctx.setLineDash([]);
      ctx.font = '600 10px system-ui, sans-serif'; ctx.fillStyle = 'rgba(' + col + ',.95)'; ctx.textBaseline = 'bottom';
      ctx.fillText(d.kind === 'support' ? 'Support zone' : 'Resistance zone', Math.min(x0 + 4, area.plotW - 90), Math.min(y1, y2) - 2);
      ctx.restore();
    }

    paintBos(area) {
      const ctx = this.ctx;
      const cs = this.candles;
      ctx.save();
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      const bosLabels = [];
      // Newest breaks get label priority.
      for (let k = this.ms.bos.length - 1; k >= 0; k--) {
        const b = this.ms.bos[k];
        const x1 = this.timeToX(cs[b.from].time), x2 = this.timeToX(cs[b.to].time), y = this.priceToY(b.price);
        if (x1 == null || x2 == null || y == null) continue;
        if (x2 < 0 || x1 > area.plotW || y < 0 || y > area.plotH) continue;
        const col = b.dir === 1 ? BULL : BEAR;
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = hexA(col, 0.85);
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x1, y + 0.5); ctx.lineTo(x2, y + 0.5); ctx.stroke();
        ctx.restore();
        const txt = 'BOS';
        const tw = ctx.measureText(txt).width + 8;
        const left = Math.max(0, x1), right = Math.min(area.plotW, x2);
        const lx = Math.max(tw / 2, Math.min((left + right) / 2, area.plotW - tw / 2));
        const candidates = b.dir === 1 ? [y - 8, y + 8] : [y + 8, y - 8];
        let placed = null;
        for (const ly of candidates) {
          if (ly < 6 || ly > area.plotH - 6) continue;
          if (bosLabels.some((q) => Math.abs(q[0] - lx) < tw + 2 && Math.abs(q[1] - ly) < 14)) continue;
          if ((this.markerBoxes || []).some((q) => Math.abs(q.x - lx) < (q.w + tw) / 2 && Math.abs(q.y - ly) < 14)) continue;
          placed = ly;
          break;
        }
        if (placed == null) continue;
        bosLabels.push([lx, placed]);
        ctx.fillStyle = 'rgba(0,0,0,.7)';
        ctx.fillRect(lx - tw / 2, placed - 6, tw, 12);
        ctx.fillStyle = col;
        ctx.fillText(txt, lx, placed + 0.5);
      }
      ctx.restore();
    }

    /* ---------- anchored volume profile drawing ---------- */
    avpReady() {
      return !!(this.candles.length && this.loaded && this.loaded.coin === this.coin && this.loaded.tf === this.tf);
    }

    getAVP(d) {
      if (d && d.type === 'frvp') return this.getFRVP(d);
      if (!d || !d.a || !this.avpReady()) return null;
      if (!this.avpCache) this.avpCache = new Map();
      const count = avpRows(d);
      const key = this.coin + '|' + this.tf + '|' + d.a.t + '|' + count;
      const version = this.avpVersion || 0;
      const hit = this.avpCache.get(key);
      if (hit && hit.candles === this.candles && hit.version === version) return hit.profile;
      const profile = calcVolumeProfile(this.candles, d.a.t, count);
      this.avpComputations = (this.avpComputations || 0) + 1;
      if (this.avpCache.size >= 32 && !this.avpCache.has(key)) this.avpCache.delete(this.avpCache.keys().next().value);
      this.avpCache.set(key, { candles: this.candles, version, profile });
      return profile;
    }

    frvpIndex(t) {
      const cs = this.candles, n = cs.length;
      if (!n || !Number.isFinite(t)) return 0;
      const sec = TFS[this.tf].sec;
      if (t <= cs[0].time) return Math.round((t - cs[0].time) / sec);
      if (t >= cs[n - 1].time) return n - 1 + Math.round((t - cs[n - 1].time) / sec);
      const i = lowerBoundTime(cs, t);
      return Math.abs(cs[i - 1].time - t) < Math.abs(cs[i].time - t) ? i - 1 : i;
    }

    frvpTime(i) {
      const cs = this.candles, n = cs.length, sec = TFS[this.tf].sec;
      if (i <= 0) return cs[0].time + i * sec;
      if (i >= n - 1) return cs[n - 1].time + (i - n + 1) * sec;
      return cs[i].time;
    }

    getFRVP(d) {
      if (!d || !d.a || !d.b || !this.avpReady()) return null;
      const cs = this.candles;
      const t1 = Math.min(d.a.t, d.b.t), t2 = Math.max(d.a.t, d.b.t);
      if (!Number.isFinite(t1) || !Number.isFinite(t2)) return null;
      if (t2 < cs[0].time || t1 > cs[cs.length - 1].time) return null;
      if (!this.avpCache) this.avpCache = new Map();
      const count = avpRows(d), version = this.avpVersion || 0;
      const key = this.coin + '|' + this.tf + '|frvp|' + t1 + '|' + t2 + '|' + count;
      const start = lowerBoundTime(cs, t1);
      const limit = lowerBoundTime(cs, t2 + 0.001);
      if (start >= limit) return null;
      const hit = this.avpCache.get(key);
      // Historical ranges do not need recalculation on every live tick.
      if (hit && hit.candles === cs && (hit.version === version ||
          (hit.historical && limit < cs.length && hit.start === start && hit.limit === limit))) return hit.profile;
      const profile = calcVolumeProfile(cs, t1, count, limit);
      if (profile) profile.end = limit - 1;
      this.avpComputations = (this.avpComputations || 0) + 1;
      if (this.avpCache.size >= 32 && !this.avpCache.has(key)) this.avpCache.delete(this.avpCache.keys().next().value);
      this.avpCache.set(key, { candles: cs, version, profile, historical: limit < cs.length, start, limit });
      return profile;
    }

    frvpGeometry(d, area) {
      const p = this.getFRVP(d);
      if (!p) return null;
      const cs = this.candles;
      const spacing = this.chart.timeScale().options().barSpacing || 7;
      const firstX = this.timeToX(cs[p.start].time), ex = this.timeToX(cs[p.end].time);
      const top = this.priceToY(p.high), bottom = this.priceToY(p.low);
      if ([firstX, ex, top, bottom].some((v) => v == null || !Number.isFinite(v))) return null;
      const sx = firstX - spacing / 2;
      const endX = ex + spacing / 2;
      const right = Math.min(area.plotW, endX);
      const hidden = sx > area.plotW || endX < 0;
      const maxW = Math.max(0, endX - sx) * 0.50;
      const mid = (top + bottom) / 2;
      const handleY = Math.max(8, Math.min(area.plotH - 8, mid));
      return { fixed: true, p, sx, ex, endX, right, top, bottom, maxW, hidden,
        handleX: Math.max(5, Math.min(area.plotW - 5, sx)),
        endHandleX: Math.max(5, Math.min(area.plotW - 5, endX)), handleY };
    }

    hitFRVPHandle(d, x, y, area, radius) {
      const g = this.frvpGeometry(d, area);
      if (!g || g.hidden) return null;
      let best = null, dist = Infinity;
      const handles = [['a', g.handleX, g.p.partial || g.sx >= -1], ['b', g.endHandleX, g.endX <= area.plotW + 1]];
      for (const [part, hx, visible] of handles) {
        if (!visible) continue;
        if ((part === 'a' && g.sx > area.plotW) || (part === 'b' && g.endX < 0)) continue;
        const dd = Math.hypot(hx - x, g.handleY - y);
        if (dd <= radius && dd < dist) { best = part; dist = dd; }
      }
      return best;
    }

    hitFRVP(d, x, y, area, tolerance, selected) {
      const g = this.frvpGeometry(d, area);
      if (!g || g.hidden) return null;
      const p = g.p, top = Math.min(g.top, g.bottom), bottom = Math.max(g.top, g.bottom);
      const key = d.a.t + '|' + d.b.t;
      const badge = this.frvpBadges && this.frvpBadges.get(key);
      if (badge && x >= badge.x && x <= badge.x + badge.w && y >= badge.y && y <= badge.y + badge.h) return 'body';
      const near = this.pointerType === 'touch' || window.innerWidth < 760 ? 12 : 6;
      if (y >= top - near && y <= bottom + near) {
        const da = Math.abs(x - g.handleX), db = Math.abs(x - g.endHandleX);
        const va = g.p.partial || (g.sx >= 0 && g.sx <= area.plotW);
        const vb = g.endX >= 0 && g.endX <= area.plotW;
        if (va && da <= near && (!vb || da <= db)) return 'a';
        if (vb && db <= near) return 'b';
      }
      if (x < g.sx || x > g.endX) return null;
      if (!p.empty) {
        for (const price of [p.poc, p.vah, p.val]) {
          const py = this.priceToY(price);
          if (py != null && Math.abs(py - y) <= near) return 'body';
        }
        for (const r of p.rows) {
          if (!(r.total > 0)) continue;
          const y1 = this.priceToY(r.high), y2 = this.priceToY(r.low);
          if (y1 == null || y2 == null) continue;
          const width = Math.max(3, g.maxW * r.total / p.max);
          if (y >= Math.min(y1, y2) && y <= Math.max(y1, y2) && x <= g.sx + width) return 'body';
        }
      }
      // Selected ranges can also be moved by dragging anywhere inside their box.
      if (selected && y >= top && y <= bottom) return 'body';
      return null;
    }

    dragFRVP(d, x) {
      const drag = this.drag, o = drag.orig, cs = this.candles;
      if (!drag.moved || !this.avpReady()) return false;
      const spacing = this.chart.timeScale().options().barSpacing || 7;
      const delta = Math.round((x - drag.startX) / spacing);
      const last = cs.length - 1;
      let ia = this.frvpIndex(o.a.t), ib = this.frvpIndex(o.b.t);
      if (drag.part === 'a' || drag.part === 'b') {
        // Identify the visual edge even if a previous interaction left reversed endpoints.
        let lo = Math.min(ia, ib), hi = Math.max(ia, ib);
        if (drag.part === 'a') {
          const origin = o.a.t !== o.b.t && ia > ib ? lo : ia;
          const base = o.a.t < cs[0].time || o.b.t < cs[0].time ? 0 : origin;
          lo = Math.max(0, Math.min(last, base + delta));
        } else {
          hi = Math.max(0, Math.min(last, Math.max(ia, ib) + delta));
        }
        ia = Math.min(lo, hi); ib = Math.max(lo, hi);
      } else {
        let lo = Math.min(ia, ib), hi = Math.max(ia, ib);
        const move = Math.max(-hi, Math.min(last - hi, delta));
        ia = lo + move; ib = hi + move;
      }
      const pa = o.a.t <= o.b.t ? o.a.p : o.b.p;
      const pb = o.a.t <= o.b.t ? o.b.p : o.a.p;
      d.a = { t: this.frvpTime(ia), p: pa };
      d.b = { t: this.frvpTime(ib), p: pb };
      return true;
    }

    avpIndexAtX(x) {
      const cs = this.candles;
      if (!cs.length) return -1;
      const logical = this.chart.timeScale().coordinateToLogical(x);
      if (logical == null || !isFinite(logical)) return -1;
      return Math.max(0, Math.min(cs.length - 1, Math.round(logical)));
    }

    avpGeometry(d, area) {
      if (d && d.type === 'frvp') return this.frvpGeometry(d, area);
      const p = this.getAVP(d);
      if (!p) return null;
      const cs = this.candles;
      const sx = this.timeToX(cs[p.start].time);
      const ex = this.timeToX(cs[cs.length - 1].time);
      const top = this.priceToY(p.high), bottom = this.priceToY(p.low);
      if ([sx, ex, top, bottom].some((v) => v == null || !isFinite(v))) return null;
      const spacing = this.chart.timeScale().options().barSpacing || 7;
      let right = Math.min(area.plotW, ex + spacing / 2);
      const visibleLeft = Math.max(0, sx);
      const hidden = sx > area.plotW || ex + spacing / 2 < 0;
      const minW = Math.min(64, area.plotW * 0.2);
      let maxW = Math.max(0, right - sx) * 0.30;
      maxW = Math.min(maxW, area.plotW * 0.32);
      // A recently anchored profile uses some of the space after the latest candle.
      if (maxW < minW) {
        right = Math.min(area.plotW, Math.max(right, sx + minW));
        maxW = Math.min(minW, Math.max(0, right));
      }
      // Keep the histogram visible when the user has scrolled so the anchor is off-screen.
      if (sx < 0 && right > visibleLeft) maxW = Math.min(maxW, Math.max(minW, (right - visibleLeft) * 0.45));

      const handleX = p.partial ? Math.max(6, Math.min(area.plotW - 6, sx)) : sx;
      let handleY = this.priceToY(d.a.p);
      if (handleY == null || !isFinite(handleY)) handleY = (top + bottom) / 2;
      handleY = Math.max(Math.min(top, bottom), Math.min(Math.max(top, bottom), handleY));
      handleY = Math.max(10, Math.min(area.plotH - 10, handleY));
      return { p, sx, ex, right, top, bottom, maxW, hidden, handleX, handleY };
    }

    paintAVP(d, area, selected, hovered) {
      const ctx = this.ctx;
      const g = this.avpGeometry(d, area);
      if (!g || g.hidden) return;
      const p = g.p;
      const custom = normColor(d.color);
      const accent = custom || '#f7b731';
      const levelColor = custom || '#a0b4cc';
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      ctx.setLineDash([]);

      const fixed = d.type === 'frvp';
      if (fixed) {
        const left = Math.max(0, g.sx), rightEdge = Math.min(area.plotW, g.endX);
        if (rightEdge > left) {
          ctx.fillStyle = hexA(accent, selected ? 0.075 : 0.035);
          ctx.fillRect(left, g.top, rightEdge - left, g.bottom - g.top);
        }
      }
      const bars = p.rows.map((r) => {
        const y1 = this.priceToY(r.high), y2 = this.priceToY(r.low);
        const width = p.max > 0 ? g.maxW * r.total / p.max : 0;
        return { r, y1, y2, width };
      });
      bars.forEach((b, j) => {
        if (b.y1 == null || b.y2 == null || b.width <= 0) return;
        const y = Math.min(b.y1, b.y2), h = Math.abs(b.y2 - b.y1);
        if (y + h < 0 || y > area.plotH) return;
        const gap = h >= 5 ? 1 : 0;
        const bh = Math.max(1, h - gap);
        const inVA = j >= p.vaLow && j <= p.vaHigh;
        const side = avpSide(b.r.up, b.r.down);
        const balanced = inVA ? 0.42 : 0.30;
        const strong = inVA ? 0.76 : 0.58;
        const weak = inVA ? 0.17 : 0.12;
        const boost = selected || hovered ? 0.05 : 0;
        const alphaFor = (s) => (side === 0 ? balanced : side === s ? strong + boost : weak);
        const upW = b.r.total > 0 ? b.width * b.r.up / b.r.total : 0;
        if (fixed) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(g.sx, 0, Math.max(0, g.endX - g.sx), area.plotH);
          ctx.clip();
          ctx.fillStyle = hexA(AVP_UP, alphaFor(1));
          ctx.fillRect(g.sx, y, upW, bh);
          ctx.fillStyle = hexA(AVP_DOWN, alphaFor(-1));
          ctx.fillRect(g.sx + upW, y, b.width - upW, bh);
          const markW = Math.min(b.width, area.plotW < 220 ? 2 : b.width < 6 ? Math.max(1.5, b.width) : 3);
          ctx.fillStyle = side === 0 ? AVP_EVEN : side > 0 ? AVP_UP : AVP_DOWN;
          ctx.fillRect(g.sx, y, markW, bh);
          ctx.restore();
          return;
        }
        // Up volume starts at the right edge; down volume continues outward to the left.
        // Directional colors stay consistent when a custom color tints the profile's lines.
        ctx.fillStyle = hexA(AVP_UP, alphaFor(1));
        ctx.fillRect(g.right - upW, y, upW, bh);
        ctx.fillStyle = hexA(AVP_DOWN, alphaFor(-1));
        ctx.fillRect(g.right - b.width, y, b.width - upW, bh);

        // Aligned dominance marker along the right edge of the histogram.
        const markW = area.plotW < 220 ? 2 : b.width < 6 ? Math.max(1.5, b.width) : 3;
        ctx.fillStyle = side === 0 ? AVP_EVEN : side > 0 ? AVP_UP : AVP_DOWN;
        ctx.fillRect(g.right - markW, y, markW, bh);
      });
      if (fixed) {
        const edges = [[g.handleX, g.p.partial || (g.sx >= -1 && g.sx <= area.plotW + 1)],
                       [g.endHandleX, g.endX >= -1 && g.endX <= area.plotW + 1]];
        for (const [edge, visible] of edges) {
          if (!visible) continue;
          ctx.strokeStyle = hexA(accent, selected ? 0.75 : hovered ? 0.6 : 0.35);
          ctx.lineWidth = selected ? 1.3 : 1;
          ctx.setLineDash(d.dashed ? [5, 4] : [3, 4]);
          ctx.beginPath();
          ctx.moveTo(Math.round(edge) + 0.5, g.top);
          ctx.lineTo(Math.round(edge) + 0.5, g.bottom);
          ctx.stroke();
          ctx.setLineDash([]);
          if (!this.drawingFRVPPreview) {
            ctx.beginPath();
            ctx.arc(edge, g.handleY, selected ? 5.5 : 3.5, 0, Math.PI * 2);
            ctx.fillStyle = selected ? '#ffffff' : hexA(accent, 0.85);
            ctx.fill();
            if (selected) { ctx.lineWidth = 2; ctx.strokeStyle = accent; ctx.stroke(); }
          }
        }
      }
      // Subtle anchor at the starting candle, with a handle that is always visible for dragging.
      const ax = p.partial ? g.handleX : g.sx;
      if (!fixed && ax >= -1 && ax <= area.plotW + 1) {
        ctx.strokeStyle = hexA(accent, selected ? 0.75 : hovered ? 0.6 : 0.32);
        ctx.lineWidth = selected ? 1.3 : 1;
        ctx.setLineDash(d.dashed ? [5, 4] : [3, 4]);
        ctx.beginPath();
        ctx.moveTo(Math.round(ax) + 0.5, Math.min(g.top, g.handleY));
        ctx.lineTo(Math.round(ax) + 0.5, Math.max(g.bottom, g.handleY));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(ax, g.handleY, selected ? 5.5 : 3.5, 0, Math.PI * 2);
        ctx.fillStyle = selected ? '#ffffff' : hexA(accent, 0.85);
        ctx.fill();
        if (selected) { ctx.lineWidth = 2; ctx.strokeStyle = accent; ctx.stroke(); }
      }

      const mobile = area.plotW < 500;
      ctx.font = (mobile ? '10px' : '11px') + ' system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      if (!this.avpLabelBoxes) this.avpLabelBoxes = [];

      const label = (txt, y, color, preferX) => {
        if (y < 0 || y > area.plotH) return;
        const tw = ctx.measureText(txt).width + 8;
        const lh = mobile ? 13 : 15;
        const x = Math.max(2, Math.min(preferX, area.plotW - tw - 2));
        const offsets = [0];
        for (let k = 1; k <= 5; k++) offsets.push(-k * (lh + 1), k * (lh + 1));
        let ly = null;
        for (const off of offsets) {
          const cy = y + off;
          if (cy < lh / 2 || cy > area.plotH - lh / 2) continue;
          const clash = this.avpLabelBoxes.some((b) => x < b.x + b.w + 2 && x + tw + 2 > b.x && Math.abs(cy - b.y) < lh);
          if (!clash) { ly = cy; break; }
        }
        if (ly == null) {
          if (!selected) return;
          ly = Math.max(lh / 2, Math.min(area.plotH - lh / 2, y));
        }
        this.avpLabelBoxes.push({ x, y: ly, w: tw });
        ctx.fillStyle = 'rgba(0,0,0,.76)';
        ctx.fillRect(x, ly - lh / 2, tw, lh);
        ctx.fillStyle = color;
        ctx.fillText(txt, x + 4, ly + 0.5);
      };

      const lx = Math.max(4, g.sx + 8);
      if (p.empty) {
        label((fixed ? 'FRVP' : 'AVP') + ': no volume', g.handleY - 14, accent, lx);
        ctx.restore();
        return;
      }

      const levels = [
        { name: 'POC', price: p.poc, color: accent, width: selected ? 1.8 : 1.4, dash: d.dashed ? [6, 4] : [] },
        { name: 'VAH', price: p.vah, color: levelColor, width: 1, dash: d.dashed ? [2, 4] : [5, 4] },
        { name: 'VAL', price: p.val, color: levelColor, width: 1, dash: d.dashed ? [2, 4] : [5, 4] },
      ];
      for (const lv of levels) {
        const y = this.priceToY(lv.price);
        if (y == null) continue;
        ctx.strokeStyle = lv.name === 'POC' ? hexA(lv.color, 0.95) : hexA(lv.color, 0.72);
        ctx.lineWidth = lv.width;
        ctx.setLineDash(lv.dash);
        ctx.beginPath();
        ctx.moveTo(Math.max(0, g.sx), Math.round(y) + 0.5);
        ctx.lineTo(g.right, Math.round(y) + 0.5);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      // Put labels to the left of the histogram when there is room.
      for (const lv of levels) {
        const y = this.priceToY(lv.price);
        if (y == null) continue;
        const txt = lv.name + ' ' + fmtPrice(lv.price);
        const tw = ctx.measureText(txt).width + 8;
        let x = lx;
        if (fixed) {
          x = Math.max(2, g.sx + g.maxW + 5);
          if (x + tw > g.right - 2) {
            x = g.right - tw - 4;
            if (tw > g.right - Math.max(0, g.sx)) continue;
          }
        } else if (x + tw > g.right - g.maxW - 4) {
          // Not enough room after the anchor: try placing the label before the anchor.
          if (g.sx - tw - 6 >= 2) x = g.sx - tw - 6;
        }
        label(txt, y, lv.color, x);
      }
      if (p.partial) {
        const y = Math.max(8, Math.min(area.plotH - 8, Math.min(g.top, g.handleY) - 10));
        label((fixed ? 'FRVP' : 'AVP') + ': partial history', y, accent, lx);
      }
      this.paintAVPSummary(d, g, area, selected, hovered);
      ctx.restore();
    }

    paintAVPSummary(d, g, area, selected, hovered) {
      const p = g.p;
      if (p.empty) return;
      const ctx = this.ctx;
      const narrow = area.plotW < 260;
      const size = area.plotW < 500 ? 10 : 11;
      const regular = size + 'px system-ui, sans-serif';
      const bold = '700 ' + size + 'px system-ui, sans-serif';
      let up = p.up, down = p.down;
      const side = avpSide(up, down);
      const upPct = Math.round(up / p.total * 100), downPct = 100 - upPct;
      const colorFor = (s) => s > 0 ? '#4fd1c0' : s < 0 ? '#ff7b74' : '#c4c4c4';

      let parts = [
        { text: '▲ ' + upPct + '%' + (narrow ? '' : ' Up'), color: side === -1 ? '#b8b8b8' : colorFor(1), bold: side === 1 },
        { text: ' · ', color: '#777777', bold: false },
        { text: '▼ ' + downPct + '%' + (narrow ? '' : ' Down'), color: side === 1 ? '#b8b8b8' : colorFor(-1), bold: side === -1 },
      ];
      const widthOf = (list) => list.reduce((sum, part) => {
        ctx.font = part.bold ? bold : regular;
        return sum + ctx.measureText(part.text).width;
      }, 0);
      let textW = widthOf(parts);
      if (textW + 14 > area.plotW - 4) {
        parts[0].text = '▲' + upPct + '%';
        parts[2].text = '▼' + downPct + '%';
        textW = widthOf(parts);
      }

      let pocText = '';
      let pocColor = '#c4c4c4';
      if (selected || hovered) {
        const r = p.rows[p.pocIndex];
        const ps = avpSide(r.up, r.down);
        pocColor = colorFor(ps);
        const pct = Math.round(Math.max(r.up, r.down) / r.total * 100);
        pocText = ps === 0 ? 'POC: balanced 50/50'
          : 'POC: ' + (ps > 0 ? '▲ ' : '▼ ') + pct + '% ' + (ps > 0 ? 'Up' : 'Down');
        if (ps === 0) {
          const pu = Math.round(r.up / r.total * 100);
          pocText = 'POC: balanced ' + pu + '/' + (100 - pu);
        }
      }
      ctx.font = regular;
      const pocW = pocText ? ctx.measureText(pocText).width : 0;
      const w = Math.min(area.plotW - 4, Math.ceil(Math.max(textW, pocW)) + 12);
      const h = pocText ? 34 : 20;
      const fixed = d.type === 'frvp';
      const centerX = fixed ? (Math.max(0, g.sx) + Math.min(area.plotW, g.endX) - w) / 2 : 0;
      const x = fixed ? Math.max(2, Math.min(area.plotW - w - 2, centerX)) : Math.max(2, area.plotW - w - 2);

      if (!this.avpBadgeBoxes) this.avpBadgeBoxes = [];
      const overlaps = (a, b) => a.x < b.x + b.w + 2 && a.x + a.w + 2 > b.x && a.y < b.y + b.h + 2 && a.y + a.h + 2 > b.y;
      const obstacles = this.avpBadgeBoxes.slice();
      try {
        const wr = this.wrap.getBoundingClientRect();
        for (const el of [this.legend, this.styleBar]) {
          if (!el || el.hidden) continue;
          // On smaller layouts the legend can extend across the whole pane.
          for (const child of (el === this.legend ? Array.from(el.children) : [el])) {
            const r = child.getBoundingClientRect();
            if (r.width && r.height) obstacles.push({ x: r.left - wr.left, y: r.top - wr.top, w: r.width, h: r.height });
          }
        }
      } catch (e) { /* ignore */ }

      const volumeTop = (this.cfg.ind.vol || this.cfg.ind.heat)
        ? area.plotH * (area.plotH < 300 ? 0.82 : 0.84) : area.plotH;
      const below = g.bottom + 5, above = g.top - h - 5;
      const candidates = [below, above];
      for (let k = 1; k <= 8; k++) {
        candidates.push(below + k * (h + 3), above - k * (h + 3));
      }
      // If the profile fills the pane, keep the summary flush right near its upper or lower edge.
      candidates.push(Math.max(2, Math.min(area.plotH - h - 2, g.top + 2)),
        Math.max(2, Math.min(area.plotH - h - 2, g.bottom - h - 2)));

      let chosen = null, best = Infinity;
      const boxes = [];
      if (!fixed) {
        for (const y0 of candidates) boxes.push({ x, y0 });
      } else {
        // Keep the fixed-range summary beside the range, preferring space above or below it.
        const left = Math.max(0, g.sx), right = Math.min(area.plotW, g.endX);
        const xs = [x, left, right - w].map(v => Math.max(2, Math.min(area.plotW - w - 2, v)));
        const ys = [above, below];
        for (let k = 1; k <= 3; k++) ys.push(above - k * (h + 3), below + k * (h + 3));
        for (const y0 of ys) for (const xx of xs) boxes.push({ x: xx, y0 });
        // Side positions help when the range fills most of the chart vertically.
        boxes.push({ x: Math.max(2, Math.min(area.plotW - w - 2, right + 5)), y0: g.top });
        boxes.push({ x: Math.max(2, Math.min(area.plotW - w - 2, left - w - 5)), y0: g.top });
        boxes.push({ x, y0: Math.max(2, Math.min(area.plotH - h - 2, g.top + 2)) });
        boxes.push({ x, y0: Math.max(2, Math.min(area.plotH - h - 2, g.bottom - h - 2)) });
      }
      const candleBoxes = [];
      if (fixed) {
        const range = this.chart.timeScale().getVisibleLogicalRange();
        if (range) {
          const from = Math.max(0, Math.floor(range.from)), to = Math.min(this.candles.length - 1, Math.ceil(range.to));
          const half = Math.max(1, (this.chart.timeScale().options().barSpacing || 7) / 2);
          for (let i = from; i <= to; i++) {
            const c = this.candles[i], cx = this.timeToX(c.time), hi = this.priceToY(c.high), lo = this.priceToY(c.low);
            if (cx != null && hi != null && lo != null) candleBoxes.push({ x: cx - half, y: Math.min(hi, lo), w: half * 2, h: Math.abs(lo - hi) });
          }
        }
      }
      for (let i = 0; i < boxes.length; i++) {
        const { y0 } = boxes[i], boxX = boxes[i].x;
        const y = Math.max(2, Math.min(area.plotH - h - 2, y0));
        const box = { x: boxX, y, w, h };
        let score = i * (fixed ? 0.3 : 0.1);
        if (fixed) {
          for (const c of candleBoxes) {
            if (c.x < box.x + w && c.x + c.w > box.x && c.y < y + h && c.y + c.h > y) score += 2;
          }
          if (this.avpLabelBoxes && this.avpLabelBoxes.some(l => overlaps(box, { x: l.x, y: l.y - 7, w: l.w, h: 14 }))) score += 12;
        }
        if (Math.abs(y - y0) > 0.5) score += 20;
        if (this.avpBadgeBoxes.some((b) => overlaps(box, b))) score += 1000;
        if (obstacles.some((b) => overlaps(box, b))) score += 100;
        if (y + h > volumeTop) score += 30;
        if (y < g.bottom && y + h > g.top) score += 15;
        if (score < best) { best = score; chosen = box; }
        if (score === 0) break;
      }
      if (!chosen) return;
      const badgeX = chosen.x;
      const y = chosen.y;
      this.avpBadgeBoxes.push(chosen);
      if (fixed && !this.drawingFRVPPreview) {
        if (!this.frvpBadges) this.frvpBadges = new Map();
        this.frvpBadges.set(d.a.t + '|' + d.b.t, chosen);
      }

      ctx.save();
      ctx.fillStyle = 'rgba(8,8,8,.90)';
      ctx.fillRect(badgeX, y, w, h);
      const custom = normColor(d.color);
      ctx.strokeStyle = custom ? hexA(custom, 0.85) : selected ? 'rgba(247,183,49,.75)' : 'rgba(255,255,255,.18)';
      ctx.lineWidth = 1;
      ctx.strokeRect(badgeX + 0.5, y + 0.5, w - 1, h - 1);

      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      let tx = badgeX + (w - textW) / 2;
      for (const part of parts) {
        ctx.font = part.bold ? bold : regular;
        ctx.fillStyle = part.color;
        ctx.fillText(part.text, tx, y + 9);
        tx += ctx.measureText(part.text).width;
      }
      if (pocText) {
        ctx.font = regular;
        ctx.fillStyle = pocColor;
        ctx.textAlign = 'center';
        ctx.fillText(pocText, badgeX + w / 2, y + 23);
      }
      const barX = badgeX + 1, barW = w - 2, upW = barW * up / p.total;
      ctx.fillStyle = hexA(AVP_UP, side === -1 ? 0.35 : 1);
      ctx.fillRect(barX, y + h - 3, upW, 2);
      ctx.fillStyle = hexA(AVP_DOWN, side === 1 ? 0.35 : 1);
      ctx.fillRect(barX + upW, y + h - 3, barW - upW, 2);
      ctx.restore();
    }

    hitAVP(d, x, y, area, tolerance) {
      const g = this.avpGeometry(d, area);
      if (!g || g.hidden) return null;
      const p = g.p;
      const ax = p.partial ? g.handleX : g.sx;
      const top = Math.min(g.top, g.handleY), bottom = Math.max(g.bottom, g.handleY);
      const lineTol = Math.min(tolerance, 6);
      if (Math.abs(x - ax) <= lineTol && y >= top - lineTol && y <= bottom + lineTol) return 'a';
      if (!p.empty) {
        const near = Math.min(tolerance, 6);
        if (x >= g.sx - near && x <= g.right + near) {
          for (const price of [p.poc, p.vah, p.val]) {
            const py = this.priceToY(price);
            if (py != null && Math.abs(py - y) <= near) return 'avp-body';
          }
        }
        for (const r of p.rows) {
          if (!(r.total > 0)) continue;
          const y1 = this.priceToY(r.high), y2 = this.priceToY(r.low);
          if (y1 == null || y2 == null) continue;
          const width = g.maxW * r.total / p.max;
          if (y >= Math.min(y1, y2) && y <= Math.max(y1, y2) && x <= g.right && x >= g.right - Math.max(width, 3)) return 'avp-body';
        }
      }
      return null;
    }

    paintAnchor(pt) {
      const x = this.timeToX(pt.t), y = this.priceToY(pt.p);
      if (x == null || y == null) return;
      this.ctx.fillStyle = '#f7b731';
      this.ctx.beginPath(); this.ctx.arc(x, y, 4, 0, Math.PI * 2); this.ctx.fill();
    }

    /* ---------- long / short position drawing ---------- */
    makePosition(type, pt) {
      const cs = this.candles, area = this.plotArea();
      const entry = pt.p;
      let atr = 0, count = 0;
      for (let i = Math.max(1, cs.length - 14); i < cs.length; i++) {
        const c = cs[i], prev = cs[i - 1].close;
        atr += Math.max(c.high - c.low, Math.abs(c.high - prev), Math.abs(c.low - prev));
        count++;
      }
      if (count) atr /= count;
      const ey = this.priceToY(entry), ex = this.timeToX(pt.t);
      if (ey == null || ex == null) return null;
      const below = this.yToPrice(ey + 20);
      const perPx = below == null ? 0 : Math.abs(entry - below) / 20;
      const minPx = Math.max(24, Math.min(38, area.plotH * 0.07));
      const maxPx = Math.max(minPx, Math.min(64, area.plotH * 0.12));
      let risk = atr;
      if (perPx > 0) risk = Math.max(minPx * perPx, Math.min(maxPx * perPx, atr || minPx * perPx));
      if (!(risk > 0)) risk = Math.abs(entry) * 0.01;

      const dir = type === 'long' ? 1 : -1;
      // Keep every level positive.
      risk = Math.min(risk, entry / (dir > 0 ? 2 : 4));
      let width = area.plotW < 500 ? Math.max(120, area.plotW * 0.48) : Math.max(150, Math.min(250, area.plotW * 0.23));
      width = Math.min(width, area.plotW * 0.65);
      const available = area.plotW - ex - 10;
      if (available < width) width = Math.max(60, available);
      const end = this.xToTime(ex + width);
      if (end == null) return null;
      return { type, a: { t: pt.t, p: entry }, end, stop: entry - dir * risk, target: entry + dir * risk * 2 };
    }

    positionGeometry(d) {
      if (!isPosition(d) || !d.a) return null;
      if (![d.a.t, d.a.p, d.end, d.stop, d.target].every(Number.isFinite)) return null;
      const x1 = this.timeToX(d.a.t), x2 = this.timeToX(d.end);
      const ye = this.priceToY(d.a.p), yt = this.priceToY(d.target), ys = this.priceToY(d.stop);
      if ([x1, x2, ye, yt, ys].some((v) => v == null || !isFinite(v))) return null;
      const mid = (x1 + x2) / 2;
      return {
        x1, x2, ye, yt, ys, mid,
        handles: {
          entry: [x1, ye],
          target: [mid, yt],
          stop: [mid, ys],
          width: [x2, ye],
        },
      };
    }

    paintPosition(d, area, selected, hovered) {
      const g = this.positionGeometry(d);
      if (!g) return;
      const top = Math.min(g.yt, g.ys), bottom = Math.max(g.yt, g.ys);
      if (g.x2 < 0 || g.x1 > area.plotW || bottom < 0 || top > area.plotH) return;
      const ctx = this.ctx;
      const active = selected || hovered;
      const profit = '#26a69a', loss = '#ef5350';
      const w = g.x2 - g.x1;
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      ctx.setLineDash(d.dashed ? [5, 4] : []);

      const zone = (y, color) => {
        ctx.fillStyle = hexA(color, active ? 0.25 : 0.19);
        ctx.fillRect(g.x1, Math.min(y, g.ye), w, Math.abs(y - g.ye));
        ctx.strokeStyle = hexA(color, active ? 0.95 : 0.72);
        ctx.lineWidth = active ? 1.3 : 1;
        ctx.strokeRect(g.x1, Math.min(y, g.ye), w, Math.abs(y - g.ye));
      };
      zone(g.yt, profit);
      zone(g.ys, loss);
      ctx.strokeStyle = active ? '#f3f4f6' : 'rgba(220,220,220,.8)';
      ctx.lineWidth = active ? 1.4 : 1;
      ctx.setLineDash(d.dashed ? [5, 4] : []);
      ctx.beginPath(); ctx.moveTo(g.x1, g.ye); ctx.lineTo(g.x2, g.ye); ctx.stroke();
      ctx.setLineDash([]);

      const stats = positionStats(d, this.lastPrice != null ? this.lastPrice : this.candles[this.candles.length - 1].close);
      const compact = area.plotW < 500;
      const fontSize = compact ? 10 : 11;
      const lh = compact ? 14 : 16;
      ctx.font = '600 ' + fontSize + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const left = Math.max(2, g.x1), right = Math.min(area.plotW - 2, g.x2);
      const cx = (left + right) / 2;
      const visibleW = Math.max(0, right - left);
      this.positionLabelBoxes = this.positionLabelBoxes || [];
      const boxes = this.positionLabelBoxes;

      const label = (variants, y, fill, zoneBorder, zoneCenter) => {
        if (y < -lh || y > area.plotH + lh) return;
        let text = variants[variants.length - 1];
        for (const v of variants) {
          if (ctx.measureText(v).width + 12 <= Math.max(visibleW - 8, 0)) { text = v; break; }
        }
        const tw = Math.min(area.plotW - 4, ctx.measureText(text).width + 12);
        let x = Math.max(2, Math.min(cx - tw / 2, area.plotW - tw - 2));
        if (tw <= visibleW) x = Math.max(left, Math.min(x, right - tw));
        const clampY = (cy) => Math.max(lh / 2 + 1, Math.min(area.plotH - lh / 2 - 1, cy));
        const score = (cy) => {
          let n = 0;
          for (const b of boxes) {
            if (x < b.x + b.w + 1 && x + tw + 1 > b.x && Math.abs(cy - b.y) < (lh + b.h) / 2 + 1) n += 10;
          }
          if (active) {
            for (const [hx, hy] of Object.values(g.handles)) {
              if (hx > x - 7 && hx < x + tw + 7 && Math.abs(hy - cy) < lh / 2 + 7) n += 10;
            }
          }
          return n;
        };
        let candidates = [y];
        if (y === zoneBorder) {
          const inside = zoneCenter > y ? 1 : -1;
          const offset = active ? lh / 2 + 8 : lh / 2 + 3;
          candidates = [
            y + inside * offset, y - inside * offset,
            y + inside * (offset + lh + 2), y - inside * (offset + lh + 2),
            y - inside * (offset + 2 * (lh + 2))
          ];
        } else {
          candidates.push(y - lh - 2, y + lh + 2, y - 2 * (lh + 2), y + 2 * (lh + 2));
        }
        candidates = candidates.map(clampY);
        let cy = candidates[0], best = Infinity;
        for (let i = 0; i < candidates.length; i++) {
          const n = score(candidates[i]) + i * 0.1;
          if (n < best) { best = n; cy = candidates[i]; }
        }
        cy = Math.max(lh / 2 + 1, Math.min(area.plotH - lh / 2 - 1, cy));
        boxes.push({ x, y: cy, w: tw, h: lh });
        ctx.fillStyle = fill;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, cy - lh / 2, tw, lh, 3);
        else ctx.rect(x, cy - lh / 2, tw, lh);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(text, x + tw / 2, cy + 0.5);
      };

      const name = d.type === 'long' ? 'Long' : 'Short';
      const rr = Number.isFinite(stats.rr) ? stats.rr.toFixed(2) : '—';
      const gain = signedPct(stats.gain), lost = signedPct(stats.loss);
      const entryVariants = [];
      const targetVariants = [], stopVariants = [];
      if (active) {
        if (stats.open != null) {
          entryVariants.push(name + ' ' + fmtPrice(d.a.p) + ' · R:R 1:' + rr + ' · Open ' + signedPct(stats.open));
          entryVariants.push('R:R 1:' + rr + ' · Open ' + signedPct(stats.open));
        }
        targetVariants.push('Target ' + fmtPrice(d.target) + '  ' + gain, fmtPrice(d.target) + '  ' + gain);
        stopVariants.push('Stop ' + fmtPrice(d.stop) + '  ' + lost, fmtPrice(d.stop) + '  ' + lost);
      }
      entryVariants.push((active ? name + ' · ' : '') + 'R:R 1:' + rr, '1:' + rr);
      targetVariants.push(gain);
      stopVariants.push(lost);

      // Prefer an entry label that fits between the side handles.
      const entryOptions = active
        ? entryVariants.filter(v => ctx.measureText(v).width + 12 <= visibleW - 28)
        : entryVariants.slice();
      if (active && !entryOptions.length) {
        entryOptions.push(...entryVariants.filter(v => v.includes('R:R')).concat(entryVariants));
      }
      label(entryOptions.length ? entryOptions : entryVariants, g.ye, 'rgba(28,28,30,.94)');
      label(targetVariants, g.yt, 'rgba(13,105,96,.94)', g.yt, g.ye);
      label(stopVariants, g.ys, 'rgba(157,45,45,.94)', g.ys, g.ye);

      if (active) {
        for (const [part, [x, y]] of Object.entries(g.handles)) {
          if (x < -8 || x > area.plotW + 8 || y < -8 || y > area.plotH + 8) continue;
          const color = part === 'target' ? profit : part === 'stop' ? loss : '#d4d4d4';
          ctx.beginPath();
          ctx.arc(x, y, compact ? 6 : 5, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff'; ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = color; ctx.stroke();
        }
      }
      ctx.restore();
    }

    hitPositionHandle(d, x, y, radius) {
      const g = this.positionGeometry(d);
      if (!g) return null;
      let best = null, distance = Infinity;
      for (const [part, [hx, hy]] of Object.entries(g.handles)) {
        const dist = Math.hypot(hx - x, hy - y);
        if (dist <= radius && dist < distance) { best = part; distance = dist; }
      }
      return best;
    }

    dragPosition(d, x, y) {
      const drag = this.drag, o = drag.orig;
      if (!drag.moved) return false;
      const sx = this.timeToX(o.a.t), ex = this.timeToX(o.end);
      const ey = this.priceToY(o.a.p);
      if (sx == null || ex == null || ey == null) return false;
      const dx = x - drag.startX, dy = y - drag.startY;
      const dir = d.type === 'long' ? 1 : -1;
      const eps = Math.max(Math.abs(o.a.p) * 1e-7, 1e-9);
      const minWidth = 12;

      if (drag.part === 'target' || drag.part === 'stop') {
        const startY = drag.part === 'target' ? this.priceToY(o.target) : this.priceToY(o.stop);
        if (startY == null) return false;
        const p = this.yToPrice(startY + dy);
        if (p == null || !isFinite(p)) return false;
        const side = drag.part === 'target' ? dir : -dir;
        let value = +p;
        if (side > 0) value = Math.max(o.a.p + eps, value);
        else value = Math.min(o.a.p - eps, value);
        value = Math.max(eps, value);
        d[drag.part] = value;
      } else if (drag.part === 'width') {
        const end = this.xToTime(Math.max(sx + minWidth, ex + dx));
        if (end == null) return false;
        d.end = Math.max(o.a.t + 1, end);
      } else if (drag.part === 'entry') {
        const t = this.xToTime(Math.min(ex - minWidth, sx + dx));
        const p = this.yToPrice(ey + dy);
        if (t == null || p == null || !isFinite(p)) return false;
        const low = Math.min(o.stop, o.target), high = Math.max(o.stop, o.target);
        d.a = { t: Math.min(o.end - 1, t), p: Math.max(low + eps * 0.1, Math.min(high - eps * 0.1, +p)) };
      } else if (drag.part === 'body') {
        const t = this.xToTime(sx + dx);
        const p = this.yToPrice(ey + dy);
        if (t == null || p == null || !isFinite(p)) return false;
        const dt = t - o.a.t;
        const minPrice = Math.min(o.a.p, o.stop, o.target);
        const dp = Math.max(eps - minPrice, +p - o.a.p);
        d.a = { t: o.a.t + dt, p: o.a.p + dp };
        d.end = o.end + dt;
        d.stop = o.stop + dp;
        d.target = o.target + dp;
      } else return false;
      return true;
    }

    paintDrawing(d, area, preview, idx) {
      fmtCoin = this.coin;
      const ctx = this.ctx;
      ctx.save();
      if (preview) ctx.setLineDash([5, 4]);
      const selected = idx != null && idx === this.selected && tool === 'cursor';
      const hovered = idx != null && this.hoverHit && this.hoverHit.idx === idx && !selected && tool === 'cursor';
      if (selected || hovered) { ctx.shadowColor = 'rgba(255,255,255,.85)'; ctx.shadowBlur = selected ? 8 : 5; }
      if (isPosition(d)) {
        this.paintPosition(d, area, selected, hovered);
      } else if (isProfile(d)) {
        this.drawingFRVPPreview = d.type === 'frvp' && !!preview;
        try { this.paintAVP(d, area, selected, hovered); }
        finally { this.drawingFRVPPreview = false; }
      } else if (d.type === 'hline') {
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
        '<span class="dsposition" hidden></span>' +
        '<span class="dsavp" hidden>' +
          '<select class="dsrows" title="Volume profile rows" aria-label="Volume profile rows">' +
            AVP_ROWS.map((n) => '<option value="' + n + '">' + n + ' rows</option>').join('') +
          '</select>' +
          '<button type="button" class="dsdefault" title="Reset to default up/down colors" aria-label="Reset to default colors" hidden>Default</button>' +
        '</span>' +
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
      bar.querySelector('.dsrows').addEventListener('change', (e) => {
        e.stopPropagation();
        const d = this.selectedDrawing();
        const n = +e.target.value;
        if (d && isProfile(d) && AVP_ROWS.includes(n)) this.updateSelected({ rows: n });
      });
      bar.querySelector('.dsdefault').addEventListener('click', (e) => {
        e.stopPropagation();
        this.updateSelected({ color: null });
      });
      bar.querySelector('.dsdel').addEventListener('click', (e) => {
        e.stopPropagation();
        this.deleteSelected();
      });
    }

    selectedDrawing() {
      if (this.selected < 0 || tool !== 'cursor') return null;
      const list = getDrawings(this.coin, this.tf);
      return this.selected < list.length ? list[this.selected] : null;
    }

    updateSelected(patch) {
      if (this.selected < 0) return;
      const list = getDrawings(this.coin, this.tf);
      const d = list[this.selected];
      if (!d) return;
      Object.assign(d, patch);
      if (patch.dashed === false) delete d.dashed;
      setDrawings(this.coin, this.tf, list);
      redrawCoin(this.coin, this.tf);
    }

    deleteSelected() {
      if (this.selected < 0) return;
      const list = getDrawings(this.coin, this.tf);
      if (this.selected < list.length) { list.splice(this.selected, 1); setDrawings(this.coin, this.tf, list); }
      this.selected = -1;
      clearOtherDrawingSelections(this);
      this.hoverHit = null;
      setHint('Drawing deleted.');
      redrawCoin(this.coin, this.tf);
    }

    syncStyleBar() {
      const bar = this.styleBar;
      if (!bar) return;
      const d = this.isVisible() ? this.selectedDrawing() : null;
      if (!d) { if (!bar.hidden) bar.hidden = true; return; }
      bar.hidden = false;
      const isPos = isPosition(d);
      bar.classList.toggle('position', isPos);
      const posLabel = bar.querySelector('.dsposition');
      posLabel.hidden = !isPos;
      if (isPos) {
        const text = d.type === 'long' ? 'Long position' : 'Short position';
        if (posLabel.textContent !== text) posLabel.textContent = text;
      }
      const isAVP = isProfile(d);
      bar.querySelector('.dsavp').hidden = !isAVP;
      if (isAVP) {
        const rowsEl = bar.querySelector('.dsrows');
        const value = String(avpRows(d));
        if (rowsEl.value !== value) rowsEl.value = value;
        bar.querySelector('.dsdefault').hidden = !normColor(d.color);
      }
      const custom = normColor(d.color);
      const shown = custom || (d.type === 'fib' || isAVP ? null : drawingColor(d));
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
      const list = getDrawings(this.coin, this.tf);
      const area = this.plotArea();
      if (x > area.plotW || y > area.plotH) return null;
      const coarse = this.pointerType === 'touch' || this.pointerType === 'pen' || window.innerWidth < 760;
      const R = coarse ? 24 : 13, L = coarse ? 20 : 11;
      // Selected positions get first chance at their handles when positions overlap.
      const handleOrder = list.map((d, i) => i).reverse();
      if (this.selected >= 0 && isPosition(list[this.selected])) {
        handleOrder.splice(handleOrder.indexOf(this.selected), 1);
        handleOrder.unshift(this.selected);
      }
      for (const i of handleOrder) {
        const d = list[i];
        if (isPosition(d)) {
          const part = this.hitPositionHandle(d, x, y, coarse ? 24 : R);
          if (part) return { idx: i, part };
        }
      }
      // Selected fixed ranges get first chance at their handles.
      if (this.selected >= 0 && list[this.selected] && list[this.selected].type === 'frvp') {
        const part = this.hitFRVPHandle(list[this.selected], x, y, area, R);
        if (part) return { idx: this.selected, part };
      }
      for (let i = list.length - 1; i >= 0; i--) {
        const d = list[i];
        if (d.type === 'frvp') {
          const part = this.hitFRVPHandle(d, x, y, area, R);
          if (part) return { idx: i, part };
        }
        if (d.type === 'avp') {
          const g = this.avpGeometry(d, area);
          if (g && !g.hidden) {
            const ax = g.p.partial ? g.handleX : g.sx;
            if (ax >= 0 && ax <= area.plotW && Math.hypot(ax - x, g.handleY - y) <= R) return { idx: i, part: 'a' };
          }
        }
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
      const posOrder = list.map((d, i) => i).reverse();
      if (this.selected >= 0 && isPosition(list[this.selected])) {
        posOrder.splice(posOrder.indexOf(this.selected), 1);
        posOrder.unshift(this.selected);
      }
      for (const i of posOrder) {
        const g = this.positionGeometry(list[i]);
        if (g && x >= g.x1 && x <= g.x2 && y >= Math.min(g.yt, g.ys) && y <= Math.max(g.yt, g.ys)) return { idx: i, part: 'body' };
      }
      // Lines the user drew take priority over the broader profile area.
      for (let i = list.length - 1; i >= 0; i--) {
        const d = list[i];
        if (d.type === 'avp' && d.a) {
          const g = this.avpGeometry(d, area);
          if (g && !g.hidden) {
            const ax = g.p.partial ? g.handleX : g.sx;
            if (Math.abs(x - ax) <= (coarse ? 12 : 6) &&
                y >= Math.min(g.top, g.handleY) && y <= Math.max(g.bottom, g.handleY)) return { idx: i, part: 'a' };
          }
        }
      }
      // The selected profile wins ties where several profiles overlap.
      const order = list.map((d, i) => i).reverse();
      if (this.selected >= 0 && this.selected < list.length && isProfile(list[this.selected])) {
        order.splice(order.indexOf(this.selected), 1);
        order.unshift(this.selected);
      }
      for (const i of order) {
        const d = list[i];
        if (d.type === 'frvp' && d.a && d.b) {
          const part = this.hitFRVP(d, x, y, area, L, i === this.selected);
          if (part) return { idx: i, part };
        }
        if (d.type === 'avp' && d.a) {
          const part = this.hitAVP(d, x, y, area, L);
          if (part) return { idx: i, part };
        }
      }
      return null;
    }

    lockPan(lock) {
      this.chart.applyOptions(lock ? { handleScroll: false, handleScale: false } : { handleScroll: defaultHandleScroll(), handleScale: true });
      if (!lock && this.frozenScale) {
        this.frozenScale = false;
        this.chart.priceScale('right').applyOptions({ autoScale: true });
      }
    }

    freezeDragScale() {
      if (!this.drag || this.drag.scaleFrozen) return;
      this.drag.scaleFrozen = true;
      const scale = this.chart.priceScale('right');
      if (scale.options().autoScale) {
        this.frozenScale = true;
        scale.applyOptions({ autoScale: false });
      }
    }

    onEditDown(e) {
      if (this.drag) {
        if (this.drag.touch && e.pointerId !== this.drag.pointerId) {
          e.preventDefault();
          e.stopPropagation();
        }
        if (this.drag.touch) return;
      }
      if (e.pointerType) this.pointerType = e.pointerType;
      // A second finger belongs to a multi-touch chart gesture, such as pinch zoom.
      if (e.pointerType === 'touch' && e.isPrimary === false) return;
      if (e.target && e.target.closest && e.target.closest('.dstool')) return;
      if (tool !== 'cursor' || e.button > 0 || !this.candles.length) return;
      if (!this.loaded || this.loaded.coin !== this.coin || this.loaded.tf !== this.tf) return;
      const { x, y } = this.localXY(e);
      const hit = this.hitTest(x, y);
      if (!hit) {
        if (this.selected !== -1) { this.selected = -1; this.scheduleDraw(); }
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      setActive(this.i);
      const list = getDrawings(this.coin, this.tf);
      const d = list[hit.idx];
      const pt = this.pointFromEvent(e);
      this.selected = hit.idx;
      this.drag = {
        idx: hit.idx, part: hit.part, startX: x, startY: y, startPt: pt, moved: false,
        orig: JSON.parse(JSON.stringify(d)), pointerId: e.pointerId, touch: e.pointerType === 'touch' || e.pointerType === 'pen',
      };
      this.lockPan(true);
      this.wrap.classList.add('dragging');
      try { this.wrap.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      this.wrap.style.cursor = 'grabbing';
      this.scheduleDraw();
    }

    onEditMove(e) {
      if (this.drag && this.drag.touch && e.pointerId != null && e.pointerId !== this.drag.pointerId) {
        e.stopPropagation();
        return;
      }
      if (e.pointerType && !this.drag) this.pointerType = e.pointerType;
      if (e.target && e.target.closest && e.target.closest('.dstool') && !this.drag) return;
      if (tool !== 'cursor') return;
      const { x, y } = this.localXY(e);
      if (this.drag) {
        e.preventDefault();
        e.stopPropagation();
        const list = getDrawings(this.coin, this.tf);
        const d = list[this.drag.idx];
        if (!d) return;
        const o = this.drag.orig;
        if (Math.abs(x - this.drag.startX) + Math.abs(y - this.drag.startY) > 2) this.drag.moved = true;
        if (this.drag.moved && !(d.type === 'avp' && this.drag.part !== 'a')) this.freezeDragScale();
        if (isPosition(d)) {
          if (!this.dragPosition(d, x, y)) return;
        } else if (d.type === 'frvp') {
          if (!this.dragFRVP(d, x)) return;
        } else if (d.type === 'avp') {
          // Dragging the anchor changes the start; clicking the histogram only selects the profile.
          if (this.drag.part !== 'a' || !this.drag.moved || !this.avpReady()) return;
          const start = lowerBoundTime(this.candles, o.a.t);
          const originTime = this.candles[Math.min(start, this.candles.length - 1)].time;
          const originX = this.timeToX(originTime);
          if (originX == null) return;
          const area = this.plotArea();
          const visibleX = o.a.t < this.candles[0].time ? Math.max(6, originX) : originX;
          const targetX = Math.max(0, Math.min(area.plotW, visibleX + (x - this.drag.startX)));
          const idx = this.avpIndexAtX(targetX);
          if (idx < 0) return;
          const time = this.candles[idx].time;
          if (d.a.t === time) return;
          d.a = { t: time, p: o.a.p };
        } else if (d.type === 'hline') {
          if (this.drag.touch) {
            // Keep the offset between the finger and the line, including when grabbing nearby.
            if (!this.drag.moved) return;
            const oy = this.priceToY(o.price);
            const p = this.yToPrice(oy == null ? y : oy + y - this.drag.startY);
            if (p != null) d.price = +p;
          } else {
            const p = this.yToPrice(y);
            if (p != null) d.price = +p;
          }
        } else if (this.drag.part === 'a' || this.drag.part === 'b') {
          if (this.drag.touch) {
            if (!this.drag.moved) return;
            const k = this.drag.part;
            const ox = this.timeToX(o[k].t), oy = this.priceToY(o[k].p);
            const t = this.xToTime(ox == null ? x : ox + x - this.drag.startX);
            const p = this.yToPrice(oy == null ? y : oy + y - this.drag.startY);
            if (t != null && p != null) d[k] = { t, p: +p };
          } else {
            const pt = this.pointFromEvent(e);
            if (pt) d[this.drag.part] = { t: pt.t, p: pt.p };
          }
        } else {
          const pt = this.pointFromEvent(e);
          if (pt && this.drag.startPt) {
            const dt = pt.t - this.drag.startPt.t;
            const dp = pt.p - this.drag.startPt.p;
            d.a = { t: Math.round(o.a.t + dt), p: o.a.p + dp };
            d.b = { t: Math.round(o.b.t + dt), p: o.b.p + dp };
          }
        }
        setDrawings(this.coin, this.tf, list);
        redrawCoin(this.coin, this.tf);
        return;
      }
      const hit = this.hitTest(x, y);
      const prev = this.hoverHit;
      this.hoverHit = hit;
      if (hit) {
        const d = getDrawings(this.coin, this.tf)[hit.idx];
        this.wrap.style.cursor = isPosition(d) ? (hit.part === 'target' || hit.part === 'stop' ? 'ns-resize' : hit.part === 'width' ? 'ew-resize' : hit.part === 'entry' ? 'move' : 'grab') :
          d && d.type === 'avp' ? (hit.part === 'a' ? 'ew-resize' : 'pointer') :
          d && d.type === 'frvp' ? (hit.part === 'body' ? 'grab' : 'ew-resize') :
          d && d.type === 'hline' ? 'ns-resize' : (hit.part === 'body' ? 'grab' : 'pointer');
      } else if (prev) {
        this.wrap.style.cursor = '';
      }
      if ((prev && prev.idx) !== (hit && hit.idx) || (!!prev !== !!hit)) this.scheduleDraw();
    }

    onEditUp(e) {
      if (!this.drag) return;
      if (this.drag.touch && e.pointerId != null && e.pointerId !== this.drag.pointerId) {
        e.stopPropagation();
        return;
      }
      e.stopPropagation();
      const moved = this.drag.moved;
      const pointerId = this.drag.pointerId;
      this.drag = null;
      this.lockPan(false);
      this.wrap.classList.remove('dragging');
      try {
        if (this.wrap.hasPointerCapture(pointerId)) this.wrap.releasePointerCapture(pointerId);
      } catch (err) { /* ignore */ }
      setDrawings(this.coin, this.tf, getDrawings(this.coin, this.tf));
      if (e.type === 'pointercancel') {
        this.hoverHit = null;
        this.wrap.style.cursor = '';
      } else {
        const { x, y } = this.localXY(e);
        const hit = this.hitTest(x, y);
        this.wrap.style.cursor = hit ? 'grab' : '';
      }
      if (moved) setHint('Drawing moved and saved.');
      redrawCoin(this.coin, this.tf);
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
      if (!this.loaded || this.loaded.coin !== this.coin || this.loaded.tf !== this.tf) return;
      e.preventDefault();
      const pt = this.pointFromEvent(e);
      if (!pt) return;
      const list = getDrawings(this.coin, this.tf);
      if (tool === 'long' || tool === 'short') {
        const { x, y } = this.localXY(e);
        const area = this.plotArea();
        if (x < 0 || y < 0 || x > area.plotW || y > area.plotH || !(pt.p > 0)) return;
        const pos = this.makePosition(tool, pt);
        if (!pos) return;
        list.push(pos);
        setDrawings(this.coin, this.tf, list);
        this.finishDrawing(list.length - 1);
        setHint('Position selected: drag a handle to adjust it, or drag inside the box to move it.');
        return;
      } else if (tool === 'avp') {
        const { x, y } = this.localXY(e);
        const area = this.plotArea();
        if (x < 0 || y < 0 || x > area.plotW || y > area.plotH) return;
        const idx = this.avpIndexAtX(x);
        if (idx < 0) return;
        list.push({ type: 'avp', a: { t: this.candles[idx].time, p: pt.p }, rows: 24 });
        setDrawings(this.coin, this.tf, list);
        this.finishDrawing(list.length - 1);
        setHint('Anchored Volume Profile: drag the anchor to another candle, or choose the number of rows.');
        return;
      } else if (tool === 'frvp') {
        if (e.pointerType === 'touch' && e.isPrimary === false) return;
        const { x, y } = this.localXY(e);
        const area = this.plotArea();
        if (x < 0 || y < 0 || x > area.plotW || y > area.plotH) return;
        const idx = this.avpIndexAtX(x);
        if (idx < 0) return;
        const point = { t: this.candles[idx].time, p: pt.p };
        if (!this.pending || this.pending.type !== 'frvp') {
          this.pending = { type: 'frvp', a: point };
          this.hover = point;
          setHint('Fixed Range Volume Profile: click the end candle (Esc to cancel).');
          refreshDrawModes();
        } else {
          const first = this.pending.a;
          const a = first.t <= point.t ? first : point;
          const b = first.t <= point.t ? point : first;
          list.push({ type: 'frvp', a: { t: a.t, p: a.p }, b: { t: b.t, p: b.p }, rows: 24 });
          setDrawings(this.coin, this.tf, list);
          this.pending = null;
          this.finishDrawing(list.length - 1);
          this.frvpFinishedAt = Date.now();
          setHint('Fixed Range Volume Profile: drag either edge to resize, or drag the profile to move the whole range.');
          return;
        }
      } else if (tool === 'hline') {
        list.push({ type: 'hline', price: pt.p });
        setDrawings(this.coin, this.tf, list);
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
          setDrawings(this.coin, this.tf, list);
          this.pending = null;
          this.finishDrawing(list.length - 1);
          return;
        }
      }
      redrawCoin(this.coin, this.tf);
    }

    // TradingView-style: after finishing a drawing, return to Cursor and select it so the
    // handles and the color/style bar appear right away.
    finishDrawing(idx) {
      setTool('cursor');
      panes.forEach((p) => { if (p !== this && p.coin === this.coin && p.tf === this.tf) { p.selected = -1; p.scheduleDraw(); } });
      this.selected = idx;
      setHint('Drawing selected: pick a color or style in the toolbar, drag to move, Esc to deselect.');
      redrawCoin(this.coin, this.tf);
    }

    onDrawMove(e) {
      if (tool === 'cursor') return;
      const pt = this.pointFromEvent(e);
      if (!pt) return;
      this.hover = pt;
      this.scheduleDraw();
    }
  }

  function isPosition(d) { return !!d && (d.type === 'long' || d.type === 'short'); }
  function signedPct(v) {
    const n = Math.abs(v) < 0.005 ? 0 : v;
    return (n >= 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function positionStats(d, current) {
    const dir = d.type === 'long' ? 1 : -1;
    const entry = d.a.p;
    const risk = Math.abs(entry - d.stop), reward = Math.abs(d.target - entry);
    return {
      gain: dir * (d.target - entry) / entry * 100,
      loss: dir * (d.stop - entry) / entry * 100,
      rr: risk > 0 ? reward / risk : NaN,
      open: current != null && isFinite(current) ? dir * (current - entry) / entry * 100 : null,
    };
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

  function redrawCoin(coin, tf) { panes.forEach((p) => { if (p.coin === coin && p.tf === tf) p.scheduleDraw(); }); }
  function clearOtherDrawingSelections(p) {
    panes.forEach((q) => {
      if (q !== p && q.coin === p.coin && q.tf === p.tf) {
        q.selected = -1;
        q.hoverHit = null;
        q.scheduleDraw();
      }
    });
  }
  function redrawAll() { panes.forEach((p) => p.scheduleDraw()); }

  /* ---------- toolbar ---------- */
  const hintEl = $('toolhint');
  const defaultHint = 'Drawings apply to the highlighted chart and are saved per coin and timeframe. In Cursor mode, drag a drawing to move it.';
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
        const second = p.pending && (tool === 'trend' || tool === 'fib' || tool === 'frvp');
        p.drawHint.textContent = tool === 'long' || tool === 'short' ? 'Click on chart to set ' + (tool === 'long' ? 'Long' : 'Short') + ' entry · Esc to cancel'
          : tool === 'avp' ? 'Click a candle to anchor Volume Profile · Esc to cancel'
          : tool === 'frvp' ? (second ? 'Click end candle · Esc to cancel' : 'Click start candle · Esc to cancel')
          : tool === 'hline' ? 'Click on chart to place H-Line · Esc to cancel'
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
      avp: 'Anchored Volume Profile: click a candle to start the profile from that bar to the latest bar.',
      frvp: 'Fixed Range Volume Profile: click the start candle, then the end candle.',
      long: 'Long Position: click the chart to set the entry.',
      short: 'Short Position: click the chart to set the entry.',
    };
    setHint(hints[t]);
    redrawAll();
  }
  function setLayout(n) {
    layout = n;
    if (!autopilotActive) store.set(LS.layout, n);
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
  function quoteForBot(coin, price, ts) {
    if (!window.__paperBotPrice || !COINS.includes(coin) || !(price > 0)) return;
    try { window.__paperBotPrice(coin, price, ts); } catch (e) { /* keep chart updates running */ }
  }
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
        quoteForBot(coin, price, isFinite(ts) ? ts : Date.now());
      } else if (m.type === 'ticker') {
        const coin = String(m.product_id || '').replace('-USD', '');
        const price = +m.price;
        if (!isFinite(price)) return;
        quoteForBot(coin, price, Date.parse(m.time) || Date.now());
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
  setInterval(() => { panes.forEach((p) => { try { p.healthCheck(); } catch (e) { /* ignore */ } }); }, 4000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      panes.forEach((p) => { try { p.healthCheck(); } catch (e) { /* ignore */ } });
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
      const list = getDrawings(p.coin, p.tf);
      list.pop();
      setDrawings(p.coin, p.tf, list);
      if (p.selected >= list.length) p.selected = -1;
      clearOtherDrawingSelections(p);
      redrawCoin(p.coin, p.tf);
    });
    $('clear').addEventListener('click', () => {
      const p = panes[activeIdx];
      p.pending = null;
      p.selected = -1;
      setDrawings(p.coin, p.tf, []);
      clearOtherDrawingSelections(p);
      redrawCoin(p.coin, p.tf);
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
          const list = getDrawings(p.coin, p.tf);
          if (p.selected < list.length) { list.splice(p.selected, 1); setDrawings(p.coin, p.tf, list); }
          p.selected = -1;
          e.preventDefault();
          clearOtherDrawingSelections(p);
          redrawCoin(p.coin, p.tf);
        }
      }
    });
    window.addEventListener('storage', (e) => { if (!e.key || e.key.startsWith('cn_charts_draw_v2_')) redrawAll(); });
    window.addEventListener('resize', () => panes.forEach((p) => { if (p.isVisible()) p.resize(); }));

    // Fullscreen toggle for the whole page, including the mascot and Paper Bot panel.
    const fsBtn = document.getElementById('fullscreen-btn');
    if (fsBtn) {
      const root = document.documentElement;
      const standard = typeof root.requestFullscreen === 'function' && typeof document.exitFullscreen === 'function';
      const request = standard ? 'requestFullscreen' : root.webkitRequestFullscreen ? 'webkitRequestFullscreen' : 'webkitRequestFullScreen';
      const exit = standard ? 'exitFullscreen' : document.webkitExitFullscreen ? 'webkitExitFullscreen' : 'webkitCancelFullScreen';
      const enabled = standard
        ? document.fullscreenEnabled !== false
        : document.webkitFullscreenEnabled !== false;
      if (typeof root[request] === 'function' && typeof document[exit] === 'function' && enabled) {
        fsBtn.hidden = false;
        const current = () => standard
          ? document.fullscreenElement || document.webkitFullscreenElement
          : document.webkitFullscreenElement || document.webkitCurrentFullScreenElement || document.fullscreenElement;
        const sync = () => {
          const active = !!current();
          const label = active ? 'Exit fullscreen' : 'Fullscreen';
          fsBtn.title = label;
          fsBtn.setAttribute('aria-label', label);
          fsBtn.setAttribute('aria-pressed', String(active));
        };
        fsBtn.addEventListener('click', () => {
          try {
            const result = current() ? document[exit]() : root[request]();
            if (result && typeof result.catch === 'function') result.catch(sync);
          } catch (e) { sync(); }
        });
        let fsFrame = 0;
        const changed = () => {
          sync();
          window.dispatchEvent(new Event('resize'));
          if (fsFrame) cancelAnimationFrame(fsFrame);
          fsFrame = requestAnimationFrame(() => {
            fsFrame = 0;
            window.dispatchEvent(new Event('resize'));
          });
        };
        document.addEventListener('fullscreenchange', changed);
        document.addEventListener('webkitfullscreenchange', changed);
        sync();
      }
    }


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
      drawings: (coin, tf) => {
        const p = panes.find((q) => q.isVisible() && q.coin === coin);
        return getDrawings(coin, tf || (p ? p.tf : '4h'));
      },
      panesCfg: () => paneCfg,
      indicators: { emaCalc, rsiCalc, rsiMaCalc, supertrendCalc, structureCalc, heatCalc, calcVolumeProfile },
      redraw: redrawAll,
      autopilot: {
        active: () => autopilotActive,
        snapshot: () => ({
          layout, activeIdx,
          panes: paneCfg.map((c) => ({ coin: c.coin, tf: c.tf, ind: Object.assign({}, c.ind) })),
        }),
        show: (i, coin, tf, ind, drawings) => {
          const p = panes[i];
          if (!p || !COINS.includes(coin) || !TF_KEYS.includes(tf)) return false;
          autopilotActive = true;
          const changed = p.cfg.coin !== coin || p.cfg.tf !== tf;
          p.cfg.coin = coin; p.cfg.tf = tf;
          if (ind) for (const k of Object.keys(DEFAULT_IND)) if (typeof ind[k] === 'boolean') p.cfg.ind[k] = ind[k];
          autopilotOverlay = { pane: i, coin, tf, list: Array.isArray(drawings) ? drawings : [] };
          p.resetDrawingInteraction();
          p.applyIndicatorVisibility();
          if (changed) p.queueLoad();
          else if (p.candles.length) {
            p.heatVals = p.cfg.ind.heat ? heatCalc(p.candles) : null;
            p.renderVolume(); p.renderMarkers(); p.updateLegend(null);
            requestAnimationFrame(() => p.resize());
          }
          p.scheduleDraw();
          return true;
        },
        drawings: (i, list) => {
          const p = panes[i];
          if (!autopilotActive || !p) return;
          autopilotOverlay = { pane: i, coin: p.coin, tf: p.tf, list: Array.isArray(list) ? list : [] };
          p.scheduleDraw();
        },
        overlay: () => autopilotOverlay,
        restore: (snap, keepCurrent) => {
          autopilotOverlay = null;
          autopilotActive = false;
          if (!snap) { redrawAll(); return; }
          if (!keepCurrent) {
            if ([1, 2, 4].includes(snap.layout) && snap.layout !== layout) setLayout(snap.layout);
            snap.panes.forEach((st, i) => {
              const p = panes[i];
              if (!p) return;
              const changed = p.cfg.coin !== st.coin || p.cfg.tf !== st.tf;
              p.cfg.coin = st.coin; p.cfg.tf = st.tf;
              p.cfg.ind = Object.assign({}, st.ind);
              p.resetDrawingInteraction();
              p.applyIndicatorVisibility();
              if (changed) p.queueLoad();
              else if (p.candles.length) {
                p.heatVals = p.cfg.ind.heat ? heatCalc(p.candles) : null;
                p.renderVolume(); p.renderMarkers(); p.updateLegend(null);
                requestAnimationFrame(() => p.resize());
              }
              p.scheduleDraw();
            });
            if (snap.activeIdx < layout) setActive(snap.activeIdx);
          }
          redrawAll();
        },
      },
      coins: COINS,
      loadCandles,
      loadBotCandles,
      loadBotTicker,
    };
  }
  init();
})();
