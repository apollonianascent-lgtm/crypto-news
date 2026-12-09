// Escena 3D de monedas estilizadas (ticker, sin logotipos de marcas). Three.js fijado en 0.160.0.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

function makeFace(code, name, c1, c2) {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const grd = g.createRadialGradient(S*.35, S*.3, 10, S/2, S/2, S*.62);
  grd.addColorStop(0, c1); grd.addColorStop(1, c2);
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 9;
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

  // halo de color para el destello de "noticias nuevas"
  const glowCv = document.createElement('canvas'); glowCv.width = glowCv.height = 128;
  { const g = glowCv.getContext('2d'), rg = g.createRadialGradient(64, 64, 8, 64, 64, 64);
    rg.addColorStop(0, 'rgba(255,255,255,.95)'); rg.addColorStop(.35, 'rgba(255,255,255,.55)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128); }
  const glowTex = new THREE.CanvasTexture(glowCv);

  const geo = new THREE.CylinderGeometry(1, 1, 0.2, 56); geo.rotateX(Math.PI / 2);
  const items = coins.map((code, i) => {
    const [c1, c2] = colors[code];
    const [texF, texB] = makeFace(code, names[code], c1, c2);
    const side = new THREE.MeshStandardMaterial({ color: new THREE.Color(c2).lerp(new THREE.Color('#ffffff'), .25), metalness: .7, roughness: .3 });
    if (code === 'ENA') side.color.set('#b9bec8');  // canto plateado: separa la moneda oscura de Ethena del fondo
    const face = new THREE.MeshStandardMaterial({ map: texF, metalness: .35, roughness: .4 });
    const back = new THREE.MeshStandardMaterial({ map: texB, metalness: .35, roughness: .4 });
    const mesh = new THREE.Mesh(geo, [side, face, back]);  // lateral, cara +Z, cara -Z
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(c1), transparent: true, opacity: 0, depthWrite: false }));
    scene.add(glow);
    mesh.userData = { code, phase: i * 1.1, scale: 1, tScale: 1, tx: 0, ty: 0, mats: [side, face, back], glow, alert: false, alertOffset: -i * .9, spin: 0, jump: 0, rot: 0 };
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
    rows = camera.aspect < (items.length > 6 ? 3.1 : 2.6) ? 2 : 1;  // 7 monedas: 2 filas (4 + 3) salvo pantallas muy anchas
    const perRow = Math.ceil(items.length / rows), sp = vw / perRow, rg = vh / rows;
    base = Math.min(1.3, sp * .4, rg * .36);
    items.forEach((m, i) => {
      const r = Math.floor(i / perRow), k = i % perRow, n = Math.min(perRow, items.length - r * perRow);
      m.userData.tx = (k - (n - 1) / 2) * sp;
      m.userData.ty = rows === 1 ? 0.05 : ((rows - 1) / 2 - r) * rg * .98 + .1;
    });
  }

  const CYCLE = 6, ACT = 1.3; // ciclo del aviso de novedades (segundos)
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
      // efecto "noticias nuevas" continuo: ciclo de CYCLE s = salto+giro+destello (1.3 s) y luego brillo suave pulsante
      let jump = 0, glowA = 0, spinNow = 0;
      if (u.alert) {
        const cyc = ((((now / 1000) + u.alertOffset) % CYCLE) + CYCLE) % CYCLE;
        if (cyc < ACT) {
          const p = cyc / ACT;
          jump = Math.sin(Math.PI * p) * base * .75;
          spinNow = ease(p) * Math.PI * 4;          // 2 vueltas por salto
          u.lastSpin = spinNow;
          glowA = .45 + .55 * Math.sin(Math.PI * p);
          u.inAct = true;
        } else {
          if (u.inAct) { u.rot += Math.PI * 4; u.inAct = false; }   // conserva las 2 vueltas
          const q = (cyc - ACT) / (CYCLE - ACT);
          glowA = .22 + .2 * Math.sin(Math.PI * q);  // pulso suave
        }
      }
      m.position.x = u.tx; m.position.y = u.ty + Math.sin(t * 1.3 + u.phase) * .09 + Math.max(0, jump);
      u.rot += dt * (sel ? 2.2 : .9);
      m.rotation.set(Math.sin(t * .7 + u.phase) * .12, u.rot + spinNow, 0);
      u.glow.position.set(m.position.x, m.position.y, -.4);
      u.glow.material.opacity = glowA * .85;
      const gsc = base * u.scale * (3.0 + glowA * 1.2); u.glow.scale.set(gsc, gsc, 1);
      // la posición en pantalla del badge (arriba de la moneda)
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
    // medición de FPS: tras un breve calentamiento, ~60 cuadros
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

  // Interacción: toque/clic con raycaster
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
      if (!on && u.inAct) { u.rot += u.lastSpin || 0; u.inAct = false; }  // evita salto brusco al apagar
      u.alert = !!on;
    },
    getAlerts() { return items.filter(x => x.userData.alert).map(x => x.userData.code); },
    dispose
  });
  start();
}
