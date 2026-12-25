// 3D scene of stylized coins (ticker, no brand logos). Three.js pinned to 0.160.0.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

function makeFace(code, name, c1, c2) {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const grd = g.createRadialGradient(S*.35, S*.3, 10, S/2, S/2, S*.62);
  grd.addColorStop(0, c1); grd.addColorStop(1, c2);
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
  g.strokeStyle = code === 'ENA' ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.55)'; g.lineWidth = 9;
  g.beginPath(); g.arc(S/2, S/2, S*.43, 0, Math.PI*2); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 3;
  g.beginPath(); g.arc(S/2, S/2, S*.37, 0, Math.PI*2); g.stroke();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 8; g.shadowOffsetY = 3;
  const size = code.length > 4 ? 58 : code.length > 3 ? 70 : 84;
  g.font = `800 ${size}px system-ui,-apple-system,Segoe UI,Roboto,sans-serif`;
  g.fillText(code, S/2, S*.47);
  g.shadowColor = 'transparent';
  g.font = '600 22px system-ui,sans-serif'; g.globalAlpha = .9;
  g.fillText(name.toUpperCase(), S/2, S*.70);
  const mk = rot => {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    t.center.set(.5, .5); t.rotation = rot;
    return t;
  };
  return [mk(Math.PI / 2), mk(Math.PI / 2)];
}

export function init({ canvas, stage, coins, names, colors, onPick, onReady, onFail, onProject }) {
  const projected = {};
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch (e) { onFail(); return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 2, 0.1, 50);
  camera.position.z = 9;
  scene.add(new THREE.AmbientLight(0xffffff, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(3, 4, 6); scene.add(key);
  const rim = new THREE.PointLight(0xffd080, 25, 30); rim.position.set(-5, -2, 4); scene.add(rim);

  // colored halo for the "new news" flash
  const glowCv = document.createElement('canvas'); glowCv.width = glowCv.height = 128;
  { const g = glowCv.getContext('2d'), rg = g.createRadialGradient(64, 64, 8, 64, 64, 64);
    rg.addColorStop(0, 'rgba(255,255,255,.95)'); rg.addColorStop(.35, 'rgba(255,255,255,.55)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128); }
  const glowTex = new THREE.CanvasTexture(glowCv);


  // ---- sentiment meter: small 3D pill (green = bullish share, red = bearish) + label, under each coin ----
  const GREEN = '#3fb950', RED = '#f85149', GRAY = '#3a3d44';
  const pill = (g, x, y, w, h) => { g.beginPath(); g.roundRect(x, y, w, h, h / 2); };
  function drawMeter(cv, m) {
    const g = cv.getContext('2d'), W = cv.width, H = cv.height;
    g.clearRect(0, 0, W, H);
    const bx = 6, bw = W - 12, bh = 34, by = 6;
    g.save(); pill(g, bx, by, bw, bh); g.clip();
    if (!m || m.pct == null) { g.fillStyle = GRAY; g.fillRect(bx, by, bw, bh); }
    else {
      const gw = bw * m.pct / 100;
      g.fillStyle = GREEN; g.fillRect(bx, by, gw, bh);
      g.fillStyle = RED; g.fillRect(bx + gw, by, bw - gw, bh);
      const sh = g.createLinearGradient(0, by, 0, by + bh);   // soft 3D shading
      sh.addColorStop(0, 'rgba(255,255,255,.38)'); sh.addColorStop(.45, 'rgba(255,255,255,.05)'); sh.addColorStop(1, 'rgba(0,0,0,.38)');
      g.fillStyle = sh; g.fillRect(bx, by, bw, bh);
    }
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2.5; pill(g, bx, by, bw, bh); g.stroke();
    g.font = '700 40px system-ui,-apple-system,Segoe UI,Roboto,sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = !m || m.pct == null ? '#8b909a' : m.pct >= 50 ? '#7ee08a' : '#ff8a84';
    g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 6;
    g.fillText(!m || m.pct == null ? 'no data' : m.pct + '% bullish', W / 2, by + bh + 34);
  }
  function makeMeter() {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 92;
    drawMeter(cv, null);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1 * 92 / 256),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    scene.add(mesh);
    return { mesh, cv, tex };
  }
  const geo = new THREE.CylinderGeometry(1, 1, 0.2, 56); geo.rotateX(Math.PI / 2);
  const items = coins.map((code, i) => {
    const [c1, c2] = colors[code];
    const [texF, texB] = makeFace(code, names[code], c1, c2);
    const side = new THREE.MeshStandardMaterial({ color: new THREE.Color(c2).lerp(new THREE.Color('#ffffff'), .25), metalness: .7, roughness: .3 });
    if (code === 'ENA') side.color.set('#d3d7de');  // brighter silver edge so the dark Ethena coin stands out on black
    const face = new THREE.MeshStandardMaterial({ map: texF, metalness: .35, roughness: .4 });
    const back = new THREE.MeshStandardMaterial({ map: texB, metalness: .35, roughness: .4 });
    const mesh = new THREE.Mesh(geo, [side, face, back]);  // lateral, cara +Z, cara -Z
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(c1), transparent: true, opacity: 0, depthWrite: false }));
    scene.add(glow);
    mesh.userData = { code, phase: i * 1.1, scale: 1, tScale: 1, tx: 0, ty: 0, mats: [side, face, back], glow, alert: false, alertOffset: -i * .9, spin: 0, jump: 0, rot: 0, meter: makeMeter() };
    scene.add(mesh);
    return mesh;
  });

  let W = 0, H = 0, base = .8, rows = 1;
  function layout() {
    const w = stage.clientWidth || 300, h = stage.clientHeight || 150;
    if (w === W && h === H) return; W = w; H = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    const vh = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), vw = vh * camera.aspect;
    rows = camera.aspect < (items.length > 7 ? 3.6 : items.length > 6 ? 3.1 : 2.6) ? 2 : 1;  // 8 coins: 2 rows (4 + 4) unless the screen is very wide
    const perRow = Math.ceil(items.length / rows), rg = vh / rows;
    // 8 coins in one row: keep side room so the edge coins (ZEC, ZRO) are not cut off, also when selected (x1.3)
    const sp = vw / (perRow + (rows === 1 && items.length > 7 ? 1.6 : 0));
    base = Math.min(1.3, sp * .4, rg * (rows === 2 ? .27 : .32));  // leave room under each coin for its sentiment meter
    if (rows === 1 && items.length > 7) base *= .86;  // 8 coins in one row: keep a gap between neighbours
    if (rows === 2 && items.length > 7) base *= .86;  // 8 coins in 2 rows: room under the bottom row for the selected coin's meter label
    items.forEach((m, i) => {
      const r = Math.floor(i / perRow), k = i % perRow, n = Math.min(perRow, items.length - r * perRow);
      m.userData.tx = (k - (n - 1) / 2) * sp;
      m.userData.ty = rows === 1 ? 0.05 : ((rows - 1) / 2 - r) * rg * .98 + .1;
    });
  }

  const CYCLE = 6, ACT = 1.3; // new-news alert cycle (seconds)
  const ease = p => 1 - Math.pow(1 - p, 3);
  const tmpV = new THREE.Vector3();
  let selected = '', hover = null, running = false, disposed = false, visible = true, last = 0, t0 = 0;
  const frames = []; let measured = false;

  function frame(now) {
    if (disposed) return;
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - last) / 1000 || .016); last = now;
    layout();
    const t = now / 1000;
    for (const m of items) {
      const u = m.userData, sel = u.code === selected, dim = selected && !sel;
      u.tScale = sel ? 1.3 : dim ? .78 : (hover === m ? 1.12 : 1);
      u.scale += (u.tScale - u.scale) * Math.min(1, dt * 8);
      m.scale.setScalar(base * u.scale);
      // continuous "new news" effect: CYCLE-second cycle = jump+spin+flash (1.3 s), then a soft pulsing glow
      let jump = 0, glowA = 0, spinNow = 0;
      if (u.alert) {
        const cyc = ((((now / 1000) + u.alertOffset) % CYCLE) + CYCLE) % CYCLE;
        if (cyc < ACT) {
          const p = cyc / ACT;
          jump = Math.sin(Math.PI * p) * base * .75;
          spinNow = ease(p) * Math.PI * 4;          // 2 spins per jump
          u.lastSpin = spinNow;
          glowA = .45 + .55 * Math.sin(Math.PI * p);
          u.inAct = true;
        } else {
          if (u.inAct) { u.rot += Math.PI * 4; u.inAct = false; }   // keeps the 2 spins
          const q = (cyc - ACT) / (CYCLE - ACT);
          glowA = .22 + .2 * Math.sin(Math.PI * q);  // pulso suave
        }
      }
      m.position.x = u.tx; m.position.y = u.ty + Math.sin(t * 1.3 + u.phase) * .09 + Math.max(0, jump);
      { const mt = u.meter.mesh, r = base * u.scale;   // floats gently with the coin, never spins
        mt.position.set(m.position.x, m.position.y - r * 1.2 - base * .36, .05);
        mt.scale.setScalar(base * (sel ? 1.12 : dim ? .85 : 1));
        mt.material.opacity = dim ? .45 : 1; }
      u.rot += dt * (sel ? 2.2 : .9);
      m.rotation.set(Math.sin(t * .7 + u.phase) * .12, u.rot + spinNow, 0);
      u.glow.position.set(m.position.x, m.position.y, -.4);
      u.glow.material.opacity = glowA * .85;
      const gsc = base * u.scale * (3.0 + glowA * 1.2); u.glow.scale.set(gsc, gsc, 1);
      // screen position of the badge (above the coin)
      if (onProject) {
        m.getWorldPosition(tmpV); tmpV.y += base * u.scale * 1.05;
        tmpV.project(camera);
        projected[u.code] = { x: (tmpV.x * .5 + .5) * W, y: (-tmpV.y * .5 + .5) * H, r: base * u.scale };
      }
      const dimv = dim ? .45 : 1;
      u.mats[1].color.setScalar(dimv); u.mats[2].color.setScalar(dimv); u.mats[0].emissive?.setScalar(sel ? .15 : 0);
    }
    renderer.render(scene, camera);
    if (onProject) onProject(projected);
    // FPS measurement: after a short warm-up, ~60 frames
    if (!measured) {
      frames.push(now);
      if (frames.length === 12) frames.length = 0, t0 = now; // descarta calentamiento
      else if (t0 && frames.length >= 60) {
        const fps = (frames.length * 1000) / (now - t0); measured = true;
        if (fps < 24) { dispose(); onFail(); }
      }
    }
  }
  function start() { if (!running && !disposed && visible && !document.hidden) { running = true; last = performance.now(); requestAnimationFrame(frame); } }
  function stop() { running = false; }

  const io = new IntersectionObserver(es => { visible = es[0].isIntersecting; visible ? start() : stop(); });
  io.observe(stage);
  const vis = () => (document.hidden ? stop() : start());
  document.addEventListener('visibilitychange', vis);
  const ro = new ResizeObserver(() => layout()); ro.observe(stage);

  // Interaction: tap/click via raycaster
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(ev) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(items, false)[0];
    return hit ? hit.object : null;
  }
  let down = null;
  canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerup', e => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8; down = null;
    if (moved) return;
    const m = pick(e); if (m) onPick(m.userData.code);
  });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    hover = pick(e); canvas.style.cursor = hover ? 'pointer' : 'default';
  });
  canvas.addEventListener('pointerleave', () => { hover = null; });
  canvas.addEventListener('webglcontextlost', ev => { ev.preventDefault(); dispose(); onFail(); });

  function dispose() {
    disposed = true; running = false;
    io.disconnect(); ro.disconnect(); document.removeEventListener('visibilitychange', vis);
    for (const m of items) { m.userData.mats[1].map?.dispose(); m.userData.mats[2].map?.dispose(); m.userData.mats.forEach(x => x.dispose()); }
    geo.dispose(); renderer.dispose();
  }

  stage.hidden = false; layout();
  onReady({
    select(c) { selected = c || ''; },
    setAlert(code, on) {
      const m = items.find(x => x.userData.code === code);
      if (!m) return;
      const u = m.userData;
      if (!on && u.inAct) { u.rot += u.lastSpin || 0; u.inAct = false; }  // avoids a sudden jump when turning off
      u.alert = !!on;
    },
    setSentiment(map) {
      for (const m of items) {
        const mt = m.userData.meter;
        drawMeter(mt.cv, map[m.userData.code]); mt.tex.needsUpdate = true;
      }
    },
        getAlerts() { return items.filter(x => x.userData.alert).map(x => x.userData.code); },
    dispose
  });
  start();
}
