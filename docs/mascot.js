
/* Saturn: a decorative mascot that only reads the Paper Bot state. */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  function init() {
    const bot = window.__paperBot;
    const panel = document.getElementById('paperbot');
    if (!bot || !bot.connectMascot || !panel || !document.getElementById('grid')) return;

    const KEY = 'cn_charts_saturn_mascot_v1';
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
    const tentacleFrames = ["M0 -28Q4.8 -27.7 4.7 -29.3Q4.7 -31 4.8 -32.7Q5 -34.4 5 -36.4Q5.1 -38.5 4.8 -40.6Q4.4 -42.8 3.6 -44.8Q2.7 -46.8 1.7 -48.4Q0.8 -50 0.3 -51.3Q-0.2 -52.5 -0.1 -53.6Q0.1 -54.8 1.3 -56.3Q2.6 -57.9 4.8 -59.6Q7 -61.4 8 -62Q9.1 -62.7 9.6 -62Q10.2 -61.4 11 -61.1Q11.9 -60.8 12 -61.9Q12 -63 10.8 -64.4Q9.6 -65.7 7.4 -65.2Q5.2 -64.6 2.5 -62.9Q-0.2 -61.1 -2.2 -59.2Q-4.1 -57.2 -4.9 -54.9Q-5.7 -52.5 -5.3 -50.2Q-4.9 -48 -4.2 -46.1Q-3.4 -44.2 -3 -42.7Q-2.7 -41.2 -2.7 -39.9Q-2.7 -38.5 -3 -37.1Q-3.4 -35.6 -3.8 -33.8Q-4.3 -32 -4.5 -30.2Q-4.8 -28.3 0 -28Z", "M0 -28Q4.8 -28.2 4.6 -29.8Q4.4 -31.4 4.4 -32.8Q4.4 -34.3 4.6 -36Q4.9 -37.6 5.1 -39.6Q5.4 -41.6 5.3 -43.8Q5.1 -46 4.3 -48.1Q3.5 -50.1 2.6 -51.8Q1.6 -53.5 0.9 -54.9Q0.2 -56.3 0.2 -57.5Q0.1 -58.6 1.1 -60.1Q2.2 -61.5 3.1 -62.1Q4 -62.7 4.5 -62Q5.1 -61.4 6 -61.1Q6.8 -60.8 6.9 -61.9Q6.9 -63 5.7 -64.4Q4.5 -65.7 2.2 -65.1Q-0.1 -64.5 -1.9 -62.4Q-3.8 -60.4 -4.2 -58Q-4.6 -55.7 -4 -53.6Q-3.5 -51.5 -2.8 -49.7Q-2.1 -47.9 -1.8 -46.4Q-1.5 -45 -1.6 -43.7Q-1.8 -42.4 -2.3 -40.9Q-2.8 -39.4 -3.3 -37.5Q-3.9 -35.7 -4.3 -33.7Q-4.6 -31.6 -4.7 -29.7Q-4.8 -27.8 0 -28Z", "M0 -28Q4.8 -28.5 4.4 -30.2Q4.1 -31.9 3.9 -33.4Q3.6 -34.9 3.7 -36.3Q3.7 -37.7 4 -39.3Q4.4 -40.9 4.9 -42.7Q5.4 -44.6 5.6 -46.8Q5.8 -48.9 5.5 -51Q5.2 -53.1 4.3 -55Q3.5 -56.9 2.7 -58.5Q1.8 -60 1.4 -61Q1 -62 1.7 -62.4Q2.4 -62.7 2.9 -62Q3.5 -61.4 4.3 -61.1Q5.2 -60.8 5.3 -61.9Q5.3 -63 4.1 -64.4Q2.9 -65.7 0.3 -64.8Q-2.2 -64 -2.2 -61.5Q-2.3 -59 -1.7 -57Q-1 -55.1 -0.6 -53.5Q-0.2 -51.9 -0.2 -50.5Q-0.2 -49.1 -0.6 -47.7Q-1 -46.4 -1.8 -44.8Q-2.5 -43.1 -3.2 -41.2Q-4 -39.3 -4.4 -37.2Q-4.8 -35.1 -4.8 -33.1Q-4.9 -31.1 -4.8 -29.3Q-4.8 -27.5 0 -28Z", "M0 -28Q4.8 -28.3 4.5 -30.2Q4.3 -32 3.8 -33.8Q3.4 -35.6 3 -37.1Q2.7 -38.5 2.7 -39.9Q2.7 -41.2 3 -42.7Q3.4 -44.2 4.1 -45.9Q4.9 -47.6 5.7 -49.6Q6.5 -51.5 6.9 -53.7Q7.2 -55.9 6.8 -58Q6.3 -60.1 5.5 -61.2Q4.6 -62.3 5.2 -62.5Q5.8 -62.7 6.4 -62Q7 -61.4 7.8 -61.1Q8.7 -60.8 8.8 -61.9Q8.8 -63 7.6 -64.4Q6.3 -65.7 3.8 -64.7Q1.2 -63.7 1.7 -61.3Q2.2 -58.9 2.3 -57.5Q2.4 -56.1 1.9 -54.8Q1.4 -53.5 0.4 -51.9Q-0.5 -50.4 -1.6 -48.6Q-2.7 -46.8 -3.5 -44.8Q-4.4 -42.8 -4.8 -40.6Q-5.1 -38.5 -5 -36.4Q-5 -34.4 -4.8 -32.7Q-4.7 -31 -4.7 -29.3Q-4.8 -27.7 0 -28Z", "M0 -28Q4.8 -27.8 4.7 -29.7Q4.6 -31.6 4.3 -33.7Q3.9 -35.7 3.3 -37.5Q2.8 -39.4 2.3 -40.9Q1.8 -42.4 1.6 -43.7Q1.5 -44.9 1.8 -46.3Q2.1 -47.6 3.1 -49.2Q4.1 -50.8 5.5 -52.7Q6.9 -54.5 8.1 -56.6Q9.2 -58.7 9.3 -60.2Q9.4 -61.8 10.2 -62.2Q10.9 -62.7 11.5 -62Q12.1 -61.4 12.9 -61.1Q13.8 -60.8 13.8 -61.9Q13.9 -63 12.7 -64.4Q11.4 -65.7 9 -65Q6.6 -64.2 5.9 -62.3Q5.3 -60.3 4.2 -58.9Q3 -57.5 1.4 -55.8Q-0.2 -54.2 -1.7 -52.3Q-3.3 -50.4 -4.2 -48.2Q-5.1 -46.1 -5.3 -43.8Q-5.4 -41.6 -5.1 -39.6Q-4.9 -37.6 -4.6 -36Q-4.4 -34.3 -4.4 -32.8Q-4.4 -31.4 -4.6 -29.8Q-4.8 -28.2 0 -28Z", "M0 -28Q4.8 -27.5 4.8 -29.3Q4.9 -31.1 4.8 -33.1Q4.8 -35.1 4.4 -37.2Q4 -39.3 3.2 -41.2Q2.5 -43.1 1.8 -44.7Q1 -46.3 0.7 -47.5Q0.3 -48.7 0.6 -49.9Q0.8 -51.1 2 -52.7Q3.3 -54.3 5.2 -56.1Q7.1 -57.9 8.9 -59.7Q10.6 -61.5 11.6 -62.1Q12.5 -62.7 13.1 -62Q13.7 -61.4 14.5 -61.1Q15.4 -60.8 15.5 -61.9Q15.5 -63 14.3 -64.4Q13 -65.7 10.8 -65.1Q8.6 -64.5 6.4 -62.8Q4.3 -61.1 2.1 -59.4Q-0.1 -57.7 -2 -55.8Q-3.8 -53.9 -4.8 -51.6Q-5.7 -49.3 -5.6 -47Q-5.4 -44.7 -4.9 -42.8Q-4.4 -40.9 -4 -39.3Q-3.7 -37.7 -3.7 -36.3Q-3.6 -34.9 -3.9 -33.4Q-4.1 -31.9 -4.4 -30.2Q-4.8 -28.5 0 -28Z"];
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
      '<path d="M81.1 31.8Q86.6 43.6 87.3 46.2Q88.0 48.9 87.7 50.2Q87.4 51.6 86.5 53.5Q85.6 55.4 75.8 67.3Q66.0 79.1 64.4 80.2Q62.8 81.2 60.4 81.8Q58.0 82.4 43.5 78.7Q29.0 75.1 27.7 74.5Q26.3 73.9 24.8 72.7Q23.2 71.5 21.4 68.5Q19.5 65.4 14.4 54.5Q9.3 43.6 8.8 42.2Q8.3 40.8 8.2 38.9Q8.1 36.9 9.6 33.9Q11.0 30.9 17.6 22.6Q24.3 14.3 27.1 11.2Q29.9 8.1 32.3 6.7Q34.8 5.3 37.1 5.1Q39.4 4.9 53.1 8.5Q66.9 12.1 69.8 13.9Q72.7 15.6 74.1 17.8Q75.5 20.0 81.1 31.8Z"/>' +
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
    const bubble = el.querySelector('.sm-bubble');
    const reaction = el.querySelector('.sm-react');

    let prev = null;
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
        lastTrade: (a.trades || [])[(a.trades || []).length - 1] || null
      };
    }

    function hideBubble() {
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
      if (!visible) return;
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
        running = isRunning;
        el.dataset.state = running ? 'running' : 'sleeping';
        updateTentacleMotion();
        if (!running && current && current.kind === 'scan') nextBubble();
        move(!placed, initial);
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

    function periodic() {
      if (document.hidden) return;
      const now = performance.now();
      sync();
      if (!visible) return;
      if (current && now >= until) nextBubble();
      if (now - lastMove >= (running ? 6000 : 2000)) {
        if (running) move(false);
        else move(true);
      }
      if (running && !current && now - lastScanBubble >= 10000) {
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
      queue = [];
      hideBubble();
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
      timer = setTimeout(() => { timer = 0; move(true); }, 250);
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
      if (!document.hidden) periodic();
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
    if (reduced.addEventListener) reduced.addEventListener('change', updateTentacleMotion);
    else if (reduced.addListener) reduced.addListener(updateTentacleMotion);

    el.hidden = !visible;
    prev = snapshot();
    bot.connectMascot(() => {
      // A decorative error must never interrupt the paper bot.
      try { sync(); } catch (e) { console.warn('Saturn mascot update failed', e); }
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
