/* Paper trading bot: simulation only. No exchange accounts, keys or orders. */
(function (root) {
  'use strict';

  // One place to tune the paper bot. Change values here; the rules below read them.
  const BOT_CONFIG = {
    startBalance: 1000,
    leverage: 2,
    riskFraction: 0.01,       // share of balance risked if the stop is hit, including fees
    feeRate: 0.001,           // 0.10% of notional per side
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
    emaCrossLookback: 20,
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
    ruleRsiMomentum(ctx);
    ruleRsiDivergence(ctx);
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
    if (side && ctx.htf.dir && ctx.htf.dir !== side) {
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
    if (side) {
      plan = planTrade(cs, i, side, atr, swings, ctx.vp, ctx.patterns);
      if (!plan) { blockers.push('No stop or the next key level blocks a 1:2 target'); side = 0; }
    }

    return {
      i, time: c.time, side,
      longGroups, shortGroups, longNames, shortNames,
      reasons: ctx.reasons, blockers, plan, htf: ctx.htf, atr,
      groups: { trend: ctx.groups.trend || 0, momentum: ctx.groups.momentum || 0, volume: ctx.groups.volume || 0, location: ctx.groups.location || 0, trigger: ctx.groups.trigger || 0 },
    };
  }

  function planTrade(cs, i, side, atr, swings, vp, patterns) {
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

  function sizePosition(equity, entry, stop) {
    const riskCash = equity * RISK_FRAC;
    const perUnit = Math.abs(entry - stop) + entry * FEE_RATE + stop * FEE_RATE;
    if (!(perUnit > 0) || !(equity > 0)) return { qty: 0, riskCash, notional: 0 };
    let qty = riskCash / perUnit;
    const maxNotional = equity * LEVERAGE;
    if (qty * entry > maxNotional) qty = maxNotional / entry;
    return { qty, riskCash, notional: qty * entry, perUnit };
  }

  function tradePnl(side, entry, exit, qty) {
    const gross = side * (exit - entry) * qty;
    const fees = FEE_RATE * qty * entry + FEE_RATE * qty * exit;
    return { gross, fees, net: gross - fees };
  }

  function manageBar(pos, bar) {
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

  function closePosition(account, key, pos, price, time, reason) {
    const pnl = tradePnl(pos.side, pos.entry, price, pos.qty);
    account.balance += pnl.net;
    const trade = {
      coin: pos.coin, tf: pos.tf, side: pos.side,
      entry: pos.entry, exit: price, sl: pos.stop, tp: pos.target,
      qty: pos.qty, entryTime: pos.entryTime, exitTime: time,
      pnl: pnl.net, fees: pnl.fees, gross: pnl.gross,
      reason: pos.reason, exitReason: reason,
    };
    account.trades.push(trade);
    delete account.positions[key];
    account.cooldown[key] = time;
    return trade;
  }

  function openPosition(account, coin, tf, signal) {
    const key = coin + '|' + tf;
    if (account.positions[key]) return null;
    const sized = sizePosition(account.balance, signal.plan.entry, signal.plan.stop);
    if (!(sized.qty > 0)) return null;
    const pos = {
      coin, tf, side: signal.side,
      entry: signal.plan.entry, stop: signal.plan.stop, target: signal.plan.target,
      qty: sized.qty, entryTime: signal.time, entryIndex: signal.i,
      reason: signal.reasons.filter((r) => r.side === signal.side).map((r) => r.text).slice(0, 6),
      rr: signal.plan.rr,
    };
    account.positions[key] = pos;
    return pos;
  }

  function emptyAccount() {
    return {
      version: 1,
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
        const hit = manageBar(pos, closed[i]);
        if (hit) {
          closePosition(account, key, pos, hit.price, closed[i].time, hit.reason);
          lastExit = i;
        }
      }
      const sig = scoreAt(prep, i, ind);
      if (i === closed.length - 1 || sig.side) signals.push(sig);
      if (!account.positions[key] && sig.side && i - lastExit >= COOLDOWN_BARS && i < closed.length - 1) {
        const opened = openPosition(account, 'BT', tf, sig);
        if (opened) opened.entryIndex = i;
      } else if (!account.positions[key] && sig.side && i === closed.length - 1 && i - lastExit >= COOLDOWN_BARS) {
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

  const Engine = {
    BOT_CONFIG, START_BALANCE, LEVERAGE, RISK_FRAC, FEE_RATE, MIN_RR, COOLDOWN_BARS, STORE_KEY,
    atrSeries, closedCount, aggregateHigher, candleSignals, detectPatterns,
    prepare, scoreAt, planTrade, sizePosition, tradePnl, manageBar,
    closePosition, openPosition, emptyAccount, backtest, summarize, confirmedSwings,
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
    '<p class="pb-note">Simulation only. No exchange account, keys or real orders. The bot only runs while this page is open, and it trades the coin and timeframe of the highlighted chart.</p>' +
    '<div class="pb-actions">' +
    '<button type="button" class="pb primary" id="pb-start">Start</button>' +
    '<button type="button" class="pb" id="pb-stop">Stop</button>' +
    '<button type="button" class="pb" id="pb-backtest">Backtest</button>' +
    '<button type="button" class="pb danger" id="pb-reset">Reset</button>' +
    '</div>' +
    '<div class="pb-confirm" id="pb-confirm" hidden>Reset the paper account to 1000 and clear its trade history? Backtest results are not affected.' +
    '<div class="pb-actions" style="margin:6px 0 0"><button type="button" class="pb danger" id="pb-reset-yes">Reset account</button><button type="button" class="pb" id="pb-reset-no">Cancel</button></div></div>' +
    '<div class="pb-tabs" role="tablist"><button type="button" class="pb" id="pb-tab-live" aria-pressed="true">Live paper</button><button type="button" class="pb" id="pb-tab-bt" aria-pressed="false">Backtest</button></div>' +
    '<div id="pb-content"></div></div>';
  document.body.appendChild(panel);

  const $ = (id) => document.getElementById(id);
  let account = load();
  let tab = 'live';
  let backtest = null;
  let collapsed = false;
  let signalCache = { key: '', sig: null };
  let confirmReset = false;

  function load() {
    try {
      const raw = localStorage.getItem(E.STORE_KEY);
      if (!raw) return E.emptyAccount();
      const s = JSON.parse(raw);
      const a = E.emptyAccount();
      if (!s || typeof s !== 'object') return a;
      a.running = !!s.running;
      a.balance = isFinite(s.balance) ? +s.balance : E.START_BALANCE;
      a.trades = Array.isArray(s.trades) ? s.trades : [];
      a.positions = s.positions && typeof s.positions === 'object' ? s.positions : {};
      a.cooldown = s.cooldown && typeof s.cooldown === 'object' ? s.cooldown : {};
      a.seen = s.seen && typeof s.seen === 'object' ? s.seen : {};
      a.lastSignal = s.lastSignal || null;
      return a;
    } catch (e) { return E.emptyAccount(); }
  }
  function save() {
    try { localStorage.setItem(E.STORE_KEY, JSON.stringify(account)); } catch (e) { /* ignore quota */ }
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
    for (const p of c.panes) {
      if (!ready(p)) continue;
      marks[keyOf(p)] = p.candles[p.candles.length - 1].close;
    }
    return marks;
  }

  function latestClosedIndex(p) {
    const n = E.closedCount(p.candles, p.tf, nowSec());
    return n - 1;
  }

  function signalFor(p) {
    if (!ready(p) || !indicators()) return null;
    const i = latestClosedIndex(p);
    if (i < E.BOT_CONFIG.warmupBars) return null;
    const key = keyOf(p) + '|' + p.candles[i].time + '|' + p.candles.length;
    if (signalCache.key === key) return signalCache.sig;
    const closed = p.candles.slice(0, i + 1);
    const prep = E.prepare(closed, p.tf, indicators());
    const sig = E.scoreAt(prep, i, indicators());
    signalCache = { key, sig };
    return sig;
  }

  function cooldownOk(key, time, tf) {
    const last = account.cooldown[key];
    if (!last) return true;
    const sec = ({ '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1D': 86400 })[tf] || 3600;
    return time - last >= E.COOLDOWN_BARS * sec;
  }

  function managePane(p) {
    if (!ready(p)) return false;
    const key = keyOf(p);
    const pos = account.positions[key];
    if (!pos) return false;
    let changed = false;
    const closedN = E.closedCount(p.candles, p.tf, nowSec());
    for (let i = 0; i < p.candles.length; i++) {
      const bar = p.candles[i];
      if (bar.time <= pos.entryTime) continue;
      const isClosed = i < closedN;
      // Closed candles after entry, plus the live candle while the page is open.
      if (!isClosed && i !== p.candles.length - 1) continue;
      const hit = E.manageBar(pos, bar);
      if (hit) {
        E.closePosition(account, key, pos, hit.price, bar.time, hit.reason);
        changed = true;
        break;
      }
      if (!isClosed) break;
    }
    return changed;
  }

  function processActive() {
    const p = activePane();
    if (!account.running || !ready(p) || !indicators()) return false;
    const key = keyOf(p);
    const i = latestClosedIndex(p);
    if (i < 0) return false;
    const t = p.candles[i].time;
    const seen = account.seen[key];
    if (seen == null) { account.seen[key] = t; return true; }
    if (t <= seen) return false;
    let changed = false;
    const closed = p.candles.slice(0, i + 1);
    // Walk newly closed candles in order.
    let start = 0;
    for (let k = 0; k < closed.length; k++) if (closed[k].time > seen) { start = k; break; }
    const prep = E.prepare(closed, p.tf, indicators());
    for (let k = start; k < closed.length; k++) {
      if (closed[k].time <= seen) continue;
      if (account.positions[key] && k > (account.positions[key].entryIndex || -1)) {
        const hit = E.manageBar(account.positions[key], closed[k]);
        if (hit) { E.closePosition(account, key, account.positions[key], hit.price, closed[k].time, hit.reason); changed = true; }
      }
      if (!account.positions[key] && k >= E.BOT_CONFIG.warmupBars && cooldownOk(key, closed[k].time, p.tf)) {
        const sig = E.scoreAt(prep, k, indicators());
        account.lastSignal = { coin: p.coin, tf: p.tf, time: sig.time, side: sig.side, longGroups: sig.longGroups, shortGroups: sig.shortGroups, reasons: sig.reasons, blockers: sig.blockers };
        if (sig.side && sig.plan) {
          const pos = E.openPosition(account, p.coin, p.tf, sig);
          if (pos) { pos.entryIndex = k; changed = true; }
        }
      }
      account.seen[key] = closed[k].time;
      changed = true;
    }
    return changed;
  }

  function tick() {
    if (!charts()) return;
    let changed = false;
    for (const p of charts().panes) {
      if (p.isVisible && !p.isVisible()) continue;
      if (managePane(p)) changed = true;
    }
    if (processActive()) changed = true;
    if (changed) { save(); render(); redraw(); }
    else if (!panel.hidden) render(true);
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

  function positionHtml(pos, mark) {
    if (!pos) return '<div class="pb-box">No open position on this chart.</div>';
    const side = pos.side === 1 ? 'Long' : 'Short';
    let open = '';
    if (mark != null) {
      const u = E.tradePnl(pos.side, pos.entry, mark, pos.qty).net;
      open = ' · Open P/L <b class="' + (u >= 0 ? 'up' : 'down') + '">' + signed(u) + '</b>';
    }
    return '<div class="pb-box"><b class="' + (pos.side === 1 ? 'up' : 'down') + '">' + side + '</b> ' + esc(pos.coin) + ' ' + esc(pos.tf) +
      '<br>Entry ' + fmt(pos.entry) + ' · SL ' + fmt(pos.stop) + ' · TP ' + fmt(pos.target) +
      '<br>Qty ' + (pos.qty < 1 ? pos.qty.toFixed(4) : pos.qty.toFixed(3)) + ' · R:R 1:' + (pos.rr || 2).toFixed(2) + open + '</div>';
  }

  function reasonsHtml(sig, title) {
    if (!sig) return '<h3>' + title + '</h3><div class="pb-box">Waiting for enough closed candles.</div>';
    const side = sig.side === 1 ? 'Long' : sig.side === -1 ? 'Short' : 'No entry';
    const items = (sig.reasons || []).map((r) => '<li class="' + (r.side > 0 ? 'up' : r.side < 0 ? 'down' : '') + '">' + esc(r.text) + '</li>').join('');
    const blocks = (sig.blockers || []).map((b) => '<li>' + esc(b) + '</li>').join('');
    return '<h3>' + title + '</h3><div class="pb-box"><b>' + side + '</b> · long groups ' + sig.longGroups + ' · short groups ' + sig.shortGroups +
      '<ul>' + items + '</ul>' + (blocks ? '<div>Blocked:</div><ul>' + blocks + '</ul>' : '') + '</div>';
  }

  function historyHtml(trades) {
    if (!trades.length) return '<div class="pb-box">No closed trades yet.</div>';
    const rows = trades.slice().reverse().slice(0, 40).map((t) =>
      '<tr><td>' + esc(t.coin) + ' ' + esc(t.tf) + '</td><td class="' + (t.side === 1 ? 'up' : 'down') + '">' + (t.side === 1 ? 'Long' : 'Short') +
      '</td><td>' + fmt(t.entry) + '</td><td>' + fmt(t.exit) + '</td><td class="' + (t.pnl >= 0 ? 'up' : 'down') + '">' + signed(t.pnl) +
      '</td><td>' + esc(t.exitReason || '') + '</td></tr>').join('');
    return '<div class="pb-hist"><table><thead><tr><th>Market</th><th>Side</th><th>Entry</th><th>Exit</th><th>P/L</th><th>Exit</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function render(soft) {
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
    if (panel.hidden || collapsed) return;
    const box = $('pb-content');
    if (tab === 'backtest') {
      if (!backtest) {
        box.innerHTML = '<div class="pb-box">Run Backtest to replay the same rules on the loaded history of the highlighted chart. Results stay separate from the live paper account.</div>';
        return;
      }
      const sum = E.summarize(backtest.account, backtest.open ? { [backtest.open.coin + '|' + backtest.open.tf]: backtest.mark } : {});
      box.innerHTML = '<div class="pb-box">Backtest · ' + esc(backtest.coin) + ' ' + esc(backtest.tf) + ' · ' + backtest.bars + ' closed candles. Separate from the live paper account.</div>' +
        statsHtml(sum) +
        '<h3>Open at the end</h3>' + positionHtml(backtest.open, backtest.mark) +
        reasonsHtml(backtest.lastSignal, 'Latest closed-candle signal') +
        '<h3>Trade history</h3>' + historyHtml(backtest.account.trades);
      return;
    }
    const sum = E.summarize(account, marksFor());
    const key = p ? keyOf(p) : '';
    const pos = p ? account.positions[key] : null;
    const mark = p && ready(p) ? p.candles[p.candles.length - 1].close : null;
    const sig = p ? signalFor(p) : null;
    box.innerHTML = '<div class="pb-box">' + (account.running ? 'Running' : 'Stopped') + ' · start 1000 · 2x leverage · 1% risk · 0.10% fee per side</div>' +
      statsHtml(sum) +
      '<h3>Open position</h3>' + positionHtml(pos, mark) +
      reasonsHtml(sig, 'Latest signal') +
      '<h3>Trade history</h3>' + historyHtml(account.trades);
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
    const p = activePane();
    if (ready(p)) {
      const i = latestClosedIndex(p);
      if (i >= 0) account.seen[keyOf(p)] = p.candles[i].time;
    }
    save(); render(); redraw();
  });
  $('pb-stop').addEventListener('click', () => { account.running = false; save(); render(); });
  $('pb-reset').addEventListener('click', () => { confirmReset = true; collapsed = false; render(); });
  $('pb-reset-no').addEventListener('click', () => { confirmReset = false; render(); });
  $('pb-reset-yes').addEventListener('click', () => {
    account = E.emptyAccount();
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

  window.__paperBotPaint = function (pane, ctx, area) {
    const key = keyOf(pane);
    const useBt = tab === 'backtest' && backtest && backtest.coin === pane.coin && backtest.tf === pane.tf;
    const trades = useBt ? backtest.account.trades : account.trades.filter((t) => t.coin === pane.coin && t.tf === pane.tf);
    const pos = useBt ? backtest.open : account.positions[key];
    const xOf = (t) => pane.timeToX(t);
    const yOf = (price) => pane.priceToY(price);
    ctx.save();
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    function line(t1, t2, price, color, label) {
      const y = yOf(price);
      let x1 = xOf(t1), x2 = xOf(t2);
      if (y == null || x1 == null || x2 == null) return;
      if (x2 < x1) { const tmp = x1; x1 = x2; x2 = tmp; }
      if (x2 < 0 || x1 > area.plotW || y < 0 || y > area.plotH) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.moveTo(x1, y + 0.5); ctx.lineTo(Math.max(x2, x1 + 8), y + 0.5); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = color;
      ctx.textAlign = 'left';
      ctx.fillText(label, Math.min(Math.max(x1 + 4, 4), area.plotW - 70), y - 7);
    }
    function marker(t, price, side, kind) {
      const x = xOf(t), y = yOf(price);
      if (x == null || y == null) return;
      ctx.fillStyle = kind === 'exit' ? '#f7b731' : side === 1 ? '#3fb950' : '#f85149';
      ctx.beginPath();
      if (kind === 'exit') {
        ctx.moveTo(x, y - 5); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 5); ctx.lineTo(x - 5, y);
      } else if (side === 1) {
        ctx.moveTo(x, y + 8); ctx.lineTo(x - 5, y + 16); ctx.lineTo(x + 5, y + 16);
      } else {
        ctx.moveTo(x, y - 8); ctx.lineTo(x - 5, y - 16); ctx.lineTo(x + 5, y - 16);
      }
      ctx.closePath(); ctx.fill();
    }
    for (const t of trades) {
      marker(t.entryTime, t.entry, t.side, 'entry');
      marker(t.exitTime, t.exit, t.side, 'exit');
    }
    const levelTrade = pos || (trades.length ? trades[trades.length - 1] : null);
    if (levelTrade) {
      const end = pos
        ? (pane.candles.length ? pane.candles[pane.candles.length - 1].time : pos.entryTime)
        : levelTrade.exitTime;
      const stop = pos ? pos.stop : levelTrade.sl;
      const target = pos ? pos.target : levelTrade.tp;
      line(levelTrade.entryTime, end, levelTrade.entry, 'rgba(247,183,49,.9)', 'Entry ' + fmt(levelTrade.entry));
      line(levelTrade.entryTime, end, stop, 'rgba(248,81,73,.95)', 'SL ' + fmt(stop));
      line(levelTrade.entryTime, end, target, 'rgba(63,185,80,.95)', 'TP ' + fmt(target));
      if (pos) marker(pos.entryTime, pos.entry, pos.side, 'entry');
    }
    ctx.restore();
  };

  window.__paperBot = {
    account: () => account,
    backtest: () => backtest,
    tick,
    render,
  };

  // If the bot was left running, do not trade candles that closed while the page was closed.
  if (account.running) {
    const p = activePane();
    if (ready(p)) {
      const i = latestClosedIndex(p);
      if (i >= 0) account.seen[keyOf(p)] = Math.max(account.seen[keyOf(p)] || 0, p.candles[i].time);
    }
  }
  setInterval(tick, 2000);
  setTimeout(tick, 800);
  render();
})();

