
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

    const el = document.createElement('div');
    el.id = 'saturn-mascot';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML =
      '<div class="sm-bubble" hidden></div>' +
      '<div class="sm-react"><div class="sm-float">' +
      '<svg viewBox="0 0 112 106" xmlns="http://www.w3.org/2000/svg" focusable="false">' +
      '<g fill="#2a92fe">' +
      '<path class="sm-tentacle" d="M20 57C19 70 14 75 8 79C1 84 2 94 9 96C15 98 20 93 17 89C16 92 12 92 12 89C12 85 23 82 30 70Z"/>' +
      '<path class="sm-tentacle" d="M30 65C31 78 24 84 24 93C24 101 33 103 36 97C38 93 34 90 32 93C30 94 30 91 32 88C37 81 42 77 42 68Z"/>' +
      '<path class="sm-tentacle" d="M44 70C45 81 41 88 44 96C46 103 55 104 57 98C58 94 54 92 52 95C49 95 51 88 55 73Z"/>' +
      '<path class="sm-tentacle" d="M57 71C62 82 59 89 63 95C67 101 76 98 76 92C76 88 72 87 70 90C68 91 69 82 68 68Z"/>' +
      '<path class="sm-tentacle" d="M67 62C76 73 84 75 89 72C95 69 94 61 89 61C86 61 85 64 87 66C83 68 79 60 75 53Z"/>' +
      '<path d="M81.1 31.8Q86.6 43.6 87.3 46.2Q88.0 48.9 87.7 50.2Q87.4 51.6 86.5 53.5Q85.6 55.4 75.8 67.3Q66.0 79.1 64.4 80.2Q62.8 81.2 60.4 81.8Q58.0 82.4 43.5 78.7Q29.0 75.1 27.7 74.5Q26.3 73.9 24.8 72.7Q23.2 71.5 21.4 68.5Q19.5 65.4 14.4 54.5Q9.3 43.6 8.8 42.2Q8.3 40.8 8.2 38.9Q8.1 36.9 9.6 33.9Q11.0 30.9 17.6 22.6Q24.3 14.3 27.1 11.2Q29.9 8.1 32.3 6.7Q34.8 5.3 37.1 5.1Q39.4 4.9 53.1 8.5Q66.9 12.1 69.8 13.9Q72.7 15.6 74.1 17.8Q75.5 20.0 81.1 31.8Z"/>' +
      '</g>' +
      '<g class="sm-eyes"><g class="sm-eye-lids">' +
      '<rect x="-4.6" y="-9.4" width="9.2" height="18.8" rx="4.6" fill="#fff" transform="translate(47.5 43.6) rotate(-27)"/>' +
      '<rect x="-4.6" y="-9.4" width="9.2" height="18.8" rx="4.6" fill="#fff" transform="translate(64 39.1) rotate(-27)"/>' +
      '</g></g>' +
      '<g class="sm-lens">' +
      '<path d="M95 57L86 72" fill="none" stroke="#f7b731" stroke-width="6" stroke-linecap="round"/>' +
      '<path fill="#f7b731" fill-rule="evenodd" d="M98 33A13 13 0 1 0 98 59A13 13 0 1 0 98 33ZM98 38A8 8 0 1 1 98 54A8 8 0 1 1 98 38Z"/>' +
      '</g>' +
      '<g class="sm-sleep" fill="#a9cfff"><path d="M86 8h10v2.5l-6 6.5h6V20H85.5v-2.5l6-6.5H86Z"/><path d="M99 0h7v2l-4 4.5h4V9h-7V7l4-4.5h-4Z"/></g>' +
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

    function sync() {
      const a = bot.account();
      const now = snapshot();
      if (prev && prev.account !== a) {
        queue = [];
        hideBubble();
      } else if (prev) {
        let start = prev.tradeCount;
        const trades = a.trades || [];
        if (start > trades.length || (start > 0 && trades[start - 1] !== prev.lastTrade)) start = trades.length;
        const closed = trades.slice(start);
        for (const [id, p] of now.positions) {
          if (!prev.positions.has(id)) enqueue({ kind: 'open', text: (p.side === -1 ? 'Short ' : 'Long ') + market(p) + '!' });
        }
        for (const t of closed) {
          if (!prev.positions.has(idOf(t))) enqueue({ kind: 'open', text: (t.side === -1 ? 'Short ' : 'Long ') + market(t) + '!' });
          const pnl = Number(t.pnl) || 0;
          const kind = pnl > 0 ? 'profit' : pnl < 0 ? 'loss' : 'even';
          const amount = (pnl > 0 ? '+' : pnl < 0 ? '−' : '') + '$' + Math.abs(pnl).toFixed(2);
          enqueue({ kind, text: amount + ' · ' + market(t) });
        }
      }
      prev = now;
      const isRunning = !!a.running;
      if (running !== isRunning) {
        const initial = running === null;
        running = isRunning;
        el.dataset.state = running ? 'running' : 'sleeping';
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
      if (visible) { placed = false; sync(); move(true); }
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
      if (!document.hidden) periodic();
    });

    el.hidden = !visible;
    prev = snapshot();
    bot.connectMascot(() => {
      // A decorative error must never interrupt the paper bot.
      try { sync(); } catch (e) { console.warn('Saturn mascot update failed', e); }
    });
    sync();
    lastScanBubble = performance.now() - 7500;
    setInterval(() => {
      try { periodic(); } catch (e) { console.warn('Saturn mascot update failed', e); }
    }, 1000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
