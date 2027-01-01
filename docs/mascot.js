
/* Saturn: a decorative mascot that only reads the Paper Bot state. */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  function init() {
    const bot = window.__paperBot;
    const panel = document.getElementById('paperbot');
    if (!bot || !bot.connectMascot || !panel || !document.getElementById('grid')) return;

    const KEY = 'cn_charts_saturn_mascot_v1';
    const ap = { on: false }; // autopilot state, filled in below
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = true;
    try { visible = localStorage.getItem(KEY) !== '0'; } catch (e) { /* use default */ }

    const toggle = document.createElement('label');
    toggle.className = 'sm-toggle';
    toggle.innerHTML = '<input type="checkbox" id="pb-mascot"><span class="sm-toggle-icon" aria-hidden="true"></span>Show Saturn mascot';
    const input = toggle.querySelector('input');
    input.checked = visible;
    panel.querySelector('.pb-actions').insertAdjacentElement('afterend', toggle);

    // Eight evenly spaced tentacles behind the body. SVG morphs each whole
    // curved path so the tentacle bends smoothly instead of moving as a rigid leg.
    const tentacleFrames = ["M0 -28Q8.4 -27.5 8.2 -29Q8.1 -30.6 8.1 -32.3Q8.1 -34 8.1 -36.2Q8 -38.4 7.5 -40.9Q7.1 -43.4 6 -45.6Q5 -47.7 4 -49.3Q2.9 -50.8 2.4 -51.6Q1.8 -52.5 1.8 -53.2Q1.7 -53.8 2.6 -55.3Q3.6 -56.7 5.7 -58.4Q7.7 -60.2 8.3 -60.9Q8.9 -61.5 9.2 -61.1Q9.5 -60.7 10.7 -60.8Q11.9 -60.8 12.3 -62.2Q12.7 -63.7 11.2 -65.3Q9.7 -66.9 7.1 -66.3Q4.5 -65.8 1.6 -64.1Q-1.3 -62.3 -3.5 -60.2Q-5.7 -58.2 -6.7 -55.3Q-7.7 -52.5 -7.4 -49.9Q-7 -47.2 -6.4 -45.2Q-5.7 -43.3 -5.5 -41.9Q-5.3 -40.6 -5.5 -39.6Q-5.7 -38.6 -6.1 -37.3Q-6.5 -36 -7.1 -34.2Q-7.6 -32.4 -8 -30.5Q-8.4 -28.5 0 -28Z", "M0 -28Q8.4 -28.3 8.1 -29.8Q7.7 -31.3 7.6 -32.5Q7.5 -33.8 7.6 -35.4Q7.7 -37 7.9 -39.1Q8.1 -41.3 7.8 -43.9Q7.6 -46.4 6.6 -48.7Q5.6 -50.9 4.6 -52.6Q3.5 -54.3 2.8 -55.4Q2.1 -56.5 1.8 -57.2Q1.6 -57.9 2.3 -59.2Q3 -60.4 3.4 -61Q3.8 -61.5 4.1 -61.1Q4.4 -60.7 5.6 -60.8Q6.8 -60.8 7.2 -62.2Q7.7 -63.7 6.2 -65.3Q4.6 -66.9 1.8 -66.2Q-1 -65.6 -3.1 -63.3Q-5.2 -61.1 -5.8 -58.3Q-6.4 -55.5 -5.9 -53.1Q-5.4 -50.7 -4.8 -48.9Q-4.2 -47.1 -4.1 -45.8Q-3.9 -44.6 -4.2 -43.6Q-4.5 -42.7 -5.1 -41.4Q-5.6 -40 -6.3 -38.1Q-7 -36.2 -7.5 -34Q-8 -31.7 -8.2 -29.7Q-8.4 -27.7 0 -28Z", "M0 -28Q8.4 -28.9 7.9 -30.5Q7.5 -32.1 7.1 -33.5Q6.8 -34.8 6.7 -35.9Q6.5 -37.1 6.7 -38.5Q6.9 -40 7.4 -42Q7.8 -44 8 -46.4Q8.1 -48.8 7.6 -51.2Q7.2 -53.6 6.2 -55.6Q5.2 -57.6 4.3 -59Q3.4 -60.4 2.8 -60.9Q2.2 -61.3 2.2 -61.4Q2.2 -61.5 2.5 -61.1Q2.8 -60.7 4 -60.8Q5.2 -60.8 5.6 -62.2Q6 -63.7 4.5 -65.3Q3 -66.9 -0.2 -65.8Q-3.3 -64.7 -3.6 -61.6Q-3.9 -58.6 -3.3 -56.5Q-2.8 -54.4 -2.5 -52.9Q-2.2 -51.4 -2.3 -50.3Q-2.5 -49.2 -3 -48.1Q-3.4 -47 -4.2 -45.5Q-5.1 -44 -6 -42Q-6.8 -39.9 -7.4 -37.6Q-7.9 -35.2 -8.1 -33Q-8.2 -30.9 -8.3 -29Q-8.4 -27.1 0 -28Z", "M0 -28Q8.4 -28.5 8 -30.5Q7.6 -32.4 7.1 -34.2Q6.5 -36 6.1 -37.3Q5.7 -38.6 5.5 -39.6Q5.3 -40.6 5.5 -41.9Q5.7 -43.2 6.3 -44.9Q6.9 -46.6 7.6 -48.7Q8.4 -50.8 8.7 -53.3Q9 -55.8 8.5 -58.1Q7.9 -60.5 6.9 -61.2Q5.9 -61.8 5.8 -61.7Q5.7 -61.5 6 -61.1Q6.3 -60.7 7.5 -60.8Q8.7 -60.8 9.1 -62.2Q9.5 -63.7 8 -65.3Q6.5 -66.9 3.2 -65.5Q-0.1 -64.2 0.3 -61.3Q0.7 -58.5 0.6 -57.4Q0.5 -56.2 -0 -55.2Q-0.5 -54.2 -1.6 -52.8Q-2.6 -51.4 -3.8 -49.6Q-5 -47.8 -6 -45.6Q-7.1 -43.4 -7.5 -40.9Q-8 -38.4 -8.1 -36.2Q-8.1 -34 -8.1 -32.3Q-8.1 -30.6 -8.2 -29Q-8.4 -27.5 0 -28Z", "M0 -28Q8.4 -27.7 8.2 -29.7Q8 -31.7 7.5 -34Q7 -36.2 6.3 -38.1Q5.6 -40 5.1 -41.4Q4.5 -42.7 4.2 -43.6Q3.9 -44.5 4 -45.5Q4.1 -46.5 4.9 -48Q5.7 -49.5 7 -51.5Q8.4 -53.4 9.5 -55.7Q10.7 -58 10.6 -59.5Q10.5 -60.9 10.6 -61.2Q10.8 -61.5 11 -61.1Q11.3 -60.7 12.6 -60.8Q13.8 -60.8 14.2 -62.2Q14.6 -63.7 13.1 -65.3Q11.6 -66.9 8.6 -66Q5.5 -65.1 4.7 -63Q3.8 -61 2.7 -59.8Q1.6 -58.6 -0.1 -57Q-1.8 -55.5 -3.5 -53.5Q-5.3 -51.5 -6.4 -49Q-7.6 -46.5 -7.8 -43.9Q-8.1 -41.3 -7.9 -39.1Q-7.7 -37 -7.6 -35.4Q-7.5 -33.8 -7.6 -32.5Q-7.7 -31.3 -8.1 -29.8Q-8.4 -28.3 0 -28Z", "M0 -28Q8.4 -27.1 8.3 -29Q8.2 -30.9 8.1 -33Q7.9 -35.2 7.4 -37.6Q6.8 -39.9 6 -42Q5.1 -44 4.3 -45.5Q3.5 -46.9 3 -47.7Q2.6 -48.5 2.6 -49.2Q2.6 -50 3.6 -51.5Q4.5 -52.9 6.3 -54.8Q8.2 -56.7 9.8 -58.5Q11.4 -60.3 11.9 -60.9Q12.4 -61.5 12.7 -61.1Q13 -60.7 14.2 -60.8Q15.4 -60.8 15.8 -62.2Q16.2 -63.7 14.7 -65.3Q13.2 -66.9 10.5 -66.3Q7.8 -65.7 5.5 -64Q3.2 -62.3 0.9 -60.7Q-1.4 -59.1 -3.5 -57Q-5.6 -55 -6.8 -52.3Q-8 -49.5 -7.9 -46.8Q-7.8 -44.1 -7.4 -42Q-6.9 -40 -6.7 -38.5Q-6.5 -37.1 -6.7 -35.9Q-6.8 -34.8 -7.1 -33.5Q-7.5 -32.1 -7.9 -30.5Q-8.4 -28.9 0 -28Z"];
    const tentacleDelays = [0, .65, 1.3, 1.95, .3, 1.6, .95, 2.25];
    let tentacles = '';
    for (let n = 0; n < 8; n++) {
      tentacles +=
        '<g class="sm-tentacle" transform="translate(48 43.6) rotate(' + (22.5 + n * 45) + ')">' +
        '<path d="' + tentacleFrames[0] + '">' +
        '<animate attributeName="d" dur="2.6s" begin="-' + tentacleDelays[n] + 's" repeatCount="indefinite" calcMode="linear" values="' + tentacleFrames.join(';') + ';' + tentacleFrames[0] + '"/>' +
        '</path></g>';
    }
    function planetRing(front) {
      const all = front ? 'M-59 0A59 16 0 0 0 59 0' : 'M-59 0A59 16 0 0 1 59 0';
      const left = front ? 'M-59 0A59 16 0 0 0 0 16' : 'M-59 0A59 16 0 0 1 0 -16';
      const right = front ? 'M0 16A59 16 0 0 0 59 0' : 'M0 -16A59 16 0 0 1 59 0';
      const outer = front ? 'M-65 0A65 21 0 0 0 65 0' : 'M-65 0A65 21 0 0 1 65 0';
      return '<g class="sm-ring ' + (front ? 'sm-ring-front' : 'sm-ring-back') + '" transform="translate(48 51) rotate(-16)" fill="none" stroke-linecap="round">' +
        '<path class="sm-ring-main" d="' + all + '" stroke-width="5.5"/>' +
        '<path class="sm-ring-outer" d="' + outer + '" stroke-width="2"/>' +
        '<path class="sm-ring-left" d="' + left + '" stroke-width="5.5"/>' +
        '<path class="sm-ring-right" d="' + right + '" stroke-width="5.5"/>' +
        '<path class="sm-ring-shine" pathLength="100" d="' + all + '" stroke-width="2.2"/>' +
        '</g>';
    }
    const eyePlace = [[47.5, 43.6], [64, 39.1]];
    let normalEyes = '', happyEyes = '', sadEyes = '';
    eyePlace.forEach(([ex, ey], n) => {
      const place = '<g transform="translate(' + ex + ' ' + ey + ') rotate(-27)">';
      normalEyes += place + '<rect class="sm-eye" x="-4.6" y="-9.4" width="9.2" height="18.8" rx="4.6" fill="#fff"/></g>';
      happyEyes += place + '<path d="M-5.5 3Q0 -7.5 5.5 3" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/></g>';
      sadEyes += '<g transform="translate(' + ex + ' ' + (ey + 2) + ')"><path d="' + (n === 0 ? 'M-5.5 2Q-1 1.5 5 -3' : 'M-5 -3Q1 1.5 5.5 2') + '" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/></g>';
    });
    const el = document.createElement('div');
    el.id = 'saturn-mascot';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML =
      '<div class="sm-bubble" hidden></div>' +
      '<div class="sm-react"><div class="sm-float">' +
      '<svg viewBox="-14 -18 140 124" xmlns="http://www.w3.org/2000/svg" focusable="false">' +
      planetRing(false) +
      '<g fill="#2a92fe">' +
      tentacles +
      '<path class="sm-body" d="M81.1 31.8Q86.6 43.6 87.3 46.2Q88.0 48.9 87.7 50.2Q87.4 51.6 86.5 53.5Q85.6 55.4 75.8 67.3Q66.0 79.1 64.4 80.2Q62.8 81.2 60.4 81.8Q58.0 82.4 43.5 78.7Q29.0 75.1 27.7 74.5Q26.3 73.9 24.8 72.7Q23.2 71.5 21.4 68.5Q19.5 65.4 14.4 54.5Q9.3 43.6 8.8 42.2Q8.3 40.8 8.2 38.9Q8.1 36.9 9.6 33.9Q11.0 30.9 17.6 22.6Q24.3 14.3 27.1 11.2Q29.9 8.1 32.3 6.7Q34.8 5.3 37.1 5.1Q39.4 4.9 53.1 8.5Q66.9 12.1 69.8 13.9Q72.7 15.6 74.1 17.8Q75.5 20.0 81.1 31.8Z"/>' +
      '</g>' +
      planetRing(true) +
      '<g class="sm-eyes"><g class="sm-eye-lids"><g class="sm-blink">' +
      '<g class="sm-eye-normal">' + normalEyes + '</g>' +
      '<g class="sm-eye-happy">' + happyEyes + '</g>' +
      '<g class="sm-eye-sad">' + sadEyes + '</g>' +
      '</g></g></g>' +
      '<g transform="translate(5 1)"><g class="sm-lens">' +
      '<path d="M95 57L80 66" fill="none" stroke="#f7b731" stroke-width="6" stroke-linecap="round"/>' +
      '<path fill="#f7b731" fill-rule="evenodd" d="M98 33A13 13 0 1 0 98 59A13 13 0 1 0 98 33ZM98 38A8 8 0 1 1 98 54A8 8 0 1 1 98 38Z"/>' +
      '</g>' +
      '</g>' +
      '<g transform="translate(13 -15)"><g class="sm-sleep" fill="#a9cfff"><path d="M86 8h10v2.5l-6 6.5h6V20H85.5v-2.5l6-6.5H86Z"/><path d="M99 0h7v2l-4 4.5h4V9h-7V7l4-4.5h-4Z"/></g></g>' +
      '</svg></div></div>';
    document.body.appendChild(el);
    const svgEl = el.querySelector('svg');

    // ---- Saturn orb look (charts47): blue orb, dark eyes, fuzzy blue aura. Visual only. ----
    const orbC = { x: 48, y: 43.6 };
    let orbSpikes = '';
    const SPIKES = 44;
    for (let n = 0; n < SPIKES; n++) {
      const a = (n / SPIKES) * Math.PI * 2 + (n % 2) * .03;
      const inner = 27.5;
      const len = 7 + ((n * 7) % 5) * 1.6 + (n % 3) * 1.1;
      const half = .034 + (n % 3) * .008;
      const pt = (r, ang) => (orbC.x + Math.cos(ang) * r).toFixed(1) + ' ' + (orbC.y + Math.sin(ang) * r).toFixed(1);
      orbSpikes += '<path d="M' + pt(inner, a - half) + 'Q' + pt(inner + len * .6, a - half * .4) + ' ' + pt(inner + len, a + .05) +
        'Q' + pt(inner + len * .6, a + half * .4) + ' ' + pt(inner, a + half) + 'Z"/>';
    }
    let orbWisps = '';
    for (let n = 0; n < 7; n++) {
      const a = (n / 7) * Math.PI * 2 + .4;
      const r0 = 30, r1 = 40 + (n % 3) * 3;
      const sx = orbC.x + Math.cos(a) * r0, sy = orbC.y + Math.sin(a) * r0;
      const ex = orbC.x + Math.cos(a + .35) * r1, ey = orbC.y + Math.sin(a + .35) * r1;
      const cx = orbC.x + Math.cos(a + .05) * (r1 + 4), cy = orbC.y + Math.sin(a + .05) * (r1 + 4);
      orbWisps += '<path d="M' + sx.toFixed(1) + ' ' + sy.toFixed(1) + 'Q' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + ex.toFixed(1) + ' ' + ey.toFixed(1) + '"/>';
    }
    const orbMarkup =
      '<defs>' +
      '<radialGradient id="sm-orb-grad" cx="38%" cy="32%" r="72%">' +
      '<stop offset="0" stop-color="#bfe2ff"/><stop offset=".28" stop-color="#5fb0ff"/><stop offset=".62" stop-color="#2a92fe"/><stop offset="1" stop-color="#1257b8"/>' +
      '</radialGradient>' +
      '<radialGradient id="sm-orb-glow" cx="50%" cy="50%" r="50%">' +
      '<stop offset="0" stop-color="#4aa6ff" stop-opacity=".55"/><stop offset=".55" stop-color="#2a92fe" stop-opacity=".28"/><stop offset="1" stop-color="#2a92fe" stop-opacity="0"/>' +
      '</radialGradient>' +
      '<filter id="sm-orb-soft" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="1.6"/></filter>' +
      '</defs>' +
      '<g class="sm-orb" pointer-events="none">' +
      '<g class="sm-orb-aura">' +
      '<circle class="sm-orb-halo" cx="' + orbC.x + '" cy="' + orbC.y + '" r="50" fill="url(#sm-orb-glow)"/>' +
      '<g class="sm-orb-spikes" fill="#4aa6ff" filter="url(#sm-orb-soft)">' + orbSpikes + '</g>' +
      '<g class="sm-orb-wisps" fill="none" stroke="#6db8ff" stroke-width="1.3" stroke-linecap="round">' + orbWisps + '</g>' +
      '</g>' +
      '<circle class="sm-orb-rim" cx="' + orbC.x + '" cy="' + orbC.y + '" r="30.5" fill="none" stroke="#9fd0ff" stroke-width="1.2" opacity=".55"/>' +
      '<circle class="sm-orb-body" cx="' + orbC.x + '" cy="' + orbC.y + '" r="29.5" fill="url(#sm-orb-grad)"/>' +
      '<ellipse class="sm-orb-shine" cx="' + (orbC.x - 10) + '" cy="' + (orbC.y - 13) + '" rx="9" ry="5.5" transform="rotate(-28 ' + (orbC.x - 10) + ' ' + (orbC.y - 13) + ')" fill="#ffffff" opacity=".38"/>' +
      '</g>';
    svgEl.insertAdjacentHTML('afterbegin', orbMarkup);
    const bubble = el.querySelector('.sm-bubble');
    const reaction = el.querySelector('.sm-react');

    let prev = null;
    let dailyNotice = null;
    let running = null;
    let queue = [];
    let current = null;
    let until = 0;
    let lastMove = 0;
    let lastScanBubble = 0;
    let paneIndex = 0;
    let placed = false;
    let x = 0, y = 0;
    let timer = 0;
    let expressionTimer = 0;
    let blinkTimer = 0;
    let blinkEndTimer = 0;

    const idOf = (p) => [p.coin, p.tf, p.entryTime, p.side].join('|');
    const market = (p) => p.coin + ' ' + p.tf;

    function snapshot() {
      const a = bot.account();
      return {
        account: a,
        positions: new Map(Object.values(a.positions || {}).map((p) => [idOf(p), p])),
        tradeCount: (a.trades || []).length,
        lastTrade: (a.trades || [])[(a.trades || []).length - 1] || null,
        dailyHit: a.dailyLoss && a.dailyLoss.lastHit ? a.dailyLoss.day + '|' + a.dailyLoss.lastHit.sequence : null
      };
    }

    function hideBubble() {
      if (ap.on) return;
      bubble.hidden = true;
      current = null;
      reaction.className = 'sm-react';
    }

    function nextBubble() {
      hideBubble();
      if (!visible) { queue = []; return; }
      const e = queue.shift();
      if (!e) return;
      current = e;
      bubble.textContent = e.text;
      bubble.dataset.kind = e.kind;
      bubble.hidden = false;
      // Restart the reaction even when two consecutive events are alike.
      void reaction.offsetWidth;
      reaction.className = 'sm-react sm-' + e.kind;
      until = performance.now() + (queue.length > 2 ? 1600 : 2800);
      updateBubbleSide();
    }

    function enqueue(e) {
      if (!visible || ap.on) return;
      if (queue.length >= 8) queue.shift();
      queue.push(e);
      if (!current || current.kind === 'scan') nextBubble();
    }

    function setExpression(kind) {
      clearTimeout(expressionTimer);
      expressionTimer = 0;
      if (!kind) {
        delete el.dataset.expression;
        return;
      }
      el.dataset.expression = kind;
      expressionTimer = setTimeout(() => {
        expressionTimer = 0;
        delete el.dataset.expression;
      }, kind === 'open' ? 2000 : 3000);
    }

    function scheduleBlink() {
      clearTimeout(blinkTimer);
      blinkTimer = setTimeout(() => {
        blinkTimer = 0;
        if (visible && running && !document.hidden && !reduced.matches) {
          el.classList.add('sm-blinking');
          clearTimeout(blinkEndTimer);
          blinkEndTimer = setTimeout(() => el.classList.remove('sm-blinking'), 180);
        }
        scheduleBlink();
      }, 2500 + Math.random() * 3500);
    }

    function sync() {
      const a = bot.account();
      const now = snapshot();
      if (prev && prev.account !== a) {
        queue = [];
        hideBubble();
        setExpression(null);
      } else if (prev) {
        let start = prev.tradeCount;
        const trades = a.trades || [];
        if (start > trades.length || (start > 0 && trades[start - 1] !== prev.lastTrade)) start = trades.length;
        const closed = trades.slice(start);
        let expression = null;
        for (const [id, p] of now.positions) {
          if (!prev.positions.has(id)) {
            expression = 'open';
            enqueue({ kind: 'open', text: (p.side === -1 ? 'Short ' : 'Long ') + market(p) + '!' });
          }
        }
        for (const t of closed) {
          if (!prev.positions.has(idOf(t))) enqueue({ kind: 'open', text: (t.side === -1 ? 'Short ' : 'Long ') + market(t) + '!' });
          const pnl = Number(t.pnl) || 0;
          const kind = pnl > 0 ? 'profit' : pnl < 0 ? 'loss' : 'even';
          if (kind !== 'even') expression = kind;
          const amount = (pnl > 0 ? '+' : pnl < 0 ? '−' : '') + '$' + Math.abs(pnl).toFixed(2);
          enqueue({ kind, text: amount + ' · ' + market(t) });
        }
        if (expression && visible && a.running) setExpression(expression);
      }
      if (prev && prev.account === a && now.dailyHit && prev.dailyHit !== now.dailyHit) {
        const d = a.dailyLoss;
        const hit = d.lastHit;
        const count = hit.closed || 0;
        const kept = hit.kept || 0;
        const explanation = 'Daily loss limit hit (-5%): losing positions closed. Your equity, including open trades and fees, fell 5% or more. ' +
          (count ? 'I closed ' + count + (count === 1 ? ' losing position' : ' losing positions') + ' at the current price. ' : 'There were no losing positions left to close. ') +
          (kept ? kept + (kept === 1 ? ' other position stays' : ' other positions stay') + ' open with the same SL/TP. ' : '') +
          'I keep trading. The next limit starts from $' + Number(d.referenceEquity).toFixed(2) + ', and the reference also resets at midnight ET.';
        dailyNotice = { account: a, day: d.day, text: explanation, until: performance.now() + 12000 };
      } else if (prev && prev.account !== a) {
        dailyNotice = null;
      }
      prev = now;
      const isRunning = !!a.running;
      const positions = Object.values(a.positions || {});
      const hasLong = positions.some((p) => p.side === 1);
      const hasShort = positions.some((p) => p.side === -1);
      const ring = !isRunning ? 'stopped' : hasLong && hasShort ? 'mixed' : hasLong ? 'long' : hasShort ? 'short' : 'scan';
      if (el.dataset.ring !== ring) el.dataset.ring = ring;
      if (!isRunning && el.dataset.expression) setExpression(null);
      if (running !== isRunning) {
        const initial = running === null;
        resetClimbing();
        running = isRunning;
        el.dataset.state = running ? 'running' : 'sleeping';
        updateTentacleMotion();
        if (!running && current && current.kind === 'scan') nextBubble();
        if (running && placed && visible) freezeBody();
        else move(!placed, initial);
      }
      observeScan();
    }


    // Decorative climbing between charts. Only the real Paper Bot scan state drives it.
    const NS = 'http://www.w3.org/2000/svg';
    const REACH_INTERVAL = 3600;
    const overlay = document.createElementNS(NS, 'svg');
    overlay.id = 'saturn-reach';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.setAttribute('focusable', 'false');
    overlay.style.display = 'none';
    document.body.insertBefore(overlay, el);
    const nativeTentacles = [...el.querySelectorAll('.sm-tentacle')];
    const arms = [0, 1].map(() => {
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', 'sm-reach-arm');
      g.innerHTML = '<path class="sm-reach-path" fill="#2a92fe"/>' +
        '<circle class="sm-reach-halo" r="10" fill="#a9cfff" opacity=".3"/>' +
        '<circle class="sm-reach-tip" r="3.5" fill="#e6f3ff"/>';
      g.style.display = 'none';
      overlay.appendChild(g);
      return { g, path: g.querySelector('path'), halo: g.children[1], tip: g.children[2], active: false, index: -1 };
    });

    let climbQueue = [];
    let observedCoin = null;
    let climb = null;
    let oldArm = null;
    let climbRaf = 0;
    let climbTimer = 0;
    let retractTimer = 0;
    let lastClimbAt = -Infinity;
    let lastClimbCoin = null;
    let lastTentacle = -1;
    let climbCount = 0;

    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const lerp = (a, b, t) => a + (b - a) * t;
    const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
    const mobileView = () => window.innerWidth <= 760;

    function bodyOffset() {
      const w = el.offsetWidth || 72, h = el.offsetHeight || 64;
      const scale = Math.min(w / 140, h / 124);
      return {
        x: (w - 140 * scale) / 2 + (48 + 14) * scale,
        y: (h - 124 * scale) / 2 + (43.6 + 18) * scale,
        scale, w, h
      };
    }
    function bodyCenter() {
      const o = bodyOffset();
      return { x: x + o.x, y: y + o.y };
    }
    function paneCoin(a) {
      const c = window.__charts;
      const p = c && c.panes && c.panes.find((q) => q.el === a.pane);
      if (p && p.isVisible && !p.isVisible()) return null;
      return p ? p.coin : null;
    }
    function distanceToArea(a, p) {
      return Math.hypot(Math.max(a.left - p.x, 0, p.x - a.right), Math.max(a.top - p.y, 0, p.y - a.bottom));
    }
    function visibleAreas() {
      return areas().filter((a) => {
        const c = window.__charts;
        const p = c && c.panes && c.panes.find((q) => q.el === a.pane);
        return !p || !p.isVisible || p.isVisible();
      });
    }
    function nearest(list, p) {
      return list.slice().sort((a, b) => distanceToArea(a, p) - distanceToArea(b, p))[0];
    }

    function releaseArm(arm) {
      if (!arm || !arm.active) return;
      arm.active = false;
      arm.g.style.display = 'none';
      const native = nativeTentacles[arm.index];
      if (native) native.style.visibility = '';
      arm.index = -1;
    }
    function hideOverlayIfIdle() {
      if (!arms.some((a) => a.active)) overlay.style.display = 'none';
    }
    function setBody(nx, ny) {
      const w = el.offsetWidth || 72, h = el.offsetHeight || 64;
      x = clamp(nx, 0, Math.max(0, window.innerWidth - w));
      y = clamp(ny, 0, Math.max(0, window.innerHeight - h));
      el.style.transition = 'none';
      el.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0)';
      placed = true;
      updateBubbleSide();
    }

    // Freeze a previous CSS glide at its current visual position.
    function freezeBody() {
      if (!placed) return;
      const transition = el.style.transition;
      if (transition && transition !== 'none') {
        const r = el.getBoundingClientRect();
        x = r.left; y = r.top;
      }
      setBody(x, y);
    }

    function cancelClimb(finish) {
      if (climbRaf) cancelAnimationFrame(climbRaf);
      clearTimeout(retractTimer);
      climbRaf = 0; retractTimer = 0;
      if (finish && climb && climb.pull && visible && running) setBody(climb.dest.x, climb.dest.y);
      climb = null; oldArm = null;
      arms.forEach(releaseArm);
      overlay.style.display = 'none';
      delete el.dataset.climb;
    }
    function resetClimbing() {
      cancelClimb(false);
      clearTimeout(climbTimer);
      climbTimer = 0;
      climbQueue = [];
      observedCoin = null;
      lastClimbCoin = null;
      climbCount = 0;
    }

    function observeScan() {
      if (!visible || !running || document.hidden) return;
      const scan = bot.mascotScan ? bot.mascotScan() : null;
      if (!scan || !scan.coin) return;
      if (scan.coin === observedCoin) return;
      observedCoin = scan.coin;
      const existing = climbQueue.findIndex((s) => s.coin === scan.coin);
      if (existing < 0) {
        climbQueue.push({ coin: scan.coin, tf: scan.tf });
      }
      if (climbQueue.length > 8) climbQueue.shift();
      scheduleClimb();
    }

    function scheduleClimb() {
      if (climbTimer || !climbQueue.length || !visible || !running || document.hidden) return;
      const wait = Math.max(0, REACH_INTERVAL - (performance.now() - lastClimbAt));
      climbTimer = setTimeout(() => {
        climbTimer = 0;
        try { startClimb(); } catch (e) {
          cancelClimb(false);
          console.warn('Saturn mascot update failed', e);
        }
      }, wait);
    }

    function chooseScan(list) {
      if (!climbQueue.length) return null;
      let index = climbQueue.findIndex((s) => s.coin !== lastClimbCoin);
      if (index < 0) {
        climbQueue = [];
        return null;
      }
      // Mix scans of displayed charts with fallback scans, using only coins actually scanned.
      if (climbCount % 3 !== 2) {
        const shown = climbQueue.findIndex((s) => s.coin !== lastClimbCoin &&
          list.some((a) => paneCoin(a) === s.coin && (!climb || a.pane !== climb.area.pane)));
        if (shown >= 0) index = shown;
      }
      return climbQueue.splice(index, 1)[0];
    }

    function showClimbBubble(scan) {
      if (ap.on) return;
      if (current && current.kind !== 'scan') return;
      current = { kind: 'scan' };
      bubble.textContent = 'Scanning ' + market(scan) + '…';
      bubble.dataset.kind = 'scan';
      bubble.hidden = false;
      const now = performance.now();
      until = now + 3400;
      lastScanBubble = now;
      updateBubbleSide();
    }

    function tentacleFor(center, target, excluded) {
      let best = -1, bestScore = Infinity;
      for (let n = 0; n < 8; n++) {
        if (excluded.includes(n)) continue;
        const angle = (22.5 + n * 45) * Math.PI / 180;
        const dx = target.x - center.x, dy = target.y - center.y;
        const d = Math.hypot(dx, dy) || 1;
        const score = 1 - (Math.sin(angle) * dx - Math.cos(angle) * dy) / d;
        if (score < bestScore) { best = n; bestScore = score; }
      }
      return best;
    }

    function startClimb() {
      if (!visible || !running || document.hidden || ap.on || apReturning) return;
      const now = performance.now();
      if (now - lastClimbAt < REACH_INTERVAL) { scheduleClimb(); return; }
      const list = visibleAreas();
      if (!list.length || !placed) {
        climbQueue = [];
        return;
      }
      const scan = chooseScan(list);
      if (!scan) return;

      const previous = climb;
      freezeBody();
      const centerBefore = bodyCenter();
      const matches = list.filter((a) => paneCoin(a) === scan.coin);
      const matched = matches.length > 0;
      const area = nearest(matches.length ? matches : list, centerBefore);
      const mobile = mobileView();
      const o = bodyOffset();
      const pulling = climbCount > 0 && lastClimbCoin !== scan.coin;
      const botRect = !panel.hidden ? panel.getBoundingClientRect() : null;
      const covered = (px, py) => botRect && botRect.width && botRect.height &&
        px < botRect.right && px + o.w > botRect.left &&
        py - 30 < botRect.bottom && py + o.h > botRect.top;

      const aw = area.right - area.left, ah = area.bottom - area.top;
      const fractions = [[.50, .42], [.28, .42], [.72, .42], [.30, .68], [.70, .68], [.50, .70], [.18, .58], [.82, .30]];
      let points = fractions.map(([fx, fy]) => ({ x: area.left + aw * fx, y: area.top + ah * fy }));
      const rotate = climbCount % points.length;
      points = points.slice(rotate).concat(points.slice(0, rotate));

      function limit(p, center, max) {
        const dx = p.x - center.x, dy = p.y - center.y, d = Math.hypot(dx, dy);
        return d > max ? { x: center.x + dx * max / d, y: center.y + dy * max / d } : { x: p.x, y: p.y };
      }
      function destination(p, center) {
        const dx = p.x - center.x, dy = p.y - center.y, d = Math.hypot(dx, dy) || 1;
        const back = mobile ? 38 : 62;
        let bx = p.x - dx / d * back - o.x;
        let by = p.y - dy / d * back - o.y;
        const minX = area.left + 5, maxX = Math.max(minX, area.right - o.w - 5);
        const minY = area.top + 30, maxY = Math.max(minY, area.bottom - o.h - 5);
        bx = clamp(bx, minX, maxX);
        by = clamp(by, minY, maxY);
        if (mobile) {
          const limited = limit({ x: bx, y: by }, { x, y }, 95);
          bx = limited.x; by = limited.y;
        }
        return { x: clamp(bx, 0, Math.max(0, window.innerWidth - o.w)), y: clamp(by, 0, Math.max(0, window.innerHeight - o.h)) };
      }

      let selected = null;
      let bestScore = -Infinity;
      points.forEach((raw, n) => {
        const p = mobile ? limit(raw, centerBefore, 125) : raw;
        const dest = destination(p, centerBefore);
        const sweep = mobile ? 14 : 42;
        const dir = p.x + sweep < area.right - 12 && p.x + sweep < window.innerWidth - 15 ? 1 : -1;
        let end = { x: clamp(p.x + dir * sweep, area.left + 10, area.right - 10), y: p.y };
        if (mobile) end = limit(end, centerBefore, 125);
        let score = -n;
        if (covered(dest.x, dest.y) || covered(p.x - o.w / 2, p.y - o.h / 2)) score -= 100;
        if (Math.hypot(p.x - centerBefore.x, p.y - centerBefore.y) < (mobile ? 65 : 150)) score -= 40;
        if (mobile && (p.x < area.left || p.x > area.right || p.y < area.top || p.y > area.bottom)) {
          // On mobile, a distant panel may be beyond the shorter reach.
          score -= 5;
        }
        if (score > bestScore) { bestScore = score; selected = { p, dest, end }; }
      });

      lastClimbAt = now;
      const pull = pulling;
      lastClimbCoin = scan.coin;
      climbCount++;
      lastMove = now;

      clearTimeout(retractTimer);
      retractTimer = 0;
      if (climbRaf) cancelAnimationFrame(climbRaf);
      climbRaf = 0;

      el.dataset.scanCoin = scan.coin;
      el.dataset.scanPane = String([...document.querySelectorAll('#grid .pane')].indexOf(area.pane));
      el.dataset.scanMatch = String(matched);
      showClimbBubble(scan);

      if (reduced.matches) {
        cancelClimb(false);
        setBody(selected.dest.x, selected.dest.y);
        scheduleClimb();
        return;
      }

      if (oldArm) releaseArm(oldArm);
      oldArm = null;
      const previousArm = previous && previous.arm.active ? previous.arm : null;
      if (!previousArm) arms.forEach(releaseArm);
      const arm = arms.find((a) => a !== previousArm);
      releaseArm(arm);
      const excluded = [lastTentacle];
      if (previousArm) excluded.push(previousArm.index);
      const index = tentacleFor(centerBefore, selected.p, excluded);
      lastTentacle = index;
      arm.active = true;
      arm.index = index;
      arm.extension = 0;
      arm.target = selected.p;
      arm.tipPoint = selected.p;
      arm.wave = 0;
      arm.g.style.display = '';
      nativeTentacles[index].style.visibility = 'hidden';
      if (previousArm) {
        oldArm = previousArm;
        oldArm.retractFrom = oldArm.extension;
      }

      overlay.setAttribute('viewBox', '0 0 ' + window.innerWidth + ' ' + window.innerHeight);
      overlay.style.display = '';
      climb = {
        scan, area, arm, pull, mobile,
        start: now,
        from: { x, y },
        dest: pull ? selected.dest : { x, y },
        target: selected.p,
        sweep: selected.end,
        bend: climbCount % 2 ? 1 : -1
      };
      el.dataset.climb = 'reach';
      arm.bend = climb.bend;
      drawArm(arm, 0);
      climbRaf = requestAnimationFrame(climbFrame);
      scheduleClimb();
    }

    function drawArm(arm, extension) {
      if (!arm || !arm.active) return;
      const c = bodyCenter();
      const mobile = mobileView();
      const angle = (22.5 + arm.index * 45) * Math.PI / 180;
      const restLength = mobile ? 15 : 23;
      const rest = { x: c.x + Math.sin(angle) * restLength, y: c.y - Math.cos(angle) * restLength };
      const e = clamp(extension, 0, 1);
      arm.extension = e;
      const tip = { x: lerp(rest.x, arm.tipPoint ? arm.tipPoint.x : arm.target.x, e),
                    y: lerp(rest.y, arm.tipPoint ? arm.tipPoint.y : arm.target.y, e) };
      const dx = tip.x - c.x, dy = tip.y - c.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const wave = arm.wave || 0;
      const bend = Math.min(mobile ? 16 : 62, len * .17) * (arm.bend || 1);
      const safe = (p) => ({
        x: clamp(p.x, 12, Math.max(12, window.innerWidth - 12)),
        y: clamp(p.y, 12, Math.max(12, window.innerHeight - 12))
      });

      const restC1 = { x: c.x + Math.sin(angle) * restLength * .35, y: c.y - Math.cos(angle) * restLength * .35 };
      const restC2 = { x: c.x + Math.sin(angle) * restLength * .7, y: c.y - Math.cos(angle) * restLength * .7 };
      const target = arm.tipPoint || arm.target;
      const fullC1 = { x: lerp(c.x, target.x, .32) + nx * bend, y: lerp(c.y, target.y, .32) + ny * bend };
      const fullC2 = { x: lerp(c.x, target.x, .70) - nx * bend * .45 + nx * wave,
                       y: lerp(c.y, target.y, .70) - ny * bend * .45 + ny * wave };
      const p0 = safe(c);
      const p1 = safe({ x: lerp(restC1.x, fullC1.x, e), y: lerp(restC1.y, fullC1.y, e) });
      const p2 = safe({ x: lerp(restC2.x, fullC2.x, e), y: lerp(restC2.y, fullC2.y, e) });
      const p3 = safe(tip);

      const left = [], right = [];
      const n = 18;
      const scale = bodyOffset().scale;
      for (let i = 0; i <= n; i++) {
        const t = i / n, u = 1 - t;
        const px = u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x;
        const py = u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y;
        const tx = 3 * u * u * (p1.x - p0.x) + 6 * u * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x);
        const ty = 3 * u * u * (p1.y - p0.y) + 6 * u * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y);
        const d = Math.hypot(tx, ty) || 1;
        const half = (8.4 * (1 - t) + 2.2 * t) * scale;
        left.push([px - ty / d * half, py + tx / d * half]);
        right.push([px + ty / d * half, py - tx / d * half]);
      }
      const f = (p) => clamp(p[0], 1, window.innerWidth - 1).toFixed(1) + ' ' + clamp(p[1], 1, window.innerHeight - 1).toFixed(1);
      const poly = left.concat(right.reverse());
      // Smooth the tapered outline with quadratic curves.
      let outline = 'M' + f(poly[0]);
      for (let i = 1; i < poly.length - 1; i++) {
        const a = poly[i], b = poly[i + 1];
        outline += 'Q' + f(a) + ' ' + f([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
      }
      arm.path.setAttribute('d', outline + 'L' + f(poly[poly.length - 1]) + 'Z');
      arm.path.setAttribute('data-curve', 'M' + f([p0.x,p0.y]) + 'C' + f([p1.x,p1.y]) + ' ' + f([p2.x,p2.y]) + ' ' + f([p3.x,p3.y]));
      for (const circle of [arm.halo, arm.tip]) {
        circle.setAttribute('cx', p3.x.toFixed(1));
        circle.setAttribute('cy', p3.y.toFixed(1));
      }
      const glowing = e > .85;
      arm.halo.style.display = glowing ? '' : 'none';
      arm.tip.style.display = glowing ? '' : 'none';
      arm.tip.setAttribute('r', mobile ? '2.5' : '3.5');
      arm.halo.setAttribute('r', mobile ? '7' : '10');
    }

    function climbFrame(time) {
      climbRaf = 0;
      if (!climb) return;
      try {
        const c = climb;
        const t = Math.max(0, time - c.start);
        c.arm.bend = c.bend;
        if (c.retractAt != null) {
          const r = ease((time - c.retractAt) / 450);
          drawArm(c.arm, c.retractFrom * (1 - r));
          if (r >= 1) {
            releaseArm(c.arm);
            hideOverlayIfIdle();
            el.dataset.climb = 'idle';
            return;
          }
          climbRaf = requestAnimationFrame(climbFrame);
          return;
        }

        if (oldArm) {
          const r = ease(t / 750);
          drawArm(oldArm, oldArm.retractFrom * (1 - r));
          if (r >= 1) { releaseArm(oldArm); oldArm = null; }
        }

        let phase;
        if (t < 850) {
          phase = 'reach';
          c.arm.tipPoint = c.target;
          c.arm.wave = 0;
          drawArm(c.arm, ease(t / 850));
        } else {
          const sweepT = c.pull ? (t - 2200) / 1000 : (t - 850) / 1800;
          let tip;
          if (c.pull && t < 2200) {
            tip = c.target;
          } else {
            const s = Math.sin(Math.PI * clamp(sweepT, 0, 1));
            tip = { x: lerp(c.target.x, c.sweep.x, s), y: c.target.y };
          }
          if (c.pull && t >= 1050 && t < 2200) {
            phase = 'pull';
            const p = ease((t - 1050) / 1150);
            setBody(lerp(c.from.x, c.dest.x, p), lerp(c.from.y, c.dest.y, p));
          } else {
            if (c.pull && t >= 2200 && !c.arrived) {
              setBody(c.dest.x, c.dest.y);
              c.arrived = true;
            }
            phase = t < 1050 && c.pull ? 'latch' : 'scan';
          }
          c.arm.tipPoint = tip;
          c.arm.wave = Math.sin((t - 850) / 1800 * Math.PI * 2) * (c.mobile ? 2 : 5);
          drawArm(c.arm, 1);
        }
        if (el.dataset.climb !== phase) el.dataset.climb = phase;

        if (t >= 3200) {
          // Hold briefly without animation frames; the tip retracts after scanning.
          if (!retractTimer) {
            retractTimer = setTimeout(() => {
              retractTimer = 0;
              if (climb !== c) return;
              c.retractAt = performance.now();
              c.retractFrom = c.arm.extension;
              el.dataset.climb = 'retract';
              if (!climbRaf) climbRaf = requestAnimationFrame(climbFrame);
            }, Math.max(0, 3650 - (performance.now() - c.start)));
          }
          return;
        }
        climbRaf = requestAnimationFrame(climbFrame);
      } catch (e) {
        cancelClimb(false);
        console.warn('Saturn mascot update failed', e);
      }
    }

    function areas() {
      const out = [];
      const panes = [...document.querySelectorAll('#grid .pane')];
      for (const pane of panes) {
        const main = pane.querySelector('.mainwrap') || pane;
        const r = main.getBoundingClientRect();
        const left = Math.max(0, r.left), top = Math.max(0, r.top);
        const right = Math.min(window.innerWidth, r.right), bottom = Math.min(window.innerHeight, r.bottom);
        if (r.width > 0 && right - left >= 100 && bottom - top >= 100) {
          out.push({ pane, left, top, right, bottom });
        }
      }
      return out;
    }

    function updateBubbleSide() {
      if (bubble.hidden) return;
      const w = bubble.offsetWidth;
      const size = el.offsetWidth;
      let left = size / 2 - w / 2;
      left = Math.max(6 - x, Math.min(left, window.innerWidth - 6 - w - x));
      bubble.style.left = left + 'px';
      bubble.classList.toggle('sm-below', y < 52);
    }

    function move(immediate, initial) {
      if (!visible) return;
      if (apReturning) return;
      if (ap.on) { apPinCenter(false); return; }
      const list = areas();
      if (!list.length) return;
      const w = el.offsetWidth || 68, h = el.offsetHeight || 64;
      const pr = !panel.hidden ? panel.getBoundingClientRect() : null;
      const scan = bot.mascotScan ? bot.mascotScan() : null;
      const candidates = [];
      function candidate(a, fx, fy) {
        const minX = a.left + 8, maxX = a.right - w - 8;
        const minY = a.top + 40, maxY = a.bottom - h - 6;
        const cx = minX + Math.max(0, maxX - minX) * fx;
        const cy = minY + Math.max(0, maxY - minY) * fy;
        let covered = false;
        if (pr && pr.width && pr.height) {
          covered = cx < pr.right && cx + w > pr.left && cy - 40 < pr.bottom && cy + h > pr.top;
        }
        return { x: Math.round(cx), y: Math.round(cy), covered };
      }
      let pick;
      if (!running) {
        pick = candidate(list[0], 0, 1);
        if (pick.covered) {
          for (const a of list) {
            const c = candidate(a, 0, 0);
            if (!c.covered) { pick = c; break; }
          }
        }
      } else {
        const matching = scan ? list.filter((a) => {
          const c = window.__charts;
          const p = c && c.panes && c.panes.find((q) => q.el === a.pane);
          return p && p.coin === scan.coin;
        }) : [];
        paneIndex = (paneIndex + 1) % list.length;
        const a = list.length > 1 ? list[paneIndex] : list[0];
        const target = matching.length && paneIndex % 2 === 0 ? matching[0] : a;
        for (let n = 0; n < 12; n++) {
          const area = n < 6 ? target : list[n % list.length];
          candidates.push(candidate(area, .06 + Math.random() * .88, .08 + Math.random() * .8));
        }
        pick = candidates.find((c) => !c.covered && (!placed || Math.hypot(c.x - x, c.y - y) > 60)) ||
          candidates.find((c) => !c.covered) || candidates[0];
        if (!placed) pick = candidates.find((c) => !c.covered) || pick;
      }
      x = pick.x; y = pick.y;
      el.style.transition = immediate || initial || reduced.matches ? 'none' :
        'transform ' + (running ? 5.6 : 1.2) + 's ease-in-out';
      el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
      placed = true;
      lastMove = performance.now();
      updateBubbleSide();
    }

    function keepInPlace() {
      if (!visible) return;
      if (apReturning) return;
      if (ap.on) { apPinCenter(false); return; }
      if (!running || !placed) { move(true); return; }
      const list = visibleAreas();
      if (!list.length) return;
      const retained = climb && climb.area && list.find((a) => a.pane === climb.area.pane);
      freezeBody();
      cancelClimb(false);
      const center = bodyCenter();
      const a = retained || nearest(list, center);
      const minX = a.left + 5, maxX = Math.max(minX, a.right - (el.offsetWidth || 72) - 5);
      const minY = a.top + 30, maxY = Math.max(minY, a.bottom - (el.offsetHeight || 64) - 5);
      setBody(clamp(x, minX, maxX), clamp(y, minY, maxY));
      lastMove = performance.now();
      scheduleClimb();
    }

    function periodic() {
      if (document.hidden) return;
      const now = performance.now();
      sync();
      if (!visible) return;
      if (current && now >= until) nextBubble();
      if (ap.on) { apPlaceBadge(); apPinCenter(false); }
      scheduleTendrils();
      if (now - lastMove >= (running ? 6000 : 2000)) {
        if (!running) move(true);
        else if (!climb) {
          const w = el.offsetWidth, h = el.offsetHeight;
          if (x < 0 || y < 0 || x + w > window.innerWidth || y + h > window.innerHeight) keepInPlace();
          lastMove = now;
        }
      }
      if (running && !ap.on && !current && now - lastScanBubble >= 10000) {
        const scan = bot.mascotScan();
        if (scan) {
          current = { kind: 'scan' };
          bubble.textContent = 'Scanning ' + market(scan) + '…';
          bubble.dataset.kind = 'scan';
          bubble.hidden = false;
          until = now + 3200;
          lastScanBubble = now;
          updateBubbleSide();
        }
      }
    }

    function setVisible(v) {
      visible = !!v;
      input.checked = visible;
      el.hidden = !visible;
      try { localStorage.setItem(KEY, visible ? '1' : '0'); } catch (e) { /* keep for this page */ }
      if (!v && ap.on) apStop(false);
      queue = [];
      hideBubble();
      resetClimbing();
      if (!visible) {
        setExpression(null);
        el.classList.remove('sm-blinking');
      }
      if (visible) { placed = false; sync(); move(true); }
      updateTentacleMotion();
    }
    input.addEventListener('change', () => setVisible(input.checked));
    window.addEventListener('storage', (e) => {
      if (e.key === KEY || e.key === null) setVisible(e.newValue !== '0');
    });

    // Coalesce layout changes; all continuous animation is done in CSS.
    function relayout() {
      if (timer) return;
      timer = setTimeout(() => { timer = 0; keepInPlace(); }, 250);
    }
    window.addEventListener('resize', relayout);
    window.addEventListener('scroll', relayout, { passive: true });
    document.querySelectorAll('.lay').forEach((b) => b.addEventListener('click', relayout));
    document.getElementById('paperbot-btn').addEventListener('click', relayout);
    document.getElementById('pb-close').addEventListener('click', relayout);
    document.getElementById('pb-collapse').addEventListener('click', relayout);
    document.addEventListener('visibilitychange', () => {
      el.classList.toggle('sm-paused', document.hidden);
      updateTentacleMotion();
      if (document.hidden) {
        cancelClimb(true);
        clearTimeout(climbTimer);
        climbTimer = 0;
        climbQueue = [];
      } else {
        observedCoin = null;
        periodic();
      }
    });

    // SVG path animation is not controlled by CSS media queries.
    const svg = el.querySelector('svg');
    function updateTentacleMotion() {
      if (!svg || !svg.pauseAnimations) return;
      const duration = running ? '2.6s' : '6s';
      svg.querySelectorAll('.sm-tentacle animate').forEach((a) => {
        if (a.getAttribute('dur') !== duration) a.setAttribute('dur', duration);
      });
      if (reduced.matches || document.hidden || !visible) {
        el.classList.remove('sm-blinking');
        if (reduced.matches) svg.setCurrentTime(0);
        svg.pauseAnimations();
      } else {
        svg.unpauseAnimations();
      }
    }
    function motionPreferenceChanged() {
      updateTentacleMotion();
      if (reduced.matches && climb) {
        cancelClimb(true);
      }
    }
    if (reduced.addEventListener) reduced.addEventListener('change', motionPreferenceChanged);
    else if (reduced.addListener) reduced.addListener(motionPreferenceChanged);


    /* ---------- Autopilot: the mascot takes the focused chart and shows what the Paper Bot sees ---------- */
    const AP_MIN_DWELL = 6500;      // readable pacing per scanned market
    const AP_FOUND_DWELL = 11000;   // longer when the bot has a setup or entry
    const AP_TRADE_ROTATE = 12000;  // rotate slowly among several open trades
    const AP_IND = { vol: true, heat: true, ema20: true, ema50: true, ema200: true, rsi: true, trend: true, structure: true };
    Object.assign(ap, { on: false, snap: null, pane: 0, shown: null, shownAt: 0, mode: 'scan', tradeKey: null, tradeIds: '', rotateAt: 0, timer: 0, text: '', kind: '' });
    const chartsApi = () => window.__charts;
    const apKey = (p) => p.coin + '|' + p.tf;
    const sideWord = (s) => s === -1 ? 'Short' : 'Long';

    const apBadge = document.createElement('div');
    apBadge.id = 'saturn-autopilot';
    apBadge.hidden = true;
    apBadge.innerHTML = '<span class="sa-dot" aria-hidden="true"></span><span class="sa-label">Autopilot</span><button type="button" class="sa-exit" title="Exit autopilot (Esc)">Exit autopilot</button>';
    document.body.appendChild(apBadge);
    const apExit = apBadge.querySelector('.sa-exit');

    function apPlaceBadge() {
      if (apBadge.hidden) return;
      const r = el.getBoundingClientRect();
      const w = apBadge.offsetWidth || 150, h = apBadge.offsetHeight || 24;
      let left = r.left + r.width / 2 - w / 2;
      left = Math.max(4, Math.min(left, window.innerWidth - w - 4));
      let top = r.bottom + 4;
      if (top + h > window.innerHeight - 4) top = r.top - h - 4;
      apBadge.style.transform = 'translate3d(' + Math.round(left) + 'px,' + Math.round(top) + 'px,0)';
    }

    function apSay(text, kind) {
      if (ap.on && dailyNotice) {
        const a = bot.account();
        if (dailyNotice.account === a && performance.now() < dailyNotice.until && a.dailyLoss && a.dailyLoss.day === dailyNotice.day) {
          text = dailyNotice.text;
          kind = 'auto';
        } else {
          dailyNotice = null;
        }
      }
      ap.text = text; ap.kind = kind || 'auto';
      queue = [];
      current = { kind: 'autopilot' };
      bubble.textContent = text;
      bubble.dataset.kind = ap.kind;
      bubble.hidden = false;
      until = Infinity;
      updateBubbleSide();
    }

    function apDrawings(view) {
      const a = view && view.analysis;
      const list = [];
      if (!a) return list;
      if (a.anchorTime != null) list.push({ type: 'avp', a: { t: a.anchorTime, p: a.close }, rows: 24, autopilot: true });
      for (const z of a.zones || []) list.push({ type: 'zone', kind: z.type, low: z.low, high: z.high, t: z.time });
      const line = (pts, color) => {
        if (pts.length < 2) return;
        const p1 = pts[pts.length - 2], p2 = pts[pts.length - 1];
        if (p2.time > p1.time) list.push({ type: 'trend', a: { t: p1.time, p: p1.price }, b: { t: p2.time, p: p2.price }, color, dashed: true });
      };
      const sw = a.swings || [];
      line(sw.filter((s) => s.kind === 'high'), '#f7b731');
      line(sw.filter((s) => s.kind === 'low'), '#2a92fe');
      const pos = view.position;
      if (!pos && a.avp) {
        list.push({ type: 'hline', price: a.avp.vah, color: '#c084fc', dashed: true });
        list.push({ type: 'hline', price: a.avp.val, color: '#c084fc', dashed: true });
      }
      return list;
    }

    function apScanText(scan, view) {
      const m = scan.coin + ' ' + scan.tf;
      const sig = view && view.signal;
      if (!sig) return { text: 'Scanning ' + m + '… waiting for enough candles to judge it.', found: false };
      const reasons = (sig.reasons || []).filter((r) => !sig.side || r.side === sig.side || r.side === 0).map((r) => r.text);
      const blockers = sig.blockers || [];
      if (sig.side) {
        return { text: m + ': ' + sideWord(sig.side) + ' setup. ' + (sig.entryReason || reasons.slice(0, 3).join('; ') || 'Entry conditions met') + '.', found: true };
      }
      if (blockers.length) return { text: m + ': no entry. ' + blockers.slice(0, 2).join('. ') + '.', found: blockers.length > 0 && (sig.longGroups >= 2 || sig.shortGroups >= 2) };
      const lean = sig.longGroups > sig.shortGroups ? 'leaning long' : sig.shortGroups > sig.longGroups ? 'leaning short' : 'no clear side';
      return { text: m + ': no entry yet, ' + lean + ' (' + sig.longGroups + ' long vs ' + sig.shortGroups + ' short groups).' + (reasons.length ? ' ' + reasons.slice(0, 2).join('; ') + '.' : ''), found: false };
    }

    function apTradeText(p, all) {
      let t = 'In a trade: ' + sideWord(p.side) + ' ' + p.coin + ' ' + p.tf + '. Staying here until it closes.';
      if (p.reason) t += ' Why I entered: ' + p.reason + '.';
      if (all.length > 1) t += ' (' + (all.findIndex((q) => apKey(q) === apKey(p)) + 1) + ' of ' + all.length + ' open trades; rotating slowly.)';
      return t;
    }

    function apShow(coin, tf) {
      const c = chartsApi();
      if (!c || !c.autopilot) return null;
      const view = bot.autopilotView ? bot.autopilotView(coin, tf) : null;
      const same = ap.shown && ap.shown.coin === coin && ap.shown.tf === tf;
      if (same) c.autopilot.drawings(ap.pane, apDrawings(view));
      else c.autopilot.show(ap.pane, coin, tf, AP_IND, apDrawings(view));
      if (!same) { ap.shown = { coin, tf }; ap.shownAt = performance.now(); }
      return view;
    }

    function apTick() {
      if (!ap.on) return;
      try {
        const a = bot.account();
        if (!a.running) {
          apStop(false);
          apSay('The Paper Bot is stopped. Press Start in the Paper Bot panel, then click me to start autopilot.', 'auto');
          setTimeout(() => { if (!ap.on && current && current.kind === 'autopilot') { hideBubble(); } }, 6000);
          return;
        }
        const now = performance.now();
        const open = Object.values(a.positions || {}).filter((p) => p && p.coin && p.tf)
          .sort((x, y) => (y.entryTime || 0) - (x.entryTime || 0));
        if (open.length) {
          const ids = open.map(apKey).sort().join(',');
          let pick = open.find((p) => apKey(p) === ap.tradeKey);
          if (ap.mode !== 'trade' || !pick) { pick = open[0]; ap.rotateAt = now; }
          else if (open.length > 1 && now - ap.rotateAt >= AP_TRADE_ROTATE) {
            const idx = open.findIndex((p) => apKey(p) === ap.tradeKey);
            pick = open[(idx + 1) % open.length];
            ap.rotateAt = now;
          }
          ap.mode = 'trade'; ap.tradeKey = apKey(pick); ap.tradeIds = ids;
          const view = apShow(pick.coin, pick.tf);
          apSay(apTradeText(pick, open), 'trade');
          void view;
        } else {
          let scan = bot.mascotScan ? bot.mascotScan() : null;
          if (scan && bot.liveEntriesEnabled && !bot.liveEntriesEnabled(scan.tf)) scan = null;
          const wasTrade = ap.mode === 'trade';
          ap.mode = 'scan'; ap.tradeKey = null;
          if (!scan) { apSay('Autopilot on. Waiting for the Paper Bot to scan the next market…', 'auto'); }
          else {
            const same = ap.shown && ap.shown.coin === scan.coin && ap.shown.tf === scan.tf;
            const dwell = ap.found ? AP_FOUND_DWELL : AP_MIN_DWELL;
            const chartOnly = ap.shown && bot.liveEntriesEnabled && !bot.liveEntriesEnabled(ap.shown.tf);
            if (wasTrade || chartOnly || !ap.shown || same || now - ap.shownAt >= dwell) {
              const view = apShow(scan.coin, scan.tf);
              const t = apScanText(ap.shown, view);
              ap.found = t.found;
              apSay(t.text, 'auto');
            } else {
              // Keep the current market readable; refresh its explanation and drawings.
              const view = bot.autopilotView ? bot.autopilotView(ap.shown.coin, ap.shown.tf) : null;
              const c = chartsApi();
              if (c && c.autopilot) c.autopilot.drawings(ap.pane, apDrawings(view));
              const t = apScanText(ap.shown, view);
              ap.found = ap.found || t.found;
              apSay(t.text, 'auto');
            }
          }
        }
      } catch (e) { console.warn('Saturn autopilot update failed', e); }
      apPlaceBadge();
    }

    // Autopilot placement (charts47): the orb sits fixed at the center of the visible charts area.
    let apHome = null;
    let apReturning = false;
    let apReturnTimer = 0;
    function apCenterTarget() {
      const list = visibleAreas();
      const w = el.offsetWidth || 72, h = el.offsetHeight || 64;
      let left, top, right, bottom;
      if (list.length) {
        left = Math.min(...list.map((a) => a.left)); top = Math.min(...list.map((a) => a.top));
        right = Math.max(...list.map((a) => a.right)); bottom = Math.max(...list.map((a) => a.bottom));
      } else {
        const g = document.getElementById('grid').getBoundingClientRect();
        left = g.left; top = g.top; right = g.right; bottom = g.bottom;
      }
      top = Math.max(top, 0); bottom = Math.min(bottom, window.innerHeight);
      let cx = (left + right) / 2, cy = (top + bottom) / 2;
      // Keep clear of the right price axis of whichever chart the orb sits over.
      const under = list.find((a) => cx >= a.left && cx <= a.right && cy >= a.top && cy <= a.bottom) || list[0];
      if (under) {
        let axis = 64;
        try {
          const c = chartsApi();
          const p = c && c.panes && c.panes.find((q) => q.el === under.pane);
          const aw = p && p.chart ? p.chart.priceScale('right').width() : 0;
          if (aw > 0) axis = aw;
        } catch (e) { /* default axis width */ }
        const limit = under.right - axis - w / 2 - 6;
        // Only on mobile, where charts are stacked and each one's price axis is at the right edge.
        if (mobileView()) cx = Math.min(cx, under.right - axis - w / 2 - 10);
      }
      return { x: cx - w / 2, y: cy - h / 2 };
    }
    function apGlide(nx, ny) {
      const w = el.offsetWidth || 72, h = el.offsetHeight || 64;
      x = clamp(nx, 0, Math.max(0, window.innerWidth - w));
      y = clamp(ny, 0, Math.max(0, window.innerHeight - h));
      el.style.transition = reduced.matches ? 'none' : 'transform .9s ease-in-out';
      el.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0)';
      placed = true;
      updateBubbleSide();
      setTimeout(() => { updateBubbleSide(); apPlaceBadge(); scheduleTendrils(); }, reduced.matches ? 0 : 950);
    }
    function apPinCenter(animate) {
      if (!ap.on || !visible) return;
      const t = apCenterTarget();
      if (!animate && Math.abs(t.x - x) < 1 && Math.abs(t.y - y) < 1) return;
      if (animate) apGlide(t.x, t.y);
      else { setBody(t.x, t.y); apPlaceBadge(); }
    }

    function apStart() {
      const c = chartsApi();
      if (!c || !c.autopilot) return;
      if (!bot.account().running) {
        apSay('The Paper Bot is stopped. Press Start in the Paper Bot panel, then click me to start autopilot.', 'auto');
        setTimeout(() => { if (!ap.on && current && current.kind === 'autopilot') hideBubble(); }, 6000);
        return;
      }
      const st = c.state();
      ap.snap = c.autopilot.snapshot();
      ap.pane = st.activeIdx < st.layout ? st.activeIdx : 0;
      ap.on = true; ap.shown = null; ap.mode = 'scan'; ap.tradeKey = null; ap.found = false;
      freezeBody();
      apHome = { x, y };
      el.classList.add('sm-autopilot');
      el.dataset.autopilot = 'on';
      apBadge.hidden = false;
      cancelClimb(false);
      apTick();
      apPinCenter(true);
      scheduleTendrils();
      clearInterval(ap.timer);
      ap.timer = setInterval(apTick, 1000);
    }

    // keepCurrent: Lee changed the chart himself, so leave his new choice in place.
    function apStop(keepCurrent) {
      if (!ap.on) return;
      ap.on = false;
      clearInterval(ap.timer); ap.timer = 0;
      const c = chartsApi();
      if (c && c.autopilot) c.autopilot.restore(ap.snap, !!keepCurrent);
      ap.snap = null; ap.shown = null;
      el.classList.remove('sm-autopilot');
      delete el.dataset.autopilot;
      apBadge.hidden = true;
      if (current && current.kind === 'autopilot') hideBubble();
      observedCoin = null;
      clearTendrils();
      cancelClimb(false);
      if (apHome) {
        const home = apHome; apHome = null;
        apReturning = true;
        apGlide(home.x, home.y);
        clearTimeout(apReturnTimer);
        apReturnTimer = setTimeout(() => {
          apReturnTimer = 0;
          apReturning = false;
          el.style.transition = 'none';
          scheduleClimb();
        }, reduced.matches ? 50 : 1000);
      }
    }

    function apToggle() { if (ap.on) apStop(false); else apStart(); }

    // The mascot stays click-through for chart drawing; a click that lands on its body toggles autopilot.
    const apHit = (e) => {
      if (!visible || el.hidden || typeof e.clientX !== 'number') return false;
      const r = el.getBoundingClientRect();
      const sx = r.width / 140, sy = r.height / 124;
      const bx = r.left + (14 + 8) * sx, by = r.top + (18 + 5) * sy;
      if (!(e.clientX >= bx && e.clientX <= bx + 82 * sx && e.clientY >= by && e.clientY <= by + 78 * sy)) return false;
      // Controls under the click-through mascot (buttons, selects, links) keep their own clicks.
      const under = document.elementFromPoint(e.clientX, e.clientY);
      if (under && under.closest && !under.closest('.tv-lightweight-charts') && under.closest('button, select, input, a, label, textarea, summary, [role=button]')) return false;
      return true;
    };
    let apDown = false;
    window.addEventListener('pointerdown', (e) => {
      apDown = apHit(e);
      if (!apDown) return;
      e.preventDefault(); e.stopPropagation();
    }, true);
    window.addEventListener('pointerup', (e) => {
      if (!apDown) return;
      apDown = false;
      e.preventDefault(); e.stopPropagation();
      if (apHit(e)) apToggle();
    }, true);
    window.addEventListener('click', (e) => {
      if (apHit(e)) { e.preventDefault(); e.stopPropagation(); }
    }, true);
    apExit.addEventListener('click', (e) => { e.stopPropagation(); apStop(false); });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && ap.on) apStop(false);
    }, true);

    // Manual coin, timeframe, layout or indicator changes hand control back to Lee.
    const apManual = (e) => {
      if (!ap.on) return;
      const t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('.coinpick, .tfs button, .lay, .inds button[data-ind]')) apStop(false);
    };
    document.addEventListener('pointerdown', apManual, true);
    document.addEventListener('click', apManual, true);
    document.addEventListener('change', apManual, true);

    window.__saturnAutopilot = {
      start: apStart, stop: () => apStop(false), toggle: apToggle,
      state: () => ({ on: ap.on, pane: ap.pane, shown: ap.shown, mode: ap.mode, text: ap.text, snapshot: ap.snap }),
    };


    /* ---------- Autopilot trade tendrils (charts47): thin glowing lines from the orb to open Paper Bot positions ---------- */
    const TENDRIL_MAX = { desktop: 6, mobile: 3 };
    const tendrilLayers = new Map(); // mainwrap -> svg
    let tendrilTimer = 0;
    let tendrilLast = '';
    const tendrilState = { count: 0, lines: [] };

    function tendrilLayer(wrap) {
      let layer = tendrilLayers.get(wrap);
      if (layer && layer.parentNode === wrap) return layer;
      layer = document.createElementNS(NS, 'svg');
      layer.setAttribute('class', 'saturn-tendrils');
      layer.setAttribute('aria-hidden', 'true');
      layer.setAttribute('focusable', 'false');
      wrap.insertBefore(layer, wrap.firstChild);
      tendrilLayers.set(wrap, layer);
      return layer;
    }
    function clearTendrils() {
      for (const [wrap, layer] of tendrilLayers) {
        if (layer.parentNode) layer.parentNode.removeChild(layer);
        tendrilLayers.delete(wrap);
      }
      tendrilLast = '';
      tendrilState.count = 0;
      tendrilState.lines = [];
      delete el.dataset.tendrils;
    }
    function tendrilTargets() {
      const c = chartsApi();
      const out = [];
      if (!c || !c.panes) return out;
      const positions = Object.values(bot.account().positions || {});
      if (!positions.length) return out;
      for (const pane of c.panes) {
        if (!pane || !pane.el || (pane.isVisible && !pane.isVisible())) continue;
        const wrap = pane.el.querySelector('.mainwrap');
        if (!wrap) continue;
        const wr = wrap.getBoundingClientRect();
        if (wr.width < 40 || wr.height < 40 || wr.bottom < 0 || wr.top > window.innerHeight || wr.right < 0 || wr.left > window.innerWidth) continue;
        for (const b of pane.botPositionBoxes || []) {
          const pos = positions.find((p) => p.coin === b.coin && p.tf === b.tf);
          if (!pos || b.ye == null || !Number.isFinite(b.ye)) continue;
          if (b.ye < 0 || b.ye > wr.height) continue;
          // Aim at the entry line, a little in from the right edge of the position box.
          const bx = Math.max(b.x1 || 0, Math.min(b.x2 || wr.width, wr.width) - Math.min(70, wr.width * .18));
          let pnl = b.live && Number.isFinite(b.live.pnl) ? b.live.pnl : null;
          if (pnl == null && pane.candles && pane.candles.length && pane.coin === pos.coin) {
            const mark = pane.candles[pane.candles.length - 1].close;
            pnl = pos.side * (mark - pos.entry) * Math.abs(pos.qty || 0);
          }
          out.push({ wrap, pane, coin: pos.coin, tf: pos.tf, x: bx, y: b.ye, pnl: pnl == null ? 0 : pnl,
            sign: pnl == null || Math.abs(pnl) < 1e-9 ? 'flat' : pnl > 0 ? 'win' : 'loss' });
        }
      }
      return out;
    }
    let tendrilPhase = 0;
    let tendrilAnimTimer = 0;
    function tendrilShape(sx, sy, tx, ty, i, phase, mobile) {
      const dx = tx - sx, dy = ty - sy, len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const bend = Math.min(mobile ? 16 : 42, len * .15) * (i % 2 ? -1 : 1);
      const c1 = { x: sx + dx * .32 + nx * bend, y: sy + dy * .32 + ny * bend };
      const c2 = { x: sx + dx * .68 - nx * bend * .55, y: sy + dy * .68 - ny * bend * .55 };
      const n = mobile ? 18 : 30;
      const amp = Math.min(mobile ? 5 : 12, len * .04);
      const waves = Math.max(1.1, Math.min(2.6, len / 220));
      const f = (p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1);
      const spine = [];
      const outline = (scale, base, tip) => {
        const left = [], right = [];
        for (let k = 0; k <= n; k++) {
          const t = k / n, u = 1 - t;
          let px = u*u*u*sx + 3*u*u*t*c1.x + 3*u*t*t*c2.x + t*t*t*tx;
          let py = u*u*u*sy + 3*u*u*t*c1.y + 3*u*t*t*c2.y + t*t*t*ty;
          const ddx = 3*u*u*(c1.x - sx) + 6*u*t*(c2.x - c1.x) + 3*t*t*(tx - c2.x);
          const ddy = 3*u*u*(c1.y - sy) + 6*u*t*(c2.y - c1.y) + 3*t*t*(ty - c2.y);
          const d = Math.hypot(ddx, ddy) || 1;
          const hx = -ddy / d, hy = ddx / d;
          const env = Math.sin(Math.PI * Math.min(1, t * 1.15)) * (1 - t * .35);
          const wave = Math.sin(t * Math.PI * 2 * waves - phase + i * 1.3) * amp * env;
          px += hx * wave; py += hy * wave;
          if (scale === 1) spine.push([px, py]);
          const half = ((base * Math.pow(1 - t, 1.25) + tip * t) * scale) / 2;
          left.push([px + hx * half, py + hy * half]);
          right.push([px - hx * half, py - hy * half]);
        }
        const pts = left.concat(right.reverse());
        return 'M' + pts.map(f).join('L') + 'Z';
      };
      const base = mobile ? 4.2 : 6.4, tip = mobile ? .7 : .9;
      const core = outline(1, base, tip);
      const glow = outline(2.6, base, tip * 2.2);
      return { core, glow, spine: 'M' + spine.map(f).join('L') };
    }

    function drawTendrils() {
      if (!ap.on || !visible || el.hidden || document.hidden) { if (tendrilLayers.size) clearTendrils(); return; }
      const mobile = mobileView();
      const targets = tendrilTargets().slice(0, mobile ? TENDRIL_MAX.mobile : TENDRIL_MAX.desktop);
      if (!targets.length) { if (tendrilLayers.size) clearTendrils(); return; }
      const o = bodyOffset();
      const er = el.getBoundingClientRect();
      const center = { x: er.left + o.x, y: er.top + o.y };
      const used = new Set();
      const lines = [];
      const keep = [];
      const byWrap = new Map();
      targets.forEach((t, i) => {
        if (!byWrap.has(t.wrap)) byWrap.set(t.wrap, []);
        byWrap.get(t.wrap).push(Object.assign({ i }, t));
      });
      for (const [wrap, list] of byWrap) {
        used.add(wrap);
        const layer = tendrilLayer(wrap);
        const wr = wrap.getBoundingClientRect();
        layer.setAttribute('viewBox', '0 0 ' + wr.width.toFixed(1) + ' ' + wr.height.toFixed(1));
        layer.setAttribute('preserveAspectRatio', 'none');
        const sx = center.x - wr.left, sy = center.y - wr.top;
        for (const t of list) {
          const key = t.coin + '|' + t.tf;
          let g = [...layer.querySelectorAll('.st-line')].find((q) => q.getAttribute('data-key') === key);
          if (!g) {
            g = document.createElementNS(NS, 'g');
            g.setAttribute('data-key', key);
            g.innerHTML = '<path class="st-glow"/><path class="st-core"/><path class="st-shine"/>';
            g.style.animationDelay = (-t.i * .7).toFixed(1) + 's';
            layer.appendChild(g);
          }
          g.setAttribute('class', 'st-line st-' + t.sign);
          g.setAttribute('data-coin', t.coin);
          g.setAttribute('data-tf', t.tf);
          g.setAttribute('data-sign', t.sign);
          const shape = tendrilShape(sx, sy, t.x, t.y, t.i, tendrilPhase, mobile);
          g.children[0].setAttribute('d', shape.glow);
          g.children[1].setAttribute('d', shape.core);
          g.children[2].setAttribute('d', shape.spine);
          keep.push(g);
          lines.push({ coin: t.coin, tf: t.tf, sign: t.sign, pnl: t.pnl });
        }
        [...layer.querySelectorAll('.st-line')].forEach((q) => { if (!keep.includes(q)) q.remove(); });

        layer.classList.toggle('st-mobile', mobile);
      }
      for (const [wrap, layer] of tendrilLayers) {
        if (!used.has(wrap)) { if (layer.parentNode) layer.parentNode.removeChild(layer); tendrilLayers.delete(wrap); }
      }
      tendrilState.count = lines.length;
      tendrilState.lines = lines;
      el.dataset.tendrils = String(lines.length);
    }
    // Gentle wriggle: re-shape existing tendrils at a modest rate; paused for reduced motion, hidden tabs and mobile.
    function tendrilWriggle() {
      if (tendrilAnimTimer || !tendrilLayers.size || !ap.on || reduced.matches || document.hidden || mobileView()) return;
      tendrilAnimTimer = setTimeout(() => {
        tendrilAnimTimer = 0;
        if (!tendrilLayers.size || !ap.on || reduced.matches || document.hidden) return;
        tendrilPhase = (tendrilPhase + .38) % (Math.PI * 2);
        try { drawTendrils(); } catch (e) { console.warn('Saturn tendril update failed', e); }
        tendrilWriggle();
      }, 140);
    }
    function scheduleTendrils() {
      if (tendrilTimer) return;
      tendrilTimer = setTimeout(() => {
        tendrilTimer = 0;
        try { drawTendrils(); } catch (e) { console.warn('Saturn tendril update failed', e); }
        tendrilWriggle();
      }, mobileView() ? 500 : 300);
    }
    window.__saturnTendrils = () => ({ on: ap.on, count: tendrilState.count, lines: tendrilState.lines.map((l) => Object.assign({}, l)) });

    el.hidden = !visible;
    prev = snapshot();
    setInterval(scheduleTendrils, 400);
    bot.connectMascot(() => {
      // A decorative error must never interrupt the paper bot.
      try {
        const before = dailyNotice;
        sync();
        if (ap.on && dailyNotice && dailyNotice !== before) apTick();
      } catch (e) { console.warn('Saturn mascot update failed', e); }
    });
    if (bot.connectMascotScan) bot.connectMascotScan(() => {
      try {
        if (!visible) return;
        if (running !== !!bot.account().running) sync();
        else observeScan();
      } catch (e) { console.warn('Saturn mascot update failed', e); }
    });
    sync();
    updateTentacleMotion();
    scheduleBlink();
    lastScanBubble = performance.now() - 7500;
    setInterval(() => {
      try { periodic(); } catch (e) { console.warn('Saturn mascot update failed', e); }
    }, 1000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
