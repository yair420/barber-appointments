// סצנת התלת־ממד: ספר, לקוח, שעון ולוח שנה שמגיבים לבחירות בטופס.
(function () {
  const api = window.Scene3D = { ok: false, view() {}, date() {}, time() {}, celebrate() {} };
  const host = document.getElementById('stage');
  if (!window.THREE || !host) return;
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' }); } catch (e) { return; }
  const T = THREE, still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  host.prepend(renderer.domElement);
  renderer.domElement.setAttribute('aria-hidden', 'true');
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;

  const scene = new T.Scene(), cam = new T.PerspectiveCamera(32, 1, .1, 40);
  const col = h => new T.Color(h).convertSRGBToLinear();
  scene.background = col('#1769b0');
  const mat = (h, rough = .7, metal = 0, extra) => new T.MeshStandardMaterial(Object.assign({ color: col(h), roughness: rough, metalness: metal }, extra));
  const M = {
    wall: mat('#1769b0', .95), white: mat('#ffffff', .6), chrome: mat('#dfe8ef', .25, .35), red: mat('#d8232f', .45), dark: mat('#13253a', .7),
    skin1: mat('#e8b48c', .7), skin2: mat('#c98d62', .7), hair1: mat('#4a2a18', .9), hair2: mat('#1d1a1c', .85), cape: mat('#f4f7fa', .75),
    steel: mat('#eef3f7', .2, .5), blue: mat('#0f5fae', .5), jeans: mat('#2c4a78', .9), shoe: mat('#26262c', .6), eye: mat('#16161a', .3), comb: mat('#13253a', .4),
    glass: mat('#4fd0ea', .1, 0, { transparent: true, opacity: .72 }), mirror: mat('#bfe3f6', .15, .1), bulb: mat('#fff3cf', .4, 0, { emissive: col('#ffe2a0'), emissiveIntensity: .9 })
  };
  const add = (geo, m, x = 0, y = 0, z = 0, parent = scene, shadow = true) => {
    const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = true; parent.add(o); return o;
  };
  const box = (a, b, c) => new T.BoxGeometry(a, b, c), cyl = (a, b, h, s = 28) => new T.CylinderGeometry(a, b, h, s), sph = (r, s = 28) => new T.SphereGeometry(r, s, Math.round(s * .7));
  const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 4; return t; };

  scene.add(new T.HemisphereLight(0xffffff, 0xa9c3da, .8));
  const sun = new T.DirectionalLight(0xfff4e2, .98);
  sun.position.set(-2.6, 5, 4.4); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -3.4, right: 3.4, top: 3.6, bottom: -2.4, near: 1, far: 13 });
  sun.shadow.bias = -.0008; sun.shadow.normalBias = .02;
  scene.add(sun);

  // חדר
  const WZ = -1.35;
  add(new T.PlaneGeometry(16, 9), M.wall, 0, 4, WZ, scene, false);
  const tile = canvas(128, 128, (g) => { g.fillStyle = '#d3dfe8'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#fff'; g.fillRect(3, 3, 122, 58); g.fillRect(-64, 67, 125, 58); g.fillRect(67, 67, 125, 58); });
  tile.wrapS = tile.wrapT = T.RepeatWrapping; tile.repeat.set(34, 2.6);
  add(new T.PlaneGeometry(16, 1.2), new T.MeshStandardMaterial({ map: tile, roughness: .35 }), 0, .6, WZ + .01, scene, false);
  add(box(16, .07, .05), M.red, 0, 1.23, WZ + .02);
  const chk = canvas(128, 128, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#17304c'; g.fillRect(0, 0, 64, 64); g.fillRect(64, 64, 64, 64); });
  chk.wrapS = chk.wrapT = T.RepeatWrapping; chk.repeat.set(16, 10);
  const floor = add(new T.PlaneGeometry(16, 10), new T.MeshStandardMaterial({ map: chk, roughness: .4 }), 0, 0, 3.6, scene, false);
  floor.rotation.x = -Math.PI / 2;

  // מראה עם נורות
  add(box(1.62, 1.62, .07), M.chrome, 0, 2.2, WZ + .04);
  add(box(1.34, 1.34, .02), M.mirror, 0, 2.2, WZ + .085, scene, false);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { add(sph(.05, 14), M.bulb, s * .74, 1.6 + i * .3, WZ + .1, scene, false); if (i && i < 4) add(sph(.05, 14), M.bulb, -.74 + i * .37, 2.2 + s * .74, WZ + .1, scene, false); }

  // עמוד ספרים
  const stripe = canvas(128, 128, (g) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128);
    const band = (c, o) => { g.fillStyle = c; for (const k of [-128, 0, 128]) { g.beginPath(); g.moveTo(0, o + k); g.lineTo(128, o + k - 128); g.lineTo(128, o + k - 96); g.lineTo(0, o + k + 32); g.fill(); } };
    band('#d8232f', 0); band('#d8232f', 128); band('#0f5fae', 64); band('#0f5fae', 192);
  });
  stripe.wrapS = stripe.wrapT = T.RepeatWrapping; stripe.repeat.set(1, 1.6);
  const pole = new T.Group(); pole.position.set(1.72, 0, WZ + .34); scene.add(pole);
  add(cyl(.13, .13, .95), new T.MeshStandardMaterial({ map: stripe, roughness: .25 }), 0, 1.12, 0, pole);
  [[.18, .2, .1, .6], [.2, .18, .1, 1.64]].forEach(p => add(cyl(p[0], p[1], p[2]), M.chrome, 0, p[3], 0, pole));
  add(cyl(.06, .06, .56), M.chrome, 0, .28, 0, pole); add(cyl(.24, .28, .06), M.chrome, 0, .03, 0, pole); add(sph(.13), M.chrome, 0, 1.77, 0, pole);

  // שעון
  const clock = new T.Group(); clock.position.set(-1.46, 2.5, WZ + .06); scene.add(clock);
  const face = canvas(512, 512, (g) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 512); g.fillStyle = '#13253a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 66px Arial, sans-serif';
    for (let i = 1; i <= 12; i++) { const a = i * Math.PI / 6; g.fillText(i, 256 + Math.sin(a) * 182, 258 - Math.cos(a) * 182); }
    for (let i = 0; i < 60; i++) { g.save(); g.translate(256, 256); g.rotate(i * Math.PI / 30); g.fillRect(-2, -244, 4, i % 5 ? 9 : 18); g.restore(); }
  });
  const rim = add(cyl(.47, .47, .09, 48), M.red, 0, 0, 0, clock); rim.rotation.x = Math.PI / 2;
  add(new T.CircleGeometry(.415, 48), new T.MeshStandardMaterial({ map: face, roughness: .5 }), 0, 0, .05, clock, false);
  const hand = (len, w, m, z) => { const p = new T.Group(); p.position.z = z; clock.add(p); add(box(w, len, .012), m, 0, len / 2 - .04, 0, p); return p; };
  const hH = hand(.25, .036, M.dark, .065), hM = hand(.36, .024, M.red, .08);
  add(sph(.03, 14), M.dark, 0, 0, .085, clock);

  // מדף
  add(box(.95, .05, .26), M.white, -1.55, 1.52, WZ + .15);
  const jar = new T.Group(); jar.position.set(-1.28, 1.55, WZ + .16); scene.add(jar);
  add(cyl(.1, .1, .27), M.glass, 0, .14, 0, jar); add(cyl(.105, .105, .04), M.chrome, 0, .29, 0, jar); add(sph(.035, 14), M.chrome, 0, .33, 0, jar);
  [['#d8232f', .2, .055], ['#ffffff', .15, .065], ['#13253a', .23, .05]].forEach((b, i) => { const x = -1.9 + i * .17; add(cyl(b[2], b[2], b[1]), mat(b[0], .3), x, 1.545 + b[1] / 2, WZ + .15); add(cyl(.02, .025, .06), M.chrome, x, 1.575 + b[1], WZ + .15); });

  // לוח שנה
  const calG = new T.Group(); calG.position.set(1.42, 2.98, WZ + .05); scene.add(calG);
  const CW = .78, CH = .86;
  add(box(CW + .06, CH + .06, .03), M.dark, 0, -CH / 2, -.01, calG);
  const pageTex = d => canvas(384, 424, (g, w) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, 424); g.fillStyle = '#d8232f'; g.fillRect(0, 0, w, 100);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
    g.fillStyle = '#fff'; g.font = '700 58px Assistant, Arial, sans-serif'; g.fillText(d.month, w / 2, 54);
    g.fillStyle = '#13253a'; g.font = '700 210px Karantina, Arial, sans-serif'; g.fillText(d.day, w / 2, 236);
    g.font = '600 48px Assistant, Arial, sans-serif'; g.fillText(d.dow, w / 2, 376);
  });
  const page = add(new T.PlaneGeometry(CW, CH), new T.MeshStandardMaterial({ roughness: .8 }), 0, -CH / 2, .012, calG, false);
  const leafP = new T.Group(); leafP.position.z = .022; calG.add(leafP); leafP.visible = false;
  const leaf = add(new T.PlaneGeometry(CW, CH), new T.MeshStandardMaterial({ roughness: .8, side: T.DoubleSide }), 0, -CH / 2, 0, leafP);
  add(box(CW + .06, .06, .06), M.chrome, 0, 0, .02, calG);

  // כיסא ולקוח
  const base = add(cyl(.4, .46, .07, 40), M.chrome, 0, .035, .05); add(cyl(.08, .1, .42), M.chrome, 0, .26, .05);
  const seat = new T.Group(); seat.position.set(0, 0, .05); scene.add(seat);
  add(box(.84, .16, .74), M.red, 0, .54, 0, seat); add(box(.78, .92, .14), M.red, 0, 1.03, -.37, seat); add(box(.36, .2, .1), M.red, 0, 1.55, -.38, seat);
  for (const s of [-1, 1]) { add(box(.1, .07, .62), M.red, s * .47, .86, 0, seat); add(cyl(.03, .03, .28, 12), M.chrome, s * .47, .7, .2, seat); }
  const foot = add(box(.6, .04, .26), M.chrome, 0, .17, .62, seat); foot.rotation.x = .25;
  const capeG = new T.LatheGeometry([[.0, 1.36], [.15, 1.36], [.18, 1.31], [.34, 1.2], [.43, 1.02], [.49, .8], [.55, .58], [.53, .575]].map(p => new T.Vector2(p[0], p[1])), 44);
  const cape = add(capeG, M.cape, 0, 0, .06, seat); cape.scale.z = .92; M.cape.side = T.DoubleSide;
  add(new T.TorusGeometry(.155, .03, 10, 30), M.blue, 0, 1.365, .06, seat).rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) { add(cyl(.095, .08, .5, 16), M.jeans, s * .16, .4, .5, seat).rotation.x = -.18; const sh = add(sph(.11, 18), M.shoe, s * .16, .2, .64, seat); sh.scale.set(.85, .65, 1.45); }
  function head(skin, hairM, r, brow) {
    const g = new T.Group();
    add(cyl(r * .42, r * .46, r * .9), skin, 0, -r * .95, 0, g);
    const h = add(sph(r, 36), skin, 0, 0, 0, g); h.scale.set(.95, 1.06, .95);
    for (const s of [-1, 1]) {
      add(sph(r * .19, 16), skin, s * r * .95, -r * .04, 0, g).scale.x = .55;
      const e = add(sph(r * .1, 14), M.eye, s * r * .34, r * .06, r * .87, g, false); e.name = 'eye';
      add(box(r * .3, r * .075, r * .08), hairM, s * r * .35, r * brow, r * .87, g, false).rotation.z = -s * .1;
    }
    const n = add(sph(r * .15, 16), skin, 0, -r * .13, r * .95, g); n.scale.set(.85, 1, 1);
    return g;
  }
  const HY = 1.68, HR = .27;
  const cust = head(M.skin1, M.hair1, HR, .3); cust.position.set(0, HY, .06); seat.add(cust);
  const smile = add(new T.TorusGeometry(HR * .27, HR * .045, 8, 20, Math.PI), M.eye, 0, -HR * .34, HR * .84, cust, false); smile.rotation.z = Math.PI;
  // קווצות השיער: מתקצרות עם כל שלב
  const tufts = [];
  for (let i = 0; i < 150; i++) {
    const y = 1 - i / 149 * 1.45, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996;
    const d = new T.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    if (d.z > .18 && d.y < .56) continue;
    if (d.y < -.05 && d.z > -.1) continue;
    const m = add(sph(.075, 10), M.hair1, 0, 0, 0, cust);
    const dir = d.clone(); dir.x += Math.sin(i * 7.1) * .24; dir.y += Math.sin(i * 3.3) * .2; dir.normalize();
    m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir);
    tufts.push({ m, d, dir, k: .75 + .5 * Math.abs(Math.sin(i * 12.9)) });
  }
  function hair(L) { for (const t of tufts) { const len = .8 + L * 1.9 * t.k; t.m.scale.set(1, len, 1); t.m.position.copy(t.d).multiplyScalar(HR * .97).addScaledVector(t.dir, .05 * L * t.k * 1.6); t.m.position.y *= 1.05; } }

  // ספר
  const B = new T.Group(); B.position.set(.84, 0, -.34); scene.add(B);
  for (const s of [-1, 1]) add(cyl(.12, .1, .85, 18), M.dark, s * .14, .45, 0, B);
  const torso = add(new T.LatheGeometry([[0, .78], [.3, .78], [.31, .95], [.29, 1.2], [.31, 1.42], [.24, 1.56], [.1, 1.62], [0, 1.62]].map(p => new T.Vector2(p[0], p[1])), 36), M.white, 0, 0, 0, B); torso.scale.z = .74;
  const apron = add(new T.LatheGeometry([[.33, .55], [.325, .95], [.302, 1.2], [.305, 1.32]].map(p => new T.Vector2(p[0], p[1])), 30, -1.05, 2.1), M.red, 0, 0, .004, B); apron.scale.z = .76; M.red.side = T.DoubleSide;
  const bh = head(M.skin2, M.hair2, .25, .34); bh.position.set(0, 1.92, 0); B.add(bh);
  const cap = add(new T.SphereGeometry(.262, 32, 18, 0, Math.PI * 2, 0, 1.25), M.hair2, 0, .02, -.02, bh); cap.rotation.x = -.32;
  const quiff = add(sph(.13, 20), M.hair2, .02, .24, .12, bh); quiff.scale.set(1.45, .75, .9);
  for (const s of [-1, 1]) { const m = add(sph(.055, 16), M.hair2, s * .05, -.085, .225, bh); m.scale.set(1.35, .62, .7); m.rotation.z = -s * .3; }
  const beard = add(new T.SphereGeometry(.256, 30, 18, 0, Math.PI * 2, 2.02, 1.12), M.hair2, 0, .0, .006, bh); beard.scale.y = 1.07;
  const UP = new T.Vector3(0, 1, 0), tv = new T.Vector3();
  const link = (o, a, b) => { tv.subVectors(b, a); const l = tv.length(); o.position.copy(a).addScaledVector(tv, .5); o.scale.y = l; o.quaternion.setFromUnitVectors(UP, tv.normalize()); };
  function arm(side) {
    const up = add(cyl(.075, .085, 1, 16), M.white, 0, 0, 0), lo = add(cyl(.05, .062, 1, 16), M.skin2, 0, 0, 0), el = add(sph(.076, 16), M.white, 0, 0, 0), h = new T.Group();
    scene.add(h); add(sph(.075, 18), M.skin2, 0, 0, 0, h);
    add(sph(.1, 18), M.white, side * .27, 1.44, 0, B);
    const S = new T.Vector3(.84 + side * .29, 1.42, -.34), E = new T.Vector3(), D = new T.Vector3(), P = new T.Vector3();
    return { h, set(H) {
      const a = .36, b = .36; D.subVectors(H, S); let d = Math.min(D.length(), a + b - .005); D.normalize();
      const x = (a * a - b * b + d * d) / (2 * d), y = Math.sqrt(Math.max(0, a * a - x * x));
      P.set(side * .6, -1, .3); P.addScaledVector(D, -P.dot(D)).normalize();
      E.copy(S).addScaledVector(D, x).addScaledVector(P, y); h.position.copy(S).addScaledVector(D, d);
      link(up, S, E); link(lo, E, h.position); el.position.copy(E);
    } };
  }
  const aR = arm(1), aL = arm(-1);
  const scis = new T.Group(); aR.h.add(scis); scis.position.set(-.1, .03, .06);
  const blades = [1, -1].map(s => { const g = new T.Group(); scis.add(g); const b = add(cyl(.004, .024, .27, 4), M.steel, -.145, 0, s * .006, g); b.rotation.z = Math.PI / 2; b.scale.z = .35; add(box(.12, .016, .014), M.steel, .06, -s * .018, 0, g).rotation.z = -s * .3; add(new T.TorusGeometry(.036, .011, 8, 20), M.red, .15, -s * .05, 0, g); return g; });
  const comb = new T.Group(); aL.h.add(comb); add(box(.26, .03, .015), M.comb, -.02, .04, .07, comb); for (let i = 0; i < 12; i++) add(box(.009, .06, .01), M.comb, -.138 + i * .0215, 0, .07, comb, false);

  // שיער נופל וקונפטי
  const N = 130, bits = new T.InstancedMesh(box(.05, .014, .02), new T.MeshStandardMaterial({ roughness: .8 }), N), P = [];
  bits.frustumCulled = false; scene.add(bits);
  const dummy = new T.Object3D(), brown = col('#4a2a18'), party = ['#d8232f', '#ffffff', '#4fd0ea', '#ffcf3f'].map(col);
  for (let i = 0; i < N; i++) { P.push({ life: 0, p: new T.Vector3(0, -5, 0), v: new T.Vector3(), r: new T.Vector3(), s: 1 }); bits.setColorAt(i, brown); }
  let next = 0;
  function spawn(kind) {
    const i = next++ % N, b = P[i], R = Math.random;
    if (kind) { b.p.set((R() - .5) * .6, 2.1, .3); b.v.set((R() - .5) * 4.2, 1.8 + R() * 2.6, .4 + R() * 1.6); b.life = 3.4; b.s = 1.5; bits.setColorAt(i, party[i % 4]); }
    else { const a = R() * 3; b.p.set(Math.cos(a) * .27, HY + .2 + R() * .12, .1 + Math.sin(a) * .2); b.v.set((R() - .5) * .6, .25, .3 + R() * .3); b.life = 2.6; b.s = .8 + R() * .6; bits.setColorAt(i, brown); }
    b.r.set(R() * 6, R() * 6, R() * 6); bits.instanceColor.needsUpdate = true;
  }

  // מצב ומצלמה. w,h = כמה מהחדר חייב להיכנס למסך
  const V = { date: [0, 1.62, 0, 4.1, 3.75, 0, .06, 1], time: [-.15, 1.95, -.3, 3.95, 2.9, -.14, .02, .62], details: [.3, 1.68, 0, 2.5, 2.1, .2, .05, .3], done: [.1, 1.42, 0, 2.7, 2.9, 0, .06, 0] };
  let view = 'date', cur = V.date.slice(), px = 0, tx = 0, spin = 0, spinTo = 0, party0 = -9, wave = 0;
  let ch = 0, cm = 0, th = 0, picked = false, L = 1, flip = -1, lastDate = '';
  const setNow = () => { const p = window.Logic.now().time; th = +p.slice(0, 2) * 60 + +p.slice(3); };
  setNow(); ch = th;

  const E3 = t => 1 - Math.pow(1 - t, 3);
  let prev = 0, t = 0, seen = true, raf = 0;
  function size() { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); draw(0); }
  const hv = new T.Vector3();
  function draw(dt) {
    t += dt; const k = still ? 1 : 1 - Math.exp(-dt * 3.2), g = V[view];
    for (let i = 0; i < 8; i++) cur[i] += (g[i] - cur[i]) * k;
    tx += (px - tx) * (still ? 1 : 1 - Math.exp(-dt * 6));
    const f = Math.tan(cam.fov * Math.PI / 360), dist = Math.max(cur[4] / 2 / f, cur[3] / 2 / f / cam.aspect), yaw = cur[5] + tx * .5 + (still ? 0 : Math.sin(t * .35) * .035);
    cam.position.set(cur[0] + Math.sin(yaw) * dist, cur[1] + cur[6] * dist + .05, cur[2] + Math.cos(yaw) * dist); cam.lookAt(cur[0], cur[1], cur[2]);

    L += (cur[7] - L) * k; hair(L);
    ch += (th - ch) * (still ? 1 : 1 - Math.exp(-dt * 4.5)); hH.rotation.z = -ch / 720 * Math.PI * 2; hM.rotation.z = -ch / 60 * Math.PI * 2;
    stripe.offset.y -= dt * .22; stripe.offset.x = 0;
    if (flip >= 0) { flip += dt / .75; if (flip >= 1) { flip = -1; leafP.visible = false; } else { leafP.rotation.x = -E3(flip) * 2.7; } }

    spin += (spinTo - spin) * (still ? 1 : 1 - Math.exp(-dt * 2.1)); seat.rotation.y = spin;
    const done = view === 'done'; wave += ((done ? 1 : 0) - wave) * k;
    const burst = Math.sin(t * .9) > -.45 && !done, snip = burst ? Math.abs(Math.sin(t * 8.5)) : .55;
    blades[0].rotation.z = .06 + snip * .3; blades[1].rotation.z = -.06 - snip * .3;
    const s1 = Math.sin(t * .8), s2 = Math.cos(t * .8), rad = HR + .14 + L * .1;
    hv.set(.5 + L * .08 + s1 * .04, HY - .06 + s2 * .07, .24 + s2 * .06);
    hv.lerp(tv.set(1.4 + Math.sin(t * 7) * .1, 2.02, -.1).clone(), wave); aR.set(hv); aR.h.rotation.set(0, 0, -.35 + s1 * .1 - wave * .8);
    hv.set(.2 + s2 * .04, HY + rad * .82 + s1 * .025, -.12); hv.lerp(new T.Vector3(.5, 1.2, .1), wave); aL.set(hv); aL.h.rotation.set(-.3, 0, .15 + s1 * .1);
    bh.rotation.set(.2 - wave * .16, -.42 + wave * .3 + s1 * .06, wave * .08 * Math.sin(t * 3)); bh.position.y = 1.92 + Math.sin(t * 1.7) * .006;
    cust.rotation.set(0, Math.sin(t * .5) * .1, Math.sin(t * .7) * .035);
    const blink = (t % 3.7) < .12 ? .12 : 1; cust.children.forEach(c => { if (c.name === 'eye') c.scale.y = blink; }); const b2 = ((t + 1.4) % 4.3) < .12 ? .12 : 1; bh.children.forEach(c => { if (c.name === 'eye') c.scale.y = b2; });

    if (dt && burst && Math.random() < dt * 9) spawn(0);
    if (dt && t - party0 < .5) for (let i = 0; i < 4; i++) spawn(1);
    for (let i = 0; i < N; i++) {
      const b = P[i]; if (b.life > 0) { b.life -= dt; b.v.y -= dt * 4.2; b.v.multiplyScalar(1 - dt * .9); b.p.addScaledVector(b.v, dt); if (b.p.y < .015) { b.p.y = .015; b.v.set(0, 0, 0); } else { b.r.x += dt * 5; b.r.y += dt * 4; } }
      dummy.position.copy(b.p); dummy.rotation.set(b.r.x, b.r.y, b.r.z); dummy.scale.setScalar(b.life > 0 ? b.s * Math.min(1, b.life * 2) : 0); dummy.updateMatrix(); bits.setMatrixAt(i, dummy.matrix);
    }
    bits.instanceMatrix.needsUpdate = true;
    renderer.render(scene, cam);
  }
  function loop(n) { raf = 0; const dt = Math.min(.05, prev ? (n - prev) / 1000 : 0); prev = n; draw(dt); run(); }
  function run() { if (!raf && !still && seen && !document.hidden) raf = requestAnimationFrame(loop); }
  const ro = new ResizeObserver(size); ro.observe(host);
  const io = new IntersectionObserver(e => { seen = e[e.length - 1].isIntersecting; prev = 0; run(); }); io.observe(host);
  document.addEventListener('visibilitychange', () => { prev = 0; run(); });
  // גרירה או תנועת עכבר מזיזות את המצלמה
  let drag = null;
  host.addEventListener('pointerdown', e => { drag = { x: e.clientX, p: px }; });
  addEventListener('pointerup', () => { drag = null; }); addEventListener('pointercancel', () => { drag = null; });
  host.addEventListener('pointermove', e => { if (still) return; if (drag) px = Math.max(-1, Math.min(1, drag.p - (e.clientX - drag.x) / 160)); else if (e.pointerType === 'mouse') { const r = host.getBoundingClientRect(); px = -((e.clientX - r.left) / r.width - .5) * .7; } });

  function setPage(d, quick) {
    if (!quick && !still && page.material.map) { const old = leaf.material.map; leaf.material.map = page.material.map; leaf.material.needsUpdate = true; if (old) old.dispose(); leafP.rotation.x = 0; leafP.visible = true; flip = 0; }
    page.material.map = pageTex(d); page.material.needsUpdate = true;
  }
  const fmt = d => ({ day: +d.slice(8), month: Logic.MONTHS[+d.slice(5, 7) - 1], dow: (Logic.dow(d) === 6 ? '' : 'יום ') + Logic.DAYS[Logic.dow(d)] });
  Object.assign(api, {
    ok: true,
    view(v) { if (v !== view && v === 'done') { party0 = t; spinTo += Math.PI * 2; } view = v; if (still) draw(0); },
    date(d) { if (d === lastDate) return; setPage(fmt(d), !lastDate); lastDate = d; if (still) draw(0); },
    time(v) { picked = !!v; if (v) th = +v.slice(0, 2) * 60 + +v.slice(3); else setNow(); if (still) draw(0); }
  });
  setInterval(() => { if (!picked) { setNow(); if (still) draw(0); } }, 20000);
  api.date(Logic.now().date);
  if (document.fonts && document.fonts.load) Promise.all([document.fonts.load('700 40px Karantina', '1'), document.fonts.load('600 40px Assistant', 'א')]).then(() => { if (flip < 0) { page.material.map = pageTex(fmt(lastDate)); if (still) draw(0); } }).catch(() => {});
  size(); run();
})();
