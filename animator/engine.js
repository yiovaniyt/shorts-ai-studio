// Shorts AI Studio · 3D block-character animation engine (three.js).
// Reads a storyboard (cast, set, prop, timed shots) and exposes window.renderAt(t) for frame capture.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const W = 1080, H = 1920;
const SB = await (await fetch(new URLSearchParams(location.search).get('sb') || 'storyboard.json')).json();

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H); renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, W / H, 0.1, 500);
const hemi = new THREE.HemisphereLight(0xffffff, 0x777777, 1.2); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 60 }); sun.shadow.bias = -0.0008;
scene.add(sun, sun.target);
const glow = new THREE.PointLight(0xffd27a, 0, 9, 1.6); scene.add(glow);
const fill = new THREE.PointLight(0xffffff, 0, 30, 1.2); scene.add(fill); // keeps faces readable in dark sets

// ---------- helpers ----------
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };
const eOut = t => { t = clamp(t); return 1 - Math.pow(1 - t, 3); };
const back = t => { t = clamp(t); const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const V = (a, b, k) => a.map((x, i) => lerp(x, b[i], k));
let _s = (SB.seed || 1) * 9301 + 49297;
const rng = () => ((_s = (_s * 16807) % 2147483647) / 2147483647);
const pick = a => a[Math.floor(rng() * a.length)];
const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, ...o });
function box(w, h, d, c, r = 0.06, o) {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), typeof c === 'object' ? c : mat(c, o));
  m.castShadow = m.receiveShadow = true; return m;
}
function sph(r, c, o) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), typeof c === 'object' ? c : mat(c, o)); m.castShadow = true; return m; }
function cyl(rt, rb, h, c, o, seg = 20) { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), typeof c === 'object' ? c : mat(c, o)); m.castShadow = m.receiveShadow = true; return m; }
function at(o, x, y, z) { o.position.set(x, y, z); return o; }
function tex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
const STUD = tex(128, 128, (c) => { c.fillStyle = '#f2f2f2'; c.fillRect(0, 0, 128, 128); c.strokeStyle = 'rgba(0,0,0,.10)'; c.lineWidth = 3; c.strokeRect(1.5, 1.5, 125, 125);
  c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.arc(58, 58, 26, 0, 7); c.fill(); c.strokeStyle = 'rgba(0,0,0,.10)'; c.lineWidth = 4; c.beginPath(); c.arc(64, 64, 26, 0, 7); c.stroke(); });
STUD.wrapS = STUD.wrapT = THREE.RepeatWrapping;
function floor(g, c, size = 120, o = {}) { const t = STUD.clone(); t.needsUpdate = true; t.repeat.set(size / 2, size / 2); const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat(c, { roughness: 0.85, map: t, ...o })); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; g.add(m); return m; }
function stars(g, n = 600, minY = 0.05) {
  const v = []; for (let i = 0; i < n; i++) { const p = new THREE.Vector3(rng() - 0.5, rng() * 0.9 + minY, -rng()).normalize().multiplyScalar(200); v.push(p.x, p.y, p.z); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: '#fff', size: 1.4, sizeAttenuation: false })));
}

// ---------- faces (expressive, cartoon-style eyes; redrawn per frame for blinks, eye darts and lip sync) ----------
function drawFace(g, st, o) {
  const Wd = 512, Hd = 448; g.clearRect(0, 0, Wd, Hd);
  const e = st.expr;
  if (e === 'hidden') { g.fillStyle = '#0d0a14'; g.fillRect(0, 0, Wd, Hd); g.fillStyle = '#ffe04a'; g.beginPath(); g.ellipse(196, 200, 26, 16, .15, 0, 7); g.ellipse(316, 200, 26, 16, -.15, 0, 7); g.fill(); return; }
  const skin = o.skin || '#f2c9a0';
  const big = e === 'shock' || e === 'scared' || e === 'curious';
  const ex = [196, 316], ey = 196, rx = big ? 44 : 38, ry = big ? 54 : 46;
  const lid = Math.max(st.blink, e === 'sly' || e === 'sleepy' ? .45 : 0, e === 'determined' ? .2 : 0);
  // blush
  if (['happy', 'grin', 'talk', 'love', 'embarrassed'].includes(e) || st.blush) { g.fillStyle = 'rgba(255,90,110,.35)'; g.beginPath(); g.ellipse(130, 292, 34, 18, 0, 0, 7); g.ellipse(382, 292, 34, 18, 0, 0, 7); g.fill(); }
  for (let i = 0; i < 2; i++) {
    const x = ex[i];
    g.fillStyle = '#fff'; g.strokeStyle = '#151515'; g.lineWidth = 9;
    g.beginPath(); g.ellipse(x, ey, rx, ry, 0, 0, 7); g.fill(); g.stroke();
    const pr = e === 'shock' ? 13 : e === 'scared' ? 15 : 21;
    const px = x + st.lx * (rx - pr - 8), py = ey + 6 + st.ly * (ry - pr - 10);
    g.fillStyle = '#151515'; g.beginPath(); g.arc(px, py, pr, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(px - pr * .35, py - pr * .4, pr * .38, 0, 7); g.fill();
    if (lid > 0.02) { g.save(); g.beginPath(); g.ellipse(x, ey, rx + 5, ry + 5, 0, 0, 7); g.clip(); g.fillStyle = skin; g.fillRect(x - rx - 8, ey - ry - 8, rx * 2 + 16, (ry * 2 + 16) * lid); g.strokeStyle = '#151515'; g.lineWidth = 8; g.beginPath(); g.moveTo(x - rx - 6, ey - ry - 8 + (ry * 2 + 16) * lid); g.lineTo(x + rx + 6, ey - ry - 8 + (ry * 2 + 16) * lid); g.stroke(); g.restore(); }
  }
  // brows
  const brow = (x1, y1, x2, y2) => { g.strokeStyle = '#2a1d14'; g.lineWidth = 16; g.lineCap = 'round'; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
  const by = ey - ry - 22;
  if (e === 'shock' || e === 'curious') { brow(150, by - 16, 236, by - 26); brow(276, by - 26, 362, by - 16); }
  else if (e === 'scared' || e === 'worried' || e === 'sad') { brow(150, by - 2, 230, by - 22); brow(282, by - 22, 362, by - 2); }
  else if (e === 'determined' || e === 'yell' || e === 'angry') { brow(150, by - 18, 234, by + 4); brow(278, by + 4, 362, by - 18); }
  else if (e === 'confused' || e === 'sly') { brow(150, by - 22, 234, by - 14); brow(278, by + 2, 362, by + 2); }
  else { brow(152, by - 6, 232, by - 14); brow(280, by - 14, 360, by - 6); }
  // mouth
  const mx = 256, my = 330;
  const open = st.mouth;
  g.lineCap = 'round'; g.lineJoin = 'round';
  const oMouth = (w, h) => { g.fillStyle = '#3a0d12'; g.strokeStyle = '#151515'; g.lineWidth = 8; g.beginPath(); g.ellipse(mx, my, w, h, 0, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#ff6f7d'; g.beginPath(); g.ellipse(mx, my + h * .45, w * .6, h * .35, 0, 0, 7); g.fill(); };
  if (open > .05) oMouth(26 + open * 10, 10 + open * 26);
  else if (e === 'shock') oMouth(26, 36);
  else if (e === 'yell') oMouth(40, 32);
  else if (e === 'curious') oMouth(14, 14);
  else if (e === 'scared' || e === 'worried') { g.strokeStyle = '#151515'; g.lineWidth = 9; g.beginPath(); [[200, 336], [220, 322], [240, 336], [260, 322], [280, 336], [300, 322], [312, 334]].forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke(); }
  else if (e === 'sad' || e === 'angry') { g.strokeStyle = '#151515'; g.lineWidth = 10; g.beginPath(); g.moveTo(214, 346); g.quadraticCurveTo(256, e === 'sad' ? 300 : 320, 298, 346); g.stroke(); }
  else if (e === 'confused' || e === 'neutral') { g.strokeStyle = '#151515'; g.lineWidth = 9; g.beginPath(); g.moveTo(222, 334); g.quadraticCurveTo(256, e === 'neutral' ? 344 : 322, 296, 338); g.stroke(); }
  else if (e === 'sly') { g.strokeStyle = '#151515'; g.lineWidth = 9; g.beginPath(); g.moveTo(214, 330); g.quadraticCurveTo(270, 350, 306, 316); g.stroke(); }
  else { // happy / grin / determined: big smile with teeth
    g.fillStyle = '#3a0d12'; g.strokeStyle = '#151515'; g.lineWidth = 8; g.beginPath(); g.moveTo(200, 316); g.quadraticCurveTo(256, 392, 312, 316); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(206, 320); g.lineTo(306, 320); g.lineTo(300, 334); g.lineTo(212, 334); g.closePath(); g.fill();
    g.fillStyle = '#ff6f7d'; g.beginPath(); g.ellipse(256, 356, 22, 9, 0, 0, 7); g.fill();
  }
  if (st.tears) { g.fillStyle = 'rgba(90,180,255,.85)'; for (const x of [ex[0] + 10, ex[1] - 10]) { g.beginPath(); g.moveTo(x - 9, ey + ry - 4); g.quadraticCurveTo(x, ey + ry + 70, x + 9, ey + ry - 4); g.fill(); g.beginPath(); g.ellipse(x, ey + ry + 74, 11, 15, 0, 0, 7); g.fill(); } }
  // sweat drop
  if (e === 'scared' || e === 'worried' || st.sweat) { g.fillStyle = '#7fd3ff'; g.strokeStyle = '#2a7bb8'; g.lineWidth = 5; g.beginPath(); g.moveTo(400, 96); g.quadraticCurveTo(428, 150, 412, 168); g.quadraticCurveTo(388, 176, 386, 150); g.quadraticCurveTo(388, 128, 400, 96); g.fill(); g.stroke(); }
  if (o.glasses) { g.strokeStyle = '#1d1d1d'; g.lineWidth = 6; g.beginPath(); g.ellipse(ex[0], ey, rx + 10, ry + 8, 0, 0, 7); g.moveTo(ex[1] + rx + 10, ey); g.ellipse(ex[1], ey, rx + 10, ry + 8, 0, 0, 7); g.moveTo(ex[0] + rx + 14, ey - 6); g.lineTo(ex[1] - rx - 14, ey - 6); g.stroke(); }
  if (o.mustache) { g.fillStyle = '#4a2a14'; g.beginPath(); g.ellipse(228, 300, 34, 13, .25, 0, 7); g.ellipse(284, 300, 34, 13, -.25, 0, 7); g.fill(); }
}

// ---------- characters (block avatar style: cylinder head, glossy plastic, chunky accessories) ----------
const plastic = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: .38, clearcoat: .7, clearcoatRoughness: .25, ...o });
function roundedCylGeo(r, h, bevel = .14, seg = 40) {
  const pts = [new THREE.Vector2(0, -h / 2)];
  for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 + (i / 6) * Math.PI / 2; pts.push(new THREE.Vector2(r - bevel + Math.cos(a) * bevel, -h / 2 + bevel + Math.sin(a) * bevel)); }
  for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI / 2; pts.push(new THREE.Vector2(r - bevel + Math.cos(a) * bevel, h / 2 - bevel + Math.sin(a) * bevel)); }
  pts.push(new THREE.Vector2(0, h / 2));
  return new THREE.LatheGeometry(pts, seg);
}
const HEAD_R = .62, HEAD_H = 1.12;
function makeChar(o) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const legM = plastic(o.pants), shirtM = plastic(o.shirt), skinM = plastic(o.skin);
  const pbox = (w, h, d, m, r = .08) => { const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), m); b.castShadow = b.receiveShadow = true; return b; };
  const leg = x => { const p = at(new THREE.Group(), x, 1, 0); p.add(at(pbox(.5, 1, .52, legM), 0, -.5, 0)); p.add(at(pbox(.54, .2, .62, plastic(o.shoes || '#f5f5f5'), .07), 0, -.92, .04)); body.add(p); return p; };
  const legL = leg(-.26), legR = leg(.26);
  body.add(at(pbox(1.06, 1.06, .56, shirtM, .12), 0, 1.5, 0));
  if (o.stripe) body.add(at(pbox(1.08, .16, .58, plastic(o.stripe), .05), 0, 1.68, 0));
  if (o.logo) { const lt = tex(128, 128, (c) => { c.fillStyle = o.logo; c.beginPath(); c.moveTo(64, 14); c.lineTo(78, 50); c.lineTo(116, 50); c.lineTo(86, 74); c.lineTo(98, 112); c.lineTo(64, 90); c.lineTo(30, 112); c.lineTo(42, 74); c.lineTo(12, 50); c.lineTo(50, 50); c.closePath(); c.fill(); });
    body.add(at(new THREE.Mesh(new THREE.PlaneGeometry(.42, .42), new THREE.MeshStandardMaterial({ map: lt, transparent: true })), 0, 1.45, .285)); }
  const arm = x => { const p = at(new THREE.Group(), x, 1.97, 0); p.add(at(pbox(.48, .66, .52, shirtM, .1), 0, -.28, 0)); p.add(at(pbox(.46, .44, .5, skinM, .12), 0, -.8, 0)); body.add(p); return p; };
  const armL = arm(-.78), armR = arm(.78);
  const head = at(new THREE.Group(), 0, 2.04, 0); body.add(head);
  const neck = at(cyl(.25, .25, .14, skinM), 0, .05, 0); head.add(neck);
  const skull = new THREE.Mesh(roundedCylGeo(HEAD_R, HEAD_H), skinM); skull.castShadow = true; head.add(at(skull, 0, .66, 0));
  const fc = document.createElement('canvas'); fc.width = 512; fc.height = 448;
  const ft = new THREE.CanvasTexture(fc); ft.colorSpace = THREE.SRGBColorSpace; ft.anisotropy = 4;
  const faceGeo = new THREE.CylinderGeometry(HEAD_R + .006, HEAD_R + .006, .98, 40, 1, true, -1.0, 2.0);
  const face = new THREE.Mesh(faceGeo, new THREE.MeshStandardMaterial({ map: ft, transparent: true, roughness: .5, emissive: '#fff', emissiveMap: ft, emissiveIntensity: 0 }));
  head.add(at(face, 0, .64, 0));
  const hairG = new THREE.Group(); head.add(hairG); const hc = o.hairColor || '#4a2f1d';
  const hm = plastic(hc, { roughness: .5 });
  const HB = (w, h, d, x, y, z, r = .1, rx = 0, rz = 0) => { const b = pbox(w, h, d, hm, r); b.rotation.set(rx, 0, rz); hairG.add(at(b, x, y, z)); return b; };
  const top = 1.22;
  const cap = () => { const c = new THREE.Mesh(new THREE.SphereGeometry(HEAD_R + .05, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), hm); c.scale.y = .55; c.castShadow = true; hairG.add(at(c, 0, top - .14, 0)); };
  if (o.hair === 'messy' || o.hair === 'spiky') { cap(); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; HB(.34, .34, .34, Math.sin(a) * .38, top + .06, Math.cos(a) * .38 - .05, .08, .3, (i - 2.5) * .2); } HB(1.15, .5, .3, 0, .98, -.5); }
  if (o.hair === 'short') { cap(); HB(1.12, .42, .28, 0, 1.0, -.48); }
  if (o.hair === 'long') { cap(); HB(1.2, 1.15, .32, 0, .6, -.5, .12); HB(.24, .95, .8, -.62, .66, -.05, .1); HB(.24, .95, .8, .62, .66, -.05, .1); HB(1.0, .2, .22, 0, 1.14, .52, .08); }
  if (o.hair === 'pony') { cap(); hairG.add(at(new THREE.Mesh(new THREE.SphereGeometry(.26, 16, 12), hm), 0, 1.05, -.8)); HB(.24, .6, .24, 0, .66, -.86, .1); }
  if (o.hair === 'bun') { cap(); hairG.add(at(new THREE.Mesh(new THREE.SphereGeometry(.33, 18, 12), hm), 0, top + .26, -.12)); HB(1.12, .5, .26, 0, .92, -.48); }
  // hats / accessories
  const hatM = plastic(o.hatColor || '#e11d48');
  if (o.hat === 'cap') { const c = new THREE.Mesh(new THREE.SphereGeometry(HEAD_R + .07, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), hatM); c.scale.y = .6; hairG.add(at(c, 0, top - .12, 0)); hairG.add(at(pbox(.8, .07, .55, hatM, .03), 0, top - .1, .58)); }
  if (o.hat === 'beanie') { const c = new THREE.Mesh(new THREE.SphereGeometry(HEAD_R + .08, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), hatM); c.scale.y = .8; hairG.add(at(c, 0, top - .16, 0)); hairG.add(at(new THREE.Mesh(new THREE.SphereGeometry(.13, 12, 10), plastic('#fff')), 0, top + .38, 0)); }
  if (o.hat === 'tophat') { hairG.add(at(cyl(.75, .75, .06, hatM), 0, top, 0)); hairG.add(at(cyl(.48, .5, .75, hatM), 0, top + .4, 0)); }
  if (o.hat === 'crown') { const cm = plastic('#ffc93c', { metalness: .6, emissive: '#7a4a00', emissiveIntensity: .25 }); hairG.add(at(cyl(.5, .5, .25, cm, {}, 8), 0, top + .1, 0)); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const s = new THREE.Mesh(new THREE.ConeGeometry(.09, .22, 4), cm); hairG.add(at(s, Math.sin(a) * .48, top + .32, Math.cos(a) * .48)); } }
  if (o.hat === 'headphones') { const hpM = plastic('#222'); const band = new THREE.Mesh(new THREE.TorusGeometry(.68, .06, 8, 24, Math.PI), hpM); hairG.add(at(band, 0, .7, 0)); for (const x of [-.68, .68]) hairG.add(at(cyl(.2, .2, .18, plastic(o.hatColor || '#3b82f6')), x, .66, 0)).children.at(-1).rotation.z = Math.PI / 2; }
  const hold = at(new THREE.Group(), 0, -.98, .18); armR.add(hold);
  const emote = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false })); emote.scale.set(.9, .9, 1); emote.position.set(.75, 3.75, 0); emote.visible = false; root.add(emote);
  const ch = { root, body, legL, legR, armL, armR, head, face, hairG, hold, emote, o, st: { expr: 'neutral', lx: 0, ly: 0, blink: 0, mouth: 0, sweat: false, blush: false }, key: '' };
  ch.setFace = e => { ch.st.expr = e; face.material.emissiveIntensity = e === 'hidden' ? 1.4 : 0; };
  ch.redraw = () => { const s = ch.st; const k = `${s.expr}|${s.lx.toFixed(2)}|${s.ly.toFixed(2)}|${s.blink.toFixed(2)}|${s.mouth.toFixed(2)}|${s.sweat}|${s.blush}|${s.tears}`; if (k === ch.key) return; ch.key = k; drawFace(fc.getContext('2d'), s, o); ft.needsUpdate = true; };
  ch.setFace('neutral'); if (o.scale) root.scale.setScalar(o.scale); scene.add(root); return ch;
}
function pose(ch, p = {}) {
  const { x = 0, z = 0, y = 0, yaw = 0, aL = 0, aR = 0, aLz = 0, aRz = 0, lL = 0, lR = 0, hp = 0, hy = 0, hr = 0, lean = 0, face, sq = 1, hs = 1, look } = p;
  ch.root.position.set(x, y, z); ch.root.rotation.y = yaw;
  ch.armL.rotation.set(aL, 0, aLz); ch.armR.rotation.set(aR, 0, aRz); ch.legL.rotation.x = lL; ch.legR.rotation.x = lR;
  ch.head.rotation.set(hp, hy, hr); ch.head.scale.setScalar(hs);
  ch.body.rotation.x = lean; ch.body.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
  if (face) ch.setFace(face); if (look) { ch.st.lx = look[0]; ch.st.ly = look[1]; }
  ch.root.visible = true;
}
// life: blinking, idle eye darts and lip sync (mouth opens on each spoken word)
const WORDS = SB.words || [];
function speaking(T) { for (const [s, e] of WORDS) { if (T >= s && T <= e) { const k = (T - s) / Math.max(.08, e - s); return Math.sin(k * Math.PI) * (.6 + .4 * Math.abs(Math.sin(T * 23))); } if (s > T) break; } return 0; }
function life(ch, T, talking, seed = 0) {
  const s = ch.st; const ph = (T + seed * 1.7) % 3.1; s.blink = ph < .12 ? Math.sin(ph / .12 * Math.PI) : 0;
  if (s.expr !== 'shock' && !ch.lockLook) { const n = Math.floor((T + seed) / 1.3); s.lx = Math.sin(n * 12.9898 + seed) * .45; s.ly = Math.sin(n * 78.233 + seed) * .25; }
  s.mouth = talking ? speaking(T) : 0;
  ch.redraw();
}
const walk = (t, sp = 9, a = .6) => ({ lL: Math.sin(t * sp) * a, lR: -Math.sin(t * sp) * a, aL: -Math.sin(t * sp) * a * .8, aR: Math.sin(t * sp) * a * .8, y: Math.abs(Math.sin(t * sp)) * .1 });
const breathe = t => ({ sq: 1 + Math.sin(t * 3.2) * .015 });
const talkFace = (t, base = 'happy') => base;
// emote bubbles above heads: "!" "?" "💧" "♥" "!!"
const emoteTex = {}; function emoteFor(sym) { if (!emoteTex[sym]) emoteTex[sym] = tex(256, 256, (c) => { c.fillStyle = '#fff'; c.strokeStyle = '#151515'; c.lineWidth = 14; c.beginPath(); c.arc(128, 116, 92, 0, 7); c.fill(); c.stroke(); c.beginPath(); c.moveTo(80, 190); c.lineTo(60, 244); c.lineTo(118, 204); c.fill(); c.font = '900 130px Arial Black, Arial'; c.textAlign = 'center'; c.fillStyle = sym === '?' ? '#2563eb' : sym === '♥' ? '#e11d48' : '#e11d48'; c.fillText(sym, 128, 162); }); return emoteTex[sym]; }
function showEmote(ch, sym, t) { ch.emote.visible = true; ch.emote.material.map = emoteFor(sym); ch.emote.material.needsUpdate = true; const k = back(clamp(t / .25)); ch.emote.scale.set(.9 * k, .9 * k, 1); }

// ---------- props (mysterious objects) ----------
function makeProp(kind) {
  const g = new THREE.Group(); const gold = mat('#ffc93c', { metalness: .7, roughness: .25, emissive: '#7a4a00', emissiveIntensity: .5 });
  const glowM = c => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.2, roughness: .3 });
  const parts = { spin: null, needle: null };
  if (kind === 'compass') { g.add(cyl(.32, .32, .08, gold)); const face = cyl(.27, .27, .085, glowM('#fff5d0')); g.add(face); const n = box(.05, .04, .44, '#e33', .01); n.position.y = .06; g.add(n); parts.needle = n; }
  else if (kind === 'musicbox') { g.add(box(.6, .32, .45, '#8a4b2a', .04)); const lid = at(box(.62, .06, .47, '#a35a33', .02), 0, .19, -.2); lid.rotation.x = -1.0; g.add(lid); const d = new THREE.Mesh(new THREE.ConeGeometry(.07, .22, 10), glowM('#ff9ec4')); g.add(at(d, 0, .3, 0)); parts.spin = d; }
  else if (kind === 'mirror') { const fr = new THREE.Mesh(new THREE.TorusGeometry(.32, .05, 10, 30), gold); fr.scale.y = 1.35; g.add(fr); const gl = new THREE.Mesh(new THREE.CircleGeometry(.3, 30), glowM('#bfe9ff')); gl.scale.y = 1.35; g.add(gl); g.rotation.x = -.2; g.position.y = .3; }
  else if (kind === 'radio') { g.add(box(.62, .4, .28, '#6b3d22', .05)); g.add(at(cyl(.12, .12, .05, glowM('#ffd27a')), .14, 0, .15)).children; const gr = at(box(.24, .26, .02, '#2a1a10', .02), -.15, 0, .145); g.add(gr); const an = at(cyl(.012, .012, .5, '#ccc'), .2, .42, -.05); an.rotation.z = -.3; g.add(an); g.children[1].rotation.x = Math.PI / 2; }
  else if (kind === 'map') { const t = tex(256, 256, (c) => { c.fillStyle = '#e8d3a2'; c.fillRect(0, 0, 256, 256); c.strokeStyle = '#8a6a3a'; c.lineWidth = 3; c.setLineDash([8, 8]); c.beginPath(); c.moveTo(30, 220); c.bezierCurveTo(90, 120, 160, 210, 200, 60); c.stroke(); c.setLineDash([]); c.strokeStyle = '#d22'; c.lineWidth = 9; c.beginPath(); c.moveTo(185, 45); c.lineTo(215, 75); c.moveTo(215, 45); c.lineTo(185, 75); c.stroke(); });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(.7, .7), new THREE.MeshStandardMaterial({ map: t, emissive: '#fff', emissiveMap: t, emissiveIntensity: .5, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2 + .25; g.add(at(m, 0, .05, 0)); }
  else if (kind === 'key') { const km = new THREE.MeshStandardMaterial({ color: '#8fe8ff', emissive: '#3ad0ff', emissiveIntensity: 1, transparent: true, opacity: .85, roughness: .05 }); g.add(new THREE.Mesh(new THREE.TorusGeometry(.14, .05, 10, 24), km)); g.add(at(box(.07, .07, .55, km, .02), 0, 0, .36)); g.add(at(box(.07, .15, .08, km, .02), 0, -.08, .56)); g.rotation.x = -Math.PI / 2; g.position.y = .1; }
  else if (kind === 'letter') { g.add(box(.6, .03, .4, '#f4efe4', .01)); const s = cyl(.07, .07, .04, '#c0392b'); g.add(at(s, 0, .03, 0)); }
  else if (kind === 'clock') { const b = cyl(.33, .33, .1, '#5a3a22'); b.rotation.x = Math.PI / 2; g.add(b); const f = new THREE.Mesh(new THREE.CircleGeometry(.28, 30), glowM('#fff8e0')); g.add(at(f, 0, 0, .055)); const hnd = at(box(.03, .22, .02, '#222', .01), 0, .09, .07); const piv = new THREE.Group(); piv.add(hnd); at(piv, 0, 0, 0); g.add(piv); parts.spin = piv; g.position.y = .34; }
  else if (kind === 'robot') { g.add(at(box(.4, .35, .3, '#9aa7b8', .06), 0, .3, 0)); g.add(at(box(.34, .28, .28, '#b8c4d4', .06), 0, .62, 0)); [-.08, .08].forEach(x => g.add(at(sph(.04, glowM('#44ffd2')), x, .64, .15))); g.add(at(cyl(.015, .015, .15, '#ccc'), 0, .83, 0)); g.add(at(sph(.035, glowM('#ff4466')), 0, .92, 0)); g.position.y = -.1; }
  else { /* tiny door */ g.add(at(box(.5, .75, .08, '#3f2a55', .03), 0, .37, 0)); g.add(at(box(.6, .82, .05, '#1c1426', .02), 0, .4, -.03)); g.add(at(sph(.035, gold), .17, .35, .06)); g.add(at(new THREE.Mesh(new THREE.PlaneGeometry(.42, .04), glowM('#ffcf6b')), 0, .02, .05)); }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { g, parts };
}

// ---------- sets ----------
const sets = {};
function defSet(name, light, build) { const g = new THREE.Group(); g.visible = false; scene.add(g); sets[name] = { g, light, ...build(g) }; }
const NIGHT = (o = {}) => ({ sky: '#141a3a', fog: ['#141a3a', 16, 70], hemi: '#aab6ff', ground: '#2a2a3a', hi: 1.0, sun: '#c8d4ff', si: 1.1, sp: [-6, 14, 6], dark: true, ...o });
function trees(g, n, colorA, colorB, spread = 40, near = -4) {
  for (let i = 0; i < n; i++) { const x = (rng() - .5) * spread, z = near - rng() * 30; if (Math.abs(x) < 2.6 && z > -8) continue; const t = new THREE.Group();
    t.add(at(box(.6, 2.2, .6, '#6b4423', .06), 0, 1.1, 0));
    const leaf = rng() < .5 ? colorA : colorB; t.add(at(box(2.4, 1.6, 2.4, leaf, .35), 0, 2.8, 0)); t.add(at(box(1.6, 1.1, 1.6, leaf, .3), 0, 3.9, 0));
    t.scale.setScalar(.8 + rng() * .7); t.rotation.y = rng() * 3; g.add(at(t, x, 0, z)); }
}
function clouds(g, n = 8) { const arr = []; for (let i = 0; i < n; i++) { const c = new THREE.Group(); const k = 2 + Math.floor(rng() * 3); for (let j = 0; j < k; j++) c.add(at(box(3 + rng() * 3, 1.4 + rng(), 2.4, mat('#ffffff', { roughness: 1, emissive: '#ffffff', emissiveIntensity: .25 }), .6), j * 2.2 - k, rng() * .6, rng() * .8));
  c.userData = { x: (rng() - .5) * 120, y: 22 + rng() * 14, z: -50 - rng() * 40, s: .4 + rng() * .6 }; c.position.set(c.userData.x, c.userData.y, c.userData.z); g.add(c); arr.push(c); } return arr; }
function skyDome(g, top, bottom) { const t = tex(16, 256, (c) => { const gr = c.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, top); gr.addColorStop(.62, bottom); gr.addColorStop(1, bottom); c.fillStyle = gr; c.fillRect(0, 0, 16, 256); });
  const m = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false, depthWrite: false })); g.add(m); return m; }
// Block-world decoration kit: flowers, bushes, rocks, fences, lamps, signs (kept away from the action area)
function dress(g, opts = {}) {
  const { flowers = 30, bushes = 10, rocks = 8, fence = true, lamps = 2, sign = true, grassC = '#4caf3f' } = opts;
  const spot = () => { let x, z; do { x = (rng() - .5) * 26; z = -2 - rng() * 18; } while (Math.abs(x) < 4.5 && z > -7); return [x, z]; };
  const fc = ['#ff4d6d', '#ffd23f', '#ffffff', '#b15cff', '#ff8a1f', '#3bb0ff'];
  for (let i = 0; i < flowers; i++) { const [x, z] = spot(); const f = new THREE.Group(); f.add(at(box(.07, .45, .07, '#2f8f3a', .02), 0, .22, 0)); f.add(at(box(.26, .2, .26, pick(fc), .06), 0, .5, 0)); f.add(at(box(.1, .1, .1, '#ffe66d', .03), 0, .62, 0)); g.add(at(f, x, 0, z)); }
  for (let i = 0; i < bushes; i++) { const [x, z] = spot(); const b = box(1.2 + rng(), .8 + rng() * .4, 1 + rng() * .6, grassC, .3); b.rotation.y = rng() * 3; g.add(at(b, x, .45, z)); }
  for (let i = 0; i < rocks; i++) { const [x, z] = spot(); const r = box(.6 + rng() * .8, .4 + rng() * .5, .6 + rng() * .6, pick(['#8a8f99', '#9aa0aa', '#7a7f88']), .15); r.rotation.y = rng() * 3; g.add(at(r, x, .25, z)); }
  if (fence) { const fm = mat('#b07a45'); for (let i = 0; i < 12; i++) { const x = -11 + i * 2; if (Math.abs(x) < 3) continue; g.add(at(box(.18, 1.1, .18, fm, .04), x, .55, -7.5)); g.add(at(box(2, .14, .1, fm, .03), x + 1, .8, -7.5)); g.add(at(box(2, .14, .1, fm, .03), x + 1, .45, -7.5)); } }
  for (let i = 0; i < lamps; i++) { const x = i % 2 ? 5.5 : -5.5, z = -4 - i * 3; g.add(at(box(.18, 3.4, .18, '#3a3a44', .04), x, 1.7, z)); const l = box(.5, .5, .5, mat('#fff3c0', { emissive: '#ffd27a', emissiveIntensity: 1.4 }), .1); g.add(at(l, x, 3.55, z)); }
  if (sign) { const st = tex(256, 128, (c) => { c.fillStyle = '#c98b4f'; c.fillRect(0, 0, 256, 128); c.strokeStyle = '#7a4a22'; c.lineWidth = 10; c.strokeRect(5, 5, 246, 118); c.fillStyle = '#3a1f0a'; c.font = '900 72px Arial Black, Arial'; c.textAlign = 'center'; c.fillText('?!', 128, 92); });
    const sg = new THREE.Group(); sg.add(at(box(.16, 1.6, .16, '#7a4a22', .04), 0, .8, 0)); const pl = new THREE.Mesh(new THREE.BoxGeometry(1.4, .7, .1), [mat('#c98b4f'), mat('#c98b4f'), mat('#c98b4f'), mat('#c98b4f'), new THREE.MeshStandardMaterial({ map: st }), mat('#c98b4f')]); pl.castShadow = true; sg.add(at(pl, 0, 1.55, 0)); sg.rotation.y = .3; g.add(at(sg, -3.6, 0, -4.5)); }
}
function fireflies(g, color = '#fff6a0', n = 40) { const arr = []; const m = new THREE.MeshBasicMaterial({ color }); for (let i = 0; i < n; i++) { const p = new THREE.Mesh(new THREE.SphereGeometry(.035, 6, 4), m); p.userData = { x: (rng() - .5) * 10, y: .5 + rng() * 3, z: -rng() * 8 + 1, o: rng() * 9 }; arr.push(p); g.add(p); } return arr; }
function room(g, wall, floorC, w = 14, h = 7) {
  const f = floor(g, floorC, 40); g.add(at(box(w, h, .4, mat(wall, { roughness: .9 }), .02), 0, h / 2, -5));
  g.add(at(box(.4, h, 14, mat(wall, { roughness: .9 }), .02), -w / 2, h / 2, 2)); g.add(at(box(.4, h, 14, mat(wall, { roughness: .9 }), .02), w / 2, h / 2, 2)); return f;
}

defSet('forest', { sky: '#7ec8ff', fog: ['#bfe6ff', 30, 120], hemi: '#ffffff', ground: '#5a8a4a', hi: 1.15, sun: '#fff3d6', si: 2.4, sp: [8, 14, 6], day: true, dark: true }, g => { floor(g, '#5cbf4a'); dress(g, { grassC: '#3fa84a' }); trees(g, 60, '#3aa84a', '#2f9a3e'); const dome = skyDome(g, '#3d8fe0', '#bfe6ff'); const cl = clouds(g);
  g.add(at(cyl(.45, .55, .5, '#7a4a2a'), 1.5, .25, -1.6)); return { prop: [1.5, .55, -1.6], ff: fireflies(g), dome, cl }; });
defSet('coast', { sky: '#7ec8ff', fog: ['#cfefff', 30, 120], hemi: '#ffffff', ground: '#c0a870', hi: 1.15, sun: '#fff3d6', si: 2.4, sp: [8, 14, 6], day: true, dark: true }, g => { floor(g, '#e8d49a'); dress(g, { flowers: 8, bushes: 4, rocks: 14, fence: false, lamps: 0 }); const dome = skyDome(g, '#3d8fe0', '#cfefff'); const cl = clouds(g);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(200, 80), mat('#2a8fd8', { roughness: .15, metalness: .2 })); sea.rotation.x = -Math.PI / 2; g.add(at(sea, 0, .02, -45));
  const lh = new THREE.Group(); for (let i = 0; i < 6; i++) lh.add(at(cyl(1.3 - i * .1, 1.4 - i * .1, 1.6, i % 2 ? '#f4f4f4' : '#d33a3a'), 0, .8 + i * 1.6, 0));
  lh.add(at(cyl(1.0, 1.0, 1.2, mat('#fff4b0', { emissive: '#ffd860', emissiveIntensity: 1.2 })), 0, 10.4, 0)); lh.add(at(new THREE.Mesh(new THREE.ConeGeometry(1.3, 1, 12), mat('#2a2a2a')), 0, 11.5, 0));
  const beam = new THREE.Mesh(new THREE.ConeGeometry(2.5, 26, 24, 1, true), new THREE.MeshBasicMaterial({ color: '#fff3b0', transparent: true, opacity: .16, depthWrite: false, side: THREE.DoubleSide })); beam.rotation.z = Math.PI / 2; beam.position.x = 13; const piv = at(new THREE.Group(), 0, 10.4, 0); piv.add(beam); lh.add(piv);
  g.add(at(lh, -6, 0, -12)); for (let i = 0; i < 8; i++) { const r = new THREE.Mesh(new THREE.DodecahedronGeometry(.5 + rng() * 1.2), mat('#55504a', { flatShading: true })); r.castShadow = true; g.add(at(r, (rng() - .5) * 18, .3, -3 - rng() * 8)); }
  g.add(at(new THREE.Mesh(new THREE.DodecahedronGeometry(.6), mat('#8a847c', { flatShading: true })), 1.5, .3, -1.6)); return { prop: [1.5, .85, -1.6], beam: piv, dome, cl }; });
defSet('library', { sky: '#1a120c', hemi: '#ffe0b0', ground: '#2a1a10', hi: .8, sun: '#ffd0a0', si: 1.2, sp: [4, 12, 8], dark: true }, g => {
  const f = room(g, '#4a3326', '#6b4228'); const cols = ['#c0392b', '#2e86c1', '#27ae60', '#f39c12', '#8e44ad', '#d35400', '#16a085'];
  for (let s = 0; s < 5; s++) { g.add(at(box(13, .15, .9, '#5a3420', .02), 0, .6 + s * 1.25, -4.4)); for (let i = 0; i < 40; i++) { const h = .7 + rng() * .35; g.add(at(box(.24, h, .7, pick(cols), .03), -6.2 + i * .31, .68 + s * 1.25 + h / 2, -4.4)); } }
  g.add(at(box(2.6, .15, 1.3, '#5a3420', .04), 1.5, 1.15, -1.8)); [[-.0, -1.3], [3, -1.3], [0, -2.3], [3, -2.3]].forEach(([x, z]) => g.add(at(box(.14, 1.1, .14, '#4a2a18', .03), x, .55, z)));
  const lamp = sph(.25, mat('#fff0c0', { emissive: '#ffcc66', emissiveIntensity: 1.5 })); g.add(at(lamp, -.8 + 1.5, 1.6, -2.2)); return { prop: [1.7, 1.45, -1.7], dust: fireflies(g, '#ffe7b0', 50) }; });
defSet('attic', { sky: '#140f18', hemi: '#c8b0ff', ground: '#2a1a14', hi: .55, sun: '#cfd8ff', si: 1.4, sp: [0, 8, -10], dark: true }, g => {
  floor(g, '#7a5236', 40); g.add(at(box(14, 7, .4, '#5a3d2a', .02), 0, 3.5, -5));
  const rL = box(9, .3, 16, '#4a3020', .02); rL.rotation.z = .75; g.add(at(rL, -4, 4.2, 0)); const rR = box(9, .3, 16, '#4a3020', .02); rR.rotation.z = -.75; g.add(at(rR, 4, 4.2, 0));
  const win = new THREE.Mesh(new THREE.CircleGeometry(.9, 30), new THREE.MeshBasicMaterial({ color: '#cfe0ff' })); g.add(at(win, 0, 4.6, -4.75));
  for (let i = 0; i < 6; i++) g.add(at(box(.8 + rng(), .7 + rng() * .6, .8, pick(['#a07850', '#8a6440', '#b48a5a']), .05), (rng() - .5) * 9, .45, -2.5 - rng() * 2));
  g.add(at(box(1.6, .9, .9, '#6a3a1a', .08), 1.5, .45, -1.7)); g.add(at(box(1.65, .12, .95, '#ffc93c', .03), 1.5, .85, -1.7)); return { prop: [1.5, 1.1, -1.7], dust: fireflies(g, '#e8dcff', 60) }; });
defSet('desert', { sky: '#ffb36b', fog: ['#ffcf98', 30, 120], hemi: '#fff2d8', ground: '#d9a654', hi: 1.1, sun: '#ffe1a8', si: 2.6, sp: [10, 12, 4], day: true, dark: true }, g => { floor(g, '#f0c070'); dress(g, { flowers: 0, bushes: 0, rocks: 12, fence: true, lamps: 0, grassC: '#c8a050' }); const dome = skyDome(g, '#ff8a4a', '#ffd9a0'); const cl = clouds(g, 4);
  for (let i = 0; i < 10; i++) { const d = sph(6 + rng() * 6, mat('#e8b357', { roughness: 1 })); d.scale.y = .25; g.add(at(d, (rng() - .5) * 80, 0, -25 - rng() * 40)); }
  const cactus = (x, z, s) => { const c = new THREE.Group(), m = mat('#3e9a4a'); c.add(at(box(.7, 3.2, .7, m, .3), 0, 1.6, 0)); c.add(at(box(.5, 1.2, .5, m, .22), -.65, 1.9, 0)); c.add(at(box(.5, 1, .5, m, .22), .65, 2.3, 0)); c.scale.setScalar(s); g.add(at(c, x, 0, z)); };
  cactus(-3.5, -3, 1); cactus(4.5, -6, 1.3); cactus(-8, -12, 1.5); g.add(at(new THREE.Mesh(new THREE.SphereGeometry(5, 24, 16), new THREE.MeshBasicMaterial({ color: '#fff3a0' })), 20, 22, -100));
  const mound = sph(.8, '#e0b060'); mound.scale.y = .35; g.add(at(mound, 1.5, 0, -1.6)); return { prop: [1.5, .4, -1.6], dome, cl }; });
defSet('snow', { sky: '#9ad0ff', fog: ['#e4f2ff', 30, 120], hemi: '#ffffff', ground: '#b0c0d8', hi: 1.15, sun: '#fff3d6', si: 2.4, sp: [8, 14, 6], day: true, dark: true }, g => { floor(g, '#f4f8ff'); dress(g, { flowers: 0, grassC: '#e8f0ff', fence: true, lamps: 2 }); const dome = skyDome(g, '#5a9ae8', '#e4f2ff'); const cl = clouds(g);
  trees(g, 40, '#3a9a6a', '#2f8a5e'); const fl = []; const fm = new THREE.MeshBasicMaterial({ color: '#fff' });
  for (let i = 0; i < 160; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(.05, 6, 4), fm); m.userData = { x: (rng() - .5) * 16, z: -rng() * 14 + 4, y: rng() * 10, s: .6 + rng() }; g.add(m); fl.push(m); }
  const sm = new THREE.Group(); [[.9, .8], [.65, 2], [.45, 2.9]].forEach(([r, y]) => sm.add(at(sph(r, '#fff'), 0, y, 0))); g.add(at(sm, -3, 0, -3));
  const mound = sph(.8, '#ffffff'); mound.scale.y = .35; g.add(at(mound, 1.5, 0, -1.6)); return { prop: [1.5, .4, -1.6], flakes: fl, dome, cl }; });
defSet('beach', { sky: '#ff9a6b', fog: ['#ffb08a', 30, 120], hemi: '#ffe0c8', ground: '#e0b080', hi: 1.15, sun: '#ffd0a0', si: 2.2, sp: [-10, 8, -6], day: true, dark: true }, g => { floor(g, '#f2d49a'); dress(g, { flowers: 0, bushes: 3, rocks: 8, fence: false, lamps: 0 }); const dome = skyDome(g, '#ff7a5a', '#ffd6a0'); const cl = clouds(g, 5);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(200, 80), mat('#2bb0c8', { roughness: .15, metalness: .2 })); sea.rotation.x = -Math.PI / 2; g.add(at(sea, 0, .03, -46));
  const foam = []; for (let i = 0; i < 4; i++) { const f = box(40, .04, .2, '#ffffff', .02); g.add(at(f, 0, .06, -6.5 - i * 1.2)); foam.push(f); }
  g.add(at(new THREE.Mesh(new THREE.SphereGeometry(7, 24, 16), new THREE.MeshBasicMaterial({ color: '#ffe08a' })), -15, 6, -110));
  const palm = (x, z) => { const p = new THREE.Group(); for (let i = 0; i < 6; i++) p.add(at(cyl(.22, .26, .9, '#8a6a3a'), i * .08, .45 + i * .85, 0)); for (let k = 0; k < 6; k++) { const l = box(2.6, .08, .5, '#2e8a3a', .04); l.rotation.y = k * 1.05; l.rotation.z = -.35; const piv = at(new THREE.Group(), .5, 5.3, 0); l.position.x = 1.2; piv.rotation.y = k * 1.05; piv.add(l); p.add(piv); } g.add(at(p, x, 0, z)); };
  palm(-4, -3.5); palm(5, -5); const mound = sph(.8, '#ecc888'); mound.scale.y = .35; g.add(at(mound, 1.5, 0, -1.6)); return { prop: [1.5, .4, -1.6], foam, dome, cl }; });
defSet('museum', { sky: '#120e16', hemi: '#e8e0ff', ground: '#2a2630', hi: .7, sun: '#fff0dd', si: 1.3, sp: [3, 12, 8], dark: true }, g => {
  const f = room(g, '#3a3344', '#ffffff'); f.material.map = tex(512, 512, (c) => { for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { c.fillStyle = (i + j) % 2 ? '#e8e4ee' : '#b8b0c8'; c.fillRect(i * 64, j * 64, 64, 64); } }); f.material.map.wrapS = f.material.map.wrapT = THREE.RepeatWrapping; f.material.map.repeat.set(10, 10);
  for (const x of [-5, -2.5, 2.5, 5]) g.add(at(cyl(.35, .4, 6.5, '#d8d0e4'), x, 3.25, -4));
  const dino = new THREE.Group(); for (let i = 0; i < 12; i++) dino.add(at(box(.35, .25, .25, '#efe6d0', .06), -2.5 + i * .45, 2.4 + Math.sin(i / 2) * .5, 0)); for (const x of [-1.2, 1.2]) { dino.add(at(box(.18, 2, .18, '#efe6d0', .05), x, 1.2, .2)); dino.add(at(box(.18, 2, .18, '#efe6d0', .05), x, 1.2, -.2)); } dino.add(at(box(.8, .6, .5, '#efe6d0', .1), 3.1, 3, 0)); g.add(at(dino, -1.5, 0, -3));
  g.add(at(box(.9, 1.1, .9, '#f4f0ff', .05), 1.6, .55, -1.6)); const glass = box(.75, .7, .75, new THREE.MeshStandardMaterial({ color: '#cfe8ff', transparent: true, opacity: .25, roughness: .05 }), .03); g.add(at(glass, 1.6, 1.45, -1.6));
  return { prop: [1.6, 1.3, -1.6] }; });
defSet('park', { sky: '#7ec8ff', fog: ['#d6f0ff', 30, 120], hemi: '#ffffff', ground: '#5a8a4a', hi: 1.15, sun: '#fff3d6', si: 2.4, sp: [8, 14, 6], day: true, dark: true }, g => { floor(g, '#5cbf4a'); dress(g, { grassC: '#45b04a', lamps: 4 }); const dome = skyDome(g, '#3d8fe0', '#d6f0ff'); const cl = clouds(g);
  const wheel = new THREE.Group(); wheel.add(new THREE.Mesh(new THREE.TorusGeometry(6, .15, 8, 60), mat('#ff4d8d', { emissive: '#ff4d8d', emissiveIntensity: .6 })));
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; const s = box(.1, 6, .1, '#ddd', .03); s.rotation.z = a; wheel.add(s); const cab = box(.8, .7, .7, ['#ffd23f', '#3bceac', '#ee4266'][i % 3], .12, { emissive: ['#ffd23f', '#3bceac', '#ee4266'][i % 3], emissiveIntensity: .4 }); wheel.add(at(cab, Math.cos(a) * 6, Math.sin(a) * 6, .4)); }
  g.add(at(wheel, -5, 7, -16)); g.add(at(box(.5, 8, .5, '#888', .05), -5, 3.5, -16.6));
  const bulbs = []; for (let i = 0; i < 20; i++) { const b = sph(.09, new THREE.MeshBasicMaterial({ color: ['#ffd23f', '#ff4d8d', '#3bceac'][i % 3] })); g.add(at(b, -6 + i * .6, 3.5 + Math.sin(i * .5) * .3, -5)); bulbs.push(b); }
  g.add(at(box(2, .12, .6, '#d9534f', .03), 1.6, .5, -1.6)); g.add(at(box(2, .6, .1, '#d9534f', .03), 1.6, .85, -1.9)); return { prop: [1.6, .75, -1.6], wheel, dome, cl }; });
defSet('moon', { sky: '#03040a', hemi: '#c8d0ff', ground: '#303040', hi: .5, sun: '#ffffff', si: 3, sp: [-8, 10, 6] }, g => { floor(g, '#9a9aa2', 300);
  for (let i = 0; i < 26; i++) { const r = .6 + rng() * 2.2; const c = new THREE.Mesh(new THREE.TorusGeometry(r, r * .22, 8, 24), mat('#7d7d86')); c.rotation.x = Math.PI / 2; c.scale.z = .5; g.add(at(c, (rng() - .5) * 40, .05, -3 - rng() * 40)); }
  stars(g, 800, .02); const et = tex(512, 256, (c, w, h) => { c.fillStyle = '#2e7de0'; c.fillRect(0, 0, w, h); c.fillStyle = '#4fbf5a'; for (let i = 0; i < 9; i++) { c.beginPath(); c.ellipse(rng() * w, 40 + rng() * 170, 30 + rng() * 60, 20 + rng() * 40, rng() * 3, 0, 7); c.fill(); } });
  const earth = new THREE.Mesh(new THREE.SphereGeometry(9, 32, 24), new THREE.MeshBasicMaterial({ map: et })); g.add(at(earth, -14, 30, -90));
  g.add(at(box(2.4, 1.6, 2.4, '#e8e8f0', .3), -4, .8, -6)); g.add(at(cyl(.9, .9, .2, mat('#6ad0ff', { emissive: '#3aa0ff', emissiveIntensity: .8 })), -4, 1.7, -6));
  return { prop: [1.5, .35, -1.6], earth }; });
defSet('school', { sky: '#fff0d8', hemi: '#ffffff', ground: '#8a7a66', hi: 1.1, sun: '#fff4e0', si: 1.8, sp: [5, 12, 8] }, g => { room(g, '#f4e3c3', '#c79a63');
  for (let i = 0; i < 12; i++) g.add(at(box(.9, 3, .5, ['#ff7a3a', '#ffd43b', '#3bb0ff', '#7ad36a'][i % 4], .06), -5.5 + i * .95, 1.5, -4.6));
  g.add(at(box(2.4, .12, .7, '#8a5a2b', .03), 1.6, .8, -1.8)); [[.6, -1.6], [2.6, -1.6]].forEach(([x, z]) => g.add(at(box(.12, .8, .5, '#555', .03), x, .4, z))); return { prop: [1.6, 1, -1.8] }; });
defSet('city', { sky: '#7ec8ff', fog: ['#d6f0ff', 30, 120], hemi: '#ffffff', ground: '#7a7f88', hi: 1.15, sun: '#fff3d6', si: 2.4, sp: [8, 14, 6], day: true, dark: true }, g => { floor(g, '#8a8f99'); dress(g, { flowers: 10, bushes: 6, fence: false, lamps: 0, sign: true }); const dome = skyDome(g, '#3d8fe0', '#d6f0ff'); const cl = clouds(g); g.add(at(box(40, .12, 3, '#b8bcc6', .02), 0, .06, -2.5));
  for (let side of [-1, 1]) for (let i = 0; i < 7; i++) { const w = 2.5 + rng() * 2, h = 5 + rng() * 9, x = side * (5 + i * 3.2 + rng()); const b = box(w, h, 3, pick(['#e45b5b', '#4f8fe0', '#f2b84b', '#7a5ae0', '#4fbf8f']), .05); g.add(at(b, x, h / 2, -8 - rng() * 6));
    const wt = tex(64, 128, (c) => { c.fillStyle = '#1a1e30'; c.fillRect(0, 0, 64, 128); for (let y = 6; y < 124; y += 14) for (let xx = 6; xx < 60; xx += 14) { c.fillStyle = rng() < .45 ? '#ffd88a' : '#22263a'; c.fillRect(xx, y, 8, 9); } });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w * .9, h * .9), new THREE.MeshBasicMaterial({ map: wt })); b.add(at(face, 0, 0, 1.52)); }
  for (const x of [-3.5, 3.5]) { g.add(at(cyl(.08, .1, 4, '#333'), x, 2, -3.6)); const l = sph(.3, mat('#fff3c0', { emissive: '#ffd27a', emissiveIntensity: 2 })); g.add(at(l, x, 4.1, -3.6)); }
  g.add(at(box(.6, 1.1, .5, '#2b5ba8', .1), 2.4, .55, -1.8)); return { prop: [1.6, .25, -1.6], dome, cl }; });

const SET_ALIASES = { lighthouse: 'coast', ocean: 'beach', space: 'moon' };
const setKey = n => sets[n] ? n : (SET_ALIASES[n] || 'forest');
let SETNAME = setKey(SB.set), SET = sets[SETNAME];

// ---------- cast ----------
const PAL = { skin: ['#f2c9a0', '#e0ac7e', '#c68a5e', '#8d5a3b', '#f6d5b8'], shirt: ['#ff8a1f', '#3b82f6', '#e11d48', '#10b981', '#8b5cf6', '#f59e0b', '#06b6d4'], pants: ['#27346b', '#1f2937', '#4b2e1a', '#334155', '#3f3f46'], hairC: ['#5a3418', '#1d1d1d', '#8a5a2b', '#d9a441', '#3b2414'] };
function lookFor(c) {
  const f = c.gender === 'f';
  return { skin: pick(PAL.skin), shirt: pick(PAL.shirt), stripe: rng() < .5 ? '#ffd43b' : null, logo: rng() < .4 ? '#ffffff' : null, pants: pick(PAL.pants),
    hair: f ? pick(['long', 'pony', 'bun']) : pick(['messy', 'short', 'spiky']), hairColor: pick(PAL.hairC), shoes: pick(['#ffffff', '#222222', '#e11d48']),
    glasses: rng() < .15, hat: rng() < .45 ? pick(['cap', 'beanie', 'headphones', 'crown', 'tophat']) : null, hatColor: pick(PAL.shirt), ...(c.look || {}) };
}
const hero = makeChar(lookFor(SB.hero || { gender: 'm' }));
const friendLook = lookFor(SB.friend || { gender: rng() < .5 ? 'f' : 'm' });
while (friendLook.shirt === hero.o.shirt) friendLook.shirt = pick(PAL.shirt);   // never dress them alike
if (friendLook.hat && friendLook.hat === hero.o.hat) friendLook.hat = null;
const friend = makeChar(friendLook);
const stranger = makeChar({ skin: '#f2c9a0', shirt: '#4a2f7a', stripe: '#ffd23f', pants: '#2e1d4d', hair: 'short', hairColor: '#e8e8e8', hat: 'beanie', hatColor: '#4a2f7a', mustache: true, scale: 1.2 }); stranger.setFace('hidden');
const PROP = makeProp(SB.prop || 'compass'); scene.add(PROP.g);
// flashlight in the hero's hand
const flash = new THREE.Group(); flash.add(at(cyl(.07, .09, .4, '#333'), 0, 0, 0)); flash.children[0].rotation.x = Math.PI / 2;
const beamLight = new THREE.SpotLight(0xfff2c8, 0, 18, .38, .5, 1.2); beamLight.castShadow = false; const beamT = at(new THREE.Object3D(), 0, 0, 6); flash.add(beamLight, beamT); beamLight.target = beamT; flash.rotation.x = Math.PI / 2; // flashlight points along the arm
const beamCone = new THREE.Mesh(new THREE.ConeGeometry(1.4, 6, 20, 1, true), new THREE.MeshBasicMaterial({ color: '#fff2c8', transparent: true, opacity: .08, depthWrite: false, side: THREE.DoubleSide })); beamCone.rotation.x = -Math.PI / 2; beamCone.position.z = 3.1; flash.add(beamCone);
// effects: poof, sparkles, glowing eyes, footprints, note card
const poof = new THREE.Group(); scene.add(poof); const poofM = new THREE.MeshStandardMaterial({ color: '#fff', transparent: true, roughness: 1 });
const puffs = []; for (let i = 0; i < 14; i++) { const p = new THREE.Mesh(new THREE.SphereGeometry(.5, 14, 10), poofM); const a = i / 14 * 6.28; p.userData = { d: new THREE.Vector3(Math.cos(a), .4 + rng() * 1.4, Math.sin(a) * .6), s: .6 + rng() * .6 }; poof.add(p); puffs.push(p); }
function doPoof(t, pos, size = 1.3) { if (t < 0 || t > .7) { poof.visible = false; return; } poof.visible = true; poof.position.copy(pos); const k = eOut(t / .5); for (const p of puffs) { p.position.copy(p.userData.d).multiplyScalar(k * size); p.scale.setScalar(p.userData.s * size * (.3 + k)); } poofM.opacity = 1 - clamp((t - .25) / .45); }
const sparks = new THREE.Group(); scene.add(sparks); const spM = new THREE.MeshBasicMaterial({ color: '#fff6b0' });
for (let i = 0; i < 12; i++) { const s = new THREE.Mesh(new THREE.OctahedronGeometry(.06), spM); s.userData = { a: i / 12 * 6.28, r: .35 + rng() * .4, o: rng() * 6 }; sparks.add(s); }
function doSparks(t, pos) { sparks.visible = true; sparks.position.copy(pos); sparks.children.forEach(s => { const u = s.userData, a = u.a + t * 2; s.position.set(Math.cos(a) * u.r, Math.sin(a * 1.3) * u.r * .7 + .1, Math.sin(a) * u.r * .5); s.scale.setScalar(.5 + .6 * Math.abs(Math.sin(t * 6 + u.o))); s.rotation.y = t * 4; }); }
const eyes = new THREE.Group(); const eyeM = new THREE.MeshBasicMaterial({ color: '#ffe04a' }); for (const x of [-.18, .18]) { const e = new THREE.Mesh(new THREE.SphereGeometry(.09, 12, 8), eyeM); e.scale.y = 1.4; eyes.add(at(e, x, 0, 0)); } scene.add(eyes);
const prints = []; const fpT = tex(64, 128, (c) => { c.fillStyle = '#fff'; c.beginPath(); c.ellipse(32, 40, 22, 34, 0, 0, 7); c.fill(); c.beginPath(); c.ellipse(32, 100, 17, 22, 0, 0, 7); c.fill(); });
for (let i = 0; i < 12; i++) { const p = new THREE.Mesh(new THREE.PlaneGeometry(.3, .6), new THREE.MeshBasicMaterial({ color: '#1f8bff', map: fpT, transparent: true, opacity: 0, depthWrite: false })); p.rotation.x = -Math.PI / 2; at(p, (i % 2 ? .28 : -.28), .03, -9 + i * .9); scene.add(p); prints.push(p); }
const noteT = tex(512, 512, (c, w, h) => { c.fillStyle = '#fbf3dc'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(0,0,0,.08)'; for (let y = 90; y < h; y += 56) { c.beginPath(); c.moveTo(20, y); c.lineTo(w - 20, y); c.stroke(); } c.fillStyle = '#2b2b6b'; c.font = 'italic 700 96px Georgia, serif'; c.textAlign = 'center'; const lines = String(SB.note_text || (SB.hero && SB.hero.name) || '???').split('\n'); lines.forEach((l, i) => c.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * 110 + 30)); });
const note = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshStandardMaterial({ map: noteT, emissive: '#fff', emissiveMap: noteT, emissiveIntensity: .35 })); scene.add(note);
const numT = { c: document.createElement('canvas') }; numT.c.width = numT.c.height = 256; numT.t = new THREE.CanvasTexture(numT.c); numT.t.colorSpace = THREE.SRGBColorSpace;
const num = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), new THREE.MeshBasicMaterial({ map: numT.t, transparent: true, depthWrite: false })); scene.add(num); let numLast = null;
function drawNum(n) { if (n === numLast) return; numLast = n; const g = numT.c.getContext('2d'); g.clearRect(0, 0, 256, 256); g.font = '900 200px Arial Black, Arial'; g.textAlign = 'center'; g.lineWidth = 16; g.strokeStyle = '#000'; g.strokeText(n, 128, 200); g.fillStyle = '#ff3b4a'; g.fillText(n, 128, 200); numT.t.needsUpdate = true; }

// ---------- camera ----------
let shake = 0, FILL = 10;
function cam(pos, target, fov = 40, t = 0) {
  camera.position.set(...pos); camera.fov = fov; camera.updateProjectionMatrix(); const tg = new THREE.Vector3(...target);
  if (shake > 0) { camera.position.x += Math.sin(t * 61) * shake * .12; camera.position.y += Math.sin(t * 47 + 1) * shake * .1; tg.x += Math.sin(t * 53) * shake * .1; }
  camera.lookAt(tg);
  fill.position.copy(camera.position).add(new THREE.Vector3(.6, .8, 0)); fill.intensity = FILL;
}
// orbit helper: camera around target at distance d, yaw (deg, 0 = +z side), height h
function orbit(target, d, yawDeg, h, fov = 40, t = 0) { const a = yawDeg * Math.PI / 180; cam([target[0] + Math.sin(a) * d, h, target[2] + Math.cos(a) * d], target, fov, t); }

// ---------- lighting per set ----------
function applyLight(o, dark = 0) {
  const night = new THREE.Color('#0a0f2a'), k = clamp(dark * .9);
  scene.background = new THREE.Color(o.sky).lerp(night, k);
  if (SET.dome) SET.dome.material.color.setRGB(1, 1, 1).lerp(new THREE.Color('#0c1236'), clamp(k * 1.1));
  (SET.cl || []).forEach(c => c.visible = k < .5);
  scene.fog = o.fog ? new THREE.Fog(new THREE.Color(o.fog[0]).lerp(night, k), o.fog[1], o.fog[2]) : null;
  hemi.color.set(o.hemi); hemi.groundColor.set(o.ground); hemi.intensity = o.hi * (1 - .78 * dark);
  sun.color.set(o.sun); sun.intensity = o.si * (1 - .85 * dark); if (dark > .3) sun.color.lerp(new THREE.Color('#8aa0ff'), dark); sun.position.set(...o.sp); sun.target.position.set(0, 0, -2);
  renderer.toneMappingExposure = 1.1; FILL = 9 - 3 * dark;
}

// ---------- animated set details ----------
function animateSet(T) {
  const s = SET;
  (s.ff || s.dust || []).forEach(p => { const u = p.userData; p.position.set(u.x + Math.sin(T * .7 + u.o) * .4, u.y + Math.sin(T * 1.1 + u.o) * .25, u.z); p.material.opacity = 1; });
  (s.flakes || []).forEach(f => { const u = f.userData; f.position.set(u.x + Math.sin(T + u.y) * .3, (u.y - T * u.s * 1.2 + 100) % 10, u.z); });
  if (s.beam) s.beam.rotation.y = T * .9;
  (s.seats || []).forEach((p, i) => { p.rotation.x = Math.sin(T * 1.8 + i * 1.3) * .45; });
  (s.bf || []).forEach(b => { const u = b.userData; b.position.set(u.x + Math.sin(T * .6 + u.o) * 2, u.y + Math.sin(T * 2 + u.o) * .4, u.z + Math.cos(T * .5 + u.o)); b.rotation.y = T + u.o; b.children.forEach(w => w.rotation.y = w.userData.sx * Math.sin(T * 18 + u.o) * .9); });
  (s.br || []).forEach(b => { const u = b.userData; b.position.set(((u.x + T * u.s + 60) % 120) - 60, u.y + Math.sin(T + u.o) * .5, u.z); b.rotation.y = Math.PI / 2; b.children.forEach(w => w.rotation.z = w.userData.sx * Math.sin(T * 9 + u.o) * .5); });
  (s.cl || []).forEach(c => { const u = c.userData; c.position.set(((u.x + T * u.s + 80) % 160) - 80, u.y, u.z); });
  if (s.wheel) s.wheel.rotation.z = T * .15;
  if (s.earth) s.earth.rotation.y = T * .2;
  (s.foam || []).forEach((f, i) => { f.position.z = -6.5 - i * 1.2 + Math.sin(T * 1.2 + i) * .4; });
}

// ---------- shots ----------
let P, HERO_FIND, FIND_YAW;
function useSet(name) {   // series can travel: each shot may use a different set
  SETNAME = setKey(name); SET = sets[SETNAME];
  for (const k in sets) sets[k].g.visible = k === SETNAME;
  P = SET.prop; HERO_FIND = [P[0] - 1.1, P[2] - .7]; FIND_YAW = Math.atan2(P[0] - HERO_FIND[0], P[2] - HERO_FIND[1]);
}
useSet(SB.set);
const propRest = () => { PROP.g.visible = true; PROP.g.position.set(P[0], P[1], P[2]); PROP.g.rotation.set(0, 0, 0); };
function propGlow(t, k = 1) { glow.color.set('#ffd27a'); glow.intensity = (5 + Math.sin(t * 6) * 1.5) * k; glow.position.set(PROP.g.position.x, PROP.g.position.y + .6, PROP.g.position.z + .4); }
function propAnim(t) { if (PROP.parts.spin) PROP.parts.spin.rotation.y = -t * 3; if (PROP.parts.needle) PROP.parts.needle.rotation.y = Math.sin(t * 5) * 1.2 + t * 2; }
function holdProp() { PROP.g.visible = true; hero.hold.add(PROP.g); PROP.g.position.set(0, 0, .25); PROP.g.rotation.set(-1.2, 0, 0); }
function releaseProp() { if (PROP.g.parent !== scene) scene.add(PROP.g); }

// dust puffs when running
const dust = []; const dustM = new THREE.MeshStandardMaterial({ color: '#d8c9a8', transparent: true, roughness: 1 });
for (let i = 0; i < 10; i++) { const d = new THREE.Mesh(new THREE.SphereGeometry(.22, 10, 8), dustM.clone()); d.visible = false; scene.add(d); dust.push(d); }
function doDust(t, ch) { dust.forEach((d, i) => { const ph = ((t * 3 + i / dust.length) % 1); d.visible = true; d.position.set(ch.root.position.x + Math.sin(i * 2.3) * .4, .15 + ph * .5, ch.root.position.z - .4 - ph * 1.2); d.scale.setScalar(.3 + ph * .8); d.material.opacity = (1 - ph) * .55; }); }
const CU = (ch, d0 = 3.2, yaw = 0, h = 0, fov = 38, t = 0) => { const d = d0 + 1.5; // close-up of a character's face
  const hp = new THREE.Vector3(); ch.head.getWorldPosition(hp); const a = (ch.root.rotation.y) + yaw * Math.PI / 180;
  cam([hp.x + Math.sin(a) * d, hp.y + .55 + h, hp.z + Math.cos(a) * d], [hp.x, hp.y + .3, hp.z], fov, t); };

const SHOTS = {
  // dramatic opening: running toward camera, then a reaction close-up
  hook(t, d, v, T) {
    applyLight(SET.light, 0); hero.lockLook = false;
    if (v % 2 === 0) {
      const z = -6 + t * 2.8; shake = .45;
      pose(hero, { x: .3, z, yaw: 0, face: 'scared', ...walk(t, 15, .9), lean: .2, hy: Math.sin(t * 4) > .3 ? .9 : 0 }); doDust(t, hero);
      cam([.4, 2.6, z + 8 - eOut(t / d) * 1.4], [0, 2.0, z - 2], lerp(46, 38, eOut(t / .5)), t);
    } else {
      pose(hero, { x: 0, z: 0, yaw: 0, face: 'shock', aL: -2.5, aR: -2.5, aLz: -.4, aRz: .4, ...breathe(t), hs: 1 + .08 * back(t / .3) }); hero.lockLook = true; hero.st.lx = 0; hero.st.ly = 0;
      showEmote(hero, '!', t); shake = t < .5 ? .6 : 0;
      const k = eOut(t / .25); cam(V([0, 2.9, 7.5], [0, 2.85, 4.6], k), [0, 2.55, 0], lerp(44, 38, k), t);
    }
  },
  // establishing / dialogue: two-shot walking, then alternating close-ups
  intro(t, d, v, T) {
    applyLight(SET.light, 0);
    if (v === 0) { const x = lerp(-3, .4, t / d);
      pose(hero, { x, z: .3, yaw: Math.PI / 2 - .6, face: 'happy', ...walk(t, 8, .55), hy: -.6 });
      pose(friend, { x: x - 1.5, z: -.3, yaw: Math.PI / 2 - .4, face: 'happy', ...walk(t + .3, 8, .55), aL: -2.6 + Math.sin(t * 9) * .3 });
      orbit([x - .6, 1.7, 0], 11, lerp(-25, 5, ease(t / d)), 3.6, 42, t);
    } else if (v === 1) { pose(hero, { x: 0, z: 0, yaw: .3, face: 'happy', aL: Math.sin(t * 3) * .4 - .3, aR: -1.5 - Math.sin(t * 5) * .15, aRz: -.25, hr: Math.sin(t * 2.5) * .06, ...breathe(t) }); pose(friend, { x: -1.6, z: -.8, yaw: .9, face: 'neutral', ...breathe(t + 1) });
      CU(hero, 3.6, 10, 0, 38, t);
    } else if (v === 2) { pose(hero, { x: 1.4, z: -.6, yaw: -.8, face: 'happy', ...breathe(t) }); pose(friend, { x: 0, z: 0, yaw: -.3, face: 'curious', hr: Math.sin(t * 2) * .1, ...breathe(t + 1) });
      showEmote(friend, '?', t); CU(friend, 3.6, -8, 0, 38, t);
    } else { const x = .2; pose(hero, { x, z: .2, yaw: .2, face: 'happy', ...breathe(t), aR: -2.7 + Math.sin(t * 10) * .25 }); pose(friend, { x: x - 1.4, z: -.2, yaw: .5, face: 'grin', aL: -.6, aR: -.6, aLz: -1.1, aRz: 1.1, hr: .12, ...breathe(t) });
      cam(V([-.6, .9, 7], [-.4, 1.0, 6.2], ease(t / d)), [-.5, 2.4, 0], 42, t); }
  },
  // night walk with a flashlight: side tracking, then a nervous close-up
  flashlight(t, d, v, T) {
    applyLight(SET.light, .85); hero.hold.add(flash); flash.visible = true; beamLight.intensity = 30; beamCone.visible = true;
    const z = lerp(2.4, HERO_FIND[1] + .8, (t + (v % 2) * d) / (2 * d)), x = lerp(-.6, HERO_FIND[0], (t + (v % 2) * d) / (2 * d));
    pose(hero, { x, z, yaw: Math.PI + .3, face: 'worried', ...walk(t, 7, .45), aR: -1.35, hy: Math.sin(t * 1.6) * .35 });
    if (SB.friend && SB.friend.name) pose(friend, { x: x + .15, z: z + 1.7, yaw: Math.PI + .2, face: 'scared', ...walk(t + .25, 7, .45), aL: -.3, aR: -.3, hy: -Math.sin(t * 1.3) * .4 });
    if (v % 3 === 0) orbit([x, 1.7, z + .8], 8.5, 100, 2.8, 42, t);
    else if (v % 3 === 1) { hero.root.rotation.y = .4; hero.st.sweat = true; CU(hero, 3.0, 25, -.1, 38, t); }
    else orbit([x, 1.8, z - .2], 9, 60, 3.4, 42, t);
  },
  // discovery: object glows; insert shot; reaction with "!"
  discover(t, d, v, T) {
    applyLight(SET.light, .55); propRest(); propGlow(t); propAnim(t); doSparks(t, PROP.g.position);
    const k = ease(t / (d * .7));
    pose(hero, { x: HERO_FIND[0], z: HERO_FIND[1], yaw: FIND_YAW, face: v % 3 === 2 ? 'shock' : 'curious', aR: -1.3 * k - .2, aRz: .25, lean: .25 * k, y: -.15 * k, look: [.5, .6] }); hero.lockLook = true;
    if (v % 3 === 0) cam(V([P[0] + 3.0, 2.7, P[2] + 5.4], [P[0] + 2.4, 2.5, P[2] + 4.4], eOut(t / d)), [P[0] - .45, 1.55, P[2] - .3], 40, t);
    else if (v % 3 === 1) cam(V([P[0] + .3, P[1] + .9, P[2] + 2.4], [P[0] + .2, P[1] + .6, P[2] + 1.6], eOut(t / d)), [P[0], P[1] + .1, P[2]], 36, t);
    else { showEmote(hero, '!', t); hero.root.rotation.y = FIND_YAW - .6; CU(hero, 3.0, 0, 0, 38, t); }
  },
  // close inspection: holding it up; face close-up; insert
  inspect(t, d, v, T) {
    applyLight(SET.light, .45); holdProp(); propAnim(t); propGlow(t, .8);
    pose(hero, { x: 0, z: 0, yaw: v % 2 ? -.35 : .25, face: 'curious', aR: -1.75, aRz: .1, aL: -.25, hp: .25, ...breathe(t), look: [-.2, .5] }); hero.lockLook = true;
    hero.root.updateMatrixWorld(true); const wp = new THREE.Vector3(); PROP.g.getWorldPosition(wp); doSparks(t, wp);
    if (v % 3 === 1) { showEmote(hero, '?', t); CU(hero, 3.2, -15, 0, 38, t); }
    else if (v % 3 === 2) cam(V([wp.x + .2, wp.y + .3, wp.z + 1.8], [wp.x + .1, wp.y + .2, wp.z + 1.3], ease(t / d)), [wp.x, wp.y, wp.z], 38, t);
    else { const tg = [(wp.x) / 2, (wp.y + 2.6) / 2, (wp.z) / 2]; cam(V([tg[0] + .4, tg[1] + .5, 5.6], [tg[0] + .2, tg[1] + .4, 4.6], ease(t / d)), tg, 40, t); }
  },
  twist(t, d, v, T, sh) {
    const kind = (sh && sh.fx) || SB.twist || 'glow';
    if (v % 2 === 1) { // reaction close-up with crash zoom
      applyLight(SET.light, .6); pose(hero, { x: 0, z: 0, yaw: 0, face: 'shock', aL: -2.6, aR: -2.6, aLz: -.4, aRz: .4, ...breathe(t), hs: 1 + .1 * back(t / .3) }); hero.lockLook = true; hero.st.lx = 0; hero.st.ly = 0;
      pose(friend, { x: -1.5, z: -.6, yaw: .5, face: 'scared', ...breathe(t) }); showEmote(hero, '!!', t); shake = t < .6 ? .8 : .1;
      const k = eOut(t / .22); cam(V([0, 2.9, 7.8], [0, 2.85, 4.4], k), [0, 2.55, 0], lerp(46, 38, k), t); return;
    }
    if (kind === 'note') { applyLight(SET.light, .5); note.visible = true; note.position.set(0, 1.6, -1); note.rotation.set(0, 0, .04); glow.color.set('#fff2c8'); glow.intensity = 6; glow.position.set(0, 2.2, 0); cam(V([0, 1.65, 1.6], [0, 1.62, 1.1], ease(t / d)), [0, 1.6, -1], 40, t); return; }
    if (kind === 'countdown') { applyLight(SET.light, .6); num.visible = true; drawNum(String(Math.max(1, 10 - Math.floor(t / (d / 3))))); num.position.set(0, 3.1, -.5); num.scale.setScalar(.85 + .15 * Math.sin(t * 12));
      pose(hero, { x: 0, z: 0, yaw: 0, face: 'shock', aL: -2.6, aR: -2.6, aLz: -.4, aRz: .4, ...breathe(t) }); shake = .25; cam([0, 2.6, 6.6], [0, 2.6, -.5], 40, t); return; }
    if (kind === 'footsteps') { applyLight(SET.light, .7); prints.forEach((p, i) => p.material.opacity = clamp((t * 7 - i) / 1.5) * .9); pose(hero, { x: .9, z: -1.2, yaw: Math.PI * .85, face: 'scared', hp: .45, ...breathe(t) }); cam(V([1.2, 4.2, 4.4], [1.0, 3.8, 3.6], ease(t / d)), [.2, .6, -4], 42, t); return; }
    if (kind === 'eyes' || kind === 'mirror' || kind === 'voice') { applyLight(SET.light, .9); eyes.visible = t > .3; eyes.position.set(-1.2, 2.5, -3.2); eyes.scale.y = (t > 1.1 && t < 1.22) ? .1 : 1;
      pose(hero, { x: 1, z: .8, yaw: .4, face: t > .4 ? 'shock' : 'worried', hy: t > .5 ? -.9 : 0, ...breathe(t) }); shake = t > .4 && t < .9 ? .5 : 0; cam([2.2, 2.6, 5.4], [-.3, 2.2, -1.5], 40, t); return; }
    const flashK = kind === 'lights' ? clamp((t - .2) / .2) : 0; applyLight(SET.light, .5 * (1 - flashK)); renderer.toneMappingExposure = 1.1 + flashK * .45;
    holdProp(); propAnim(t * 3); propGlow(t, 1.6 + Math.sin(t * 20) * .3);
    pose(hero, { x: 0, z: 0, yaw: 0, face: 'shock', aR: -1.6, aL: -2.4, aLz: -.5, lean: -.12, ...breathe(t) }); shake = t < .7 ? .9 : .2;
    const k = eOut(t / .3); cam(V([0, 2.6, 6.8], [0, 2.75, 3.1], k), [0, 2.55, 0], lerp(44, 38, k), t);
  },
  // tries to run (with friend), something stops them
  run(t, d, v, T) {
    applyLight(SET.light, .6); const stop = d * .6; const run = t < stop || v % 2 === 0 && t < d * .9;
    const z = run ? -2 + t * 3 : -2 + stop * 3;
    pose(hero, { x: .4, z, yaw: 0, face: run ? 'scared' : 'shock', ...(run ? walk(t, 15, .9) : { aL: -2.7, aR: -2.7, aLz: -.5, aRz: .5 }), lean: run ? .2 : -.15 });
    pose(friend, { x: -.9, z: z - .9, yaw: 0, face: 'scared', ...(run ? walk(t + .2, 15, .9) : { aL: -2.7, aR: -2.7 }), lean: run ? .2 : -.15 });
    if (run) { doDust(t, hero); shake = .4; } else { shake = .8 * (1 - clamp((t - stop) / .6)); eyes.visible = true; eyes.position.set(.2, 2.6, z - 4); showEmote(hero, '!', t - stop); }
    cam([.4, 2.7, z + 6.4], [0, 2.0, z - 2], run ? 42 : lerp(42, 34, eOut((t - stop) / .25)), t);
  },
  talk(t, d, v, T) {
    applyLight(SET.light, .3);
    const who = v % 2 ? friend : hero, other = v % 2 ? hero : friend;
    pose(who, { x: 0, z: 0, yaw: v % 2 ? -.35 : .35, face: v % 2 ? 'curious' : 'happy', aL: Math.sin(t * 3) * .3 - .2, aR: -.2, ...breathe(t) });
    pose(other, { x: v % 2 ? 1.6 : -1.6, z: -.8, yaw: v % 2 ? -.9 : .9, face: 'neutral', ...breathe(t + 1) });
    CU(who, 3.6, v % 2 ? -10 : 10, 0, 38, t);
  },
  cliff(t, d, v, T) {
    applyLight(SET.light, .95); propRest(); PROP.g.position.set(0, P[1] < .6 ? .25 : P[1], -1.5); propGlow(t, 1.3); propAnim(t);
    eyes.visible = t > .5; eyes.position.set(.9, 2.2, -5); eyes.scale.y = (t > 1.4 && t < 1.52) ? .1 : 1;
    cam(V([0, 1.6, 2.2], [0, 1.2, .3], ease(t / d)), [0, .6, -1.8], 40, t);
  },
};
SHOTS.talkf = (t, d, v, T) => { SHOTS.talk(t, d, v + 1, T); if (v % 2 === 0) { friend.setFace('yell'); friend.armL.rotation.set(-1.6, 0, -.3); friend.armR.rotation.set(-1.6, 0, .3); showEmote(friend, '!', t); } };

// ---------- series scenes: portal, hooded stranger, chase, flying power, robot pet, celebration ----------
const portalFx = new THREE.Group(); scene.add(portalFx);
{ const ring = new THREE.Mesh(new THREE.TorusGeometry(1.25, .16, 16, 60), new THREE.MeshStandardMaterial({ color: '#b46cff', emissive: '#9b4dff', emissiveIntensity: 2 }));
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.15, 48), new THREE.MeshBasicMaterial({ map: tex(256, 256, (c) => { const g = c.createRadialGradient(128, 128, 10, 128, 128, 128); g.addColorStop(0, '#ffffff'); g.addColorStop(.35, '#c79bff'); g.addColorStop(1, '#4b1c9a'); c.fillStyle = g; c.fillRect(0, 0, 256, 256); c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 6; for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(128, 128, 20 + i * 18, i, i + 3); c.stroke(); } }), transparent: true }));
  portalFx.add(ring, disc); portalFx.userData = { ring, disc }; }
const portalLight = new THREE.PointLight(0xb46cff, 0, 10, 1.5); portalFx.add(portalLight);
function showPortal(t, pos, k = 1) { portalFx.visible = true; portalFx.position.set(...pos); portalFx.scale.setScalar(Math.max(.01, k)); portalFx.userData.disc.rotation.z = -t * 3; portalFx.userData.ring.rotation.z = t * 1.5; portalLight.intensity = 8 * k; }
const confetti = new THREE.Group(); scene.add(confetti);
for (let i = 0; i < 90; i++) { const c = new THREE.Mesh(new THREE.BoxGeometry(.12, .12, .02), new THREE.MeshBasicMaterial({ color: pick(['#ff4d6d', '#ffd23f', '#3bb0ff', '#7ad36a', '#b15cff', '#ffffff']) })); c.userData = { x: (rng() - .5) * 7, z: (rng() - .5) * 4, y: rng() * 6, s: .6 + rng(), r: rng() * 6 }; confetti.add(c); }
function doConfetti(t) { confetti.visible = true; confetti.children.forEach(c => { const u = c.userData; c.position.set(u.x + Math.sin(t * 2 + u.r) * .3, 5.5 - ((u.y + t * u.s * 1.6) % 6), u.z); c.rotation.set(t * 4 + u.r, t * 3, u.r); }); }
const aura = new THREE.PointLight(0x9fe8ff, 0, 8, 1.4); scene.add(aura);
const revealed = () => (SB.episode || 1) >= 3;   // in part 3 the hooded figure turns out to be friendly

Object.assign(SHOTS, {
  portal(t, d, v, T) {
    applyLight(SET.light, .15);
    if (v === 0) {
      const k = eOut(t / .5); showPortal(t, [0, 2.1, -2.2], k);
      if (t > d * .45) { const tt = t - d * .45; doPoof(tt, new THREE.Vector3(0, 1.4, -1.2), 1.6);
        pose(hero, { x: .7, z: -1 + Math.min(tt, .4) * 2, yaw: .2, face: 'shock', aL: -2.4, aR: -2.4, aLz: -.5, aRz: .5, y: Math.max(0, Math.sin(clamp(tt / .5) * Math.PI)) * .6 });
        pose(friend, { x: -.8, z: -1.2 + Math.min(tt, .4) * 2, yaw: -.2, face: 'shock', aL: -2.4, aR: -2.4, y: Math.max(0, Math.sin(clamp((tt - .1) / .5) * Math.PI)) * .5 }); showEmote(hero, '!', tt); }
      cam(V([.2, 2.6, 7.6], [.1, 2.5, 6.4], ease(t / d)), [0, 2.0, -1.5], 42, t);
    } else {
      pose(hero, { x: .6, z: .3, yaw: Math.sin(t * 1.5) * .8, face: 'curious', hp: -.15, ...breathe(t) }); pose(friend, { x: -.9, z: -.2, yaw: -Math.sin(t * 1.5 + 1) * .8, face: 'happy', ...breathe(t) });
      orbit([0, 1.8, 0], 10, lerp(-35, 35, ease(t / d)), 3.8, 44, t);
    }
  },
  meet(t, d, v, T) {
    applyLight(SET.light, .55);
    const friendly = revealed();
    pose(stranger, { x: .2, z: -2.6, yaw: 0, face: friendly && (v > 0 || t > d * .5) ? 'happy' : 'hidden', aL: friendly ? -2.4 + Math.sin(t * 8) * .3 : -.3, aR: -.3, ...breathe(t) });
    if (v === 0) {
      if (t < .5) doPoof(t, new THREE.Vector3(.2, 1.6, -2.6), 1.8);
      pose(hero, { x: 2.1, z: .2, yaw: -2.3, face: friendly ? 'curious' : 'shock', ...breathe(t) }); pose(friend, { x: -2.1, z: .4, yaw: 2.3, face: 'scared', ...breathe(t) });
      showEmote(friend, friendly ? '?' : '!', t); shake = t < .4 && !friendly ? .5 : 0;
      cam(V([.5, 3.0, 8.4], [.4, 2.9, 7.2], ease(t / d)), [.1, 2.3, -1.4], 44, t);
    } else { if (friendly) showEmote(stranger, '♥', t); CU(stranger, 3.6, 0, .2, 38, t); }
  },
  chase(t, d, v, T) {
    applyLight(SET.light, .35); const z = -4 + t * 3.2;
    pose(hero, { x: .5, z, yaw: 0, face: 'determined', ...walk(t, 15, .95), lean: .25 }); pose(friend, { x: -.7, z: z - .8, yaw: 0, face: 'determined', ...walk(t + .2, 15, .95), lean: .25 });
    doDust(t, hero); shake = .35;
    if (v % 2 === 0) cam([.6, 2.4, z + 7], [0, 1.9, z - 2], 44, t); else cam([4.2, 1.1, z + 2.5], [0, 2.0, z], 40, t);
  },
  power(t, d, v, T) {
    applyLight(SET.light, .45); holdProp(); propAnim(t * 2); propGlow(t, 1.4);
    const up = Math.min(2.2, eOut(t / d) * 2.2) + Math.sin(t * 2.5) * .12;
    pose(hero, { x: 0, z: 0, y: up, yaw: Math.sin(t * .8) * .4, face: v % 2 ? 'determined' : 'shock', aL: -2.8, aLz: -.4, aR: -1.6, lL: .3, lR: -.2, ...breathe(t) });
    aura.position.set(0, up + 2, .4); aura.intensity = 10 + Math.sin(t * 8) * 3; doSparks(t, new THREE.Vector3(0, up + 1.8, 0));
    pose(friend, { x: -1.6, z: .8, yaw: .6, face: 'shock', hp: -.4, aL: -2.6, aR: -2.6, ...breathe(t) });
    if (v % 2 === 0) cam(V([.4, 1.2, 8], [.3, 1.4, 7], ease(t / d)), [0, up + 1.8, 0], 44, t); else CU(hero, 3.4, 0, -.3, 38, t);
  },
  pet(t, d, v, T) {
    applyLight(SET.light, .2); releaseProp(); PROP.g.visible = true; PROP.g.scale.setScalar(2.4);
    const hop = Math.abs(Math.sin(t * 6)) * .5; PROP.g.position.set(.9 + Math.sin(t * 1.2) * .5, hop, .8); PROP.g.rotation.set(0, -.4 + Math.sin(t * 2) * .5, 0);
    pose(hero, { x: -.5, z: 0, yaw: .5, face: 'happy', lean: .15, aR: -.9, ...breathe(t), look: [.5, .6] }); hero.lockLook = true;
    pose(friend, { x: -1.9, z: -.5, yaw: .6, face: 'grin', ...breathe(t) }); propGlow(t, .6);
    if (v % 2 === 0) cam(V([.6, 2.4, 6.2], [.5, 2.2, 5.4], ease(t / d)), [.3, 1.2, .3], 40, t);
    else cam([1.8, 1.9, 5.0], [1.0, 1.0, .8], 38, t);
  },
  celebrate(t, d, v, T) {
    applyLight(SET.light, 0); doConfetti(t);
    const j = Math.max(0, Math.sin(t * 6)) * .8, j2 = Math.max(0, Math.sin(t * 6 + 1.5)) * .8;
    pose(hero, { x: .7, z: 0, y: j, yaw: -.2, face: 'grin', aL: -2.9, aR: -2.9, aLz: -.5, aRz: .5, lL: j * .4, lR: -j * .4 });
    pose(friend, { x: -.8, z: -.2, y: j2, yaw: .2, face: 'happy', aL: -2.9, aR: -2.9, aLz: -.5, aRz: .5 });
    if (revealed()) pose(stranger, { x: 0, z: -2.2, yaw: 0, face: 'happy', aL: -2.6 + Math.sin(t * 7) * .4, aR: -2.6 - Math.sin(t * 7) * .4 });
    showEmote(hero, '♥', t);
    if (v % 2 === 0) orbit([0, 2, 0], 8.5, lerp(-15, 15, ease(t / d)), 3, 42, t); else CU(hero, 3.4, -10, 0, 38, t);
  },
});

// =====================================================================================
// Everyday stories with a lesson: detailed sets, props, third kid + adult, emotional shots
// =====================================================================================
const DAYIN = { sky: '#cfe8ff', hemi: '#ffffff', ground: '#b09070', hi: 1.25, sun: '#fff3d6', si: 2.0, sp: [6, 12, 8] };
const DAYOUT = { sky: '#7ec8ff', fog: ['#cfefff', 35, 130], hemi: '#ffffff', ground: '#6a9a50', hi: 1.2, sun: '#fff3d6', si: 2.5, sp: [8, 14, 6], day: true, dark: true };
function butterflies(g, n = 6) { const arr = []; for (let i = 0; i < n; i++) { const b = new THREE.Group(); const c = pick(['#ff7ac8', '#ffd23f', '#7ad3ff', '#ffffff']);
  for (const sx of [-1, 1]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(.22, .16), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); w.position.x = sx * .11; const piv = new THREE.Group(); piv.add(w); piv.userData.sx = sx; b.add(piv); }
  b.userData = { x: (rng() - .5) * 10, y: 1 + rng() * 2, z: -2 - rng() * 6, o: rng() * 9 }; g.add(b); arr.push(b); } return arr; }
function birds(g, n = 5) { const arr = []; for (let i = 0; i < n; i++) { const b = new THREE.Group(); const m = new THREE.MeshBasicMaterial({ color: '#2a2a3a', side: THREE.DoubleSide });
  for (const sx of [-1, 1]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(.7, .18), m); w.position.x = sx * .35; const piv = new THREE.Group(); piv.add(w); piv.userData.sx = sx; b.add(piv); }
  b.userData = { x: (rng() - .5) * 60, y: 12 + rng() * 6, z: -25 - rng() * 20, o: rng() * 9, s: 2 + rng() * 2 }; g.add(b); arr.push(b); } return arr; }
function house(g, x, z, wall = '#f4e2c4', roof = '#c0392b', rotY = 0) {
  const h = new THREE.Group(); h.add(at(box(8, 4.6, 5, wall, .08), 0, 2.3, 0));
  const rL = box(5.2, .35, 6, roof, .06); rL.rotation.z = .62; h.add(at(rL, -2.1, 5.85, 0)); const rR = box(5.2, .35, 6, roof, .06); rR.rotation.z = -.62; h.add(at(rR, 2.1, 5.85, 0));
  h.add(at(box(8, 2.6, 4.6, wall, .05), 0, 5.4, 0)).children; h.add(at(box(.9, 2.2, .9, '#8a4b3a', .05), 2.6, 7, -.8));
  h.add(at(box(1.4, 2.6, .12, '#7a4a2a', .04), -1.6, 1.3, 2.52)); h.add(at(sph(.08, mat('#ffd23f', { metalness: .6 })), -1.1, 1.3, 2.6));
  const glassM = new THREE.MeshPhysicalMaterial({ color: '#bfe6ff', transmission: 0, transparent: true, opacity: .55, roughness: .05, emissive: '#bfe6ff', emissiveIntensity: .25 });
  const windows = [];
  for (const wx of [1.6, 3.0]) { h.add(at(box(1.3, 1.3, .14, '#ffffff', .03), wx - .7 + .7, 2.6, 2.52)); const gl = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.05), glassM.clone()); h.add(at(gl, wx, 2.6, 2.6)); windows.push(gl); h.add(at(box(.08, 1.1, .05, '#fff', .02), wx, 2.6, 2.62)); }
  h.position.set(x, 0, z); h.rotation.y = rotY; g.add(h); return { h, windows };
}
function picketFence(g, z, from = -12, to = 12, gap = [-1.5, 1.5]) { const fm = mat('#ffffff'); for (let x = from; x <= to; x += .55) { if (x > gap[0] && x < gap[1]) continue; const p = box(.18, 1.1, .1, fm, .03); g.add(at(p, x, .55, z)); } g.add(at(box(gap[0] - from, .1, .08, fm, .02), (from + gap[0]) / 2, .75, z)); g.add(at(box(to - gap[1], .1, .08, fm, .02), (to + gap[1]) / 2, .75, z)); }
function flowerBed(g, x, z, w = 3) { g.add(at(box(w, .25, 1, '#6b4423', .05), x, .12, z)); for (let i = 0; i < w * 4; i++) { const f = new THREE.Group(); f.add(at(box(.05, .35, .05, '#2f8f3a', .01), 0, .17, 0)); f.add(at(box(.2, .16, .2, pick(['#ff4d6d', '#ffd23f', '#fff', '#b15cff']), .05), 0, .38, 0)); g.add(at(f, x - w / 2 + .2 + rng() * (w - .4), .25, z - .35 + rng() * .7)); } }
function roundTree(g, x, z, s = 1) { const t = new THREE.Group(); t.add(at(box(.5, 2.4, .5, '#6b4423', .06), 0, 1.2, 0)); t.add(at(sph(1.5, '#3aa84a'), 0, 3.2, 0)); t.add(at(sph(1.1, '#45b856'), .8, 3.6, .3)); t.add(at(sph(1.0, '#36a046'), -.7, 3.7, -.2)); t.scale.setScalar(s); g.add(at(t, x, 0, z)); }

defSet('garden', DAYOUT, g => { floor(g, '#5cbf4a'); const dome = skyDome(g, '#3d8fe0', '#d6f0ff'); const cl = clouds(g);
  const hs = house(g, 1.2, -9.5); picketFence(g, -5.2, -14, 14, [-.8, .8]); flowerBed(g, -3.6, -6.1, 4); flowerBed(g, 4.2, -6.1, 3);
  roundTree(g, -6.5, -7.5, 1.1); roundTree(g, 7.5, -8, .9); g.add(at(box(.15, 1.2, .15, '#555', .03), -1.8, .6, -4.6)); g.add(at(box(.7, .5, .45, '#e45b5b', .12), -1.8, 1.4, -4.6));
  g.add(at(box(2.2, .06, 6, '#d9cbb0', .02), 0, .03, -6)); dress(g, { flowers: 14, bushes: 6, rocks: 4, fence: false, lamps: 0, sign: false });
  return { prop: [1.5, .3, -1.6], dome, cl, glass: hs.windows[1], bf: butterflies(g), br: birds(g) }; });
defSet('playground', DAYOUT, g => { floor(g, '#5cbf4a'); const dome = skyDome(g, '#3d8fe0', '#d6f0ff'); const cl = clouds(g);
  const sand = box(7, .1, 5, '#f2d49a', .05); g.add(at(sand, -2.5, .05, -7));
  const slide = new THREE.Group(); slide.add(at(box(.15, 3, .15, '#3b82f6', .04), -.6, 1.5, 0)); slide.add(at(box(.15, 3, .15, '#3b82f6', .04), .6, 1.5, 0));
  for (let i = 0; i < 6; i++) slide.add(at(box(1.2, .08, .1, '#3b82f6', .02), 0, .4 + i * .45, 0)); slide.add(at(box(1.6, .15, 1.4, '#ef4444', .05), 0, 3, -.7));
  const sl = box(1.2, .12, 4.2, '#facc15', .06); sl.rotation.x = -.62; slide.add(at(sl, 0, 1.75, -2.9)); g.add(at(slide, -4.5, 0, -6));
  const sw = new THREE.Group(); const fm = mat('#ef4444'); [-2, 2].forEach(x => { const l1 = box(.16, 3.6, .16, fm, .04); l1.rotation.z = .2 * Math.sign(x); sw.add(at(l1, x, 1.75, .5)); const l2 = box(.16, 3.6, .16, fm, .04); l2.rotation.z = .2 * Math.sign(x); sw.add(at(l2, x, 1.75, -.5)); });
  sw.add(at(box(4.6, .18, .18, fm, .05), 0, 3.5, 0)); const seats = []; [-.9, .9].forEach(x => { const piv = at(new THREE.Group(), x, 3.45, 0); piv.add(at(box(.04, 2.4, .04, '#888', .01), -.3, -1.2, 0)); piv.add(at(box(.04, 2.4, .04, '#888', .01), .3, -1.2, 0)); piv.add(at(box(.8, .1, .4, '#3b82f6', .03), 0, -2.4, 0)); sw.add(piv); seats.push(piv); });
  g.add(at(sw, 4.2, 0, -7.5));
  g.add(at(box(2.2, .14, .6, '#b45309', .03), 1.6, .55, -1.6)); g.add(at(box(2.2, .6, .1, '#b45309', .03), 1.6, .9, -1.9)); [[.7, -1.6], [2.5, -1.6]].forEach(([x, z]) => g.add(at(box(.12, .55, .5, '#555', .03), x, .27, z)));
  roundTree(g, -9, -10, 1.2); roundTree(g, 9, -12, 1); dress(g, { flowers: 16, bushes: 6, rocks: 3, fence: true, lamps: 2, sign: false });
  return { prop: [1.6, .75, -1.6], dome, cl, seats, bf: butterflies(g), br: birds(g) }; });
defSet('classroom', DAYIN, g => {
  const f = floor(g, '#d8b98a', 40); g.add(at(box(16, 7, .4, mat('#f6efe0', { roughness: .9 }), .02), 0, 3.5, -6)); g.add(at(box(.4, 7, 16, mat('#efe6d2', { roughness: .9 }), .02), -7, 3.5, 2)); g.add(at(box(.4, 7, 16, mat('#efe6d2', { roughness: .9 }), .02), 7, 3.5, 2));
  const bt = tex(512, 256, (c) => { c.fillStyle = '#1f4d3a'; c.fillRect(0, 0, 512, 256); c.strokeStyle = '#8a6a3a'; c.lineWidth = 16; c.strokeRect(0, 0, 512, 256); c.fillStyle = '#f4f4f4'; c.font = '700 54px Arial'; c.fillText('A B C', 40, 90); c.fillText('1 + 1 = 2', 40, 170); c.font = '700 40px Arial'; c.fillText('☺', 400, 120); });
  g.add(at(new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshStandardMaterial({ map: bt })), 0, 3.6, -5.78));
  for (const z of [-3, 0.5]) { const win = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2), new THREE.MeshBasicMaterial({ color: '#cfeaff' })); win.rotation.y = Math.PI / 2; g.add(at(win, -6.78, 3.6, z)); g.add(at(box(.1, 2.2, .12, '#fff', .02), -6.75, 3.6, z)); }
  const deskC = ['#f59e0b', '#3b82f6', '#10b981', '#ef4444'];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) { const x = -4.5 + c * 3, z = -3.8 - r * 1.6; if (Math.abs(x - 1.5) < .8 && r === 0) continue; g.add(at(box(1.5, .1, .9, '#c89b6d', .03), x, 1.1, z)); [[-.65, -.35], [.65, -.35], [-.65, .35], [.65, .35]].forEach(([dx, dz]) => g.add(at(box(.08, 1.1, .08, '#666', .02), x + dx, .55, z + dz))); g.add(at(box(.8, .08, .7, deskC[(r + c) % 4], .03), x, .7, z + .8)); }
  g.add(at(box(1.6, .1, 1, '#c89b6d', .03), 1.6, .95, -1.8)); [[-.7, -.4], [.7, -.4], [-.7, .4], [.7, .4]].forEach(([dx, dz]) => g.add(at(box(.08, .95, .08, '#666', .02), 1.6 + dx, .47, -1.8 + dz)));
  const globe = new THREE.Mesh(new THREE.SphereGeometry(.4, 24, 16), mat('#3b82f6')); g.add(at(globe, 5.6, 2.3, -5.2)); g.add(at(box(1.2, 1.8, .8, '#8a5a2b', .05), 5.6, .9, -5.2));
  for (let i = 0; i < 4; i++) { const pt = tex(128, 160, (c) => { c.fillStyle = pick(['#ffd23f', '#ff8a8a', '#8ad3ff', '#b2f59a']); c.fillRect(0, 0, 128, 160); c.fillStyle = '#333'; c.beginPath(); c.arc(64, 70, 34, 0, 7); c.fill(); c.fillRect(20, 120, 88, 14); }); g.add(at(new THREE.Mesh(new THREE.PlaneGeometry(.9, 1.1), new THREE.MeshStandardMaterial({ map: pt })), -5.6 + i * 1.2 + (i > 1 ? 7.2 : 0), 4.2, -5.78)); }
  return { prop: [1.6, 1.1, -1.8] }; });
defSet('home', DAYIN, g => {
  const f = floor(g, '#c49a6c', 40); g.add(at(box(16, 7, .4, mat('#f3d9c8', { roughness: .9 }), .02), 0, 3.5, -6)); g.add(at(box(.4, 7, 16, mat('#eccfbd', { roughness: .9 }), .02), -7, 3.5, 2)); g.add(at(box(.4, 7, 16, mat('#eccfbd', { roughness: .9 }), .02), 7, 3.5, 2));
  g.add(at(box(6, .04, 4, '#b84a4a', .02), 0, .03, -2.5));
  const sofa = new THREE.Group(); sofa.add(at(box(4.2, .7, 1.4, '#3b6fd6', .25), 0, .55, 0)); sofa.add(at(box(4.2, 1.2, .4, '#3b6fd6', .2), 0, 1.1, -.55)); sofa.add(at(box(.4, .9, 1.4, '#3260c0', .2), -2.1, .75, 0)); sofa.add(at(box(.4, .9, 1.4, '#3260c0', .2), 2.1, .75, 0));
  sofa.add(at(box(.8, .6, .25, '#ffd23f', .15), -1.2, 1.05, -.25)); g.add(at(sofa, -1, 0, -5));
  g.add(at(box(1.6, .1, 1, '#8a5a2b', .03), 1.6, .65, -1.6)); [[-.7, -.4], [.7, -.4], [-.7, .4], [.7, .4]].forEach(([dx, dz]) => g.add(at(box(.08, .65, .08, '#6b4423', .02), 1.6 + dx, .32, -1.6 + dz)));
  g.add(at(box(2.6, .9, .7, '#5a3a22', .05), 5, .45, -5.3)); const tv = box(2.4, 1.4, .12, '#111', .05); g.add(at(tv, 5, 1.7, -5.4)); g.add(at(new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.2), new THREE.MeshBasicMaterial({ color: '#2a5aa8' })), 5, 1.7, -5.33));
  g.add(at(box(.12, 2.6, .12, '#333', .03), -5.4, 1.3, -5)); g.add(at(cyl(.4, .55, .6, mat('#fff3c0', { emissive: '#ffd27a', emissiveIntensity: 1.2 })), -5.4, 2.8, -5));
  const pot = cyl(.35, .28, .6, '#c2602e'); g.add(at(pot, 6, .3, -1.5)); g.add(at(sph(.6, '#3aa84a'), 6, 1.1, -1.5));
  const win = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2), new THREE.MeshBasicMaterial({ color: '#cfeaff' })); g.add(at(win, 1.8, 3.8, -5.78)); g.add(at(box(.9, 2.6, .1, '#e45b5b', .04), .2, 3.8, -5.7)); g.add(at(box(.9, 2.6, .1, '#e45b5b', .04), 3.4, 3.8, -5.7));
  for (let i = 0; i < 3; i++) { const pf = tex(128, 100, (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 128, 100); c.fillStyle = pick(['#7ad3ff', '#ffd23f', '#b2f59a']); c.fillRect(10, 10, 108, 80); c.fillStyle = '#3aa84a'; c.beginPath(); c.moveTo(10, 90); c.lineTo(60, 40); c.lineTo(118, 90); c.fill(); }); g.add(at(new THREE.Mesh(new THREE.PlaneGeometry(.9, .7), new THREE.MeshStandardMaterial({ map: pf })), -4 + i * 1.1, 4.2, -5.78)); }
  return { prop: [1.6, .78, -1.6] }; });

// --- new props ---
const _mkProp = makeProp;
function makeProp2(kind) {
  const g = new THREE.Group(); const parts = { spin: null, needle: null, grow: null };
  if (kind === 'ball') { const bt = tex(256, 128, (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 256, 128); c.fillStyle = '#111'; for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { c.beginPath(); const x = i * 46 + (j % 2) * 23, y = 20 + j * 44; for (let k = 0; k < 5; k++) { const a = k / 5 * 6.28; c.lineTo(x + Math.cos(a) * 11, y + Math.sin(a) * 11); } c.fill(); } });
    const b = new THREE.Mesh(new THREE.SphereGeometry(.32, 24, 16), new THREE.MeshStandardMaterial({ map: bt, roughness: .4 })); b.castShadow = true; g.add(at(b, 0, .02, 0)); parts.spin = b; }
  else if (kind === 'lunch') { g.add(at(box(.7, .4, .45, '#e11d48', .08), 0, .2, 0)); g.add(at(box(.5, .06, .1, '#facc15', .02), 0, .45, 0)); g.add(at(box(.45, .07, .32, '#f5deb3', .03), 0, .5, .4)); g.add(at(box(.47, .04, .34, '#7ad36a', .01), 0, .55, .4)); g.add(at(box(.45, .07, .32, '#f5deb3', .03), 0, .6, .4)); }
  else if (kind === 'plant') { g.add(at(cyl(.28, .22, .45, '#c2602e'), 0, .22, 0)); g.add(at(cyl(.27, .27, .04, '#5a3a22'), 0, .45, 0)); const gr = new THREE.Group(); gr.add(at(box(.06, 1, .06, '#2f8f3a', .02), 0, .5, 0)); gr.add(at(box(.3, .05, .16, '#3aa84a', .02), .15, .45, 0)); gr.add(at(box(.3, .05, .16, '#3aa84a', .02), -.15, .7, 0));
    const head = new THREE.Group(); head.add(new THREE.Mesh(new THREE.CylinderGeometry(.32, .32, .06, 16), mat('#ffd23f'))); head.add(at(new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, .08, 16), mat('#6b4423')), 0, .02, 0)); head.rotation.x = Math.PI / 2 - .3; gr.add(at(head, 0, 1.05, .05)); at(gr, 0, .45, 0); g.add(gr); parts.grow = gr; }
  else if (kind === 'trophy') { const gm = mat('#ffc93c', { metalness: .75, roughness: .2, emissive: '#7a4a00', emissiveIntensity: .3 }); g.add(at(box(.45, .15, .45, '#3a2a1a', .03), 0, .07, 0)); g.add(at(cyl(.06, .08, .3, gm), 0, .3, 0));
    const cup = new THREE.Mesh(new THREE.LatheGeometry([0, .12, .2, .24, .25].map((r, i) => new THREE.Vector2(r, i * .1)), 20), gm); cup.castShadow = true; g.add(at(cup, 0, .45, 0)); for (const sx of [-1, 1]) { const h = new THREE.Mesh(new THREE.TorusGeometry(.1, .025, 8, 16), gm); h.rotation.y = Math.PI / 2; g.add(at(h, sx * .28, .7, 0)); } }
  else if (kind === 'drawing') { const dt = tex(256, 192, (c) => { c.fillStyle = '#fffdf5'; c.fillRect(0, 0, 256, 192); c.strokeStyle = '#3aa84a'; c.lineWidth = 10; c.beginPath(); c.ellipse(120, 110, 60, 36, 0, 0, 7); c.stroke(); c.fillStyle = '#ff7a3a'; c.beginPath(); c.moveTo(150, 80); c.lineTo(200, 40); c.lineTo(180, 95); c.fill(); c.fillStyle = '#111'; c.beginPath(); c.arc(170, 100, 6, 0, 7); c.fill(); c.strokeStyle = '#3b82f6'; c.beginPath(); c.moveTo(60, 110); c.lineTo(20, 80); c.stroke(); c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(40, 30, 16, 0, 7); c.fill(); });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(.8, .6), new THREE.MeshStandardMaterial({ map: dt, side: THREE.DoubleSide })); p.rotation.x = -Math.PI / 2 + .35; g.add(at(p, 0, .05, 0)); }
  else return _mkProp(kind);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; }); return { g, parts };
}
if (['ball', 'lunch', 'plant', 'trophy', 'drawing'].includes(SB.prop)) { scene.remove(PROP.g); const np = makeProp2(SB.prop); PROP.g = np.g; PROP.parts = np.parts; scene.add(PROP.g); }
// the plant grows across the series: seed (part 1) → sprout (part 2) → sunflower (part 3, via the grow shot)
const PLANT_BASE = { 1: .02, 2: .28, 3: .6 }[SB.episode || 3] ?? .6;
function plantBase() { if (PROP.parts && PROP.parts.grow) PROP.parts.grow.scale.set(1, PLANT_BASE, 1); }

// --- third kid and adult ---
const kidLook = lookFor(SB.kid3 || { gender: rng() < .5 ? 'f' : 'm' });
while (kidLook.shirt === hero.o.shirt || kidLook.shirt === friend.o.shirt) kidLook.shirt = pick(PAL.shirt);
const kid3 = makeChar(kidLook);
const adultF = SB.adult && SB.adult.gender === 'f';
const adult = makeChar({ skin: pick(PAL.skin), shirt: pick(['#6b7280', '#7c3aed', '#0f766e', '#9a3412']), pants: '#374151', hair: adultF ? 'bun' : 'short', hairColor: pick(['#d1d5db', '#9ca3af', '#4b2e1a']),
  mustache: !adultF, glasses: rng() < .5, shoes: '#222', scale: 1.22, hat: null });
const WHO = { h: hero, f: friend, k: kid3, a: adult };
const who = sh => WHO[(sh && sh.who) || 'h'] || hero;
const others = c => [hero, friend, kid3].filter(x => x !== c);
// glass shards for the "crash" twist
const shards = []; for (let i = 0; i < 26; i++) { const s = new THREE.Mesh(new THREE.TetrahedronGeometry(.08 + rng() * .08), new THREE.MeshStandardMaterial({ color: '#d8f1ff', emissive: '#bfe6ff', emissiveIntensity: .5, transparent: true, opacity: .85 })); s.userData = { v: new THREE.Vector3((rng() - .5) * 4, 1 + rng() * 3, 1 + rng() * 3), r: rng() * 6 }; s.visible = false; scene.add(s); shards.push(s); }
function doShards(t, origin) { shards.forEach(s => { s.visible = t < 1.4; const u = s.userData; s.position.set(origin.x + u.v.x * t, Math.max(.05, origin.y + u.v.y * t - 4.9 * t * t), origin.z + u.v.z * t); s.rotation.set(t * 8 + u.r, t * 6, u.r); }); }

const placeTrio = (t) => { pose(hero, { x: .9, z: 0, yaw: -.25, face: 'happy', ...breathe(t) }); pose(friend, { x: -.9, z: -.2, yaw: .25, face: 'happy', ...breathe(t + 1) }); };
Object.assign(SHOTS, {
  opener(t, d, v, T, sh) {
    applyLight(SET.light, 0);
    if (v % 2 === 0) { const z = lerp(-4, -.5, t / d); pose(hero, { x: .6, z, yaw: 0, face: 'happy', ...walk(t, 8, .5) }); pose(friend, { x: -.8, z: z - .3, yaw: 0, face: 'happy', ...walk(t + .3, 8, .5) });
      cam([.2, 2.4, z + 7.5], [0, 2.0, z - 1], 42, t); }
    else { placeTrio(t); orbit([0, 2, -1.5], 12, lerp(-30, 10, ease(t / d)), 4.5, 46, t); }
  },
  walk(t, d, v, T, sh) {
    applyLight(SET.light, 0); const c = who(sh); const x = lerp(-3, 1.5, t / d);
    pose(c, { x, z: .2, yaw: Math.PI / 2 - .3, face: c.st.expr === 'sad' ? 'sad' : 'neutral', ...walk(t, 7, .5), hp: .1 });
    if (v % 2 === 0) orbit([x, 1.8, .2], 8.5, lerp(-15, 10, ease(t / d)), 3, 42, t); else cam([x + 3.5, 2.2, 4.5], [x, 1.8, 0], 40, t);
  },
  kick(t, d, v, T, sh) {
    applyLight(SET.light, 0); const k = d * .45; const kicked = t > k;
    pose(hero, { x: -.6, z: .6, yaw: Math.PI * .85, face: kicked ? 'shock' : 'determined', ...(kicked ? { lR: -1.2, lL: .3, aL: -1, aR: .6 } : walk(t, 10, .6)) });
    pose(friend, { x: -2.2, z: 1.2, yaw: Math.PI * .8, face: 'happy', ...breathe(t) });
    releaseProp(); PROP.g.visible = true;
    if (!kicked) PROP.g.position.set(-.3, .32, -.1); else { const u = (t - k) / (d - k); const tgt = SET.glass ? new THREE.Vector3() : new THREE.Vector3(2.2, 2.6, -7); if (SET.glass) SET.glass.getWorldPosition(tgt);
      PROP.g.position.set(lerp(-.3, tgt.x, u), .32 + Math.sin(u * Math.PI) * 3 + (tgt.y - .32) * u, lerp(-.1, tgt.z, u)); PROP.g.rotation.x = t * 12; }
    cam(V([3.5, 2.6, 6], [3, 2.6, 5], ease(t / d)), [0, 2, -3], 46, t);
  },
  react(t, d, v, T, sh) {
    applyLight(SET.light, 0); pose(hero, { x: .7, z: 0, yaw: -.2, face: 'shock', aL: -2.5, aR: -2.5, aLz: -.4, aRz: .4 }); pose(friend, { x: -.7, z: 0, yaw: .2, face: 'shock', aL: -2.9, aR: -2.9 });
    showEmote(v % 2 ? friend : hero, '!', t); shake = t < .4 ? .6 : 0; const k = eOut(t / .22); cam(V([0, 2.8, 8.5], [0, 2.8, 5.4], k), [0, 2.6, 0], lerp(46, 40, k), t);
  },
  think(t, d, v, T, sh) {
    applyLight(SET.light, 0); const c = who(sh);
    pose(c, { x: 0, z: 0, yaw: v % 2 ? -.35 : .3, face: 'confused', aR: -2.4, aRz: .55, aL: -.3, hp: -.15, hr: .1, ...breathe(t), look: [.4, -.6] }); c.lockLook = true; showEmote(c, '?', t);
    for (const o of others(c).slice(0, 1)) pose(o, { x: -1.7, z: -1, yaw: .7, face: 'neutral', ...breathe(t + 1) });
    CU(c, 3.6 - ease(t / d) * .5, v % 2 ? -12 : 12, 0, 38, t);
  },
  sad(t, d, v, T, sh) {
    applyLight(SET.light, .15); const c = who(sh);
    pose(c, { x: 0, z: 0, yaw: .2, face: 'sad', hp: .35, aL: -.1, aR: -.1, ...breathe(t) }); c.st.tears = true; c.lockLook = true; c.st.lx = 0; c.st.ly = .7;
    if (v % 2 === 1) { const o = c === hero ? friend : hero; pose(o, { x: -1.0, z: .1, yaw: .9, face: 'worried', aR: -1.3, aRz: -.6, ...breathe(t) }); orbit([-.4, 2, 0], 6.5, 15, 2.8, 40, t); }
    else CU(c, 3.4, 15, .2, 38, t);
  },
  talka(t, d, v, T, sh) { applyLight(SET.light, 0);
    pose(adult, { x: 0, z: -.5, yaw: v % 2 ? -.3 : .2, face: 'happy', aL: Math.sin(t * 3) * .3 - .3, aR: -.2, ...breathe(t) });
    pose(hero, { x: 1.7, z: .9, yaw: -1.9, face: 'curious', ...breathe(t) }); if (v % 2) pose(friend, { x: -1.7, z: .9, yaw: 1.9, face: 'neutral', ...breathe(t) });
    if (v % 2) orbit([0, 2.4, 0], 8, 0, 3.2, 42, t); else CU(adult, 3.8, 8, .2, 38, t); },
  talkk(t, d, v, T, sh) { applyLight(SET.light, 0);
    pose(kid3, { x: 0, z: 0, yaw: v % 2 ? -.3 : .3, face: 'happy', aL: Math.sin(t * 3) * .3 - .3, aR: -.2, ...breathe(t) });
    pose(hero, { x: 1.6, z: -.7, yaw: -.9, face: 'curious', ...breathe(t) }); CU(kid3, 3.6, v % 2 ? -10 : 10, 0, 38, t); },
  point(t, d, v, T, sh) { applyLight(SET.light, 0);
    pose(hero, { x: 0, z: 0, yaw: .3, face: 'sly', aR: -1.6, aRz: -1.0, hy: -.4, ...breathe(t) }); pose(adult, { x: 1.9, z: -1.2, yaw: -.8, face: 'confused', hy: -.6, ...breathe(t) });
    if (v % 2) CU(hero, 3.5, 10, 0, 38, t); else orbit([.8, 2.2, -.5], 8, 10, 3, 42, t); },
  decide(t, d, v, T, sh) { applyLight(SET.light, 0); const c = who(sh);
    pose(c, { x: 0, z: 0, yaw: 0, face: 'determined', aL: -.5, aR: -.5, aLz: -.3, aRz: .3, ...breathe(t), hs: 1 + .06 * back(t / .3) }); c.lockLook = true; c.st.lx = 0; c.st.ly = 0;
    doSparks(t, new THREE.Vector3(.6, 3.2, 0)); const k = eOut(t / .25); cam(V([0, 2.8, 7.6], [0, 2.8, 4.9], k), [0, 2.6, 0], lerp(44, 38, k), t); },
  hug(t, d, v, T, sh) { applyLight(SET.light, 0); const a = sh && sh.who && sh.who !== 'h' ? who(sh) : friend;
    const k = ease(t / .5); pose(hero, { x: .55, z: 0, yaw: -Math.PI / 2, face: 'happy', aL: -1.4 * k, aR: -1.4 * k, aLz: .5 * k, aRz: -.5 * k, ...breathe(t) });
    pose(a, { x: -.55, z: 0, yaw: Math.PI / 2, face: 'happy', aL: -1.4 * k, aR: -1.4 * k, aLz: .5 * k, aRz: -.5 * k, ...breathe(t + 1) }); showEmote(hero, '♥', t);
    orbit([0, 2.2, 0], 6.8, lerp(-20, 20, ease(t / d)), 3, 40, t); },
  give(t, d, v, T, sh) { applyLight(SET.light, 0); const rec = sh && sh.who && sh.who !== 'h' ? who(sh) : (SB.kid3 ? kid3 : friend);
    pose(hero, { x: .75, z: 0, yaw: -Math.PI / 2 + .2, face: 'happy', aR: -1.4, ...breathe(t) }); pose(rec, { x: -.85, z: 0, yaw: Math.PI / 2 - .2, face: t > d * .5 ? 'grin' : 'curious', aL: t > d * .5 ? -1.4 : -.3, ...breathe(t) });
    const u = clamp((t - d * .3) / (d * .4)); releaseProp(); PROP.g.visible = true; PROP.g.scale.setScalar(1.1); PROP.g.position.set(lerp(.45, -.45, u), 1.6, .75); PROP.g.rotation.set(0, Math.PI / 2 - .5, 0);
    if (u > .9) showEmote(rec, '♥', t - d * .7); doSparks(t, PROP.g.position);
    if (v % 2) cam([.5, 2.4, 5.2], [0, 1.7, .5], 38, t); else orbit([0, 2, .2], 7.2, lerp(15, 30, ease(t / d)), 3.0, 40, t); },
  help(t, d, v, T, sh) { applyLight(SET.light, 0); propRest(); propAnim(t);
    const crowd = SB.kid3 ? [hero, friend, kid3] : [hero, friend];
    crowd.forEach((c, i) => { const a = (i - (crowd.length - 1) / 2) * 1.25; pose(c, { x: P[0] - .3 + Math.sin(a) * 1.7, z: P[2] - Math.cos(a) * 1.5, yaw: -a * .8, face: 'determined', lean: .3, y: -.15, aR: -1.2 + Math.sin(t * 10 + i) * .5, aL: -.9, ...breathe(t + i) }); });
    doSparks(t, PROP.g.position); if (v % 2) cam([P[0] + .3, P[1] + 2.2, P[2] + 4.6], [P[0], P[1] + .4, P[2]], 40, t); else orbit([P[0] - .3, 1.5, P[2]], 8, lerp(-25, 15, ease(t / d)), 3.8, 42, t); },
  group(t, d, v, T, sh) { applyLight(SET.light, 0); const crowd = [hero, friend, ...(SB.kid3 ? [kid3] : []), ...(SB.adult && v % 2 ? [adult] : [])];
    crowd.forEach((c, i) => { const x = (i - (crowd.length - 1) / 2) * 1.5; const j = Math.max(0, Math.sin(t * 5 + i)) * .25; pose(c, { x, z: Math.abs(x) * -.25, y: j, yaw: -x * .12, face: i % 2 ? 'grin' : 'happy', aL: i % 2 ? -2.6 + Math.sin(t * 8) * .3 : -.3, aR: i % 2 ? -.3 : -2.6 + Math.sin(t * 8 + 1) * .3, ...breathe(t + i) }); });
    orbit([0, 2, 0], 9.5, lerp(-15, 15, ease(t / d)), 3.4, 44, t); },
  adultin(t, d, v, T, sh) { applyLight(SET.light, 0); const c = SB.kid3 && sh && sh.who === 'k' ? kid3 : adult; const x = lerp(4, 1.2, eOut(t / (d * .8)));
    pose(c, { x, z: -.8, yaw: -Math.PI / 2 + .4, face: c === adult ? 'confused' : 'neutral', ...walk(t, 7, x > 1.3 ? .5 : 0) });
    pose(hero, { x: -.8, z: .3, yaw: .9, face: 'worried', ...breathe(t) }); pose(friend, { x: -2.2, z: 0, yaw: .9, face: 'scared', ...breathe(t) });
    orbit([0, 2.2, -.2], 9, lerp(-10, 5, ease(t / d)), 3.2, 44, t); },
  argue(t, d, v, T, sh) { applyLight(SET.light, 0);
    pose(friend, { x: -.9, z: 0, yaw: .6, face: 'yell', aR: -1.6, aRz: -.5, ...breathe(t) }); pose(hero, { x: .9, z: 0, yaw: -.6, face: v % 2 ? 'yell' : 'determined', aL: -1.6, aLz: .5, ...breathe(t) });
    if (SB.kid3) pose(kid3, { x: 0, z: -1.6, yaw: 0, face: 'sad', hp: .3, ...breathe(t) }); shake = .15;
    if (v % 2) CU(hero, 3.4, -15, 0, 38, t); else orbit([0, 2.2, -.5], 8, lerp(-8, 8, ease(t / d)), 3, 42, t); },
  grow(t, d, v, T, sh) { applyLight(SET.light, 0); propRest(); PROP.g.position.set(0, 0, -1); const g = PROP.parts.grow; const k = PLANT_BASE + ease(t / d) * (1.6 - PLANT_BASE) * (v % 2 ? 1 : .7);
    if (g) g.scale.set(1, k, 1); doSparks(t, new THREE.Vector3(0, .5 + k, -1));
    pose(hero, { x: 1.0, z: -.6, yaw: -.8, face: 'grin', aL: -2.6, aR: -.3, ...breathe(t) }); pose(friend, { x: -1.0, z: -.6, yaw: .8, face: 'happy', ...breathe(t) });
    cam(V([0, 2.2, 7.6], [0, 2.2, 6.4], ease(t / d)), [0, 1.2 + k * .4, -1], 42, t); },
  lesson(t, d, v, T, sh) { applyLight(SET.light, 0); const crowd = [hero, friend, ...(SB.kid3 ? [kid3] : []), ...(SB.adult ? [adult] : [])];
    crowd.forEach((c, i) => { const x = (i - (crowd.length - 1) / 2) * 1.5; pose(c, { x, z: -1.5, yaw: 0, face: 'happy', aR: -2.7 + Math.sin(t * 7 + i) * .35, ...breathe(t + i) }); });
    doConfetti(t * .6); cam([0, 4.6, 9], [0, 2.4, -1.5], 46, t); },
});
// the "crash" twist: window shatters (garden) or a tower of blocks falls
const _twist = SHOTS.twist;
SHOTS.twist = (t, d, v, T, sh) => {
  if (!sh || sh.fx !== 'crash') return _twist(t, d, v, T, sh);
  applyLight(SET.light, 0); const o = new THREE.Vector3(); if (SET.glass) { SET.glass.getWorldPosition(o); SET.glass.visible = false; } else o.set(0, 1.5, -1.5);
  doShards(t, o); shake = t < .6 ? .7 : 0;
  pose(hero, { x: o.x - .9, z: -2.6, yaw: Math.PI * .92, face: 'shock', aL: -2.6, aR: -2.6, aLz: -.4, aRz: .4 }); pose(friend, { x: o.x - 2.4, z: -2.2, yaw: Math.PI * 1.08, face: 'shock', aL: -2.9, aR: -2.9 });
  if (v % 2) { hero.root.rotation.y = .2; CU(hero, 3.3, 0, 0, 38, t); } else cam([o.x - 1.2, 3.2, o.z + 12.5], [o.x - .8, o.y - .8, o.z], 46, t);
};

const TALKS = new Set(['intro', 'talk', 'inspect', 'flashlight', 'discover', 'portal', 'power', 'pet', 'chase']);

// ---------- cards (HTML overlay: PARTE 2 etc.) ----------
const card = document.createElement('div');
card.style.cssText = 'position:absolute;left:0;right:0;top:560px;text-align:center;font:900 190px "Arial Black",Arial,sans-serif;color:#FFD43B;-webkit-text-stroke:18px #111;paint-order:stroke fill;text-shadow:0 14px 0 rgba(0,0,0,.5);opacity:0;line-height:1';
document.body.appendChild(card);
function cards(T) {
  const c = (SB.cards || []).find(c => T >= c.t0 && T < c.t1);
  if (!c) { card.style.opacity = 0; return; }
  card.innerHTML = c.lesson ? `<div style="font-size:120px">⭐ ${c.text} ⭐</div><div style="font-size:68px;line-height:1.15;color:#fff;-webkit-text-stroke:11px #111;margin:28px 70px 0">${c.sub}</div>`
    : `${c.text}${c.sub ? `<div style="font-size:76px;color:#fff;-webkit-text-stroke:12px #111;margin-top:24px">${c.sub}</div>` : ''}`;
  const k = clamp((T - c.t0) / .25); card.style.opacity = c.small ? 1 - clamp((T - c.t1 + .3) / .3) : 1; card.style.top = c.small ? '180px' : '560px'; card.style.fontSize = c.small ? '110px' : '190px'; card.style.transform = `scale(${lerp(.4, 1, back(k))})`;
}

// ---------- frame ----------
window.DURATION = SB.duration; window.FPS = SB.fps || 30;
window.renderAt = T => {
  for (const c of [hero, friend, stranger, kid3, adult]) { c.root.visible = false; c.emote.visible = false; c.st.sweat = false; c.st.tears = false; c.lockLook = false; }
  shards.forEach(x => x.visible = false);
  poof.visible = false; sparks.visible = false; eyes.visible = false; note.visible = false; num.visible = false; dust.forEach(d => d.visible = false);
  prints.forEach(p => p.material.opacity = 0); flash.visible = false; beamLight.intensity = 0; beamCone.visible = false; glow.intensity = 0; shake = 0;
  releaseProp(); PROP.g.visible = false; PROP.g.scale.setScalar(1); plantBase(); hero.setFace('neutral'); friend.setFace('neutral'); stranger.setFace('hidden');
  const shots = SB.shots; let i = 0; while (i + 1 < shots.length && T >= shots[i + 1].t0) i++;
  const s = shots[i], d = (shots[i + 1]?.t0 ?? SB.duration) - s.t0;
  useSet(s.set || SB.set); if (SET.glass) { const crash = SB.shots.find(x => x.fx === 'crash'); SET.glass.visible = !((crash && T >= crash.t0) || SB.episode === 2); } animateSet(T); scene.updateMatrixWorld(true); confetti.visible = false; portalFx.visible = false; aura.intensity = 0;
  (SHOTS[s.action] || SHOTS.talk)(T - s.t0, d, s.v || 0, T, s);
  const LESSON = SB.kind === 'lesson';
  life(hero, T, LESSON ? s.action === 'talk' : (TALKS.has(s.action) && hero.st.expr !== 'shock'), 0); life(friend, T, s.action === 'talkf', 7);
  if (kid3.root.visible) life(kid3, T, s.action === 'talkk', 11); if (adult.root.visible) life(adult, T, s.action === 'talka', 5);
  if (stranger.root.visible) life(stranger, T, s.action === 'meet' && (s.v || 0) > 0 && stranger.st.expr !== 'hidden', 3);
  if (T - s.t0 < .35 && i > 0 && s.poof) doPoof(T - s.t0, new THREE.Vector3(hero.root.position.x, 1.4, hero.root.position.z));
  cards(T);
  renderer.render(scene, camera);
  return i;
};
window.READY = true;
