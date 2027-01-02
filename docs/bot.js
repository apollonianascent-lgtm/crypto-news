/* Paper trading bot: simulation only. No exchange accounts, keys or orders. */
(function (root) {
  'use strict';

  // One place to tune the paper bot. Change values here; the rules below read them.
  const BOT_CONFIG = {
    startBalance: 1000,
    leverage: 2,
    riskFraction: 0.01,       // share of balance risked if the stop is hit, including fees
    feeRate: 0.001,           // 0.10% of notional per side
    maxOpenPerCoin: 1,        // maximum live positions on one coin across all timeframes
    maxOpenTotal: 10,         // maximum live positions across the whole account
    minRewardRisk: 2,         // minimum target distance / stop distance
    cooldownBars: 8,          // closed candles to wait after an exit before a new entry
    minConfirmingGroups: 3,   // independent groups that must agree: trend, momentum, volume, location, trigger
    pivotConfirmBars: 6,      // swing is usable only after 5 bars right + 1 closed bar
    warmupBars: 210,
    weights: {
      emaStack: 1,
      ema200: 1,
      emaCross: 1,
      supertrend: 1,
      structure: 1,
      bos: 1,
      rsiMomentum: 1,
      rsiDivergence: 1,
      heatBreakout: 1,
      lowVolumePullback: 1,
      climax: 1,
      absorption: 1,
      fibonacci: 1,
      avp: 1,
      frvp: 1,
      candlestick: 1,
      pattern: 1,
    },
    // Stop distance for the dedicated 1m entries: EMA crossover and RSI top short.
    oneMinStopAtr: 2.0,
    oneMinMaxLeverage: 1,           // Maximum notional per 1m trade, as a multiple of balance.
    // Independent crossover scalp. Only closed candles on this timeframe trigger it.
    emaCrossScalp: { enabled: true, tf: '1m', fast: 20, slow: 50, long: true, short: true, trendFilter: { mode: 'near200', near200Atr: 1 }, crossQuality: { enabled: true, minGapAtr: 0.1, slopeBars: 5, requireRedClose: false }, requireSlowAboveTrend: true, trend: 200, rsiExit: { level: 70, pullbackPts: 2, pullbackExit: false, useTp: true } },
    emaCrossLookback: 20,
    emaContShort: { enabled: true, windowBars: 3, requireRedClose: false },
    // Upward EMA 20/50 cross while both EMAs remain below EMA 200. near200Atr: null means unlimited.
    recoveryLong: { enabled: true, near200Atr: 0.5, stopLookbackBars: 15, stopBufferAtr: 0.1, lossCooldownBars: 20 },
    // Dedicated RSI entry on 1m: short reversals after an RSI top.
    rsiTopShort: { level: 69, dropPts: 2, pullbackExit: false },
    // Invisible 1m support and resistance zones from high-volume candles.
    feeFilter: { enabled: true, minMoveFeeMult: 5 },
    fiveMinFeeFilter: { enabled: true, minNetRewardRisk: 1.5 },
    // 15m only: RSI oversold bounce from a high-volume (heat) support zone.
    heatBounceLong: { enabled: true, tf: '15m', rsiMax: 25, risePts: 3, episodeBars: 60, resetRsi: 50, stopBufferAtr: 0.05, stopMinAtr: 0.5, stopMaxAtr: 3 },
    heatZones: { enabled: true, minZ: 2.5, maxAge: 240, maxZones: 5, maxStopAtr: 3, bufferAtr: 0.1, blockDistAtr: 0.5, useForStop: true, useAsFilter: true },
    // When enabled, 1m shorts can only come from rsiTopShort.
    oneMinShortsOnlyAfterRsiTop: true,
    rsiEntryDisabledTimeframes: ['1m'], // No general RSI votes here; other timeframes keep them.
    rsiMid: 50,
    heatHighLevel: 3,         // High or Extra High
    heatClimaxLevel: 4,       // Extra High
    heatLowLevel: 0,          // Low
    lowVolumePullback: true,
    climaxWickBody: 1.5,
    climaxWickAtr: 0.6,
    climaxExtensionAtr: 1.5,
    absorptionBodyRange: 0.35,
    absorptionNearAtr: 1,
    fibMin: 0.382,
    fibMax: 0.66,
    fibDeep: 0.786,
    fibLegAtr: 1.2,
    avpDominance: 0.58,
    profileRows: 24,
    profileLookback: 80,
    hammerWickBody: 2,
    hammerBodyRange: 0.4,
    dojiBodyRange: 0.1,
    extensionAtr: 2.4,
    sidewaysGapAtr: 0.35,
    sidewaysSlopeAtr: 0.25,
    sidewaysLookback: 8,
    stopBufferAtr: 0.15,
    stopMinAtr: 0.45,
    stopAtr: 1.3,
    stopMaxAtr: 4.5,
    stopFallbackAtr: 1.6,
    stopSwingLookback: 40,
    patternLevelToleranceAtr: 0.6,
    patternLevelTolerancePct: 0.004,
    // Trade management by timeframe. Entry confirmation rules are the same for both.
    tradeProfiles: {
      scalp: {
        label: 'Scalp',
        timeframes: ['1m', '5m', '15m', '1h'],
        riskFraction: 0.01,
        stopMode: 'atr',
        stopAtr: 1.0,            // fixed ATR stop for scalps
        minRewardRisk: 1.5,
        cooldownBars: 3,
        maxHoldBars: 30,         // exit at market after this many closed bars
      },
      swing: {
        label: 'Swing',
        timeframes: ['4h', '1D'],
        riskFraction: 0.01,
        stopMode: 'structure',
        stopBufferAtr: 0.25,
        stopSwingLookback: 60,
        stopMinAtr: 0.5,
        stopAtr: 2.0,            // fallback only when no usable swing structure exists
        stopMaxAtr: 6.0,
        minRewardRisk: 3,
        cooldownBars: 12,
        levelLookbackBars: 120,
        maxHoldBars: null,       // swings have no fixed time exit
      },
    },
    // Realistic exits for new 4h and 1D swing trades only.
    swingExits: { enabled: true, maxStopPct: 0.08, clampStopPct: 0.03, stopMode: 'tighten', maxTargetPct: 0.08, minRewardRisk: 1.5, partial: 'half', levelMode: 'minimum' },
    scan: {
      timeframes: ['1m', '5m', '15m', '1h', '4h', '1D'], // timeframes listed in the scanner
      chartOnlyTimeframes: ['1D'], // chart and higher-timeframe context only; existing live positions are still managed
      renderMs: 1000,          // throttle panel updates while scanning many markets
      coins: ['BTC', 'SOL', 'ZEC', 'ALGO', 'MON', 'GRASS', 'ENA', 'ZRO'],
      staggerMs: 300,          // pause between markets; all requests also share the chart rate limiter
      closeDelaySec: 2,        // wait after a candle closes before fetching it
      retrySec: 20,            // retry a failed coin load after this delay
      fallbackPriceSec: 30,    // fallback ticker polling for open positions
      stalePriceSec: 60,       // use fallback if WebSocket price is older than this
      tickMs: 2000,
    },
  };

  const START_BALANCE = BOT_CONFIG.startBalance;
  const LEVERAGE = BOT_CONFIG.leverage;
  const RISK_FRAC = BOT_CONFIG.riskFraction;
  const FEE_RATE = BOT_CONFIG.feeRate;
  const MIN_RR = BOT_CONFIG.minRewardRisk;
  const COOLDOWN_BARS = BOT_CONFIG.cooldownBars;
  const PIVOT_CONFIRM = BOT_CONFIG.pivotConfirmBars;
  const STORE_KEY = 'cn_charts_paperbot_v1';
  const TF_SEC = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1D': 86400 };
  const HIGHER = {
    '1m': { tf: '15m', mult: 15 },
    '5m': { tf: '1h', mult: 12 },
    '15m': { tf: '4h', mult: 16 },
    '1h': { tf: '4h', mult: 4 },
    '4h': { tf: '1D', mult: 6 },
    '1D': null,
  };

  function liveEntriesEnabled(tf) { return !BOT_CONFIG.scan.chartOnlyTimeframes.includes(tf); }

  function atrSeries(cs, n) {
    const out = new Array(cs.length).fill(null);
    let atr = 0;
    for (let i = 0; i < cs.length; i++) {
      const hl = cs[i].high - cs[i].low;
      const tr = i === 0 ? hl : Math.max(hl, Math.abs(cs[i].high - cs[i - 1].close), Math.abs(cs[i].low - cs[i - 1].close));
      if (i < n) {
        atr += tr;
        if (i === n - 1) { atr /= n; out[i] = atr; }
      } else {
        atr = (atr * (n - 1) + tr) / n;
        out[i] = atr;
      }
    }
    return out;
  }

  function closedCount(cs, tf, nowSec) {
    if (!cs.length) return 0;
    const sec = TF_SEC[tf] || 3600;
    const last = cs[cs.length - 1];
    if (last.time + sec > nowSec) return cs.length - 1;
    return cs.length;
  }

  function aggregateHigher(cs, endExclusive, mult, sec) {
    const out = [];
    let cur = null;
    const hsec = sec * mult;
    for (let i = 0; i < endExclusive; i++) {
      const c = cs[i];
      const b = Math.floor(c.time / hsec) * hsec;
      if (!cur || cur.time !== b) {
        if (cur && cur.time + hsec <= cs[endExclusive - 1].time + sec) out.push(cur);
        cur = { time: b, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume || 0 };
      } else {
        cur.high = Math.max(cur.high, c.high);
        cur.low = Math.min(cur.low, c.low);
        cur.close = c.close;
        cur.volume += c.volume || 0;
      }
    }
    if (cur && endExclusive > 0 && cur.time + hsec <= cs[endExclusive - 1].time + sec) out.push(cur);
    return out;
  }

  function body(c) { return Math.abs(c.close - c.open); }
  function range(c) { return Math.max(c.high - c.low, 1e-12); }
  function upperWick(c) { return c.high - Math.max(c.open, c.close); }
  function lowerWick(c) { return Math.min(c.open, c.close) - c.low; }

  function candleSignals(cs, i) {
    const c = cs[i], p = cs[i - 1];
    const out = [];
    if (!p) return out;
    const b = body(c), r = range(c);
    const downBefore = cs[Math.max(0, i - 4)].close > c.close || p.close < p.open;
    const upBefore = cs[Math.max(0, i - 4)].close < c.close || p.close > p.open;
    if (lowerWick(c) >= BOT_CONFIG.hammerWickBody * Math.max(b, r * 0.05) && upperWick(c) <= Math.max(b, r * 0.25) && b <= r * BOT_CONFIG.hammerBodyRange && downBefore) {
      out.push({ side: 1, name: 'Hammer / bullish pin bar' });
    }
    if (upperWick(c) >= BOT_CONFIG.hammerWickBody * Math.max(b, r * 0.05) && lowerWick(c) <= Math.max(b, r * 0.25) && b <= r * BOT_CONFIG.hammerBodyRange && upBefore) {
      out.push({ side: -1, name: 'Shooting star / bearish pin bar' });
    }
    const pb = body(p);
    if (p.close < p.open && c.close > c.open && c.open <= p.close && c.close >= p.open && b > pb) {
      out.push({ side: 1, name: 'Bullish engulfing' });
    }
    if (p.close > p.open && c.close < c.open && c.open >= p.close && c.close <= p.open && b > pb) {
      out.push({ side: -1, name: 'Bearish engulfing' });
    }
    if (b <= r * BOT_CONFIG.dojiBodyRange) out.push({ side: 0, name: 'Doji (indecision)' });
    return out;
  }

  function confirmedSwings(ms, i) {
    if (!ms || !ms.swings) return [];
    return ms.swings.filter((s) => s.i + PIVOT_CONFIRM <= i);
  }

  function lineAt(a, b, x) {
    if (b.i === a.i) return a.price;
    return a.price + (b.price - a.price) * (x - a.i) / (b.i - a.i);
  }

  function detectPatterns(cs, swings, i, atr) {
    const found = [];
    const recent = swings.filter((s) => s.i >= i - 80);
    const highs = recent.filter((s) => s.kind === 'high');
    const lows = recent.filter((s) => s.kind === 'low');
    const close = cs[i].close, prev = cs[i - 1] ? cs[i - 1].close : close;
    const tol = Math.max(atr * BOT_CONFIG.patternLevelToleranceAtr, close * BOT_CONFIG.patternLevelTolerancePct);

    if (lows.length >= 2) {
      const l2 = lows[lows.length - 1], l1 = lows[lows.length - 2];
      if (l2.i - l1.i >= 4 && Math.abs(l1.price - l2.price) <= tol && i - l2.i <= 18) {
        let neck = -Infinity;
        for (let k = l1.i; k <= l2.i; k++) neck = Math.max(neck, cs[k].high);
        if (isFinite(neck) && close > neck && prev <= neck) found.push({ side: 1, name: 'Double bottom breakout', level: neck, invalid: Math.min(l1.price, l2.price) });
      }
    }
    if (highs.length >= 2) {
      const h2 = highs[highs.length - 1], h1 = highs[highs.length - 2];
      if (h2.i - h1.i >= 4 && Math.abs(h1.price - h2.price) <= tol && i - h2.i <= 18) {
        let neck = Infinity;
        for (let k = h1.i; k <= h2.i; k++) neck = Math.min(neck, cs[k].low);
        if (isFinite(neck) && close < neck && prev >= neck) found.push({ side: -1, name: 'Double top breakdown', level: neck, invalid: Math.max(h1.price, h2.price) });
      }
    }
    if (highs.length >= 3) {
      const h3 = highs[highs.length - 1], h2 = highs[highs.length - 2], h1 = highs[highs.length - 3];
      if (h2.price > h1.price && h2.price > h3.price && Math.abs(h1.price - h3.price) <= tol * 1.6 && i - h3.i <= 24) {
        let neck = Infinity;
        for (let k = h1.i; k <= h3.i; k++) neck = Math.min(neck, cs[k].low);
        if (close < neck && prev >= neck) found.push({ side: -1, name: 'Head & shoulders breakdown', level: neck, invalid: h3.price });
      }
    }
    if (lows.length >= 3) {
      const l3 = lows[lows.length - 1], l2 = lows[lows.length - 2], l1 = lows[lows.length - 3];
      if (l2.price < l1.price && l2.price < l3.price && Math.abs(l1.price - l3.price) <= tol * 1.6 && i - l3.i <= 24) {
        let neck = -Infinity;
        for (let k = l1.i; k <= l3.i; k++) neck = Math.max(neck, cs[k].high);
        if (close > neck && prev <= neck) found.push({ side: 1, name: 'Inverse head & shoulders breakout', level: neck, invalid: l3.price });
      }
    }

    if (highs.length >= 2 && lows.length >= 2) {
      const hA = highs[highs.length - 2], hB = highs[highs.length - 1];
      const lA = lows[lows.length - 2], lB = lows[lows.length - 1];
      const flatHigh = Math.abs(hA.price - hB.price) <= tol;
      const flatLow = Math.abs(lA.price - lB.price) <= tol;
      const risingLow = lB.price > lA.price + tol * 0.25;
      const fallingHigh = hB.price < hA.price - tol * 0.25;
      const fallingLow = lB.price < lA.price - tol * 0.25;
      const risingHigh = hB.price > hA.price + tol * 0.25;
      const res = Math.max(hA.price, hB.price), sup = Math.min(lA.price, lB.price);
      if (flatHigh && risingLow && close > res && prev <= res) found.push({ side: 1, name: 'Ascending triangle breakout', level: res, invalid: lB.price });
      if (flatLow && fallingHigh && close < sup && prev >= sup) found.push({ side: -1, name: 'Descending triangle breakdown', level: sup, invalid: hB.price });
      if (fallingHigh && risingLow) {
        const up = lineAt(hA, hB, i), dn = lineAt(lA, lB, i);
        if (close > up && prev <= lineAt(hA, hB, i - 1)) found.push({ side: 1, name: 'Symmetrical triangle breakout up', level: up, invalid: dn });
        if (close < dn && prev >= lineAt(lA, lB, i - 1)) found.push({ side: -1, name: 'Symmetrical triangle breakout down', level: dn, invalid: up });
      }
      if (fallingHigh && fallingLow) {
        const up = lineAt(hA, hB, i);
        const widthNow = lineAt(hA, hB, i) - lineAt(lA, lB, i);
        const widthThen = lineAt(hA, hB, hA.i) - lineAt(lA, lB, hA.i);
        if (widthNow < widthThen && close > up && prev <= lineAt(hA, hB, i - 1)) found.push({ side: 1, name: 'Falling wedge breakout', level: up, invalid: lB.price });
      }
      if (risingHigh && risingLow) {
        const dn = lineAt(lA, lB, i);
        const widthNow = lineAt(hA, hB, i) - lineAt(lA, lB, i);
        const widthThen = lineAt(hA, hB, lA.i) - lineAt(lA, lB, lA.i);
        if (widthNow < widthThen && close < dn && prev >= lineAt(lA, lB, i - 1)) found.push({ side: -1, name: 'Rising wedge breakdown', level: dn, invalid: hB.price });
      }
      if (flatHigh && flatLow && hB.i - lA.i > 6) {
        if (close > res && prev <= res) found.push({ side: 1, name: 'Range / box breakout up', level: res, invalid: sup });
        if (close < sup && prev >= sup) found.push({ side: -1, name: 'Range / box breakout down', level: sup, invalid: res });
      }
    }

    // Flags: sharp pole, then a small counter drift, then a close through the flag.
    for (const poleLen of [6, 10, 14]) {
      for (const flagLen of [4, 7, 10]) {
        const flagStart = i - flagLen;
        const poleStart = flagStart - poleLen;
        if (poleStart < 1) continue;
        const pole = cs[flagStart].close - cs[poleStart].close;
        let fHi = -Infinity, fLo = Infinity;
        for (let k = flagStart; k < i; k++) { fHi = Math.max(fHi, cs[k].high); fLo = Math.min(fLo, cs[k].low); }
        const flagMove = cs[i - 1].close - cs[flagStart].close;
        if (pole > 3 * atr && flagMove < 0 && flagMove > -0.6 * pole && (fHi - fLo) < 0.7 * pole && close > fHi && prev <= fHi) {
          found.push({ side: 1, name: 'Bull flag breakout', level: fHi, invalid: fLo });
        }
        if (pole < -3 * atr && flagMove > 0 && flagMove < -0.6 * pole && (fHi - fLo) < 0.7 * Math.abs(pole) && close < fLo && prev >= fLo) {
          found.push({ side: -1, name: 'Bear flag breakdown', level: fLo, invalid: fHi });
        }
      }
    }
    const uniq = [];
    const seen = new Set();
    for (const f of found) {
      if (seen.has(f.name)) continue;
      seen.add(f.name);
      uniq.push(f);
    }
    return uniq;
  }

  function prepare(cs, tf, ind) {
    const closes = cs.map((c) => c.close);
    return {
      cs, tf,
      ema20: ind.emaCalc(closes, 20),
      emaCalc: ind.emaCalc,
      ema50: ind.emaCalc(closes, 50),
      ema200: ind.emaCalc(closes, 200),
      rsi: ind.rsiCalc(closes, 14),
      rsiMa: null,
      st: ind.supertrendCalc(cs, 10, 3),
      ms: ind.structureCalc(cs, 5),
      heat: ind.heatCalc(cs),
      atr: atrSeries(cs, 14),
      rsiMaCalc: ind.rsiMaCalc,
      profile: ind.calcVolumeProfile,
    };
  }

  function rsiMaOf(prep) {
    if (!prep.rsiMa) prep.rsiMa = prep.rsiMaCalc(prep.rsi);
    return prep.rsiMa;
  }

  function higherBias(cs, tf, i, ind) {
    const spec = HIGHER[tf];
    const sec = TF_SEC[tf] || 3600;
    if (!spec) {
      return { dir: 0, label: '1D uses its own EMA 200', same: true };
    }
    const hc = aggregateHigher(cs, i + 1, spec.mult, sec);
    if (hc.length < 30) return { dir: 0, label: 'Higher timeframe ' + spec.tf + ' has too little history', tf: spec.tf };
    const closes = hc.map((c) => c.close);
    const n = hc.length >= 200 ? 200 : (hc.length >= 50 ? 50 : 20);
    const ema = ind.emaCalc(closes, n);
    const last = hc[hc.length - 1];
    const e = ema[ema.length - 1];
    if (e == null) return { dir: 0, label: 'Higher timeframe EMA not ready', tf: spec.tf };
    const dir = last.close > e ? 1 : last.close < e ? -1 : 0;
    return { dir, label: spec.tf + ' close ' + (dir > 0 ? 'above' : dir < 0 ? 'below' : 'at') + ' EMA ' + n, tf: spec.tf, ema: e, close: last.close };
  }

  function profileAt(prep, i) {
    const cs = prep.cs;
    const swings = confirmedSwings(prep.ms, i);
    let anchor = Math.max(0, i - BOT_CONFIG.profileLookback);
    for (let k = swings.length - 1; k >= 0; k--) {
      if (i - swings[k].i >= 12) { anchor = swings[k].i; break; }
    }
    const avp = prep.profile(cs, cs[anchor].time, BOT_CONFIG.profileRows, i + 1);
    let frvp = null;
    if (swings.length >= 2) {
      const a = swings[swings.length - 2], b = swings[swings.length - 1];
      const lo = Math.min(a.i, b.i), hi = Math.max(a.i, b.i);
      if (hi > lo) frvp = prep.profile(cs, cs[lo].time, BOT_CONFIG.profileRows, hi + 1);
    }
    return { avp, frvp, anchor };
  }

  function vote(ctx, rule, group, side, text) {
    if (!side) return;
    const w = BOT_CONFIG.weights[rule];
    const weight = w == null ? 1 : w;
    if (!weight) return;
    ctx.groups[group] = (ctx.groups[group] || 0) + side * weight;
    ctx.reasons.push({ group, side, text, rule });
  }

  // Tips: EMAs. Bullish stack is price > EMA 20 > EMA 50 > EMA 200; bearish is the reverse.
  function ruleEmaStack(ctx) {
    const { c, e20, e50, e200 } = ctx;
    if (e20 == null || e50 == null || e200 == null) return;
    if (c.close > e20 && e20 > e50 && e50 > e200) vote(ctx, 'emaStack', 'trend', 1, 'Bullish EMA stack: price > EMA 20 > EMA 50 > EMA 200');
    else if (c.close < e20 && e20 < e50 && e50 < e200) vote(ctx, 'emaStack', 'trend', -1, 'Bearish EMA stack: price < EMA 20 < EMA 50 < EMA 200');
  }

  // Tips: EMAs. Price above EMA 200 favors bullish setups; below it favors bearish ones.
  function ruleEma200(ctx) {
    const { c, e200 } = ctx;
    if (e200 == null) return;
    if (c.close > e200) vote(ctx, 'ema200', 'trend', 1, 'Price is above EMA 200');
    else if (c.close < e200) vote(ctx, 'ema200', 'trend', -1, 'Price is below EMA 200');
  }

  // Tips: EMAs. Golden cross is EMA 50 crossing above EMA 200; death cross is the reverse.
  function ruleEmaCross(ctx) {
    const { prep, i, e50, e200 } = ctx;
    if (e50 == null || e200 == null) return;
    const look = Math.max(1, i - BOT_CONFIG.emaCrossLookback);
    if (prep.ema50[look] == null || prep.ema200[look] == null) return;
    if (prep.ema50[look] <= prep.ema200[look] && e50 > e200) vote(ctx, 'emaCross', 'trend', 1, 'Golden cross: EMA 50 crossed above EMA 200');
    if (prep.ema50[look] >= prep.ema200[look] && e50 < e200) vote(ctx, 'emaCross', 'trend', -1, 'Death cross: EMA 50 crossed below EMA 200');
  }

  // Tips: Heat Volume. Favor setups in the direction of Trend (Supertrend).
  function ruleSupertrend(ctx) {
    if (ctx.stDir === 1) vote(ctx, 'supertrend', 'trend', 1, 'Supertrend is bullish');
    if (ctx.stDir === -1) vote(ctx, 'supertrend', 'trend', -1, 'Supertrend is bearish');
  }

  // Tips: structure. Higher high plus higher low is bullish; lower high plus lower low is bearish.
  function ruleStructure(ctx) {
    const { lastHigh, lastLow } = ctx;
    if (!lastHigh || !lastLow) return;
    if (lastHigh.label === 'HH' && lastLow.label === 'HL') vote(ctx, 'structure', 'trend', 1, 'Structure: higher high and higher low');
    if (lastHigh.label === 'LH' && lastLow.label === 'LL') vote(ctx, 'structure', 'trend', -1, 'Structure: lower high and lower low');
  }

  // Tips: structure. A break of structure is a close beyond the latest confirmed swing.
  function ruleBos(ctx) {
    const bos = (ctx.prep.ms && ctx.prep.ms.allBos) || [];
    for (const b of bos) {
      if (b.to <= ctx.i && b.to >= ctx.i - 3) vote(ctx, 'bos', 'trigger', b.dir, b.dir > 0 ? 'Bullish break of structure close' : 'Bearish break of structure close');
    }
  }

  // Tips: RSI. RSI above its SMA 14 and 50 suggests strengthening upward momentum; the reverse suggests downward momentum.
  function ruleRsiMomentum(ctx) {
    const rsi = ctx.prep.rsi[ctx.i], rsiMa = rsiMaOf(ctx.prep)[ctx.i];
    if (rsi == null || rsiMa == null) return;
    if (rsi > rsiMa && rsi >= BOT_CONFIG.rsiMid) vote(ctx, 'rsiMomentum', 'momentum', 1, 'RSI ' + rsi.toFixed(1) + ' is above its SMA and 50');
    if (rsi < rsiMa && rsi <= BOT_CONFIG.rsiMid) vote(ctx, 'rsiMomentum', 'momentum', -1, 'RSI ' + rsi.toFixed(1) + ' is below its SMA and 50');
  }

  // Tips: RSI divergence. A warning until price confirms with a close in the new direction.
  function ruleRsiDivergence(ctx) {
    const { prep, i, c, cs, swings } = ctx;
    const lows = swings.filter((s) => s.kind === 'low');
    const highs = swings.filter((s) => s.kind === 'high');
    if (lows.length >= 2) {
      const a = lows[lows.length - 2], b = lows[lows.length - 1];
      if (prep.rsi[a.i] != null && prep.rsi[b.i] != null && b.price < a.price && prep.rsi[b.i] > prep.rsi[a.i] && c.close > cs[i - 1].close) {
        vote(ctx, 'rsiDivergence', 'momentum', 1, 'Bullish RSI divergence confirmed by a higher close');
      }
    }
    if (highs.length >= 2) {
      const a = highs[highs.length - 2], b = highs[highs.length - 1];
      if (prep.rsi[a.i] != null && prep.rsi[b.i] != null && b.price > a.price && prep.rsi[b.i] < prep.rsi[a.i] && c.close < cs[i - 1].close) {
        vote(ctx, 'rsiDivergence', 'momentum', -1, 'Bearish RSI divergence confirmed by a lower close');
      }
    }
  }

  // Tips: Heat Volume and RSI & Volume. High or extra-high volume confirms the candle direction.
  function ruleHeatBreakout(ctx) {
    if (ctx.level == null) return;
    const up = ctx.c.close >= ctx.c.open;
    if (ctx.level >= BOT_CONFIG.heatHighLevel && up) vote(ctx, 'heatBreakout', 'volume', 1, 'High heat volume on an up candle');
    if (ctx.level >= BOT_CONFIG.heatHighLevel && !up) vote(ctx, 'heatBreakout', 'volume', -1, 'High heat volume on a down candle');
  }

  // Tips: Heat Volume. A low-volume pullback in the trend is healthy.
  function ruleLowVolumePullback(ctx) {
    if (ctx.level == null || ctx.level > BOT_CONFIG.heatLowLevel || ctx.e20 == null || ctx.e50 == null) return;
    const c = ctx.c;
    if (c.close > ctx.e50 && c.close < ctx.e20 && c.close >= c.open) vote(ctx, 'lowVolumePullback', 'volume', 1, 'Low-volume pullback holding above EMA 50');
    if (c.close < ctx.e50 && c.close > ctx.e20 && c.close <= c.open) vote(ctx, 'lowVolumePullback', 'volume', -1, 'Low-volume bounce under EMA 50');
  }

  // Tips: Heat Volume. Extra-high volume with a long wick after an extension can mark exhaustion.
  function ruleClimax(ctx) {
    if (ctx.level == null || ctx.e20 == null) return;
    const c = ctx.c, atr = ctx.atr;
    const longWickUp = upperWick(c) > body(c) * BOT_CONFIG.climaxWickBody && upperWick(c) > atr * BOT_CONFIG.climaxWickAtr;
    const longWickDn = lowerWick(c) > body(c) * BOT_CONFIG.climaxWickBody && lowerWick(c) > atr * BOT_CONFIG.climaxWickAtr;
    if (ctx.level >= BOT_CONFIG.heatClimaxLevel && longWickUp && c.close - ctx.e20 > BOT_CONFIG.climaxExtensionAtr * atr) vote(ctx, 'climax', 'volume', -1, 'Extra-high climax volume with an upper wick after an extension');
    if (ctx.level >= BOT_CONFIG.heatClimaxLevel && longWickDn && ctx.e20 - c.close > BOT_CONFIG.climaxExtensionAtr * atr) vote(ctx, 'climax', 'volume', 1, 'Extra-high climax volume with a lower wick after an extension');
  }

  // Tips: Heat Volume. High volume with a small body near support or resistance can be absorption.
  function ruleAbsorption(ctx) {
    if (ctx.level == null || ctx.level < BOT_CONFIG.heatHighLevel) return;
    const c = ctx.c;
    if (!(body(c) < range(c) * BOT_CONFIG.absorptionBodyRange)) return;
    if (ctx.lastLow && Math.abs(c.low - ctx.lastLow.price) <= ctx.atr * BOT_CONFIG.absorptionNearAtr) vote(ctx, 'absorption', 'volume', 1, 'Absorption: high volume, small body near support');
    if (ctx.lastHigh && Math.abs(c.high - ctx.lastHigh.price) <= ctx.atr * BOT_CONFIG.absorptionNearAtr) vote(ctx, 'absorption', 'volume', -1, 'Absorption: high volume, small body near resistance');
  }

  // Tips: Fibonacci. The 0.382–0.618 area is the watched pullback zone; beyond 0.786 the swing is weakening.
  function ruleFibonacci(ctx) {
    const { lastHigh, lastLow, atr, c, cs, i } = ctx;
    if (!lastHigh || !lastLow || !(atr > 0)) return;
    const upLeg = lastLow.i < lastHigh.i;
    const hi = lastHigh.price, lo = lastLow.price;
    const span = hi - lo;
    if (!(span > atr * BOT_CONFIG.fibLegAtr)) return;
    if (upLeg) {
      const retr = (hi - c.close) / span;
      if (retr >= BOT_CONFIG.fibMin && retr <= BOT_CONFIG.fibMax && c.close >= cs[i - 1].close) vote(ctx, 'fibonacci', 'location', 1, 'Pullback into the Fib 0.382–0.618 zone of the up swing');
      if (retr > BOT_CONFIG.fibDeep && retr < 1.05) vote(ctx, 'fibonacci', 'location', -1, 'Deep Fib retracement: the up swing is weakening');
    } else {
      const retr = (c.close - lo) / span;
      if (retr >= BOT_CONFIG.fibMin && retr <= BOT_CONFIG.fibMax && c.close <= cs[i - 1].close) vote(ctx, 'fibonacci', 'location', -1, 'Bounce into the Fib 0.382–0.618 zone of the down swing');
      if (retr > BOT_CONFIG.fibDeep && retr < 1.05) vote(ctx, 'fibonacci', 'location', 1, 'Deep Fib retracement: the down swing is weakening');
    }
  }

  // Tips: Anchored Volume Profile. VAH, VAL and POC as support, resistance, acceptance and failed breaks.
  function ruleAvp(ctx) {
    const vp = ctx.vp, c = ctx.c, prev = ctx.cs[ctx.i - 1];
    if (!vp || !prev) return;
    if (c.close > vp.vah && prev.close > vp.vah) vote(ctx, 'avp', 'location', 1, 'Price is holding above AVP VAH');
    else if (c.close < vp.val && prev.close < vp.val) vote(ctx, 'avp', 'location', -1, 'Price is holding below AVP VAL');
    else if (c.close > vp.val && c.close < vp.vah) {
      if (c.close > vp.poc && c.close >= prev.close) vote(ctx, 'avp', 'location', 1, 'Inside value, holding above AVP POC');
      if (c.close < vp.poc && c.close <= prev.close) vote(ctx, 'avp', 'location', -1, 'Inside value, holding below AVP POC');
    }
    if (prev.close > vp.vah && c.close < vp.vah) vote(ctx, 'avp', 'location', -1, 'Failed breakout back below AVP VAH');
    if (prev.close < vp.val && c.close > vp.val) vote(ctx, 'avp', 'location', 1, 'Failed breakdown back above AVP VAL');
    const share = vp.up + vp.down;
    if (share > 0) {
      if (vp.up / share >= BOT_CONFIG.avpDominance) vote(ctx, 'avp', 'location', 1, 'AVP up-candle volume dominates');
      if (vp.down / share >= BOT_CONFIG.avpDominance) vote(ctx, 'avp', 'location', -1, 'AVP down-candle volume dominates');
    }
  }

  // Tips: Fixed Range Volume Profile. Same levels, measured on the previous completed swing.
  function ruleFrvp(ctx) {
    const fp = ctx.fp, c = ctx.c;
    if (!fp) return;
    if (c.close > fp.vah) vote(ctx, 'frvp', 'location', 1, 'Price is above the prior swing FRVP VAH');
    else if (c.close < fp.val) vote(ctx, 'frvp', 'location', -1, 'Price is below the prior swing FRVP VAL');
  }

  // Tips: candlesticks. Hammer, shooting star, engulfing candles. A doji blocks entry unless a pattern confirms.
  function ruleCandlesticks(ctx) {
    const candles = candleSignals(ctx.cs, ctx.i);
    for (const sig of candles) {
      if (sig.side === 0) {
        ctx.doji = true;
        ctx.reasons.push({ group: 'trigger', side: 0, text: 'Doji: indecision, no candle confirmation', rule: 'candlestick' });
      } else vote(ctx, 'candlestick', 'trigger', sig.side, sig.name);
    }
  }

  // Tips: chart patterns, confirmed only by a close beyond the breakout line.
  function rulePatterns(ctx) {
    ctx.patterns = detectPatterns(ctx.cs, ctx.swings, ctx.i, ctx.atr);
    for (const ptn of ctx.patterns) vote(ctx, 'pattern', 'trigger', ptn.side, ptn.name);
  }

  // Tips: checklist. Check the higher timeframe trend first.
  function ruleHigherTimeframe(ctx, ind) {
    let htf = higherBias(ctx.cs, ctx.prep.tf, ctx.i, ind);
    if (ctx.prep.tf === '1D' && ctx.e200 != null) {
      htf = { dir: ctx.c.close > ctx.e200 ? 1 : ctx.c.close < ctx.e200 ? -1 : 0, label: '1D price ' + (ctx.c.close > ctx.e200 ? 'above' : 'below') + ' EMA 200' };
    }
    ctx.htf = htf;
    if (htf.label) ctx.reasons.push({ group: 'checklist', side: htf.dir || 0, text: 'Higher timeframe: ' + htf.label, rule: 'higherTimeframe' });
  }

  // Tips: EMAs. Do not chase candles stretched far from EMA 20.
  function ruleExtension(ctx, side) {
    if (ctx.e20 == null) return false;
    if (side === 1 && ctx.c.close - ctx.e20 > BOT_CONFIG.extensionAtr * ctx.atr) return true;
    if (side === -1 && ctx.e20 - ctx.c.close > BOT_CONFIG.extensionAtr * ctx.atr) return true;
    return false;
  }

  // Tips: EMAs. Sideways ranges whipsaw trend signals.
  function ruleSideways(ctx) {
    if (ctx.e20 == null || ctx.e50 == null || ctx.i <= BOT_CONFIG.sidewaysLookback) return false;
    const slope = Math.abs(ctx.e20 - ctx.prep.ema20[ctx.i - BOT_CONFIG.sidewaysLookback]);
    return Math.abs(ctx.e20 - ctx.e50) < BOT_CONFIG.sidewaysGapAtr * ctx.atr && slope < BOT_CONFIG.sidewaysSlopeAtr * ctx.atr;
  }

  // Dedicated 1m entries share the scalp plan and its minimum reward/risk fallback.
  function dedicatedScalpPlan(ctx, side) {
    const { cs, i, atr, swings } = ctx;
    const multiple = BOT_CONFIG.oneMinStopAtr;
    if (!(multiple > 0) || !isFinite(multiple)) return null;
    const profile = Object.assign({}, BOT_CONFIG.tradeProfiles.scalp, { stopAtr: multiple });
    let plan = profilePlan(cs, i, side, ctx.atr, ctx.swings, ctx.vp, ctx.patterns, profile);
    if (!plan) {
      // A nearby level or reward check must not prevent a crossover scalp.
      const entry = cs[i].close;
      const risk = profile.stopAtr * ctx.atr;
      const stop = entry - side * risk;
      const target = entry + side * profile.minRewardRisk * risk;
      if (!(risk > 0) || !(entry > 0) || !(stop > 0) || !(target > 0)) return null;
      plan = { entry, stop, target, rr: profile.minRewardRisk, risk, profile: 'scalp', maxHoldBars: profile.maxHoldBars };
    }
    return plan;
  }

  // Reversal short on closed 1m candles, independent of EMA alignment.
  // Track the RSI peak above 69 and short on the first drop of at least 2 points.
  function rsiTopPeaks(rsi) {
    const cfg = BOT_CONFIG.rsiTopShort;
    const peaks = Array(rsi.length).fill(null);
    let peak = null;
    for (let j = 0; j < rsi.length; j++) {
      const v = rsi[j];
      if (v == null || !isFinite(v)) continue;
      if (peak != null && peak - v >= cfg.dropPts - 1e-9) {
        peaks[j] = peak;
        peak = null; // This top has triggered; subsequent entries start a new peak.
      } else if (v < cfg.level) {
        peak = null;
      } else if (v > cfg.level && (peak == null || v > peak)) {
        peak = v;
      }
    }
    return peaks;
  }

  function ruleRsiTopShort(ctx) {
    const cfg = BOT_CONFIG.rsiTopShort;
    const { prep, i, cs } = ctx;
    if (!cfg || cfg.enabled === false || prep.tf !== '1m' || i < 1 || !cs[i]) return null;
    if (!(cfg.dropPts > 0) || !isFinite(cfg.dropPts)) return null;
    const rsi = prep.rsi;
    if (!rsi || rsi[i] == null || !isFinite(rsi[i])) return null;
    const key = cfg.level + '|' + cfg.dropPts;
    if (!prep.rsiTop || prep.rsiTop.rsi !== rsi || prep.rsiTop.key !== key) {
      prep.rsiTop = { rsi, key, peaks: rsiTopPeaks(rsi) };
    }
    const peak = prep.rsiTop.peaks[i];
    if (peak == null || !(peak > cfg.level)) return null;
    const plan = dedicatedScalpPlan(ctx, -1);
    return plan ? { side: -1, plan, label: 'RSI top short (1m)', rule: 'rsiTopShort', rsi: rsi[i], rsiTopPeak: peak } : null;
  }

  // EMA crossover scalp: compare only the current closed candle with the previous one.
  // Live feeds and backtests pass closed candles. This bypasses entry confirmations
  // and soft filters; portfolio limits, cooldown and position management still apply.
  function crossGapEnough(prep, i, fast, slow, q) {
    const atr = prep.atr[i];
    if (!(atr > 0) || !isFinite(atr)) return false;
    return slow[i] - fast[i] >= q.minGapAtr * atr - 1e-12;
  }

  function emaRejectionText(name, reason) {
    if (typeof reason === 'string' && reason.startsWith('Recovery long cooldown:')) return reason;
    if (reason === 'Blocked: target too small vs fees') return name + ' rejected · ' + reason;
    return name + ' rejected: ' + reason;
  }

  function ruleEmaCrossScalp(ctx, ind) {
    const cfg = BOT_CONFIG.emaCrossScalp;
    const { prep, i, cs } = ctx;
    if (!cfg || !cfg.enabled || prep.tf !== '1m' || prep.tf !== cfg.tf || i < 1 || !cs[i]) return null;
    const series = (period) => {
      if (period === 20) return prep.ema20;
      if (period === 50) return prep.ema50;
      if (period === 200) return prep.ema200;
      if (!prep.crossEmas) prep.crossEmas = {};
      if (!prep.crossEmas[period]) {
        const calc = (ind && ind.emaCalc) || prep.emaCalc;
        prep.crossEmas[period] = calc(cs.map((c) => c.close), period);
      }
      return prep.crossEmas[period];
    };
    const fast = series(cfg.fast), slow = series(cfg.slow);
    const values = [fast[i - 1], slow[i - 1], fast[i], slow[i]];
    if (values.some((v) => v == null || !isFinite(v))) return null;
    let side = 0;
    let delayedShort = false;
    if (cfg.long && fast[i - 1] <= slow[i - 1] && fast[i] > slow[i]) side = 1;
    else if (cfg.short && fast[i - 1] >= slow[i - 1] && fast[i] < slow[i]) side = -1;
    else if (cfg.short && cfg.crossQuality && cfg.crossQuality.enabled !== false && i >= 2) {
      // A small initial gap can be confirmed by a wider gap on the next closed bar.
      const q = cfg.crossQuality;
      const prevCross = fast[i - 2] != null && slow[i - 2] != null &&
        fast[i - 2] >= slow[i - 2] && fast[i - 1] < slow[i - 1];
      if (prevCross && !crossGapEnough(prep, i - 1, fast, slow, q) &&
          fast[i] < slow[i] && slow[i] - fast[i] > slow[i - 1] - fast[i - 1]) {
        delayedShort = true;
        side = -1;
      }
    }
    if (!side) {
      // Report a small cross whose following bar failed to confirm it.
      if (ctx.rejectionNotes && cfg.short && cfg.crossQuality && cfg.crossQuality.enabled !== false && i >= 2) {
        const prev = fast[i - 2] != null && slow[i - 2] != null &&
          fast[i - 2] >= slow[i - 2] && fast[i - 1] < slow[i - 1];
        if (prev && !crossGapEnough(prep, i - 1, fast, slow, cfg.crossQuality) &&
            !(fast[i] < slow[i] && slow[i] - fast[i] > slow[i - 1] - fast[i - 1])) {
          ctx.rejectionNotes.push('Cross down rejected: gap too small and not widening');
        }
      }
      return null;
    }
    let rejection = null;
    const mark = (reason) => { if (!rejection) rejection = reason; };
    const reject = () => {
      if (ctx.rejectionNotes && rejection) {
        ctx.rejectionNotes.push(emaRejectionText(side === 1 ? 'Cross up' : 'Cross down', rejection));
      }
      return null;
    };

    // The trend filter is shown first when several crossover conditions fail.
    const near200 = side === -1 && cfg.trendFilter && typeof cfg.trendFilter === 'object' &&
      cfg.trendFilter.mode === 'near200';
    if (near200) {
      const x = Number(cfg.trendFilter.near200Atr);
      const crossIndex = delayedShort ? i - 1 : i;
      const indices = delayedShort ? [i - 1, i] : [i];
      for (const j of indices) {
        const trend = series(cfg.trend)[j], atr = prep.atr[j];
        if (trend == null || !isFinite(trend)) {
          mark('EMA ' + cfg.trend + ' unavailable');
        } else if (!(atr > 0) || !isFinite(atr) || !isFinite(x) || x < 0) {
          mark('EMA ' + cfg.trend + ' distance unavailable');
        } else if (!(slow[j] < trend || slow[j] - trend <= x * atr + 1e-12)) {
          mark('EMA ' + cfg.slow + ' too far above EMA ' + cfg.trend);
        } else if (j === crossIndex && !(Math.abs(fast[j] - trend) <= x * atr + 1e-12)) {
          mark('EMA ' + cfg.fast + ' cross too far from EMA ' + cfg.trend);
        }
      }
    } else if ((side === 1 && cfg.requireSlowAboveTrend) || (side === -1 && cfg.trendFilter)) {
      const indices = delayedShort ? [i - 1, i] : [i];
      for (const j of indices) {
        const trend = series(cfg.trend)[j];
        if (trend == null || !isFinite(trend)) {
          mark('EMA ' + cfg.trend + ' unavailable');
        } else if (!(side * (slow[j] - trend) > 0)) {
          mark(side === 1
            ? 'EMA ' + cfg.slow + (slow[j] < trend ? ' below' : ' not above') + ' EMA ' + cfg.trend
            : 'EMA ' + cfg.slow + (slow[j] > trend ? ' above' : ' not below') + ' EMA ' + cfg.trend);
        }
      }
    }

    if (side === -1 && cfg.crossQuality && cfg.crossQuality.enabled !== false) {
      const q = cfg.crossQuality;
      const crossIndex = delayedShort ? i - 1 : i;
      const crossBar = cs[crossIndex];
      if (!delayedShort && !crossGapEnough(prep, i, fast, slow, q)) mark('gap too small');
      const n = q.slopeBars;
      if (n > 0) {
        for (const j of new Set([crossIndex, i])) {
          if (j - n < 0 || slow[j] == null || slow[j - n] == null ||
              !isFinite(slow[j]) || !isFinite(slow[j - n]) || !(slow[j] < slow[j - n])) mark('EMA ' + cfg.slow + ' not falling');
        }
      }
      if (q.requireRedClose && !(crossBar.close < crossBar.open && crossBar.close < fast[crossIndex])) mark('no red close below EMA ' + cfg.fast);
    }
    if (rejection) return reject();

    // On the same closed candle, the slow EMA must be on the matching side of the trend EMA.
    // Equality or an unavailable trend EMA ignores the cross.
    if (!near200 && ((side === 1 && cfg.requireSlowAboveTrend) || (side === -1 && cfg.trendFilter))) {
      const trend = series(cfg.trend)[i];
      if (trend == null || !isFinite(trend)) return null;
      if (!(side * (slow[i] - trend) > 0)) return null;
    }

    const plan = dedicatedScalpPlan(ctx, side);
    if (!plan) { mark('no valid stop or target'); return reject(); }
    if (side === -1) {
      return { side, plan, label: 'EMA ' + cfg.fast + '/' + cfg.slow + ' cross down (' + cfg.tf + ')', rsi: prep.rsi[i] };
    }
    const direction = cfg.requireSlowAboveTrend ? ' above ' + cfg.trend : '';
    return { side, plan, label: 'EMA ' + cfg.fast + '/' + cfg.slow + ' cross' + direction + ' (' + cfg.tf + ')', rsi: prep.rsi[i] };
  }

  const CONT_SHORT_LABEL = 'EMA trend continuation short (1m)';
  function ruleEmaContShort(ctx) {
    const cfg = BOT_CONFIG.emaContShort;
    const { prep, i, cs } = ctx;
    if (!cfg || !cfg.enabled || prep.tf !== '1m' || i < 1 || !cs[i]) return null;
    const fast = prep.ema20, slow = prep.ema50, trend = prep.ema200;
    const valid = (v) => v != null && isFinite(v);
    const w = Math.max(0, Math.min(100, Math.floor(Number(cfg.windowBars) || 0)));
    let crossed = -1;
    for (let j = i; j >= Math.max(1, i - w); j--) {
      if (valid(slow[j - 1]) && valid(trend[j - 1]) && valid(slow[j]) && valid(trend[j]) &&
          slow[j - 1] >= trend[j - 1] && slow[j] < trend[j]) {
        crossed = j;
        break;
      }
    }
    if (crossed < 0) return null;
    const reject = (reason) => {
      if (ctx.rejectionNotes) ctx.rejectionNotes.push(emaRejectionText('Continuation short', reason));
      return null;
    };
    if (!valid(fast[i]) || !valid(slow[i]) || !valid(trend[i])) return reject('EMA unavailable');
    if (!(slow[i] < trend[i])) return reject('EMA 50 no longer below EMA 200');
    if (!(fast[i] < slow[i])) return reject('EMA 20 not below EMA 50');
    if (cfg.requireRedClose !== false && !(cs[i].close < cs[i].open && cs[i].close < fast[i])) {
      return reject('no red close below EMA 20');
    }
    const plan = dedicatedScalpPlan(ctx, -1);
    if (!plan) return reject('no valid stop or target');
    return { side: -1, plan, label: CONT_SHORT_LABEL, rule: 'emaContShort', rsi: prep.rsi[i] };
  }

  const RECOVERY_LONG_LABEL = 'Recovery long (1m)';
  function widenRecoveryPlan(plan, stop) {
    const entry = plan.entry;
    const risk = entry - stop;
    // Keep the original target when it still offers the minimum reward; otherwise widen it.
    const target = Math.max(plan.target, entry + Math.max(1.5, BOT_CONFIG.tradeProfiles.scalp.minRewardRisk) * risk);
    return Object.assign({}, plan, { stop, target, risk, rr: (target - entry) / risk });
  }
  function ruleRecoveryLong(ctx) {
    const cfg = BOT_CONFIG.recoveryLong;
    const { prep, i, cs } = ctx;
    if (!cfg || !cfg.enabled || prep.tf !== '1m' || i < 1 || !cs[i]) return null;
    const fast = prep.ema20, slow = prep.ema50, trend = prep.ema200;
    const valid = (v) => v != null && isFinite(v);
    const up = (j) => j >= 1 && valid(fast[j - 1]) && valid(slow[j - 1]) && valid(fast[j]) && valid(slow[j]) &&
      fast[j - 1] <= slow[j - 1] && fast[j] > slow[j];
    const gapEnough = (j) => {
      const atr = prep.atr[j];
      return atr > 0 && isFinite(atr) && fast[j] - slow[j] >= 0.1 * atr - 1e-12;
    };
    let crossed = i;
    if (!up(i)) {
      if (i < 2 || !up(i - 1) || gapEnough(i - 1)) return null;
      crossed = i - 1;
    }
    // Only upward crosses with both fast EMAs below EMA 200 belong to this setup.
    if (!valid(trend[crossed]) || !(fast[crossed] < trend[crossed] && slow[crossed] < trend[crossed])) return null;
    const notes = ctx.rejectionNotes;
    if (notes) {
      for (let k = notes.length - 1; k >= 0; k--) {
        if (notes[k].startsWith('Cross up rejected: EMA 50 below EMA 200')) notes.splice(k, 1);
      }
    }
    const reject = (reason) => {
      if (notes) notes.push(emaRejectionText('Recovery long', reason));
      return null;
    };
    if (crossed !== i) {
      if (!(fast[i] > slow[i] && fast[i] - slow[i] > fast[crossed] - slow[crossed]))
        return reject('gap too small and not widening');
    } else if (!gapEnough(i)) {
      return reject('gap too small');
    }

    // Require a preceding period of at least three bars below EMA 50,
    // with separation of at least 0.1 ATR before the rebound.
    let period = 0, separated = false;
    for (let j = crossed - 1; j >= Math.max(0, crossed - 20); j--) {
      if (!valid(fast[j]) || !valid(slow[j]) || !(fast[j] <= slow[j])) break;
      period++;
      if (prep.atr[j] > 0 && slow[j] - fast[j] >= 0.1 * prep.atr[j] - 1e-12) separated = true;
    }
    if (period < 3 || !separated) return reject('no preceding separated period below EMA 50');

    for (const j of new Set([crossed, i])) {
      if (!valid(trend[j]) || !valid(fast[j]) || !valid(slow[j]) ||
          !(fast[j] < trend[j] && slow[j] < trend[j])) return reject('EMA 20 or EMA 50 no longer below EMA 200');
      const atr = prep.atr[j];
      if (!(atr > 0) || !isFinite(atr)) return reject('ATR unavailable');
      if (cfg.near200Atr !== null && cfg.near200Atr !== Infinity) {
        const x = Number(cfg.near200Atr);
        if (!isFinite(x) || x < 0 ||
            trend[j] - fast[j] > x * atr + 1e-12 || trend[j] - slow[j] > x * atr + 1e-12)
          return reject('EMAs too far below EMA 200');
      }
      if (j < 5 || !valid(slow[j - 5])) return reject('EMA 50 slope unavailable');
      // Flattening allows a decline of up to 0.1 ATR over five bars.
      if (!(slow[j] - slow[j - 5] >= -0.1 * atr - 1e-12)) return reject('EMA 50 still falling');
    }
    const basePlan = dedicatedScalpPlan(ctx, 1);
    if (!basePlan) return reject('no valid stop or target');
    const entry = basePlan.entry;
    let low = Infinity;
    const lookback = cfg.stopLookbackBars > 0 ? Math.floor(cfg.stopLookbackBars) : 15;
    for (let j = Math.max(0, i - lookback + 1); j <= i; j++) {
      if (cs[j] && valid(cs[j].low)) low = Math.min(low, cs[j].low);
    }
    const buffer = cfg.stopBufferAtr != null ? cfg.stopBufferAtr : 0.1;
    const standard = entry - BOT_CONFIG.oneMinStopAtr * ctx.atr;
    const stop = Math.min(basePlan.stop, standard, low - buffer * ctx.atr);
    if (!(stop > 0) || !isFinite(stop)) return reject('no valid stop or target');
    const plan = widenRecoveryPlan(basePlan, stop);
    return { side: 1, plan, label: RECOVERY_LONG_LABEL, rule: 'recoveryLong', rsi: prep.rsi[i] };
  }

  function emaRejectionName(trigger) {
    if (trigger === RECOVERY_LONG_LABEL) return 'Recovery long';
    if (trigger === CONT_SHORT_LABEL) return 'Continuation short';
    const cfg = BOT_CONFIG.emaCrossScalp;
    if (typeof trigger === 'string' && trigger.startsWith('EMA ' + cfg.fast + '/' + cfg.slow + ' cross')) {
      return trigger.startsWith('EMA ' + cfg.fast + '/' + cfg.slow + ' cross down') ? 'Cross down' : 'Cross up';
    }
    return null;
  }

  // Derive zones from closed candles of this coin and timeframe only.
  // Invalidated or displaced zones never become active again.
  function heatZonesAt(prep, i, anyTimeframe) {
    const cfg = BOT_CONFIG.heatZones;
    if (!cfg || (prep.tf !== '1m' && !anyTimeframe) || !prep.heat || i < 0) return [];
    const limit = cfg.maxZones == null ? 5 : cfg.maxZones;
    const key = [cfg.minZ, cfg.maxAge, limit].join('|');
    let cache = prep.heatZoneCache;
    if (!cache || cache.key !== key || cache.heat !== prep.heat || cache.cs !== prep.cs) {
      cache = prep.heatZoneCache = { key, heat: prep.heat, cs: prep.cs, through: -1, zones: [] };
    }
    let zones, start;
    if (cache.through >= 0 && cache.through <= i) {
      zones = cache.zones.slice();
      start = cache.through + 1;
    } else {
      // Revisit an earlier candle without looking ahead; rebuild from the beginning
      // so capacity eviction remains deterministic.
      zones = [];
      start = 0;
    }
    for (let j = start; j <= i; j++) {
      const c = prep.cs[j];
      if (zones.length) {
        zones = zones.filter((z) => {
          if (j - z.index >= cfg.maxAge) return false;
          return z.type === 'support' ? !(c.close < z.low) : !(c.close > z.high);
        });
      }
      const h = prep.heat[j];
      if (h && h.z != null && isFinite(h.z) && h.z > cfg.minZ && cfg.maxAge > 0 && limit > 0) {
        if (c.close > c.open) {
          zones.push({ type: 'support', low: c.low, high: c.open, index: j, time: c.time, z: h.z });
        } else if (c.close < c.open) {
          zones.push({ type: 'resistance', low: c.open, high: c.high, index: j, time: c.time, z: h.z });
        }
        if (zones.length > limit) zones = zones.slice(zones.length - limit);
      }
    }
    cache.through = i;
    cache.zones = zones;
    return zones;
  }

  function heatPrice(n) {
    const d = Math.abs(n) >= 100 ? 2 : Math.abs(n) >= 1 ? 3 : 5;
    return String(Number(n.toFixed(d)));
  }

  function applyHeatZones(prep, i, atr, state) {
    const cfg = BOT_CONFIG.heatZones;
    const { side, plan, recovery } = state;
    if (!cfg || !cfg.enabled || prep.tf !== '1m' || !side || !plan || !(atr > 0)) return null;
    if (!cfg.useAsFilter && !cfg.useForStop) return null;
    const zones = heatZonesAt(prep, i);
    const price = plan.entry;
    if (cfg.useAsFilter) {
      const reach = cfg.blockDistAtr * atr;
      const block = zones.slice().reverse().find((z) => side === -1
        ? z.type === 'support' && price >= z.low && price <= z.high + reach
        : z.type === 'resistance' && price <= z.high && price >= z.low - reach);
      if (block) {
        const range = heatPrice(block.low) + '–' + heatPrice(block.high);
        return { blocked: side === -1
          ? 'Short skipped: price is at or near heat support ' + range
          : 'Long skipped: price is at or near heat resistance ' + range };
      }
    }
    if (cfg.useForStop) {
      let best = null;
      for (const z of zones) {
        let boundary;
        if (side === 1 && z.type === 'support' && price > z.low && z.high <= price) boundary = z.low;
        else if (side === -1 && z.type === 'resistance' && price < z.high && z.low >= price) boundary = z.high;
        else continue;
        const stop = boundary - side * cfg.bufferAtr * atr;
        const distance = side * (price - stop);
        if (!(stop > 0) || !(distance > 0) || distance > cfg.maxStopAtr * atr + 1e-9) continue;
        if (recovery && !(stop < plan.stop)) continue;
        if (!best || distance < best.distance || (distance === best.distance && z.index > best.zone.index)) {
          best = { zone: z, stop, distance };
        }
      }
      if (best && recovery) {
        return {
          plan: widenRecoveryPlan(plan, best.stop),
          note: 'SL at heat zone ' + heatPrice(best.stop),
        };
      }
      if (best) {
        const rr = plan.rr || Math.abs(plan.target - price) / Math.abs(price - plan.stop);
        const target = price + side * rr * best.distance;
        if (target > 0) {
          return {
            plan: Object.assign({}, plan, { stop: best.stop, target, risk: best.distance, rr }),
            note: 'SL at heat zone ' + heatPrice(best.stop),
          };
        }
      }
    }
    return null;
  }

  function describeEntry(ctx, side, cross) {
    const { prep, i, c, e20, e50, e200 } = ctx;
    let head;
    if (cross) {
      if (cross.label === 'EMA ' + BOT_CONFIG.emaCrossScalp.fast + '/' + BOT_CONFIG.emaCrossScalp.slow + ' cross' +
          (BOT_CONFIG.emaCrossScalp.requireSlowAboveTrend ? ' above ' + BOT_CONFIG.emaCrossScalp.trend : '') + ' (' + prep.tf + ')' && side === 1) {
        head = 'EMA20 crossed above EMA50';
      } else {
        head = cross.label;
      }
      if (cross.rsiTopPeak != null && isFinite(cross.rsiTopPeak)) head += ' (peak RSI ' + Number(cross.rsiTopPeak).toFixed(1) + ')';
    } else {
      const own = ctx.reasons.filter((r) => r.side === side);
      const trigger = own.find((r) => r.group === 'trigger');
      const location = own.find((r) => r.group === 'location' && r.rule !== 'heatZones');
      const picked = [trigger, location].filter(Boolean);
      if (!picked.length && own.length) picked.push(own[0]);
      head = 'Combined ' + (side === 1 ? 'long' : 'short') +
        (picked.length ? ': ' + picked.map((r) => r.text).join(' + ') : '');
    }
    const parts = [head];
    const rsi = prep.rsi[i];
    if (rsi != null && isFinite(rsi)) parts.push('RSI ' + Math.round(rsi));
    if (e200 != null && isFinite(e200)) parts.push((c.close > e200 ? 'above' : c.close < e200 ? 'below' : 'at') + ' EMA200');
    if (e20 != null && e50 != null && isFinite(e20) && isFinite(e50)) {
      parts.push('EMA20 ' + (e20 > e50 ? '>' : e20 < e50 ? '<' : '=') + ' EMA50');
    }
    return parts.join(', ');
  }

  const HEAT_BOUNCE_LABEL = 'Heat zone RSI bounce long';
  // Support zones that existed before candle j and are still active at its close,
  // using the same heat-zone definition as the 1m zones.
  function bounceSupportZones(prep, j) {
    return heatZonesAt(prep, j, true).filter((z) => z.type === 'support' && z.index < j);
  }
  // Replay the oversold episodes up to candle i. An episode starts when RSI <= rsiMax.
  // It ends when a bounce signal fires, after episodeBars, or when the previous RSI is >= resetRsi.
  // The signal candle must come after the episode start: RSI up at least risePts from the
  // episode low and a green close, after the price touched an active heat support.
  function heatBounceAt(prep, i) {
    const cfg = BOT_CONFIG.heatBounceLong;
    if (!cfg || !cfg.enabled || prep.tf !== cfg.tf || !prep.heat || i < BOT_CONFIG.warmupBars) return null;
    const cs = prep.cs, rsi = prep.rsi;
    let ep = null, found = null;
    for (let j = BOT_CONFIG.warmupBars; j <= i; j++) {
      const c = cs[j], r = rsi[j];
      if (r == null || rsi[j - 1] == null) continue;
      if (ep && (j - ep.start > cfg.episodeBars || rsi[j - 1] >= cfg.resetRsi)) ep = null;
      let fresh = false;
      if (!ep) {
        if (r <= cfg.rsiMax) { ep = { start: j, rsiLow: r, touched: [] }; fresh = true; }
        else continue;
      }
      ep.rsiLow = Math.min(ep.rsiLow, r);
      const zs = bounceSupportZones(prep, j);
      ep.touched = ep.touched.filter((z) => zs.some((a) => a.index === z.index));
      for (const z of zs) {
        if (c.low <= z.high && c.high >= z.low && c.close >= z.low && !ep.touched.some((a) => a.index === z.index)) ep.touched.push(z);
      }
      const trigger = !fresh && r - ep.rsiLow >= cfg.risePts && c.close > c.open;
      if (trigger && ep.touched.length) {
        const zone = ep.touched.slice().sort((a, b) => b.low - a.low)[0];
        found = j === i ? { zone, rsiLow: ep.rsiLow, start: ep.start } : null;
        ep = null;
      }
    }
    if (!found) return null;
    const atr = prep.atr[i];
    if (!(atr > 0) || !isFinite(atr)) return null;
    const entry = cs[i].close;
    const raw = entry - (found.zone.low - cfg.stopBufferAtr * atr);
    const dist = Math.min(cfg.stopMaxAtr * atr, Math.max(cfg.stopMinAtr * atr, raw));
    const stop = entry - dist;
    const target = prep.ema50[i];
    if (!(stop > 0) || !(dist > 0) || target == null || !(target > entry)) return null;
    const profile = BOT_CONFIG.tradeProfiles.scalp;
    const plan = { entry, stop, target, rr: (target - entry) / dist, risk: dist, profile: 'scalp', maxHoldBars: profile.maxHoldBars };
    return { side: 1, plan, label: HEAT_BOUNCE_LABEL, rule: 'heatBounceLong', rsi: rsi[i], zone: found.zone, rsiLow: found.rsiLow };
  }

  function scoreAt(prep, i, ind) {
    const cs = prep.cs;
    const c = cs[i];
    const atr = prep.atr[i] || Math.max(c.high - c.low, c.close * 0.005);
    const swings = confirmedSwings(prep.ms, i);
    const prof = profileAt(prep, i);
    const ctx = {
      prep, i, cs, c, atr, swings,
      e20: prep.ema20[i], e50: prep.ema50[i], e200: prep.ema200[i],
      stDir: prep.st && prep.st.dir ? prep.st.dir[i] : 0,
      lastHigh: [...swings].reverse().find((s) => s.kind === 'high'),
      lastLow: [...swings].reverse().find((s) => s.kind === 'low'),
      level: prep.heat && prep.heat[i] && prep.heat[i].level != null ? prep.heat[i].level : null,
      vp: prof.avp && !prof.avp.empty ? prof.avp : null,
      fp: prof.frvp && !prof.frvp.empty ? prof.frvp : null,
      groups: {}, reasons: [], doji: false, patterns: [], htf: null,
    };

    ruleEmaStack(ctx);
    ruleEma200(ctx);
    ruleEmaCross(ctx);
    ruleSupertrend(ctx);
    ruleStructure(ctx);
    ruleBos(ctx);
    // On 1m, general RSI votes are disabled; dedicated RSI rules may still use RSI.
    if (!BOT_CONFIG.rsiEntryDisabledTimeframes.includes(prep.tf)) {
      ruleRsiMomentum(ctx);
      ruleRsiDivergence(ctx);
    }
    ruleHeatBreakout(ctx);
    ruleLowVolumePullback(ctx);
    ruleClimax(ctx);
    ruleAbsorption(ctx);
    ruleFibonacci(ctx);
    ruleAvp(ctx);
    ruleFrvp(ctx);
    ruleCandlesticks(ctx);
    rulePatterns(ctx);
    ruleHigherTimeframe(ctx, ind);

    const groupNames = ['trend', 'momentum', 'volume', 'location', 'trigger'];
    let longGroups = 0, shortGroups = 0;
    const longNames = [], shortNames = [];
    for (const g of groupNames) {
      const v = ctx.groups[g] || 0;
      if (v > 0) { longGroups++; longNames.push(g); }
      else if (v < 0) { shortGroups++; shortNames.push(g); }
    }

    let side = 0;
    const blockers = [];
    const need = BOT_CONFIG.minConfirmingGroups;
    if (longGroups >= need && longGroups > shortGroups) side = 1;
    else if (shortGroups >= need && shortGroups > longGroups) side = -1;
    if (side && !((ctx.groups.trigger || 0) * side > 0) && !((ctx.groups.location || 0) * side > 0)) {
      blockers.push('No trigger candle, pattern, structure break or level reaction');
      side = 0;
    }
    if (side && ctx.doji && !ctx.patterns.length) {
      blockers.push('Doji candle: wait for confirmation');
      side = 0;
    }
    // 15m can enter against the higher timeframe; other timeframes keep this veto.
    if (side && prep.tf !== '15m' && ctx.htf.dir && ctx.htf.dir !== side) {
      blockers.push('Higher timeframe disagrees: ' + ctx.htf.label);
      side = 0;
    }
    if (side && ruleExtension(ctx, side)) {
      blockers.push(side === 1 ? 'Price is extended above EMA 20; do not chase' : 'Price is extended below EMA 20; do not chase');
      side = 0;
    }
    if (side && ruleSideways(ctx) && !ctx.patterns.some((p) => /box|Range/.test(p.name))) {
      blockers.push('Sideways EMAs: trend signals whipsaw');
      side = 0;
    }

    let plan = null;
    // If both dedicated entries occur on the same bar, the EMA crossover takes priority.
    if (prep.tf === '1m') ctx.rejectionNotes = [];
    const existingCross = ruleEmaCrossScalp(ctx, ind);
    const continuation = prep.tf === '1m' ? ruleEmaContShort(ctx) : null;
    const recovery = prep.tf === '1m' ? ruleRecoveryLong(ctx) : null;
    const cross = existingCross || continuation || recovery || ruleRsiTopShort(ctx);

    if (cross) {
      side = cross.side;
      plan = cross.plan;
      blockers.length = 0;
      ctx.reasons.unshift({ side, group: 'trigger', text: cross.label, rule: cross.rule || 'emaCrossScalp' });
    } else if (side === -1 && prep.tf === '1m' && BOT_CONFIG.oneMinShortsOnlyAfterRsiTop) {
      blockers.push(BOT_CONFIG.emaCrossScalp.enabled && BOT_CONFIG.emaCrossScalp.short
        ? '1m shorts enter only after an RSI top or a downward EMA cross'
        : '1m shorts enter only after an RSI top');
      side = 0;
    } else if (side) {
      plan = planTrade(cs, i, side, atr, swings, ctx.vp, ctx.patterns, prep.tf);
      if (!plan) { const profile = profileFor(prep.tf);
        blockers.push((prep.tf === '4h' || prep.tf === '1D') && BOT_CONFIG.swingExits && BOT_CONFIG.swingExits.enabled
          ? 'No structural stop within ' + (BOT_CONFIG.swingExits.maxTargetPct / BOT_CONFIG.swingExits.minRewardRisk * 100).toFixed(2) + '% that allows a 1:' + BOT_CONFIG.swingExits.minRewardRisk + ' target within ' + (BOT_CONFIG.swingExits.maxTargetPct * 100) + '%'
          : 'No stop or the next key level blocks a 1:' + (profile ? profile.minRewardRisk : MIN_RR) + ' target'); side = 0; }
    }

    let heatZoneStop = null;
    // 15m heat-zone RSI bounce long: only when the existing 15m logic has no entry.
    let bounce = null;
    if (!(side && plan) && prep.tf === '15m') bounce = heatBounceAt(prep, i);
    if (bounce) {
      side = 1;
      plan = bounce.plan;
      blockers.length = 0;
      ctx.reasons.unshift({ side, group: 'trigger', text: bounce.label, rule: 'heatBounceLong' });
    }
    const isRecovery = !!cross && cross.label === RECOVERY_LONG_LABEL;
    const heat = applyHeatZones(prep, i, atr, { side, plan, recovery: isRecovery });
    if (heat && heat.blocked) {
      blockers.push(heat.blocked);
      side = 0;
      plan = null;
    } else if (heat && heat.plan) {
      plan = heat.plan;
      heatZoneStop = heat.note;
      ctx.reasons.push({ side, group: 'location', text: heat.note, rule: 'heatZones' });
    }

    // Check the final target, after any heat-zone adjustment to the stop and target.
    const feeFilter = BOT_CONFIG.feeFilter;
    if (feeFilter && feeFilter.enabled && prep.tf === '1m' && side && plan) {
      const move = side * (plan.target - plan.entry) / plan.entry;
      const required = feeFilter.minMoveFeeMult * 2 * BOT_CONFIG.feeRate;
      if (!(move + 1e-12 >= required)) {
        blockers.push('Blocked: target too small vs fees');
        side = 0;
        plan = null;
        heatZoneStop = null;
        ctx.reasons = ctx.reasons.filter((r) => r.rule !== 'heatZones');
      }
    }

    // 5m only: compare the final target and stop after estimated round-trip fees.
    const fiveMinFeeFilter = BOT_CONFIG.fiveMinFeeFilter;
    if (fiveMinFeeFilter && fiveMinFeeFilter.enabled && prep.tf === '5m' && side && plan) {
      const roundTrip = 2 * BOT_CONFIG.feeRate;
      const netReward = side * (plan.target - plan.entry) / plan.entry - roundTrip;
      const netRisk = side * (plan.entry - plan.stop) / plan.entry + roundTrip;
      const netRR = netReward / netRisk;
      if (!(plan.entry > 0 && netRisk > 0 && Number.isFinite(netRR) && netRR + 1e-12 >= fiveMinFeeFilter.minNetRewardRisk)) {
        blockers.push('Blocked: net R:R after fees < ' + fiveMinFeeFilter.minNetRewardRisk.toFixed(1));
        side = 0;
        plan = null;
        heatZoneStop = null;
        ctx.reasons = ctx.reasons.filter((r) => r.rule !== 'heatZones');
      }
    }

    if (ctx.rejectionNotes && cross && !side && blockers.length) {
      const name = emaRejectionName(cross.label);
      if (name) ctx.rejectionNotes.push(emaRejectionText(name, blockers[0]));
    }

    let entryReason = side && plan ? describeEntry(ctx, side, bounce || cross) : null;
    if (bounce && entryReason) {
      entryReason = HEAT_BOUNCE_LABEL + ' (support ' + heatPrice(bounce.zone.low) + '–' + heatPrice(bounce.zone.high) +
        ', RSI low ' + Number(bounce.rsiLow).toFixed(1) + ')' + entryReason.slice(HEAT_BOUNCE_LABEL.length);
    }
    // 15m combined longs whose entry reason names buyer-dominated AVP volume are blocked at high RSI.
    if (prep.tf === '15m' && side === 1 && plan && !cross && !bounce && entryReason &&
        entryReason.startsWith('Combined long') &&
        entryReason.split(/, RSI \d/)[0].includes('AVP up-candle volume dominates') &&
        prep.rsi[i] != null && prep.rsi[i] >= 65) {
      blockers.push('Blocked: AVP volume long with RSI >= 65');
      side = 0;
      plan = null;
      entryReason = null;
      heatZoneStop = null;
      ctx.reasons = ctx.reasons.filter((r) => r.rule !== 'heatZones');
    }
    return {
      ...(entryReason ? { entryReason } : {}),
      ...(bounce ? { trigger: bounce.label, entryRsi: bounce.rsi } : {}),
      ...(ctx.rejectionNotes && ctx.rejectionNotes.length ? { rejections: ctx.rejectionNotes } : {}),
      ...(cross ? { trigger: cross.label, entryRsi: cross.rsi } : {}),
      ...(heatZoneStop ? { heatZoneStop } : {}),
      i, time: c.time, side,
      longGroups, shortGroups, longNames, shortNames,
      reasons: ctx.reasons, blockers, plan, htf: ctx.htf, atr,
      groups: { trend: ctx.groups.trend || 0, momentum: ctx.groups.momentum || 0, volume: ctx.groups.volume || 0, location: ctx.groups.location || 0, trigger: ctx.groups.trigger || 0 },
    };
  }

  function profileFor(tf) {
    for (const [id, profile] of Object.entries(BOT_CONFIG.tradeProfiles)) {
      if (profile.timeframes.includes(tf)) return Object.assign({ id }, profile);
    }
    return null;
  }

  function profileLabel(item) {
    if (!item) return '';
    const id = item.profile;
    const profile = id && BOT_CONFIG.tradeProfiles[id] ? BOT_CONFIG.tradeProfiles[id] : profileFor(item.tf);
    return profile ? profile.label : '';
  }

  function cooldownFor(tf) {
    const profile = profileFor(tf);
    return profile ? profile.cooldownBars : COOLDOWN_BARS;
  }

  function rsiExitConfig(pos) {
    // RSI exit applies only to 1m trades opened by the EMA-cross rule.
    return pos && pos.tf === '1m' && pos.trigger && pos.rsiExit === true ? BOT_CONFIG.emaCrossScalp.rsiExit : null;
  }
  function targetDisabled(pos) {
    const cfg = rsiExitConfig(pos);
    return !!cfg && cfg.useTp === false;
  }
  function isRsiExtreme(rsi, side) {
    const cfg = BOT_CONFIG.emaCrossScalp.rsiExit;
    if (!cfg || rsi == null || !isFinite(rsi)) return false;
    return side === 1 ? rsi > cfg.level : rsi < 100 - cfg.level;
  }

  // EMA-cross scalps only: exit on a pullback from the RSI peak before the extreme.
  // After a closed bar reaches the extreme, close on the first bar returning past it.
  // Shorts use mirrored levels and track the RSI trough.
  function ruleEmaCrossRsiExit(pos, bar, isClosed, rsi) {
    const cfg = rsiExitConfig(pos);
    if (!cfg || !isClosed || rsi == null || !isFinite(rsi)) return null;
    if (isRsiExtreme(rsi, pos.side)) {
      pos.rsiArmed = true;
      return null;
    }
    if (!pos.rsiArmed) {
      // Before reaching the extreme, track the best closed-bar RSI since entry.
      // Small reversals accumulate against that peak; shorts track the trough.
      const peak = pos.rsiPeak;
      if (peak == null || !isFinite(peak)) {
        pos.rsiPeak = rsi;
        return null;
      }
      const pts = cfg.pullbackPts;
      // RSI-top shorts skip only the pullback exit; oversold recovery, time, SL and TP remain.
      const shortCfg = BOT_CONFIG.emaCrossScalp;
      const downLabel = 'EMA ' + shortCfg.fast + '/' + shortCfg.slow + ' cross down (' + shortCfg.tf + ')';
      const skipPullback = pos.tf === '1m' && pos.side === -1 &&
        ((pos.trigger === 'RSI top short (1m)' && BOT_CONFIG.rsiTopShort && BOT_CONFIG.rsiTopShort.pullbackExit === false) ||
         (pos.trigger === downLabel && shortCfg.rsiExit.pullbackExit === false) ||
         pos.trigger === CONT_SHORT_LABEL);
      // Long 1m trades also skip the plain pullback exit unless it is re-enabled.
      const skipLongPullback = pos.tf === '1m' && pos.side === 1 && (cfg.pullbackExit === false || pos.trigger === RECOVERY_LONG_LABEL);
      if (!skipPullback && !skipLongPullback && pts != null && pts > 0 && pos.side * (peak - rsi) >= pts - 1e-9) {
        return { price: bar.close, reason: 'RSI pullback' };
      }
      if (pos.side * (rsi - peak) > 0) pos.rsiPeak = rsi;
      return null;
    }
    if (pos.side === 1 && rsi < cfg.level) return { price: bar.close, reason: 'RSI exit (back below ' + cfg.level + ')' };
    if (pos.side === -1 && rsi > 100 - cfg.level) return { price: bar.close, reason: 'RSI exit (back above ' + (100 - cfg.level) + ')' };
    return null;
  }

  // SL and TP take precedence within the bar; otherwise check RSI and time exits at the close.
  function managePositionBar(pos, bar, isClosed, rsi) {
    const hit = manageBar(pos, bar);
    if (hit) return hit;
    const exit = ruleEmaCrossRsiExit(pos, bar, isClosed, rsi);
    if (exit) return exit;
    if (!isClosed) return null;
    const profile = pos.profile && BOT_CONFIG.tradeProfiles[pos.profile] ? BOT_CONFIG.tradeProfiles[pos.profile] : profileFor(pos.tf);
    const maxHold = pos.maxHoldBars !== undefined ? pos.maxHoldBars : (profile ? profile.maxHoldBars : null);
    if (maxHold > 0) {
      const sec = TF_SEC[pos.tf] || 3600;
      if (bar.time >= pos.entryTime + maxHold * sec) return { price: bar.close, reason: 'Time exit' };
    }
    return null;
  }

  function profilePlan(cs, i, side, atr, swings, vp, patterns, profile) {
    const entry = cs[i].close;
    let stop = null;
    if (profile.stopMode === 'atr') {
      stop = entry - side * profile.stopAtr * atr;
    } else {
      const kind = side === 1 ? 'low' : 'high';
      const valid = swings.filter((s) => s.kind === kind && s.i >= i - profile.stopSwingLookback &&
        (side === 1 ? s.price < entry : s.price > entry));
      // Use the latest confirmed swing on the protective side of the trade.
      if (valid.length) stop = valid[valid.length - 1].price + (-side * profile.stopBufferAtr * atr);
      const pat = patterns.filter((q) => q.side === side && isFinite(q.invalid) &&
        (side === 1 ? q.invalid < entry : q.invalid > entry));
      for (const q of pat) {
        const candidate = q.invalid - side * profile.stopBufferAtr * atr;
        if (stop == null || (side === 1 ? candidate < stop : candidate > stop)) stop = candidate;
      }
      if (stop != null && Math.abs(entry - stop) < profile.stopMinAtr * atr) {
        stop = entry - side * profile.stopMinAtr * atr;
      }
      if (stop == null) stop = entry - side * profile.stopAtr * atr;
      // Do not move a structural stop inside the structure just to make it smaller.
      if (Math.abs(entry - stop) > profile.stopMaxAtr * atr) return null;
    }
    if (!(stop > 0)) return null;
    const swingCfg = profile.swingExits;
    if (swingCfg) {
      let allowed = swingCfg.maxStopPct > 0 ? entry * swingCfg.maxStopPct : Infinity;
      if (swingCfg.maxTargetPct > 0 && swingCfg.fitTarget !== false) {
        allowed = Math.min(allowed, entry * swingCfg.maxTargetPct / swingCfg.minRewardRisk);
      }
      if (Math.abs(entry - stop) > allowed + 1e-12) {
        if (swingCfg.stopMode === 'skip') return null;
        if (swingCfg.stopMode === 'hard') {
          stop = entry - side * allowed;
        } else {
          // Use the widest closer structure: another confirmed swing or a recent candle extreme.
          const candidates = swings.filter((sw) => sw.kind === (side === 1 ? 'low' : 'high') &&
            sw.i >= i - profile.stopSwingLookback).map((sw) => sw.price - side * profile.stopBufferAtr * atr);
          for (const n of [2, 3, 5, 10, 20]) {
            const bars = cs.slice(Math.max(0, i - n + 1), i + 1);
            const extreme = side === 1 ? Math.min(...bars.map((b) => b.low)) : Math.max(...bars.map((b) => b.high));
            candidates.push(extreme - side * profile.stopBufferAtr * atr);
          }
          stop = null;
          for (const candidate of candidates) {
            const dist = side * (entry - candidate);
            if (!(candidate > 0) || dist < profile.stopMinAtr * atr - 1e-12 || dist > allowed + 1e-12) continue;
            if (stop == null || dist > side * (entry - stop)) stop = candidate;
          }
          if (stop == null && swingCfg.capFallback) stop = entry - side * allowed;
          if (stop == null) {
            if (!swingCfg.atrFallback || atr > allowed + 1e-12 || !(entry - side * atr > 0)) return null;
            stop = entry - side * atr;
          }
        }
      }
    }
    if (!(stop > 0)) return null;
    const risk = Math.abs(entry - stop);
    if (!(risk > 0)) return null;

    const levels = [];
    const add = (lv) => {
      if (isFinite(lv) && (side === 1 ? lv > entry : lv < entry)) levels.push(lv);
    };
    for (const sw of swings) {
      if (profile.id === 'swing' && sw.i < i - profile.levelLookbackBars) continue;
      if ((side === 1 && sw.kind === 'high') || (side === -1 && sw.kind === 'low')) add(sw.price);
    }
    if (vp) for (const lv of [vp.poc, vp.vah, vp.val]) add(lv);
    levels.sort((a, b) => side === 1 ? a - b : b - a);

    let target = entry + side * profile.minRewardRisk * risk;
    const recent = levels.filter((lv) => Math.abs(lv - entry) > risk * 0.15);
    if (profile.id === 'swing') {
      // A swing aims for the first major level that offers the full reward.
      // Very small nearby fluctuations are ignored, but an opposing volume-profile
      // edge immediately ahead still blocks the trade only if no larger target exists.
      const major = recent.find((lv) => Math.abs(lv - entry) / risk + 1e-9 >= profile.minRewardRisk);
      if (major != null) target = major;
    } else if (recent.length) {
      // Scalp: nearest level that meets the minimum; skip if the nearest level is too close.
      const nearest = recent[0];
      const nearestRR = Math.abs(nearest - entry) / risk;
      if (nearestRR + 1e-9 < profile.minRewardRisk) {
        if (profile.nearbyTargetMinRR && nearestRR + 1e-9 >= profile.nearbyTargetMinRR) {
          return { entry, stop, target: nearest, rr: nearestRR, risk, profile: profile.id, maxHoldBars: profile.maxHoldBars };
        }
        return null;
      }
      target = nearest;
    }
    let minRR = profile.minRewardRisk;
    if (swingCfg && swingCfg.maxTargetPct > 0) {
      minRR = swingCfg.minRewardRisk;
      const cap = entry + side * entry * swingCfg.maxTargetPct;
      const nearest = swingCfg.levelMode === 'minimum'
        ? recent.find((lv) => side * (lv - entry) / risk + 1e-9 >= minRR)
        : recent[0];
      target = nearest != null && side * (cap - nearest) > 0 ? nearest : cap;
    }
    if (swingCfg && !(target > 0)) return null;
    const rr = Math.abs(target - entry) / risk;
    if (rr + 1e-9 < minRR) return null;
    const result = { entry, stop, target, rr, risk, profile: profile.id, maxHoldBars: profile.maxHoldBars };
    if (swingCfg && swingCfg.partial) {
      const reward = Math.abs(target - entry);
      result.partialTarget = entry + side * (swingCfg.partial === '1r' ? Math.min(risk, reward / 2) : reward / 2);
    }
    return result;
  }

  function planTrade(cs, i, side, atr, swings, vp, patterns, tf) {
    const profile = tf ? profileFor(tf) : null;
    if (profile && (tf === '4h' || tf === '1D') && BOT_CONFIG.swingExits && BOT_CONFIG.swingExits.enabled) {
      profile.swingExits = BOT_CONFIG.swingExits;
    }
    if (profile && tf === '15m') profile.nearbyTargetMinRR = 1.35;
    if (profile) {
      const plan = profilePlan(cs, i, side, atr, swings, vp, patterns, profile);
      // Preserve existing entries and targets; only limit the stop of new swing trades.
      const clamp = profile.swingExits && profile.swingExits.clampStopPct;
      if (plan && clamp > 0 && plan.risk > plan.entry * clamp + 1e-12) {
        plan.stop = plan.entry - side * plan.entry * clamp;
        plan.risk = Math.abs(plan.entry - plan.stop);
        plan.rr = Math.abs(plan.target - plan.entry) / plan.risk;
      }
      return plan;
    }
    const entry = cs[i].close;
    const buf = atr * BOT_CONFIG.stopBufferAtr;
    let stop = null;
    if (side === 1) {
      const lows = swings.filter((s) => s.kind === 'low' && s.i >= i - BOT_CONFIG.stopSwingLookback);
      const structural = lows.length ? Math.min(...lows.map((s) => s.price)) : null;
      const pat = patterns.filter((p) => p.side === 1 && isFinite(p.invalid)).map((p) => p.invalid);
      const level = pat.length ? Math.min(...pat, structural == null ? Infinity : structural) : structural;
      if (level != null && isFinite(level) && level < entry) stop = level - buf;
      if (stop == null || entry - stop < BOT_CONFIG.stopMinAtr * atr) stop = entry - BOT_CONFIG.stopAtr * atr;
      if (entry - stop > BOT_CONFIG.stopMaxAtr * atr) stop = entry - BOT_CONFIG.stopFallbackAtr * atr;
    } else {
      const highs = swings.filter((s) => s.kind === 'high' && s.i >= i - BOT_CONFIG.stopSwingLookback);
      const structural = highs.length ? Math.max(...highs.map((s) => s.price)) : null;
      const pat = patterns.filter((p) => p.side === -1 && isFinite(p.invalid)).map((p) => p.invalid);
      const level = pat.length ? Math.max(...pat, structural == null ? -Infinity : structural) : structural;
      if (level != null && isFinite(level) && level > entry) stop = level + buf;
      if (stop == null || stop - entry < BOT_CONFIG.stopMinAtr * atr) stop = entry + BOT_CONFIG.stopAtr * atr;
      if (stop - entry > BOT_CONFIG.stopMaxAtr * atr) stop = entry + BOT_CONFIG.stopFallbackAtr * atr;
    }
    const risk = Math.abs(entry - stop);
    if (!(risk > 0)) return null;
    let target = side === 1 ? entry + MIN_RR * risk : entry - MIN_RR * risk;
    const levels = [];
    for (const s of swings) {
      if (side === 1 && s.kind === 'high' && s.price > entry) levels.push(s.price);
      if (side === -1 && s.kind === 'low' && s.price < entry) levels.push(s.price);
    }
    if (vp) {
      for (const lv of [vp.poc, vp.vah, vp.val]) {
        if (side === 1 && lv > entry) levels.push(lv);
        if (side === -1 && lv < entry) levels.push(lv);
      }
    }
    levels.sort((a, b) => side === 1 ? a - b : b - a);
    const next = levels.find((lv) => side === 1 ? lv > entry + risk * 0.15 : lv < entry - risk * 0.15);
    if (next != null) {
      const rr = Math.abs(next - entry) / risk;
      if (rr < MIN_RR) return null;
      if (rr >= MIN_RR) target = next;
    }
    const rr = Math.abs(target - entry) / risk;
    if (rr + 1e-9 < MIN_RR) return null;
    return { entry, stop, target, rr, risk };
  }

  function sizePosition(equity, entry, stop, tf) {
    const profile = tf ? profileFor(tf) : null;
    const riskCash = equity * (profile ? profile.riskFraction : RISK_FRAC);
    const perUnit = Math.abs(entry - stop) + entry * FEE_RATE + stop * FEE_RATE;
    if (!(perUnit > 0) || !(equity > 0)) return { qty: 0, riskCash, notional: 0 };
    let qty = riskCash / perUnit;
    const maxNotional = equity * (tf === '1m' ? BOT_CONFIG.oneMinMaxLeverage : LEVERAGE);
    if (!(maxNotional > 0) || !isFinite(maxNotional)) return { qty: 0, riskCash, notional: 0 };
    if (qty * entry > maxNotional) qty = maxNotional / entry;
    return { qty, riskCash, notional: qty * entry, perUnit };
  }

  function tradePnl(side, entry, exit, qty) {
    const gross = side * (exit - entry) * qty;
    const fees = FEE_RATE * qty * entry + FEE_RATE * qty * exit;
    return { gross, fees, net: gross - fees };
  }

  // Close half of a swing position once and move the remaining stop to breakeven.
  function takePartial(account, pos, bar) {
    if (!pos.partialTarget || pos.partialTaken || (pos.tf !== '4h' && pos.tf !== '1D')) return false;
    const side = pos.side;
    const reached = side === 1 ? bar.high >= pos.partialTarget : bar.low <= pos.partialTarget;
    if (!reached) return false;
    const stopHit = side === 1 ? bar.low <= pos.stop : bar.high >= pos.stop;
    const gapPartial = side === 1 ? bar.open >= pos.partialTarget : bar.open <= pos.partialTarget;
    if (stopHit && !gapPartial) return false;
    // A target gap means the whole position already filled at the open.
    const gapTarget = side === 1 ? bar.open >= pos.target : bar.open <= pos.target;
    if (gapTarget) return false;
    const price = gapPartial ? bar.open : pos.partialTarget;
    const qty = pos.qty / 2;
    const pnl = tradePnl(side, pos.entry, price, qty);
    account.balance += pnl.net;
    pos.partialTaken = { price, qty, initialQty: pos.qty, initialStop: pos.stop, time: bar.time,
      pnl: pnl.net, fees: pnl.fees, gross: pnl.gross };
    pos.qty -= qty;
    pos.stop = pos.entry;
    return true;
  }

  function partialRemainder(pos, bar) {
    const p = pos.partialTaken.price;
    const side = pos.side;
    // On the partial candle, a close through breakeven stops the remainder;
    // otherwise the intrabar extremes before the partial are not reused.
    if (side * (bar.close - pos.stop) <= 0) {
      return { time: bar.time, open: p, high: Math.max(p, pos.stop), low: Math.min(p, pos.stop), close: bar.close };
    }
    const targetHit = side === 1 ? bar.high >= pos.target : bar.low <= pos.target;
    const end = targetHit ? pos.target : p;
    return { time: bar.time, open: p, high: Math.max(p, end), low: Math.min(p, end), close: bar.close };
  }

  function manageBar(pos, bar) {
    // Keep the planned target stored, but ignore it when disabled for crossover scalps.
    if (targetDisabled(pos)) pos = Object.assign({}, pos, { target: pos.side === 1 ? Infinity : -Infinity });
    // Conservative: if both stop and target trade in the same candle, the stop fills first.
    // A gap through the stop or target fills at the open.
    if (pos.side === 1) {
      if (bar.open <= pos.stop) return { price: bar.open, reason: 'Stop (gap)' };
      if (bar.open >= pos.target) return { price: bar.open, reason: 'Target (gap)' };
      if (bar.low <= pos.stop) return { price: pos.stop, reason: 'Stop' };
      if (bar.high >= pos.target) return { price: pos.target, reason: 'Target' };
    } else {
      if (bar.open >= pos.stop) return { price: bar.open, reason: 'Stop (gap)' };
      if (bar.open <= pos.target) return { price: bar.open, reason: 'Target (gap)' };
      if (bar.high >= pos.stop) return { price: pos.stop, reason: 'Stop' };
      if (bar.low <= pos.target) return { price: pos.target, reason: 'Target' };
    }
    return null;
  }

  function positionBoxInfo(p) {
    const hasTarget = !targetDisabled(p) && p.target != null && Number.isFinite(p.target) && p.target > 0;
    const pct = (price) => {
      const v = p.side * (price - p.entry) / p.entry * 100;
      const rounded = Math.abs(v) < 0.005 ? 0 : v;
      return (rounded > 0 ? '+' : '') + rounded.toFixed(2) + '%';
    };
    const originalStop = p.partialTaken && Number.isFinite(p.partialTaken.initialStop) ? p.partialTaken.initialStop : p.stop;
    const risk = Math.abs(p.entry - originalStop);
    return {
      entry: p.entry, stop: p.stop, target: hasTarget ? p.target : null,
      tpPct: hasTarget ? pct(p.target) : null,
      slPct: pct(p.stop),
      rr: hasTarget && risk > 0 ? '1:' + (Math.abs(p.target - p.entry) / risk).toFixed(2) : '—'
    };
  }

  function closePosition(account, key, pos, price, time, reason) {
    const pnl = tradePnl(pos.side, pos.entry, price, pos.qty);
    if (pos.partialTaken) {
      pnl.net += pos.partialTaken.pnl;
      pnl.fees += pos.partialTaken.fees;
      pnl.gross += pos.partialTaken.gross;
      account.balance -= pos.partialTaken.pnl; // already credited; the full trade net is added below
    }
    account.balance += pnl.net;
    const trade = {
      coin: pos.coin, tf: pos.tf, side: pos.side,
      entry: pos.entry, exit: price, sl: pos.stop, tp: pos.target,
      qty: pos.partialTaken ? pos.partialTaken.initialQty : pos.qty, entryTime: pos.entryTime, exitTime: time,
      pnl: pnl.net, fees: pnl.fees, gross: pnl.gross,
      reason: pos.reason, exitReason: pos.partialTaken && /^Stop/.test(reason) ? 'Breakeven after partial' : reason,
    };
    if (pos.profile || profileFor(pos.tf)) trade.profile = pos.profile || profileFor(pos.tf).id;
    if (targetDisabled(pos)) trade.tp = null;
    if (pos.trigger) trade.trigger = pos.trigger;
    if (pos.partialTaken) trade.partialTaken = pos.partialTaken;
    account.trades.push(trade);
    delete account.positions[key];
    account.cooldown[key] = time;
    if (pos.trigger === RECOVERY_LONG_LABEL && pos.tf === '1m') {
      recordRecoveryResult(account, pos.coin, pnl.net, time);
    }
    return trade;
  }

  function recordRecoveryResult(account, coin, net, time) {
    const cfg = BOT_CONFIG.recoveryLong || {};
    const bars = cfg.lossCooldownBars == null ? 20 : cfg.lossCooldownBars;
    if (net < 0 && bars > 0) {
      if (!account.recoveryCooldown) account.recoveryCooldown = {};
      // Start at the end of the exit minute so the pause lasts at least the full period.
      account.recoveryCooldown[coin] = (Math.floor(time / 60) + 1 + bars) * 60;
    }
  }

  function recoveryCooldownBlock(account, coin, signal) {
    if (!signal || signal.trigger !== RECOVERY_LONG_LABEL || !account.recoveryCooldown) return null;
    const cfg = BOT_CONFIG.recoveryLong || {};
    if (cfg.lossCooldownBars === 0) return null;
    const until = account.recoveryCooldown[coin];
    const entryTime = signal.time + 60;
    if (!(until > entryTime)) return null;
    return 'Recovery long cooldown: ' + Math.ceil((until - entryTime) / 60) + 'm left';
  }

  function openPosition(account, coin, tf, signal) {
    const key = coin + '|' + tf;
    if (account.positions[key]) return null;
    if (recoveryCooldownBlock(account, coin, signal)) return null;
    const sized = sizePosition(account.balance, signal.plan.entry, signal.plan.stop, tf);
    if (!(sized.qty > 0)) return null;
    const pos = {
      coin, tf, side: signal.side,
      entry: signal.plan.entry, stop: signal.plan.stop, target: signal.plan.target,
      qty: sized.qty, entryTime: signal.time, entryIndex: signal.i,
      reason: signal.entryReason || signal.trigger ||
        (signal.reasons || []).filter((r) => r.side === signal.side).map((r) => r.text).slice(0, 6).join(', '),
      rr: signal.plan.rr,
    };
    if ((tf === '4h' || tf === '1D') && signal.plan.partialTarget > 0) pos.partialTarget = signal.plan.partialTarget;
    const profile = profileFor(tf);
    if (profile) { pos.profile = profile.id; pos.maxHoldBars = profile.maxHoldBars; }
    if (signal.trigger) {
      pos.trigger = signal.trigger;
      pos.reason = signal.entryReason || signal.trigger;
      pos.profile = 'scalp';
      pos.maxHoldBars = signal.plan.maxHoldBars;
      pos.rsiExit = tf === '1m';
      pos.rsiArmed = pos.rsiExit && isRsiExtreme(signal.entryRsi, signal.side);
      if (pos.rsiExit && signal.entryRsi != null && isFinite(signal.entryRsi)) pos.rsiPeak = signal.entryRsi;
    }
    if (tf === '1m' && signal.heatZoneStop) {
      pos.reason = [pos.reason, signal.heatZoneStop].filter(Boolean).join(', ');
    }
    account.positions[key] = pos;
    return pos;
  }

  // Live portfolio limits. Backtests remain independent and only simulate one market.
  function portfolioUsage(account, marks) {
    const positions = Object.values(account.positions || {});
    let committed = 0, current = 0, unreal = 0;
    for (const pos of positions) {
      committed += Math.abs(pos.qty * pos.entry);
      const mark = marks && marks[pos.coin + '|' + pos.tf];
      const price = mark > 0 ? mark : pos.entry;
      current += Math.abs(pos.qty * price);
      if (mark > 0) unreal += tradePnl(pos.side, pos.entry, price, pos.qty).net;
    }
    const equity = Math.max(0, Math.min(account.balance, account.balance + unreal));
    return { count: positions.length, notional: Math.max(committed, current), limit: equity * LEVERAGE };
  }

  function openPositionLimit(account) {
    const saved = account && account.maxOpenTotal;
    if (Number.isInteger(saved) && saved > 0 && saved !== 6) return saved;
    return BOT_CONFIG.maxOpenTotal;
  }

  function portfolioBlock(account, coin, tf, signal, marks) {
    if (account.positions[coin + '|' + tf]) return 'Position already open';
    const positions = Object.values(account.positions || {});
    if (positions.filter((p) => p.coin === coin).length >= BOT_CONFIG.maxOpenPerCoin) return 'Coin position limit reached';
    if (positions.length >= openPositionLimit(account)) return 'Maximum open positions reached';
    if (signal && signal.plan) {
      const sized = sizePosition(account.balance, signal.plan.entry, signal.plan.stop, tf);
      const usage = portfolioUsage(account, marks);
      if (usage.notional + sized.notional > usage.limit + 1e-8) return 'Total ' + LEVERAGE + 'x leverage limit reached';
    }
    return null;
  }

  function emptyAccount() {
    return {
      version: 2,
      running: false,
      balance: START_BALANCE,
      trades: [],
      positions: {},
      cooldown: {},
      seen: {},
      lastSignal: null,
    };
  }

  function backtest(cs, tf, ind, nowSec) {
    const nClosed = closedCount(cs, tf, nowSec == null ? Infinity : nowSec);
    const closed = cs.slice(0, nClosed);
    const account = emptyAccount();
    const signals = [];
    if (closed.length < BOT_CONFIG.warmupBars + 10) {
      return { account, signals, bars: closed.length, note: 'Not enough closed candles' };
    }
    const prep = prepare(closed, tf, ind);
    const key = 'BT|' + tf;
    let lastExit = -999;
    for (let i = BOT_CONFIG.warmupBars; i < closed.length; i++) {
      const pos = account.positions[key];
      if (pos && i > pos.entryIndex) {
        const managedBar = takePartial(account, pos, closed[i]) ? partialRemainder(pos, closed[i]) : closed[i];
        const hit = managePositionBar(pos, managedBar, true, prep.rsi[i]);
        if (hit) {
          closePosition(account, key, pos, hit.price, closed[i].time, hit.reason);
          lastExit = i;
        }
      }
      const sig = scoreAt(prep, i, ind);
      const recoveryBlock = recoveryCooldownBlock(account, 'BT', sig);
      if (recoveryBlock) {
        sig.side = 0;
        sig.blockers.push(recoveryBlock);
        sig.rejections = [recoveryBlock].concat(sig.rejections || []);
      }
      if (i === closed.length - 1 || sig.side) signals.push(sig);
      if (!account.positions[key] && sig.side && i - lastExit >= cooldownFor(tf) && i < closed.length - 1) {
        const opened = openPosition(account, 'BT', tf, sig);
        if (opened) opened.entryIndex = i;
      } else if (!account.positions[key] && sig.side && i === closed.length - 1 && i - lastExit >= cooldownFor(tf)) {
        const opened = openPosition(account, 'BT', tf, sig);
        if (opened) opened.entryIndex = i;
      }
    }
    const last = closed[closed.length - 1];
    const open = account.positions[key] || null;
    return {
      account,
      open,
      lastSignal: scoreAt(prep, closed.length - 1, ind),
      bars: closed.length,
      from: closed[0].time,
      to: last.time,
      mark: last.close,
    };
  }

  function summarize(account, marks) {
    const trades = account.trades || [];
    const wins = trades.filter((t) => t.pnl > 0).length;
    let unreal = 0;
    const positions = Object.values(account.positions || {});
    for (const p of positions) {
      const mark = marks && marks[p.coin + '|' + p.tf];
      if (mark == null) continue;
      unreal += tradePnl(p.side, p.entry, mark, p.qty).net;
    }
    return {
      balance: account.balance,
      equity: account.balance + unreal,
      pnl: account.balance + unreal - START_BALANCE,
      realized: account.balance - START_BALANCE,
      trades: trades.length,
      wins,
      winRate: trades.length ? wins / trades.length : null,
      open: positions.length,
    };
  }

  // Apply closed candles to one market. Existing positions are always managed;
  // new entries are allowed only for candles that closed after scanning began.
  function processLiveFeed(account, coin, tf, cs, ind, opts) {
    const key = coin + '|' + tf;
    const sec = TF_SEC[tf] || 3600;
    const n = closedCount(cs, tf, opts.now);
    let changed = false, signal = null, prep = null, liveRsi = null;
    const seen = account.seen[key];
    const evaluate = (i) => {
      if (!prep) prep = prepare(cs.slice(0, n), tf, ind);
      return scoreAt(prep, i, ind);
    };
    for (let i = 0; i < cs.length; i++) {
      const bar = cs[i];
      const pos = account.positions[key];
      if (pos && bar.time > pos.entryTime && (pos.checkedThrough == null || bar.time > pos.checkedThrough)) {
        const armedBefore = pos.rsiArmed;
        const peakBefore = pos.rsiPeak;
        if (pos.trigger && i < n && !liveRsi) liveRsi = ind.rsiCalc(cs.slice(0, n).map((c) => c.close), 14);
        // Recover the peak for crossover positions saved before pullback tracking existed.
        if (i < n && rsiExitConfig(pos) && pos.rsiPeak == null) {
          for (let j = 0; j < i; j++) {
            if (cs[j].time < pos.entryTime || liveRsi[j] == null || !isFinite(liveRsi[j])) continue;
            if (pos.rsiPeak == null || pos.side * (liveRsi[j] - pos.rsiPeak) > 0) pos.rsiPeak = liveRsi[j];
          }
        }
        if (takePartial(account, pos, bar)) changed = true;
        const managedBar = pos.partialTaken && pos.partialTaken.time === bar.time ? partialRemainder(pos, bar) : bar;
        const hit = managePositionBar(pos, managedBar, i < n, liveRsi && i < n ? liveRsi[i] : null);
        if (pos.rsiArmed !== armedBefore || pos.rsiPeak !== peakBefore) changed = true;
        if (hit) {
          closePosition(account, key, pos, hit.price, bar.time, hit.reason);
          changed = true;
          if (opts.dailyCheck) opts.dailyCheck();
        } else if (i < n) {
          pos.checkedThrough = bar.time;
        }
      }
      if (i >= n) break;
      if (!liveEntriesEnabled(tf)) continue;
      if (!opts.allowEntries || !account.running || opts.baseline == null) continue;
      if (bar.time <= opts.baseline || (seen != null && bar.time <= seen)) continue;
      if (i >= BOT_CONFIG.warmupBars) {
        const last = account.cooldown[key];
        const cooling = !!last && bar.time - last < cooldownFor(tf) * sec;
        const occupied = !!account.positions[key];
        if (!occupied && !cooling || i === n - 1) {
          signal = evaluate(i);
          let executionBlock = null;
          const recoveryBlock = recoveryCooldownBlock(account, coin, signal);
          if (recoveryBlock) executionBlock = recoveryBlock;
          else if (occupied) executionBlock = 'Position already open';
          else if (cooling) executionBlock = 'Cooldown after an exit';
          else if (signal.side && signal.plan) {
            if (opts.dailyCheck) opts.dailyCheck();
            executionBlock = portfolioBlock(account, coin, tf, signal, opts.marks && typeof opts.marks === 'function' ? opts.marks() : opts.marks);
            if (!executionBlock) openPosition(account, coin, tf, signal);
          }
          if (executionBlock) {
            signal.blockers.push(executionBlock);
            const name = tf === '1m' && signal.side ? emaRejectionName(signal.trigger) : null;
            if (name) {
              const note = executionBlock === signal.recoveryCooldownBlock || executionBlock.startsWith('Recovery long cooldown:')
                ? executionBlock : emaRejectionText(name, executionBlock);
              signal.rejections = (signal.rejections || []).concat(note);
            }
          }
        }
      }
      account.seen[key] = bar.time;
      changed = true;
    }
    if (liveEntriesEnabled(tf) && !signal && opts.display && n - 1 >= BOT_CONFIG.warmupBars) {
      signal = evaluate(n - 1);
      const block = recoveryCooldownBlock(account, coin, signal);
      if (block) {
        signal.blockers.push(block);
        signal.rejections = [block].concat(signal.rejections || []);
      }
    }
    return { changed, signal };
  }

  // Check every timeframe of this coin against one live price.
  function processLivePrice(account, coin, price, timeSec) {
    let changed = false;
    for (const key of Object.keys(account.positions)) {
      const pos = account.positions[key];
      if (pos.coin !== coin) continue;
      const sec = TF_SEC[pos.tf] || 3600;
      if (timeSec < pos.entryTime + sec) continue;
      if (takePartial(account, pos, { time: Math.floor(timeSec / sec) * sec, open: price, high: price, low: price, close: price })) changed = true;
      const hit = manageBar(pos, { open: price, high: price, low: price, close: price });
      if (!hit) continue;
      const isStop = pos.side === 1 ? price <= pos.stop : price >= pos.stop;
      const exit = price;
      const reason = isStop ? 'Stop' : 'Target';
      const trade = closePosition(account, key, pos, exit, Math.floor(timeSec / sec) * sec, reason);
      trade.exitTime = Math.floor(timeSec);
      changed = true;
    }
    return changed;
  }

  // Live paper account only. A trigger closes losing positions and re-arms from the resulting equity.
  const DAILY_LOSS_LIMIT = 0.05;
  const nyDayFormat = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'
  });
  let dayCacheMs = null, dayCacheValue = '';
  function newYorkDay(ms) {
    const minute = Math.floor(ms / 60000);
    if (minute === dayCacheMs) return dayCacheValue;
    const parts = {};
    for (const part of nyDayFormat.formatToParts(new Date(ms))) parts[part.type] = part.value;
    dayCacheMs = minute;
    dayCacheValue = parts.year + '-' + parts.month + '-' + parts.day;
    return dayCacheValue;
  }

  function checkDailyLoss(account, marks, ms) {
    const positions = Object.entries(account.positions || {});
    // Never set a baseline or value the account while an open position has no price.
    for (const [key] of positions) {
      const mark = marks && marks[key];
      if (!(mark > 0) || !isFinite(mark)) return { changed: false, triggered: false };
    }
    const day = newYorkDay(ms);
    const equity = summarize(account, marks).equity;
    let d = account.dailyLoss;
    if (!d || d.day !== day) {
      account.dailyLoss = { day, startEquity: equity, referenceEquity: equity, hits: 0, lastHit: null };
      return { changed: true, triggered: false };
    }
    if (!(d.referenceEquity > 0) || equity > d.referenceEquity * (1 - DAILY_LOSS_LIMIT) + 1e-9) {
      return { changed: false, triggered: false };
    }
    const now = Math.floor(ms / 1000);
    let closed = 0, kept = 0;
    for (const [key, pos] of positions) {
      const price = marks[key];
      const openNet = tradePnl(pos.side, pos.entry, price, pos.qty).net;
      if (openNet < 0) {
        const sec = TF_SEC[pos.tf] || 3600;
        const trade = closePosition(account, key, pos, price, Math.floor(now / sec) * sec, 'Daily loss limit');
        trade.exitTime = now;
        closed++;
      } else {
        kept++;
      }
    }
    const after = summarize(account, marks).equity;
    d.hits = (d.hits || 0) + 1;
    d.lastHit = { time: now, sequence: d.hits, closed, kept, previousReference: d.referenceEquity, referenceEquity: after };
    d.referenceEquity = after;
    return { changed: true, triggered: true };
  }

  // Preserve accounts saved by the single-chart and single-timeframe versions.
  function migrateAccount(s) {
    const a = emptyAccount();
    if (!s || typeof s !== 'object') return a;
    a.running = !!s.running;
    a.balance = s.balance != null && isFinite(s.balance) ? +s.balance : START_BALANCE;
    a.trades = Array.isArray(s.trades) ? s.trades : [];
    const positions = Array.isArray(s.positions) ? Object.entries(s.positions) :
      (s.positions && typeof s.positions === 'object' ? Object.entries(s.positions) : []);
    for (const [key, pos] of positions) {
      if (!pos || typeof pos !== 'object') continue;
      const canonical = pos.coin && pos.tf ? pos.coin + '|' + pos.tf : key;
      a.positions[canonical] = pos;
    }
    a.cooldown = s.cooldown && typeof s.cooldown === 'object' && !Array.isArray(s.cooldown) ? s.cooldown : {};
    if (s.recoveryCooldown && typeof s.recoveryCooldown === 'object' && !Array.isArray(s.recoveryCooldown)) {
      for (const [coin, until] of Object.entries(s.recoveryCooldown)) {
        if (Number.isFinite(until)) {
          if (!a.recoveryCooldown) a.recoveryCooldown = {};
          a.recoveryCooldown[coin] = until;
        }
      }
    }
    a.seen = s.seen && typeof s.seen === 'object' && !Array.isArray(s.seen) ? s.seen : {};
    const savedLimit = s.maxOpenTotal != null ? +s.maxOpenTotal : null;
    a.maxOpenTotal = savedLimit != null && Number.isInteger(savedLimit) && savedLimit > 0 && savedLimit !== 6
      ? savedLimit : BOT_CONFIG.maxOpenTotal;
    a.lastSignal = s.lastSignal || null;
    const dl = s.dailyLoss;
    if (dl && typeof dl === 'object' && typeof dl.day === 'string' &&
        Number.isFinite(dl.startEquity) && Number.isFinite(dl.referenceEquity)) {
      a.dailyLoss = {
        day: dl.day, startEquity: dl.startEquity, referenceEquity: dl.referenceEquity,
        hits: Number.isFinite(dl.hits) ? dl.hits : 0,
        lastHit: dl.lastHit && typeof dl.lastHit === 'object' ? dl.lastHit : null,
      };
    }
    if (s.version !== 2) a.migratedFrom = s.version || 1;
    else if (s.migratedFrom) a.migratedFrom = s.migratedFrom;
    return a;
  }

  const Engine = { liveEntriesEnabled, positionBoxInfo, openPositionLimit, ruleRecoveryLong, recoveryCooldownBlock, recordRecoveryResult, emaRejectionName, ruleEmaContShort,
    checkDailyLoss, newYorkDay, DAILY_LOSS_LIMIT, BOT_CONFIG, START_BALANCE, LEVERAGE, RISK_FRAC, FEE_RATE, MIN_RR, COOLDOWN_BARS, STORE_KEY,
    atrSeries, closedCount, aggregateHigher, candleSignals, detectPatterns,
    prepare, scoreAt, heatZonesAt, planTrade, sizePosition, tradePnl, manageBar,
    closePosition, openPosition, emptyAccount, backtest, summarize, confirmedSwings, processLiveFeed, processLivePrice, portfolioBlock, portfolioUsage, migrateAccount, profileFor, profileLabel, managePositionBar, ruleEmaCrossScalp, ruleRsiTopShort, targetDisabled,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Engine;
  root.PaperBotEngine = Engine;
})(typeof window !== 'undefined' ? window : globalThis);

(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  const E = window.PaperBotEngine;
  const btn = document.getElementById('paperbot-btn');
  if (!E || !btn) return;

  const panel = document.createElement('section');
  panel.id = 'paperbot';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Paper Bot');
  panel.innerHTML =
    '<div class="pb-head"><strong>Paper Bot</strong><span class="pb-mkt" id="pb-mkt"></span><span class="grow"></span>' +
    '<button type="button" class="pb" id="pb-collapse" aria-expanded="true" title="Collapse or expand the panel">Hide</button>' +
    '<button type="button" class="pb" id="pb-close" title="Close the panel">Close</button></div>' +
    '<div class="pb-body">' +
    '<p class="pb-note">Simulation only. No exchange account, keys or real orders. The bot only runs while this page is open, and it scans your selected coins on 1m, 5m, 15m, 1h and 4h. 1D: chart only (no trades).</p>' +
    '<div id="pb-status" class="pb-status" aria-live="polite" hidden></div>' +
    '<div id="pb-daily-banner" class="pb-daily-banner" role="status" hidden></div>' +
    '<div class="pb-actions">' +
    '<button type="button" class="pb primary" id="pb-start">Start</button>' +
    '<button type="button" class="pb" id="pb-stop">Stop</button>' +
    '<button type="button" class="pb" id="pb-backtest" title="Backtest only the coin and timeframe of the highlighted chart">Backtest active chart</button>' +
    '<button type="button" class="pb danger" id="pb-reset">Reset</button>' +
    '</div>' +
    '<div class="pb-confirm" id="pb-confirm" hidden>Reset the paper account to 1000 and clear its trade history? Backtest results are not affected.' +
    '<div class="pb-actions" style="margin:6px 0 0"><button type="button" class="pb danger" id="pb-reset-yes">Reset account</button><button type="button" class="pb" id="pb-reset-no">Cancel</button></div></div>' +
    '<div class="pb-tabs" role="tablist"><button type="button" class="pb" id="pb-tab-live" aria-pressed="true">Live paper</button><button type="button" class="pb" id="pb-tab-bt" aria-pressed="false">Backtest (active chart)</button></div>' +
    '<div id="pb-content"></div></div>';
  document.body.appendChild(panel);

  const $ = (id) => document.getElementById(id);
  let account = load();
  let tab = 'live';
  let backtest = null;
  let collapsed = false;
  let signalCache = { key: '', sig: null };
  let confirmReset = false;
  let updateCoinsView = null;

  function load() {
    try {
      const raw = localStorage.getItem(E.STORE_KEY);
      if (!raw) return E.emptyAccount();
      const s = JSON.parse(raw);
      const a = E.migrateAccount(s);
      if (s && typeof s === 'object' && (s.version !== 2 || s.maxOpenTotal !== a.maxOpenTotal)) {
        try { localStorage.setItem(E.STORE_KEY, JSON.stringify(a)); } catch (e) { /* ignore quota */ }
      }
      return a;
    } catch (e) { return E.emptyAccount(); }
  }
  let mascotListener = null;
  let mascotScan = null;
  let mascotScanListener = null;
  let positionBoxSync = null;
  function save() {
    try { localStorage.setItem(E.STORE_KEY, JSON.stringify(account)); } catch (e) { /* ignore quota */ }
    if (positionBoxSync) positionBoxSync();
    if (mascotListener) mascotListener();
  }

  function charts() { return window.__charts; }
  function activePane() {
    const c = charts();
    if (!c) return null;
    const st = c.state();
    return c.panes[st.activeIdx] || null;
  }
  function indicators() { return charts() && charts().indicators; }
  function keyOf(p) { return p.coin + '|' + p.tf; }
  function nowSec() { return Math.floor(Date.now() / 1000); }
  function ready(p) { return p && p.candles && p.candles.length && p.loaded && p.loaded.coin === p.coin && p.loaded.tf === p.tf; }

  function fmt(n, coin) {
    if (n == null || !isFinite(n)) return '—';
    const d = Math.abs(n) >= 100 ? 2 : Math.abs(n) >= 1 ? 3 : 5;
    return Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: d });
  }
  function money(n) {
    const v = Number(n) || 0;
    return (v < 0 ? '-' : '') + '$' + Math.abs(v).toFixed(2);
  }
  function signed(n) {
    const v = Number(n) || 0;
    return (v > 0 ? '+' : v < 0 ? '-' : '') + '$' + Math.abs(v).toFixed(2);
  }
  function when(t) {
    if (!t) return '';
    return new Date(t * 1000).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function marksFor(positions) {
    const marks = {};
    const c = charts();
    if (!c) return marks;
    for (const [key, feed] of feeds) {
      if (feed.candles && feed.candles.length) marks[key] = feed.candles[feed.candles.length - 1].close;
    }
    for (const p of c.panes) {
      if (!ready(p)) continue;
      marks[keyOf(p)] = p.candles[p.candles.length - 1].close;
    }
    for (const [key, pos] of Object.entries(account.positions)) {
      const q = quotes.get(pos.coin);
      if (q) marks[key] = q.price;
    }
    return marks;
  }

  function latestClosedIndex(p) {
    const n = E.closedCount(p.candles, p.tf, nowSec());
    return n - 1;
  }

  const scanCfg = E.BOT_CONFIG.scan;
  const tfSeconds = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1D': 86400 };
  const feeds = new Map();
  const evaluations = new Map();
  const quotes = new Map();
  const baselines = new Map();
  const fallbackAt = new Map();
  let scanTf = null;
  let scanning = false;
  let fallbackBusy = false;
 
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // User preference, separate from the paper account so resetting the account keeps it.
  const COINS_KEY = 'cn_charts_paperbot_coins_v1';
  function savedCoinSelection() {
    try {
      const raw = localStorage.getItem(COINS_KEY);
      if (raw != null) {
        const value = JSON.parse(raw);
        if (Array.isArray(value)) return new Set(scanCfg.coins.filter((coin) => value.includes(coin)));
      }
    } catch (e) { /* use the default selection */ }
    return new Set(scanCfg.coins);
  }
  let selectedCoins = savedCoinSelection();
  const coinRevisions = new Map();
  function availableCoins() {
    const c = charts();
    return scanCfg.coins.filter((coin) => !c || !c.coins || c.coins.includes(coin));
  }
  function coinEnabled(coin) { return selectedCoins.has(coin); }
  function scanCoins() {
    return availableCoins().filter(coinEnabled);
  }
  function openPositionsFor(coin) {
    return Object.values(account.positions).filter((pos) => pos.coin === coin);
  }
  function closedBucket(tf) {
    const sec = tfSeconds[tf] || 3600;
    return Math.floor(nowSec() / sec) * sec - sec;
  }
  function splitKey(key) {
    const at = key.lastIndexOf('|');
    return { coin: key.slice(0, at), tf: key.slice(at + 1) };
  }

  function scanTimeframes() { return scanCfg.timeframes.filter((tf) => tfSeconds[tf]); }
  function tradingTimeframes() { return scanTimeframes().filter(E.liveEntriesEnabled); }

  // Starting or restarting arms only future closes, independently for each market.
  // Changing the displayed chart does not affect the live scan.
  function syncScan(force) {
    const desired = account.running && charts() ? 'all' : null;
    if (!force && desired === scanTf) return false;
    scanTf = desired;
    baselines.clear();
    if (desired) {
      for (const tf of tradingTimeframes()) {
        const base = closedBucket(tf);
        for (const coin of scanCoins()) {
          const key = coin + '|' + tf;
          baselines.set(key, base);
          account.seen[key] = base;
        }
      }
    }
    save();
    return true;
  }

  function wantedKeys() {
    const keys = new Set();
    if (account.running && scanTf) {
      for (const tf of tradingTimeframes()) {
        for (const coin of scanCoins()) keys.add(coin + '|' + tf);
      }
    }
    for (const pos of Object.values(account.positions)) keys.add(pos.coin + '|' + pos.tf);
    return [...keys];
  }

  function nextJob() {
    const now = nowSec();
    let best = null, bestRank = Infinity;
    for (const key of wantedKeys()) {
      const m = splitKey(key);
      const sec = tfSeconds[m.tf] || 3600;
      const bucket = closedBucket(m.tf);
      const feed = feeds.get(key);
      if (feed && feed.retryAt > now) continue;
      let job = null, rank = 0;
      if (!feed || feed.loadedClose !== bucket) {
        if (feed && now < bucket + sec + scanCfg.closeDelaySec) continue;
        job = { key, coin: m.coin, tf: m.tf, bucket, load: true };
        if (feed && feed.candles && feed.candles.length) {
          // Refresh existing feeds first. Short timeframes stay timely; hourly data
          // precedes 4h data so 4h can be derived from it.
          rank = sec;
        } else {
          rank = 1000000 + (m.tf === '1h' ? 0 : m.tf === '4h' ? 1 : 2) * 100000;
        }
      } else if (feed.processedKey !== processingStamp(key)) {
        job = { key, coin: m.coin, tf: m.tf, bucket, load: false };
        rank = -1;
      }
      if (job && rank < bestRank) { best = job; bestRank = rank; }
    }
    return best;
  }

  // A cached feed must be revisited when scanning restarts on the same timeframe.
  let scanGeneration = 0;
  function processingStamp(key) {
    const coin = splitKey(key).coin;
    const rev = coinRevisions.has(coin) ? ':coin' + coinRevisions.get(coin) : '';
    return (baselines.has(key) ? 'run:' + scanGeneration + ':' + baselines.get(key) : 'watch') + rev;
  }

  function applyFeed(key) {
    const feed = feeds.get(key);
    if (!feed || !indicators()) return;
    enforceDailyLoss();
    const allow = E.liveEntriesEnabled(feed.tf) && account.running && scanTf === 'all' && baselines.has(key) && coinEnabled(feed.coin);
    if (allow) {
      const scanChanged = !mascotScan || mascotScan.coin !== feed.coin;
      mascotScan = { coin: feed.coin, tf: feed.tf };
      if (scanChanged && mascotScanListener) mascotScanListener();
    }
    if (!allow && !account.positions[key]) {
      feed.processedKey = processingStamp(key);
      return;
    }
    const n = E.closedCount(feed.candles, feed.tf, nowSec());
    const lastTime = n > 0 ? feed.candles[n - 1].time : null;
    const cached = evaluations.get(key);
    const beforeTrades = account.trades.length;
    const result = E.processLiveFeed(account, feed.coin, feed.tf, feed.candles, indicators(), {
      now: nowSec(),
      allowEntries: allow,
      baseline: allow ? baselines.get(key) : null,
      display: allow && (!cached || cached.time !== lastTime),
      marks: marksFor,
      dailyCheck: () => {
        const r = E.checkDailyLoss(account, marksFor(), Date.now());
        if (r.changed) dailyPendingSave = true;
        return r.triggered;
      },
    });
    // A time exit detected live is filled at the current market price.
    for (let n = beforeTrades; n < account.trades.length; n++) {
      const t = account.trades[n];
      const q = quotes.get(t.coin);
      const sec = tfSeconds[t.tf] || 3600;
      if (t.coin === feed.coin && t.tf === feed.tf && (t.exitReason === 'Time exit' || ((t.exitReason || '').startsWith('RSI exit (') || t.exitReason === 'RSI pullback')) &&
          q && q.price > 0 && q.time >= t.exitTime + sec && nowSec() - (t.exitTime + sec) <= 120) {
        const pnl = E.tradePnl(t.side, t.entry, q.price, t.qty);
        account.balance += pnl.net - t.pnl;
        t.exit = q.price;
        t.pnl = pnl.net;
        t.fees = pnl.fees;
        t.gross = pnl.gross;
        t.exitTime = Math.floor(q.time);
        if (t.trigger === 'Recovery long (1m)' && t.tf === '1m') E.recordRecoveryResult(account, t.coin, t.pnl, t.exitTime);
      }
    }
    if (result.signal) {
      evaluations.set(key, result.signal);
      if (feed.tf === '1m') rememberRejections(feed, result.signal);
      account.lastSignal = {
        coin: feed.coin, tf: feed.tf, time: result.signal.time, side: result.signal.side,
        longGroups: result.signal.longGroups, shortGroups: result.signal.shortGroups,
        reasons: result.signal.reasons, blockers: result.signal.blockers,
      };
    }
    feed.processedKey = processingStamp(key);
    const pending = dailyPendingSave;
    dailyPendingSave = false;
    const dailyNow = E.checkDailyLoss(account, marksFor(), Date.now());
    if (result.changed || pending || dailyNow.changed) { save(); redraw(); }
    if ((dailyNow.triggered || pending) && !panel.hidden) render(true);
  }

  async function runScan() {
    if (scanning || !charts() || !charts().loadBotCandles) return;
    scanning = true;
    try {
      let worked = false;
      for (;;) {
        onScanChange();
        const job = nextJob();
        if (!job) break;
        if (job.load && worked) await pause(scanCfg.staggerMs);
        onScanChange();
        if (!wantedKeys().includes(job.key)) continue;
        if (job.load) {
          worked = true;
          const previous = feeds.get(job.key);
          const sec = tfSeconds[job.tf] || 3600;
          try {
            const hourly = job.tf === '4h' ? feeds.get(job.coin + '|1h') : null;
            const hourlyCandles = hourly && hourly.candles && !hourly.error &&
              hourly.loadedClose * 1 + 3600 >= job.bucket + sec ? hourly.candles : null;
            const candles = await charts().loadBotCandles(
              job.coin, job.tf,
              previous ? previous.candles : null,
              job.bucket + sec,
              hourlyCandles,
              () => wantedKeys().includes(job.key)
            );
            if (!wantedKeys().includes(job.key)) continue;
            if (!candles || !candles.length) throw new Error('No candles');
            feeds.set(job.key, { coin: job.coin, tf: job.tf, candles, loadedClose: job.bucket, retryAt: 0, error: null, processedKey: null });
          } catch (e) {
            if (!wantedKeys().includes(job.key)) continue;
            const feed = previous || { coin: job.coin, tf: job.tf, candles: null, loadedClose: null, processedKey: null };
            feed.retryAt = nowSec() + scanCfg.retrySec;
            feed.error = 'Data unavailable; retrying';
            feeds.set(job.key, feed);
            if (!panel.hidden) render();
            continue;
          }
        }
        onScanChange();
        applyFeed(job.key);
        if (!panel.hidden && !collapsed) scheduleRender();
        await pause(0);
      }
    } finally {
      scanning = false;
      if (!panel.hidden && !collapsed) render(true);
    }
  }

  let renderTimer = 0;
  function scheduleRender() {
    if (renderTimer) return;
    renderTimer = setTimeout(() => {
      renderTimer = 0;
      if (!charts()) return;
      render(true);
    }, scanCfg.renderMs);
  }

  function onScanChange() {
    if (syncScan()) {
      scanGeneration++;
      // The stamp changes with generation; remember that this switch happened.
    }
  }

  function signalFor(p) {
    if (!p || !coinEnabled(p.coin) || !E.liveEntriesEnabled(p.tf)) return null;
    if (!ready(p) || !indicators()) return null;
    const key = keyOf(p);
    const scanned = evaluations.get(key);
    const i = latestClosedIndex(p);
    if (i < E.BOT_CONFIG.warmupBars) return scanned || null;
    const time = p.candles[i].time;
    if (scanned && scanned.time >= time) return scanned;
    if (account.running && baselines.has(key)) return scanned || null;
    const cacheKey = key + '|' + time;
    if (signalCache.key === cacheKey) return signalCache.sig;
    const closed = p.candles.slice(0, i + 1);
    const prep = E.prepare(closed, p.tf, indicators());
    const sig = E.scoreAt(prep, i, indicators());
    signalCache = { key: cacheKey, sig };
    return sig;
  }

  window.__paperBotPrice = function (coin, price, tsMs) {
    if (!(price > 0)) return;
    const time = isFinite(tsMs) ? tsMs / 1000 : nowSec();
    const prev = quotes.get(coin);
    if (prev && time < prev.time) return;
    quotes.set(coin, { price, time, received: Date.now() });
    const c = charts();
    if (c && Object.values(account.positions || {}).some((pos) => pos.coin === coin)) {
      c.panes.forEach((pane) => { if (pane.coin === coin && pane.isVisible()) pane.scheduleDraw(); });
    }
    const priceChanged = E.processLivePrice(account, coin, price, Math.floor(time));
    const daily = charts() ? E.checkDailyLoss(account, marksFor(), Date.now()) : { changed: false, triggered: false };
    if (priceChanged || daily.changed) {
      save();
      redraw();
      if (!panel.hidden) render();
    }
  };

  async function pollOpenPrices() {
    if (fallbackBusy || !charts() || !charts().loadBotTicker) return;
    const coins = [...new Set(Object.values(account.positions).map((p) => p.coin))];
    if (!coins.length) return;
    fallbackBusy = true;
    try {
      for (const coin of coins) {
        if (!Object.values(account.positions).some((p) => p.coin === coin)) continue;
        const q = quotes.get(coin);
        const now = Date.now();
        const stale = !q || now - q.received >= scanCfg.stalePriceSec * 1000;
        if (charts().state().live === 'live' && !stale) continue;
        if (now - (fallbackAt.get(coin) || 0) < scanCfg.fallbackPriceSec * 1000) continue;
        fallbackAt.set(coin, now);
        try {
          const t = await charts().loadBotTicker(coin);
          window.__paperBotPrice(coin, t.price, t.time);
        } catch (e) { /* retry on a later poll */ }
        await pause(scanCfg.staggerMs);
      }
    } finally {
      fallbackBusy = false;
    }
  }

  function tick() {
    if (!charts()) return;
    enforceDailyLoss();
    const switched = syncScan();
    if (switched) scanGeneration++;
    runScan().catch((e) => console.error(e));
    pollOpenPrices().catch((e) => console.error(e));
    if (!panel.hidden) render(true);
  }

  function redraw() {
    const c = charts();
    if (c && c.redraw) c.redraw();
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function statsHtml(sum) {
    const wr = sum.winRate == null ? '—' : (sum.winRate * 100).toFixed(0) + '%';
    const cls = sum.pnl > 0 ? 'up' : sum.pnl < 0 ? 'down' : '';
    return '<div class="pb-stats">' +
      '<div class="pb-stat"><span>Balance</span><b>' + money(sum.balance) + '</b></div>' +
      '<div class="pb-stat"><span>Equity</span><b>' + money(sum.equity) + '</b></div>' +
      '<div class="pb-stat"><span>P/L</span><b class="' + cls + '">' + signed(sum.pnl) + '</b></div>' +
      '<div class="pb-stat"><span>Win rate</span><b>' + wr + '</b></div>' +
      '<div class="pb-stat"><span>Trades</span><b>' + sum.trades + '</b></div>' +
      '<div class="pb-stat"><span>Open</span><b>' + sum.open + '</b></div>' +
      '</div>';
  }

  function entryReasonDisplay(item) {
    const r = item.reason;
    if (typeof r === 'string' && r.trim()) return r;
    const legacy = Array.isArray(r) ? r.filter((x) => typeof x === 'string' && x.trim()) : [];
    if (item.trigger && !legacy.includes(item.trigger)) legacy.unshift(item.trigger);
    return legacy.length ? legacy.join(', ') : 'not recorded';
  }

  function openPnl(pos, mark) {
    return E.tradePnl(pos.side, pos.entry, mark, pos.qty).net;
  }

  function positionHtml(pos, mark) {
    if (!pos) return '<div class="pb-box">No open position on this chart.</div>';
    const side = pos.side === 1 ? 'Long' : 'Short';
    let open = '';
    if (mark != null) {
      const u = openPnl(pos, mark);
      open = ' · Open P/L <b class="' + (u >= 0 ? 'up' : 'down') + '">' + signed(u) + '</b>';
    }
    return '<div class="pb-box pb-position" data-market="' + esc(pos.coin + '|' + pos.tf) + '"><b class="' + (pos.side === 1 ? 'up' : 'down') + '">' + side + '</b> ' + esc(pos.coin) + ' · ' + esc(pos.tf) + ' chart · ' + esc(E.profileLabel(pos)) +
      '<br>Entry ' + fmt(pos.entry) + ' · SL ' + fmt(pos.stop) + ' · TP ' + (E.targetDisabled(pos) ? 'off' : fmt(pos.target)) +
      '<br>Qty ' + (pos.qty < 1 ? pos.qty.toFixed(4) : pos.qty.toFixed(3)) + ' · R:R 1:' + (pos.rr || 2).toFixed(2) + open +
      (pos.partialTarget ? '<br>' + (pos.partialTaken ? 'Partial profit taken at ' + fmt(pos.partialTaken.price) + ' · SL at breakeven' : 'Take 50% at ' + fmt(pos.partialTarget) + ', then SL to breakeven') : '') +
      '<br><span class="pb-entry-reason">Reason: ' + esc(entryReasonDisplay(pos)) + '</span></div>';
  }

  function livePositionHtml(pos, mark) {
    let extra = '';
    if (!coinEnabled(pos.coin)) {
      extra += '<div class="pb-manage">Coin off · managing open trade only until stop loss, take profit' +
        (pos.maxHoldBars > 0 || (pos.maxHoldBars === undefined && E.profileFor(pos.tf) && E.profileFor(pos.tf).maxHoldBars > 0) ? ', or time exit' : '') + '.</div>';
    }
    const key = pos.coin + '|' + pos.tf;
    extra += '<button type="button" class="pb pb-close-trade" data-close-market="' + esc(key) + '" data-entry-time="' + esc(pos.entryTime) + '"' +
      (closingTrades.has(key) ? ' disabled' : '') + '>Close now at market</button>';
    return positionHtml(pos, mark).replace(/<\/div>$/, extra + '</div>');
  }
  const closingTrades = new Set();

  async function closeAtMarket(key, entryTime) {
    const pos = account.positions[key];
    if (!pos || closingTrades.has(key) || String(pos.entryTime) !== String(entryTime)) return;
    const current = account;
    closingTrades.add(key);
    try {
      let price = null;
      const q = quotes.get(pos.coin);
      if (q && q.price > 0 && Date.now() - q.received < scanCfg.stalePriceSec * 1000) price = q.price;
      if (!(price > 0) && charts() && charts().loadBotTicker) {
        const t = await charts().loadBotTicker(pos.coin);
        price = t && t.price;
      }
      if (account !== current || account.positions[key] !== pos) return;
      if (!(price > 0)) throw new Error('No market price');
      const trade = E.closePosition(account, key, pos, price, nowSec(), 'Manual close');
      trade.exitTime = nowSec();
      if (charts()) E.checkDailyLoss(account, marksFor(), Date.now());
      save(); redraw();
    } catch (e) {
      closeMessage = 'Could not get a current price for ' + pos.coin + '. The position is still open; try again.';
    } finally {
      closingTrades.delete(key);
      render();
    }
  }
  let closeMessage = '';

  function reasonsHtml(sig, title) {
    if (!sig) return '<h3>' + title + '</h3><div class="pb-box">Waiting for enough closed candles.</div>';
    const side = sig.side === 1 ? 'Long' : sig.side === -1 ? 'Short' : 'No entry';
    const items = (sig.reasons || []).map((r) => '<li class="' + (r.side > 0 ? 'up' : r.side < 0 ? 'down' : '') + '">' + esc(r.text) + '</li>').join('');
    const rejected = sig.rejections || [];
    const remaining = (sig.blockers || []).filter((b) => !rejected.some((n) =>
      n === b || n.endsWith(': ' + b) || n.endsWith(' · ' + b)));
    const blocks = rejected.concat(remaining).map((b) => '<li>' + esc(b) + '</li>').join('');
    return '<h3>' + title + '</h3><div class="pb-box"><b>' + side + '</b> · long groups ' + sig.longGroups + ' · short groups ' + sig.shortGroups +
      '<ul>' + items + '</ul>' + (blocks ? '<div>Blocked:</div><ul>' + blocks + '</ul>' : '') + '</div>';
  }

  function historyHtml(trades, displayCoin) {
    if (!trades.length) return '<div class="pb-box">No closed trades yet.</div>';
    const rows = trades.slice().reverse().slice(0, 40).map((t) => {
      const coin = t.coin === 'BT' && displayCoin ? displayCoin : t.coin;
      return '<div class="pb-trade">' +
        '<div class="pb-trade-head"><b>' + esc(coin) + '</b><span>' + esc(t.tf) + ' chart</span>' +
        profileBadge(t) + '<b class="' + (t.side === 1 ? 'up' : 'down') + '">' + (t.side === 1 ? 'Long' : 'Short') + '</b>' +
        '<b class="pb-trade-pnl ' + (t.pnl >= 0 ? 'up' : 'down') + '">' + signed(t.pnl) + '</b></div>' +
        '<div class="pb-trade-line"><span>Entry</span><time>' + esc(when(t.entryTime)) + ' ET</time><span>' + fmt(t.entry) + '</span></div>' +
        '<div class="pb-trade-line"><span>Exit</span><time>' + esc(when(t.exitTime)) + ' ET</time><span>' + fmt(t.exit) + '</span></div>' +
        '<div class="pb-trade-reason pb-entry-reason">Entry reason: ' + esc(entryReasonDisplay(t)) + '</div>' +
        (t.partialTaken ? '<div class="pb-trade-reason">Partial profit: 50% closed at ' + fmt(t.partialTaken.price) + '</div>' : '') +
        '<div class="pb-trade-reason">' + (t.sl != null ? 'SL ' + fmt(t.sl) + ' · ' : '') + (t.tp != null ? 'TP ' + fmt(t.tp) + ' · ' : '') + esc(t.exitReason || '') + '</div>' +
        '</div>';
    }).join('');
    return '<div class="pb-hist">' + rows + '</div>';
  }

  function profileBadge(t) {
    const label = E.profileLabel(t);
    return label ? '<span class="pb-profile ' + label.toLowerCase() + '">' + esc(label) + '</span>' : '';
  }

  function scanStatus() {
    if (!account.running) {
      const n = Object.keys(account.positions).length;
      return 'Stopped' + (n ? ' · tracking ' + n + ' open position' + (n === 1 ? '' : 's') : '');
    }
    const n = scanCoins().length;
    if (!n) return 'Running · no coins selected';
    return 'Scanning ' + n + (n === 1 ? ' coin' : ' coins') + ' · all timeframes except 1D';
  }

  let allSignalsOpen = false;
  const recentRejections = new Map();
  function rememberRejections(feed, sig) {
    if (sig.rejections && sig.rejections.length) {
      recentRejections.set(feed.coin, { time: sig.time, notes: sig.rejections.slice(0, 2) });
    } else if (sig.side && (E.emaRejectionName && E.emaRejectionName(sig.trigger))) {
      recentRejections.delete(feed.coin);
    }
  }
  function rejectionNotes(coin, sig) {
    if (sig && sig.rejections && sig.rejections.length) {
      if (nowSec() - (sig.time + 60) >= 300) return [];
      return sig.rejections.slice(0, 2);
    }
    const recent = recentRejections.get(coin);
    if (!recent || !coinEnabled(coin)) return [];
    const now = nowSec();
    if (now - (recent.time + 60) >= 300 || now < recent.time) return [];
    return recent.notes.map((n) => n + ' (' + new Date(recent.time * 1000).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: false }) + ')');
  }
  function crossSignalNote(coin, status) {
    const notes = [];
    const fifteen = evaluations.get(coin + '|15m');
    const avpBlock = 'Blocked: AVP volume long with RSI >= 65';
    if (fifteen && fifteen.blockers && fifteen.blockers.includes(avpBlock) && status !== avpBlock) {
      notes.push('<span class="pb-cross-note pb-reject-note">15m · ' + esc(avpBlock) + '</span>');
    }
    const five = evaluations.get(coin + '|5m');
    const fiveBlock = five && five.blockers && five.blockers.find((b) => b.startsWith('Blocked: net R:R after fees < '));
    if (fiveBlock && status !== fiveBlock) {
      notes.push('<span class="pb-cross-note pb-reject-note">5m · ' + esc(fiveBlock) + '</span>');
    }
    const one = evaluations.get(coin + '|1m');
    const rejected = rejectionNotes(coin, one);
    for (const n of rejected) notes.push('<span class="pb-cross-note pb-reject-note">1m · ' + esc(n) + '</span>');
    for (const tf of tradingTimeframes()) {
      const sig = evaluations.get(coin + '|' + tf);
      if (!sig || !sig.trigger) continue;
      if (tf === '1m' && sig.rejections && E.emaRejectionName(sig.trigger)) {
        const name = E.emaRejectionName(sig.trigger);
        if (sig.rejections.some((n) => n.startsWith(name + ' rejected'))) continue;
      }
      let text = sig.trigger + ' · ' + (sig.side === 1 ? 'Long' : 'Short');
      if (sig.blockers && sig.blockers.length) text += ' · ' + sig.blockers[0];
      notes.push('<span class="pb-cross-note">' + esc(text) + '</span>');
    }
    return notes.join('');
  }

  function signalRank(coin, tf, sig) {
    const key = coin + '|' + tf;
    if (account.positions[key]) return 1000;
    if (!sig) return -1;
    if (sig.trigger) return 900;
    const strength = Math.max(sig.longGroups, sig.shortGroups);
    return (sig.side ? 500 : 0) + strength * 10 - Math.min(sig.longGroups, sig.shortGroups);
  }

  function scanSummaryHtml(p) {
    if (!p) return '';
    const coins = availableCoins();
    const enabledCount = scanCoins().length;
    const tfs = scanTimeframes();
    if (!evaluations.size && !feeds.size && !account.running && enabledCount === coins.length) return '';
    let loaded = 0;
    const rows = coins.map((coin) => {
      if (!coinEnabled(coin)) {
        const open = openPositionsFor(coin);
        return '<tr class="pb-off" data-coin="' + esc(coin) + '" data-tf="">' +
          '<td><b>' + esc(coin) + '</b></td><td>' + (open.length ? esc(open.map((x) => x.tf).join(', ')) : '—') + '</td><td>—</td>' +
          '<td>Off' + (open.length ? ' · managing open trade only' : '') + '</td></tr>';
      }
      let best = null;
      for (const tf of tfs) {
        const key = coin + '|' + tf;
        let sig = evaluations.get(key);
        if (!E.liveEntriesEnabled(tf)) {
          const pos = account.positions[key];
          if (!pos) continue;
          // Existing trades remain visible while they are managed.
          sig = { time: pos.entryTime, side: 0, longGroups: 0, shortGroups: 0, blockers: [], reasons: [] };
        } else if (sig) loaded++;
        const rank = signalRank(coin, tf, sig);
        // Prefer the higher timeframe when two scores are equal.
        if (sig && (!best || rank >= best.rank)) best = { tf, sig, rank };
      }
      let status = '', cls = '';
      if (!best) {
        const error = tradingTimeframes().some((tf) => { const f = feeds.get(coin + '|' + tf); return f && f.error; });
        status = error ? 'Some data unavailable; retrying' : account.running ? 'Loading…' : 'Not evaluated';
      } else {
        const sig = best.sig, key = coin + '|' + best.tf;
        if (account.positions[key]) { status = account.positions[key].side === 1 ? 'Long position open' : 'Short position open'; cls = account.positions[key].side === 1 ? 'up' : 'down'; }
        else if (best.tf === '1m' && sig.side && sig.rejections && E.emaRejectionName(sig.trigger) &&
            sig.rejections.some((n) => n.startsWith(E.emaRejectionName(sig.trigger) + ' rejected'))) {
          status = rejectionNotes(coin, sig).length ? '' : (sig.blockers && sig.blockers[0]) || 'No entry';
        }
        else if (sig.side) { status = sig.side === 1 ? 'Long signal' : 'Short signal'; cls = sig.side === 1 ? 'up' : 'down'; }
        else if (sig.blockers && sig.blockers.length) {
          const shown = best.tf === '1m' ? rejectionNotes(coin, sig) : [];
          const b = sig.blockers[0];
          const duplicate = shown.some((n) => n.startsWith(n.split(' rejected')[0] + ' rejected: ' + b) ||
            n.startsWith(n.split(' rejected')[0] + ' rejected · ' + b));
          status = duplicate ? '' : b;
        }
        else status = 'Fewer than ' + E.BOT_CONFIG.minConfirmingGroups + ' groups agree';
      }
      return '<tr data-coin="' + esc(coin) + '" data-tf="' + esc(best ? best.tf : '') + '"' + (coin === p.coin ? ' class="pb-active"' : '') + '>' +
        '<td><b>' + esc(coin) + '</b></td>' +
        '<td>' + (best ? esc(best.tf) + '<small>' + esc(E.profileLabel({ tf: best.tf })) + '</small>' : '—') + '</td>' +
        '<td>' + (best && E.liveEntriesEnabled(best.tf) ? '<span class="up">' + best.sig.longGroups + '</span> / <span class="down">' + best.sig.shortGroups + '</span>' : '—') + '</td>' +
        '<td class="' + cls + '" title="' + esc(best ? when(best.sig.time) + ' ET · ' + status : status) + '">' + esc(status) +
          crossSignalNote(coin, status) + '</td></tr>';
    }).join('');

    const grid = '<table class="pb-grid"><thead><tr><th>Coin</th>' + tfs.map((tf) => '<th>' + esc(tf) + '</th>').join('') + '</tr></thead><tbody>' +
      coins.map((coin) => {
       if (!coinEnabled(coin)) {
         return '<tr class="pb-off" data-coin="' + esc(coin) + '"><td><b>' + esc(coin) + '</b></td>' +
           tfs.map((tf) => {
             const managing = !!account.positions[coin + '|' + tf];
             return '<td title="' + esc(coin + ' · ' + tf + ' chart · Off' + (managing ? ' · managing open trade only' : '')) + '">Off' + (managing ? '*' : '') + '</td>';
           }).join('') + '</tr>';
       }
       return '<tr><td><b>' + esc(coin) + '</b></td>' + tfs.map((tf) => {
        const key = coin + '|' + tf, sig = evaluations.get(key), feed = feeds.get(key);
        if (!E.liveEntriesEnabled(tf)) {
          const managing = !!account.positions[key];
          return '<td title="' + esc(coin + ' · ' + tf + ': chart only (no trades)' + (managing ? ' · managing open trade only' : '')) + '">' + (managing ? 'Managing' : '—') + '</td>';
        }
        let value = '—', cls = '', title = coin + ' · ' + tf + ' chart';
        if (sig) {
          value = sig.longGroups + '/' + sig.shortGroups;
          if (sig.side > 0 || (account.positions[key] && account.positions[key].side > 0)) cls = 'pb-cell-up';
          if (sig.side < 0 || (account.positions[key] && account.positions[key].side < 0)) cls = 'pb-cell-down';
          title += ' · long ' + sig.longGroups + ', short ' + sig.shortGroups;
          if (sig.trigger) title += ' · ' + sig.trigger;
          if (sig.blockers && sig.blockers.length) title += ' · ' + sig.blockers[0];
        }
        if (feed && feed.error) title += ' · ' + feed.error;
        return '<td class="' + cls + '" title="' + esc(title) + '">' + value + '</td>';
      }).join('') + '</tr>';
      }).join('') + '</tbody></table>';

    return '<h3>Latest signals · best per coin · ' + loaded + '/' + (enabledCount * tradingTimeframes().length) + ' markets</h3><div class="pb-box pb-scan">' +
      '<p class="pb-note" id="pb-chart-only">1D: chart only (no trades)</p>' +
      '<table><thead><tr><th>Coin</th><th>TF</th><th title="Long / short groups">L / S</th><th>Signal / blocker</th></tr></thead><tbody>' +
      rows + '</tbody></table>' +
      '<details id="pb-all-signals"' + (allSignalsOpen ? ' open' : '') + '><summary>All coins and timeframes (long / short)</summary>' + grid + '</details></div>';
  }

  let dailyPendingSave = false;
  function enforceDailyLoss() {
    if (!charts()) return false;
    const r = E.checkDailyLoss(account, marksFor(), Date.now());
    if (r.changed) {
      save();
      if (r.triggered) redraw();
    }
    return r.triggered;
  }
  const DAILY_MESSAGE = 'Daily loss limit hit (-5%): losing positions closed';
  function dailyHitToday() {
    const d = account.dailyLoss;
    return d && d.day === E.newYorkDay(Date.now()) && d.lastHit ? d : null;
  }
  function dailyPct(equity, reference) {
    if (!(reference > 0)) return '0.0%';
    const v = Number(((equity - reference) / reference * 100).toFixed(1));
    return (v > 0 ? '+' : '') + (v === 0 ? '0.0' : v.toFixed(1)) + '%';
  }
  function dailyDetail(d) {
    const next = d.referenceEquity * (1 - E.DAILY_LOSS_LIMIT);
    return '<div class="pb-daily-detail">Trading continues. Winners keep their SL/TP. Next limit at equity ' + money(next) + '. Resets at 00:00 ET.</div>';
  }
  function dailyPnlHtml(sum, marks) {
    const d = account.dailyLoss;
    if (!d || d.day !== E.newYorkDay(Date.now())) {
      return '<div class="pb-daily" id="pb-daily">Today: — / limit -5% · waiting for prices</div>';
    }
    const missing = Object.keys(account.positions).some((k) => !(marks[k] > 0));
    const today = missing ? '—' : dailyPct(sum.equity, d.startEquity);
    let text = 'Today: ' + today;
    if (d.hits > 0) {
      text += ' · Since last limit: ' + (missing ? '—' : dailyPct(sum.equity, d.referenceEquity));
    }
    text += ' / limit -5%';
    const title = 'Daily loss limit closes losing positions when equity, including open P/L and fees, falls 5% below ' +
      money(d.referenceEquity) + '. The reference resets after each trigger and at 00:00 New York time.';
    return '<div class="pb-daily" id="pb-daily" title="' + esc(title) + '">' + text + '</div>';
  }

  function dailySignalsHtml(scan) {
    const d = dailyHitToday();
    if (!d) return scan;
    const notice = '<div class="pb-daily-banner pb-daily-signals"><b>' + DAILY_MESSAGE + '</b>' + dailyDetail(d) + '</div>';
    const marker = '<div class="pb-box pb-scan">';
    if (scan.includes(marker)) return scan.replace(marker, marker + notice);
    return '<h3>Latest signals</h3><div class="pb-box pb-scan">' + notice + '</div>';
  }

  function render(soft) {
    if (updateCoinsView) updateCoinsView();
    const p = activePane();
    $('pb-mkt').textContent = p ? p.coin + ' · ' + p.tf : '';
    btn.classList.toggle('running', !!account.running);
    btn.setAttribute('aria-expanded', String(!panel.hidden));
    $('pb-start').disabled = !!account.running;
    $('pb-stop').disabled = !account.running;
    $('pb-confirm').hidden = !confirmReset;
    $('pb-collapse').textContent = collapsed ? 'Show' : 'Hide';
    $('pb-collapse').setAttribute('aria-expanded', String(!collapsed));
    panel.classList.toggle('collapsed', collapsed);
    $('pb-tab-live').setAttribute('aria-pressed', String(tab === 'live'));
    $('pb-tab-bt').setAttribute('aria-pressed', String(tab === 'backtest'));
    const status = $('pb-status');
    if (status) {
      status.textContent = scanStatus();
      status.classList.toggle('on', !!account.running);
      status.hidden = !account.running && !Object.keys(account.positions).length;
    }
    const dailyBanner = $('pb-daily-banner');
    if (dailyBanner) {
      const d = dailyHitToday();
      const html = d ? '<b>' + DAILY_MESSAGE + '</b>' + dailyDetail(d) : '';
      if (dailyBanner.__html !== html) {
        dailyBanner.innerHTML = html;
        dailyBanner.__html = html;
      }
      dailyBanner.hidden = !d;
    }
    if (panel.hidden || collapsed) return;
    const box = $('pb-content');
    const setHtml = (html) => {
      if (box.__html === html) return;
      const hist = box.querySelector('.pb-hist');
      const top = hist ? hist.scrollTop : 0;
      box.innerHTML = html;
      box.__html = html;
      const next = box.querySelector('.pb-hist');
      if (next) next.scrollTop = top;
    };
    if (tab === 'backtest') {
      if (!backtest) {
        setHtml('<div class="pb-box">Backtest active chart replays the rules and trade profile only for the coin and timeframe of the highlighted chart. Results stay separate from the live paper account.</div>');
        return;
      }
      const sum = E.summarize(backtest.account, backtest.open ? { [backtest.open.coin + '|' + backtest.open.tf]: backtest.mark } : {});
      const btOpen = backtest.open ? Object.assign({}, backtest.open, { coin: backtest.coin }) : null;
      setHtml('<div class="pb-box">Backtest of the active chart only · ' + esc(backtest.coin) + ' · ' + esc(backtest.tf) + ' chart · ' + esc(E.profileLabel({ tf: backtest.tf })) + ' · ' + backtest.bars + ' closed candles. Separate from the live paper account.</div>' +
        statsHtml(sum) +
        '<h3>Open at the end</h3>' + positionHtml(btOpen, backtest.mark) +
        reasonsHtml(backtest.lastSignal, 'Latest closed-candle signal') +
        '<h3>Trade history · New York time</h3>' + historyHtml(backtest.account.trades, backtest.coin));
      return;
    }
    const marks = marksFor();
    const sum = E.summarize(account, marks);
    const positions = Object.values(account.positions);
    const sig = p ? signalFor(p) : null;
    setHtml('<div class="pb-box">' + (account.running ? 'Running' : 'Stopped') + ' · start 1000 · max leverage ' + esc(E.BOT_CONFIG.oneMinMaxLeverage) + 'x on 1m, ' + esc(E.BOT_CONFIG.leverage) + 'x on other timeframes · 1% risk · 0.10% fee per side</div>' +
      statsHtml(sum) +
      dailyPnlHtml(sum, marks) +
      '<h3>Open positions (' + positions.length + '/' + E.openPositionLimit(account) + ')</h3>' +
      '<div class="pb-exposure">Exposure ' + money(E.portfolioUsage(account, marks).notional) + ' / ' + money(E.portfolioUsage(account, marks).limit) + ' max · up to ' + E.BOT_CONFIG.maxOpenPerCoin + ' per coin</div>' +
      (closeMessage ? '<div class="pb-box" role="alert">' + esc(closeMessage) + '</div>' : '') +
      (positions.length ? positions.map((pos) => livePositionHtml(pos, marks[pos.coin + '|' + pos.tf] ?? null)).join('') : '<div class="pb-box">No open positions.</div>') +
      dailySignalsHtml(scanSummaryHtml(p)) +
      (p && !E.liveEntriesEnabled(p.tf)
          ? '<h3>Latest signal · ' + esc(p.coin) + ' · ' + esc(p.tf) + ' chart</h3><div class="pb-box" id="pb-chart-only-signal">' + esc(p.tf) + ': chart only (no trades)' + (account.positions[keyOf(p)] ? ' · managing open trade only' : '') + '</div>'
          : p && !coinEnabled(p.coin)
          ? '<h3>Latest signal · ' + esc(p.coin) + ' · ' + esc(p.tf) + ' chart</h3><div class="pb-box">' + esc(p.coin) + ' is off for live paper trading.' + (openPositionsFor(p.coin).length ? ' Managing open trade only.' : '') + ' Backtest is still available.</div>'
          : reasonsHtml(sig, p ? 'Latest signal · ' + esc(p.coin) + ' · ' + esc(p.tf) + ' chart' : 'Latest signal')) +
      '<h3>Trade history · New York time</h3>' + historyHtml(account.trades));
  }

  function openPanel() {
    panel.hidden = false;
    collapsed = false;
    render();
  }
  btn.addEventListener('click', () => {
    if (panel.hidden) openPanel();
    else { panel.hidden = true; render(); }
  });
  $('pb-close').addEventListener('click', () => { panel.hidden = true; confirmReset = false; render(); });
  $('pb-collapse').addEventListener('click', () => { collapsed = !collapsed; render(); });
  $('pb-start').addEventListener('click', () => {
    account.running = true;
    syncScan(true);
    scanGeneration++;
    tab = 'live';
    save(); render(); redraw();
    runScan().catch((e) => console.error(e));
  });
  $('pb-stop').addEventListener('click', () => {
    account.running = false;
    syncScan();
    scanGeneration++;
    save(); render();
  });
  $('pb-reset').addEventListener('click', () => { confirmReset = true; collapsed = false; render(); });
  $('pb-reset-no').addEventListener('click', () => { confirmReset = false; render(); });
  $('pb-reset-yes').addEventListener('click', () => {
    account = E.emptyAccount();
    E.checkDailyLoss(account, {}, Date.now());
    syncScan(true);
    scanGeneration++;
    evaluations.clear();
    recentRejections.clear();
    confirmReset = false;
    save(); render(); redraw();
  });
  $('pb-tab-live').addEventListener('click', () => { tab = 'live'; render(); redraw(); });
  $('pb-tab-bt').addEventListener('click', () => { tab = 'backtest'; render(); redraw(); });
  $('pb-backtest').addEventListener('click', () => {
    const p = activePane();
    if (!ready(p) || !indicators()) return;
    const t0 = performance.now();
    const r = E.backtest(p.candles, p.tf, indicators(), nowSec());
    backtest = Object.assign(r, { coin: p.coin, tf: p.tf, ms: performance.now() - t0 });
    tab = 'backtest';
    panel.hidden = false;
    collapsed = false;
    render(); redraw();
  });

  const positionBoxSignature = () => {
    const positions = Object.values(account.positions || {});
    const marks = positions.length ? marksFor() : {};
    const last = account.trades.length ? account.trades[account.trades.length - 1] : null;
    return JSON.stringify([
      positions.map((p) => [p.coin, p.tf, p.side, p.entry, p.stop, p.target, p.entryTime, E.targetDisabled(p), p.qty, marks[p.coin + '|' + p.tf], p.partialTarget, p.partialTaken ? p.partialTaken.pnl : null]),
      account.trades.length,
      last ? [last.coin, last.entryTime, last.exitTime] : null
    ]);
  };
  let lastPositionBoxSignature = positionBoxSignature();
  function syncPositionBoxes() {
    const sig = positionBoxSignature();
    if (sig !== lastPositionBoxSignature) {
      lastPositionBoxSignature = sig;
      redraw();
    }
  }

  positionBoxSync = syncPositionBoxes;
  // Also catch changes that mutate an open position without going through save().
  setInterval(syncPositionBoxes, 300);

  // Display only: net result if the position reaches its target as planned.
  function positionFutureProfit(p) {
    if (!p || !Number.isFinite(p.qty) || !(p.qty >= 0)) return null;
    const net = (price, qty) => E.tradePnl(p.side, p.entry, price, qty).net;
    if (p.partialTaken) return p.partialTaken.pnl + net(p.target, p.qty);
    if (p.partialTarget && (p.tf === '4h' || p.tf === '1D')) {
      const half = p.qty / 2;
      return net(p.partialTarget, half) + net(p.target, p.qty - half);
    }
    return net(p.target, p.qty);
  }

  function viewingBacktest(pane) {
    return !!(tab === 'backtest' && backtest && backtest.coin === pane.coin && backtest.tf === pane.tf);
  }
  function paneMatchesLoaded(pane) {
    return !pane.loaded || (pane.loaded.coin === pane.coin && pane.loaded.tf === pane.tf);
  }

  window.__paperBotPaintBoxes = function (pane, ctx, area) {
    pane.botPositionBoxes = [];
    if (!pane.candles.length || !paneMatchesLoaded(pane) || area.plotW <= 0 || area.plotH <= 0) return;
    const useBt = viewingBacktest(pane);
    const positions = useBt
      ? (backtest.open ? [backtest.open] : [])
      : Object.values(account.positions || {}).filter((p) => p.coin === pane.coin);
    let boxMarks = null;
    ctx.save();
    try {
      positions.forEach((p) => {
        if (!p || !Number.isFinite(p.entry) || !(p.entry > 0) || !Number.isFinite(p.stop) || !Number.isFinite(p.entryTime)) return;
        const x = pane.timeToX(p.entryTime), ye = pane.priceToY(p.entry), ys = pane.priceToY(p.stop);
        const hasTarget = !E.targetDisabled(p) && p.target != null && Number.isFinite(p.target) && p.target > 0;
        const yt = hasTarget ? pane.priceToY(p.target) : null;
        if (x == null || ye == null || ys == null || (hasTarget && yt == null)) return;
        const right = area.plotW - 1;
        if (x >= right) return;
        // Use the space after the current bar so a newly opened trade is readable too.
        const left = x;
        const info = E.positionBoxInfo(p);
        if (!boxMarks) boxMarks = marksFor();
        const mark = useBt ? backtest.mark : boxMarks[p.coin + '|' + p.tf];
        let live = null;
        if (mark != null && Number.isFinite(mark) && Number.isFinite(p.qty)) {
          const pnl = openPnl(p, mark);
          const notional = p.entry * Math.abs(p.qty);
          const pct = notional > 0 ? pnl / notional * 100 : 0;
          const rounded = Math.abs(pct) < 0.005 ? 0 : pct;
          const pctText = (rounded > 0 ? '+' : '') + rounded.toFixed(2) + '%';
          live = { pnl, mark, zone: pnl >= 0 ? 'profit' : 'loss', text: pctText + ' · ' + signed(pnl), dollars: signed(pnl) };
        }
        const future = hasTarget ? positionFutureProfit(p) : null;
        let futureProfit = null;
        if (future != null && Number.isFinite(future)) {
          const rounded = Math.abs(future) < 0.005 ? 0 : future;
          futureProfit = { net: future, text: 'Target ' + (rounded < 0 ? '-' : '+') + '$' + Math.abs(rounded).toFixed(2) };
        }
        const box = { coin: pane.coin, tf: p.tf, side: p.side, x1: left, x2: right, ye, ys, yt, info, live, futureProfit };
        ctx.save();
        ctx.setLineDash([]);
        ctx.lineWidth = 1;
        const zone = (y, fill, stroke, kind) => {
          if (y == null) return;
          const top = Math.min(y, ye), height = Math.abs(y - ye);
          if (height > 0) {
            const x1 = Math.max(-2, left);
            ctx.fillStyle = fill;
            ctx.fillRect(x1, top, right - x1, height);
            ctx.strokeStyle = stroke;
            ctx.strokeRect(x1 + 0.5, top, Math.max(0, right - x1 - 1), height);
          }
          box[kind] = { x: left, y: top, w: right - left, h: height, fill };
        };
        if (hasTarget) zone(yt, 'rgba(38,166,154,.22)', 'rgba(38,166,154,.8)', 'profit');
        zone(ys, 'rgba(239,83,80,.22)', 'rgba(239,83,80,.8)', 'loss');
        ctx.strokeStyle = 'rgba(235,235,235,.9)';
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(Math.max(0, left), ye); ctx.lineTo(right, ye); ctx.stroke();
        if (p.stop === p.entry || (p.side === 1 ? p.stop > p.entry : p.stop < p.entry)) {
          ctx.strokeStyle = 'rgba(239,83,80,.9)';
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 3]);
          ctx.beginPath(); ctx.moveTo(Math.max(0, left), ys); ctx.lineTo(right, ys); ctx.stroke();
        }
        ctx.restore();
        pane.botPositionBoxes.push(box);
      });
    } finally { ctx.restore(); }
  };

  function paintPositionBoxLabels(pane, ctx, area) {
    const compact = area.plotW < 500;
    const lh = compact ? 14 : 16;
    const placed = [];
    const futureLabels = [];
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
    ctx.save();
    try {
      ctx.font = '600 ' + (compact ? 10 : 11) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const b of pane.botPositionBoxes || []) {
        const left = Math.max(2, b.x1), right = Math.min(area.plotW - 2, b.x2);
        const width = right - left, cx = (left + right) / 2;
        const info = b.info;
        const ys = [b.ye, b.ys].concat(b.yt == null ? [] : [b.yt]);
        if (Math.max(...ys) < 0 || Math.min(...ys) > area.plotH) continue;
        const label = (variants, y, fill, align, liveZone) => {
          let text = variants[variants.length - 1];
          for (const v of variants) {
            if (ctx.measureText(v).width + 10 <= Math.max(0, width - 6)) { text = v; break; }
          }
          const tw = Math.min(area.plotW - 4, ctx.measureText(text).width + 10);
          let x = align === 'left' ? left + 3 : cx - tw / 2;
          if (align === 'paired-anchor') {
            x = clamp(cx - (tw + 3 + livePairWidth) / 2, left + 2, right - tw - 2);
          } else if (liveZone) {
            x = clamp(x, 2, area.plotW - tw - 2);
            if (livePairBeside && liveZone.anchor) x = liveZone.anchor.x + liveZone.anchor.w + 3;
          } else if (align === 'left' && width < 320 && left - tw - 4 >= 2) x = left - tw - 4;
          else if (tw <= width - 4) x = clamp(x, left + 2, right - tw - 2);
          else x = clamp(x, 2, area.plotW - tw - 2);
          const cyClamp = (v) => clamp(v, lh / 2 + 1, area.plotH - lh / 2 - 1);
          let best = cyClamp(y), bestScore = Infinity;
          (liveZone ? [0, -1, 1, -2, 2, -3, 3, -4, 4, 5, -5, 6, -6] : [0, -1, 1, -2, 2, -3, 3, -4, 4]).forEach((step, i) => {
            const cy = cyClamp(y + step * (lh + 1));
            let score = i * 0.1 + Math.abs(cy - y) * 0.01;
            if (liveZone) {
              const top = Math.min(liveZone.a, liveZone.b), bottom = Math.max(liveZone.a, liveZone.b);
              if (cy < top || cy > bottom) score += 20;
            }
            for (const o of placed) {
              if (x < o.x + o.w + 1 && x + tw + 1 > o.x && Math.abs(cy - o.y) < lh) score += liveZone ? 40 : 10;
            }
            if (score < bestScore) { bestScore = score; best = cy; }
          });
          placed.push({ x, y: best, w: tw });
          ctx.fillStyle = fill;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(x, best - lh / 2, tw, lh, 3);
          else ctx.rect(x, best - lh / 2, tw, lh);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.fillText(text, x + tw / 2, best + 0.5);
          return placed[placed.length - 1];
        };
        const green = 'rgba(13,105,96,.95)', red = 'rgba(157,45,45,.95)', gold = 'rgba(70,51,12,.95)';
        const tfSuffix = b.tf !== pane.tf ? ' · ' + b.tf : '';
        label(['R:R ' + info.rr + tfSuffix, 'R:R ' + info.rr], b.ye, 'rgba(28,28,30,.94)', 'center');
        const inside = (y, other) => {
          const d = other >= y ? 1 : -1;
          return y + d * Math.min(Math.abs(other - y) / 2, lh / 2 + 6);
        };
        const positive = b.live ? b.live.pnl >= 0 : false;
        const liveVariants = b.live ? [b.live.text, b.live.dollars] : [];
        let livePairWidth = 0, livePairBeside = false;
        if (b.live) {
          const selected = liveVariants.find(v => ctx.measureText(v).width + 10 <= width - 6) || liveVariants[1];
          livePairWidth = ctx.measureText(selected).width + 10;
          const staticText = positive ? info.tpPct : info.slPct;
          livePairBeside = !!staticText && ctx.measureText(staticText).width + 10 + 3 + livePairWidth <= width - 4;
        }
        const activeBoundary = positive ? b.yt : b.ys;
        const activeOutward = (b.side === 1 ? 1 : -1) * (positive ? -1 : 1);
        const cramped = !!b.live && !livePairBeside && activeBoundary != null &&
          activeBoundary !== b.ye && Math.abs(activeBoundary - b.ye) < 3 * (lh + 1);
        let tpY = b.yt != null ? inside(b.yt, b.ye) : 0;
        let slY = b.ys !== b.ye ? inside(b.ys, b.ye) : b.ye + (b.side === 1 ? 1 : -1) * (lh + 2);
        if (cramped) {
          const outside = activeBoundary + activeOutward * (lh / 2 + 2);
          if (positive) tpY = outside; else slY = outside;
        }
        let tpAnchor = null, slAnchor = null;
        if (b.yt != null) tpAnchor = label([info.tpPct], tpY, green, livePairBeside && positive ? 'paired-anchor' : 'center');
        slAnchor = label([info.slPct], slY, red, livePairBeside && !positive ? 'paired-anchor' : 'center');
        if (b.live) {
          const anchor = positive ? tpAnchor : slAnchor;
          const boundary = positive ? b.yt : b.ys;
          const outward = (b.side === 1 ? 1 : -1) * (positive ? -1 : 1);
          let zoneBoundary = boundary == null ? b.ye + outward * (lh * 4) : boundary;
          if (zoneBoundary === b.ye) zoneBoundary = b.ye + outward * (lh * 4);
          const staticY = anchor ? anchor.y : b.ye + outward * (lh + 2);
          const ly = livePairBeside && anchor ? staticY : cramped ? (b.ye + activeBoundary) / 2 : staticY - outward * (lh + 2);
          const liveLabel = label(liveVariants, ly, positive ? green : red, 'center', {
            anchor, a: zoneBoundary, b: b.ye
          });
          b.liveLabel = { x: liveLabel.x, y: liveLabel.y, w: liveLabel.w, h: lh };
        }
        if (b.yt != null) label(['TP ' + fmt(info.target)], b.yt, green, 'left');
        else label(['TP off · RSI exit', 'TP off'], b.ye + (b.side === 1 ? -1 : 1) * (lh + 2), green, 'left');
        label(['Entry ' + fmt(info.entry)], b.ye, gold, 'left');
        label(['SL ' + fmt(info.stop)], b.ys, red, 'left');
        if (tpAnchor && b.futureProfit) futureLabels.push({ b, anchor: tpAnchor, left, right });
      }
      // Place projected results only after reserving space for every existing label,
      // keeping the existing percentage and live P/L positions unchanged.
      for (const { b, anchor, left, right } of futureLabels) {
        const text = b.futureProfit.text;
        const tw = ctx.measureText(text).width + 10;
        const gap = 3;
        const maxX = area.plotW - tw - 2;
        if (maxX < 2) continue;
        const top = Math.min(b.yt, b.ye);
        const bottom = Math.max(b.yt, b.ye);
        const inward = b.yt >= b.ye ? 1 : -1;
        const centerX = anchor.x + anchor.w / 2;
        const xs = new Set([
          anchor.x + anchor.w + gap, anchor.x - tw - gap,
          centerX - tw / 2, anchor.x, anchor.x + anchor.w - tw,
          left + 2, right - tw - 2, 2, maxX
        ]);
        for (const o of placed) {
          xs.add(o.x + o.w + gap);
          xs.add(o.x - tw - gap);
        }
        const ys = new Set([anchor.y]);
        for (let step = 1; step <= 6; step++) {
          ys.add(anchor.y + inward * step * (lh + 2));
          ys.add(anchor.y - inward * step * (lh + 2));
        }
        let best = null;
        const consider = (x0, y0) => {
          const x = clamp(x0, 2, maxX);
          const y = clamp(y0, lh / 2 + 1, area.plotH - lh / 2 - 1);
          if (placed.some(o => x < o.x + o.w + 1 && x + tw + 1 > o.x && Math.abs(y - o.y) < lh + 0.5)) return;
          const dx = Math.max(0, x - (anchor.x + anchor.w), anchor.x - (x + tw));
          const dy = Math.max(0, Math.abs(y - anchor.y) - lh);
          let score = Math.hypot(dx, dy);
          score += Math.abs(y - anchor.y) * 0.35;
          if (Math.abs(y - anchor.y) < 0.5) {
            if (x < anchor.x) score += 2; // Prefer the right-hand side when both sides are free.
          }
          // Keep the projected result near the percentage and preferably in its green zone.
          const outsideY = Math.max(0, top - (y - lh / 2)) + Math.max(0, y + lh / 2 - bottom);
          const outsideX = Math.max(0, left - x) + Math.max(0, x + tw - right);
          score += Math.min(outsideY, 40) * 0.45 + Math.min(outsideX, 120) * 0.35;
          if (!best || score < best.score) best = { x, y, score };
        };
        for (let xx = 2; xx < maxX; xx += 12) xs.add(xx);
        for (const y of ys) for (const x of xs) consider(x, y);
        if (!best) {
          for (let y = lh / 2 + 1; y <= area.plotH - lh / 2 - 1; y += lh + 2)
            for (const x of xs) consider(x, y);
        }
        if (!best) continue;
        placed.push({ x: best.x, y: best.y, w: tw });
        b.futureProfitLabel = { x: best.x, y: best.y, w: tw, h: lh };
        b.tpPercentLabel = { x: anchor.x, y: anchor.y, w: anchor.w, h: lh };
        ctx.fillStyle = b.futureProfit.net < 0 ? 'rgba(157,45,45,.95)' : 'rgba(13,105,96,.95)';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(best.x, best.y - lh / 2, tw, lh, 3);
        else ctx.rect(best.x, best.y - lh / 2, tw, lh);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(text, best.x + tw / 2, best.y + 0.5);
      }
    } finally { ctx.restore(); }
  }

  window.__paperBotPaint = function (pane, ctx, area) {
    if (!pane.candles.length || !paneMatchesLoaded(pane)) return;
    const cs = pane.candles;
    const useBt = viewingBacktest(pane);
    const trades = useBt ? backtest.account.trades : account.trades;
    const offsets = new Map();
    pane.botClosedMarkers = [];
    ctx.save();
    try {
      for (const t of trades) {
        if (!useBt && t.coin !== pane.coin) continue;
        const time = t.entryTime;
        if (!Number.isFinite(time) || time < cs[0].time) continue;
        const last = cs.length - 1;
        if (time >= cs[last].time + area.sec) continue;
        let lo = 0, hi = last;
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          if (cs[mid].time <= time) lo = mid; else hi = mid - 1;
        }
        const c = cs[lo];
        const x = pane.timeToX(c.time);
        if (x == null || x < -6 || x > area.plotW + 6) continue;
        const long = t.side === 1;
        const baseY = pane.priceToY(long ? c.low : c.high);
        if (baseY == null) continue;
        const k = lo + ':' + t.side;
        const n = offsets.get(k) || 0;
        offsets.set(k, n + 1);
        const distance = 4 + n * 7;
        ctx.fillStyle = long ? 'rgba(63,185,80,.85)' : 'rgba(248,81,73,.85)';
        ctx.beginPath();
        if (long) {
          const y = baseY + distance;
          ctx.moveTo(x, y); ctx.lineTo(x - 3.5, y + 5); ctx.lineTo(x + 3.5, y + 5);
        } else {
          const y = baseY - distance;
          ctx.moveTo(x, y); ctx.lineTo(x - 3.5, y - 5); ctx.lineTo(x + 3.5, y - 5);
        }
        ctx.closePath();
        ctx.fill();
        pane.botClosedMarkers.push({ coin: t.coin, tf: t.tf, side: t.side, time: c.time, x, y: long ? baseY + distance + 2.5 : baseY - distance - 2.5, width: 7, height: 5 });
      }
    } finally { ctx.restore(); }
    paintPositionBoxLabels(pane, ctx, area);
  };

  // Toolbar selector for the coins used by live paper trading.
  const coinBtn = document.createElement('button');
  coinBtn.type = 'button';
  coinBtn.id = 'botcoins-btn';
  coinBtn.className = 'tbtn botcoins-btn';
  coinBtn.setAttribute('aria-expanded', 'false');
  coinBtn.setAttribute('aria-controls', 'botcoins');
  coinBtn.setAttribute('aria-haspopup', 'dialog');
  coinBtn.title = 'Bot coins: choose which coins live paper trading scans';
  btn.insertAdjacentElement('afterend', coinBtn);

  const coinPop = document.createElement('section');
  coinPop.id = 'botcoins';
  coinPop.hidden = true;
  coinPop.setAttribute('role', 'dialog');
  coinPop.setAttribute('aria-labelledby', 'botcoins-title');
  coinPop.innerHTML =
    '<div class="botcoins-head"><strong id="botcoins-title">Bot coins</strong>' +
    '<div class="botcoins-bulk"><button type="button" id="botcoins-all">All</button><button type="button" id="botcoins-none">None</button></div>' +
    '<button type="button" id="botcoins-close" aria-label="Close bot coins">Done</button></div>' +
    '<div class="botcoins-list">' + scanCfg.coins.map((coin) =>
      '<label class="botcoins-item"><input type="checkbox" value="' + esc(coin) + '"><span>' + esc(coin) + '</span><small></small></label>'
    ).join('') + '</div>' +
    '<p class="botcoins-note">Changes apply immediately. Open trades on disabled coins are managed until they exit. Backtest is not affected.</p>';
  document.body.appendChild(coinPop);

  function positionCoinPopup() {
    if (coinPop.hidden) return;
    if (window.innerWidth <= 760) {
      coinPop.style.left = '';
      coinPop.style.top = '';
      return;
    }
    const r = coinBtn.getBoundingClientRect();
    const width = coinPop.offsetWidth;
    coinPop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8)) + 'px';
    coinPop.style.top = Math.max(8, Math.min(r.bottom + 6, window.innerHeight - coinPop.offsetHeight - 8)) + 'px';
  }
  function updateCoinSelector() {
    const available = availableCoins();
    const count = available.filter(coinEnabled).length;
    const text = 'Coins ' + count + '/' + available.length;
    if (coinBtn.textContent !== text) coinBtn.textContent = text;
    coinBtn.setAttribute('aria-label', 'Bot coins: ' + count + ' of ' + available.length + ' selected');
    for (const input of coinPop.querySelectorAll('input[type="checkbox"]')) {
      const on = coinEnabled(input.value);
      input.checked = on;
      const label = input.closest('label');
      label.classList.toggle('on', on);
      const managing = !on && openPositionsFor(input.value).length > 0;
      const note = managing ? 'Managing trade' : '';
      const small = label.querySelector('small');
      if (small.textContent !== note) small.textContent = note;
      label.title = managing ? input.value + ': off · managing open trade only' : input.value;
    }
  }
  function setCoinPopup(open, restoreFocus) {
    coinPop.hidden = !open;
    coinBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      updateCoinSelector();
      positionCoinPopup();
      const first = coinPop.querySelector('input') || coinPop.querySelector('button');
      if (first) first.focus({ preventScroll: true });
    } else if (restoreFocus) coinBtn.focus({ preventScroll: true });
  }
  function setSelectedCoins(list) {
    const next = new Set(scanCfg.coins.filter((coin) => list.includes(coin)));
    let changed = false;
    onScanChange();
    for (const coin of scanCfg.coins) {
      const was = selectedCoins.has(coin), now = next.has(coin);
      if (was === now) continue;
      changed = true;
      coinRevisions.set(coin, (coinRevisions.get(coin) || 0) + 1);
      for (const tf of tradingTimeframes()) {
        const key = coin + '|' + tf;
        evaluations.delete(key);
        baselines.delete(key);
        if (now && account.running && scanTf === 'all') {
          // Only candles that close after re-enabling can open a trade.
          const base = closedBucket(tf);
          baselines.set(key, base);
          account.seen[key] = base;
          const feed = feeds.get(key);
          if (feed) feed.retryAt = 0;
        }
      }
      if (!now && account.lastSignal && account.lastSignal.coin === coin) account.lastSignal = null;
    }
    if (!changed) { updateCoinSelector(); return; }
    selectedCoins = next;
    signalCache = { key: '', sig: null };
    try { localStorage.setItem(COINS_KEY, JSON.stringify(scanCfg.coins.filter((coin) => next.has(coin)))); } catch (e) { /* keep for this session */ }
    save();
    updateCoinSelector();
    render();
    redraw();
    runScan().catch((e) => console.error(e));
  }

  coinBtn.addEventListener('click', () => setCoinPopup(coinPop.hidden, false));
  $('botcoins-close').addEventListener('click', () => setCoinPopup(false, true));
  $('botcoins-all').addEventListener('click', () => setSelectedCoins(availableCoins()));
  $('botcoins-none').addEventListener('click', () => setSelectedCoins([]));
  coinPop.addEventListener('change', (e) => {
    if (!e.target.matches('input[type="checkbox"]')) return;
    setSelectedCoins([...coinPop.querySelectorAll('input[type="checkbox"]:checked')].map((input) => input.value));
  });
  document.addEventListener('click', (e) => {
    if (!coinPop.hidden && !coinPop.contains(e.target) && !coinBtn.contains(e.target)) setCoinPopup(false, false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !coinPop.hidden) {
      e.preventDefault();
      e.stopImmediatePropagation();
      setCoinPopup(false, true);
    }
  }, true);
  window.addEventListener('resize', positionCoinPopup);
  window.addEventListener('scroll', positionCoinPopup, true);
  window.addEventListener('storage', (e) => {
    if (e.key === COINS_KEY) setSelectedCoins([...savedCoinSelection()]);
  });

  $('pb-content').addEventListener('click', (e) => {
    const close = e.target.closest('[data-close-market]');
    if (!close || tab !== 'live') return;
    closeMessage = '';
    closeAtMarket(close.getAttribute('data-close-market'), close.getAttribute('data-entry-time'));
  });

  updateCoinsView = updateCoinSelector;
  updateCoinSelector();

  window.__paperBot = {
    connectMascot: (listener) => { mascotListener = listener; },
    connectMascotScan: (listener) => { mascotScanListener = listener; },
    liveEntriesEnabled: E.liveEntriesEnabled,
    mascotScan: () => mascotScan && E.liveEntriesEnabled(mascotScan.tf) && account.running && coinEnabled(mascotScan.coin) ? Object.assign({}, mascotScan) : null,
    selectedCoins: () => scanCoins(),
    account: () => account,
    backtest: () => backtest,
    // Read-only view of what the bot sees on one market, for the mascot autopilot.
    autopilotView: (coin, tf) => {
      const key = coin + '|' + tf;
      const feed = feeds.get(key);
      const positions = Object.values(account.positions || {}).filter((q) => q && q.coin && q.tf);
      const pos = account.positions[key] || null;
      const out = { coin, tf, running: !!account.running, position: pos, positions, signal: null, analysis: null };
      if (!feed || !feed.candles || !feed.candles.length || !indicators()) return out;
      try {
        const n = E.closedCount(feed.candles, tf, nowSec());
        const cs = feed.candles.slice(0, Math.max(0, n));
        if (cs.length < E.BOT_CONFIG.warmupBars) return out;
        const i = cs.length - 1;
        const prep = E.prepare(cs, tf, indicators());
        const sig = E.liveEntriesEnabled(tf) ? E.scoreAt(prep, i, indicators()) : null;
        out.signal = sig;
        const swings = E.confirmedSwings(prep.ms, i);
        // Same anchor rule as the bot's profileAt: latest confirmed swing at least 12 bars back.
        let anchor = Math.max(0, i - E.BOT_CONFIG.profileLookback);
        for (let k = swings.length - 1; k >= 0; k--) {
          if (i - swings[k].i >= 12) { anchor = swings[k].i; break; }
        }
        const prof = { anchor, avp: indicators().calcVolumeProfile(cs, cs[anchor].time, E.BOT_CONFIG.profileRows, i + 1) };
        const avp = prof.avp && !prof.avp.empty ? prof.avp : null;
        out.analysis = {
          time: cs[i].time, close: cs[i].close,
          anchorTime: cs[prof.anchor].time,
          avp: avp ? { poc: avp.poc, vah: avp.vah, val: avp.val } : null,
          swings: swings.slice(-8).map((w) => ({ i: w.i, time: cs[w.i].time, kind: w.kind, price: w.price, label: w.label || null })),
          zones: tf === '1m' ? E.heatZonesAt(prep, i).map((z) => ({ type: z.type, low: z.low, high: z.high, time: z.time })) : [],
          stDir: prep.st && prep.st.dir ? prep.st.dir[i] : 0,
        };
      } catch (e) { /* autopilot falls back to scan text */ }
      return out;
    },
    tick,
    render,
    scanState: () => ({
      tf: scanTf,
      scanning,
      feeds: [...feeds.entries()].map(([key, f]) => ({ key, loadedClose: f.loadedClose, candles: f.candles ? f.candles.length : 0, error: f.error || null })),
      signals: Object.fromEntries([...evaluations.entries()].map(([key, sig]) => [key, { time: sig.time, side: sig.side, longGroups: sig.longGroups, shortGroups: sig.shortGroups, blockers: sig.blockers }])),
      quotes: Object.fromEntries(quotes),
    }),
  };

  // React promptly when the user switches the highlighted chart or its timeframe.
  document.addEventListener('toggle', (e) => {
    if (e.target && e.target.id === 'pb-all-signals') {
      allSignalsOpen = !!e.target.open;
      const box = $('pb-content');
      if (box) box.__html = null;
    }
  }, true);

  document.addEventListener('click', () => {
    setTimeout(() => {
      if (!charts()) return;
      const desired = account.running ? 'all' : null;
      if (desired !== scanTf) tick();
    }, 0);
  });

  setInterval(tick, E.BOT_CONFIG.scan.tickMs);
  setTimeout(tick, 800);
  render();
})();
