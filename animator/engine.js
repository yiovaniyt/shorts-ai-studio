// Shorts AI Studio · 3D block-character animation engine (three.js).
// Reads a storyboard (cast, set, prop, timed shots) and exposes window.renderAt(t) for frame capture.
// Frames are rendered out of order by parallel workers, so every animation here is a pure function of time.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';

const W = 1080, H = 1920;
const SB = await (await fetch(new URLSearchParams(location.search).get('sb') || 'storyboard.json')).json();

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H); renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
// opaque meshes front to back: pixels hidden behind nearer things fail the depth test before shading (the CPU renderer's biggest cost);
// ground and sky have a higher renderOrder, so they are drawn last and only shade what is still uncovered
renderer.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || a.z - b.z || a.id - b.id);
document.body.prepend(renderer.domElement);
// cinematic finish done by the page compositor (free): colour grade, vignette, impact flash and anime speed lines
renderer.domElement.style.filter = 'saturate(1.14) contrast(1.06)';
// 2D cartoon look (storyboard "look": "2d"): same scenes and characters, drawn flat. At frame time every lit material is
// swapped for a cel-shaded copy (3 flat tones, no glossy highlights) and the frame gets black ink outlines.
const FLAT = SB.look === '2d';
let outline = null, toonFrame = null;
if (FLAT) {
  renderer.shadowMap.type = THREE.PCFShadowMap;   // crisp cartoon shadows instead of soft ones
  renderer.domElement.style.filter = 'saturate(1.35) contrast(1.08)';
  outline = new OutlineEffect(renderer, { defaultThickness: .0042, defaultColor: [0.07, 0.06, 0.1], defaultAlpha: 1, defaultKeepAlive: true });
  const grad = new THREE.DataTexture(new Uint8Array([90, 90, 90, 255, 175, 175, 175, 255, 255, 255, 255, 255]), 3, 1);
  grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
  const TOON = new WeakMap(), NO_LINE = { visible: false };
  const toon = m => {
    if (!m || !m.isMeshStandardMaterial) { if (m && !m.userData.outlineParameters) m.userData.outlineParameters = NO_LINE; return m; }
    let t = TOON.get(m);
    if (!t) {
      t = new THREE.MeshToonMaterial({ gradientMap: grad });
      t.onBeforeCompile = m.onBeforeCompile; t.customProgramCacheKey = m.customProgramCacheKey;   // keeps wind on leaves, grass, flags
      if (m.transparent || m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) t.userData.outlineParameters = NO_LINE;
      TOON.set(m, t);
    }
    // copy what the animation may have changed this frame (face expressions, glow, fades)
    t.color.copy(m.color); t.map = m.map; t.emissive.copy(m.emissive); t.emissiveMap = m.emissiveMap; t.emissiveIntensity = m.emissiveIntensity;
    t.transparent = m.transparent; t.opacity = m.opacity; t.alphaTest = m.alphaTest; t.side = m.side; t.vertexColors = m.vertexColors;
    t.depthWrite = m.depthWrite; t.fog = m.fog; t.visible = m.visible; t.alphaMap = m.alphaMap;
    return t;
  };
  // swap in the cel-shaded copies, draw with outlines, then put the originals back so the animation code never sees them
  toonFrame = () => {
    const back = [];
    scene.traverseVisible(o => {
      if (!o.isMesh) return;
      if (o.isInstancedMesh) { const keep = o.material; o.material = Array.isArray(keep) ? keep : toon(keep); if (o.material.userData) o.material.userData.outlineParameters = NO_LINE; back.push([o, keep]); return; }
      const keep = o.material; o.material = Array.isArray(keep) ? keep.map(toon) : toon(keep); back.push([o, keep]);
    });
    outline.render(scene, camera);
    for (const [o, m] of back) o.material = m;
  };
}
const overlay = (css) => { const d = document.createElement('div'); d.style.cssText = 'position:absolute;left:0;top:0;width:1080px;height:1920px;pointer-events:none;' + css; document.body.appendChild(d); return d; };
overlay('background:radial-gradient(ellipse 78% 64% at 50% 45%, rgba(0,0,0,0) 56%, rgba(12,8,24,.42) 100%)');
const speedLines = document.createElement('canvas'); speedLines.width = 1080; speedLines.height = 1920;
speedLines.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;opacity:0';
{ const g = speedLines.getContext('2d'); let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 150; i++) { const a = r() * Math.PI * 2, w = .004 + r() * .012, r0 = 480 + r() * 260, x = 540, y = 820;
    g.fillStyle = `rgba(255,255,255,${.5 + r() * .5})`; g.beginPath(); g.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0 * 1.25);
    g.lineTo(x + Math.cos(a - w) * 2200, y + Math.sin(a - w) * 2200); g.lineTo(x + Math.cos(a + w) * 2200, y + Math.sin(a + w) * 2200); g.closePath(); g.fill(); } }
document.body.appendChild(speedLines);
const flashDiv = overlay('background:#fff;opacity:0');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, W / H, 0.1, 700);
const hemi = new THREE.HemisphereLight(0xffffff, 0x777777, 1.2); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 80 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = .025;
scene.add(sun, sun.target);
const rim = new THREE.DirectionalLight(0xffffff, 0); scene.add(rim, rim.target);   // back light: bright edges lift characters off the background
const glow = new THREE.PointLight(0xffd27a, 0, 9, 1.6); scene.add(glow);
const fill = new THREE.PointLight(0xffffff, 0, 30, 1.2); scene.add(fill); // keeps faces readable in dark sets
const U = { uTime: { value: 0 } };   // shared shader clock (wind in grass and leaves, waves)
let NOW = 0;                          // current frame time (seconds)

// ---------- helpers ----------
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };
const eOut = t => { t = clamp(t); return 1 - Math.pow(1 - t, 3); };
const back = t => { t = clamp(t); const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const smooth = (a, b, x) => ease((x - a) / (b - a));
const V = (a, b, k) => a.map((x, i) => lerp(x, b[i], k));
let _s = (SB.seed || 1) * 9301 + 49297;
const rng = () => ((_s = (_s * 16807) % 2147483647) / 2147483647);
const pick = a => a[Math.floor(rng() * a.length)];
// deterministic value noise (textures, terrain) — tileable when a period is given
function hash2(x, y) { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
function vnoise(x, y, P = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const w = n => P ? ((n % P) + P) % P : n;
  return lerp(lerp(hash2(w(xi), w(yi)), hash2(w(xi + 1), w(yi)), u), lerp(hash2(w(xi), w(yi + 1)), hash2(w(xi + 1), w(yi + 1)), u), v);
}
const fbm = (x, y, o = 4, P = 0) => { let s = 0, a = .5, f = 1; for (let i = 0; i < o; i++) { s += vnoise(x * f, y * f, P ? P * f : 0) * a; f *= 2; a *= .5; } return s / (1 - Math.pow(.5, o)); };
const MATS = new Map();   // identical materials are shared (fewer shader switches, and static meshes can be merged)
const mat = (c, o = {}) => {
  const key = typeof c === 'string' ? c + JSON.stringify(o, (k, v) => (v && v.isTexture ? v.uuid : v)) : null;
  if (key && MATS.has(key)) return MATS.get(key);
  const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, ...o }); if (key) MATS.set(key, m); return m;
};
function box(w, h, d, c, r = 0.06, o) {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), typeof c === 'object' ? c : mat(c, o));
  m.castShadow = m.receiveShadow = true; return m;
}
function sph(r, c, o, ws = 20, hs = 14) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, ws, hs), typeof c === 'object' ? c : mat(c, o)); m.castShadow = true; m.receiveShadow = true; return m; }
function cyl(rt, rb, h, c, o, seg = 20) { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), typeof c === 'object' ? c : mat(c, o)); m.castShadow = m.receiveShadow = true; return m; }
function blob(r, c, o, detail = 1) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, detail), typeof c === 'object' ? c : mat(c, o)); m.castShadow = m.receiveShadow = true; return m; }
function at(o, x, y, z) { o.position.set(x, y, z); return o; }
function rot(o, x = 0, y = 0, z = 0) { o.rotation.set(x, y, z); return o; }
function tex(w, h, draw, repeat) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); } return t; }
const hex = (c, k = 1, add = 0) => { const x = new THREE.Color(c); x.r = clamp(x.r * k + add); x.g = clamp(x.g * k + add); x.b = clamp(x.b * k + add); return '#' + x.getHexString(); };
// per-pixel painter for tileable noise textures
function noiseTex(w, h, fn, repeat) { return tex(w, h, (g) => { const im = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, gg, b] = fn(x / w, y / h); const i = (y * w + x) * 4; im.data[i] = r; im.data[i + 1] = gg; im.data[i + 2] = b; im.data[i + 3] = 255; } g.putImageData(im, 0, 0); }, repeat); }
const rgb = c => { const x = new THREE.Color(c); return [x.r, x.g, x.b].map(v => Math.round(Math.pow(v, 1 / 2.2) * 255)); };
const mix3 = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
// merges every static mesh of a set into one mesh per material and per area (huge speed-up on the CPU renderer → room for detail).
// Areas are small near the stage and grow with distance, so off-screen parts are culled and meshes can be drawn front to back:
// hidden pixels then fail the depth test instead of being shaded (most of a set is hidden behind something).
const bakeArea = c => { const d = Math.hypot(c.x, c.z + 2), s = d < 12 ? 5 : d < 32 ? 10 : 26; return `${s}:${Math.floor(c.x / s)},${Math.floor(c.z / s)}`; };
function bake(g, keep = []) {
  const dyn = new Set(); keep.flat(Infinity).forEach(o => o && o.isObject3D && o.traverse(x => dyn.add(x)));
  g.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
  const buckets = new Map(), remove = [];
  g.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || dyn.has(o) || Array.isArray(o.material) || o.material.transparent || o.material.vertexColors || o.userData.live) return;
    for (let p = o.parent; p && p !== g; p = p.parent) if (dyn.has(p) || p.userData.live) return;
    let geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const n of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(n)) geo.deleteAttribute(n);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    geo.clearGroups(); geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)); geo.computeBoundingSphere();
    const bs = geo.boundingSphere, key = o.material.uuid + (o.castShadow ? 'c' : '') + (o.receiveShadow ? 'r' : '') + (bs.radius > 9 ? 'big' : bakeArea(bs.center));
    if (!buckets.has(key)) buckets.set(key, { m: o.material, cs: o.castShadow, rs: o.receiveShadow, geos: [] });
    buckets.get(key).geos.push(geo); remove.push(o);
  });
  remove.forEach(o => o.parent && o.parent.remove(o));
  for (const b of buckets.values()) { const geo = mergeGeometries(b.geos, false); if (!geo) continue; geo.computeBoundingSphere(); const c = geo.boundingSphere.center.clone();
    geo.translate(-c.x, -c.y, -c.z); const m = new THREE.Mesh(geo, b.m); m.position.copy(c); m.castShadow = b.cs; m.receiveShadow = b.rs; g.add(m); }
}
// wind: leaves and grass sway in the vertex shader (one merged mesh can still move)
function windLeaf(m) { m.onBeforeCompile = s => { s.uniforms.uTime = U.uTime; s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  vec4 wq = modelMatrix * vec4(transformed, 1.0); float hh = max(0.0, wq.y - 1.5);
  transformed.x += sin(uTime * 1.6 + wq.x * .35 + wq.z * .27) * .05 * hh; transformed.z += cos(uTime * 1.25 + wq.x * .21 + wq.y) * .035 * hh;`); };
  m.customProgramCacheKey = () => 'wind-leaf'; return m; }
function windGrass(m) { m.onBeforeCompile = s => { s.uniforms.uTime = U.uTime; s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  #ifdef USE_INSTANCING
  vec2 ip = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
  #else
  vec2 ip = vec2(0.0);
  #endif
  float sw = sin(uTime * 2.3 + ip.x * .45 + ip.y * .31) * .6 + sin(uTime * 3.9 + ip.x * 1.7 - ip.y) * .25;
  transformed.x += sw * position.y * .32; transformed.z += sw * position.y * .12;`); };
  m.customProgramCacheKey = () => 'wind-grass'; return m; }

// ---------- procedural textures ----------
const memo = f => { let v; return () => v || (v = f()); };
function paint(w, h, pix, strokes, repeat = [1, 1]) {
  return tex(w, h, (g) => {
    if (pix) { const im = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = pix(x / w, y / h, x, y); const i = (y * w + x) * 4; im.data[i] = c[0]; im.data[i + 1] = c[1]; im.data[i + 2] = c[2]; im.data[i + 3] = 255; } g.putImageData(im, 0, 0); }
    if (strokes) strokes(g, w, h);
  }, repeat);
}
const wrapDraw = (g, w, h, x, y, m, fn) => { for (const dx of [0, -w, w]) for (const dy of [0, -h, h]) { if ((dx && Math.abs(x + dx - w / 2) > w / 2 + m) || (dy && Math.abs(y + dy - h / 2) > h / 2 + m)) continue; fn(x + dx, y + dy); } };
const TX = {
  grass: memo(() => { const a = rgb('#6fcf55'), b = rgb('#3f9e3b'), c = rgb('#8fe06a');
    return paint(512, 512, (u, v, x, y) => { const n = fbm(u * 8, v * 8, 4, 8); let col = mix3(b, a, n); if (hash2(x, y) > .992) col = c; return col; }, (g, w, h) => {
      for (let i = 0; i < 2600; i++) { const x = rng() * w, y = rng() * h, l = 5 + rng() * 9, a = -Math.PI / 2 + (rng() - .5) * .9; const light = rng() < .55;
        g.strokeStyle = light ? `rgba(170,240,120,${.25 + rng() * .35})` : `rgba(25,85,30,${.18 + rng() * .25})`; g.lineWidth = 1.2 + rng() * 1.6; g.lineCap = 'round';
        wrapDraw(g, w, h, x, y, 16, (X, Y) => { g.beginPath(); g.moveTo(X, Y); g.lineTo(X + Math.cos(a) * l, Y + Math.sin(a) * l); g.stroke(); }); }
      for (let i = 0; i < 26; i++) { const x = rng() * w, y = rng() * h; g.fillStyle = pick(['#fff7d6', '#ffe14d', '#ff8ac0', '#ffffff']); wrapDraw(g, w, h, x, y, 4, (X, Y) => { g.beginPath(); g.arc(X, Y, 2.2, 0, 7); g.fill(); }); }
    }); }),
  sand: memo(() => { const a = rgb('#f7dfa6'), b = rgb('#ddb874');
    return paint(512, 512, (u, v, x, y) => { const n = fbm(u * 6, v * 6, 4, 6); const r = Math.sin((v * 10 + fbm(u * 3, v * 3, 2, 3) * 1.6) * Math.PI * 2) * .5 + .5; let col = mix3(b, a, n * .75 + r * .25); const hs = hash2(x, y); if (hs > .985) col = mix3(col, [255, 250, 235], .6); else if (hs < .012) col = mix3(col, [150, 110, 70], .5); return col; }); }),
  snow: memo(() => { const a = rgb('#ffffff'), b = rgb('#d6e6fb');
    return paint(512, 512, (u, v, x, y) => { const n = fbm(u * 5, v * 5, 4, 5); let col = mix3(b, a, .35 + n * .65); if (hash2(x, y) > .994) col = [255, 255, 255]; return col; }); }),
  dirt: memo(() => { const a = rgb('#d8b884'), b = rgb('#b08a5a');
    return paint(256, 256, (u, v, x, y) => mix3(b, a, fbm(u * 8, v * 8, 4, 8)), (g, w, h) => { for (let i = 0; i < 90; i++) { const x = rng() * w, y = rng() * h, r = 1.5 + rng() * 4; g.fillStyle = pick(['rgba(120,90,60,.5)', 'rgba(240,225,200,.6)']); wrapDraw(g, w, h, x, y, 6, (X, Y) => { g.beginPath(); g.ellipse(X, Y, r, r * .7, rng() * 3, 0, 7); g.fill(); }); } }); }),
  road: memo(() => { const a = rgb('#9aa0aa'), b = rgb('#7a808a');
    return paint(256, 256, (u, v, x, y) => { let col = mix3(b, a, fbm(u * 10, v * 10, 3, 10)); const hs = hash2(x, y); if (hs > .97) col = mix3(col, [210, 214, 220], .5); return col; }, (g, w, h) => { g.strokeStyle = 'rgba(60,64,72,.45)'; g.lineWidth = 3; g.strokeRect(0, 0, w, h); }); }),
  moon: memo(() => { const a = rgb('#b4b4bc'), b = rgb('#8a8a94');
    return paint(512, 512, (u, v, x, y) => { let col = mix3(b, a, fbm(u * 7, v * 7, 5, 7)); if (hash2(x, y) > .99) col = mix3(col, [230, 230, 236], .6); return col; }, (g, w, h) => { for (let i = 0; i < 40; i++) { const x = rng() * w, y = rng() * h, r = 4 + rng() * 16; wrapDraw(g, w, h, x, y, 20, (X, Y) => { g.strokeStyle = 'rgba(60,60,70,.35)'; g.lineWidth = 3; g.beginPath(); g.ellipse(X, Y, r, r * .8, 0, 0, 7); g.stroke(); g.strokeStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.ellipse(X - 1, Y - 2, r, r * .8, 0, 3.4, 6); g.stroke(); }); } }); }),
  wood: memo(() => tex(512, 512, (g, w, h) => { const rows = 8, rh = h / rows;
    for (let r = 0; r < rows; r++) { let x = -rng() * 200; while (x < w) { const L = 140 + rng() * 220, tone = .88 + rng() * .24; g.fillStyle = hex('#c99a63', tone); g.fillRect(x, r * rh, L, rh);
      g.strokeStyle = `rgba(110,70,35,${.12 + rng() * .1})`; g.lineWidth = 1.5; for (let k = 0; k < 5; k++) { const yy = r * rh + 6 + rng() * (rh - 12); g.beginPath(); g.moveTo(x, yy); g.bezierCurveTo(x + L * .3, yy + rng() * 6 - 3, x + L * .6, yy + rng() * 6 - 3, x + L, yy + rng() * 4 - 2); g.stroke(); }
      g.fillStyle = 'rgba(70,40,20,.55)'; g.fillRect(x, r * rh, 3, rh); x += L; }
      g.fillStyle = 'rgba(70,40,20,.6)'; g.fillRect(0, r * rh, w, 3); g.fillStyle = 'rgba(255,240,210,.18)'; g.fillRect(0, r * rh + 3, w, 3); } }, [1, 1])),
  tile: memo(() => tex(256, 256, (g, w, h) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#ece8f2' : '#bcb4cc'; g.fillRect(i * 64, j * 64, 64, 64); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(i * 64 + 4, j * 64 + 4, 56, 10); }
    g.strokeStyle = 'rgba(90,80,110,.5)'; g.lineWidth = 3; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, h); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke(); } }, [1, 1])),
  leaf: memo(() => paint(256, 256, (u, v, x, y) => { const n = fbm(u * 10, v * 10, 3, 10); const k = 180 + n * 75 + (hash2(x, y) > .9 ? 25 : 0); return [k, k, k]; })),
  bark: memo(() => tex(128, 256, (g, w, h) => { g.fillStyle = '#7a4f2c'; g.fillRect(0, 0, w, h); for (let i = 0; i < 60; i++) { const x = rng() * w; g.strokeStyle = rng() < .5 ? 'rgba(50,28,12,.45)' : 'rgba(160,110,70,.35)'; g.lineWidth = 2 + rng() * 4; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + rng() * 10 - 5, h * .3, x + rng() * 10 - 5, h * .7, x + rng() * 8 - 4, h); g.stroke(); } }, [1, 1])),
  plaster: memo(() => paint(256, 256, (u, v) => { const k = 236 + fbm(u * 9, v * 9, 3, 9) * 19; return [k, k, k]; })),
};
const sidingTex = c => tex(256, 256, (g, w, h) => { for (let i = 0; i < 8; i++) { const y = i * 32; const gr = g.createLinearGradient(0, y, 0, y + 32); gr.addColorStop(0, hex(c, 1.08)); gr.addColorStop(1, hex(c, .9)); g.fillStyle = gr; g.fillRect(0, y, w, 32); g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(0, y + 29, w, 3); } }, [1, 1]);
const shingleTex = c => tex(256, 256, (g, w, h) => { g.fillStyle = hex(c, .6); g.fillRect(0, 0, w, h); for (let r = 0; r < 8; r++) for (let k = -1; k < 6; k++) { const x = k * 48 + (r % 2) * 24, y = r * 32; g.fillStyle = hex(c, .85 + rng() * .3); g.beginPath(); g.roundRect(x + 2, y + 2, 44, 34, [2, 2, 10, 10]); g.fill(); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x + 2, y + 30, 44, 4); } }, [1, 1]);
const brickTex = c => tex(256, 256, (g, w, h) => { g.fillStyle = '#d8d0c4'; g.fillRect(0, 0, w, h); for (let r = 0; r < 8; r++) for (let k = -1; k < 5; k++) { const x = k * 64 + (r % 2) * 32, y = r * 32; g.fillStyle = hex(c, .82 + rng() * .3); g.fillRect(x + 3, y + 3, 58, 26); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x + 3, y + 3, 58, 5); } }, [1, 1]);
// ground types: texture, tiling (m), large-scale variation and rolling hills in the distance
const GROUNDS = {
  grass: { tex: TX.grass, tile: 5.5, vary: .3, hills: 9 }, sand: { tex: TX.sand, tile: 6, vary: .18, hills: 5 }, snow: { tex: TX.snow, tile: 7, vary: .12, hills: 11 },
  dirt: { tex: TX.dirt, tile: 3, vary: .2 }, road: { tex: TX.road, tile: 3, vary: .12 }, moon: { tex: TX.moon, tile: 9, vary: .25, hills: 7 },
  wood: { tex: TX.wood, tile: 4, vary: .08 }, darkwood: { tex: TX.wood, tile: 4, vary: .1, color: '#8a6a52' }, tile: { tex: TX.tile, tile: 3.2, vary: .06 },
};
function floor(g, kind, size = 120, o = {}) {
  const def = GROUNDS[kind] || { tex: TX.plaster, tile: 4, vary: .15, color: kind };
  const seg = size >= 100 ? 80 : 8, geo = new THREE.PlaneGeometry(size, size, seg, seg), p = geo.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), n = fbm(x * .045 + 31, y * .045 + 17, 3), v = 1 - def.vary / 2 + n * def.vary; col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v;
    if (def.hills && size >= 100) p.setZ(i, smooth(26, 80, Math.hypot(x, y)) * (1 + fbm(x * .022 + 3, y * .022 + 9, 3) * def.hills));
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  const t = def.tex().clone(); t.needsUpdate = true; t.repeat.set(size / def.tile, size / def.tile); t.anisotropy = 2;   // only the ground needs anisotropic filtering
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: def.color || '#ffffff', map: t, vertexColors: true, roughness: .95, ...o })); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; m.renderOrder = 1; g.add(m); return m;
}
// 3D grass tufts (one instanced draw call, swaying in the wind) — feet sink into real grass
function grassField(g, { n = 1500, x0 = -12, x1 = 12, z0 = 4.5, z1 = -15, avoid = [], color = '#57b947', h = .3 } = {}) {
  const pos = [], cols = [];
  for (let b = 0; b < 5; b++) { const a = b / 5 * Math.PI * 2 + .3, r = .05, bx = Math.cos(a) * r, bz = Math.sin(a) * r, hh = h * (.65 + (b % 3) * .22), lean = .12, tx = bx + Math.cos(a) * lean, tz = bz + Math.sin(a) * lean, w = .035;
    pos.push(bx - Math.sin(a) * w, 0, bz + Math.cos(a) * w, bx + Math.sin(a) * w, 0, bz - Math.cos(a) * w, tx, hh, tz); cols.push(.55, .55, .55, .55, .55, .55, 1.15, 1.15, 1.15); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill(0).flatMap(() => [0, 1, 0]), 3));
  const m = windGrass(new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
  const im = new THREE.InstancedMesh(geo, m, n); im.receiveShadow = true; im.castShadow = false; im.userData.live = true;
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), base = new THREE.Color(color), c = new THREE.Color(); let k = 0, tries = 0;
  while (k < n && tries++ < n * 6) { const x = lerp(x0, x1, rng()), z = lerp(z0, z1, rng()); if (avoid.some(([a, b, c2, d]) => x > a && x < b && z < c2 && z > d)) continue;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * 6.28); const sc = .7 + rng() * .8; s.set(sc, sc * (.8 + rng() * .5), sc); M.compose(new THREE.Vector3(x, 0, z), q, s); im.setMatrixAt(k, M);
    c.copy(base).offsetHSL((rng() - .5) * .05, (rng() - .5) * .1, (rng() - .5) * .12); im.setColorAt(k, c); k++; }
  im.count = k; g.add(im); return im;
}
// trees: round canopies of faceted leaf blobs (swaying) or layered pines
const leafMat = c => { const key = 'leaf' + c; if (!MATS.has(key)) MATS.set(key, windLeaf(new THREE.MeshStandardMaterial({ color: c, roughness: .85, flatShading: true, map: TX.leaf() }))); return MATS.get(key); };
const barkMat = () => mat('#ffffff', { map: TX.bark(), roughness: .9 });
function tree(g, x, z, s = 1, kind = 'round', colors = ['#3aa84a', '#4cba52', '#2f9a3e'], snowy = false) {
  const t = new THREE.Group();
  if (kind === 'pine') {
    t.add(at(cyl(.22, .32, 1.6, barkMat()), 0, .8, 0));
    for (let i = 0; i < 4; i++) { const r = 1.75 - i * .38, y = 1.5 + i * 1.05; const c = new THREE.Mesh(new THREE.ConeGeometry(r, 1.7, 9), leafMat(colors[i % 2 ? 1 : 0])); c.castShadow = c.receiveShadow = true; c.rotation.y = i * .7; t.add(at(c, 0, y, 0));
      if (snowy) { const sn = new THREE.Mesh(new THREE.ConeGeometry(r * .78, .75, 9), mat('#ffffff', { roughness: .8 })); sn.castShadow = true; t.add(at(sn, 0, y + .55, 0)); } }
  } else {
    t.add(at(cyl(.2, .34, 2.6, barkMat(), {}, 10), 0, 1.3, 0));
    for (const [a, l] of [[.9, 1.1], [-1.1, .9]]) { const b = cyl(.07, .12, l, barkMat(), {}, 6); b.rotation.z = a; t.add(at(b, Math.sin(-a) * l * .45, 2.1, 0)); }
    const nb = 7 + Math.floor(rng() * 4);
    for (let i = 0; i < nb; i++) { const a = rng() * 6.28, r = i === 0 ? 0 : .7 + rng() * .7, y = 3.2 + (i === 0 ? .3 : (rng() - .3) * 1.2);
      const bl = blob(i === 0 ? 1.45 : .85 + rng() * .55, leafMat(colors[i % colors.length])); bl.rotation.set(rng() * 3, rng() * 3, 0); bl.scale.y = .88; t.add(at(bl, Math.cos(a) * r, y, Math.sin(a) * r)); }
  }
  t.scale.setScalar(s); t.rotation.y = rng() * 6.28; g.add(at(t, x, 0, z)); return t;
}
function trees(g, n, colorA, colorB, spread = 40, near = -4, kind = 'mix', snowy = false) {
  for (let i = 0; i < n; i++) { const x = (rng() - .5) * spread, z = near - rng() * 30; if (Math.abs(x) < 3.2 && z > -9) continue;
    const k = kind === 'mix' ? (rng() < .3 ? 'pine' : 'round') : kind; tree(g, x, z, .75 + rng() * .65, k, k === 'pine' ? [hex(colorA, .8), hex(colorB, .75)] : [colorA, colorB, hex(colorA, 1.15)], snowy); }
}
const roundTree = (g, x, z, s = 1) => tree(g, x, z, s, 'round');
// fluffy clouds (each cloud merged into one mesh) drifting across the sky
function clouds(g, n = 8) { const arr = [], m = mat('#ffffff', { roughness: 1, emissive: '#ffffff', emissiveIntensity: .42 });
  for (let i = 0; i < n; i++) { const geos = [], k = 5 + Math.floor(rng() * 4), L = 5 + rng() * 6;
    for (let j = 0; j < k; j++) { const r = 1.6 + rng() * 1.8 * (1 - Math.abs(j / (k - 1) - .5)); const sg = new THREE.SphereGeometry(r, 14, 10); sg.scale(1, .78, .9); sg.translate((j / (k - 1) - .5) * L, rng() * .9, (rng() - .5) * 1.5); geos.push(sg); }
    const c = new THREE.Mesh(mergeGeometries(geos), m); c.userData = { x: (rng() - .5) * 140, y: 24 + rng() * 16, z: -60 - rng() * 50, s: .4 + rng() * .6 }; c.position.set(c.userData.x, c.userData.y, c.userData.z); g.add(c); arr.push(c); }
  return arr; }
function skyDome(g, top, bottom) { const t = tex(16, 512, (c) => { const gr = c.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, hex(top, .85)); gr.addColorStop(.3, top); gr.addColorStop(.5, hex(bottom, 1.04, .02)); gr.addColorStop(.56, bottom); gr.addColorStop(1, bottom); c.fillStyle = gr; c.fillRect(0, 0, 16, 512); });
  // only the part that can be seen: down to 20° below the horizon (the ground always hides the rest, which would cost pixels for nothing)
  const geo = new THREE.SphereGeometry(320, 32, 10, 0, Math.PI * 2, 0, Math.PI * .61), p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setY(i, 1 - Math.acos(clamp(p.getY(i) / 320, -1, 1)) / Math.PI);   // same gradient as the full sphere
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false, depthWrite: false })); m.renderOrder = 2; g.add(m); return m; }
const SUNT = memo(() => tex(256, 256, (c) => { const gr = c.createRadialGradient(128, 128, 0, 128, 128, 128); gr.addColorStop(0, 'rgba(255,255,250,1)'); gr.addColorStop(.16, 'rgba(255,250,220,1)'); gr.addColorStop(.22, 'rgba(255,236,180,.55)'); gr.addColorStop(.5, 'rgba(255,220,150,.16)'); gr.addColorStop(1, 'rgba(255,210,140,0)'); c.fillStyle = gr; c.fillRect(0, 0, 256, 256); }));
function sunDisc(g, x = 60, y = 75, z = -270, s = 95) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: SUNT(), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })); sp.scale.set(s, s, 1); g.add(at(sp, x, y, z)); return sp; }
// distant scenery for depth: rolling hills (their buried lower half is left out) and a far tree line
function hills(g, c = '#5aa04a', n = 9, far = 95) { const m = mat(c, { roughness: 1 });
  for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (i / (n - 1) - .5) * 2.6, r = far + rng() * 25, R = 22 + rng() * 22; const h = new THREE.Mesh(new THREE.SphereGeometry(R, 24, 7, 0, Math.PI * 2, 0, Math.PI * .58), m); h.scale.y = .22 + rng() * .14; h.receiveShadow = true; g.add(at(h, Math.cos(a) * r, -2, Math.sin(a) * r)); }
  const tm = [leafMat(hex(c, .78)), leafMat(hex(c, .68))]; for (let i = 0; i < 46; i++) { const a = -Math.PI / 2 + (rng() - .5) * 2.4, r = 52 + rng() * 22; const b = blob(1.6 + rng() * 1.6, tm[i % 2], {}, 0); b.scale.y = 1.2; g.add(at(b, Math.cos(a) * r, 1.4, Math.sin(a) * r)); }
}

function stars(g, n = 600, minY = 0.05) {
  const v = []; for (let i = 0; i < n; i++) { const p = new THREE.Vector3(rng() - 0.5, rng() * 0.9 + minY, -rng()).normalize().multiplyScalar(200); v.push(p.x, p.y, p.z); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: '#fff', size: 1.4, sizeAttenuation: false })));
}

// ---------- faces: big glossy eyes with coloured irises, lashes, cheeks; redrawn per frame (blinks, eye darts, lip sync) ----------
function drawFace(g, st, o) {
  const Wd = 512, Hd = 448; g.clearRect(0, 0, Wd, Hd);
  const e = st.expr, ink = '#1b1411';
  if (e === 'hidden') {
    g.fillStyle = '#07050d'; g.fillRect(0, 0, Wd, Hd);
    for (const [x, a] of [[190, .16], [322, -.16]]) { const gr = g.createRadialGradient(x, 206, 3, x, 206, 64); gr.addColorStop(0, 'rgba(255,244,150,1)'); gr.addColorStop(.3, 'rgba(255,214,60,.85)'); gr.addColorStop(1, 'rgba(255,190,40,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, 206, 64, 0, 7); g.fill();
      g.fillStyle = '#fffbe0'; g.beginPath(); g.ellipse(x, 206, 26, 15, a, 0, 7); g.fill(); }
    return;
  }
  const skin = o.skin || '#f2c9a0';
  const big = e === 'shock' || e === 'scared' || e === 'curious';
  const happy = e === 'happy' || e === 'grin' || e === 'love' || e === 'talk';
  const ex = [186, 326], ey = 206, rx = big ? 53 : 47, ry = big ? 65 : 58;
  const lid = Math.max(st.blink, e === 'sly' || e === 'sleepy' ? .45 : 0, e === 'determined' || e === 'angry' ? .27 : 0, e === 'sad' ? .2 : 0, e === 'neutral' ? .07 : 0);
  if (happy || e === 'embarrassed' || st.blush) for (const x of [112, 400]) { const gr = g.createRadialGradient(x, 300, 2, x, 300, 50); gr.addColorStop(0, 'rgba(255,92,120,.55)'); gr.addColorStop(1, 'rgba(255,92,120,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(x, 300, 54, 34, 0, 0, 7); g.fill(); }
  if (o.freckles) { g.fillStyle = 'rgba(150,80,40,.5)'; for (const [x, y] of [[104, 280], [122, 294], [96, 300], [408, 280], [390, 294], [416, 300]]) { g.beginPath(); g.arc(x, y, 4.5, 0, 7); g.fill(); } }
  const irisC = o.eyes || '#6b3f1f';
  for (let i = 0; i < 2; i++) {
    const x = ex[i], side = i ? 1 : -1;
    g.save(); g.beginPath(); g.ellipse(x, ey, rx, ry, 0, 0, 7); g.fillStyle = '#ffffff'; g.fill(); g.clip();
    const sh = g.createLinearGradient(0, ey - ry, 0, ey - ry * .25); sh.addColorStop(0, 'rgba(110,100,140,.38)'); sh.addColorStop(1, 'rgba(110,100,140,0)'); g.fillStyle = sh; g.fillRect(x - rx, ey - ry, rx * 2, ry);
    const ri = e === 'shock' ? rx * .43 : e === 'scared' ? rx * .5 : rx * .68;
    const px = x + st.lx * (rx - ri - 2) * .9, py = ey + 7 + st.ly * (ry - ri - 4) * .8;
    const ig = g.createRadialGradient(px, py - ri * .4, ri * .08, px, py, ri); ig.addColorStop(0, hex(irisC, 1.9, .1)); ig.addColorStop(.62, irisC); ig.addColorStop(1, hex(irisC, .5)); g.fillStyle = ig; g.beginPath(); g.arc(px, py, ri, 0, 7); g.fill();
    g.fillStyle = '#0f0b0b'; g.beginPath(); g.arc(px, py, ri * .5, 0, 7); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(px - ri * .34, py - ri * .36, ri * .33, 0, 7); g.fill(); g.beginPath(); g.arc(px + ri * .36, py + ri * .3, ri * .13, 0, 7); g.fill();
    if (happy && !big) { g.fillStyle = skin; g.beginPath(); g.ellipse(x, ey + ry * 1.2, rx * 1.35, ry * .64, 0, 0, 7); g.fill(); g.strokeStyle = ink; g.lineWidth = 5; g.beginPath(); g.ellipse(x, ey + ry * 1.2, rx * 1.35, ry * .64, 0, 3.75, 5.67); g.stroke(); }
    if (lid > .02) { const ly = ey - ry - 6 + (ry * 2 + 12) * lid; g.fillStyle = skin; g.fillRect(x - rx - 8, ey - ry - 8, rx * 2 + 16, ly - (ey - ry - 8)); g.strokeStyle = ink; g.lineWidth = 8; g.beginPath(); g.moveTo(x - rx - 6, ly); g.lineTo(x + rx + 6, ly); g.stroke(); }
    g.restore();
    g.strokeStyle = ink; g.lineWidth = 6; g.beginPath(); g.ellipse(x, ey, rx, ry, 0, 0, 7); g.stroke();
    if (lid < .9) { g.lineWidth = 11; g.lineCap = 'round'; g.beginPath(); g.ellipse(x, ey, rx, ry, 0, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
    if (o.lashes && lid < .6) { g.lineWidth = 7; g.lineCap = 'round'; for (const a0 of [.12, .42, .72]) { const a = side > 0 ? -a0 : Math.PI + a0, sx = x + Math.cos(a) * rx, sy = ey + Math.sin(a) * ry; g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + Math.cos(a) * 20, sy + Math.sin(a) * 20 - 6); g.stroke(); } }
  }
  const brow = (x1, y1, x2, y2) => { g.strokeStyle = o.brow || '#2a1d14'; g.lineWidth = 17; g.lineCap = 'round'; g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo((x1 + x2) / 2, Math.min(y1, y2) - 7, x2, y2); g.stroke(); };
  const by = ey - ry - 24;
  if (e === 'shock' || e === 'curious') { brow(138, by - 14, 228, by - 26); brow(284, by - 26, 374, by - 14); }
  else if (e === 'scared' || e === 'worried' || e === 'sad') { brow(138, by + 2, 222, by - 22); brow(290, by - 22, 374, by + 2); }
  else if (e === 'determined' || e === 'yell' || e === 'angry') { brow(138, by - 18, 226, by + 6); brow(286, by + 6, 374, by - 18); }
  else if (e === 'confused' || e === 'sly') { brow(138, by - 22, 226, by - 14); brow(286, by + 2, 374, by + 2); }
  else { brow(140, by - 4, 224, by - 14); brow(288, by - 14, 372, by - 4); }
  const mx = 256, my = 340, open = st.mouth;
  g.lineCap = 'round'; g.lineJoin = 'round';
  const oMouth = (w, h, teeth) => { g.fillStyle = '#4a0f16'; g.strokeStyle = ink; g.lineWidth = 8; g.beginPath(); g.ellipse(mx, my, w, h, 0, 0, 7); g.fill();
    g.save(); g.clip(); g.fillStyle = '#ff6f7d'; g.beginPath(); g.ellipse(mx, my + h * .75, w * .7, h * .5, 0, 0, 7); g.fill(); if (teeth) { g.fillStyle = '#fff'; g.fillRect(mx - w, my - h, w * 2, h * .38); } g.restore();
    g.beginPath(); g.ellipse(mx, my, w, h, 0, 0, 7); g.stroke(); };
  if (open > .05) oMouth(28 + open * 12, 10 + open * 28, open > .35);
  else if (e === 'shock') oMouth(27, 38, false);
  else if (e === 'yell') oMouth(44, 34, true);
  else if (e === 'curious') oMouth(14, 15, false);
  else if (e === 'scared' || e === 'worried') { g.strokeStyle = ink; g.lineWidth = 9; g.beginPath(); [[196, 346], [216, 332], [236, 346], [256, 332], [276, 346], [296, 332], [314, 344]].forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke(); }
  else if (e === 'sad' || e === 'angry') { g.strokeStyle = ink; g.lineWidth = 10; g.beginPath(); g.moveTo(212, 356); g.quadraticCurveTo(256, e === 'sad' ? 312 : 330, 300, 356); g.stroke(); }
  else if (e === 'confused' || e === 'neutral') { g.strokeStyle = ink; g.lineWidth = 9; g.beginPath(); g.moveTo(222, 344); g.quadraticCurveTo(256, e === 'neutral' ? 356 : 332, 294, 348); g.stroke(); }
  else if (e === 'sly') { g.strokeStyle = ink; g.lineWidth = 9; g.beginPath(); g.moveTo(212, 340); g.quadraticCurveTo(270, 362, 308, 324); g.stroke(); }
  else { g.fillStyle = '#4a0f16'; g.strokeStyle = ink; g.lineWidth = 8; g.beginPath(); g.moveTo(196, 322); g.quadraticCurveTo(256, 410, 316, 322); g.closePath(); g.fill();
    g.save(); g.clip(); g.fillStyle = '#fff'; g.fillRect(190, 318, 132, 17); g.fillStyle = '#ff6f7d'; g.beginPath(); g.ellipse(256, 380, 30, 17, 0, 0, 7); g.fill(); g.restore();
    g.beginPath(); g.moveTo(196, 322); g.quadraticCurveTo(256, 410, 316, 322); g.closePath(); g.stroke(); }
  if (st.tears) { g.fillStyle = 'rgba(90,180,255,.9)'; for (const x of [ex[0] + 12, ex[1] - 12]) { g.beginPath(); g.moveTo(x - 10, ey + ry - 4); g.quadraticCurveTo(x, ey + ry + 76, x + 10, ey + ry - 4); g.fill(); g.beginPath(); g.ellipse(x, ey + ry + 80, 12, 16, 0, 0, 7); g.fill(); } }
  if (e === 'scared' || e === 'worried' || st.sweat) { g.fillStyle = '#86d6ff'; g.strokeStyle = '#2a7bb8'; g.lineWidth = 5; g.beginPath(); g.moveTo(410, 92); g.quadraticCurveTo(440, 148, 422, 168); g.quadraticCurveTo(396, 178, 394, 150); g.quadraticCurveTo(396, 126, 410, 92); g.fill(); g.stroke(); g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.ellipse(404, 150, 5, 9, -.3, 0, 7); g.fill(); }
  if (o.glasses) { g.strokeStyle = '#1d1d1d'; g.lineWidth = 7; g.beginPath(); g.ellipse(ex[0], ey, rx + 12, ry + 9, 0, 0, 7); g.moveTo(ex[1] + rx + 12, ey); g.ellipse(ex[1], ey, rx + 12, ry + 9, 0, 0, 7); g.moveTo(ex[0] + rx + 12, ey - 8); g.lineTo(ex[1] - rx - 12, ey - 8); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.18)'; for (const x of ex) { g.beginPath(); g.ellipse(x - 14, ey - 18, 14, 26, .4, 0, 7); g.fill(); } }
  if (o.mustache) { g.fillStyle = o.brow || '#4a2a14'; g.beginPath(); g.ellipse(226, 306, 36, 14, .25, 0, 7); g.ellipse(286, 306, 36, 14, -.25, 0, 7); g.fill(); }
}

// ---------- characters: Roblox-style R15 block avatars (elbows, knees, hands, layered hair, printed clothes) ----------
const plastic = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: .42, clearcoat: .45, clearcoatRoughness: .32, ...o });
function roundedCylGeo(r, h, bevel = .14, seg = 40) {
  const pts = [new THREE.Vector2(0, -h / 2)];
  for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + (i / 8) * Math.PI / 2; pts.push(new THREE.Vector2(r - bevel + Math.cos(a) * bevel, -h / 2 + bevel + Math.sin(a) * bevel)); }
  for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI / 2; pts.push(new THREE.Vector2(r - bevel + Math.cos(a) * bevel, h / 2 - bevel + Math.sin(a) * bevel)); }
  pts.push(new THREE.Vector2(0, h / 2));
  return new THREE.LatheGeometry(pts, seg);
}
const HR = .64, HH = 1.1, HB = .27, HC = .62;   // head radius, height, edge rounding, skull centre (head-local)
const headR = y => { const ys = HH / 2 - HB, a = Math.abs(y); return a <= ys ? HR : HR - HB + Math.sqrt(Math.max(0, HB * HB - (a - ys) * (a - ys))); };
function faceGeo(y0, y1, arc = 2.0) { const pts = []; for (let i = 0; i <= 24; i++) { const y = lerp(y0, y1, i / 24); pts.push(new THREE.Vector2(headR(y) + .007, y)); } return new THREE.LatheGeometry(pts, 36, -arc / 2, arc); }
// hair: a shell that follows the head's shape down to a cut line (front hairline → sides → back), plus locks, spikes, tails
function hairProfile(d, off, flare = 0) { const R = HR, b = HB, top = HH / 2 + off, rb = b + off, LA = R - b, LB = Math.PI / 2 * rb, ys = HH / 2 - b;
  if (d <= LA) return [d, top, 0, 1]; d -= LA; if (d <= LB) { const a = Math.PI / 2 - d / rb; return [R - b + Math.cos(a) * rb, ys + Math.sin(a) * rb, Math.cos(a), Math.sin(a)]; }
  d -= LB; return [R + off + flare * d, ys - d, 1, 0]; }
const hairDist = (y, off) => { const b = HB, rb = b + off, ys = HH / 2 - b, LA = HR - b, LB = Math.PI / 2 * rb; return y >= ys ? LA + (Math.PI / 2 - Math.asin(clamp((y - ys) / rb, -1, 1))) * rb : LA + LB + (ys - y); };
function hairShell(cut, off = .055, flare = -.1) {
  const NP = 48, ND = 14, pos = [], uv = [], idx = [];
  for (let i = 0; i <= NP; i++) { const phi = i / NP * Math.PI * 2, dm = hairDist(cut(phi), off); for (let j = 0; j < ND; j++) { const [r, y] = hairProfile(dm * (j / (ND - 1)), off, flare); pos.push(Math.sin(phi) * r, y, Math.cos(phi) * r); uv.push(i / NP * 5, 1 - j / (ND - 1)); } }
  for (let i = 0; i < NP; i++) for (let j = 0; j < ND - 1; j++) { const a = i * ND + j, c = (i + 1) * ND + j; idx.push(a, a + 1, c, c, a + 1, c + 1); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  const n = geo.attributes.normal; for (let j = 0; j < ND; j++) { const a = j, c = NP * ND + j; const v = new THREE.Vector3(n.getX(a) + n.getX(c), n.getY(a) + n.getY(c), n.getZ(a) + n.getZ(c)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(c, v.x, v.y, v.z); }
  for (let i = 0; i <= NP; i++) n.setXYZ(i * ND, 0, 1, 0);
  return geo;
}
const HAIRT = memo(() => tex(256, 128, (g, w, h) => { g.fillStyle = '#d0d0d0'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 110; i++) { const x = rng() * w; g.strokeStyle = `rgba(30,22,22,${.1 + rng() * .2})`; g.lineWidth = 1 + rng() * 2.6; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + rng() * 10 - 5, h * .35, x + rng() * 10 - 5, h * .7, x + rng() * 12 - 6, h); g.stroke(); }
  const gr = g.createLinearGradient(0, h * .1, 0, h * .44); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.5, 'rgba(255,255,255,.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, h * .1, w, h * .34); }, [1, 1]));
function buildHair(o, hm, hairG, ch) {
  const hatOn = ['cap', 'beanie', 'tophat'].includes(o.hat);
  const style = o.hood ? 'hood' : hatOn ? 'under' : (o.hair || 'short');
  const off = .055, Y = HC, FR = .42;
  const add = (geo, x = 0, y = 0, z = 0, m = hm) => { const me = new THREE.Mesh(geo, m); me.castShadow = true; me.position.set(x, y, z); hairG.add(me); return me; };
  const cutf = (fr, side, backY) => phi => { const f = (1 - Math.cos(phi)) / 2; return f < .5 ? lerp(fr, side, Math.pow(f / .5, .75)) : lerp(side, backY, (f - .5) / .5); };
  const shell = (fr, side, backY, o2 = {}) => add(hairShell(cutf(fr, side, backY), o2.off ?? off, o2.flare ?? -.1), 0, Y, 0, o2.m || hm);
  const lockGeo = (len, w, th) => { const g = new THREE.ConeGeometry(w, len, 6, 1); g.rotateX(Math.PI); g.translate(0, -len / 2, 0); g.scale(1, 1, th); return g; };
  const lock = (phi, y, len, w, out = .1, sweep = 0, th = .55) => { const piv = new THREE.Group(), r = headR(y) + off * .6; piv.position.set(Math.sin(phi) * r, Y + y, Math.cos(phi) * r); piv.rotation.y = phi;
    const m = new THREE.Mesh(lockGeo(len, w, th), hm); m.castShadow = true; m.rotation.set(-out, 0, sweep); piv.add(m); hairG.add(piv); return piv; };
  const bangs = (n, len, spread, sweep = 0) => { for (let i = 0; i < n; i++) { const t = n === 1 ? 0 : i / (n - 1) - .5; lock(t * spread * 1.8, FR + .03, len * (1 - Math.abs(t) * .35) * (.9 + rng() * .25), .16, .1, sweep + t * .3); } };
  const spike = (phi, d, len, w, up = .7, backB = .3) => { const [r, y, nx, ny] = hairProfile(d, off); const dir = new THREE.Vector3(Math.sin(phi) * nx, ny + up, Math.cos(phi) * nx - backB).normalize();
    const g = new THREE.ConeGeometry(w, len, 6); g.translate(0, len / 2 - .06, 0); const m = new THREE.Mesh(g, hm); m.position.set(Math.sin(phi) * r, Y + y, Math.cos(phi) * r); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); m.castShadow = true; hairG.add(m); };
  const puffs = (n, r0, r1, dMax, back = 0) => { let k = 0; for (let i = 0; i < n * 4 && k < n; i++) { const phi = rng() * 6.28, d = Math.sqrt(rng()) * dMax, [r, y, nx, ny] = hairProfile(d, off), rr = lerp(r0, r1, rng()); if (Math.cos(phi) > .3 && y < FR + .08) continue; if (Math.abs(Math.sin(phi)) > .8 && y < .1) continue;
    const s2 = sph(rr, hm, {}, 12, 9); s2.position.set(Math.sin(phi) * (r - nx * rr * .45), Y + y - ny * rr * .45, Math.cos(phi) * (r - nx * rr * .45) - back); hairG.add(s2); k++; } };
  const tail = (x, y, z, rx, rz, len, w, ph) => { const piv = at(new THREE.Group(), x, Y + y, z); const pts = [[0, 0], [w * .6, -.04], [w, -len * .22], [w * 1.05, -len * .45], [w * .8, -len * .7], [w * .45, -len * .9], [0, -len]].map(([a, b]) => new THREE.Vector2(a, b));
    const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 14), hm); m.castShadow = true; piv.add(m); piv.add(at(cyl(w * .62, w * .62, .07, plastic(o.tie || o.hatColor || '#e11d48')), 0, -.02, 0)); piv.rotation.set(rx, 0, rz); hairG.add(piv); ch.dyn.push({ o: piv, rx, rz, a: .16, ph }); return piv; };
  const D = d => hairDist(d, off);
  switch (style) {
    case 'hood': shell(.5, -.5, -.72, { off: .11, flare: .05, m: plastic(o.hoodColor || o.shirt, { side: THREE.DoubleSide, roughness: .7, clearcoat: .1 }) }); break;
    case 'under': shell(FR, 0, -.22); bangs(5, .17, .58, .12); break;
    case 'short': shell(FR, .04, -.2); bangs(5, .17, .58, .15); break;
    case 'messy': shell(FR, .02, -.22); bangs(6, .21, .72, -.05); for (let i = 0; i < 8; i++) spike(rng() * 6.28, D(.5) * rng(), .3 + rng() * .14, .15, .9, .1); break;
    case 'spiky': shell(.46, .08, -.16); for (let i = 0; i < 13; i++) spike((i / 13) * 6.28 + rng() * .3, D(.42) * (.35 + rng() * .65), .38 + rng() * .16, .17, .55, .35); for (const p of [-.45, 0, .45]) spike(p, D(.45), .34, .15, .2, -.4); break;
    case 'fluffy': shell(FR, .02, -.2); puffs(14, .15, .21, D(.3)); bangs(6, .2, .7, .1); break;
    case 'curly': shell(FR, -.02, -.3, { off: .075 }); puffs(30, .13, .19, D(.05)); bangs(5, .15, .6); break;
    case 'long': shell(FR, -.38, -1.05, { flare: -.06 }); bangs(7, .2, .9, 0); for (const s of [-1, 1]) lock(s * 1.12, .33, .78, .18, .02, -s * .05, .5); break;
    case 'bob': shell(FR, -.44, -.5); bangs(7, .23, .88); break;
    case 'pony': shell(FR, .02, -.12); bangs(5, .19, .6, .22); tail(0, .26, -(HR + off) + .02, .55, 0, .95, .17, 0); break;
    case 'pigtails': shell(FR, -.06, -.2); bangs(6, .19, .72); for (const s of [-1, 1]) tail(s * (HR + off - .03), .1, -.08, .15, s * .38, .8, .15, s * 2); break;
    case 'bun': shell(FR, .02, -.15); bangs(5, .18, .6, -.1); { const b = sph(.31, hm, {}, 18, 14); b.scale.y = .9; hairG.add(at(b, 0, Y + HH / 2 + .1, -.2)); hairG.add(at(cyl(.2, .2, .07, plastic(o.tie || '#e11d48')), 0, Y + HH / 2 - .06, -.16)); } break;
    default: break;
  }
  // hats sit over the hair
  const hatM = plastic(o.hatColor || '#e11d48'), topY = Y + HH / 2 + off;
  if (o.hat === 'cap') { const c = new THREE.Mesh(new THREE.SphereGeometry(HR + .088, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2), hatM); c.scale.y = .62; c.castShadow = true; hairG.add(at(c, 0, Y + .27, 0));
    const br = box(.92, .07, .62, hatM, .03); br.rotation.x = .12; hairG.add(at(br, 0, Y + .29, .62)); hairG.add(at(sph(.07, hatM), 0, Y + .27 + .46, 0)); }
  if (o.hat === 'beanie') { const c = new THREE.Mesh(new THREE.SphereGeometry(HR + .095, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2), hatM); c.scale.y = .8; c.castShadow = true; hairG.add(at(c, 0, Y + .2, 0));
    hairG.add(at(cyl(HR + .11, HR + .11, .2, plastic(hex(o.hatColor || '#e11d48', .8)), {}, 32), 0, Y + .24, 0)); hairG.add(at(sph(.15, plastic('#ffffff', { roughness: .9 }), {}, 12, 10), 0, Y + .2 + .62, 0)); }
  if (o.hat === 'tophat') { hairG.add(at(cyl(.82, .82, .06, hatM), 0, topY - .04, 0)); hairG.add(at(cyl(.5, .52, .8, hatM), 0, topY + .38, 0)); hairG.add(at(cyl(.525, .525, .12, plastic('#e11d48')), 0, topY + .06, 0)); }
  if (o.hat === 'crown') { const cm = plastic('#ffc93c', { metalness: .65, roughness: .25, emissive: '#7a4a00', emissiveIntensity: .25 }); hairG.add(at(cyl(.5, .5, .24, cm, {}, 8), 0, topY + .06, 0));
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const s = new THREE.Mesh(new THREE.ConeGeometry(.09, .24, 4), cm); hairG.add(at(s, Math.sin(a) * .48, topY + .28, Math.cos(a) * .48)); }
    for (const a of [0, 2.1, 4.2]) hairG.add(at(sph(.06, plastic('#ff3b6b', { emissive: '#ff3b6b', emissiveIntensity: .4 }), {}, 10, 8), Math.sin(a) * .51, topY + .06, Math.cos(a) * .51)); }
  if (o.hat === 'headphones') { const hpM = plastic('#222'); const band = new THREE.Mesh(new THREE.TorusGeometry(HR + .1, .065, 8, 28, Math.PI), hpM); hairG.add(at(band, 0, Y + .02, 0));
    for (const x of [-(HR + .1), HR + .1]) { const c = cyl(.22, .22, .2, plastic(o.hatColor || '#3b82f6')); c.rotation.z = Math.PI / 2; hairG.add(at(c, x, Y, 0)); } }
}
// printed clothes: front/back of the torso get a texture (hoodie pocket, jersey number, stripes, collar...)
const GRAPHICS = ['star', 'heart', 'bolt', 'smile', 'planet', 'paw', 'num', 'none'];
function drawGraphic(g, kind, x, y, s, col, num) {
  g.fillStyle = col; g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 5;
  if (kind === 'star') { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? s * .42 : s; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); g.fill(); g.stroke(); }
  else if (kind === 'heart') { g.beginPath(); g.moveTo(x, y + s * .85); g.bezierCurveTo(x - s * 1.3, y - s * .1, x - s * .6, y - s * 1.05, x, y - s * .35); g.bezierCurveTo(x + s * .6, y - s * 1.05, x + s * 1.3, y - s * .1, x, y + s * .85); g.fill(); g.stroke(); }
  else if (kind === 'bolt') { g.beginPath(); [[.15, -1], [-.5, .1], [-.02, .1], [-.2, 1], [.55, -.2], [.06, -.2], [.3, -1]].forEach(([a, b], i) => i ? g.lineTo(x + a * s, y + b * s) : g.moveTo(x + a * s, y + b * s)); g.closePath(); g.fill(); g.stroke(); }
  else if (kind === 'smile') { g.fillStyle = '#ffd43b'; g.beginPath(); g.arc(x, y, s * .9, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#222'; g.beginPath(); g.arc(x - s * .3, y - s * .2, s * .12, 0, 7); g.arc(x + s * .3, y - s * .2, s * .12, 0, 7); g.fill(); g.strokeStyle = '#222'; g.lineWidth = 7; g.beginPath(); g.arc(x, y + s * .05, s * .45, .3, Math.PI - .3); g.stroke(); }
  else if (kind === 'planet') { g.beginPath(); g.arc(x, y, s * .62, 0, 7); g.fill(); g.strokeStyle = col; g.lineWidth = 9; g.beginPath(); g.ellipse(x, y, s * 1.05, s * .3, -.35, 0, 7); g.stroke(); }
  else if (kind === 'paw') { g.beginPath(); g.ellipse(x, y + s * .3, s * .48, s * .4, 0, 0, 7); g.fill(); for (const [a, b] of [[-.55, -.25], [-.2, -.6], [.2, -.6], [.55, -.25]]) { g.beginPath(); g.arc(x + a * s, y + b * s, s * .19, 0, 7); g.fill(); } }
  else if (kind === 'num') { g.font = `900 ${Math.round(s * 1.7)}px Arial Black, Arial`; g.textAlign = 'center'; g.lineWidth = 10; g.strokeStyle = 'rgba(0,0,0,.35)'; g.strokeText(num, x, y + s * .6); g.fillText(num, x, y + s * .6); }
}
function torsoMats(o, sideM) {
  const c = o.shirt, d = hex(c, .74), st = o.top || 'tee', gcol = o.logo || (new THREE.Color(c).getHSL({}).l > .6 ? '#1f2937' : '#ffffff');
  const draw = back => tex(256, 256, (g) => {
    g.fillStyle = c; g.fillRect(0, 0, 256, 256);
    if (st === 'stripes') { g.fillStyle = o.stripe || '#ffffff'; for (let y = 26; y < 256; y += 58) g.fillRect(0, y, 256, 24); }
    if (st === 'jacket' && !back) { g.fillStyle = o.inner || '#ffffff'; g.fillRect(88, 0, 80, 256); g.fillStyle = d; g.fillRect(84, 0, 8, 256); g.fillRect(164, 0, 8, 256); }
    if (st === 'jersey') { g.fillStyle = o.stripe || '#ffffff'; g.fillRect(0, 0, 22, 256); g.fillRect(234, 0, 22, 256); }
    g.fillStyle = d; g.fillRect(0, 238, 256, 18);
    if (!back) {
      if (st === 'hoodie') { g.fillStyle = d; g.beginPath(); g.roundRect(54, 150, 148, 74, 16); g.fill(); g.strokeStyle = hex(c, .55); g.lineWidth = 4; g.stroke();
        g.strokeStyle = '#f4f4f4'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(108, 6); g.lineTo(102, 74); g.moveTo(148, 6); g.lineTo(154, 74); g.stroke();
        g.fillStyle = '#d0d0d0'; g.fillRect(97, 72, 10, 14); g.fillRect(149, 72, 10, 14); g.strokeStyle = d; g.lineWidth = 14; g.beginPath(); g.arc(128, -8, 56, .15 * Math.PI, .85 * Math.PI); g.stroke();
        drawGraphic(g, o.graphic === 'none' ? 'star' : o.graphic, 128, 116, 24, gcol, o.num); }
      else if (st === 'jersey') { g.fillStyle = o.stripe || '#ffffff'; g.beginPath(); g.moveTo(80, 0); g.lineTo(128, 52); g.lineTo(176, 0); g.lineTo(160, 0); g.lineTo(128, 34); g.lineTo(96, 0); g.fill(); drawGraphic(g, 'num', 128, 130, 62, o.stripe || '#ffffff', o.num || '7'); }
      else if (st === 'collar') { g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(78, 0); g.lineTo(124, 40); g.lineTo(104, 58); g.closePath(); g.moveTo(178, 0); g.lineTo(132, 40); g.lineTo(152, 58); g.closePath(); g.fill();
        g.fillStyle = 'rgba(0,0,0,.15)'; g.fillRect(124, 30, 8, 226); g.fillStyle = '#f4f4f4'; for (const y of [80, 130, 180]) { g.beginPath(); g.arc(128, y, 6, 0, 7); g.fill(); }
        if (o.tie) { g.fillStyle = o.tie; g.beginPath(); g.moveTo(118, 34); g.lineTo(138, 34); g.lineTo(134, 48); g.lineTo(146, 150); g.lineTo(128, 170); g.lineTo(110, 150); g.lineTo(122, 48); g.closePath(); g.fill(); } }
      else { g.strokeStyle = o.trim || d; g.lineWidth = 15; g.beginPath(); g.arc(128, -6, 48, .14 * Math.PI, .86 * Math.PI); g.stroke();
        if (o.graphic && o.graphic !== 'none') drawGraphic(g, o.graphic, st === 'jacket' ? 128 : 128, 130, st === 'jacket' ? 26 : 46, st === 'jacket' ? hex(o.inner || '#fff', .5) : gcol, o.num); }
    } else { if (st === 'hoodie') { g.fillStyle = d; g.beginPath(); g.ellipse(128, 0, 96, 70, 0, 0, Math.PI); g.fill(); } if (st === 'jersey') drawGraphic(g, 'num', 128, 120, 66, o.stripe || '#ffffff', o.num || '7'); }
  });
  const front = plastic('#ffffff', { map: draw(false) }), backM = plastic('#ffffff', { map: draw(true) });
  return [sideM, sideM, sideM, sideM, front, backM];
}
const BLOBT = memo(() => tex(128, 128, (c) => { const gr = c.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(0,0,0,.75)'); gr.addColorStop(.55, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(0, 0, 128, 128); }));
let CHN = 0;
function makeChar(o) {
  o.brow = o.brow || hex(o.hairColor || '#4a2f1d', .55);
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const LS = o.adult ? 1.3 : 1, TS = o.adult ? 1.18 : 1, HS = o.adult ? .94 : 1;
  const skinM = plastic(o.skin), shirtM = plastic(o.shirt), pantsM = plastic(o.pants), shoeM = plastic(o.shoes || '#f5f5f5'), soleM = plastic('#f6f6f6', { roughness: .6, clearcoat: .1 });
  const pbox = (w, h, d, m, r = .08) => { const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, r), m); b.castShadow = b.receiveShadow = true; return b; };
  const hips = at(new THREE.Group(), 0, LS, 0); body.add(hips);
  hips.add(at(pbox(1.02, .34, .54, o.skirt ? plastic(o.skirt) : pantsM, .08), 0, .15, 0));
  if (!o.skirt) { hips.add(at(pbox(1.045, .085, .565, plastic(o.belt || '#2b2b2b'), .03), 0, .29, 0)); hips.add(at(pbox(.16, .1, .04, plastic('#d9d9d9', { metalness: .6 }), .02), 0, .29, .285)); }
  else { const sk = new THREE.Mesh(new THREE.CylinderGeometry(.57, .76, .5, 12, 1, true), plastic(o.skirt, { side: THREE.DoubleSide })); sk.castShadow = true; hips.add(at(sk, 0, -.08, 0)); }
  const leg = x => {
    const p = at(new THREE.Group(), x, 0, 0); hips.add(p);
    p.add(at(pbox(.5, .54 * LS, .52, pantsM, .09), 0, -.25 * LS, 0));
    const knee = at(new THREE.Group(), 0, -.5 * LS, 0); p.add(knee);
    knee.add(at(pbox(.48, .42 * LS, .5, o.shorts || o.skirt ? plastic(o.legs || o.skin) : pantsM, .08), 0, -.2 * LS, 0));
    if (o.shorts) knee.add(at(pbox(.52, .12, .54, pantsM, .05), 0, .02, 0));
    if (o.socks) knee.add(at(pbox(.5, .12, .52, plastic(o.socks), .04), 0, -.36 * LS, 0));
    const foot = at(new THREE.Group(), 0, -.42 * LS, .07); knee.add(foot);
    foot.add(at(pbox(.52, .18, .66, shoeM, .08), 0, 0, 0)); foot.add(at(pbox(.5, .1, .2, soleM, .05), 0, -.02, .25)); foot.add(at(pbox(.55, .06, .7, soleM, .03), 0, -.075, 0));
    p.userData.knee = knee; p.userData.foot = foot; return p;
  };
  const legL = leg(-.255), legR = leg(.255);
  const chest = at(new THREE.Group(), 0, .3, 0); hips.add(chest);
  const TH = .8 * TS;
  const torso = new THREE.Mesh(new RoundedBoxGeometry(1.1, TH, .58, 2, .1), torsoMats(o, shirtM)); torso.castShadow = torso.receiveShadow = true; chest.add(at(torso, 0, TH / 2 - .02, 0));
  if (o.backpack) { const bm = plastic(o.backpackColor || '#3b82f6'), bd = plastic(hex(o.backpackColor || '#3b82f6', .7)); const bp = at(new THREE.Group(), 0, TH * .48, -.29); chest.add(bp);
    bp.add(at(pbox(.8, .84, .34, bm, .14), 0, 0, -.17)); bp.add(at(pbox(.62, .36, .14, bd, .07), 0, -.18, -.36)); bp.add(at(pbox(.82, .2, .36, bd, .08), 0, .34, -.17));
    for (const x of [-.32, .32]) { chest.add(at(pbox(.12, TH * .9, .05, bd, .02), x, TH * .52, .3)); } }
  const lowerArmM = o.sleeves === 'long' ? shirtM : skinM;
  const arm = (x) => {
    const p = at(new THREE.Group(), x, TH - .06, 0); chest.add(p);
    p.add(at(pbox(.44, .54 * TS, .46, shirtM, .1), 0, -.22 * TS, 0));
    const elbow = at(new THREE.Group(), 0, -.5 * TS, 0); p.add(elbow);
    elbow.add(at(pbox(.42, .38 * TS, .44, lowerArmM, .09), 0, -.17 * TS, 0));
    if (o.sleeves === 'long') elbow.add(at(pbox(.44, .08, .46, plastic(hex(o.shirt, .78)), .03), 0, -.34 * TS, 0));
    else p.add(at(pbox(.46, .08, .48, plastic(hex(o.shirt, .8)), .03), 0, -.47 * TS, 0));
    const hand = at(new THREE.Group(), 0, -.36 * TS - .12, 0); elbow.add(hand);
    hand.add(at(pbox(.4, .28, .42, skinM, .12), 0, -.02, 0));
    p.userData.elbow = elbow; p.userData.hand = hand; return p;
  };
  const armL = arm(-.775), armR = arm(.775);
  const head = at(new THREE.Group(), 0, TH + .02, 0); chest.add(head);
  head.add(at(cyl(.24, .26, .16, skinM), 0, .04, 0));
  const skull = new THREE.Mesh(roundedCylGeo(HR, HH, HB), skinM); skull.castShadow = true; head.add(at(skull, 0, HC, 0));
  const fc = document.createElement('canvas'); fc.width = 512; fc.height = 448;
  const ft = new THREE.CanvasTexture(fc); ft.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.Mesh(faceGeo(-.43, .47), new THREE.MeshStandardMaterial({ map: ft, transparent: true, roughness: .45, emissive: '#fff', emissiveMap: ft, emissiveIntensity: 0 }));
  head.add(at(face, 0, HC, 0));
  const hairG = new THREE.Group(); head.add(hairG);
  const hm = plastic(o.hairColor || '#4a2f1d', { map: HAIRT(), roughness: .5, clearcoat: .3, side: THREE.DoubleSide });
  const ch = { root, body, hips, chest, legL, legR, armL, armR, head, face, hairG, o, LS, HS, seed: ++CHN * 1.618, dyn: [], st: { expr: 'neutral', lx: 0, ly: 0, blink: 0, mouth: 0, sweat: false, blush: false }, key: '' };
  buildHair(o, hm, hairG, ch);
  const hold = at(new THREE.Group(), 0, -.12, .2); armR.userData.hand.add(hold); ch.hold = hold;
  const emote = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false })); emote.scale.set(.95, .95, 1);
  emote.position.set(.9, LS + .3 + TH + .02 + (HC + HH / 2) * HS + .5, 0); emote.visible = false; root.add(emote); ch.emote = emote;
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.9), new THREE.MeshBasicMaterial({ map: BLOBT(), transparent: true, depthWrite: false, opacity: .5 })); shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = 1; scene.add(shadow); ch.shadow = shadow;
  ch.setFace = e => { ch.st.expr = e; face.material.emissiveIntensity = e === 'hidden' ? 1.5 : 0; };
  ch.redraw = () => { const s = ch.st; const k = `${s.expr}|${s.lx.toFixed(2)}|${s.ly.toFixed(2)}|${s.blink.toFixed(2)}|${s.mouth.toFixed(2)}|${s.sweat}|${s.blush}|${s.tears}`; if (k === ch.key) return; ch.key = k; drawFace(fc.getContext('2d'), s, o); ft.needsUpdate = true; };
  ch.setFace('neutral'); if (o.scale) root.scale.setScalar(o.scale); scene.add(root); return ch;
}
function pose(ch, p = {}) {
  const { x = 0, z = 0, y = 0, yaw = 0, aL = 0, aR = 0, aLz = 0, aRz = 0, lL = 0, lR = 0, hp = 0, hy = 0, hr = 0, lean = 0, face, sq = 1, hs = 1, look, tw = 0 } = p;
  const T = NOW + ch.seed * 3.7, idle = p.idle !== undefined ? 1 : .55, sh = Math.sin(T * .9) * idle;
  ch.root.position.set(x, y, z); ch.root.rotation.y = yaw + Math.sin(T * .6) * .025 * idle;
  ch.body.rotation.set(lean * .3, 0, 0); ch.body.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
  ch.hips.rotation.set(0, -tw * .45, sh * .03); ch.hips.position.x = sh * .03;
  ch.chest.rotation.set(lean * .7 + Math.sin(T * 2.3) * .01 * idle, tw, -sh * .04);
  const br = Math.sin(T * 2.6) * .013 * idle; ch.chest.scale.set(1 + br * .6, 1 + br, 1 + br * .6);
  const arm = (A, ax, az, e, side) => { const hang = Math.abs(ax) < .45 && Math.abs(az) < .45;
    A.rotation.set(ax + (hang ? Math.sin(T * 1.3 + side) * .04 * idle : 0), 0, az + (hang ? side * (.07 + Math.sin(T * .9) * .02 * idle) : 0));
    A.userData.elbow.rotation.x = -(e ?? (ax < -2.2 ? .32 : ax < -.9 ? .16 : .22 + (hang ? Math.sin(T * 1.1 + side) * .05 * idle : 0))); };
  arm(ch.armL, aL, aLz, p.eL, -1); arm(ch.armR, aR, aRz, p.eR, 1);
  const drop = -Math.min(0, y), cr = drop > .01 ? Math.acos(clamp(1 - drop / ch.LS, -1, 1)) : 0;
  const legSet = (L, a, k, side) => { L.rotation.set(a - cr, 0, side * .015); const kk = k ?? (Math.max(0, a) * .8 + .04 + cr * 2); L.userData.knee.rotation.x = kk; L.userData.foot.rotation.x = -(a - cr + kk) * (p.wk !== undefined ? .4 : 1); };
  legSet(ch.legL, lL, p.kL, -1); legSet(ch.legR, lR, p.kR, 1);
  ch.head.rotation.set(hp + Math.sin(T * 1.05) * .024 * idle, hy - tw * .75 + Math.sin(T * .7) * .04 * idle, hr + Math.sin(T * .83 + 1) * .024 * idle);
  ch.head.scale.setScalar(hs * ch.HS);
  if (face) ch.setFace(face); if (look) { ch.st.lx = look[0]; ch.st.ly = look[1]; }
  for (const d of ch.dyn) { const bob = p.wk !== undefined ? Math.sin(p.wk * 2) * d.a : 0; d.o.rotation.x = d.rx + bob + Math.sin(T * 1.7 + d.ph) * d.a * .3 + lean * .4; d.o.rotation.z = d.rz + Math.sin(T * 1.25 + d.ph) * d.a * .35; }
  ch.root.visible = true;
}
// life: blinking, smooth eye darts, lip sync and hand gestures while talking
const WORDS = SB.words || [];
function speaking(T) { for (const [s, e] of WORDS) { if (T >= s && T <= e) { const k = (T - s) / Math.max(.08, e - s); return Math.sin(k * Math.PI) * (.6 + .4 * Math.abs(Math.sin(T * 23))); } if (s > T) break; } return 0; }
function talkEnv(T) { let best = 9; for (const [s, e] of WORDS) { if (T >= s && T <= e) return 1; best = Math.min(best, T < s ? s - T : T - e); if (s > T + 1) break; } return 1 - smooth(.15, .55, best); }
function gesture(ch, T) {
  const k = talkEnv(T); if (k <= .01) return; const s = ch.seed, b1 = Math.sin(T * 3.3 + s) * .5 + .5, b2 = Math.sin(T * 2.2 + s * 2) * .5 + .5;
  const R = ch.armR, L = ch.armL;
  if (Math.abs(R.rotation.x) < .75 && !ch.hold.children.length) { R.rotation.x -= (.35 + .35 * b1) * k; R.userData.elbow.rotation.x -= (.6 + .45 * b1) * k; R.rotation.z += .1 * k; }
  if (Math.abs(L.rotation.x) < .75) { L.rotation.x -= (.12 + .3 * b2) * k; L.userData.elbow.rotation.x -= (.35 + .4 * b2) * k; L.rotation.z -= .06 * k; }
  ch.head.rotation.x += Math.sin(T * 6.1 + s) * .035 * k; ch.head.rotation.z += Math.sin(T * 2.7 + s) * .035 * k; ch.chest.rotation.y += Math.sin(T * 1.9 + s) * .05 * k;
}
function life(ch, T, talking, seed = 0) {
  const s = ch.st; const ph = (T + seed * 1.7) % 3.4; s.blink = ph < .13 ? Math.sin(ph / .13 * Math.PI) : 0;
  if (s.expr !== 'shock' && !ch.lockLook) { const u = (T + seed) / 1.25, n = Math.floor(u), k = smooth(0, .14, u - n); const P = m => [Math.sin(m * 12.9898 + seed) * .45, Math.sin(m * 78.233 + seed) * .25]; const a = P(n), b = P(n - 1); s.lx = lerp(b[0], a[0], k); s.ly = lerp(b[1], a[1], k); }
  s.mouth = talking ? speaking(T) : 0;
  if (talking) gesture(ch, T);
  ch.redraw();
}
// walk / run cycle: hips swing, knees bend on the passing leg, elbows bend (a lot when running), body bobs and twists
const walk = (t, sp = 9, a = .6) => { const p = t * sp, s = Math.sin(p), c = Math.cos(p), run = sp >= 12;
  return { lL: s * a, lR: -s * a, kL: Math.max(0, -c) * a * (run ? 1.9 : 1.3) + Math.max(0, s) * a * .3, kR: Math.max(0, c) * a * (run ? 1.9 : 1.3) + Math.max(0, -s) * a * .3,
    aL: -s * a * (run ? 1.05 : .8), aR: s * a * (run ? 1.05 : .8), eL: (run ? 1.3 : .32) + Math.max(0, s) * .35, eR: (run ? 1.3 : .32) + Math.max(0, -s) * .35,
    y: (1 - Math.abs(s)) * (run ? .17 : .075), tw: s * (run ? .17 : .1), wk: p, idle: t }; };
const breathe = t => ({ idle: t });
const talkFace = (t, base = 'happy') => base;
// emote bubbles above heads: "!" "?" "♥" "!!"
const emoteTex = {}; function emoteFor(sym) { if (!emoteTex[sym]) emoteTex[sym] = tex(256, 256, (c) => { c.fillStyle = '#fff'; c.strokeStyle = '#151515'; c.lineWidth = 14; c.beginPath(); c.arc(128, 116, 92, 0, 7); c.fill(); c.stroke(); c.beginPath(); c.moveTo(80, 190); c.lineTo(60, 244); c.lineTo(118, 204); c.fill(); c.font = '900 130px Arial Black, Arial'; c.textAlign = 'center'; c.fillStyle = sym === '?' ? '#2563eb' : '#e11d48'; c.fillText(sym, 128, 162); }); return emoteTex[sym]; }
function showEmote(ch, sym, t) { ch.emote.visible = true; ch.emote.material.map = emoteFor(sym); ch.emote.material.needsUpdate = true; const k = back(clamp(t / .25)), w = 1 + Math.sin(t * 9) * .04 * (t < 1 ? 1 : 0); ch.emote.scale.set(.95 * k * w, .95 * k * w, 1); }


// =====================================================================================
// Places. Each set is built only if the storyboard visits it, with its own random stream (so the cast looks the same in
// every part of a series). Static parts are merged per material (bake); living details are returned and animated in animateSet.
// =====================================================================================
const sets = {}, SETDEF = {};
function defSet(name, light, build) { SETDEF[name] = { light, build }; }
function buildSet(name) {
  if (sets[name]) return sets[name];
  const def = SETDEF[name], save = _s; let h = 7; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 1000003;
  _s = 1 + Math.floor(hash2(h, SB.seed || 1) * 2147483645);
  const g = new THREE.Group(); g.visible = false; scene.add(g);
  const res = def.build(g) || {};
  res.waters = []; g.traverse(o => { if (o.isMesh && o.material && o.material.userData && o.material.userData.flow !== undefined) res.waters.push(o); });
  if (def.light.day) { const [x, y, z, s] = res.sunAt || [34, 46, -250, 85]; res.sunSpr = sunDisc(g, x, y, z, s); }
  bake(g, Object.values(res));
  _s = save; return (sets[name] = { g, light: def.light, ...res });
}
const NIGHT = (o = {}) => ({ sky: '#141a3a', fog: ['#141a3a', 16, 70], hemi: '#aab6ff', ground: '#2a2a3a', hi: 1.0, sun: '#c8d4ff', si: 1.1, sp: [-6, 14, 6], dark: true, ...o });
const DAYOUT = { sky: '#7ec8ff', fog: ['#d4eeff', 40, 150], hemi: '#ffffff', ground: '#6a9a50', hi: 1.15, sun: '#fff1d0', si: 2.6, sp: [8, 14, 7], day: true, dark: true, rim: '#fff4dc', ri: 1.8 };
const DAYIN = { sky: '#e9dcc8', hemi: '#fff8ee', ground: '#a08060', hi: 1.3, sun: '#fff0d8', si: 1.9, sp: [5, 12, 9], rim: '#ffe6c4', ri: 1.4 };

// ---------- set kit ----------
const once = (() => { const M = {}; return (k, f) => M[k] || (M[k] = f()); })();
// texture coordinates in metres, so one brick/board/plank pattern keeps its size on walls of any size
function worldUV(geo, tile = 1) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const [u, v] = ay >= ax && ay >= az ? [p.getX(i), p.getZ(i)] : ax >= az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)];
    uv[i * 2] = u / tile; uv[i * 2 + 1] = v / tile;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return geo;
}
const tmat = (t, c = '#ffffff', o = {}) => mat(c, { map: t, ...o });
// set pieces use a lighter rounded box (one bevel step: ~100 triangles instead of ~300)
function box1(w, h, d, c, r = .04, o) { const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 1, Math.max(.001, Math.min(r, w / 2.1, h / 2.1, d / 2.1))), typeof c === 'object' ? c : mat(c, o)); m.castShadow = m.receiveShadow = true; return m; }
function tbox(w, h, d, t, tile = 2, c = '#ffffff', r = .03, o = {}) { const b = box1(w, h, d, tmat(t, c, o), r); worldUV(b.geometry, tile); return b; }
function plane(w, h, m) { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); p.receiveShadow = true; return p; }
const ball = (r, c, o) => sph(r, c, o, 10, 8);
const basic = (t, o = {}) => new THREE.MeshBasicMaterial({ map: t, ...o });
const glowMat = (c, k = 1.3) => mat(c, { emissive: c, emissiveIntensity: k, roughness: .4 });
const metal = (c = '#9aa3ad') => mat(c, { metalness: .65, roughness: .35 });
const BOOKC = ['#c0392b', '#2e86c1', '#27ae60', '#f39c12', '#8e44ad', '#d35400', '#16a085', '#e84393', '#34495e', '#b8860b'];
const FLOWERC = ['#ff4d6d', '#ffd23f', '#ffffff', '#b15cff', '#ff8a1f', '#ff7ac8', '#3bb0ff'];
const writeText = (g, s, x, y, font, fill, stroke, lw = 0, align = 'center') => { g.font = font; g.textAlign = align; g.textBaseline = 'middle'; if (stroke) { g.lineWidth = lw; g.strokeStyle = stroke; g.lineJoin = 'round'; g.strokeText(s, x, y); } g.fillStyle = fill; g.fillText(s, x, y); };

// textures used by the places
const ST = {
  shingle: c => once('sh' + c, () => tex(256, 256, (g, w, h) => { g.fillStyle = hex(c, .45); g.fillRect(0, 0, w, h);   // roof tiles: rows run along the ridge
    for (let r = 0; r < 8; r++) for (let k = -1; k < 5; k++) { const x = r * 32, y = k * 64 + (r % 2) * 32; g.fillStyle = hex(c, .82 + rng() * .32); g.beginPath(); g.roundRect(x, y + 1, 40, 62, [12, 0, 0, 12]); g.fill();
      g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x, y + 1, 5, 62); g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(x + 6, y + 4, 3, 56); } }, [1, 1])),
  siding: c => once('sd' + c, () => sidingTex(c)),
  brick: c => once('bk' + c, () => brickTex(c)),
  stone: () => once('stone', () => tex(256, 256, (g, w, h) => { g.fillStyle = '#8d8478'; g.fillRect(0, 0, w, h); for (let r = 0; r < 6; r++) { let x = -rng() * 40; while (x < w) { const L = 34 + rng() * 40, y = r * 43; g.fillStyle = hex('#b9b0a2', .85 + rng() * .3); g.beginPath(); g.roundRect(x + 3, y + 3, L - 6, 37, 9); g.fill(); g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(x + 7, y + 6, L - 16, 6); x += L; } } }, [1, 1])),
  louver: c => once('lv' + c, () => tex(64, 128, (g, w, h) => { g.fillStyle = c; g.fillRect(0, 0, w, h); for (let y = 10; y < h - 6; y += 9) { g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(6, y + 5, w - 12, 3); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(6, y, w - 12, 2); } g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 5; g.strokeRect(3, 3, w - 6, h - 6); })),
  glass: () => once('glass', () => tex(128, 128, (g, w, h) => { const gr = g.createLinearGradient(0, 0, w * .4, h); gr.addColorStop(0, '#d8f0ff'); gr.addColorStop(.45, '#7fb6e0'); gr.addColorStop(1, '#3d6e9e'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.moveTo(w * .15, h); g.lineTo(w * .45, 0); g.lineTo(w * .62, 0); g.lineTo(w * .32, h); g.fill(); g.fillStyle = 'rgba(255,255,255,.3)'; g.beginPath(); g.moveTo(w * .5, h); g.lineTo(w * .8, 0); g.lineTo(w * .86, 0); g.lineTo(w * .56, h); g.fill(); })),
  view: () => once('view', () => tex(256, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#5aa8f0'); gr.addColorStop(.6, '#cfeaff'); g.fillStyle = gr; g.fillRect(0, 0, w, h);   // what is seen through a window
    g.fillStyle = 'rgba(255,255,255,.95)'; for (const [x, y, s] of [[60, 50, 1], [190, 80, .8]]) for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(x + (k - 1.5) * 22 * s, y + (k % 2 ? -8 : 4) * s, 20 * s, 0, 7); g.fill(); }
    g.fillStyle = '#7cc46a'; g.beginPath(); g.moveTo(0, 180); g.quadraticCurveTo(80, 140, 150, 175); g.quadraticCurveTo(210, 150, 256, 170); g.lineTo(256, 256); g.lineTo(0, 256); g.fill();
    for (let i = 0; i < 7; i++) { const x = 15 + i * 38 + rng() * 10, y = 175 + rng() * 20, r = 18 + rng() * 12; g.fillStyle = '#6b4a2a'; g.fillRect(x - 3, y, 6, 30); g.fillStyle = pick(['#3f9e45', '#4cb050', '#2f8a3c']); g.beginPath(); g.arc(x, y - r * .6, r, 0, 7); g.fill(); }
    g.fillStyle = '#5cae4a'; g.fillRect(0, 225, w, 31); })),
  cork: () => once('cork', () => paint(128, 128, (u, v, x, y) => { const n = fbm(u * 12, v * 12, 3, 12), k = hash2(x, y) > .8 ? .82 : 1; return [196 * k + n * 30, 140 * k + n * 22, 86 * k + n * 14].map(Math.round); }, null, [1, 1])),
  lino: () => once('lino', () => paint(256, 256, (u, v, x, y) => { const t = (Math.floor(u * 4) + Math.floor(v * 4)) % 2, b = t ? [232, 224, 206] : [214, 206, 190], s = hash2(x, y); let c = s > .97 ? mix3(b, [150, 140, 125], .6) : s < .03 ? mix3(b, [255, 255, 255], .6) : b; if (x % 64 < 2 || y % 64 < 2) c = [178, 170, 156]; return c; }, null, [1, 1])),
  marble: () => once('marble', () => paint(256, 256, (u, v, x, y) => { const n = fbm(u * 4, v * 4, 5, 4), vein = Math.abs(Math.sin((u * 3 + v * 2 + n * 2.6) * Math.PI)); const k = 232 + n * 18 - Math.pow(1 - vein, 9) * 70; const t = (Math.floor(u * 2) + Math.floor(v * 2)) % 2; return [k - t * 14, k - t * 10, k + 4 - t * 4].map(q => clamp(Math.round(q), 0, 255)); }, (g, w, h) => { g.strokeStyle = 'rgba(120,110,100,.45)'; g.lineWidth = 2; g.strokeRect(0, 0, w, h); g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke(); }, [1, 1])),
  ceiling: () => once('ceil', () => tex(128, 128, (g, w, h) => { g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, w, h); for (let i = 0; i < 260; i++) { g.fillStyle = 'rgba(150,140,120,.25)'; g.fillRect(rng() * w, rng() * h, 1.5, 1.5); } g.strokeStyle = '#c9c3b6'; g.lineWidth = 4; g.strokeRect(0, 0, w, h); }, [1, 1])),
  wallpaper: (a, b) => once('wp' + a + b, () => tex(128, 128, (g, w, h) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = b; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 10, h);
    g.fillStyle = 'rgba(255,255,255,.55)'; for (let y = 16; y < h; y += 32) for (let x = 21; x < w; x += 32) { g.beginPath(); g.arc(x, y + (x % 64 ? 16 : 0), 3.4, 0, 7); g.fill(); } }, [1, 1])),
  panel: c => once('pn' + c, () => tex(128, 128, (g, w, h) => { g.fillStyle = c; g.fillRect(0, 0, w, h); g.strokeStyle = hex(c, .78); g.lineWidth = 5; g.strokeRect(14, 14, w - 28, h - 28); g.strokeStyle = hex(c, 1.12, .04); g.lineWidth = 2; g.strokeRect(19, 19, w - 38, h - 38); }, [1, 1])),
  rug: (a, b, c) => once('rug' + a + b + c, () => tex(256, 256, (g, w, h) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.strokeStyle = b; g.lineWidth = 14; g.strokeRect(14, 14, w - 28, h - 28); g.strokeStyle = c; g.lineWidth = 5; g.strokeRect(34, 34, w - 68, h - 68);
    g.fillStyle = b; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const x = 68 + i * 40, y = 68 + j * 40; g.beginPath(); g.moveTo(x, y - 13); g.lineTo(x + 13, y); g.lineTo(x, y + 13); g.lineTo(x - 13, y); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,.07)'; for (let i = 0; i < 500; i++) g.fillRect(rng() * w, rng() * h, 2, 2); })),
  water: () => once('water', () => paint(256, 256, (u, v) => { const n = fbm(u * 6, v * 3, 4, 6), r = Math.pow(Math.abs(Math.sin((v * 12 + n * 3) * Math.PI)), 14); const k = n * .5 + r * .9; return [150 + k * 105, 205 + k * 50, 230 + k * 25].map(q => clamp(Math.round(q), 0, 255)); }, null, [1, 1])),
  spines: k => once('sp' + k, () => tex(512, 256, (g, w, h) => { g.fillStyle = '#24160c'; g.fillRect(0, 0, w, h); let x = 2;
    while (x < w - 8) { const bw = Math.min(w - 2 - x, 12 + rng() * 22), bh = h * (.66 + rng() * .32), c = pick(BOOKC), lean = rng() < .07; if (lean) { x += 4; continue; }
      g.fillStyle = c; g.fillRect(x, h - bh, bw - 2, bh); g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(x + 2, h - bh, 3, bh); g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x + bw - 6, h - bh, 3, bh);
      if (rng() < .65) { g.fillStyle = 'rgba(255,214,90,.9)'; g.fillRect(x + 1, h - bh + 12, bw - 4, 4); g.fillRect(x + 1, h - 22, bw - 4, 4); } if (rng() < .3) { g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(x + bw / 2 - 3, h - bh * .62, 4, bh * .3); } x += bw; } })),
};
// a chalk-drawn hopscotch, posters and signs (Spanish, like the videos)
const POSTER = {
  abc: () => once('pabc', () => tex(512, 128, (g, w, h) => { g.fillStyle = '#fff8e6'; g.fillRect(0, 0, w, h); const L = 'ABCDEFGH'; for (let i = 0; i < 8; i++) { g.fillStyle = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316'][i]; g.beginPath(); g.roundRect(8 + i * 63, 12, 56, 104, 10); g.fill(); writeText(g, L[i] + L[i].toLowerCase(), 36 + i * 63, 66, '900 34px Arial Black, Arial', '#fff'); } })),
  map: () => once('pmap', () => tex(256, 160, (g, w, h) => { g.fillStyle = '#7cc8f0'; g.fillRect(0, 0, w, h); g.fillStyle = '#7ad36a'; for (const [x, y, rx, ry] of [[50, 50, 30, 22], [70, 105, 16, 30], [130, 45, 22, 18], [140, 95, 18, 28], [200, 60, 34, 22], [215, 120, 16, 10]]) { g.beginPath(); g.ellipse(x, y, rx, ry, .4, 0, 7); g.fill(); } g.strokeStyle = '#8a5a2b'; g.lineWidth = 8; g.strokeRect(0, 0, w, h); })),
  planets: () => once('ppl', () => tex(256, 160, (g, w, h) => { g.fillStyle = '#1b1f4a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { g.fillStyle = '#fff'; g.fillRect(rng() * w, rng() * h, 2, 2); } g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(0, 80, 46, 0, 7); g.fill(); [['#c2b280', 6], ['#e8a33c', 9], ['#3b82f6', 10], ['#e45b2b', 8], ['#d9a066', 18], ['#e8d090', 15]].forEach(([c, r], i) => { g.fillStyle = c; g.beginPath(); g.arc(62 + i * 33, 80 + (i % 2 ? -12 : 12), r, 0, 7); g.fill(); }); writeText(g, 'PLANETAS', 128, 20, '900 20px Arial Black, Arial', '#fff'); })),
  numbers: () => once('pnum', () => tex(256, 160, (g, w, h) => { g.fillStyle = '#fff3c4'; g.fillRect(0, 0, w, h); for (let i = 0; i < 10; i++) writeText(g, String(i + 1), 26 + (i % 5) * 51, 50 + Math.floor(i / 5) * 62, '900 44px Arial Black, Arial', ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6'][i % 5]); })),
  drawing: k => once('pdr' + k, () => tex(128, 128, (g, w, h) => { g.fillStyle = '#fffdf5'; g.fillRect(0, 0, w, h); g.lineWidth = 6; g.lineCap = 'round';
    if (k % 3 === 0) { g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(98, 28, 16, 0, 7); g.fill(); g.fillStyle = '#e4572e'; g.fillRect(28, 66, 52, 40); g.beginPath(); g.moveTo(22, 68); g.lineTo(54, 40); g.lineTo(86, 68); g.fill(); g.fillStyle = '#3b82f6'; g.fillRect(46, 84, 14, 22); }
    else if (k % 3 === 1) { g.strokeStyle = '#3aa84a'; g.beginPath(); g.moveTo(64, 120); g.lineTo(64, 60); g.stroke(); g.fillStyle = '#ff4d8d'; for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28; g.beginPath(); g.arc(64 + Math.cos(a) * 18, 48 + Math.sin(a) * 18, 12, 0, 7); g.fill(); } g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(64, 48, 11, 0, 7); g.fill(); }
    else { g.fillStyle = '#ffcc99'; g.beginPath(); g.arc(64, 54, 30, 0, 7); g.fill(); g.fillStyle = '#222'; g.beginPath(); g.arc(53, 48, 4, 0, 7); g.arc(75, 48, 4, 0, 7); g.fill(); g.strokeStyle = '#222'; g.lineWidth = 4; g.beginPath(); g.arc(64, 58, 13, .3, 2.84); g.stroke(); g.strokeStyle = '#3b82f6'; g.lineWidth = 6; g.beginPath(); g.moveTo(64, 86); g.lineTo(64, 120); g.moveTo(40, 100); g.lineTo(88, 100); g.stroke(); } })),
  sign: (txt, bg = '#2e7d32', fg = '#ffffff', w = 512, h = 128) => once('sg' + txt + bg, () => tex(w, h, (g) => { g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, w, h, 18); g.fill(); g.strokeStyle = fg; g.lineWidth = 8; g.beginPath(); g.roundRect(10, 10, w - 20, h - 20, 12); g.stroke(); writeText(g, txt, w / 2, h / 2 + 2, `900 ${Math.round(h * .46)}px Arial Black, Arial`, fg); })),
  hop: () => once('hop', () => tex(256, 512, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.92)'; g.lineWidth = 7; g.lineJoin = 'round'; const cells = [[1, 0], [1, 1], [0, 2], [2, 2], [1, 3], [0, 4], [2, 4], [1, 5]];
    cells.forEach(([c, r], i) => { const x = c === 1 ? 88 : c === 0 ? 40 : 136, y = h - 20 - (r + 1) * 76; g.strokeRect(x, y, 80, 76); writeText(g, String(i + 1), x + 40, y + 40, '900 40px Arial Black, Arial', ['#ffe066', '#ff8fab', '#8fd3ff', '#b9fbc0'][i % 4]); }); })),
  chalk: () => once('chalk', () => tex(1024, 512, (g, w, h) => { g.fillStyle = '#25543f'; g.fillRect(0, 0, w, h); for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(255,255,255,${rng() * .05})`; g.fillRect(rng() * w, rng() * h, 3, 2); }
    g.fillStyle = 'rgba(255,255,255,.12)'; for (let i = 0; i < 5; i++) { g.beginPath(); g.ellipse(200 + rng() * 600, 100 + rng() * 300, 120, 40, rng(), 0, 7); g.fill(); }
    const ch = (s, x, y, size, c = '#f4f4f4') => { g.save(); g.globalAlpha = .92; writeText(g, s, x, y, `700 ${size}px "Comic Sans MS", "Chalkboard", Arial`, c); g.restore(); };
    ch('¡Hola, clase!', 300, 90, 76); ch('A  B  C', 250, 210, 70, '#ffe08a'); ch('1 + 1 = 2', 260, 320, 70); ch('2 + 3 = 5', 260, 420, 62, '#ffb3c7');
    g.strokeStyle = '#ffe08a'; g.lineWidth = 7; g.beginPath(); g.arc(780, 150, 56, 0, 7); g.stroke(); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.28; g.beginPath(); g.moveTo(780 + Math.cos(a) * 72, 150 + Math.sin(a) * 72); g.lineTo(780 + Math.cos(a) * 98, 150 + Math.sin(a) * 98); g.stroke(); }
    g.strokeStyle = '#9fe3a0'; g.beginPath(); g.moveTo(640, 470); g.lineTo(700, 330); g.lineTo(760, 470); g.moveTo(820, 470); g.lineTo(880, 340); g.lineTo(940, 470); g.stroke(); g.strokeStyle = '#8fd3ff'; g.beginPath(); g.moveTo(600, 480); g.lineTo(980, 480); g.stroke();
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, h - 10, w, 10); })),
  clock: () => once('clk', () => tex(256, 256, (g, w, h) => { g.fillStyle = '#fffdf6'; g.beginPath(); g.arc(128, 128, 124, 0, 7); g.fill(); g.strokeStyle = '#222'; g.lineWidth = 10; g.beginPath(); g.arc(128, 128, 118, 0, 7); g.stroke();
    for (let i = 1; i <= 12; i++) { const a = i / 12 * 6.283 - 1.5708; writeText(g, String(i), 128 + Math.cos(a) * 92, 130 + Math.sin(a) * 92, '900 30px Arial Black, Arial', '#222'); } for (let i = 0; i < 60; i++) { const a = i / 60 * 6.283; g.fillStyle = '#555'; g.fillRect(128 + Math.cos(a) * 108 - 1.5, 128 + Math.sin(a) * 108 - 1.5, 3, 3); } })),
};

// ---------- nature details ----------
function flower(g, x, z, c = pick(FLOWERC), h = .5) {
  const f = new THREE.Group(); f.add(at(cyl(.025, .03, h, '#2f8f3a', {}, 5), 0, h / 2, 0));
  const lf = sph(.1, '#3aa84a', {}, 6, 4); lf.scale.set(1, .25, .45); f.add(at(lf, .08, h * .42, 0));
  for (let i = 0; i < 5; i++) { const a = i / 5 * 6.28, p = sph(.08, c, {}, 6, 4); p.scale.set(1, .42, 1); f.add(at(p, Math.cos(a) * .095, h, Math.sin(a) * .095)); }
  f.add(at(sph(.055, c === '#ffd23f' ? '#8a4b1a' : '#ffd23f', {}, 6, 4), 0, h + .025, 0));
  f.rotation.set((rng() - .5) * .3, rng() * 6, (rng() - .5) * .3); g.add(at(f, x, 0, z)); return f;
}
function tulip(g, x, z, c = pick(['#ff4d6d', '#ffd23f', '#ff8a1f', '#ff7ac8', '#ffffff']), h = .55) {
  const f = new THREE.Group(); f.add(at(cyl(.025, .03, h, '#2f8f3a', {}, 5), 0, h / 2, 0));
  const cup = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [.07, .02], [.1, .1], [.09, .2], [.06, .22]].map(([a, b]) => new THREE.Vector2(a, b)), 7), mat(c)); cup.castShadow = true; f.add(at(cup, 0, h - .04, 0));
  for (const s of [-1, 1]) { const lf = sph(.13, '#3aa84a', {}, 6, 4); lf.scale.set(.25, 1, .5); lf.rotation.z = s * .4; f.add(at(lf, s * .06, .16, 0)); }
  f.rotation.set((rng() - .5) * .2, rng() * 6, (rng() - .5) * .2); g.add(at(f, x, 0, z)); return f;
}
function flowerBed(g, x, z, w = 3, d = 1, border = '#b8b0a4') {
  g.add(at(tbox(w, .2, d, TX.dirt(), 1.5, '#8a6a4a', .05), x, .08, z));
  for (let i = 0; i < Math.ceil(w / .5); i++) for (const sz of [-1, 1]) { const s = box1(.42, .22, .2, mat(border, { roughness: .9 }), .06); g.add(at(s, x - w / 2 + .25 + i * .5, .11, z + sz * (d / 2 + .08))); }
  const n = Math.round(w * d * 7); for (let i = 0; i < n; i++) (rng() < .5 ? flower : tulip)(g, x - w / 2 + .2 + rng() * (w - .4), z - d / 2 + .15 + rng() * (d - .3), undefined, .38 + rng() * .25);
}
function bush(g, x, z, s = 1, c = '#3f9e45', blooms = rng() < .45) {
  const b = new THREE.Group(), m = [leafMat(c), leafMat(hex(c, 1.15)), leafMat(hex(c, .85))], n = 3 + Math.floor(rng() * 3);
  for (let i = 0; i < n; i++) { const r = .45 + rng() * .3, bl = blob(r, m[i % 3], {}, 1); bl.rotation.set(rng() * 3, rng() * 3, 0); bl.scale.y = .85; b.add(at(bl, (i - (n - 1) / 2) * .42 + (rng() - .5) * .2, r * .8 + rng() * .15, (rng() - .5) * .4)); }
  if (blooms) { const bc = pick(['#ff7ac8', '#ffffff', '#ffd23f', '#ff4d6d']); for (let i = 0; i < 9; i++) { const a = rng() * 6.28; b.add(at(ball(.07, bc), Math.cos(a) * (.3 + rng() * .5), .55 + rng() * .45, Math.sin(a) * .35 + .12)); } }
  b.scale.setScalar(s); b.rotation.y = rng() * 6; g.add(at(b, x, 0, z)); return b;
}
function hedge(g, x, z, w, h = 1.1, d = .9, c = '#3c9a44') { const m = box1(w, h, d, leafMat(c), .3); g.add(at(m, x, h / 2, z)); for (let i = 0; i < w * 2; i++) { const bl = blob(.32 + rng() * .15, leafMat(hex(c, .9 + rng() * .25)), {}, 1); g.add(at(bl, x - w / 2 + .3 + rng() * (w - .6), h - .05 + rng() * .1, z + (rng() - .5) * (d - .3))); } }
function rock(g, x, z, s = 1, c = '#8a8f99') { const r = blob(s * (.4 + rng() * .3), mat(c, { flatShading: true, roughness: .9 }), {}, 0); r.scale.set(1 + rng() * .5, .55 + rng() * .35, 1 + rng() * .4); r.rotation.y = rng() * 6; g.add(at(r, x, s * .12, z)); return r; }
function stones(g, pts, c = '#c8bfb2') { for (const [x, z] of pts) { const s = cyl(.4 + rng() * .1, .44 + rng() * .1, .07, mat(c, { roughness: .9 }), {}, 9); s.scale.z = .75 + rng() * .2; s.rotation.y = rng() * 3; g.add(at(s, x + (rng() - .5) * .15, .02, z)); } }
function mushroom(g, x, z, s = 1, c = '#e53935') { const m = new THREE.Group(); m.add(at(cyl(.08, .11, .3, '#f6ecd8', {}, 8), 0, .15, 0)); const cap = sph(.2, c, {}, 12, 8); cap.scale.y = .62; m.add(at(cap, 0, .3, 0));
  for (let i = 0; i < 5; i++) { const a = i * 1.26 + rng(), d = ball(.035, '#ffffff'); m.add(at(d, Math.cos(a) * .12, .38, Math.sin(a) * .12)); } m.scale.setScalar(s); g.add(at(m, x, 0, z)); return m; }
function stump(g, x, z, r = .55, h = .5) { const s = new THREE.Group(); s.add(at(cyl(r, r * 1.15, h, barkMat(), {}, 12), 0, h / 2, 0)); s.add(at(cyl(r * .96, r * .96, .03, '#d9b98a', {}, 12), 0, h + .005, 0)); s.add(at(cyl(r * .55, r * .55, .035, '#c9a274', {}, 12), 0, h + .01, 0));
  for (let i = 0; i < 3; i++) { const a = i * 2.1, rt = cyl(.07, .14, .5, barkMat(), {}, 5); rt.rotation.z = 1.2; rt.rotation.y = a; s.add(at(rt, Math.cos(a) * r, .08, Math.sin(a) * r)); } g.add(at(s, x, 0, z)); return s; }
function log(g, x, z, l = 2.6, r = .32, yaw = 0) { const L = new THREE.Group(); const b = cyl(r, r, l, barkMat(), {}, 10); b.rotation.z = Math.PI / 2; L.add(at(b, 0, r, 0)); for (const s of [-1, 1]) { const e = cyl(r * .94, r * .94, .02, '#d9b98a', {}, 10); e.rotation.z = Math.PI / 2; L.add(at(e, s * l / 2, r, 0)); } L.rotation.y = yaw; g.add(at(L, x, 0, z)); return L; }

// ---------- built things ----------
function picket(g, z, x0, x1, gap = null, c = '#ffffff', h = 1.3) {
  const m = mat(c, { roughness: .6 }), tipG = new THREE.ConeGeometry(.155, .22, 4); tipG.rotateY(Math.PI / 4); tipG.scale(1, 1, .36);
  for (let x = x0; x <= x1 + 1e-6; x += .42) { if (gap && x > gap[0] - .05 && x < gap[1] + .05) continue; g.add(at(box1(.22, h, .08, m, .03), x, h / 2, z)); const tip = new THREE.Mesh(tipG, m); tip.castShadow = true; g.add(at(tip, x, h + .11, z)); }
  for (const [a, b] of gap ? [[x0, gap[0]], [gap[1], x1]] : [[x0, x1]]) { if (b - a < .3) continue; for (const y of [.35, h - .32]) g.add(at(box1(b - a, .12, .06, m, .02), (a + b) / 2, y, z - .07)); }
  if (gap) for (const x of gap) { g.add(at(box1(.3, h + .45, .3, m, .04), x, (h + .45) / 2, z)); g.add(at(box1(.42, .1, .42, m, .03), x, h + .5, z)); g.add(at(ball(.12, m), x, h + .62, z)); }
}
function railFence(g, z, x0, x1, c = '#a0764a', gap = null) { const m = tmat(TX.wood(), c);
  for (let x = x0; x <= x1 + 1e-6; x += 2.2) { if (gap && x > gap[0] && x < gap[1]) continue; g.add(at(box1(.24, 1.3, .24, m, .05), x, .65, z)); }
  for (const [a, b] of gap ? [[x0, gap[0]], [gap[1], x1]] : [[x0, x1]]) for (const y of [.45, 1.0]) g.add(at(box1(b - a, .16, .1, m, .03), (a + b) / 2, y, z + .14)); }
function lampPost(g, x, z, c = '#2f3540', lit = false) { const l = new THREE.Group(), m = mat(c, { metalness: .5, roughness: .4 });
  l.add(at(cyl(.22, .3, .4, m, {}, 8), 0, .2, 0)); l.add(at(cyl(.07, .1, 3.6, m, {}, 8), 0, 2.1, 0)); l.add(at(cyl(.14, .14, .14, m, {}, 8), 0, 3.95, 0));
  l.add(at(cyl(.24, .16, .5, glowMat('#fff2c0', lit ? 1.6 : .55), {}, 6), 0, 4.28, 0)); l.add(at(new THREE.Mesh(new THREE.ConeGeometry(.36, .3, 6), m), 0, 4.68, 0)); l.add(at(ball(.06, m), 0, 4.86, 0)); g.add(at(l, x, 0, z)); return l; }
function bench(g, x, z, yaw = 0, c = '#b45309') { const b = new THREE.Group(), wm = tmat(TX.wood(), c), im = mat('#2f3540', { metalness: .5, roughness: .4 });
  for (let i = 0; i < 3; i++) b.add(at(box1(2.3, .07, .17, wm, .02), 0, .58, -.2 + i * .19));
  for (let i = 0; i < 2; i++) { const s = box1(2.3, .16, .06, wm, .02); s.rotation.x = -.18; b.add(at(s, 0, .9 + i * .24, -.36 - i * .04)); }
  for (const sx of [-1, 1]) { b.add(at(box1(.08, .58, .5, im, .02), sx * 1.0, .29, 0)); const bk = box1(.08, .7, .07, im, .02); bk.rotation.x = -.18; b.add(at(bk, sx * 1.0, .98, -.38)); b.add(at(box1(.08, .06, .5, im, .02), sx * 1.0, .78, -.05)); }
  b.rotation.y = yaw; g.add(at(b, x, 0, z)); return b; }
function trashBin(g, x, z, c = '#2e7d32') { const t = new THREE.Group(); t.add(at(cyl(.36, .32, 1.0, c, {}, 12), 0, .5, 0)); t.add(at(cyl(.4, .4, .1, hex(c, .8), {}, 12), 0, 1.04, 0)); t.add(at(new THREE.Mesh(new THREE.TorusGeometry(.38, .03, 6, 16), mat(hex(c, .7))), 0, .82, 0));
  const lb = plane(.4, .4, tmat(once('recy', () => tex(64, 64, (g) => { g.fillStyle = '#fff'; g.beginPath(); g.arc(32, 32, 30, 0, 7); g.fill(); writeText(g, '♻', 32, 34, '900 46px Arial', '#2e7d32'); })))); t.add(at(lb, 0, .55, .365)); g.add(at(t, x, 0, z)); return t; }
function mailbox(g, x, z, c = '#2563eb', yaw = 0) { const m = new THREE.Group(); m.add(at(tbox(.14, 1.3, .14, TX.wood(), 1, '#8a5a2b', .03), 0, .65, 0));
  const bx = new THREE.Group(); bx.add(at(box1(.5, .34, .8, c, .05), 0, 0, 0)); const top = new THREE.Mesh(new THREE.CylinderGeometry(.25, .25, .8, 14, 1, false, 0, Math.PI), mat(c)); top.rotation.set(Math.PI / 2, 0, Math.PI / 2); top.castShadow = true; bx.add(at(top, 0, .17, 0));
  bx.add(at(box1(.04, .45, .1, '#e53935', .015), .27, .2, -.15)); bx.add(at(box1(.04, .12, .22, '#e53935', .015), .27, .42, -.06)); m.add(at(bx, 0, 1.45, 0)); m.rotation.y = yaw; g.add(at(m, x, 0, z)); return m; }
function sign(g, x, z, txt, bg = '#c98b4f', fg = '#3a1f0a', yaw = 0, w = 1.6) { const s = new THREE.Group(); for (const sx of [-1, 1]) s.add(at(tbox(.12, 1.7, .12, TX.wood(), 1, '#7a4a22', .03), sx * w * .38, .85, 0));
  s.add(at(box1(w, .7, .08, mat(bg), .03), 0, 1.45, 0)); s.add(at(plane(w - .1, .62, tmat(POSTER.sign(txt, bg, fg))), 0, 1.45, .045)); s.rotation.y = yaw; g.add(at(s, x, 0, z)); return s; }
// a window seen from outside: frame, glass with sky reflections, cross bars, sill, optional shutters and flower box
function outWindow(g, x, y, z, w = 1.6, h = 1.8, o = {}) {
  const trim = mat(o.trim || '#ffffff', { roughness: .5 });
  g.add(at(box1(w + .34, h + .34, .16, trim, .04), x, y, z)); g.add(at(box1(w, h, .05, '#24323f', .01), x, y, z + .06));
  const gl = new THREE.Mesh(new THREE.PlaneGeometry(w - .06, h - .06), mat('#ffffff', { map: ST.glass(), roughness: .1, metalness: .1, emissive: '#bfe3ff', emissiveIntensity: .18 })); g.add(at(gl, x, y, z + .1));
  g.add(at(box1(.08, h, .05, trim, .01), x, y, z + .12)); g.add(at(box1(w, .08, .05, trim, .01), x, y, z + .12));
  g.add(at(box1(w + .55, .12, .32, trim, .03), x, y - h / 2 - .18, z + .14));
  if (o.shutter) for (const s of [-1, 1]) { const sh = box1(w * .46, h + .12, .08, mat('#ffffff', { map: ST.louver(o.shutter) }), .02); g.add(at(sh, x + s * (w / 2 + w * .23 + .22), y, z + .1)); }
  if (o.box) { g.add(at(box1(w + .3, .34, .38, o.box, .05), x, y - h / 2 - .48, z + .3)); for (let i = 0; i < 7; i++) { const c = pick(FLOWERC), fx = x - w / 2 + i * (w / 6); g.add(at(ball(.13, leafMat('#3f9e45')), fx, y - h / 2 - .26, z + .32)); g.add(at(ball(.075, c), fx + .04, y - h / 2 - .16, z + .4)); } }
  return gl;
}
// two-storey toy house facing +z: siding, shingled gable roof, porch, chimney with smoke
function house(g, x, z, o = {}) {
  const { w = 10, d = 7, FH = 4.3, wall = '#f6e7c8', trim = '#ffffff', roof = '#c0392b', door = '#2f6fbf', shutter = '#2f6fbf', rotY = 0, smoke = true } = o;
  const h = new THREE.Group(), tm = mat(trim, { roughness: .5 }), H = FH * 2, RH = 3.4, th = Math.atan2(RH, w / 2);
  h.add(at(tbox(w, H, d, ST.siding(wall), 2.6), 0, H / 2 + .45, 0));
  h.add(at(tbox(w + .3, .5, d + .3, ST.stone(), 1.6), 0, .25, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) h.add(at(box1(.28, H, .28, tm, .04), sx * w / 2, H / 2 + .45, sz * d / 2));
  h.add(at(box1(w + .12, .22, d + .12, tm, .04), 0, FH + .45, 0)); h.add(at(box1(w + .4, .26, d + .4, tm, .05), 0, H + .5, 0));
  const tri = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, RH)]);
  const gg = new THREE.ExtrudeGeometry(tri, { depth: d, bevelEnabled: false }); gg.translate(0, 0, -d / 2); worldUV(gg, 2.6); const gm = new THREE.Mesh(gg, tmat(ST.siding(hex(wall, 1.04)))); gm.castShadow = gm.receiveShadow = true; h.add(at(gm, 0, H + .6, 0));
  const L = Math.hypot(w / 2, RH) + 1.0, rm = tmat(ST.shingle(roof), '#ffffff', { roughness: .8 });
  for (const s of [-1, 1]) { const sl = tbox(L, .32, d + 1.0, ST.shingle(roof), 2.0, '#ffffff', .05, { roughness: .8 });
    const cx = -w / 4 - Math.sin(th) * .16 - Math.cos(th) * .5, cy = RH / 2 + Math.cos(th) * .16 - Math.sin(th) * .5;
    sl.rotation.set(0, s < 0 ? 0 : Math.PI, th); h.add(at(sl, s < 0 ? cx : -cx, H + .6 + cy, 0)); }
  h.add(at(box1(.45, .4, d + 1.1, hex(roof, .7), .1), 0, H + .62 + RH + .1, 0));
  // round attic window in the gable
  const aw = new THREE.Mesh(new THREE.CircleGeometry(.62, 24), mat('#ffffff', { map: ST.glass(), roughness: .1, emissive: '#bfe3ff', emissiveIntensity: .18 })); h.add(at(aw, 0, H + 1.85, d / 2 + .02));
  const ar = new THREE.Mesh(new THREE.TorusGeometry(.66, .1, 8, 28), tm); ar.castShadow = true; h.add(at(ar, 0, H + 1.85, d / 2 + .05)); h.add(at(box1(.07, 1.24, .05, tm, .01), 0, H + 1.85, d / 2 + .07)); h.add(at(box1(1.24, .07, .05, tm, .01), 0, H + 1.85, d / 2 + .07));
  // door + porch
  const dx = -w * .24, fz = d / 2;
  h.add(at(box1(2.3, 4.15, .2, tm, .04), dx, 2.5, fz + .02)); h.add(at(tbox(1.8, 3.8, .12, ST.panel(door), 1.9, '#ffffff', .03), dx, 2.38, fz + .1));
  h.add(at(ball(.09, mat('#ffd23f', { metalness: .7, roughness: .25 })), dx + .62, 2.3, fz + .2)); h.add(at(box1(1.2, .5, .05, '#ffffff', .01), dx, 3.85, fz + .17));
  for (let i = 0; i < 2; i++) h.add(at(tbox(3.4 - i * .5, .24, 1.6 - i * .5, ST.stone(), 1.2), dx, .12 + i * .24, fz + .8 - i * .25));
  for (const s of [-1, 1]) h.add(at(cyl(.1, .12, 4.3, tm, {}, 8), dx + s * 1.5, 2.6, fz + 1.35));
  const pr = box1(3.6, .22, 1.9, rm, .04); pr.rotation.x = .22; h.add(at(pr, dx, 4.95, fz + .9)); h.add(at(box1(3.4, .3, .2, tm, .04), dx, 4.72, fz + 1.4));
  h.add(at(cyl(.12, .1, .3, glowMat('#fff2c0', .9), {}, 6), dx + 1.3, 3.9, fz + .25));
  h.add(at(box1(1.6, .03, .7, '#9a6a3a', .01), dx, .5, fz + 1.2));
  // windows
  const windows = [outWindow(h, w * .1 + .4, 2.45, fz, 1.7, 1.9, { shutter, box: '#8a5a3a' }), outWindow(h, w * .33 + .2, 2.45, fz, 1.7, 1.9, { shutter, box: '#8a5a3a' })];
  for (const wx of [-w * .3, 0, w * .3]) windows.push(outWindow(h, wx, FH + 2.6, fz, 1.5, 1.7, { shutter }));
  // chimney
  const cx = w * .26; h.add(at(tbox(1.1, 3.6, 1.1, ST.brick('#b5523b'), 1.6), cx, H + RH * .55 + .9, -d * .15)); h.add(at(box1(1.35, .25, 1.35, '#6b6b6b', .04), cx, H + RH * .55 + 2.8, -d * .15));
  h.position.set(x, 0, z); h.rotation.y = rotY; g.add(h);
  const puffs = []; if (smoke) { h.updateMatrixWorld(true); const top = new THREE.Vector3(cx, H + RH * .55 + 3.0, -d * .15).applyMatrix4(h.matrixWorld);
    for (let i = 0; i < 7; i++) { const p = new THREE.Mesh(new THREE.IcosahedronGeometry(.45, 1), new THREE.MeshStandardMaterial({ color: '#f4f4f4', transparent: true, roughness: 1, depthWrite: false })); p.userData = { o: top.clone(), k: i / 7 }; g.add(p); puffs.push(p); } }
  return { h, windows, puffs };
}
// small pets that breathe, look around and wag
function pet(g, x, z, yaw = 0, kind = 'dog', c = '#c8894a') {
  const p = new THREE.Group(), m = mat(c, { roughness: .7 }), dk = mat(hex(c, .6), { roughness: .7 }), eye = mat('#141414', { roughness: .2 }), cat = kind === 'cat', S = cat ? .8 : 1;
  const body = new THREE.Group(); p.add(body);
  body.add(at(box1(.95 * S, .5 * S, .52 * S, m, .16), 0, cat ? .26 : .62, 0));
  const head = at(new THREE.Group(), .55 * S, cat ? .5 : .95, 0); body.add(head);
  head.add(at(box1(.5 * S, .44 * S, .46 * S, m, .14), 0, 0, 0)); head.add(at(box1(.24 * S, .2 * S, .3 * S, cat ? m : mat('#f2d5b0'), .07), .3 * S, -.08 * S, 0)); head.add(at(ball(.05 * S, eye), .43 * S, -.02 * S, 0));
  for (const s of [-1, 1]) { head.add(at(ball(.045 * S, eye), .25 * S, .06 * S, s * .13 * S));
    if (cat) { const e = new THREE.Mesh(new THREE.ConeGeometry(.1, .2, 4), m); e.castShadow = true; head.add(at(e, -.02, .27, s * .14)); }
    else { const e = box1(.12, .3, .2, dk, .05); e.rotation.x = s * .2; head.add(at(e, -.12, .05, s * .27)); } }
  if (!cat) for (const [lx, lz] of [[-.32, -.16], [-.32, .16], [.32, -.16], [.32, .16]]) body.add(at(box1(.16, .42, .16, m, .05), lx, .22, lz));
  else for (const [lx, lz] of [[-.25, -.16], [.25, -.16]]) { const pw = box1(.3, .1, .14, m, .04); body.add(at(pw, lx + .2, .06, lz)); }
  if (!cat) body.add(at(box1(.14, .54, .56, '#e53935', .04), .32, .82, 0));
  const tail = at(new THREE.Group(), -.45 * S, cat ? .3 : .78, 0); body.add(tail); const tl = box1(.09, .09, cat ? .7 : .42, cat ? m : dk, .04); tail.add(at(tl, -.05, .1, cat ? -.3 : 0)); tail.rotation.z = cat ? .2 : .9;
  p.traverse(o => { if (o.isMesh) o.castShadow = true; }); p.rotation.y = yaw; g.add(at(p, x, 0, z));
  p.userData = { body, head, tail, cat, o: rng() * 9 }; return p;
}
// water that moves: waves in the vertex shader, ripples sliding in the texture
function waterMat(c = '#3fa9d8', amp = .1, o = {}) {
  const t = ST.water().clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(o.rep || 8, o.rep || 8);
  const m = new THREE.MeshStandardMaterial({ color: c, map: t, roughness: .18, metalness: .05, emissive: c, emissiveIntensity: .12, transparent: !!o.alpha, opacity: o.alpha || 1 });
  m.onBeforeCompile = s => { s.uniforms.uTime = U.uTime; s.vertexShader = 'uniform float uTime;\n' + s.vertexShader
    .replace('#include <beginnormal_vertex>', `vec3 wq = (modelMatrix * vec4(position, 1.0)).xyz; float A = ${amp.toFixed(3)};
      float p1 = wq.x * .45 + uTime * 1.3, p2 = wq.z * .7 + wq.x * .2 + uTime * 1.7, p3 = (wq.x + wq.z) * 1.3 + uTime * 2.6;
      float hgt = (sin(p1) * .5 + sin(p2) * .35 + sin(p3) * .15) * A;
      float ddx = (cos(p1) * .225 + cos(p2) * .07 + cos(p3) * .195) * A, ddz = (cos(p2) * .245 + cos(p3) * .195) * A;
      vec3 objectNormal = normalize(vec3(-ddx, 1.0, -ddz));`)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y += hgt;'); };
  m.customProgramCacheKey = () => 'water' + amp; m.userData.flow = o.flow ?? .02; return m;
}
function water(g, w, d, x, y, z, c, amp, o = {}) { const geo = new THREE.PlaneGeometry(w, d, Math.min(140, Math.round(w * 1.2)), Math.min(80, Math.round(d * 1.2))); geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, waterMat(c, amp, o)); m.receiveShadow = true; m.userData.live = true; g.add(at(m, x, y, z)); return m; }
// butterflies and birds (animated in animateSet)
function butterflies(g, n = 6, area = [10, 2, -2, 6]) { const arr = []; for (let i = 0; i < n; i++) { const b = new THREE.Group(), c = pick(['#ff7ac8', '#ffd23f', '#7ad3ff', '#ffffff', '#ff9f43']);
  const wt = once('bfw' + c, () => tex(64, 64, (g) => { g.fillStyle = c; g.beginPath(); g.ellipse(30, 22, 26, 18, -.3, 0, 7); g.fill(); g.beginPath(); g.ellipse(26, 48, 16, 13, .4, 0, 7); g.fill(); g.fillStyle = 'rgba(0,0,0,.65)'; g.beginPath(); g.arc(38, 18, 6, 0, 7); g.fill(); g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 3; g.beginPath(); g.ellipse(30, 22, 26, 18, -.3, 0, 7); g.stroke(); }));
  for (const sx of [-1, 1]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(.3, .3), new THREE.MeshBasicMaterial({ map: wt, transparent: true, alphaTest: .4, side: THREE.DoubleSide })); w.rotation.x = -Math.PI / 2; w.scale.x = -sx; w.position.x = sx * .15; const piv = new THREE.Group(); piv.add(w); piv.userData.sx = sx; b.add(piv); }
  b.add(at(box1(.04, .04, .2, '#222', .015), 0, 0, 0)); b.userData = { x: (rng() - .5) * area[0], y: 1 + rng() * area[1], z: area[2] - rng() * area[3], o: rng() * 9 }; g.add(b); arr.push(b); } return arr; }
function birds(g, n = 5, c = '#2a2a3a') { const arr = []; for (let i = 0; i < n; i++) { const b = new THREE.Group(), m = mat(c, { roughness: .8, side: THREE.DoubleSide });
  b.add(at(box1(.18, .16, .5, m, .06), 0, 0, 0)); for (const sx of [-1, 1]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(.75, .26), m); w.rotation.x = -Math.PI / 2; w.position.x = sx * .4; const piv = new THREE.Group(); piv.add(w); piv.userData.sx = sx; b.add(piv); }
  b.userData = { x: (rng() - .5) * 60, y: 12 + rng() * 6, z: -25 - rng() * 20, o: rng() * 9, s: 2 + rng() * 2 }; g.add(b); arr.push(b); } return arr; }
// soft round particles drawn in a single call: the set moves light proxies ({position, scale, userData}) and syncPts() copies them to the GPU,
// fading the ones right in front of the lens (no more big polygon blobs in close-ups)
const softDot = () => once('softDot', () => tex(64, 64, (q) => { const gr = q.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.3, 'rgba(255,255,255,.75)'); gr.addColorStop(.6, 'rgba(255,255,255,.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = gr; q.fillRect(0, 0, 64, 64); }));
function softPts(g, n, color, size, additive, mk) {
  const arr = [], geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size, map: softDot(), vertexColors: true, transparent: true, depthWrite: false, fog: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
  pts.frustumCulled = false; g.add(pts); for (let i = 0; i < n; i++) arr.push({ position: new THREE.Vector3(), scale: new THREE.Vector3(1, 1, 1), userData: mk(i) });
  arr.pts = pts; arr.col = new THREE.Color(color); return arr; }
function syncPts(arr, camPos, pulse = false) { if (!arr || !arr.pts) return; const P = arr.pts.geometry.attributes.position, C = arr.pts.geometry.attributes.color, c = arr.col;
  arr.forEach((p, i) => { const q = p.position; P.setXYZ(i, q.x, q.y, q.z); const a = clamp((q.distanceTo(camPos) - .55) / 1.3) * (pulse ? clamp((p.scale.x - .35) / .85) : .95); C.setXYZW(i, c.r, c.g, c.b, a); });
  P.needsUpdate = C.needsUpdate = true; }
function fireflies(g, color = '#fff6a0', n = 40, area = [10, 3, 1, 8]) {
  return softPts(g, n, color, .2, true, () => ({ x: (rng() - .5) * area[0], y: .5 + rng() * area[1], z: area[2] - rng() * area[3], o: rng() * 9 })); }
// a room: floor, three walls with skirting, panelled lower half, cornice and a ceiling (so tall framing never shows the void)
function room(g, o = {}) {
  const { w = 18, h = 8.6, back = -6.4, floorKind = 'wood', wall = '#f3e4cf', lower = null, wallTex = null, ceil = true } = o;
  floor(g, floorKind, 44);
  const wt = wallTex || TX.plaster(), wc = wallTex ? '#ffffff' : wall;
  const walls = [[w, back, 0], [22, -w / 2, Math.PI / 2], [22, w / 2, -Math.PI / 2]];
  for (const [len, pos, ry] of walls) { const pw = new THREE.Group(); const b = tbox(len, h, .4, wt, wallTex ? 2.2 : 3, wc, .02, { roughness: .9 }); pw.add(at(b, 0, h / 2, -.2));
    if (lower) { pw.add(at(tbox(len, 2.3, .12, ST.panel(lower), 1.15), 0, 1.15, .06)); pw.add(at(box1(len, .14, .2, hex(lower, .85), .03), 0, 2.33, .08)); }
    pw.add(at(box1(len, .32, .14, '#ffffff', .03), 0, .16, .07)); pw.add(at(box1(len, .28, .24, '#ffffff', .04), 0, h - .14, .1));
    if (ry === 0) pw.position.set(0, 0, pos); else { pw.rotation.y = ry; pw.position.set(pos, 0, 3); } g.add(pw); }
  if (ceil) { const c = new THREE.Mesh(new THREE.PlaneGeometry(w, 22), tmat(ST.ceiling(), '#ffffff', { roughness: 1 })); worldUV(c.geometry, 1.6); c.rotation.x = Math.PI / 2; c.position.set(0, h, back + 11); g.add(c); }
}
function inWindow(g, x, y, z, w, h, o = {}) {
  const tm = mat(o.trim || '#ffffff', { roughness: .5 });
  g.add(at(box1(w + .4, h + .4, .16, tm, .03), x, y, z + .08)); g.add(at(plane(w, h, basic(ST.view(), { fog: false })), x, y, z + .17));
  g.add(at(box1(.1, h, .08, tm, .02), x, y, z + .2)); g.add(at(box1(w, .1, .08, tm, .02), x, y + h * .12, z + .2)); g.add(at(box1(w + .7, .14, .45, tm, .03), x, y - h / 2 - .2, z + .3));
  const curt = [];
  if (o.curtain) { const rod = cyl(.05, .05, w + 2.2, metal('#b08d57'), {}, 8); rod.rotation.z = Math.PI / 2; g.add(at(rod, x, y + h / 2 + .45, z + .4));
    const ct = once('curt' + o.curtain, () => tex(128, 32, (gg, W) => { for (let i = 0; i < W; i++) { const k = .78 + .3 * Math.pow(Math.sin(i / W * Math.PI * 6), 2); gg.fillStyle = hex(o.curtain, k); gg.fillRect(i, 0, 1, 32); } }));
    for (const s of [-1, 1]) { const cg = new THREE.BoxGeometry(.9, h + 1.2, .1); cg.translate(0, -(h + 1.2) / 2, 0); const c = new THREE.Mesh(cg, tmat(ct, '#ffffff', { roughness: .9 })); c.castShadow = true; g.add(at(c, x + s * (w / 2 + .35), y + h / 2 + .4, z + .45)); curt.push(c); } }
  return curt;
}
function wallClock(g, x, y, z, r = .55, rim = '#2b2b2b') { const rr = cyl(r + .06, r + .06, .1, rim, {}, 24); rr.rotation.x = Math.PI / 2; g.add(at(rr, x, y, z + .05)); g.add(at(new THREE.Mesh(new THREE.CircleGeometry(r, 24), tmat(POSTER.clock())), x, y, z + .11));
  const hands = []; for (const [L, wd] of [[r * .55, .07], [r * .82, .045]]) { const pv = at(new THREE.Group(), x, y, z + .13); pv.add(at(box1(wd, L, .02, '#1a1a1a', .01), 0, L / 2 - .05, 0)); g.add(pv); hands.push(pv); }
  g.add(at(ball(.05, '#e53935'), x, y, z + .15)); return hands; }
function chair(g, x, z, yaw = 0, c = '#3b82f6') { const ch = new THREE.Group(), mm = metal('#8f98a3');
  ch.add(at(box1(.78, .09, .72, c, .04), 0, .56, 0)); ch.add(at(box1(.78, .5, .08, c, .04), 0, 1.0, -.33));
  for (const [dx, dz] of [[-.33, -.3], [.33, -.3], [-.33, .3], [.33, .3]]) ch.add(at(cyl(.03, .03, .56, mm, {}, 6), dx, .28, dz)); for (const dx of [-.33, .33]) ch.add(at(cyl(.03, .03, .45, mm, {}, 6), dx, .78, -.33));
  ch.rotation.y = yaw; g.add(at(ch, x, 0, z)); return ch; }
function book(g, x, y, z, yaw = 0, c = pick(BOOKC), s = 1) { const b = new THREE.Group(), m = mat(c, { roughness: .6 }), W = .5 * s, T = .09 * s, D = .38 * s;
  b.add(at(box1(W, .016, D, m, .006), 0, .008, 0)); b.add(at(box1(W, .016, D, m, .006), 0, T - .008, 0)); b.add(at(box1(.022, T, D, m, .006), -W / 2 + .011, T / 2, 0)); b.add(at(box1(W - .03, T - .028, D - .03, '#f6f1e3', .005), .006, T / 2, 0));
  b.rotation.y = yaw; g.add(at(b, x, y, z)); return b; }
function bookStack(g, x, y, z, n = 3, s = 1) { let yy = y; for (let i = 0; i < n; i++) { book(g, x + (rng() - .5) * .05, yy, z + (rng() - .5) * .05, (rng() - .5) * .5, undefined, s * (1 - i * .06)); yy += .09 * s; } }
function desk(g, x, z, yaw = 0, o = {}) { const { top = '#c89b6d', h = 1.0, w = 1.6, d = .95, items = true } = o; const k = new THREE.Group(), mm = metal('#8a939e');
  k.add(at(tbox(w, .09, d, TX.wood(), 1.4, top, .03), 0, h - .045, 0)); k.add(at(box1(w - .25, .26, d - .25, hex(top, .7), .03), 0, h - .25, -.04));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(at(cyl(.035, .035, h - .09, mm, {}, 6), sx * (w / 2 - .12), (h - .09) / 2, sz * (d / 2 - .12)));
  if (items) { if (rng() < .7) bookStack(k, -w * .28, h, -.1, 1 + Math.floor(rng() * 2), .8); const pc = cyl(.012, .012, .32, '#ffd23f', {}, 5); pc.rotation.set(0, rng() * 3, Math.PI / 2); k.add(at(pc, w * .18, h + .015, .15));
    k.add(at(box1(.36, .012, .46, '#fdfdf6', .004), w * .12, h + .006, -.05)); }
  k.rotation.y = yaw; g.add(at(k, x, 0, z)); return k; }
function bookshelf(g, x, z, w = 3, h = 5, rows = 5, wood = '#6b4423', yaw = 0, dp = .9) {
  const s = new THREE.Group(), wm = tmat(TX.wood(), wood); s.add(at(box1(w, h, .08, hex(wood, .5), .02), 0, h / 2, -dp / 2 + .04));
  for (const sx of [-1, 1]) s.add(at(box1(.12, h, dp, wm, .03), sx * (w / 2 - .06), h / 2, 0)); s.add(at(box1(w + .2, .16, dp + .1, wm, .03), 0, h + .08, 0));
  const rh = (h - .12) / rows; for (let r = 0; r <= rows; r++) s.add(at(box1(w - .1, .09, dp, wm, .02), 0, .06 + r * rh, 0));
  for (let r = 0; r < rows; r++) { const t = ST.spines(Math.floor(rng() * 5)), bk = box1(w - .28, rh - .13, dp - .3, '#2a1a10', .01); s.add(at(bk, 0, .1 + r * rh + (rh - .13) / 2, -.06)); s.add(at(plane(w - .28, rh - .13, tmat(t)), 0, .1 + r * rh + (rh - .13) / 2, (dp - .3) / 2 - .059)); }
  s.rotation.y = yaw; g.add(at(s, x, 0, z)); return s; }
function plantPot(g, x, z, s = 1, pot = '#c2602e', y = 0) { const p = new THREE.Group(); p.add(at(cyl(.38, .28, .6, pot, {}, 12), 0, .3, 0)); p.add(at(cyl(.4, .4, .08, hex(pot, .85), {}, 12), 0, .6, 0)); p.add(at(cyl(.34, .34, .02, '#4a3020', {}, 12), 0, .6, 0));
  const lm = [leafMat('#3aa84a'), leafMat('#2f9a3e')]; for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28, lf = sph(.32, lm[i % 2], {}, 6, 4); lf.scale.set(.35, 1, .16); lf.rotation.set(Math.sin(a) * .7, a, Math.cos(a) * .7 + .1); p.add(at(lf, Math.cos(a) * .18, .95 + rng() * .25, Math.sin(a) * .18)); }
  p.scale.setScalar(s); g.add(at(p, x, y, z)); return p; }
function frame(g, x, y, z, w, h, t, fc = '#7a4a22', yaw = 0) { const f = new THREE.Group(); f.add(at(box1(w + .18, h + .18, .08, fc, .02), 0, 0, 0)); f.add(at(plane(w, h, tmat(t, '#ffffff', { roughness: .7 })), 0, 0, .045)); f.rotation.y = yaw; g.add(at(f, x, y, z)); return f; }
// colourful pennant strings
function bunting(g, a, b, sag = .6, n = 14) { const m = []; const cols = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899']; const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-.2, 0, 0, .2, 0, 0, 0, -.42, 0], 3)); geo.computeVertexNormals();
  for (let i = 0; i <= n; i++) { const k = i / n, p = new THREE.Vector3().lerpVectors(new THREE.Vector3(...a), new THREE.Vector3(...b), k); p.y -= Math.sin(k * Math.PI) * sag; if (i < n) { const f = new THREE.Mesh(geo, mat(cols[i % 6], { side: THREE.DoubleSide, roughness: .8 })); g.add(at(f, p.x, p.y, p.z)); m.push(f); } }
  const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, .25, .5, .75, 1].map(k => { const p = new THREE.Vector3().lerpVectors(new THREE.Vector3(...a), new THREE.Vector3(...b), k); p.y -= Math.sin(k * Math.PI) * sag; return p; })), 20, .015, 4), mat('#f4f4f4')); g.add(line); return m; }

// ---------- everyday places (lesson series): garden, playground, park, classroom, home, school ----------
GROUNDS.lino = { tex: ST.lino, tile: 2.6, vary: .05 };
GROUNDS.mulch = { tex: TX.dirt, tile: 2.2, vary: .2, color: '#c98d6a' };
function flagMat(t) { const m = new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: .8 });   // cloth rippling in the wind
  m.onBeforeCompile = s => { s.uniforms.uTime = U.uTime; s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    float fk = clamp(uv.x, 0.0, 1.0); transformed.z += sin(uv.x * 7.0 - uTime * 6.0) * .22 * fk + sin(uv.y * 4.0 + uTime * 3.0) * .05 * fk; transformed.y -= fk * fk * .12;`); };
  m.customProgramCacheKey = () => 'flag'; return m; }
function flagPole(g, x, z, t, h = 8) { g.add(at(cyl(.08, .11, h, metal('#d8dde3'), {}, 8), x, h / 2, z)); g.add(at(ball(.16, mat('#ffd23f', { metalness: .6, roughness: .3 })), x, h + .08, z));
  const f = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5, 16, 6), flagMat(t)); f.geometry.translate(1.2, 0, 0); f.castShadow = true; f.userData.live = true; g.add(at(f, x + .08, h - .9, z)); return f; }
function doghouse(g, x, z, yaw = 0, name = 'MAX') { const d = new THREE.Group(), wm = tmat(ST.siding('#d9534f'), '#ffffff');
  const b = box1(1.7, 1.3, 1.9, wm, .04); worldUV(b.geometry, 1.4); d.add(at(b, 0, .65, 0));
  const tri = new THREE.Shape([new THREE.Vector2(-.85, 0), new THREE.Vector2(.85, 0), new THREE.Vector2(0, .75)]), tg = new THREE.ExtrudeGeometry(tri, { depth: 1.9, bevelEnabled: false }); tg.translate(0, 0, -.95); worldUV(tg, 1.4); const tm = new THREE.Mesh(tg, wm); tm.castShadow = true; d.add(at(tm, 0, 1.3, 0));
  const th = Math.atan2(.75, .85), L = Math.hypot(.85, .75) + .35; for (const s of [-1, 1]) { const r = box1(L, .1, 2.2, tmat(ST.shingle('#5b4636'), '#ffffff'), .02); worldUV(r.geometry, 1.4); r.rotation.set(0, s < 0 ? 0 : Math.PI, th); const cx = -.425 - Math.sin(th) * .05 - Math.cos(th) * .17; d.add(at(r, s < 0 ? cx : -cx, 1.3 + .375 + Math.cos(th) * .05 - Math.sin(th) * .17, 0)); }
  const hole = new THREE.Mesh(new THREE.CircleGeometry(.45, 20, 0, Math.PI), mat('#1d1410')); d.add(at(hole, 0, .45, .96)); d.add(at(box1(.9, .45, .02, '#1d1410', .01), 0, .23, .955));
  d.add(at(plane(.7, .22, tmat(POSTER.sign(name, '#ffffff', '#c0392b', 256, 80))), 0, 1.6, .965)); d.add(at(cyl(.32, .3, .14, '#3b82f6', {}, 14), .9, .07, 1.3));
  d.rotation.y = yaw; g.add(at(d, x, 0, z)); return d; }
function gnome(g, x, z) { const n = new THREE.Group(); n.add(at(cyl(.2, .26, .5, '#2563eb', {}, 10), 0, .25, 0)); n.add(at(ball(.17, '#f2c9a0'), 0, .62, 0)); const bd = sph(.2, '#ffffff', {}, 10, 8); bd.scale.set(1, 1.1, .7); n.add(at(bd, 0, .5, .08));
  n.add(at(new THREE.Mesh(new THREE.ConeGeometry(.2, .55, 10), mat('#e53935')), 0, .95, 0)); n.add(at(ball(.05, '#f08080'), 0, .62, .17)); n.traverse(o => { if (o.isMesh) o.castShadow = true; }); n.rotation.y = -.3; g.add(at(n, x, 0, z)); return n; }
function pinwheel(g, x, z, h = 1.1) { g.add(at(cyl(.025, .025, h, '#f4f4f4', {}, 5), x, h / 2, z)); const w = at(new THREE.Group(), x, h, z + .06); const cols = ['#ef4444', '#ffd23f', '#3b82f6', '#10b981'];
  for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, .3, .02, 0, .02, .3, .05], 3)), mat(cols[i], { side: THREE.DoubleSide })); b.geometry.computeVertexNormals(); b.rotation.z = i * Math.PI / 2; w.add(b); }
  w.add(ball(.04, '#ffffff')); g.add(w); return w; }
function veggies(g, x, z) { for (let r = 0; r < 3; r++) { const zz = z + r * .9; g.add(at(tbox(3.2, .22, .55, TX.dirt(), 1.2, '#7a5236', .08), x, .1, zz));
  for (let i = 0; i < 5; i++) { const px = x - 1.3 + i * .65; if (r === 1) { const cb = blob(.22, mat('#7ccf5a', { flatShading: true }), {}, 1); cb.scale.y = .8; g.add(at(cb, px, .36, zz)); } else for (let k = 0; k < 3; k++) { const lf = new THREE.Mesh(new THREE.ConeGeometry(.05, .4, 4), mat('#3aa84a')); lf.rotation.z = (k - 1) * .35; g.add(at(lf, px, .4, zz)); g.add(at(ball(.06, '#ff8a1f'), px, .24, zz)); } } } }
function wateringCan(g, x, z) { const w = new THREE.Group(); w.add(at(cyl(.2, .22, .38, '#2bb3a3', {}, 12), 0, .19, 0)); const sp = cyl(.03, .05, .5, '#2bb3a3', {}, 6); sp.rotation.z = -1; w.add(at(sp, .33, .32, 0));
  const hd = new THREE.Mesh(new THREE.TorusGeometry(.15, .03, 6, 12, Math.PI), mat('#2bb3a3')); w.add(at(hd, -.02, .38, 0)); w.rotation.y = .6; g.add(at(w, x, 0, z)); }
function ringOfTrees(g, n, avoid, spread = 70, z0 = -10, z1 = -45, kinds = ['round', 'round', 'pine']) { for (let i = 0, tries = 0; i < n && tries < n * 8; tries++) { const x = (rng() - .5) * spread, z = lerp(z0, z1, rng());
  if (Math.abs(x) < 6 && z > -12) continue; if (avoid.some(([a, b, c, d]) => x > a && x < b && z < c && z > d)) continue; const k = pick(kinds);
  tree(g, x, z, .85 + rng() * .6, k, k === 'pine' ? ['#2f7d4a', '#3a8f55'] : [pick(['#3aa84a', '#4cba52', '#5cbf4a']), '#2f9a3e', '#62c25a']); i++; } }

defSet('garden', DAYOUT, g => {
  floor(g, 'grass'); const dome = skyDome(g, '#3d8fe0', '#d6f0ff'); const cl = clouds(g, 9); hills(g, '#5aa04a', 9, 110);
  const hs = house(g, 1.4, -12.2, { wall: pick(['#f6e7c8', '#cfe6f5', '#f9dccf', '#e3f0d0']), roof: pick(['#c0392b', '#2d5d8a', '#8a4b2a', '#3d7a4a']), door: pick(['#2f6fbf', '#c0392b', '#2e7d32', '#e08a1e']), shutter: pick(['#2f6fbf', '#2e7d32', '#7a4a2a', '#c0392b']) });
  house(g, -16.5, -14, { wall: '#fde2b8', roof: '#4a6fa5', door: '#c0392b', shutter: '#4a6fa5', rotY: .3, smoke: false }); house(g, 19.5, -15, { wall: '#d6e8d0', roof: '#a04030', door: '#2e7d32', shutter: '#2e7d32', rotY: -.32, smoke: false });
  picket(g, -5.4, -17, 17, [-1.15, 1.15]);
  stones(g, [[.1, -3.4], [0, -4.3], [0, -5.9], [-.35, -6.6], [-.75, -7.2]]);
  flowerBed(g, -4.1, -4.65, 4.6, .9); flowerBed(g, 4.4, -4.65, 4.6, .9); const pw = pinwheel(g, 3.3, -4.6); gnome(g, 5.9, -4.5);
  hedge(g, 4.2, -8.1, 4.6, 1.0, .8); bush(g, -4.6, -7.6, 1.2); bush(g, 7.5, -7.8, 1.1); bush(g, -7.8, -4.6, 1.3); bush(g, 9.2, -4.9, 1.1);
  tree(g, -8.2, -9.6, 1.2, 'round'); tree(g, 9.6, -10.8, 1.05, 'round'); tree(g, -11.5, -6.5, .95, 'round'); tree(g, 12.5, -7.5, 1.1, 'pine', ['#2f7d4a', '#3a8f55']);
  ringOfTrees(g, 16, [[-22, 24, -8, -20]], 80, -16, -48);
  mailbox(g, -2.0, -4.3, '#2563eb', .1); doghouse(g, -6.6, -3.2, .5); veggies(g, 6.3, -3.6); wateringCan(g, 4.7, -2.1);
  for (const [x, z] of [[-3.6, -2.6], [7.2, -1.2], [-6.2, .6], [3.9, 1.8], [-9, -2]]) rock(g, x, z, .7, '#9aa0a8');
  const dog = pet(g, -3.5, -3.3, -Math.PI / 2 + .6, 'dog', pick(['#c8894a', '#f2f2f2', '#8a5a3a', '#e8c48a']));
  grassField(g, { n: 1900, x0: -14, x1: 14, z0: 5, z1: -5.1, avoid: [[-6.5, -1.7, -4.1, -5.2], [2, 6.8, -4.1, -5.2], [-.6, .7, -2.9, -5.2], [.7, 2.3, -.8, -2.4], [4.5, 8, -3, -5.6], [-8, -5.2, -2.2, -4.3], [-2.4, -1.6, -3.9, -4.7]] });
  grassField(g, { n: 500, x0: -14, x1: 14, z0: -5.6, z1: -8.4, avoid: [[-1.4, 1.2, -5.5, -8.4], [1.7, 6.8, -7.6, -8.6]] });
  return { prop: [1.5, .3, -1.6], surf: 0, dome, cl, glass: hs.windows[0], smoke: hs.puffs, pets: [dog], spin: [pw], bf: butterflies(g, 7, [12, 2, -1, 7]), br: birds(g) };
});

defSet('playground', DAYOUT, g => {
  floor(g, 'grass'); const dome = skyDome(g, '#3d8fe0', '#d6f0ff'); const cl = clouds(g, 9); hills(g, '#5aa04a', 9, 115);
  // school building behind the playground
  const sch = new THREE.Group(); sch.add(at(tbox(36, 9, 6, ST.brick('#c0563f'), 2.2), 0, 4.5, 0)); sch.add(at(box1(36.6, .6, 6.6, '#f1e7d6', .06), 0, 9.2, 0)); sch.add(at(tbox(36.4, .8, 6.4, ST.stone(), 1.6), 0, .4, 0));
  for (const x of [-15, -11, -7, 7, 11, 15]) for (const y of [2.8, 6.6]) outWindow(sch, x, y, 3, 2.4, 2.4, { trim: '#f1e7d6' });
  sch.add(at(box1(7.6, 6.6, .4, '#f1e7d6', .05), 0, 3.6, 3.05)); for (const sx of [-1, 1]) { sch.add(at(tbox(2.0, 3.8, .14, ST.panel('#2563eb'), 2, '#ffffff', .03), sx * 1.05, 2.3, 3.28)); sch.add(at(box1(1.0, .9, .05, '#bfe3ff', .01), sx * 1.05, 3.4, 3.37)); }
  sch.add(at(plane(6.4, 1.2, tmat(POSTER.sign('ESCUELA', '#1f4e8c', '#ffffff'))), 0, 5.9, 3.27)); for (let i = 0; i < 3; i++) sch.add(at(tbox(8.4 - i * .8, .3, 1.4 - i * .3, ST.stone(), 1.2), 0, .15 + i * .3, 3.6 - i * .2));
  const sc = wallClock(sch, 0, 7.8, 3.05, .7, '#1f2937'); g.add(at(sch, 0, 0, -23));
  const flag = flagPole(g, 9.5, -18.5, once('flag', () => tex(128, 80, (c) => { const cols = ['#ffd23f', '#3b82f6', '#ef4444']; cols.forEach((k, i) => { c.fillStyle = k; c.fillRect(0, i * 80 / 3, 128, 80 / 3 + 1); }); c.fillStyle = '#fff'; c.beginPath(); c.arc(64, 40, 14, 0, 7); c.fill(); })));
  // play area
  g.add(at(tbox(19, .07, 8.4, TX.dirt(), 2.2, '#cf9a76', .03), 0, .035, -8.6)); for (const [w, d, x, z] of [[19.4, .3, 0, -4.35], [19.4, .3, 0, -12.85], [.3, 8.4, -9.65, -8.6], [.3, 8.4, 9.65, -8.6]]) g.add(at(tbox(w, .3, d, TX.wood(), 1.4, '#a0764a', .06), x, .15, z));
  // swings
  const sw = new THREE.Group(), fm = mat('#ef4444', { metalness: .3, roughness: .4 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const l = cyl(.09, .09, 3.7, fm, {}, 8); l.rotation.set(sz * .22, 0, sx * .12); sw.add(at(l, sx * 2.25, 1.8, sz * .4)); }
  const bar = cyl(.11, .11, 4.9, fm, {}, 8); bar.rotation.z = Math.PI / 2; sw.add(at(bar, 0, 3.55, 0));
  const seats = []; for (const x of [-.95, .95]) { const piv = at(new THREE.Group(), x, 3.5, 0); for (const cx of [-.32, .32]) piv.add(at(cyl(.018, .018, 2.6, metal('#b8bec6'), {}, 4), cx, -1.3, 0)); piv.add(at(box1(.85, .1, .38, '#1f2937', .04), 0, -2.62, 0)); sw.add(piv); seats.push(piv); }
  g.add(at(sw, 4.6, 0, -8.2));
  // slide tower
  const sl = new THREE.Group(), pm = mat('#3b82f6', { roughness: .45 }), ym = mat('#facc15', { roughness: .35 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) sl.add(at(cyl(.1, .1, 4.4, pm, {}, 8), sx * .95, 2.2, sz * .95));
  sl.add(at(box1(2.1, .16, 2.1, '#16a34a', .04), 0, 2.3, 0)); for (const [x, z, w, d] of [[0, .95, 2, .08], [-.95, 0, .08, 2]]) sl.add(at(box1(w, .7, d, '#16a34a', .03), x, 2.75, z));
  const rf = new THREE.Mesh(new THREE.ConeGeometry(1.75, 1.2, 4), mat('#ef4444')); rf.rotation.y = Math.PI / 4; rf.castShadow = true; sl.add(at(rf, 0, 5.0, 0));
  for (let i = 0; i < 6; i++) { const r = cyl(.04, .04, 1.0, pm, {}, 6); r.rotation.z = Math.PI / 2; sl.add(at(r, 0, .35 + i * .38, -1.1)); }
  for (const sx of [-1, 1]) sl.add(at(cyl(.05, .05, 2.6, pm, {}, 6), sx * .5, 1.3, -1.1));
  const ch = new THREE.Group(), L = 3.9, ang = Math.atan2(2.3, 3.2); ch.add(at(box1(L, .08, 1.0, ym, .03), L / 2, 0, 0)); for (const sz of [-1, 1]) ch.add(at(box1(L, .28, .08, ym, .03), L / 2, .14, sz * .5)); ch.rotation.z = -ang; sl.add(at(ch, 1.0, 2.35, 0));
  sl.add(at(box1(.9, .08, 1.0, ym, .03), 4.55, .32, 0)); g.add(at(sl, -6.2, 0, -8.8));
  // merry-go-round, seesaw, sandbox, hoop
  const mg = at(new THREE.Group(), .6, 0, -11.2); const mt = once('merry', () => tex(256, 256, (c) => { const cols = ['#ef4444', '#ffd23f', '#3b82f6', '#10b981', '#f97316', '#8b5cf6']; for (let i = 0; i < 6; i++) { c.fillStyle = cols[i]; c.beginPath(); c.moveTo(128, 128); c.arc(128, 128, 128, i / 6 * 6.283, (i + 1) / 6 * 6.283); c.fill(); } }));
  const mtop = cyl(1.5, 1.5, .16, mat('#ffffff', { map: mt }), {}, 24); mg.add(at(mtop, 0, .42, 0)); mg.add(at(cyl(.12, .12, 1.3, metal('#d1d5db'), {}, 8), 0, 1.0, 0));
  for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283, hb = new THREE.Mesh(new THREE.TorusGeometry(.62, .045, 6, 16, Math.PI), metal('#e5e7eb')); hb.rotation.y = a; hb.castShadow = true; mg.add(at(hb, Math.cos(a) * .55, .5, -Math.sin(a) * .55)); }
  g.add(at(cyl(.3, .4, .34, '#6b7280', {}, 10), .6, .17, -11.2)); g.add(mg);
  const ss = new THREE.Group(); ss.add(at(box1(.5, .7, .5, '#6b7280', .06), 0, .35, 0)); const plank = box1(5, .14, .5, '#f97316', .05); plank.rotation.z = .16; const pv = at(new THREE.Group(), 0, .72, 0); pv.add(plank); for (const sx of [-1, 1]) { const hnd = cyl(.035, .035, .55, '#1f2937', {}, 6); pv.add(at(hnd, sx * 2.0, .32 - sx * .32, 0)); } ss.add(pv); ss.rotation.y = Math.PI / 2; g.add(at(ss, -7.6, 0, -1.6));
  const sb = new THREE.Group(); for (const [w, d, x, z] of [[3.6, .25, 0, 1.4], [3.6, .25, 0, -1.4], [.25, 3.0, 1.8, 0], [.25, 3.0, -1.8, 0]]) sb.add(at(tbox(w, .4, d, TX.wood(), 1.2, '#c69c6d', .04), x, .2, z)); sb.add(at(tbox(3.4, .3, 2.6, TX.sand(), 1.6, '#ffffff', .02), 0, .15, 0));
  const cas = new THREE.Group(); cas.add(at(cyl(.4, .45, .45, '#e8c98a', {}, 8), 0, .52, 0)); cas.add(at(cyl(.25, .3, .35, '#e8c98a', {}, 8), 0, .92, 0)); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28; cas.add(at(box1(.1, .12, .1, '#e8c98a', .02), Math.cos(a) * .38, .8, Math.sin(a) * .38)); } sb.add(at(cas, -.6, 0, .1));
  sb.add(at(cyl(.2, .15, .3, '#ef4444', {}, 10), .8, .45, .4)); const spade = box1(.12, .04, .5, '#3b82f6', .02); spade.rotation.set(.3, .6, .4); sb.add(at(spade, .9, .38, -.4)); g.add(at(sb, 7.4, 0, -2.6));
  const hp = new THREE.Group(); hp.add(at(cyl(.12, .14, 4.6, metal('#9ca3af'), {}, 8), 0, 2.3, 0)); hp.add(at(box1(1.9, 1.2, .1, '#ffffff', .03), 0, 4.4, .45)); hp.add(at(box1(.8, .6, .11, '#ef4444', .02), 0, 4.2, .46)); hp.add(at(box1(.68, .48, .12, '#ffffff', .02), 0, 4.2, .46));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(.32, .03, 6, 18), mat('#f97316')); rim.rotation.x = Math.PI / 2; hp.add(at(rim, 0, 3.85, .85)); const net = new THREE.Mesh(new THREE.CylinderGeometry(.31, .2, .45, 12, 1, true), mat('#ffffff', { wireframe: true })); hp.add(at(net, 0, 3.6, .85)); hp.rotation.y = -.6; g.add(at(hp, 10.5, 0, -2.5));
  // the bench where things are found, decorations around
  bench(g, 1.6, -1.45, 0); trashBin(g, 3.4, -2.3, '#2563eb'); lampPost(g, -5.6, -3.9); lampPost(g, 6.2, -14.8);
  const hop = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 3), new THREE.MeshStandardMaterial({ map: POSTER.hop(), transparent: true, depthWrite: false, roughness: 1 })); hop.rotation.x = -Math.PI / 2; hop.rotation.z = .5; hop.receiveShadow = true; g.add(at(hop, -3.4, .03, -2.2));
  const flags = bunting(g, [-9.6, 4.6, -12.9], [9.6, 4.6, -12.9], .7, 22);
  railFence(g, -14.6, -24, 24, '#f1e7d6'); hedge(g, -13, -14.2, 8, 1.1); hedge(g, 14, -14.2, 7, 1.1);
  tree(g, -11, -9.5, 1.25, 'round'); tree(g, 12.6, -10.5, 1.15, 'round'); tree(g, -13.5, -3, 1.0, 'round'); tree(g, 14, -4.5, 1.0, 'pine', ['#2f7d4a', '#3a8f55']); ringOfTrees(g, 10, [[-20, 20, -14, -30]], 90, -15, -50);
  for (const [x, z] of [[-10.6, -1.2], [11.6, 1.2], [-12.5, 2.5], [5.6, 2.8]]) bush(g, x, z, 1.1);
  for (let i = 0; i < 18; i++) flower(g, -12 + rng() * 24, 2 + rng() * 3, undefined, .4);
  grassField(g, { n: 1700, x0: -15, x1: 15, z0: 5, z1: -15, avoid: [[-9.9, 9.9, -4.2, -13.1], [.2, 3, -.8, -2.2], [5.4, 9.4, -1, -4.2], [-4.6, -2.2, -.8, -3.6]] });
  return { prop: [1.6, .75, -1.6], surf: .62, dome, cl, seats, merry: mg, hands: sc, flag, flags, bf: butterflies(g, 6, [14, 2, -1, 8]), br: birds(g) };
});

defSet('park', DAYOUT, g => {
  floor(g, 'grass'); const dome = skyDome(g, '#3d8fe0', '#d6f0ff'); const cl = clouds(g, 9); hills(g, '#5aa04a', 9, 112);
  for (let i = 0; i < 16; i++) { const w = 5 + rng() * 6, h = 10 + rng() * 22, b = box1(w, h, 5, mat(pick(['#9db4cf', '#b7c6d8', '#a5b8c9', '#c3cfdc']), { roughness: .9 }), .05); g.add(at(b, -60 + i * 8 + rng() * 3, h / 2 - 1, -95 - rng() * 20)); }
  g.add(at(tbox(40, .05, 1.8, TX.dirt(), 1.6, '#efe2c8', .02), 0, .03, -4.1)); g.add(at(tbox(1.8, .05, 7, TX.dirt(), 1.6, '#efe2c8', .02), 3.9, .03, -8.4)); g.add(at(cyl(3.3, 3.3, .05, tmat(TX.dirt(), '#efe2c8'), {}, 28), 3.9, .035, -8.6));
  // fountain
  const fo = new THREE.Group(), stoneM = tmat(ST.stone(), '#e8e2d8'); fo.add(at(cyl(2.3, 2.45, .75, stoneM, {}, 24), 0, .37, 0)); const lip = new THREE.Mesh(new THREE.TorusGeometry(2.3, .16, 8, 32), mat('#d8d0c4')); lip.rotation.x = Math.PI / 2; lip.castShadow = true; fo.add(at(lip, 0, .76, 0));
  const fw = new THREE.Mesh(new THREE.CircleGeometry(2.15, 28), waterMat('#58b9e0', 0, { rep: 2 })); fw.rotation.x = -Math.PI / 2; fw.userData.live = true; fo.add(at(fw, 0, .66, 0));
  fo.add(at(cyl(.32, .45, 1.9, stoneM, {}, 12), 0, 1.2, 0)); fo.add(at(cyl(1.0, .3, .4, stoneM, {}, 18), 0, 2.2, 0)); const fw2 = new THREE.Mesh(new THREE.CircleGeometry(.9, 18), waterMat('#58b9e0', 0, { rep: 1 })); fw2.rotation.x = -Math.PI / 2; fw2.userData.live = true; fo.add(at(fw2, 0, 2.38, 0));
  fo.add(at(cyl(.12, .2, .7, stoneM, {}, 8), 0, 2.7, 0)); fo.add(at(ball(.16, stoneM), 0, 3.08, 0)); g.add(at(fo, 3.9, 0, -8.6));
  const jm = new THREE.MeshStandardMaterial({ color: '#cfefff', emissive: '#9fdcff', emissiveIntensity: .5, transparent: true, opacity: .75, roughness: .1 }); const jets = []; for (let i = 0; i < 26; i++) { const d = new THREE.Mesh(new THREE.SphereGeometry(.07, 6, 4), jm); d.userData = { a: (i % 13) / 13 * 6.283, k: i / 26, o: new THREE.Vector3(3.9, 3.15, -8.6) }; g.add(d); jets.push(d); }
  // pond with ducks, reeds and lily pads
  const pond = new THREE.Mesh(new THREE.CircleGeometry(1, 40), waterMat('#3f9fc8', 0, { rep: 3 })); pond.scale.set(5.6, 3.4, 1); pond.rotation.x = -Math.PI / 2; pond.userData.live = true; g.add(at(pond, -6.2, .05, -10));
  for (let i = 0; i < 34; i++) { const a = i / 34 * 6.283; rock(g, -6.2 + Math.cos(a) * 5.75, -10 + Math.sin(a) * 3.55, .55, pick(['#9aa0a8', '#b0aaa0', '#8a8f99'])); }
  for (let i = 0; i < 26; i++) { const a = 3.6 + rng() * 2.2, r = .9 + rng() * .08; const rd = cyl(.025, .03, .9 + rng() * .7, '#4f8a3a', {}, 4); rd.rotation.z = (rng() - .5) * .3; g.add(at(rd, -6.2 + Math.cos(a) * 5.4 * r, .5, -10 + Math.sin(a) * 3.2 * r)); }
  for (let i = 0; i < 7; i++) { const lp = new THREE.Mesh(new THREE.CylinderGeometry(.35, .35, .03, 14, 1, false, .4, 5.6), mat('#4caf50')); g.add(at(lp, -6.2 + (rng() - .5) * 7, .1, -10 + (rng() - .5) * 4)); if (rng() < .5) g.add(at(ball(.1, '#ff9ecb'), lp.position.x, .17, lp.position.z)); }
  const ducks = []; for (let i = 0; i < 3; i++) { const d = new THREE.Group(), wm = mat(i === 2 ? '#c08a4a' : '#ffffff', { roughness: .6 }); const bd = sph(.32, wm, {}, 12, 8); bd.scale.set(1.35, .8, .9); d.add(at(bd, 0, .2, 0)); d.add(at(ball(.2, i === 2 ? '#2f7d4a' : wm), .34, .5, 0));
    const bk = box1(.18, .06, .14, '#f59e0b', .02); d.add(at(bk, .55, .47, 0)); for (const s of [-1, 1]) d.add(at(ball(.035, '#111'), .45, .56, s * .12)); const tl = new THREE.Mesh(new THREE.ConeGeometry(.12, .25, 6), wm); tl.rotation.z = 2.1; d.add(at(tl, -.45, .3, 0));
    d.traverse(o => { if (o.isMesh) o.castShadow = true; }); d.userData = { cx: -6.2, cz: -10, rx: 3.6 - i * .9, rz: 2.0 - i * .45, o: i * 2.1, s: .25 + i * .06 }; g.add(d); ducks.push(d); }
  // gazebo
  const gz = new THREE.Group(), wht = mat('#f6f2ea'); gz.add(at(cyl(3.2, 3.3, .45, tmat(ST.stone(), '#ebe5da'), {}, 8), 0, .22, 0));
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + .39; gz.add(at(cyl(.14, .16, 3.6, wht, {}, 8), Math.cos(a) * 2.8, 2.25, Math.sin(a) * 2.8)); }
  const gr = new THREE.Mesh(new THREE.ConeGeometry(3.7, 2.2, 8), mat('#3d7a6a', { roughness: .6 })); gr.rotation.y = .39; gr.castShadow = true; gz.add(at(gr, 0, 5.15, 0)); gz.add(at(cyl(3.4, 3.4, .3, wht, {}, 8), 0, 4.05, 0)); gz.add(at(ball(.25, mat('#ffd23f', { metalness: .6, roughness: .3 })), 0, 6.35, 0));
  g.add(at(gz, -1.2, 0, -19));
  // benches, lamps, bins, picnic table, flowers and trees
  bench(g, 1.6, -1.45, 0); bench(g, -3.8, -5.6, 0, '#7a4a2a'); bench(g, 8.6, -5.6, -.2, '#7a4a2a'); lampPost(g, -6.3, -5.4); lampPost(g, 6.9, -5.4); lampPost(g, -10.5, -5.4);
  trashBin(g, 3.3, -2.5); trashBin(g, -5.8, -5.0, '#1565c0');
  const pt = new THREE.Group(), pw = tmat(TX.wood(), '#b07a45'); pt.add(at(box1(3.0, .12, 1.3, pw, .03), 0, 1.05, 0)); for (const sz of [-1, 1]) pt.add(at(box1(3.0, .1, .45, pw, .03), 0, .6, sz * 1.0)); for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const l = box1(.12, 1.3, .12, pw, .02); l.rotation.x = sz * .45; pt.add(at(l, sx * 1.2, .55, sz * .32)); } pt.rotation.y = .3; g.add(at(pt, 9.4, 0, -1.6));
  flowerBed(g, .6, -6.9, 4.4, 1.1); flowerBed(g, 8, -8.2, 3, 1); for (const [x, z, s] of [[-2.7, -7.0, 1.1], [10.6, -6.6, 1.2], [-10.8, -3.2, 1.3], [12, -1, 1.1], [-12.5, 1.8, 1.2]]) bush(g, x, z, s);
  tree(g, -9.6, -7.2, 1.25, 'round'); tree(g, 11.8, -9.4, 1.2, 'round'); tree(g, -13, -13, 1.15, 'round'); tree(g, 14.5, -15, 1.1, 'pine', ['#2f7d4a', '#3a8f55']); tree(g, -4.4, -15.5, 1.0, 'round'); tree(g, 6.5, -16.5, 1.1, 'round');
  ringOfTrees(g, 14, [[-6, 4, -14, -24]], 90, -14, -50);
  // ferris wheel far away and a kite in the sky
  const wheel = new THREE.Group(), wm = mat('#ff4d8d', { emissive: '#ff4d8d', emissiveIntensity: .35 }); wheel.add(new THREE.Mesh(new THREE.TorusGeometry(9, .25, 8, 60), wm)); wheel.add(new THREE.Mesh(new THREE.TorusGeometry(1, .3, 8, 20), wm)); const cabs = [];
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283, s = box1(.15, 9, .15, '#e5e7eb', .03); s.rotation.z = a; s.position.set(Math.cos(a) * 4.5, Math.sin(a) * 4.5, 0); s.rotation.z = a + Math.PI / 2; wheel.add(s);
    const cab = new THREE.Group(); cab.add(at(box1(1.3, 1.1, 1.1, ['#ffd23f', '#3bceac', '#ee4266', '#7c3aed'][i % 4], .2), 0, -.7, 0)); cab.add(at(cyl(.04, .04, .5, '#e5e7eb', {}, 4), 0, -.1, 0)); cab.position.set(Math.cos(a) * 9, Math.sin(a) * 9, .5); wheel.add(cab); cabs.push(cab); }
  wheel.userData.cabs = cabs; g.add(at(wheel, -34, 13, -62)); for (const sx of [-1, 1]) { const l = cyl(.3, .4, 15, '#9ca3af', {}, 8); l.rotation.z = sx * .32; g.add(at(l, -34 + sx * 2.4, 6.5, -63)); }
  const kite = new THREE.Group(); const kg = new THREE.BufferGeometry(); kg.setAttribute('position', new THREE.Float32BufferAttribute([0, .9, 0, -.6, 0, 0, 0, -1.1, 0, 0, .9, 0, 0, -1.1, 0, .6, 0, 0], 3)); kg.setAttribute('color', new THREE.Float32BufferAttribute([1, .3, .4, 1, .3, .4, 1, .3, .4, 1, .85, .2, 1, .85, .2, 1, .85, .2], 3)); kg.computeVertexNormals();
  kite.add(new THREE.Mesh(kg, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .7 }))); for (let i = 0; i < 6; i++) { const b = box1(.22, .12, .04, ['#3b82f6', '#ffd23f', '#ef4444'][i % 3], .02); b.position.set(Math.sin(i * .8) * .25, -1.3 - i * .45, 0); kite.add(b); } g.add(at(kite, 7, 15, -22));
  grassField(g, { n: 1800, x0: -15, x1: 15, z0: 5, z1: -15, avoid: [[-20, 20, -3.1, -5.1], [2.9, 4.9, -5, -12], [.2, 7.4, -5.1, -12.2], [-12, -.4, -6.2, -13.8], [.2, 3, -.8, -2.2], [-1.8, 3, -6.2, -7.6], [-5.6, -1.9, -5, -6.2], [7, 9.8, -7.5, -8.9], [7.6, 11.2, -.6, -2.8]] });
  return { prop: [1.6, .75, -1.6], surf: .62, dome, cl, wheel, jets, ducks, kite, bf: butterflies(g, 7, [14, 2, -1, 8]), br: birds(g) };
});

defSet('classroom', DAYIN, g => {
  room(g, { floorKind: 'lino', wall: '#f7efe2', lower: '#8fc1d9' });
  const bd = new THREE.Group(); bd.add(at(tbox(7.8, 3.9, .14, TX.wood(), 1.4, '#a0764a', .03), 0, 0, 0)); bd.add(at(plane(7.4, 3.5, tmat(POSTER.chalk(), '#ffffff', { roughness: .95 })), 0, 0, .075));
  bd.add(at(box1(7.6, .1, .32, '#a0764a', .02), 0, -1.88, .18)); for (let i = 0; i < 4; i++) { const ck = cyl(.025, .025, .22, ['#ffffff', '#ffe08a', '#ffb3c7', '#8fd3ff'][i], {}, 5); ck.rotation.z = Math.PI / 2; bd.add(at(ck, -2.6 + i * .35, -1.8, .22)); }
  bd.add(at(box1(.5, .14, .2, '#2d3748', .03), 2.6, -1.76, .22)); bd.add(at(box1(.46, .06, .18, '#f6e05e', .02), 2.6, -1.67, .22)); g.add(at(bd, 0, 4.4, -6.32));
  g.add(at(plane(8.2, 1.05, tmat(POSTER.abc())), 0, 7.05, -6.3)); const hands = wallClock(g, -4.6, 6.75, -6.4, .45);
  const wcurt = inWindow(g, 6.6, 4.5, -6.4, 2.8, 3.0); for (let i = 0; i < 3; i++) plantPot(g, 5.7 + i * .9, -6.05, .42, ['#c2602e', '#3b82f6', '#f59e0b'][i], 2.82);
  g.add(at(plane(1.9, 1.15, tmat(POSTER.map())), 6.6, 7.25, -6.33));
  g.add(at(tbox(3.2, 2.5, .1, ST.cork(), 1.2, '#ffffff', .02), -6.9, 4.3, -6.33)); for (let i = 0; i < 4; i++) { const px = -7.9 + (i % 2) * 1.7 + rng() * .2, py = 4.9 - Math.floor(i / 2) * 1.15; const d = plane(.95, .95, tmat(POSTER.drawing(i))); d.rotation.z = (rng() - .5) * .12; g.add(at(d, px + .25, py, -6.27)); g.add(at(ball(.05, ['#ef4444', '#3b82f6', '#10b981', '#f59e0b'][i]), px + .25, py + .42, -6.24)); }
  g.add(at(plane(2.1, 1.3, tmat(POSTER.planets())), -6.9, 6.85, -6.33));
  // cubbies with backpacks and a fish tank
  const cb = new THREE.Group(); cb.add(at(tbox(4.2, 1.9, .9, TX.wood(), 1.4, '#d8b07a', .03), 0, .95, 0)); for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { cb.add(at(box1(.9, .72, .05, '#7a5a3a', .01), -1.55 + i * 1.03, .52 + j * .86, .43)); if (rng() < .75) { const bp = box1(.62, .6, .4, pick(['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899']), .14); cb.add(at(bp, -1.55 + i * 1.03, .54 + j * .86, .3)); } }
  g.add(at(cb, 6.5, 0, -5.9));
  const tank = new THREE.Group(); tank.add(at(box1(1.7, .14, .8, '#1f2937', .02), 0, .07, 0)); tank.add(at(box1(1.66, .16, .76, '#e8d6a8', .02), 0, .2, 0)); for (let i = 0; i < 4; i++) { const sw = new THREE.Mesh(new THREE.ConeGeometry(.08, .55 + rng() * .3, 5), mat('#2f9a3e')); sw.position.set(-.6 + i * .38, .5, -.2 + rng() * .3); tank.add(sw); }
  const tw = new THREE.Mesh(new THREE.BoxGeometry(1.64, .86, .74), new THREE.MeshStandardMaterial({ color: '#7fd0f0', transparent: true, opacity: .32, roughness: .05, depthWrite: false })); tank.add(at(tw, 0, .58, 0)); tank.add(at(box1(1.74, .08, .84, '#1f2937', .02), 0, 1.04, 0));
  const fish = []; for (let i = 0; i < 3; i++) { const f = new THREE.Group(), c = ['#ff8a1f', '#ffd23f', '#ff4d6d'][i]; const fb = sph(.09, c, {}, 8, 6); fb.scale.set(1.5, 1, .6); f.add(fb); const ft = new THREE.Mesh(new THREE.ConeGeometry(.07, .12, 4), mat(c)); ft.rotation.z = Math.PI / 2; f.add(at(ft, -.17, 0, 0)); f.userData = { o: i * 2.3, y: .4 + i * .17 }; tank.add(f); fish.push(f); }
  g.add(at(tank, 6.0, 1.9, -5.9));
  // teacher's desk with apple and globe
  const td = new THREE.Group(); td.add(at(tbox(2.8, .12, 1.3, TX.wood(), 1.4, '#9c6b3e', .03), 0, 1.15, 0)); td.add(at(tbox(.9, 1.1, 1.2, TX.wood(), 1.4, '#8a5a32', .03), .9, .55, 0)); td.add(at(box1(2.6, .9, .06, '#8a5a32', .02), 0, .7, -.55)); for (const [x, z] of [[-1.3, -.55], [-1.3, .55]]) td.add(at(box1(.12, 1.1, .12, '#6b4423', .02), x, .55, z));
  for (let k = 0; k < 3; k++) td.add(at(box1(.7, .02, .05, '#e5c07b', .01), .9, .3 + k * .32, .62));
  td.add(at(ball(.16, mat('#d62828', { roughness: .35 })), -.8, 1.37, .2)); td.add(at(cyl(.015, .015, .1, '#5a3a1a', {}, 4), -.8, 1.55, .2)); const lf = sph(.06, '#3aa84a', {}, 6, 4); lf.scale.set(1, .3, .5); td.add(at(lf, -.75, 1.56, .2));
  const et = once('earth', () => tex(256, 128, (c, w, h) => { c.fillStyle = '#2e7de0'; c.fillRect(0, 0, w, h); c.fillStyle = '#4fbf5a'; for (let i = 0; i < 9; i++) { c.beginPath(); c.ellipse(rng() * w, 20 + rng() * 90, 15 + rng() * 30, 10 + rng() * 20, rng() * 3, 0, 7); c.fill(); } c.fillStyle = '#fff'; c.fillRect(0, 0, w, 8); c.fillRect(0, h - 8, w, 8); }));
  const globe = sph(.32, mat('#ffffff', { map: et, roughness: .4 }), {}, 20, 14); globe.rotation.z = .4; td.add(at(globe, .6, 1.72, -.1)); td.add(at(cyl(.15, .2, .08, '#8a5a32', {}, 10), .6, 1.25, -.1)); td.add(at(cyl(.02, .02, .2, '#b08d57', {}, 4), .6, 1.36, -.1));
  bookStack(td, .1, 1.21, .25, 3, .9); td.add(at(cyl(.1, .09, .25, '#3b82f6', {}, 10), -.2, 1.33, -.35)); for (let i = 0; i < 4; i++) { const pn = cyl(.012, .012, .3, ['#ffd23f', '#ef4444', '#10b981', '#8b5cf6'][i], {}, 4); pn.rotation.z = (i - 1.5) * .15; td.add(at(pn, -.2 + (i - 1.5) * .03, 1.5, -.35)); }
  td.rotation.y = .12; g.add(at(td, -4.5, 0, -4.4)); chair(g, -4.3, -5.4, 0, '#6b4423');
  // pupils' desks facing the board, the helper table where things are found
  for (const x of [-4.8, -7.4, 4.8, 7.4]) for (const z of [-1.6, 1.2]) { desk(g, x, z, 0); chair(g, x, z + .78, Math.PI, pick(['#ef4444', '#3b82f6', '#10b981', '#f59e0b'])); }
  desk(g, 1.6, -1.8, 0, { items: false, top: '#d9a066' });
  for (const x of [-4.5, 0, 4.5]) { const lp = new THREE.Mesh(new THREE.PlaneGeometry(2.4, .7), new THREE.MeshBasicMaterial({ color: '#fffaf0' })); lp.rotation.x = Math.PI / 2; g.add(at(lp, x, 8.57, -2.5)); }
  const flags = bunting(g, [-8.6, 8.05, -6.05], [8.6, 8.05, -6.05], .32, 24);
  return { prop: [1.6, 1.1, -1.8], surf: 1.0, hands, fish, flags };
});

defSet('home', DAYIN, g => {
  room(g, { floorKind: 'wood', wallTex: ST.wallpaper('#f7e6d2', '#f1d8c0'), lower: '#ffffff' });
  g.add(at(box1(6.6, .04, 4.6, tmat(ST.rug('#b84a4a', '#f4d35e', '#2d4a7a')), .01), .2, .02, -2.3));
  // sofa with cushions and a sleeping cat
  const sofa = new THREE.Group(), sc = pick(['#3b6fd6', '#2f8f83', '#8a4fbf', '#d9822b']), sm = mat(sc, { roughness: .85 }), sd = mat(hex(sc, .85), { roughness: .85 });
  sofa.add(at(box(4.6, .55, 1.6, sd, .1), 0, .5, 0)); for (let i = 0; i < 3; i++) { sofa.add(at(box(1.38, .3, 1.3, sm, .14), -1.42 + i * 1.42, .92, .1)); sofa.add(at(box(1.38, 1.05, .38, sm, .16), -1.42 + i * 1.42, 1.45, -.55)); }
  for (const sx of [-1, 1]) sofa.add(at(box(.42, 1.05, 1.6, sd, .16), sx * 2.4, .85, 0)); for (const sx of [-1, 1]) for (const sz of [-1, 1]) sofa.add(at(cyl(.06, .04, .24, '#3a2616', {}, 6), sx * 2.3, .12, sz * .65));
  const p1 = box(.75, .7, .24, '#ffd23f', .14); p1.rotation.set(-.2, .3, .15); sofa.add(at(p1, -1.75, 1.38, -.25)); const p2 = box(.7, .65, .22, mat('#ffffff', { map: ST.rug('#f4d35e', '#e85d75', '#ffffff') }), .14); p2.rotation.set(-.2, -.2, -.1); sofa.add(at(p2, 1.8, 1.36, -.25));
  g.add(at(sofa, -2.3, 0, -5.3)); const cat = pet(g, -1.2, -5.15, -.4, 'cat', pick(['#f0a050', '#8a8a8a', '#2d2d2d', '#f5f5f5'])); cat.position.y = 1.07;
  for (const [x, y, w, h, k] of [[-3.7, 4.7, 1.2, 1.5, 0], [-2.2, 5.0, 1.4, 1.1, 1], [-.75, 4.6, 1.1, 1.3, 2]]) frame(g, x, y, -6.36, w, h, k === 1 ? ST.view() : POSTER.drawing(k + 3), pick(['#7a4a22', '#2b2b2b', '#b08d57']));
  // side table + lamp, window with curtains, plant
  g.add(at(tbox(.9, .9, .9, TX.wood(), 1.2, '#8a5a32', .04), .45, .45, -5.7)); g.add(at(cyl(.12, .16, .5, '#e5e7eb', {}, 10), .45, 1.15, -5.7)); g.add(at(cyl(.3, .42, .5, glowMat('#fff1c8', .8), {}, 14), .45, 1.6, -5.7));
  const curt = inWindow(g, 2.7, 4.4, -6.4, 2.8, 3.0, { curtain: pick(['#c0392b', '#2f6fbf', '#e8a33c', '#6aa84f']) });
  g.add(at(tbox(2.6, 1.15, .7, TX.wood(), 1.2, '#a0764a', .03), 2.7, .58, -6.0)); g.add(at(cyl(.16, .12, .45, '#2f6fbf', {}, 10), 2.1, 1.38, -6.0)); for (let i = 0; i < 3; i++) flower(g, 2.1 + (i - 1) * .06, -6.0, pick(FLOWERC), .35).position.y = 1.4; bookStack(g, 3.2, 1.16, -6.0, 2, .9);
  plantPot(g, 4.7, -5.7, 1.1, '#3b82f6');
  // TV corner and pendulum clock
  g.add(at(tbox(3.0, .95, .8, TX.wood(), 1.2, '#5a3a22', .03), 7.0, .48, -5.9)); g.add(at(box1(2.9, 1.7, .12, '#111111', .05), 7.0, 1.95, -6.15)); const tvTex = [0, 1, 2, 3].map(k => once('tv' + k, () => tex(256, 144, (c, w, h) => { const sky = ['#7ad3ff', '#ffb3c7', '#b9fbc0', '#ffe08a'][k]; c.fillStyle = sky; c.fillRect(0, 0, w, h); c.fillStyle = ['#4caf50', '#8b5cf6', '#3b82f6', '#ef4444'][k]; c.beginPath(); c.ellipse(w * .5, h * 1.05, w * .8, h * .45, 0, 0, 7); c.fill(); c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(40 + k * 50, 40, 18, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(170 - k * 20, 70, 24, 0, 7); c.fill(); c.fillStyle = '#222'; c.beginPath(); c.arc(162 - k * 20, 66, 4, 0, 7); c.arc(178 - k * 20, 66, 4, 0, 7); c.fill(); })));
  const tv = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 1.5), new THREE.MeshBasicMaterial({ map: tvTex[0] })); tv.userData = { tex: tvTex }; g.add(at(tv, 7.0, 1.95, -6.08)); g.add(at(box1(.5, .08, .4, '#111111', .02), 7.0, 1.0, -6.1));
  const clk = new THREE.Group(); clk.add(at(tbox(.9, 2.2, .35, TX.wood(), 1, '#6b4423', .05), 0, 0, 0)); clk.add(at(new THREE.Mesh(new THREE.CircleGeometry(.34, 20), tmat(POSTER.clock())), 0, .6, .18)); clk.add(at(box1(.6, 1.0, .05, '#2a1a10', .01), 0, -.4, .16)); g.add(at(clk, 7.0, 5.0, -6.2));
  const hands = []; for (const [L, wd] of [[.2, .05], [.28, .035]]) { const pv = at(new THREE.Group(), 7.0, 5.6, -5.99); pv.add(at(box1(wd, L, .02, '#1a1a1a', .005), 0, L / 2 - .03, 0)); g.add(pv); hands.push(pv); }
  const pend = at(new THREE.Group(), 7.0, 4.95, -5.98); pend.add(at(cyl(.015, .015, .7, metal('#b08d57'), {}, 4), 0, -.35, 0)); const bob = cyl(.13, .13, .04, metal('#d4af37'), {}, 14); bob.rotation.x = Math.PI / 2; pend.add(at(bob, 0, -.75, 0)); g.add(pend);
  // bookshelf, floor lamp, toys on the rug, the low table where things are found
  bookshelf(g, -7.6, -5.9, 2.4, 5.4, 5, '#8a5a32'); g.add(at(cyl(.25, .3, .1, '#2b2b2b', {}, 12), -5.3, .05, -5.6)); g.add(at(cyl(.035, .035, 3.6, '#2b2b2b', {}, 6), -5.3, 1.85, -5.6)); g.add(at(cyl(.36, .5, .6, glowMat('#fff1c8', .9), {}, 14), -5.3, 3.75, -5.6));
  for (let i = 0; i < 5; i++) { const b = box1(.32, .32, .32, ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6'][i], .04); b.rotation.y = rng() * .6; g.add(at(b, -3.9 + (i < 3 ? i * .36 : (i - 3) * .36 + .18), .16 + (i < 3 ? 0 : .32), -.9)); }
  const car = new THREE.Group(); car.add(at(box1(.7, .22, .36, '#ef4444', .06), 0, .2, 0)); car.add(at(box1(.36, .18, .32, '#bfe3ff', .05), -.05, .38, 0)); for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const wh = cyl(.09, .09, .06, '#111', {}, 10); wh.rotation.x = Math.PI / 2; car.add(at(wh, sx * .24, .09, sz * .19)); } car.rotation.y = .7; g.add(at(car, 3.6, 0, -.6));
  const ct = new THREE.Group(); ct.add(at(tbox(1.7, .1, 1.05, TX.wood(), 1.2, '#8a5a32', .03), 0, .65, 0)); ct.add(at(box1(1.5, .05, .9, hex('#8a5a32', .8), .02), 0, .2, 0)); for (const sx of [-1, 1]) for (const sz of [-1, 1]) ct.add(at(box1(.09, .62, .09, '#6b4423', .02), sx * .72, .31, sz * .42)); g.add(at(ct, 1.6, 0, -1.6));
  g.add(at(box1(.4, .02, .28, '#f4f4f4', .005), 2.05, .71, -1.45));
  return { prop: [1.6, .78, -1.6], surf: .7, curt, tv, hands, pend, pets: [cat] };
});

defSet('school', { ...DAYIN, sky: '#dfe8ee', hemi: '#f4f8ff', sun: '#fff6e8' }, g => {
  room(g, { floorKind: 'lino', wall: '#e9eef2', lower: '#4f7cac' });
  const lk = c => once('lk' + c, () => tex(64, 256, (x, w, h) => { x.fillStyle = c; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(0,0,0,.35)'; for (let i = 0; i < 6; i++) x.fillRect(14, 22 + i * 9, 36, 4); for (let i = 0; i < 6; i++) x.fillRect(14, 200 + i * 9, 36, 4);
    x.fillStyle = 'rgba(255,255,255,.18)'; x.fillRect(4, 4, 4, h - 8); x.fillStyle = '#d9dde2'; x.fillRect(46, 120, 8, 26); x.fillStyle = '#fff'; x.fillRect(22, 90, 20, 12); x.strokeStyle = 'rgba(0,0,0,.4)'; x.lineWidth = 4; x.strokeRect(2, 2, w - 4, h - 4); }));
  const lcol = pick(['#2f6fbf', '#c0392b', '#2e7d32', '#e08a1e']);
  for (const [x0, n] of [[-8.6, 8], [3.2, 7]]) for (let i = 0; i < n; i++) { const l = box1(.76, 4.6, .7, mat('#ffffff', { map: lk(i % 5 === 3 ? '#facc15' : lcol), roughness: .45, metalness: .25 }), .03); g.add(at(l, x0 + .39 + i * .78, 2.3, -6.0)); }
  g.add(at(box1(6.4, .2, .9, '#3a4a5a', .02), -5.5, 4.7, -5.98)); g.add(at(box1(5.6, .2, .9, '#3a4a5a', .02), 5.95, 4.7, -5.98));
  // trophy case
  const tc = new THREE.Group(), tw = tmat(TX.wood(), '#8a5a32'); tc.add(at(box1(4.6, 1.4, 1.0, tw, .04), 0, .7, 0)); for (const sx of [-1, 1]) tc.add(at(box1(.16, 2.9, 1.0, tw, .03), sx * 2.22, 2.85, 0)); tc.add(at(box1(4.6, .2, 1.0, tw, .03), 0, 4.35, 0)); tc.add(at(box1(4.4, 2.8, .05, '#2a3f5f', .01), 0, 2.85, -.45));
  for (const y of [1.45, 2.85]) tc.add(at(box1(4.3, .05, .9, '#d8f1ff', .01), 0, y, 0)); tc.add(at(box1(4.2, .06, .1, glowMat('#fff4d6', 1.4), .02), 0, 4.2, .3));
  const gm = mat('#ffc93c', { metalness: .8, roughness: .22, emissive: '#7a4a00', emissiveIntensity: .25 }), sv = mat('#d9dde2', { metalness: .8, roughness: .25 });
  const cup = (x, y, s, m) => { const t = new THREE.Group(); t.add(at(box1(.34, .14, .34, '#2a1a10', .02), 0, .07, 0)); t.add(at(cyl(.04, .06, .22, m, {}, 8), 0, .25, 0)); const c = new THREE.Mesh(new THREE.LatheGeometry([0, .1, .16, .2, .21].map((r, i) => new THREE.Vector2(r, i * .09)), 14), m); t.add(at(c, 0, .36, 0)); for (const sx of [-1, 1]) { const h = new THREE.Mesh(new THREE.TorusGeometry(.08, .02, 6, 12), m); h.rotation.y = Math.PI / 2; t.add(at(h, sx * .22, .56, 0)); } t.scale.setScalar(s); tc.add(at(t, x, y, 0)); };
  cup(-1.5, 1.48, 1.2, gm); cup(-.5, 1.48, .9, sv); cup(.6, 1.48, 1.45, gm); cup(1.6, 1.48, 1.0, mat('#cd7f32', { metalness: .7, roughness: .3 })); for (const x of [-1.2, 1.3]) { const md = cyl(.18, .18, .04, gm, {}, 16); md.rotation.x = Math.PI / 2; tc.add(at(md, x, 3.4, -.3)); tc.add(at(box1(.1, .5, .02, '#2563eb', .01), x, 3.75, -.32)); }
  tc.add(at(plane(1.3, .9, tmat(POSTER.drawing(2))), 0, 3.5, -.4));
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 2.8), new THREE.MeshStandardMaterial({ color: '#dff4ff', transparent: true, opacity: .16, roughness: .05, depthWrite: false })); tc.add(at(glass, 0, 2.85, .5));
  g.add(at(tc, -.2, 0, -5.8));
  g.add(at(plane(6.6, 1.2, tmat(POSTER.sign('¡VAMOS EQUIPO!', '#c0392b', '#ffffff'))), -.2, 6.6, -6.3)); const hands = wallClock(g, -5.6, 6.4, -6.4, .5);
  g.add(at(tbox(3.6, 2.2, .1, ST.cork(), 1.2, '#ffffff', .02), 5.9, 6.25, -6.33)); for (let i = 0; i < 3; i++) { const d = plane(.9, .9, tmat(POSTER.drawing(i + 6))); d.rotation.z = (rng() - .5) * .14; g.add(at(d, 4.8 + i * 1.1, 6.3, -6.27)); }
  for (let i = 0; i < 6; i++) { const pn = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, .35, 0, 0, -.35, 0, 1.3, 0, 0], 3)), mat(['#c0392b', '#2f6fbf', '#ffd23f'][i % 3], { side: THREE.DoubleSide })); pn.geometry.computeVertexNormals(); pn.rotation.y = Math.PI / 2; g.add(at(pn, 8.75, 6.6, -4 + i * 1.6)); }
  const tb = new THREE.Group(); tb.add(at(tbox(1.8, .1, 1.0, TX.wood(), 1.2, '#c89b6d', .03), 0, .85, 0)); for (const sx of [-1, 1]) for (const sz of [-1, 1]) tb.add(at(cyl(.04, .04, .8, metal('#8a939e'), {}, 6), sx * .78, .4, sz * .4)); g.add(at(tb, 1.6, 0, -1.8));
  bench(g, -5.0, -3.8, .15, '#2f6fbf'); trashBin(g, 6.4, -4.6, '#6b7280'); for (const x of [-4.5, 0, 4.5]) { const lp = new THREE.Mesh(new THREE.PlaneGeometry(2.4, .7), new THREE.MeshBasicMaterial({ color: '#fffaf0' })); lp.rotation.x = Math.PI / 2; g.add(at(lp, x, 8.57, -2.5)); }
  return { prop: [1.6, 1, -1.8], surf: .9, hands };
});

// ---------- adventure places: forest, coast, library, attic, desert, snow, beach, museum, moon, city ----------
GROUNDS.beach = { tex: TX.sand, tile: 6, vary: .16 };
GROUNDS.marble = { tex: ST.marble, tile: 3.2, vary: .04 };
GROUNDS.snowflat = { tex: TX.snow, tile: 7, vary: .1 };
const OUT = (o = {}) => ({ sky: '#7ec8ff', fog: ['#cfefff', 38, 140], hemi: '#ffffff', ground: '#6a8a5a', hi: 1.15, sun: '#fff3d6', si: 2.5, sp: [8, 14, 6], day: true, dark: true, rim: '#fff4dc', ri: 1.8, ...o });
function ribbon(g, pts, w = 1.8, t = TX.dirt(), c = '#c2a27a', y = .02) {   // a path strip following points (near → far)
  const pos = [], idx = [];
  pts.forEach(([x, z], i) => { const [x0, z0] = pts[Math.max(0, i - 1)], [x1, z1] = pts[Math.min(pts.length - 1, i + 1)]; let dx = x1 - x0, dz = z1 - z0; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L; const ww = w * (.85 + .3 * vnoise(i * .7, 3));
    pos.push(x - dz * ww / 2, y, z + dx * ww / 2, x + dz * ww / 2, y, z - dx * ww / 2); if (i) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  if (geo.attributes.normal.getY(0) < 0) { geo.setIndex(idx.map((v, i) => idx[i - (i % 3) + [0, 2, 1][i % 3]])); geo.computeVertexNormals(); }
  worldUV(geo, 1.6); const m = new THREE.Mesh(geo, tmat(t, c, { roughness: .95 })); m.receiveShadow = true; g.add(m); return m;
}
function fern(g, x, z, s = 1, c = '#3f8f3a') { const f = new THREE.Group(), m = [leafMat(c), leafMat(hex(c, 1.2))]; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + rng() * .3, lf = sph(.5, m[i % 2], {}, 6, 4); lf.scale.set(.12, .06, 1); lf.rotation.order = 'YXZ'; lf.rotation.set(-.55, a, 0); f.add(at(lf, Math.sin(a) * .42, .32, Math.cos(a) * .42)); } f.scale.setScalar(s); g.add(at(f, x, 0, z)); return f; }
function forestTrees(g, n, avoid, colors = ['#2f8a3c', '#3c9a44', '#4aa84a'], snowy = false, pineShare = .45) {
  for (let i = 0, tries = 0; i < n && tries < n * 10; tries++) { const x = (rng() - .5) * 46, z = 3 - rng() * 40;
    if (Math.abs(x - .2) < 3.4 && z > -11) continue; if (avoid.some(([a, b, c, d]) => x > a && x < b && z < c && z > d)) continue;
    const pine = rng() < pineShare; tree(g, x, z, .8 + rng() * .75, pine ? 'pine' : 'round', pine ? [hex(colors[0], .85), hex(colors[1], .8)] : colors, snowy); i++; } }
function leavesFalling(g, n = 18, cols = ['#e8a33c', '#d9622b', '#f2c94c', '#7cb342']) { const arr = [], geo = new THREE.BufferGeometry(); { const T = [0, .09, 0], B = [0, -.085, 0], M = [0, -.005, 0], v = []; for (const sx of [-1, 1]) { const L1 = [sx * .05, .025, .014], L2 = [sx * .034, -.045, .01]; v.push(...T, ...L1, ...M, ...M, ...L1, ...L2, ...M, ...L2, ...B); }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.computeVertexNormals(); }
  for (let i = 0; i < n; i++) { const l = new THREE.Mesh(geo, mat(pick(cols), { side: THREE.DoubleSide, roughness: .8 })); l.userData = { x: (rng() - .5) * 12, z: 1.5 - rng() * 8, s: .05 + rng() * .06, o: rng() }; g.add(l); arr.push(l); } return arr; }
function rays(g, pts, c = '#fff6d8', op = .07) { const arr = []; for (const [x, z, rz] of pts) { const r = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 9), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false })); r.rotation.set(0, .3, rz); r.userData.op = op; g.add(at(r, x, 4.2, z)); arr.push(r); } return arr; }
function seaAndShore(g, color, z0 = -16, amp = .2) {   // sand ends at the shoreline; a sloping sea bed under the waves makes the waterline move like real surf
  const sand = floor(g, 'beach', 120); sand.position.z = 60 + z0;
  const th = Math.atan2(1.2, 12), bed = new THREE.Mesh(new THREE.PlaneGeometry(260, 12.06), mat('#b89660', { roughness: .6 })); bed.rotation.x = -Math.PI / 2 - th; g.add(at(bed, 0, -.6, z0 - 6));
  const sea = water(g, 170, 120, 0, -.06, z0 - 59, color, amp, { rep: 26, flow: .012 });
  const wet = new THREE.Mesh(new THREE.PlaneGeometry(260, 2.4), mat('#c8a46a', { roughness: .35 })); wet.rotation.x = -Math.PI / 2; wet.receiveShadow = true; g.add(at(wet, 0, .008, z0 + 1.1));
  const foam = []; for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.PlaneGeometry(120, .45), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .8, depthWrite: false })); f.rotation.x = -Math.PI / 2; f.userData.z0 = z0 - .6; g.add(at(f, 0, .12, z0)); foam.push(f); }
  return { sea, foam };
}
// palm frond: one drooping, V-folded blade with cut-out leaflets (alpha-tested texture), swaying with the wind shader
const frondGeo = () => once('frondGeo', () => { const L = 2.7, geo = new THREE.PlaneGeometry(L, 1.15, 12, 2); geo.translate(L / 2, 0, 0); geo.rotateX(-Math.PI / 2); const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), k = x / L; p.setZ(i, z * (1 - k * .5)); p.setY(i, -k * k * 1.1 - Math.abs(z) * .38); } geo.computeVertexNormals(); return geo; });
const frondMat = () => once('frondMat', () => windLeaf(new THREE.MeshStandardMaterial({ roughness: .8, side: THREE.DoubleSide, alphaTest: .5, map: tex(256, 64, (c, w, h) => {
  for (let i = 0; i < 27; i++) { const x = 4 + i * 9.2, len = 36 * (1 - i / 31); for (const s of [-1, 1]) { c.fillStyle = (i + (s > 0 ? 1 : 0)) % 2 ? '#3f9e3b' : '#52b448'; c.save(); c.translate(x, h / 2); c.rotate(s * .78); c.beginPath(); c.ellipse(len * .52, 0, len * .55, 3.4, 0, 0, 7); c.fill(); c.restore(); } }
  c.strokeStyle = '#2f6e28'; c.lineWidth = 4; c.beginPath(); c.moveTo(0, h / 2); c.lineTo(w - 6, h / 2); c.stroke(); }) })));
function palm(g, x, z, s = 1, lean = .25) { const p = new THREE.Group(), bm = mat('#ffffff', { map: once('palmbark', () => tex(64, 64, (c) => { c.fillStyle = '#b48a5e'; c.fillRect(0, 0, 64, 64); for (let i = 0; i < 4; i++) { c.fillStyle = '#7a5a3a'; c.fillRect(0, i * 16, 64, 4); c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(0, i * 16 + 5, 64, 3); } }, [3, 1])), roughness: .9 });
  let px = 0, py = 0; for (let i = 0; i < 9; i++) { const b = lean * (i / 8) * (i / 8) * 1.4, dx = Math.sin(b), dy = Math.cos(b); const seg = cyl(.2 - i * .008, .25 - i * .008, .76, bm, {}, 8); seg.rotation.z = -b; p.add(at(seg, px + dx * .35, py + dy * .35, 0)); px += dx * .7; py += dy * .7; }
  for (let k = 0; k < 10; k++) { const f = new THREE.Mesh(frondGeo(), frondMat()); f.castShadow = f.receiveShadow = true; f.rotation.set(0, k / 10 * 6.283 + rng() * .35, k % 3 === 0 ? .4 : -.05 - rng() * .22); f.scale.setScalar(.9 + rng() * .25); p.add(at(f, px, py, 0)); }
  for (let k = 0; k < 3; k++) p.add(at(ball(.16, '#6b4423'), px + Math.cos(k * 2.1) * .22, py - .25, Math.sin(k * 2.1) * .22)); p.scale.setScalar(s); p.rotation.y = rng() * 6; g.add(at(p, x, 0, z)); return p; }
function starfish(g, x, z, c) { const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283, r = i % 2 ? .07 : .19; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(r, 0); }
  const geo = new THREE.ExtrudeGeometry(sh, { depth: .03, bevelEnabled: true, bevelThickness: .02, bevelSize: .02, bevelSegments: 1 }); geo.rotateX(-Math.PI / 2); const m = new THREE.Mesh(geo, mat(c, { roughness: .8 })); m.rotation.y = rng() * 6; m.receiveShadow = true; g.add(at(m, x, .01, z)); return m; }
function mound(g, x, z, c, r = .85, t = null, k = .33) { const geo = new THREE.SphereGeometry(r, 16, 10, 0, 6.283, 0, Math.PI / 2); geo.scale(1, k, 1); if (t) worldUV(geo, 2.5); const m = new THREE.Mesh(geo, t ? tmat(t, c, { roughness: .95 }) : mat(c, { roughness: .95 })); m.castShadow = m.receiveShadow = true; g.add(at(m, x, 0, z)); return m; }
function flatRock(g, x, z, top, c, s = 1) { const m = mat(c, { flatShading: true, roughness: .9 }), b = blob(1, m, {}, 1); b.scale.set(s, top * .9, s * .85); g.add(at(b, x, top * .1, z)); const cap = new THREE.Mesh(new THREE.CylinderGeometry(s * .62, s * .7, .1, 9), m); cap.castShadow = cap.receiveShadow = true; g.add(at(cap, x, top - .05, z)); return b; }

defSet('forest', OUT({ fog: ['#b8dcf0', 24, 105], ground: '#4a7a3a', hi: 1.1, si: 2.4 }), g => {
  floor(g, 'grass'); const dome = skyDome(g, '#3d8fe0', '#bfe6ff'); const cl = clouds(g, 6); hills(g, '#4f8f45', 9, 100);
  const pts = []; for (let i = 0; i < 16; i++) pts.push([-.3 + Math.sin(i * .45) * .9, 5 - i * 1.9]); ribbon(g, pts, 2.1);
  for (const [x, z] of pts) for (const s of [-1, 1]) if (rng() < .5) rock(g, x + s * (1.15 + rng() * .3), z + rng(), .35, '#8f948a');
  forestTrees(g, 46, [[.6, 2.6, -.6, -2.6]]); tree(g, -3.9, -6.5, 1.25, 'round', ['#2f8a3c', '#3c9a44', '#4aa84a']); tree(g, 4.8, -7.8, 1.35, 'pine', ['#2a7a44', '#357f4a']); tree(g, -5.6, -1.2, 1.1, 'pine', ['#2a7a44', '#357f4a']); tree(g, 6.4, -2.2, 1.2, 'round', ['#2f8a3c', '#3c9a44', '#4aa84a']);
  stump(g, 1.5, -1.6, .55, .5); for (const [x, z, s, c] of [[2.25, -1.15, .9, '#e53935'], [2.4, -2.1, .6, '#e53935'], [.8, -2.2, .7, '#f59e0b'], [-2.9, -3.6, 1.1, '#e53935'], [-3.3, -3.2, .7, '#e53935'], [3.6, -4.8, .9, '#f59e0b']]) mushroom(g, x, z, s, c);
  log(g, -4.3, -3.9, 3.2, .36, .5); for (const [x, z, s] of [[-2.6, -1.2, 1.1], [3.4, -.6, .9], [-4.6, .8, 1.2], [4.4, -3.2, 1.1], [-1.9, -5.2, .9], [2.9, -6.4, 1]]) fern(g, x, z, s);
  for (const [x, z, s] of [[-6.5, -4.5, 1.3], [7.2, -5.2, 1.2], [-7.5, .2, 1.1], [7.6, .6, 1.2]]) bush(g, x, z, s, '#3a8f42', false);
  for (const [x, z] of [[-3.4, .9], [4.2, 1.5], [-5.4, -6.4], [5.4, -9]]) { const r = rock(g, x, z, .9, '#8a8f88'); const ms = blob(.35, mat('#5f9e48', { flatShading: true }), {}, 0); ms.scale.y = .35; g.add(at(ms, x, .3, z)); }
  grassField(g, { n: 1500, x0: -12, x1: 12, z0: 4.5, z1: -14, color: '#4fa845', avoid: [[-1.3, .9, 6, -30], [.85, 2.15, -.95, -2.25]] });
  return { prop: [1.5, .55, -1.6], surf: .5, ff: fireflies(g, '#fff6a0', 40), dome, cl, leaves: leavesFalling(g), rays: rays(g, [[-4.5, -8, .35], [4.2, -10, .3], [-1.5, -14, .4]]), br: birds(g, 4) };
});

defSet('coast', OUT({ fog: ['#cfefff', 40, 150], ground: '#c0a870' }), g => {
  const dome = skyDome(g, '#3d8fe0', '#cfefff'); const cl = clouds(g, 8); const { foam } = seaAndShore(g, '#2a8fd8', -15, .24);
  const lh = new THREE.Group(); for (let i = 0; i < 8; i++) rock(lh, (rng() - .5) * 5, (rng() - .5) * 4, 2.2, '#5f5a52');
  for (let i = 0; i < 6; i++) lh.add(at(cyl(1.35 - i * .1, 1.45 - i * .1, 1.8, i % 2 ? '#f4f4f4' : '#d33a3a', {}, 20), 0, 1.4 + .9 + i * 1.8, 0));
  lh.add(at(cyl(1.6, 1.6, .25, '#2a2a2a', {}, 20), 0, 12.4, 0)); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; lh.add(at(cyl(.04, .04, .7, '#2a2a2a', {}, 4), Math.cos(a) * 1.55, 12.85, Math.sin(a) * 1.55)); }
  lh.add(at(cyl(1.0, 1.0, 1.4, glowMat('#fff4b0', 1.3), {}, 16), 0, 13.25, 0)); lh.add(at(new THREE.Mesh(new THREE.ConeGeometry(1.35, 1.2, 16), mat('#2a2a2a')), 0, 14.55, 0)); lh.add(at(ball(.2, '#2a2a2a'), 0, 15.2, 0));
  const beam = new THREE.Mesh(new THREE.ConeGeometry(2.6, 28, 24, 1, true), new THREE.MeshBasicMaterial({ color: '#fff3b0', transparent: true, opacity: .14, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); beam.rotation.z = Math.PI / 2; beam.position.x = 14; const piv = at(new THREE.Group(), 0, 13.25, 0); piv.add(beam); lh.add(piv);
  lh.traverse(o => { if (o.isMesh) o.castShadow = true; }); g.add(at(lh, -7, 0, -15));
  const pier = new THREE.Group(), pw = tmat(TX.wood(), '#9a7450'); for (let i = 0; i < 22; i++) pier.add(at(box1(2.6, .14, .42, pw, .02), 0, 1.0, -i * .48)); for (let i = 0; i < 6; i++) for (const sx of [-1, 1]) pier.add(at(cyl(.12, .14, 2.2, barkMat(), {}, 6), sx * 1.25, .3, -i * 2.0)); g.add(at(pier, 7.5, 0, -13.5));
  const boat = new THREE.Group(); boat.add(at(box1(3.4, .9, 1.4, '#f4f4f4', .3), 0, .3, 0)); boat.add(at(box1(3.5, .2, 1.5, '#2563eb', .08), 0, .78, 0)); boat.add(at(cyl(.06, .06, 4.2, '#8a5a32', {}, 6), .2, 2.8, 0));
  const sail = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 3.6, 0, 1.8, 0, 0], 3)), mat('#fff8e7', { side: THREE.DoubleSide })); sail.geometry.computeVertexNormals(); boat.add(at(sail, .3, 1.0, .02)); boat.userData = { o: 1.3, yaw: .4 }; g.add(at(boat, 14, 0, -32));
  for (let i = 0; i < 12; i++) rock(g, (rng() - .5) * 22, -4 - rng() * 9, .9 + rng(), pick(['#6f6a62', '#827c72', '#5f5a52']));
  flatRock(g, 1.5, -1.6, .75, '#8a847c');
  for (let i = 0; i < 14; i++) { const sh = new THREE.Mesh(new THREE.ConeGeometry(.08, .2, 6), mat(pick(['#ffe4e1', '#fff3d6', '#f8c8a0']))); sh.rotation.x = Math.PI / 2; g.add(at(sh, (rng() - .5) * 12, .05, -1 - rng() * 10)); }
  log(g, -3.6, -6.2, 3.4, .3, .9); grassField(g, { n: 600, x0: -14, x1: 14, z0: 5, z1: 1.5, color: '#b5b866', h: .45 });
  return { prop: [1.5, .85, -1.6], surf: .75, beam: piv, dome, cl, foam, boats: [boat], br: birds(g, 6, '#f2f2f2') };
});

defSet('beach', OUT({ sky: '#ff9a6b', fog: ['#ffc59a', 40, 150], hemi: '#ffe0c8', ground: '#e0b080', sun: '#ffd0a0', si: 2.3, sp: [-10, 8, -6], rim: '#ffcf9a', ri: 2.2 }), g => {
  const dome = skyDome(g, '#ff7a5a', '#ffc59a'); const cl = clouds(g, 5); const { foam } = seaAndShore(g, '#2bb0c8', -14, .2);
  palm(g, -4.4, -3.8, 1.05, .35); palm(g, 5.4, -5.6, 1.15, .3); palm(g, -9, -8, 1.2, .4); palm(g, 10.5, -3, 1.0, .25);
  const um = once('umb', () => tex(256, 32, (c) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#ffffff' : '#ef4444'; c.fillRect(i * 32, 0, 32, 32); } }));
  const ub = new THREE.Group(); ub.add(at(cyl(.05, .05, 3.2, '#e5e7eb', {}, 6), 0, 1.6, 0)); const cone = new THREE.Mesh(new THREE.ConeGeometry(1.9, .8, 16, 1, true), mat('#ffffff', { map: um, side: THREE.DoubleSide })); cone.castShadow = true; ub.add(at(cone, 0, 3.1, 0)); ub.rotation.z = .12; g.add(at(ub, -2.6, 0, -5.4));
  const tw = once('towel', () => tex(64, 128, (c) => { for (let i = 0; i < 8; i++) { c.fillStyle = ['#3b82f6', '#ffffff', '#facc15', '#ffffff'][i % 4]; c.fillRect(0, i * 16, 64, 16); } })); const tl = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2.4), mat('#ffffff', { map: tw })); tl.rotation.set(-Math.PI / 2, 0, .3); tl.receiveShadow = true; g.add(at(tl, -2.3, .02, -4.6));
  const sc = new THREE.Group(); sc.add(at(cyl(.7, .8, .5, '#e8c98a', {}, 10), 0, .25, 0)); sc.add(at(cyl(.45, .55, .45, '#e8c98a', {}, 10), 0, .72, 0)); for (const [x, z] of [[-.75, -.75], [.75, -.75], [-.75, .75], [.75, .75]]) { sc.add(at(cyl(.22, .25, .9, '#e8c98a', {}, 8), x, .45, z)); sc.add(at(new THREE.Mesh(new THREE.ConeGeometry(.26, .4, 8), mat('#e8c98a')), x, 1.1, z)); } sc.add(at(cyl(.02, .02, .5, '#8a5a32', {}, 4), 0, 1.2, 0)); sc.add(at(box1(.3, .18, .02, '#ef4444', .01), .15, 1.38, 0)); g.add(at(sc, 3.6, 0, -4.4));
  const bb = sph(.32, mat('#ffffff', { map: once('bball', () => tex(128, 64, (c) => { ['#ef4444', '#ffffff', '#3b82f6', '#ffffff', '#facc15', '#ffffff'].forEach((k, i) => { c.fillStyle = k; c.fillRect(i * 128 / 6, 0, 128 / 6 + 1, 64); }); })) }), {}, 16, 12); g.add(at(bb, -.9, .32, -4.2));
  const crab = new THREE.Group(), cm = mat('#e4572e'); const cb = sph(.22, cm, {}, 10, 8); cb.scale.set(1.3, .5, 1); crab.add(at(cb, 0, .15, 0)); for (const s of [-1, 1]) { crab.add(at(ball(.09, cm), s * .32, .2, .18)); crab.add(at(ball(.035, '#111'), s * .08, .3, .16)); for (let k = 0; k < 3; k++) { const lg = box1(.26, .04, .04, cm, .01); lg.position.set(s * .25, .08, -.1 + k * .1); lg.rotation.z = s * -.5; lg.userData.leg = true; crab.add(lg); } }
  crab.userData = { x: 3.2 }; g.add(at(crab, 3.2, 0, -2.8));
  mound(g, 1.5, -1.6, '#f6e2b8', .85, TX.sand(), .42); for (let i = 0; i < 8; i++) starfish(g, (rng() - .5) * 12, -2.5 - rng() * 9, pick(['#ff8a5b', '#ffb84d', '#ff6f9c']));
  return { prop: [1.5, .4, -1.6], surf: .36, sunAt: [-40, 14, -250, 130], dome, cl, foam, crab, br: birds(g, 5, '#f2f2f2') };
});

defSet('desert', OUT({ sky: '#ffb36b', fog: ['#ffcf98', 40, 150], hemi: '#fff2d8', ground: '#d9a654', hi: 1.1, sun: '#ffe1a8', si: 2.6, sp: [10, 12, 4], rim: '#ffd9a0' }), g => {
  floor(g, 'sand'); const dome = skyDome(g, '#ff8a4a', '#ffd9a0'); const cl = clouds(g, 4);
  for (let i = 0; i < 12; i++) { const R = 7 + rng() * 9, geo = new THREE.SphereGeometry(R, 28, 10, 0, 6.283, 0, Math.PI / 2); geo.scale(1, .26 + rng() * .1, .5); worldUV(geo, 6); const d = new THREE.Mesh(geo, tmat(TX.sand(), '#f3dcaa', { roughness: 1 })); d.rotation.y = (rng() - .5) * .8; d.receiveShadow = true; g.add(at(d, (rng() - .5) * 100, -.3, -24 - rng() * 46)); }
  const rockT = once('mesa', () => tex(64, 256, (c) => { for (let y = 0; y < 256; y += 4) { c.fillStyle = hex('#c0603a', .8 + .35 * Math.abs(Math.sin(y * .09)) + rng() * .06); c.fillRect(0, y, 64, 4); } }));
  for (const [x, z, w, h] of [[-38, -85, 22, 18], [30, -95, 30, 24], [-5, -110, 18, 14], [55, -70, 14, 10]]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(w * .45, w * .6, h, 9), mat('#ffffff', { map: rockT, flatShading: true })); g.add(at(m, x, h / 2 - 1, z)); }
  const cactus = (x, z, s) => { const c = new THREE.Group(), m = mat('#3e9a4a', { roughness: .6 }); c.add(at(box(.7, 3.4, .7, m, .32), 0, 1.7, 0)); c.add(at(ball(.35, m), 0, 3.4, 0));
    for (const [sx, y, h] of [[-1, 1.6, 1.3], [1, 2.1, 1.0]]) { c.add(at(box(.75, .45, .45, m, .2), sx * .55, y, 0)); c.add(at(box(.45, h, .45, m, .2), sx * .85, y + h / 2, 0)); }
    for (let i = 0; i < 3; i++) c.add(at(ball(.09, '#ff7ac8'), (i - 1) * .18, 3.68, .1)); c.scale.setScalar(s); c.rotation.y = rng() * 3; g.add(at(c, x, 0, z)); };
  cactus(-3.8, -3.4, 1); cactus(4.8, -6.4, 1.3); cactus(-8, -12, 1.5); cactus(9, -14, 1.2); cactus(-12, -5, 1.1);
  for (const [x, z] of [[-1.8, -4.6], [2.9, -3.2], [6, -2], [-5.5, -1.5]]) { const b = sph(.35, mat('#4caf50'), {}, 10, 8); b.scale.y = .8; g.add(at(b, x, .28, z)); g.add(at(ball(.08, '#ff4d8d'), x, .58, z)); }
  for (let i = 0; i < 12; i++) rock(g, (rng() - .5) * 24, -2 - rng() * 14, .9, pick(['#b9774a', '#a8683f', '#c98a5a']));
  flatRock(g, 1.5, -1.6, .35, '#c98a5a', .85);
  const tumble = []; for (let i = 0; i < 2; i++) { const t = new THREE.Group(); for (let k = 0; k < 6; k++) { const r = new THREE.Mesh(new THREE.TorusGeometry(.45, .035, 4, 14), mat('#9a7a4a', { roughness: 1 })); r.rotation.set(rng() * 3, rng() * 3, 0); r.castShadow = true; t.add(r); } t.userData = { s: 2.6 + i, o: i * 23, z: -3.5 - i * 4 }; g.add(t); tumble.push(t); }
  const circ = birds(g, 3, '#3a2a22'); circ.forEach((b, i) => b.userData = { x: -2 + i * 3, y: 16 + i * 2, z: -18, r: 5 + i * 1.5, s: .5 + i * .1, o: i * 2 });
  return { prop: [1.5, .4, -1.6], surf: .35, sunAt: [24, 28, -240, 110], dome, cl, tumble, circ };
});

defSet('snow', OUT({ sky: '#9ad0ff', fog: ['#e4f2ff', 36, 140], ground: '#b0c0d8' }), g => {
  floor(g, 'snow'); const dome = skyDome(g, '#5a9ae8', '#e4f2ff'); const cl = clouds(g, 7); hills(g, '#f2f7ff', 9, 105);
  forestTrees(g, 34, [[1.8, 11.5, -8, -15.8], [-12, -3, -6.5, -12.5], [-5.5, -1.5, -2.5, -5.5], [4.5, 7, -2.5, -4.5]], ['#2f7d4a', '#3a8f55', '#46a060'], true, .85);
  const cab = new THREE.Group(), lm = tmat(TX.bark(), '#a0764a'), pk = Math.atan2(1.9, 2.2);
  for (let r = 0; r < 9; r++) for (const [w, x, z, ry] of [[6.4, 0, 2.2, 0], [6.4, 0, -2.2, 0], [4.8, 3.1, 0, Math.PI / 2], [4.8, -3.1, 0, Math.PI / 2]]) { const lg = cyl(.24, .24, w, lm, {}, 8); lg.rotation.set(0, ry, Math.PI / 2); cab.add(at(lg, x, .25 + r * .45, z)); }
  const gs = new THREE.Shape([new THREE.Vector2(-2.3, 0), new THREE.Vector2(2.3, 0), new THREE.Vector2(0, 2.0)]), gg = new THREE.ExtrudeGeometry(gs, { depth: .4, bevelEnabled: false }); gg.rotateY(Math.PI / 2); gg.translate(-.2, 0, 0); worldUV(gg, 1.2);
  for (const sx of [-1, 1]) { const gm = new THREE.Mesh(gg, tmat(TX.wood(), '#8a6040')); gm.castShadow = gm.receiveShadow = true; cab.add(at(gm, sx * 3.1, 4.0, 0)); }
  for (const s of [-1, 1]) { const rf = box1(7.4, .28, 3.7, mat('#6a3f24'), .05); rf.rotation.x = s * pk; cab.add(at(rf, 0, 4.86, s * 1.375)); const sn = box1(7.5, .22, 3.75, mat('#ffffff', { roughness: .8 }), .1); sn.rotation.x = s * pk; cab.add(at(sn, 0, 5.04, s * 1.53)); }
  cab.add(at(box1(1.3, 2.4, .12, '#5a3a22', .03), .4, 1.2, 2.47)); cab.add(at(ball(.07, metal('#c9a227')), .9, 1.25, 2.56));
  for (const x of [-1.9, 2.3]) { cab.add(at(box1(1.25, 1.15, .08, '#4a2e1a', .02), x, 2.15, 2.45)); cab.add(at(box1(1.0, .9, .06, glowMat('#ffd27a', 1.1), .01), x, 2.15, 2.5)); cab.add(at(box1(1.0, .06, .07, '#4a2e1a', .01), x, 2.15, 2.53)); cab.add(at(box1(.06, .9, .07, '#4a2e1a', .01), x, 2.15, 2.53)); cab.add(at(box1(1.4, .12, .3, '#ffffff', .05), x, 1.55, 2.55)); }
  cab.add(at(tbox(.9, 3.8, .9, ST.stone(), 1.4), -2.2, 5.4, -.8)); cab.add(at(box1(1.0, .12, 1.0, '#ffffff', .05), -2.2, 7.35, -.8)); cab.rotation.y = -.35; g.add(at(cab, 6.2, 0, -12));
  cab.updateMatrixWorld(true); const top = new THREE.Vector3(-2.2, 7.5, -.8).applyMatrix4(cab.matrixWorld); const smoke = []; for (let i = 0; i < 7; i++) { const p = new THREE.Mesh(new THREE.IcosahedronGeometry(.45, 1), new THREE.MeshStandardMaterial({ color: '#f4f4f4', transparent: true, roughness: 1, depthWrite: false })); p.userData = { o: top.clone(), k: i / 7 }; g.add(p); smoke.push(p); }
  const wp = new THREE.Group(); for (let r = 0; r < 3; r++) for (let k = 0; k < 4 - r; k++) { const lg = cyl(.18, .18, 1.4, lm, {}, 8); lg.rotation.x = Math.PI / 2; wp.add(at(lg, (k - (3 - r) / 2) * .37, .18 + r * .32, 0)); } wp.add(at(box1(1.3, .14, 1.4, mat('#ffffff', { roughness: .8 }), .06), 0, 1.08, 0)); wp.rotation.y = -.35; g.add(at(wp, 10.4, 0, -9.6));
  const sm = new THREE.Group(), sw = mat('#ffffff', { roughness: .85 }); [[1.0, .9], [.75, 2.3], [.55, 3.3]].forEach(([r, y]) => sm.add(at(sph(r, sw, {}, 18, 12), 0, y, 0)));
  for (const s of [-1, 1]) { sm.add(at(ball(.07, '#151515'), s * .2, 3.45, .5)); const arm = cyl(.035, .05, 1.4, '#6b4423', {}, 5); arm.rotation.z = s * 1.0; sm.add(at(arm, s * 1.15, 2.6, 0)); } for (let i = 0; i < 3; i++) sm.add(at(ball(.07, '#151515'), 0, 2.0 + i * .32, .74 - i * .03));
  const nose = new THREE.Mesh(new THREE.ConeGeometry(.08, .45, 8), mat('#ff8a1f')); nose.rotation.x = Math.PI / 2; sm.add(at(nose, 0, 3.3, .72)); const sc = new THREE.Mesh(new THREE.TorusGeometry(.52, .13, 8, 18), mat('#e53935')); sc.rotation.x = Math.PI / 2; sm.add(at(sc, 0, 2.85, 0)); sm.add(at(box1(.25, .7, .1, '#e53935', .04), .3, 2.5, .48));
  sm.add(at(cyl(.4, .4, .08, '#151515', {}, 14), 0, 3.8, 0)); sm.add(at(cyl(.28, .28, .55, '#151515', {}, 14), 0, 4.1, 0)); sm.rotation.y = .4; sm.traverse(o => { if (o.isMesh) o.castShadow = true; }); g.add(at(sm, -3.6, 0, -3.8));
  const ice = new THREE.Mesh(new THREE.CircleGeometry(1, 32), mat('#cfeaff', { roughness: .06, metalness: .25 })); ice.scale.set(4, 2.4, 1); ice.rotation.x = -Math.PI / 2; g.add(at(ice, -7.5, .03, -9.5));
  const sled = new THREE.Group(); sled.add(at(box1(.8, .1, 1.6, '#c0392b', .04), 0, .3, 0)); for (const s of [-1, 1]) sled.add(at(box1(.06, .06, 1.8, '#9ca3af', .02), s * .32, .12, .05)); sled.rotation.y = .7; g.add(at(sled, -1.9, 0, -4.9));
  railFence(g, -8.5, -16, -2, '#8a6a4a'); for (let x = -16; x <= -2; x += 2.2) g.add(at(ball(.2, mat('#ffffff', { roughness: .8 })), x, 1.35, -8.5));
  lampPost(g, 5.8, -3.4, '#2f3540', true); mound(g, 1.5, -1.6, '#ffffff'); for (const [x, z, r] of [[-5.5, .5, 1.4], [5.2, 1.2, 1.2], [3.5, -7, 1.6]]) mound(g, x, z, '#f7fbff', r);
  const fl = softPts(g, 170, '#ffffff', .11, false, () => ({ x: (rng() - .5) * 16, z: -rng() * 14 + 4, y: rng() * 10, s: .6 + rng() }));
  return { prop: [1.5, .4, -1.6], surf: .28, flakes: fl, dome, cl, smoke };
});

defSet('library', { sky: '#1a120c', hemi: '#ffe0b0', ground: '#2a1a10', hi: .85, sun: '#ffd0a0', si: 1.3, sp: [4, 12, 8], dark: true, rim: '#ffcf8a', ri: 1.2 }, g => {
  room(g, { floorKind: 'darkwood', wall: '#5a3d2e', lower: '#4a2f22', h: 9.6 });
  for (let i = 0; i < 6; i++) bookshelf(g, -7.25 + i * 2.9, -5.95, 2.9, 7.6, 7, '#5a3420');
  const lad = new THREE.Group(), lw = tmat(TX.wood(), '#7a4a2a'); for (const s of [-1, 1]) lad.add(at(box1(.1, 7.6, .12, lw, .02), s * .45, 3.8, 0)); for (let i = 0; i < 14; i++) lad.add(at(box1(.9, .07, .1, lw, .02), 0, .4 + i * .52, 0)); lad.rotation.x = -.16; g.add(at(lad, 3.9, 0, -4.3));
  g.add(at(box1(7.8, .04, 5, tmat(ST.rug('#6b1f24', '#d4a84b', '#2a1a10')), .01), .5, .02, -2.4));
  const tb = new THREE.Group(), tw = tmat(TX.wood(), '#6b4024'); tb.add(at(box1(3.2, .14, 1.5, tw, .04), 0, 1.15, 0)); tb.add(at(box1(2.9, .25, 1.25, tw, .03), 0, .98, 0)); for (const sx of [-1, 1]) for (const sz of [-1, 1]) { tb.add(at(cyl(.08, .1, 1.0, tw, {}, 8), sx * 1.4, .5, sz * .6)); tb.add(at(ball(.12, tw), sx * 1.4, .55, sz * .6)); }
  tb.add(at(box1(.18, .04, .18, '#2a2a2a', .01), -1.05, 1.24, -.3)); tb.add(at(cyl(.02, .02, .5, metal('#b08d57'), {}, 4), -1.05, 1.48, -.3)); const shade = new THREE.Mesh(new THREE.CylinderGeometry(.08, .28, .2, 12, 1, true, 0, Math.PI), glowMat('#2e8b57', .9)); shade.rotation.set(Math.PI / 2, 0, Math.PI / 2); tb.add(at(shade, -1.05, 1.72, -.18)); tb.add(at(box1(.5, .05, .1, glowMat('#fff3c0', 1.6), .02), -1.05, 1.66, -.12));
  const ob = new THREE.Group(); for (const s of [-1, 1]) { const pg = box1(.48, .06, .62, '#f6efdc', .02); pg.rotation.z = s * -.12; ob.add(at(pg, s * .25, 0, 0)); } ob.add(at(box1(1.04, .03, .66, '#7a2a1a', .01), 0, -.04, 0)); tb.add(at(ob, -.3, 1.26, .3));
  bookStack(tb, .9, 1.22, -.35, 4, .95); tb.add(at(cyl(.07, .08, .14, '#1a1a2a', {}, 10), -.6, 1.29, -.45)); const quill = box1(.03, .5, .1, '#f4f4f4', .01); quill.rotation.z = .5; tb.add(at(quill, -.52, 1.5, -.45));
  const flames = []; const candle = (p, x, y, z) => { p.add(at(cyl(.06, .06, .3, '#f6efdc', {}, 8), x, y + .15, z)); const fl = new THREE.Mesh(new THREE.ConeGeometry(.045, .16, 8), new THREE.MeshBasicMaterial({ color: '#ffcf6b' })); fl.geometry.translate(0, .08, 0); p.add(at(fl, x, y + .31, z)); flames.push(fl); };
  candle(tb, 1.3, 1.22, .35); g.add(at(tb, 1.5, 0, -1.8));
  const gb = new THREE.Group(); gb.add(at(cyl(.4, .5, .2, tw, {}, 12), 0, .1, 0)); gb.add(at(cyl(.06, .08, 1.3, tw, {}, 8), 0, .85, 0)); const ring = new THREE.Mesh(new THREE.TorusGeometry(.72, .04, 6, 28), metal('#b08d57')); ring.rotation.y = Math.PI / 2; gb.add(at(ring, 0, 2.15, 0));
  const et = once('earthOld', () => tex(256, 128, (c, w, h) => { c.fillStyle = '#d8c08a'; c.fillRect(0, 0, w, h); c.fillStyle = '#8a6a3a'; for (let i = 0; i < 8; i++) { c.beginPath(); c.ellipse(rng() * w, 20 + rng() * 90, 18 + rng() * 26, 10 + rng() * 18, rng() * 3, 0, 7); c.fill(); } })); const gl = sph(.66, mat('#ffffff', { map: et }), {}, 20, 14); gl.rotation.z = .4; gb.add(at(gl, 0, 2.15, 0)); g.add(at(gb, -4.6, 0, -3.3));
  const ac = new THREE.Group(), lm = mat('#7a1f1f', { roughness: .45 }); ac.add(at(box(1.5, .6, 1.4, lm, .15), 0, .55, 0)); ac.add(at(box(1.5, 1.4, .35, lm, .15), 0, 1.3, -.55)); for (const s of [-1, 1]) ac.add(at(box(.3, .9, 1.4, lm, .14), s * .78, .8, 0)); ac.rotation.y = .9; g.add(at(ac, -6.4, 0, -.8));
  const st = new THREE.Group(); st.add(at(tbox(1.0, 1.4, 1.0, TX.wood(), 1.2, '#5a3420', .03), 0, .7, 0)); st.add(at(cyl(.08, .14, .5, metal('#b08d57'), {}, 8), 0, 1.65, 0)); const br = metal('#b08d57'); st.add(at(box1(.62, .05, .05, br, .02), 0, 1.86, 0)); for (const x of [-.25, 0, .25]) { st.add(at(cyl(.07, .04, .07, br, {}, 8), x, 1.92 + (x === 0 ? .08 : 0), 0)); candle(st, x, 1.95 + (x === 0 ? .08 : 0), 0); } g.add(at(st, 5.6, 0, -3.8));
  return { prop: [1.7, 1.45, -1.7], surf: 1.22, dust: fireflies(g, '#ffe7b0', 50), flames };
});

defSet('attic', { sky: '#140f18', hemi: '#c8b0ff', ground: '#2a1a14', hi: .72, sun: '#cfd8ff', si: 1.5, sp: [0, 8, -10], dark: true, rim: '#b8c8ff', ri: 1.4 }, g => {
  floor(g, 'darkwood', 44); const pl = tmat(TX.wood(), '#7a5236');
  const gab = new THREE.Shape([new THREE.Vector2(-9, 0), new THREE.Vector2(9, 0), new THREE.Vector2(9, 3.4), new THREE.Vector2(0, 9.6), new THREE.Vector2(-9, 3.4)]); const hole = new THREE.Path(); hole.absarc(0, 5.6, 1.0, 0, Math.PI * 2, true); gab.holes.push(hole);
  const gg = new THREE.ExtrudeGeometry(gab, { depth: .4, bevelEnabled: false }); worldUV(gg, 2.2); const gm = new THREE.Mesh(gg, pl); gm.castShadow = gm.receiveShadow = true; g.add(at(gm, 0, 0, -5.4));
  const sky = new THREE.Mesh(new THREE.CircleGeometry(1.02, 24), basic(once('moonwin', () => tex(128, 128, (c) => { c.fillStyle = '#1a2450'; c.fillRect(0, 0, 128, 128); for (let i = 0; i < 30; i++) { c.fillStyle = '#fff'; c.fillRect(rng() * 128, rng() * 128, 1.5, 1.5); } c.fillStyle = '#fff8dc'; c.beginPath(); c.arc(80, 46, 22, 0, 7); c.fill(); c.fillStyle = '#1a2450'; c.beginPath(); c.arc(90, 40, 20, 0, 7); c.fill(); })), { fog: false })); g.add(at(sky, 0, 5.6, -5.45));
  const fr = new THREE.Mesh(new THREE.TorusGeometry(1.05, .12, 8, 28), mat('#4a3020')); g.add(at(fr, 0, 5.6, -4.95)); g.add(at(box1(.1, 2.1, .1, '#4a3020', .02), 0, 5.6, -4.98)); g.add(at(box1(2.1, .1, .1, '#4a3020', .02), 0, 5.6, -4.98));
  const th = Math.atan2(6.2, 9); for (const s of [-1, 1]) { const rf = box1(11.2, .3, 22, pl, .03); worldUV(rf.geometry, 2.2); rf.rotation.z = s * -th; rf.receiveShadow = true; rf.castShadow = false; g.add(at(rf, s * 4.5, 3.4 + 3.1 + .15, 5.6));
    for (let z = -4.6; z < 14; z += 1.8) { const r = box1(11, .35, .3, '#5a3a24', .03); r.rotation.z = s * -th; r.castShadow = false; g.add(at(r, s * 4.4, 3.4 + 3.0, z)); } }
  for (const s of [-1, 1]) g.add(at(box1(.4, 3.4, 22, pl, .02), s * 9, 1.7, 5.6)); g.add(at(box1(11.2, .35, .35, '#5a3a24', .03), 0, 5.6, -2.8)); for (const x of [-4, 4]) g.add(at(box1(.35, 5.6, .35, '#5a3a24', .03), x, 2.8, -2.8));
  const A = new THREE.Vector3(0, 5.6, -5.0), B = new THREE.Vector3(1.5, 0, -1.6), mb = { color: '#b8c8ff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide };
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.95, 1.9, A.distanceTo(B), 20, 1, true), new THREE.MeshBasicMaterial({ ...mb, opacity: .07 })); beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), A.clone().sub(B).normalize()); beam.position.copy(A).add(B).multiplyScalar(.5); g.add(beam);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(1.9, 24), new THREE.MeshBasicMaterial({ ...mb, opacity: .1 })); pool.rotation.x = -Math.PI / 2; pool.scale.y = 1.3; g.add(at(pool, 1.5, .015, -1.6));
  const crate = (x, z, s, y = 0, ry = rng()) => { const b = new THREE.Group(); b.add(at(box1(1.0 * s, .8 * s, .9 * s, pick(['#b48a5a', '#a07850', '#c49a6a']), .03), 0, .4 * s, 0)); b.add(at(box1(1.02 * s, .14 * s, .2 * s, '#d8c8a0', .01), 0, .8 * s, 0)); b.rotation.y = ry; g.add(at(b, x, y, z)); };
  crate(-3.2, -3.6, 1.2); crate(-3.2, -3.6, .9, .96); crate(-5.6, -2.6, 1.1); crate(4.8, -3.8, 1.3); crate(6.4, -2.2, 1.0); crate(4.6, -3.7, .8, 1.04); crate(-7, -4, 1.4);
  const tr = new THREE.Group(), gold = mat('#ffc93c', { metalness: .7, roughness: .3 }); tr.add(at(box1(1.7, .8, 1.0, '#6a3a1a', .06), 0, .4, 0)); const lid = new THREE.Mesh(new THREE.CylinderGeometry(.5, .5, 1.7, 14, 1, false, 0, Math.PI), mat('#7a4422')); lid.rotation.set(0, 0, Math.PI / 2); lid.scale.set(1, 1, .3); lid.castShadow = true; tr.add(at(lid, 0, .8, 0));
  for (const x of [-.6, .6]) tr.add(at(box1(.12, .82, 1.04, gold, .02), x, .4, 0)); tr.add(at(box1(.22, .26, .06, gold, .02), 0, .62, .52)); g.add(at(tr, 1.5, 0, -1.7));
  const rh = new THREE.Group(), hm = mat('#f4f0e6', { roughness: .5 }); rh.add(at(box(1.1, .5, .45, hm, .15), 0, 1.0, 0)); rh.add(at(box(.36, .6, .36, hm, .12), .55, 1.45, 0)); rh.add(at(box(.5, .3, .34, hm, .1), .82, 1.72, 0)); rh.add(at(box1(.12, .5, .4, '#c0392b', .04), .45, 1.65, 0));
  for (const [x, z] of [[-.38, .15], [-.38, -.15], [.38, .15], [.38, -.15]]) rh.add(at(cyl(.05, .05, .6, hm, {}, 6), x, .55, z)); for (const s of [-1, 1]) { const rk = new THREE.Mesh(new THREE.TorusGeometry(1.4, .05, 6, 24, .9), mat('#c0392b')); rk.rotation.z = -Math.PI / 2 - .45; rk.castShadow = true; rh.add(at(rk, 0, 1.45, s * .2)); }
  rh.rotation.y = .7; g.add(at(rh, -1.6, 0, -4.6));
  const df = new THREE.Group(); df.add(at(cyl(.04, .04, 1.2, '#2a2a2a', {}, 6), 0, .6, 0)); df.add(at(cyl(.3, .3, .05, '#2a2a2a', {}, 10), 0, .03, 0)); const tor = sph(.45, mat('#c9b38a'), {}, 14, 10); tor.scale.set(1, 1.5, .75); df.add(at(tor, 0, 1.75, 0)); df.add(at(cyl(.36, .5, .7, mat('#8a6abf'), {}, 12), 0, 1.0, 0)); g.add(at(df, 6.0, 0, -4.3));
  const ted = new THREE.Group(), bm = mat('#a0703a', { roughness: .9 }); ted.add(at(ball(.28, bm), 0, .3, 0)); ted.add(at(ball(.2, bm), 0, .68, 0)); for (const s of [-1, 1]) { ted.add(at(ball(.08, bm), s * .14, .84, 0)); ted.add(at(ball(.1, bm), s * .26, .38, .08)); ted.add(at(ball(.03, '#111'), s * .07, .72, .18)); } ted.add(at(ball(.06, '#f2d5b0'), 0, .64, .18)); g.add(at(ted, 4.6, 1.85, -3.6));
  const web = once('web', () => tex(128, 128, (c) => { c.strokeStyle = 'rgba(235,235,245,.75)'; c.lineWidth = 1.5; for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI / 2; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * 128, Math.sin(a) * 128); c.stroke(); } for (let r = 16; r < 128; r += 16) { c.beginPath(); for (let i = 0; i <= 9; i++) { const a = i / 9 * Math.PI / 2; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.stroke(); } }));
  for (const [x, y, z, ry] of [[-8.6, 3.2, -4.9, 0], [8.6, 3.2, -4.9, Math.PI / 2]]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.8), new THREE.MeshBasicMaterial({ map: web, transparent: true, depthWrite: false, side: THREE.DoubleSide })); w.rotation.set(Math.PI, ry, 0); g.add(at(w, x + (ry ? -.9 : .9), y - .9, z)); }
  const bulb = at(new THREE.Group(), -.8, 8.2, -1.4); bulb.add(at(cyl(.012, .012, 2.6, '#222', {}, 4), 0, -1.3, 0)); bulb.add(at(cyl(.06, .06, .16, '#3a3a3a', {}, 8), 0, -2.65, 0)); bulb.add(at(ball(.14, glowMat('#fff2c0', 1.8)), 0, -2.85, 0)); g.add(bulb);
  const spider = at(new THREE.Group(), 3.2, 5.2, -2.6); spider.add(at(cyl(.006, .006, 3, '#dddddd', {}, 3), 0, 1.5, 0)); spider.add(ball(.08, '#151515')); for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const lg = box1(.2, .015, .015, '#151515', .005); lg.rotation.set(0, (i - 1.5) * .35, s * .5); lg.position.x = s * .1; spider.add(lg); } spider.userData.y0 = 5.2; g.add(spider);
  return { prop: [1.5, 1.1, -1.7], surf: .95, dust: fireflies(g, '#e8dcff', 60), bulb, spider };
});

defSet('museum', { sky: '#120e16', hemi: '#e8e0ff', ground: '#2a2630', hi: .9, sun: '#fff0dd', si: 1.4, sp: [3, 12, 8], dark: true, rim: '#d8d0ff', ri: 1.3 }, g => {
  room(g, { floorKind: 'marble', wall: '#5e5470', lower: '#40374e', h: 10 });
  const cm = tmat(ST.marble(), '#f2eef6'); for (const x of [-8.1, -5.2, 5.2, 8.1]) { g.add(at(box1(1.3, .5, 1.3, cm, .03), x, .25, -5.4)); g.add(at(cyl(.45, .5, 8.6, cm, {}, 16), x, 4.8, -5.4)); g.add(at(box1(1.3, .5, 1.3, cm, .03), x, 9.3, -5.4)); }
  const bone = mat('#efe6d0', { roughness: .65 }), dino = new THREE.Group(), SY = k => 1.0 + 2.2 * Math.sin(k * Math.PI * .62) + (k > .8 ? (k - .8) * 3 : 0), SX = k => -4.2 + k * 7.4;
  for (let i = 0; i <= 26; i++) { const k = i / 26; dino.add(at(box1(.3 - (k < .3 ? (.3 - k) * .4 : 0), .3 - Math.abs(k - .6) * .14, .26, bone, .06), SX(k), SY(k), 0)); if (i % 2 === 0 && k > .2 && k < .8) dino.add(at(box1(.08, .32, .08, bone, .03), SX(k), SY(k) + .26, 0)); }
  for (let i = 0; i < 8; i++) { const k = .56 + i * .03, rr = .5 + Math.sin(i / 7 * Math.PI) * .45, rb = new THREE.Mesh(new THREE.TorusGeometry(rr, .045, 5, 14, Math.PI), bone); rb.rotation.set(0, Math.PI / 2, Math.PI); dino.add(at(rb, SX(k), SY(k) - .05, 0)); }
  const sk = new THREE.Group(); sk.add(at(box1(1.2, .62, .6, bone, .14), 0, 0, 0)); const jaw = box1(.95, .18, .5, bone, .06); jaw.geometry.translate(.45, 0, 0); jaw.rotation.z = -.28; sk.add(at(jaw, -.4, -.36, 0));
  for (const s of [-1, 1]) sk.add(at(ball(.11, '#1a1420'), .05, .12, s * .28)); for (let i = 0; i < 6; i++) { const t = new THREE.Mesh(new THREE.ConeGeometry(.04, .14, 4), bone); t.rotation.x = Math.PI; sk.add(at(t, .5 - i * .13, -.34, .2)); sk.add(at(t.clone(), .5 - i * .13, -.34, -.2)); }
  sk.rotation.z = -.12; dino.add(at(sk, 3.85, 3.85, 0));
  const hx = SX(.5), hy = SY(.5); for (const s of [-1, 1]) { const th = box1(.3, 1.4, .28, bone, .1); th.rotation.z = .326; dino.add(at(th, hx + .225, hy - .665, s * .35)); dino.add(at(ball(.17, bone), hx + .45, hy - 1.33, s * .35));
    const sh = box1(.22, 1.26, .22, bone, .08); sh.rotation.z = -.324; dino.add(at(sh, hx + .25, hy - 1.925, s * .35)); dino.add(at(box1(.7, .12, .32, bone, .04), hx + .1, .08, s * .35)); }
  for (const s of [-1, 1]) { const up = box1(.1, .45, .1, bone, .04); up.rotation.z = .9; dino.add(at(up, SX(.8) + .15, SY(.8) - .55, s * .28)); const fo = box1(.08, .35, .08, bone, .03); fo.rotation.z = -.3; dino.add(at(fo, SX(.8) + .38, SY(.8) - .82, s * .28)); }
  const rodM = metal('#5a5a66'); for (const k of [.2, .9]) dino.add(at(cyl(.03, .03, SY(k), rodM, {}, 6), SX(k), SY(k) / 2, 0));
  dino.traverse(o => { if (o.isMesh) o.castShadow = true; }); g.add(at(box1(9.6, .35, 2.0, '#1c1824', .04), -1.4, .175, -3.6)); g.add(at(dino, -1.6, .35, -3.6));
  g.add(at(plane(1.1, .28, tmat(POSTER.sign('T-REX', '#c9a227', '#1c1824', 256, 96))), -1.4, .18, -2.59));
  for (const [x, y, w, h, t] of [[-7.2, 5.3, 1.8, 2.2, POSTER.drawing(2)], [6.8, 5.3, 2.6, 1.8, ST.view()]]) { frame(g, x, y, -6.3, w, h, t, '#c9a227'); g.add(at(new THREE.Mesh(new THREE.ConeGeometry(.2, .3, 10), glowMat('#fff3d0', 1.5)), x, y + h / 2 + .6, -6.0)); }
  const ped = (x, z, w = .9, h = 1.1) => { g.add(at(box1(w, h, w, tmat(ST.marble(), '#ffffff'), .03), x, h / 2, z)); g.add(at(box1(w + .14, .1, w + .14, '#2a2430', .02), x, h + .05, z)); };
  ped(1.6, -1.6); const glass = new THREE.Mesh(new THREE.BoxGeometry(.8, .75, .8), new THREE.MeshStandardMaterial({ color: '#cfe8ff', transparent: true, opacity: .2, roughness: .05, depthWrite: false })); g.add(at(glass, 1.6, 1.55, -1.6));
  ped(5.4, -3.4, 1.0, 1.2); const gem = new THREE.Mesh(new THREE.OctahedronGeometry(.32, 0), mat('#ff4d8d', { emissive: '#ff2d7a', emissiveIntensity: .9, roughness: .1, metalness: .3, flatShading: true })); gem.scale.y = 1.4; gem.castShadow = true; gem.userData.y0 = 1.85; g.add(at(gem, 5.4, 1.85, -3.4));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(.6, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#dff4ff', transparent: true, opacity: .16, roughness: .05, depthWrite: false })); g.add(at(dome, 5.4, 1.3, -3.4));
  const brass = metal('#c9a227'), rope = mat('#9b1c2e', { roughness: .7 }); for (let i = 0; i < 4; i++) { const x = -6.6 + i * 2.4; g.add(at(cyl(.07, .09, 1.1, brass, {}, 8), x, .55, -2.2)); g.add(at(ball(.1, brass), x, 1.12, -2.2)); g.add(at(cyl(.2, .22, .06, brass, {}, 10), x, .03, -2.2));
    if (i < 3) { const c = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(x, 1.0, -2.2), new THREE.Vector3(x + 1.2, .55, -2.2), new THREE.Vector3(x + 2.4, 1.0, -2.2)), 10, .04, 5), rope); c.castShadow = true; g.add(c); } }
  for (const [x, z] of [[-1.4, -3.6], [5.4, -3.4], [1.6, -1.6]]) { const cone = new THREE.Mesh(new THREE.ConeGeometry(1.4, 8.5, 18, 1, true), new THREE.MeshBasicMaterial({ color: '#fff3d0', transparent: true, opacity: .05, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); g.add(at(cone, x, 5.6, z)); }
  return { prop: [1.6, 1.3, -1.6], surf: 1.15, gem, dust: fireflies(g, '#f0e8ff', 40) };
});

defSet('moon', { sky: '#03040a', hemi: '#c8d0ff', ground: '#303040', hi: .55, sun: '#ffffff', si: 3, sp: [-8, 10, 6], rim: '#9fb8ff', ri: 1.6 }, g => {
  floor(g, 'moon', 300); stars(g, 900, .02);
  for (let i = 0; i < 24; i++) { const r = .7 + rng() * 2.4, x = (rng() - .5) * 40, z = -3 - rng() * 40; if (Math.abs(x - 1) < 3 && z > -5) continue; const c = new THREE.Mesh(new THREE.TorusGeometry(r, r * .2, 8, 24), mat('#8d8d96', { roughness: 1 })); c.rotation.x = Math.PI / 2; c.scale.z = .45; c.receiveShadow = true; g.add(at(c, x, .05, z)); const d = new THREE.Mesh(new THREE.CircleGeometry(r * .95, 24), mat('#6d6d76', { roughness: 1 })); d.rotation.x = -Math.PI / 2; g.add(at(d, x, .02, z)); }
  for (let i = 0; i < 16; i++) rock(g, (rng() - .5) * 30, -2 - rng() * 22, .5 + rng() * 1.6, pick(['#9a9aa2', '#85858e', '#a8a8b0']));
  const et = once('earthM', () => tex(512, 256, (c, w, h) => { c.fillStyle = '#2e7de0'; c.fillRect(0, 0, w, h); c.fillStyle = '#4fbf5a'; for (let i = 0; i < 10; i++) { c.beginPath(); c.ellipse(rng() * w, 40 + rng() * 170, 30 + rng() * 60, 20 + rng() * 40, rng() * 3, 0, 7); c.fill(); } c.fillStyle = 'rgba(255,255,255,.75)'; for (let i = 0; i < 14; i++) { c.beginPath(); c.ellipse(rng() * w, rng() * h, 40 + rng() * 50, 6 + rng() * 8, rng(), 0, 7); c.fill(); } }));
  const earth = new THREE.Mesh(new THREE.SphereGeometry(9, 32, 24), new THREE.MeshBasicMaterial({ map: et, fog: false })); g.add(at(earth, -14, 30, -90)); const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: SUNT(), color: '#7ab8ff', transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending })); halo.scale.set(30, 30, 1); g.add(at(halo, -14, 30, -91));
  const ld = new THREE.Group(), foil = mat('#e0b040', { metalness: .85, roughness: .3 }); ld.add(at(box1(2.4, 1.4, 2.4, foil, .1), 0, 2.2, 0)); ld.add(at(box1(1.8, 1.3, 1.8, '#d8d8e0', .1), 0, 3.5, 0)); ld.add(at(cyl(.6, .9, .6, '#3a3a44', {}, 12), 0, 1.25, 0));
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const lg = cyl(.06, .06, 2.4, '#c8c8d0', {}, 6); lg.rotation.set(-sz * .5, 0, sx * .5); ld.add(at(lg, sx * 1.6, 1.1, sz * 1.6)); ld.add(at(cyl(.35, .35, .08, '#c8c8d0', {}, 10), sx * 2.1, .05, sz * 2.1)); }
  const dish = new THREE.Mesh(new THREE.SphereGeometry(.5, 14, 8, 0, Math.PI * 2, 0, 1.1), mat('#e8e8f0', { side: THREE.DoubleSide })); dish.rotation.x = -.6; ld.add(at(dish, .6, 4.5, 0)); for (let i = 0; i < 6; i++) ld.add(at(box1(.5, .06, .1, '#c8c8d0', .02), 0, .6 + i * .28, 1.35)); g.add(at(ld, -5.5, 0, -8));
  const fg = new THREE.Group(); fg.add(at(cyl(.04, .04, 3, '#d8d8e0', {}, 6), 0, 1.5, 0)); const bar = cyl(.025, .025, 1.6, '#d8d8e0', {}, 6); bar.rotation.z = Math.PI / 2; fg.add(at(bar, .8, 2.95, 0));
  fg.add(at(plane(1.6, 1.0, tmat(once('mflag', () => tex(128, 80, (c) => { c.fillStyle = '#2563eb'; c.fillRect(0, 0, 128, 80); c.fillStyle = '#ffd23f'; c.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283 - 1.57, r = i % 2 ? 12 : 28; c.lineTo(64 + Math.cos(a) * r, 40 + Math.sin(a) * r); } c.fill(); })), '#ffffff', { side: THREE.DoubleSide })), .8, 2.45, 0)); g.add(at(fg, -2.6, 0, -5.2));
  const rv = new THREE.Group(); rv.add(at(box1(2.2, .5, 1.4, '#e8e8f0', .08), 0, .9, 0)); rv.add(at(box1(1.4, .3, 1.2, '#2a2a3a', .05), -.2, 1.3, 0)); for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) { const wh = cyl(.32, .32, .25, '#3a3a44', {}, 14); wh.rotation.x = Math.PI / 2; rv.add(at(wh, sx * .85, .35, sz * .8)); }
  rv.add(at(cyl(.02, .02, 1.2, '#c8c8d0', {}, 4), .8, 1.7, -.4)); const blink = [glowMat('#ff3344', 2), glowMat('#33ff88', 2)]; rv.add(at(ball(.08, blink[0]), .8, 2.32, -.4)); rv.add(at(ball(.07, blink[1]), 1.1, 1.0, .5)); rv.rotation.y = -.6; g.add(at(rv, 5.4, 0, -6.2));
  for (let i = 0; i < 14; i++) { const fp = new THREE.Mesh(new THREE.PlaneGeometry(.3, .5), mat('#6a6a72', { roughness: 1 })); fp.rotation.set(-Math.PI / 2, 0, -.4); g.add(at(fp, -2.2 + i * .35 + (i % 2) * .15, .025, -4.6 + i * .25)); }
  const sat = new THREE.Group(); sat.add(box1(1.2, 1.2, 1.2, foil, .05)); for (const s of [-1, 1]) sat.add(at(box1(3, .05, 1.2, mat('#2a4a9a', { metalness: .5, roughness: .3 }), .02), s * 2.2, 0, 0)); g.add(sat);
  return { prop: [1.5, .35, -1.6], surf: 0, earth, blink, sat };
});

defSet('city', OUT({ fog: ['#d6f0ff', 40, 150], ground: '#7a7f88' }), g => {
  floor(g, 'road').position.y = -.16; const dome = skyDome(g, '#3d8fe0', '#d6f0ff'); const cl = clouds(g, 7);
  const swm = tmat(once('pave', () => tex(128, 128, (c) => { c.fillStyle = '#c9ccd2'; c.fillRect(0, 0, 128, 128); c.strokeStyle = '#9ea3ab'; c.lineWidth = 3; c.strokeRect(0, 0, 128, 128); c.beginPath(); c.moveTo(64, 0); c.lineTo(64, 128); c.moveTo(0, 64); c.lineTo(128, 64); c.stroke(); for (let i = 0; i < 300; i++) { c.fillStyle = 'rgba(80,80,90,.15)'; c.fillRect(rng() * 128, rng() * 128, 2, 2); } }, [1, 1])), '#ffffff', { roughness: .9 });
  for (const [z, d] of [[1.4, 9.2], [-10.4, 3.2]]) { const s = box1(80, .2, d, swm, .03); worldUV(s.geometry, 2); g.add(at(s, 0, -.1, z)); g.add(at(box1(80, .22, .25, '#b0b4bb', .03), 0, -.07, z + (z > 0 ? -d / 2 : d / 2))); }
  for (let x = -40; x < 40; x += 3) if (x < 1.5 || x > 8.5) g.add(at(box1(1.6, .02, .16, '#f4f4f4', .005), x, -.148, -6));
  for (let i = 0; i < 6; i++) g.add(at(box1(.5, .02, 4.6, '#f4f4f4', .005), 2.6 + i, -.147, -6));
  const shops = ['PANADERÍA', 'CAFÉ', 'LIBROS', 'JUGUETES', 'HELADOS', 'FLORES', 'PIZZA', 'MÚSICA'], cols = ['#e45b5b', '#4f8fe0', '#f2b84b', '#7a5ae0', '#4fbf8f', '#f08a4b', '#d9d2c5', '#8fb8de'];
  let x = -34; for (let i = 0; x < 34; i++) { const w = 6 + rng() * 2.5, h = 9 + rng() * 9, c = cols[i % cols.length], b = new THREE.Group(); b.add(at(tbox(w, h, 4, i % 3 === 0 ? ST.brick(c) : TX.plaster(), 2.2, i % 3 === 0 ? '#ffffff' : c), 0, h / 2, 0)); b.add(at(box1(w + .3, .5, 4.3, hex(c, .75), .05), 0, h + .2, 0));
    b.add(at(box1(w * .8, 2.4, .1, '#24323f', .02), 0, 1.6, 2.02)); b.add(at(plane(w * .78, 2.3, mat('#ffffff', { map: ST.glass(), roughness: .1, emissive: '#ffe8b0', emissiveIntensity: .25 })), 0, 1.6, 2.08));
    const aw = box1(w * .86, .12, 1.4, tmat(once('awn' + i % 4, () => tex(128, 16, (cc) => { for (let k = 0; k < 8; k++) { cc.fillStyle = k % 2 ? '#ffffff' : ['#ef4444', '#10b981', '#3b82f6', '#f59e0b'][i % 4]; cc.fillRect(k * 16, 0, 16, 16); } }))), .03); aw.rotation.x = .35; b.add(at(aw, 0, 3.15, 2.6));
    b.add(at(plane(w * .7, .8, tmat(POSTER.sign(shops[i % shops.length], hex(c, .6), '#ffffff', 512, 110))), 0, 3.95, 2.04));
    for (let y = 5.8; y < h - 1.2; y += 2.9) for (let k = -1; k <= 1; k++) if (w > 6.5 || k !== 0) outWindow(b, k * w * .3, y, 2, 1.2, 1.5, { trim: '#f1e7d6' });
    g.add(at(b, x + w / 2, 0, -13.6)); x += w + .1; }
  for (const xx of [-6, 6]) lampPost(g, xx, -2.7); for (const xx of [-8, 0.5, 9]) { g.add(at(box1(1.2, .6, 1.2, '#8a8f99', .05), xx, .3, -9.6)); g.add(at(box1(1.0, .04, 1.0, '#4a3020', .01), xx, .6, -9.6)); tree(g, xx, -9.6, .7, 'round'); }
  const tl = new THREE.Group(); tl.add(at(cyl(.08, .1, 3.6, '#2f3540', {}, 8), 0, 1.8, 0)); tl.add(at(box1(.5, 1.4, .4, '#2f3540', .06), 0, 3.9, 0)); const lights = [[glowMat('#ff3b3b', .1), glowMat('#ffcc33', .1), glowMat('#33dd66', .1)]];
  lights[0].forEach((m, i) => { tl.add(at(new THREE.Mesh(new THREE.CircleGeometry(.14, 14), m), 0, 4.35 - i * .43, .21)); const vz = box1(.34, .06, .2, '#2f3540', .02); tl.add(at(vz, 0, 4.5 - i * .43, .3)); }); g.add(at(tl, 8.4, 0, -2.9));
  const hy = new THREE.Group(), hr = mat('#d62828'); hy.add(at(cyl(.2, .24, .7, hr, {}, 10), 0, .5, 0)); hy.add(at(ball(.2, hr), 0, .9, 0)); for (const s of [-1, 1]) { const n = cyl(.08, .08, .2, hr, {}, 8); n.rotation.z = Math.PI / 2; hy.add(at(n, s * .25, .55, 0)); } g.add(at(hy, -4.6, 0, -2.6));
  mailbox(g, -3.3, -2.7, '#2563eb'); bench(g, -2.2, -10.6, 0, '#2f6fbf'); bench(g, 1.6, -1.45, 0, '#2f6fbf');
  const cars = []; for (let i = 0; i < 3; i++) { const c = new THREE.Group(), col = ['#ef4444', '#facc15', '#3b82f6'][i]; c.add(at(box(3.4, .8, 1.6, col, .25), 0, .7, 0)); c.add(at(box(1.9, .7, 1.45, col, .25), -.2, 1.35, 0)); c.add(at(box1(1.7, .5, 1.5, mat('#ffffff', { map: ST.glass(), roughness: .1 }), .08), -.2, 1.38, 0));
    const wheels = []; for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const w = cyl(.36, .36, .3, '#1f1f24', {}, 14); w.rotation.x = Math.PI / 2; const piv = at(new THREE.Group(), sx * 1.1, .38, sz * .75); piv.add(w); c.add(piv); wheels.push(piv); }
    for (const sz of [-1, 1]) c.add(at(box1(.08, .2, .3, glowMat('#fff6c8', 1.2), .03), 1.71, .8, sz * .5)); c.traverse(o => { if (o.isMesh) o.castShadow = true; });
    c.userData = { s: 7 + i * 1.5, o: i * 31, dir: i % 2 ? -1 : 1, wheels }; c.position.set(0, -.16, i % 2 ? -7.4 : -4.6); g.add(c); cars.push(c); }
  return { prop: [1.6, .75, -1.6], surf: .62, dome, cl, cars, lights, br: birds(g, 4) };
});

// ---------- living details of the current place (all pure functions of time) ----------
function animateSet(T) {
  const s = SET;
  (s.ff || s.dust || []).forEach(p => { const u = p.userData; p.position.set(u.x + Math.sin(T * .7 + u.o) * .4, u.y + Math.sin(T * 1.1 + u.o) * .25, u.z + Math.cos(T * .5 + u.o) * .3); p.scale.setScalar(.55 + .65 * Math.abs(Math.sin(T * 2.3 + u.o * 3))); });
  (s.flakes || []).forEach(f => { const u = f.userData; f.position.set(u.x + Math.sin(T + u.y) * .3, (u.y - T * u.s * 1.2 + 100) % 10, u.z); });
  (s.leaves || []).forEach(l => { const u = l.userData, k = ((T * u.s + u.o) % 1 + 1) % 1; l.position.set(u.x + Math.sin(T * 1.3 + u.o * 7) * .7, 8.5 - k * 8.6, u.z + Math.cos(T + u.o * 5) * .4); l.rotation.set(T * 2.1 + u.o, T * 1.4, Math.sin(T * 3 + u.o) * .8); });
  if (s.beam) s.beam.rotation.y = T * .9;
  (s.seats || []).forEach((p, i) => { p.rotation.x = Math.sin(T * 1.9 + i * 1.3) * (.22 + .12 * i); });
  (s.bf || []).forEach(b => { const u = b.userData, a = T * .6 + u.o, c = T * .5 + u.o; b.position.set(u.x + Math.sin(a) * 2, u.y + Math.sin(T * 2 + u.o) * .4 + Math.sin(T * 7 + u.o) * .08, u.z + Math.cos(c));
    b.rotation.y = Math.atan2(Math.cos(a) * 1.2, -Math.sin(c) * .5); b.children.forEach(w => { if (w.userData.sx) w.rotation.z = w.userData.sx * (.2 + Math.sin(T * 22 + u.o) * .85); }); });
  (s.br || []).forEach(b => { const u = b.userData; b.position.set(((u.x + T * u.s + 60) % 120 + 120) % 120 - 60, u.y + Math.sin(T + u.o) * .5, u.z); b.rotation.y = Math.PI / 2; b.children.forEach(w => { if (w.userData.sx) w.rotation.z = w.userData.sx * Math.sin(T * 9 + u.o) * .55; }); });
  (s.circ || []).forEach(b => { const u = b.userData, a = T * u.s + u.o; b.position.set(u.x + Math.cos(a) * u.r, u.y + Math.sin(a * 2) * .6, u.z + Math.sin(a) * u.r); b.rotation.set(0, -a, .35); b.children.forEach(w => { if (w.userData.sx) w.rotation.z = w.userData.sx * (.1 + Math.sin(T * 2.5 + u.o) * .18); }); });
  (s.cl || []).forEach(c => { const u = c.userData; c.position.set(((u.x + T * u.s + 80) % 160 + 160) % 160 - 80, u.y, u.z); });
  if (s.wheel) { s.wheel.rotation.z = T * .12; (s.wheel.userData.cabs || []).forEach(c => c.rotation.z = -s.wheel.rotation.z); }
  if (s.earth) s.earth.rotation.y = T * .2;
  (s.foam || []).forEach((f, i) => { const k = ((T * .32 + i / (s.foam.length)) % 1); f.position.z = f.userData.z0 + k * 2.2; f.scale.z = 1 + k * 1.5; f.material.opacity = Math.sin(k * Math.PI) * .85; });
  (s.smoke || []).forEach(p => { const u = p.userData, k = (T * .2 + u.k) % 1; p.position.set(u.o.x + k * 1.7 + Math.sin(T * 1.3 + u.k * 9) * .22, u.o.y + k * 4.4, u.o.z - k * .6); p.scale.setScalar(.35 + k * 1.35); p.rotation.set(T * .3 + u.k * 5, u.k * 7, 0); p.material.opacity = .62 * Math.sin(Math.PI * Math.min(1, k * 1.15)); });
  (s.pets || []).forEach(p => { const u = p.userData, o = u.o;
    if (u.cat) { u.tail.rotation.y = Math.sin(T * 1.6 + o) * .55; u.head.rotation.z = Math.sin(T * .5 + o) * .06 - .1; u.head.rotation.y = Math.sin(T * .37 + o) * .25; u.body.scale.y = 1 + Math.sin(T * 2.6 + o) * .025; }
    else { u.tail.rotation.y = Math.sin(T * 15 + o) * .75; u.head.rotation.z = Math.sin(T * 1.1 + o) * .1; u.head.rotation.y = Math.sin(T * .6 + o) * .4; u.head.position.y = .95 + Math.abs(Math.sin(T * 2.2 + o)) * .03; u.body.scale.y = 1 + Math.sin(T * 6 + o) * .02; } });
  (s.spin || []).forEach((w, i) => w && (w.rotation.z = -T * (6 + i)));
  if (s.merry) s.merry.rotation.y = T * .45;
  if (s.hands) { s.hands[0].rotation.z = -(T * .05 + 1.9); s.hands[1].rotation.z = -(T * .6 + .4); }
  (s.flags || []).forEach((f, i) => { f.rotation.x = Math.sin(T * 2.4 + i * .7) * .28; f.rotation.y = Math.sin(T * 1.7 + i) * .15; });
  (s.jets || []).forEach(d => { const u = d.userData, k = (T * .85 + u.k) % 1, r = k * 1.25; d.position.set(u.o.x + Math.cos(u.a) * r, u.o.y + 2.0 * k - 2.55 * k * k, u.o.z + Math.sin(u.a) * r); d.scale.setScalar(1.1 - k * .5); });
  (s.ducks || []).forEach(d => { const u = d.userData, a = T * u.s + u.o, dx = -Math.sin(a) * u.rx, dz = Math.cos(a) * u.rz; d.position.set(u.cx + Math.cos(a) * u.rx, .06 + Math.sin(T * 3 + u.o) * .02, u.cz + Math.sin(a) * u.rz); d.rotation.set(0, Math.atan2(-dz, dx), Math.sin(T * 2 + u.o) * .05); });
  if (s.kite) { s.kite.position.set(7 + Math.sin(T * .7) * 1.4, 15 + Math.sin(T * 1.1) * .7, -22); s.kite.rotation.z = Math.sin(T * 1.3) * .3; s.kite.children.forEach((c, i) => { if (i) c.position.x = Math.sin(T * 3 - i * .7) * .12 * i; }); }
  (s.fish || []).forEach(f => { const u = f.userData, a = T * .8 + u.o, dx = Math.cos(a) * .48, dz = -Math.sin(a) * .14; f.position.set(Math.sin(a) * .6, u.y + Math.sin(T * 1.7 + u.o) * .06, Math.cos(a) * .18); f.rotation.y = Math.atan2(-dz, dx); f.children[1].rotation.y = Math.sin(T * 12 + u.o) * .5; });
  (s.curt || []).forEach((c, i) => { c.rotation.x = .03 + Math.sin(T * 1.2 + i * 1.7) * .035; c.rotation.z = Math.sin(T * .9 + i) * .02; });
  if (s.tv) { s.tv.material.map = s.tv.userData.tex[Math.floor(T / 1.6) % s.tv.userData.tex.length]; s.tv.material.color.setScalar(.88 + .12 * Math.sin(T * 9)); }
  if (s.pend) s.pend.rotation.z = Math.sin(T * 3.3) * .3;
  (s.flames || []).forEach((f, i) => { f.scale.set(1 + Math.sin(T * 13 + i) * .08, 1 + Math.sin(T * 17 + i) * .14 + Math.sin(T * 29 + i * 3) * .06, 1); });
  if (s.bulb) { s.bulb.rotation.z = Math.sin(T * 1.1) * .16; s.bulb.rotation.x = Math.sin(T * .8 + 1) * .07; }
  if (s.spider) s.spider.position.y = s.spider.userData.y0 - (1 + Math.sin(T * .9)) * .55;
  (s.tumble || []).forEach(w => { const u = w.userData, k = ((T * u.s + u.o) % 46 + 46) % 46 - 23; w.position.set(k, .5 + Math.abs(Math.sin(T * 3.1 + u.o)) * .5, u.z); w.rotation.set(0, 0, -T * 4.2); });
  if (s.crab) { const u = s.crab.userData; s.crab.position.x = u.x + Math.sin(T * .9) * 1.4; s.crab.children.forEach((c, i) => { if (c.userData.leg) c.rotation.x = Math.sin(T * 14 + i) * .35; }); }
  (s.boats || []).forEach(b => { const u = b.userData; b.position.y = Math.sin(T * 1.4 + u.o) * .18; b.rotation.set(Math.sin(T * 1.1 + u.o) * .06, u.yaw, Math.sin(T * 1.3 + u.o) * .08); });
  if (s.gem) { s.gem.rotation.y = T * 1.1; s.gem.position.y = s.gem.userData.y0 + Math.sin(T * 1.6) * .08; }
  (s.cars || []).forEach(c => { const u = c.userData, k = ((T * u.s + u.o) % 90 + 90) % 90 - 45; c.position.x = u.dir * k; c.rotation.y = u.dir > 0 ? 0 : Math.PI; (u.wheels || []).forEach(w => w.rotation.z = -T * u.s * 3); });
  if (s.lights) { const k = (T % 7) / 7; const st = k < .45 ? 2 : k < .58 ? 1 : 0; s.lights.forEach((l, i) => l.forEach((m, j) => m.emissiveIntensity = j === st ? 2.2 : .08)); }
  (s.blink || []).forEach((m, i) => m.emissiveIntensity = Math.sin(T * 5 + i * 2) > 0 ? 2.4 : .15);
  if (s.sat) { const a = T * .25; s.sat.position.set(Math.cos(a) * 40, 38 + Math.sin(a) * 6, -90 + Math.sin(a) * 25); s.sat.rotation.set(a, a * .7, 0); }
  (s.rays || []).forEach((r, i) => { r.material.opacity = r.userData.op * (.65 + .35 * Math.sin(T * .6 + i * 2.1)); });
  (s.waters || []).forEach(w => { const f = w.material.userData.flow; w.material.map.offset.set(T * f, T * f * .6); });
}

// =====================================================================================
// Found objects: detailed models with their own idle motion. When found they glow, throw soft light rays and twinkle.
// makeProp(kind) → { g, parts, base (origin → bottom), cl (local centre), size, float (hovers), flat (shows its face), c (glow colour) }
const starShape = (ro = .1, ri = .045, n = 5) => { const s = new THREE.Shape(); for (let i = 0; i < n * 2; i++) { const a = Math.PI / 2 + i / (n * 2) * Math.PI * 2, r = i % 2 ? ri : ro; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r); } return s; };
const archShape = (w, h) => { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h - w / 2); s.absarc(0, h - w / 2, w / 2, 0, Math.PI, false); s.lineTo(-w / 2, 0); return s; };
function fitUV(geo) { geo.computeBoundingBox(); const b = geo.boundingBox, p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - b.min.x) / (b.max.x - b.min.x), (p.getY(i) - b.min.y) / (b.max.y - b.min.y)); uv.needsUpdate = true; return geo; }
const lcg = s => () => (s = (s * 16807) % 2147483647) / 2147483647;   // local random stream (never touches the cast's)
const heartPath = (q, x, y, k = 1) => { q.beginPath(); q.moveTo(x, y + 6 * k); q.bezierCurveTo(x - 13 * k, y - 4 * k, x - 7 * k, y - 15 * k, x, y - 6 * k); q.bezierCurveTo(x + 7 * k, y - 15 * k, x + 13 * k, y - 4 * k, x, y + 6 * k); q.fill(); };
const starPath = (q, x, y, r) => { q.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * .45 : r; q.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } q.closePath(); q.fill(); };

const PTEX = {
  compass: () => once('ptCompass', () => tex(256, 256, (q) => {
    const gr = q.createRadialGradient(128, 128, 8, 128, 128, 128); gr.addColorStop(0, '#fffaf0'); gr.addColorStop(1, '#ead9b0'); q.fillStyle = gr; q.fillRect(0, 0, 256, 256);
    q.strokeStyle = '#6b4a1e'; q.lineWidth = 4; q.beginPath(); q.arc(128, 128, 122, 0, 7); q.stroke(); q.lineWidth = 2; q.beginPath(); q.arc(128, 128, 100, 0, 7); q.stroke();
    for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2, r0 = i % 9 === 0 ? 102 : 110; q.lineWidth = i % 9 === 0 ? 3 : 1.5; q.beginPath(); q.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0); q.lineTo(128 + Math.cos(a) * 120, 128 + Math.sin(a) * 120); q.stroke(); }
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 - Math.PI / 2, L = i % 2 ? 46 : 70, w = i % 2 ? 8 : 13;
      for (const s of [-1, 1]) { q.fillStyle = i % 2 ? (s > 0 ? '#c9a24a' : '#9c7a2c') : (s > 0 ? '#1f3a6b' : '#3a62a8'); q.beginPath(); q.moveTo(128, 128); q.lineTo(128 + Math.cos(a) * L, 128 + Math.sin(a) * L); q.lineTo(128 + Math.cos(a + s * Math.PI / 2) * w, 128 + Math.sin(a + s * Math.PI / 2) * w); q.closePath(); q.fill(); } }
    q.font = 'bold 26px Georgia, serif'; q.textAlign = 'center'; q.textBaseline = 'middle';
    [['N', '#c62828'], ['E', '#3a2a1a'], ['S', '#3a2a1a'], ['O', '#3a2a1a']].forEach(([l, col], i) => { const a = i * Math.PI / 2 - Math.PI / 2; q.fillStyle = col; q.fillText(l, 128 + Math.cos(a) * 84, 128 + Math.sin(a) * 84); });
    q.fillStyle = '#c9a24a'; q.beginPath(); q.arc(128, 128, 7, 0, 7); q.fill(); })),
  lidStars: () => once('ptLidStars', () => tex(128, 128, (q) => { const r = lcg(3), gr = q.createRadialGradient(64, 64, 4, 64, 64, 64); gr.addColorStop(0, '#2a3f7a'); gr.addColorStop(1, '#141c3c'); q.fillStyle = gr; q.fillRect(0, 0, 128, 128);
    q.fillStyle = '#ffe9a8'; for (let i = 0; i < 40; i++) { q.beginPath(); q.arc(r() * 128, r() * 128, .6 + r() * 1.6, 0, 7); q.fill(); } q.beginPath(); q.arc(70, 56, 22, 0, 7); q.fill(); q.fillStyle = '#1f2d5c'; q.beginPath(); q.arc(80, 50, 20, 0, 7); q.fill(); })),
  glass: () => once('ptGlass', () => tex(128, 128, (q) => { const gr = q.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#eaf7ff'); gr.addColorStop(.45, '#a9d2f0'); gr.addColorStop(1, '#5f98cf'); q.fillStyle = gr; q.fillRect(0, 0, 128, 128);
    q.fillStyle = 'rgba(255,255,255,.6)'; for (const [x, w] of [[20, 22], [62, 9]]) for (const o of [-128, 0, 128]) { q.beginPath(); q.moveTo(x + o, 128); q.lineTo(x + o + 40, 0); q.lineTo(x + o + 40 + w, 0); q.lineTo(x + o + w, 128); q.fill(); } }, [1, 1])),
  grille: () => once('ptGrille', () => tex(64, 64, (q) => { q.fillStyle = '#d9c38f'; q.fillRect(0, 0, 64, 64); for (let x = 0; x < 64; x += 4) { q.fillStyle = 'rgba(90,60,20,.3)'; q.fillRect(x, 0, 1.5, 64); } for (let y = 0; y < 64; y += 4) { q.fillStyle = 'rgba(255,255,255,.12)'; q.fillRect(0, y, 64, 1); } }, [5, 5])),
  dial: () => once('ptDial', () => tex(128, 128, (q) => { const gr = q.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, '#fff3c4'); gr.addColorStop(1, '#ffb347'); q.fillStyle = gr; q.fillRect(0, 0, 128, 128); q.strokeStyle = q.fillStyle = '#5a3210';
    for (let i = 0; i <= 20; i++) { const a = Math.PI + i / 20 * Math.PI, r0 = i % 5 ? 50 : 44; q.lineWidth = i % 5 ? 1.5 : 3; q.beginPath(); q.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0); q.lineTo(64 + Math.cos(a) * 58, 64 + Math.sin(a) * 58); q.stroke(); }
    q.font = 'bold 11px Arial'; q.textAlign = 'center'; ['55', '70', '90', '120', '160'].forEach((l, i) => { const a = Math.PI + (.1 + i / 4 * .8) * Math.PI; q.fillText(l, 64 + Math.cos(a) * 33, 64 + Math.sin(a) * 33 + 4); }); })),
  map: () => once('ptMap', () => tex(256, 192, (q) => { const r = lcg(9); q.fillStyle = '#d3e2c4'; q.fillRect(0, 0, 256, 192);
    q.fillStyle = 'rgba(70,110,130,.4)'; for (let i = 0; i < 16; i++) { const x = r() * 240, y = r() * 180; q.fillRect(x, y, 10, 2); q.fillRect(x + 4, y + 4, 8, 2); }
    q.fillStyle = '#ead29a'; q.strokeStyle = '#8a6a3a'; q.lineWidth = 3; q.beginPath(); q.moveTo(40, 120); q.bezierCurveTo(28, 60, 110, 28, 160, 40); q.bezierCurveTo(232, 52, 242, 122, 202, 150); q.bezierCurveTo(150, 176, 70, 172, 40, 120); q.fill(); q.stroke();
    q.fillStyle = '#7da35a'; for (const [x, y, s] of [[112, 78, 13], [126, 70, 11], [134, 86, 12], [100, 92, 10]]) { q.beginPath(); q.arc(x, y, s, 0, 7); q.fill(); }
    q.fillStyle = '#8a6a4a'; for (const [x, y] of [[168, 74], [184, 82], [158, 86]]) { q.beginPath(); q.moveTo(x - 12, y + 10); q.lineTo(x, y - 12); q.lineTo(x + 12, y + 10); q.fill(); } q.fillStyle = '#ffffff'; for (const [x, y] of [[168, 74], [184, 82]]) { q.beginPath(); q.moveTo(x - 4, y - 5); q.lineTo(x, y - 12); q.lineTo(x + 4, y - 5); q.fill(); }
    q.strokeStyle = '#6b4423'; q.lineWidth = 3; q.beginPath(); q.moveTo(70, 132); q.lineTo(74, 112); q.stroke(); q.fillStyle = '#3f8f3a'; for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i - 2) * .6; q.beginPath(); q.ellipse(74 + Math.cos(a) * 8, 112 + Math.sin(a) * 6, 9, 3, a, 0, 7); q.fill(); }
    q.strokeStyle = '#b3261e'; q.lineWidth = 3; q.setLineDash([6, 6]); q.beginPath(); q.moveTo(58, 136); q.bezierCurveTo(92, 156, 120, 112, 150, 126); q.bezierCurveTo(176, 138, 188, 122, 198, 112); q.stroke(); q.setLineDash([]);
    q.lineWidth = 7; q.lineCap = 'round'; q.beginPath(); q.moveTo(192, 100); q.lineTo(212, 120); q.moveTo(212, 100); q.lineTo(192, 120); q.stroke();
    q.fillStyle = '#5a3a1a'; q.beginPath(); q.moveTo(30, 18); q.lineTo(36, 44); q.lineTo(30, 38); q.lineTo(24, 44); q.closePath(); q.fill(); q.font = 'bold 13px Georgia, serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText('N', 30, 10);
    for (let i = 0; i < 26; i++) { q.fillStyle = `rgba(140,95,40,${.03 + r() * .06})`; q.beginPath(); q.arc(r() * 256, r() * 192, 5 + r() * 22, 0, 7); q.fill(); }
    const vg = q.createRadialGradient(128, 96, 70, 128, 96, 160); vg.addColorStop(0, 'rgba(90,50,10,0)'); vg.addColorStop(1, 'rgba(90,50,10,.6)'); q.fillStyle = vg; q.fillRect(0, 0, 256, 192); })),
  envelope: () => once('ptEnv', () => tex(256, 180, (q) => { q.fillStyle = '#f7f0e2'; q.fillRect(0, 0, 256, 180); q.fillStyle = 'rgba(0,0,0,.05)'; q.beginPath(); q.moveTo(4, 4); q.lineTo(128, 100); q.lineTo(252, 4); q.fill();
    q.strokeStyle = 'rgba(120,90,50,.5)'; q.lineWidth = 2; q.beginPath(); q.moveTo(4, 4); q.lineTo(128, 100); q.lineTo(252, 4); q.moveTo(4, 176); q.lineTo(104, 96); q.moveTo(252, 176); q.lineTo(152, 96); q.stroke();
    q.font = 'italic bold 26px Georgia, serif'; q.fillStyle = '#2b3a8a'; q.textAlign = 'center'; q.fillText('Para ti', 118, 154); q.fillStyle = '#e63946'; heartPath(q, 178, 146, 1); })),
  clock: () => once('ptClock', () => tex(256, 256, (q) => { q.fillStyle = '#fffaf0'; q.fillRect(0, 0, 256, 256); q.strokeStyle = '#2a2a2a';
    for (let i = 0; i < 60; i++) { const a = i / 60 * Math.PI * 2, r0 = i % 5 ? 112 : 102; q.lineWidth = i % 5 ? 2 : 5; q.beginPath(); q.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0); q.lineTo(128 + Math.cos(a) * 121, 128 + Math.sin(a) * 121); q.stroke(); }
    q.fillStyle = '#1a1a1a'; q.font = 'bold 30px Arial'; q.textAlign = 'center'; q.textBaseline = 'middle'; for (let i = 1; i <= 12; i++) { const a = i / 12 * Math.PI * 2 - Math.PI / 2; q.fillText(String(i), 128 + Math.cos(a) * 82, 128 + Math.sin(a) * 82); }
    q.fillStyle = '#e23b3b'; q.font = 'bold 15px Arial'; q.fillText('¡DESPIERTA!', 128, 172); })),
  planks: () => once('ptPlanks', () => tex(256, 256, (q) => { const r = lcg(5); for (let i = 0; i < 10; i++) { q.fillStyle = hex('#6a3f8f', .85 + r() * .3); q.fillRect(i * 25.6, 0, 25.6, 256); q.fillStyle = 'rgba(0,0,0,.35)'; q.fillRect(i * 25.6, 0, 2.5, 256);
      q.strokeStyle = 'rgba(255,255,255,.1)'; q.lineWidth = 1; for (let k = 0; k < 3; k++) { const x = i * 25.6 + 6 + r() * 14; q.beginPath(); q.moveTo(x, 0); q.bezierCurveTo(x + 4, 80, x - 4, 170, x + 2, 256); q.stroke(); } }
    q.fillStyle = 'rgba(30,15,40,.55)'; for (const y of [40, 206]) q.fillRect(0, y, 256, 14); q.fillStyle = '#e8c35a'; for (const y of [47, 213]) for (let x = 12; x < 256; x += 25.6) { q.beginPath(); q.arc(x, y, 3, 0, 7); q.fill(); } }, [1, 1])),
  soccer: () => once('ptSoccer', () => { const PH = 1.618034, N = [], add = (x, y, z, w) => { const l = Math.hypot(x, y, z); N.push([x / l, y / l, z / l, w]); };
    for (const a of [-1, 1]) for (const b of [-1, 1]) { add(0, a, b * PH, 1 / 2.327); add(a, b * PH, 0, 1 / 2.327); add(b * PH, 0, a, 1 / 2.327); }                       // 12 pentagons
    for (const a of [-1, 1]) for (const b of [-1, 1]) { for (const c of [-1, 1]) add(a, b, c, 1 / 2.267); add(0, a * PH, b / PH, 1 / 2.267); add(a / PH, 0, b * PH, 1 / 2.267); add(a * PH, b / PH, 0, 1 / 2.267); }   // 20 hexagons
    return paint(512, 256, (u, v) => { const ph = u * Math.PI * 2, th = v * Math.PI, x = -Math.cos(ph) * Math.sin(th), y = Math.cos(th), z = Math.sin(ph) * Math.sin(th); let b1 = -9, b2 = -9, i1 = 0;
      for (let i = 0; i < 32; i++) { const n = N[i], s = (x * n[0] + y * n[1] + z * n[2]) * n[3]; if (s > b1) { b2 = b1; b1 = s; i1 = i; } else if (s > b2) b2 = s; }
      const e = b1 - b2; if (e < .0035) return [70, 70, 74]; const k = .8 + .2 * Math.min(1, e / .02), base = i1 < 12 ? 30 : 246; return [base * k, base * k, base * k + (i1 < 12 ? 4 : 0)].map(Math.round); }); }),
  plaque: () => once('ptPlaque', () => tex(128, 40, (q) => { const gr = q.createLinearGradient(0, 0, 0, 40); gr.addColorStop(0, '#ffe08a'); gr.addColorStop(1, '#c9962a'); q.fillStyle = gr; q.fillRect(0, 0, 128, 40); q.strokeStyle = '#8a6418'; q.lineWidth = 3; q.strokeRect(3, 3, 122, 34);
    q.fillStyle = '#5a3a08'; q.font = 'bold 24px Arial'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText('1', 64, 21); starPath(q, 38, 20, 9); starPath(q, 90, 20, 9); })),
  seeds: () => once('ptSeeds', () => tex(128, 128, (q) => { q.fillStyle = '#4a2c12'; q.fillRect(0, 0, 128, 128); for (let i = 0; i < 260; i++) { const a = i * 2.39996, rr = 3.9 * Math.sqrt(i); if (rr > 62) break; q.fillStyle = i % 3 ? '#6b4423' : '#3a200c'; q.beginPath(); q.arc(64 + Math.cos(a) * rr, 64 + Math.sin(a) * rr, 2.6, 0, 7); q.fill(); } })),
  drawing: () => once('ptDrawing', () => tex(256, 192, (q) => { const r = lcg(11); q.fillStyle = '#fffdf6'; q.fillRect(0, 0, 256, 192); q.lineCap = q.lineJoin = 'round';
    const scrib = (col, w, pts) => { q.strokeStyle = col; q.lineWidth = w; q.beginPath(); pts.forEach(([x, y], i) => i ? q.lineTo(x + (r() - .5) * 2, y + (r() - .5) * 2) : q.moveTo(x, y)); q.stroke(); };
    q.fillStyle = '#ffd23f'; q.beginPath(); q.arc(40, 36, 18, 0, 7); q.fill(); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; scrib('#ffb703', 4, [[40 + Math.cos(a) * 24, 36 + Math.sin(a) * 24], [40 + Math.cos(a) * 34, 36 + Math.sin(a) * 34]]); }
    ['#ef4444', '#f59e0b', '#facc15', '#22c55e', '#3b82f6'].forEach((col, i) => { q.strokeStyle = col; q.lineWidth = 5; q.beginPath(); q.arc(196, 84, 46 - i * 6, Math.PI, 2 * Math.PI); q.stroke(); });
    q.fillStyle = '#f4a261'; q.fillRect(80, 92, 56, 48); scrib('#9a3412', 3, [[80, 92], [136, 92], [136, 140], [80, 140], [80, 92]]); q.fillStyle = '#e63946'; q.beginPath(); q.moveTo(72, 94); q.lineTo(108, 62); q.lineTo(144, 94); q.closePath(); q.fill();
    q.fillStyle = '#6b4423'; q.fillRect(100, 116, 14, 24); q.fillStyle = '#7dd3fc'; q.fillRect(86, 100, 12, 12); q.fillRect(118, 100, 12, 12);
    q.fillStyle = '#86efac'; q.fillRect(0, 140, 256, 52); for (let x = 2; x < 256; x += 6) scrib('#16a34a', 3, [[x, 146], [x + 3, 134]]);
    [[164, '#3b82f6', 1], [190, '#ec4899', .85], [212, '#f59e0b', .7]].forEach(([x, col, k]) => { const top = 150 - 40 * k; q.fillStyle = '#ffd7b5'; q.beginPath(); q.arc(x, top, 8 * k + 2, 0, 7); q.fill();
      scrib(col, 7, [[x, top + 12 * k], [x, top + 26 * k]]); scrib('#333', 2.5, [[x - 11, top + 17 * k], [x + 11, top + 17 * k]]); scrib('#333', 2.5, [[x, top + 28 * k], [x - 6, top + 42 * k]]); scrib('#333', 2.5, [[x, top + 28 * k], [x + 6, top + 42 * k]]); });
    q.fillStyle = '#e63946'; heartPath(q, 150, 30, 1); heartPath(q, 238, 150, .8); })),
};

const FX_TEX = {
  halo: () => once('fxHalo', () => tex(128, 128, (q) => { const gr = q.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(.22, 'rgba(255,255,255,.5)'); gr.addColorStop(.55, 'rgba(255,255,255,.13)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = gr; q.fillRect(0, 0, 128, 128); })),
  burst: () => once('fxBurst', () => tex(256, 256, (q) => { q.translate(128, 128); for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, L = i % 2 ? 88 : 126, w = i % 2 ? .06 : .09, gr = q.createLinearGradient(0, 0, Math.cos(a) * L, Math.sin(a) * L);
    gr.addColorStop(0, 'rgba(255,255,255,.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = gr; q.beginPath(); q.moveTo(0, 0); q.lineTo(Math.cos(a - w) * L, Math.sin(a - w) * L); q.lineTo(Math.cos(a + w) * L, Math.sin(a + w) * L); q.closePath(); q.fill(); } })),
  star: () => once('fxStar', () => tex(64, 64, (q) => { const gr = q.createRadialGradient(32, 32, 0, 32, 32, 13); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = gr; q.fillRect(0, 0, 64, 64); q.fillStyle = '#fff';
    for (const [w, h] of [[5, 31], [31, 5]]) { q.beginPath(); q.moveTo(32, 32 - h); q.quadraticCurveTo(32, 32, 32 + w, 32); q.quadraticCurveTo(32, 32, 32, 32 + h); q.quadraticCurveTo(32, 32, 32 - w, 32); q.quadraticCurveTo(32, 32, 32, 32 - h); q.fill(); } })),
  note: k => once('fxNote' + k, () => tex(64, 64, (q) => { q.fillStyle = q.strokeStyle = '#fff'; q.lineWidth = 5; const head = (x, y) => { q.save(); q.translate(x, y); q.rotate(-.4); q.beginPath(); q.ellipse(0, 0, 10, 7, 0, 0, 7); q.fill(); q.restore(); };
    if (k) { head(16, 50); head(46, 44); q.beginPath(); q.moveTo(25, 48); q.lineTo(25, 13); q.moveTo(55, 42); q.lineTo(55, 7); q.stroke(); q.lineWidth = 8; q.beginPath(); q.moveTo(25, 14); q.lineTo(55, 8); q.stroke(); }
    else { head(26, 50); q.beginPath(); q.moveTo(35, 48); q.lineTo(35, 8); q.stroke(); q.beginPath(); q.moveTo(35, 8); q.quadraticCurveTo(52, 18, 46, 36); q.stroke(); } })),
};

function buildProp(kind) {
  const R = lcg(4242), m = new THREE.Group(), parts = { spin: null, needle: null, grow: null, anim: null, reset: null };
  const gold = mat('#ffc93c', { metalness: .75, roughness: .22, emissive: '#6a3c00', emissiveIntensity: .35 }), brass = mat('#d9a441', { metalness: .7, roughness: .3, emissive: '#4a2a00', emissiveIntensity: .3 });
  const gl = (c, k = 1.2, o = {}) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: k, roughness: .3, ...o });
  const lathe = (pts, mt, seg = 28) => { const l = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg), mt); l.castShadow = l.receiveShadow = true; return l; };
  const mesh = (geo, mt) => { const o = new THREE.Mesh(geo, mt); o.castShadow = o.receiveShadow = true; return o; };
  const notes = (n, y0, col) => { const arr = []; for (let i = 0; i < n; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: FX_TEX.note(i % 2), color: col, transparent: true, depthWrite: false })); s.scale.setScalar(.17); s.visible = false; m.add(s); arr.push(s); }
    return { run: t => arr.forEach((s, i) => { const k = (t * .45 + i / n) % 1; s.visible = true; s.position.set(Math.sin(k * 6 + i * 2) * .14 + (i % 2 ? .1 : -.1), y0 + k * .75, .05); s.material.opacity = Math.sin(k * Math.PI); s.material.rotation = Math.sin(k * 5 + i) * .4; }), hide: () => arr.forEach(s => s.visible = false) }; };
  let float = false, flat = false, c = '#ffd27a', centred = true, scale = 1, grip = 0;

  if (kind === 'compass') { float = true; flat = true;
    m.add(lathe([[0, 0], [.3, 0], [.335, .025], [.35, .07], [.335, .11], [.3, .125], [.29, .12]], brass, 32));
    const ft = PTEX.compass(), face = mesh(new THREE.CircleGeometry(.29, 40), new THREE.MeshStandardMaterial({ map: ft, emissive: '#fff4d6', emissiveMap: ft, emissiveIntensity: .45, roughness: .5 })); face.rotation.x = -Math.PI / 2; m.add(at(face, 0, .112, 0));
    const needle = new THREE.Group(); for (const [s, col] of [[1, '#e23b3b'], [-1, '#f4f4f4']]) { const n = mesh(new THREE.ConeGeometry(.04, .21, 4), mat(col, { roughness: .4 })); n.rotation.x = s * Math.PI / 2; n.scale.z = .35; n.position.z = s * .105; needle.add(n); }
    needle.add(ball(.026, gold)); m.add(at(needle, 0, .132, 0)); parts.needle = needle;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(.866, 32, 6, 0, Math.PI * 2, 0, .342), new THREE.MeshStandardMaterial({ color: '#e8f6ff', transparent: true, opacity: .2, roughness: .05, metalness: .2, depthWrite: false })); m.add(at(dome, 0, -.701, 0));
    const lidP = at(new THREE.Group(), 0, .12, -.33), lidM = mat('#d9a441', { metalness: .7, roughness: .3, emissive: '#4a2a00', emissiveIntensity: .3, side: THREE.DoubleSide });
    lidP.add(at(lathe([[0, .06], [.25, .055], [.32, .04], [.345, .015], [.34, 0], [.3, 0]], lidM, 32), 0, 0, .33));
    const inner = mesh(new THREE.CircleGeometry(.29, 32), new THREE.MeshStandardMaterial({ map: PTEX.lidStars(), emissive: '#ffffff', emissiveMap: PTEX.lidStars(), emissiveIntensity: .3, roughness: .5 })); inner.rotation.x = Math.PI / 2; lidP.add(at(inner, 0, .03, .33)); lidP.rotation.x = -1.95; m.add(lidP);
    const crown = cyl(.035, .035, .06, brass, {}, 10); crown.rotation.z = Math.PI / 2; m.add(at(crown, .37, .065, 0)); m.add(at(new THREE.Mesh(new THREE.TorusGeometry(.055, .014, 8, 20), brass), .45, .065, 0));
  } else if (kind === 'musicbox') {
    const wood = tmat(TX.wood(), '#8a4a2a'), velvet = mat('#9b1c3a', { roughness: .9 }), body = box(.62, .3, .46, wood, .03); worldUV(body.geometry, .8); m.add(at(body, 0, .15, 0));
    for (const [x, z] of [[-.31, -.23], [.31, -.23], [-.31, .23], [.31, .23]]) m.add(at(box1(.05, .31, .05, gold, .015), x, .155, z));
    m.add(at(box1(.64, .035, .48, gold, .012), 0, .018, 0)); m.add(at(box1(.62, .025, .03, gold, .01), 0, .29, .225)); m.add(at(box1(.1, .12, .015, gold, .01), 0, .17, .233)); m.add(at(box1(.022, .05, .02, '#1a1208', .005), 0, .16, .241));
    m.add(at(box1(.56, .02, .4, velvet, .005), 0, .29, 0));
    const lp = at(new THREE.Group(), 0, .3, -.23), lid = box(.64, .07, .48, wood, .025); worldUV(lid.geometry, .8); lp.add(at(lid, 0, .035, .24));
    const lin = mesh(new THREE.PlaneGeometry(.52, .38), velvet); lin.rotation.x = Math.PI / 2; lp.add(at(lin, 0, -.003, .24));   // velvet lining with a small oval mirror
    const mt = PTEX.glass(), mir = mesh(new THREE.CircleGeometry(.1, 28), new THREE.MeshStandardMaterial({ map: mt, color: '#b8cfe0', roughness: .55, metalness: 0, emissive: '#8fb6d6', emissiveMap: mt, emissiveIntensity: .1 })); mir.scale.set(1.35, 1, 1); mir.rotation.x = Math.PI / 2; lp.add(at(mir, 0, -.006, .24));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(.1, .012, 6, 28), gold); rim.scale.set(1.35, 1, 1); rim.rotation.x = Math.PI / 2; lp.add(at(rim, 0, -.007, .24));
    lp.rotation.x = -1.85; m.add(lp);
    const bal = new THREE.Group(), skin = mat('#ffd9b8'), pink = mat('#ff8fbf', { roughness: .5 }); bal.add(at(cyl(.06, .07, .02, gold, {}, 16), 0, .01, 0));
    for (const s of [-1, 1]) bal.add(at(cyl(.008, .008, .07, skin, {}, 5), s * .012, .055, 0));
    bal.add(at(new THREE.Mesh(new THREE.ConeGeometry(.065, .035, 14, 1, true), mat('#ffc0dc', { side: THREE.DoubleSide })), 0, .1, 0)); bal.add(at(cyl(.016, .02, .06, pink, {}, 8), 0, .125, 0)); bal.add(at(ball(.02, skin), 0, .17, 0)); bal.add(at(ball(.015, '#5a3a22'), 0, .184, -.008));
    for (const s of [-1, 1]) { const ar = cyl(.006, .006, .07, skin, {}, 4); ar.rotation.z = -s * .5; bal.add(at(ar, s * .037, .19, 0)); }
    m.add(at(bal, 0, .3, .03)); parts.spin = bal;
    const crank = at(new THREE.Group(), .32, .15, 0), ax = cyl(.012, .012, .06, gold, {}, 6); ax.rotation.z = Math.PI / 2; crank.add(at(ax, .03, 0, 0)); crank.add(at(box1(.015, .1, .02, gold, .005), .06, -.04, 0)); crank.add(at(ball(.018, '#5a3a22'), .075, -.085, 0)); m.add(crank);
    const nt = notes(3, .45, '#fff0a8'); parts.anim = t => { bal.rotation.y = -t * 2.2; crank.rotation.x = t * 2.5; nt.run(t); }; parts.reset = nt.hide;
  } else if (kind === 'mirror') { float = true; c = '#bfe9ff'; scale = .78; grip = .2;
    const fr = new THREE.Group(), ring = mesh(new THREE.TorusGeometry(.22, .04, 10, 36), gold); ring.scale.y = 1.3; fr.add(ring);
    const gt = PTEX.glass(), glass = mesh(new THREE.CircleGeometry(.215, 36), new THREE.MeshStandardMaterial({ map: gt, emissive: '#cfe9ff', emissiveMap: gt, emissiveIntensity: .3, roughness: .15, metalness: .2 })); glass.scale.y = 1.3; fr.add(at(glass, 0, 0, .006));
    const back = mesh(new THREE.CircleGeometry(.245, 36), mat('#6a2c8a', { roughness: .4 })); back.scale.y = 1.3; back.rotation.y = Math.PI; fr.add(at(back, 0, 0, -.025));
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; fr.add(at(ball(.026, gold), Math.cos(a) * .262, Math.sin(a) * .262 * 1.3, 0)); }
    fr.add(at(new THREE.Mesh(new THREE.ConeGeometry(.05, .1, 8), gold), 0, .36, 0)); fr.add(at(ball(.036, gl('#ff5fa2', .9)), 0, .43, 0)); m.add(at(fr, 0, .7, 0));
    m.add(at(cyl(.034, .046, .3, gold, {}, 12), 0, .2, 0)); for (const y of [.35, .06]) { const r = new THREE.Mesh(new THREE.TorusGeometry(.046, .013, 6, 16), gold); r.rotation.x = Math.PI / 2; m.add(at(r, 0, y, 0)); } m.add(at(ball(.05, gold), 0, .03, 0));
    parts.anim = t => { gt.offset.x = t * .3; };
  } else if (kind === 'radio') {
    const wood = tmat(TX.wood(), '#7a4424'), sh = archShape(.56, .58), body = mesh(new THREE.ExtrudeGeometry(sh, { depth: .24, bevelEnabled: true, bevelThickness: .02, bevelSize: .02, bevelSegments: 2, curveSegments: 20 }), wood); worldUV(body.geometry, .6); m.add(at(body, 0, .02, -.12));
    const gg = fitUV(new THREE.ShapeGeometry(archShape(.4, .36), 16)), grille = mesh(gg, mat('#ffffff', { map: PTEX.grille(), roughness: .9 })); m.add(at(grille, 0, .18, .142));
    for (const x of [-.1, 0, .1]) m.add(at(box1(.022, .3, .02, wood, .006), x, .32, .15));
    const dial = mesh(new THREE.CircleGeometry(.085, 24, 0, Math.PI), gl('#ffcf7a', .9, { map: PTEX.dial(), emissiveMap: PTEX.dial() })); m.add(at(dial, 0, .07, .142)); m.add(at(new THREE.Mesh(new THREE.TorusGeometry(.088, .008, 4, 20, Math.PI), brass), 0, .07, .143));
    const nd = at(new THREE.Group(), 0, .07, .148); nd.add(at(box1(.006, .075, .004, '#c62828', .002), 0, .037, 0)); m.add(nd);
    for (const s of [-1, 1]) { const k = cyl(.035, .035, .03, '#3a2214', {}, 14); k.rotation.x = Math.PI / 2; m.add(at(k, s * .17, .07, .15)); m.add(at(ball(.012, brass), s * .17, .07, .166)); }
    m.add(at(cyl(.008, .008, .55, metal('#c8ccd2'), {}, 5), .214, .82, -.06)); m.children[m.children.length - 1].rotation.z = -.35; m.add(at(ball(.02, metal('#c8ccd2')), .309, 1.08, -.06));
    const nt = notes(3, .66, '#fff0a8'); parts.anim = t => { nd.rotation.z = Math.sin(t * .7) * 1.1; nt.run(t); }; parts.reset = nt.hide;
  } else if (kind === 'map') { flat = true; c = '#ffe2a0';
    const pt = PTEX.map(), sg = new THREE.PlaneGeometry(.68, .5, 12, 1), p = sg.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 9) * .008); sg.computeVertexNormals();
    const sheet = mesh(sg, new THREE.MeshStandardMaterial({ map: pt, emissive: '#fff4d8', emissiveMap: pt, emissiveIntensity: .35, roughness: .85, side: THREE.DoubleSide })); sheet.rotation.x = -Math.PI / 2; m.add(at(sheet, 0, .012, 0));
    for (const s of [-1, 1]) { const roll = cyl(.042, .042, .52, mat('#dfc286', { roughness: .85 }), {}, 14); roll.rotation.x = Math.PI / 2; m.add(at(roll, s * .36, .042, 0)); for (const z of [-.27, .27]) { const e = cyl(.03, .03, .02, '#8a5a2a', {}, 10); e.rotation.x = Math.PI / 2; m.add(at(e, s * .36, .042, z)); } }
  } else if (kind === 'key') { float = true; c = '#7fe6ff'; scale = .82; grip = .12;
    const km = new THREE.MeshStandardMaterial({ color: '#74d6ff', emissive: '#1597de', emissiveIntensity: .7, roughness: .08, metalness: .1 }), k = new THREE.Group();
    k.add(mesh(new THREE.TorusGeometry(.11, .03, 10, 28), km)); for (let i = 0; i < 3; i++) { const a = Math.PI / 2 + (i - 1) * 1.15; k.add(at(mesh(new THREE.TorusGeometry(.055, .022, 8, 20), km), Math.cos(a) * .14, Math.sin(a) * .14, 0)); }
    const gem = mesh(new THREE.OctahedronGeometry(.06, 0), gl('#ff5fa2', 1.1, { flatShading: true })); k.add(gem); k.add(at(cyl(.024, .024, .5, km, {}, 10), 0, -.36, 0));
    for (const y of [-.14, -.18]) { const r = new THREE.Mesh(new THREE.TorusGeometry(.034, .011, 6, 16), gold); r.rotation.x = Math.PI / 2; k.add(at(r, 0, y, 0)); }
    k.add(at(box1(.12, .05, .03, km, .01), .055, -.565, 0)); k.add(at(box1(.08, .045, .03, km, .01), .035, -.49, 0)); k.add(at(ball(.03, km), 0, -.61, 0)); m.add(at(k, 0, .63, 0));
    parts.anim = t => { gem.rotation.y = t * 2; gem.material.emissiveIntensity = 1.1 + Math.sin(t * 4) * .4; };
  } else if (kind === 'letter') { flat = true; c = '#fff1c8';
    m.add(at(box1(.6, .025, .42, mat('#ffffff', { map: PTEX.envelope(), roughness: .8 }), .008), 0, .0125, 0));
    const seal = mesh(new THREE.CylinderGeometry(.062, .066, .022, 12), mat('#b8202e', { roughness: .45 })); m.add(at(seal, 0, .035, .02));
    const em = mesh(new THREE.ExtrudeGeometry(starShape(.035, .016), { depth: .008, bevelEnabled: false }), mat('#d63a48', { roughness: .4 })); em.rotation.x = -Math.PI / 2; m.add(at(em, 0, .046, .02));
  } else if (kind === 'clock') {
    const red = mat('#e23b3b', { roughness: .35, metalness: .2 }), cb = new THREE.Group(), rim = cyl(.27, .27, .16, red, {}, 32); rim.rotation.x = Math.PI / 2; cb.add(rim);
    const ct = PTEX.clock(); cb.add(at(mesh(new THREE.CircleGeometry(.235, 40), new THREE.MeshStandardMaterial({ map: ct, emissive: '#fff8e0', emissiveMap: ct, emissiveIntensity: .35, roughness: .5 })), 0, 0, .081));
    cb.add(at(new THREE.Mesh(new THREE.TorusGeometry(.245, .025, 8, 36), brass), 0, 0, .08));
    const hh = at(new THREE.Group(), 0, 0, .09), mh = at(new THREE.Group(), 0, 0, .096); hh.add(at(box1(.024, .12, .008, '#1a1a1a', .004), 0, .05, 0)); mh.add(at(box1(.015, .18, .008, '#1a1a1a', .004), 0, .08, 0)); cb.add(hh, mh, at(ball(.018, '#e23b3b'), 0, 0, .102));
    for (const s of [-1, 1]) { const bell = mesh(new THREE.SphereGeometry(.1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), brass); bell.rotation.z = s * -.55; cb.add(at(bell, s * .17, .25, 0)); const post = cyl(.012, .012, .08, brass, {}, 6); post.rotation.z = s * -.55; cb.add(at(post, s * .14, .21, 0)); }
    const ham = at(new THREE.Group(), 0, .26, 0); ham.add(at(box1(.012, .1, .012, brass, .004), 0, .05, 0)); ham.add(at(ball(.022, brass), 0, .1, 0)); cb.add(ham);
    cb.add(at(new THREE.Mesh(new THREE.TorusGeometry(.09, .015, 6, 20, Math.PI), brass), 0, .3, -.03));
    for (const s of [-1, 1]) { const leg = cyl(.014, .02, .1, brass, {}, 6); leg.rotation.z = s * .5; cb.add(at(leg, s * .16, -.28, 0)); cb.add(at(ball(.026, brass), s * .185, -.32, 0)); }
    m.add(at(cb, 0, .346, 0));
    parts.anim = t => { mh.rotation.z = -t * 3; hh.rotation.z = -t * .25; const ring = (t % 3) < 1.05; ham.rotation.z = ring ? Math.sin(t * 70) * .45 : 0; cb.rotation.z = ring ? Math.sin(t * 55) * .05 : 0; cb.position.y = .346 + (ring ? Math.abs(Math.sin(t * 40)) * .015 : 0); };
    parts.reset = () => { cb.rotation.z = 0; cb.position.y = .346; ham.rotation.z = 0; };
  } else if (kind === 'robot') { c = '#7ff5e0';
    const shell = mat('#dfe6ee', { roughness: .35, metalness: .25 }), dark = mat('#2b3442', { roughness: .4 }), accent = mat('#4f8ff7', { roughness: .4 }), rb = new THREE.Group();
    rb.add(at(box(.36, .3, .28, shell, .07), 0, .3, 0)); rb.add(at(box1(.2, .14, .02, dark, .02), 0, .31, .14)); rb.add(at(new THREE.Mesh(new THREE.CircleGeometry(.03, 16), gl('#ff4d7a', 1.4)), -.045, .33, .152));
    ['#ffd23f', '#5dff9a', '#4fc3ff'].forEach((col, i) => rb.add(at(ball(.012, gl(col, 1.3)), .02 + i * .03, .28, .152)));
    for (const s of [-1, 1]) { rb.add(at(box(.1, .12, .3, dark, .05), s * .14, .06, 0)); for (const z of [-.09, .09]) { const w = cyl(.045, .045, .11, '#59636f', {}, 12); w.rotation.z = Math.PI / 2; rb.add(at(w, s * .14, .06, z)); } }
    rb.add(at(cyl(.04, .05, .05, dark, {}, 10), 0, .47, 0)); const head = at(new THREE.Group(), 0, .5, 0); head.add(at(box(.34, .24, .26, shell, .08), 0, .12, 0)); head.add(at(box1(.27, .15, .02, '#0d1b2a', .03), 0, .12, .125));
    const eyeM = gl('#5ff5e0', 1.6), eyes = []; for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.CircleGeometry(.03, 16), eyeM); e.scale.y = 1.3; head.add(at(e, s * .06, .135, .137)); eyes.push(e); }
    const mouth = new THREE.Mesh(new THREE.TorusGeometry(.03, .006, 4, 12, Math.PI), eyeM); mouth.rotation.z = Math.PI; head.add(at(mouth, 0, .088, .137));
    for (const s of [-1, 1]) { const ear = cyl(.04, .04, .04, accent, {}, 12); ear.rotation.z = Math.PI / 2; head.add(at(ear, s * .19, .12, 0)); }
    head.add(at(cyl(.008, .008, .12, '#9aa4b0', {}, 5), 0, .3, 0)); const tip = ball(.03, gl('#ff4466', 1.5)); head.add(at(tip, 0, .37, 0)); rb.add(head);
    const arms = []; for (const s of [-1, 1]) { const piv = at(new THREE.Group(), s * .2, .38, 0); piv.add(at(cyl(.025, .025, .16, accent, {}, 8), 0, -.08, 0)); piv.add(at(ball(.04, shell), 0, -.17, 0)); rb.add(piv); arms.push(piv); }
    m.add(rb);
    parts.anim = t => { head.rotation.z = Math.sin(t * 1.6) * .14; head.rotation.y = Math.sin(t * .9) * .3; arms[1].rotation.z = 2.4 + Math.sin(t * 8) * .4; arms[0].rotation.z = -.2 + Math.sin(t * 2) * .1; const bl = (t % 2.6) < .12; eyes.forEach(e => e.scale.y = bl ? .15 : 1.3); tip.material.emissiveIntensity = Math.sin(t * 6) > 0 ? 2 : .3; rb.position.y = Math.abs(Math.sin(t * 3)) * .02; };
    parts.reset = () => { head.rotation.set(0, 0, 0); arms.forEach(a => a.rotation.set(0, 0, 0)); eyes.forEach(e => e.scale.y = 1.3); rb.position.y = 0; };
  } else if (kind === 'ball') { c = '#ffffff';
    const b = new THREE.Mesh(new THREE.SphereGeometry(.32, 32, 20), new THREE.MeshStandardMaterial({ map: PTEX.soccer(), roughness: .45 })); b.castShadow = b.receiveShadow = true; m.add(at(b, 0, .32, 0)); parts.spin = b;
  } else if (kind === 'lunch') { c = '#ffe08a';
    const red = mat('#e11d48', { roughness: .4 }); m.add(at(box(.62, .3, .4, red, .06), 0, .15, 0)); m.add(at(box1(.64, .04, .42, '#be123c', .02), 0, .3, 0));
    const lp = at(new THREE.Group(), 0, .3, -.2); lp.add(at(box(.62, .08, .4, red, .05), 0, .04, .2)); const hd = new THREE.Mesh(new THREE.TorusGeometry(.1, .018, 6, 16, Math.PI), mat('#facc15', { roughness: .4 })); lp.add(at(hd, 0, .08, .2)); lp.rotation.x = -1.9; m.add(lp);
    const st = mesh(new THREE.ExtrudeGeometry(starShape(.06, .027), { depth: .01, bevelEnabled: false }), mat('#facc15', { roughness: .4 })); m.add(at(st, .14, .15, .2));
    const bread = mat('#f3d29b', { roughness: .8 }); m.add(at(box(.28, .04, .2, bread, .015), -.12, .33, .02)); m.add(at(box1(.3, .014, .22, '#7ad36a', .005), -.12, .355, .02)); m.add(at(box1(.27, .012, .2, '#ffd23f', .004), -.12, .368, .02));
    for (const x of [-.18, -.07]) m.add(at(cyl(.045, .045, .012, '#e63946', {}, 12), x, .38, .02)); m.add(at(box(.28, .045, .2, bread, .018), -.12, .405, .02));
    const ap = sph(.08, mat('#d62828', { roughness: .35 }), {}, 16, 12); ap.scale.y = .9; m.add(at(ap, .14, .385, -.04)); m.add(at(cyl(.007, .007, .05, '#5a3a22', {}, 5), .14, .47, -.04)); const lf = sph(.03, leafMat('#3aa84a'), {}, 6, 4); lf.scale.set(1.4, .3, .7); m.add(at(lf, .165, .475, -.04));
    m.add(at(box1(.08, .15, .06, '#3b82f6', .01), .2, .38, .11)); const straw = cyl(.006, .006, .12, '#ff7ac8', {}, 5); straw.rotation.z = -.3; m.add(at(straw, .21, .5, .11));
  } else if (kind === 'plant') { centred = false; c = '#c8ff8a';
    m.add(lathe([[0, 0], [.2, 0], [.22, .02], [.27, .36], [.3, .37], [.31, .45], [.28, .46], [.26, .41], [0, .41]], mat('#c2602e', { roughness: .85 }), 24)); m.add(at(cyl(.26, .26, .02, '#4a3020', {}, 20), 0, .41, 0));
    const gr = at(new THREE.Group(), 0, .42, 0); m.add(gr); parts.grow = gr;
    const sg = new THREE.CylinderGeometry(.028, .04, 1, 8); sg.translate(0, .5, 0); const stem = mesh(sg, mat('#3e9a3a', { roughness: .6 })); gr.add(stem);
    const lsh = new THREE.Shape(); lsh.moveTo(0, 0); lsh.quadraticCurveTo(.13, .075, .3, 0); lsh.quadraticCurveTo(.13, -.075, 0, 0);   // a pointed leaf, folded along its midrib and drooping at the tip
    const lg = new THREE.ShapeGeometry(lsh, 8); lg.rotateX(-Math.PI / 2); { const q = lg.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i), z = q.getZ(i); q.setY(i, Math.abs(z) * .45 - x * x * .5); } lg.computeVertexNormals(); }
    const lm = c => mat(c, { side: THREE.DoubleSide, roughness: .6 }), leafM = (c, o) => { const lf = new THREE.Mesh(lg, lm(c)); lf.castShadow = true; return lf; };
    const leaves = []; for (let i = 0; i < 4; i++) { const lf = leafM(i % 2 ? '#4cae44' : '#3e9a3a'); lf.userData = { h: .25 + i * .17, a: i * 2.4 }; gr.add(lf); leaves.push(lf); }
    const sprout = new THREE.Group(); for (const s of [-1, 1]) { const sl = leafM('#6ccf4f'); sl.scale.setScalar(.45); sl.rotation.set(0, s > 0 ? 0 : Math.PI, .5); sprout.add(sl); } gr.add(sprout);
    const head = new THREE.Group(), disc = cyl(.13, .13, .05, mat('#ffffff', { map: PTEX.seeds(), roughness: .9 }), {}, 24); disc.rotation.x = Math.PI / 2; head.add(disc);
    const pg = new THREE.SphereGeometry(.5, 10, 6); pg.scale(.2, .07, .03); pg.translate(.19, 0, 0); for (let i = 0; i < 28; i++) { const pt = mesh(pg, mat(i % 2 ? '#ffd23f' : '#ffbe0b', { roughness: .6 })); pt.rotation.z = i / 14 * Math.PI + (i >= 14 ? Math.PI / 14 : 0); pt.position.z = i >= 14 ? -.012 : .004; head.add(pt); }
    head.rotation.x = -.35; gr.add(head);
    const bud = new THREE.Group(), bb = sph(.055, mat('#7cc95a', { roughness: .6 }), {}, 12, 8); bb.scale.set(1, 1.3, 1); bud.add(bb); bud.add(at(sph(.03, mat('#ffd23f', { roughness: .6 }), {}, 8, 6), 0, .062, 0));
    for (let i = 0; i < 5; i++) { const sp = leafM('#4cae44'); sp.scale.setScalar(.32); sp.rotation.set(0, i * 1.2566, 1.1); sp.position.y = -.02; bud.add(sp); } gr.add(bud);
    parts.setGrow = k => { const s = Math.max(.04, k); stem.scale.set(1, s, 1); leaves.forEach((lf, i) => { lf.position.set(0, lf.userData.h * s, 0); lf.rotation.set(0, lf.userData.a, .45); lf.scale.setScalar(clamp((k - .15 - i * .08) / .25)); lf.visible = lf.scale.x > .01; });
      sprout.position.y = s; sprout.scale.setScalar(clamp(1 - (k - .35) / .25) * clamp(k * 6 + .3)); sprout.visible = sprout.scale.x > .01; head.position.set(0, s + .02, .02); head.scale.setScalar(smooth(.62, 1.05, k) * (k > 1 ? 1 + (k - 1) * .3 : 1)); head.visible = head.scale.x > .01;
      bud.position.set(0, s + .04, 0); bud.scale.setScalar(smooth(.3, .55, k) * (1 - smooth(.72, .95, k))); bud.visible = bud.scale.x > .01; };
    parts.setGrow(1);
  } else if (kind === 'trophy') {
    m.add(at(box(.36, .1, .36, '#3a2a1a', .02), 0, .05, 0)); m.add(at(box(.28, .1, .28, '#4a3424', .02), 0, .15, 0)); m.add(at(plane(.2, .06, new THREE.MeshStandardMaterial({ map: PTEX.plaque(), roughness: .4, metalness: .4 })), 0, .15, .142));
    m.add(lathe([[0, .2], [.09, .2], [.1, .22], [.05, .26], [.035, .3], [.055, .34], [.035, .38], [.03, .42], [.06, .45], [.15, .5], [.2, .58], [.22, .68], [.235, .76], [.245, .785], [.225, .785], [.2, .7], [.18, .6], [0, .55]], gold, 28));
    for (const s of [-1, 1]) { const h = mesh(new THREE.TorusGeometry(.08, .02, 8, 16, Math.PI * 1.2), gold); h.rotation.z = s > 0 ? -Math.PI * .6 : Math.PI * .4; m.add(at(h, s * .22, .65, 0)); }
    const st = mesh(new THREE.ExtrudeGeometry(starShape(.07, .032), { depth: .015, bevelEnabled: true, bevelThickness: .006, bevelSize: .006, bevelSegments: 1 }), mat('#fff2a8', { metalness: .6, roughness: .2, emissive: '#ffcf4a', emissiveIntensity: .5 })); m.add(at(st, 0, .65, .2));
  } else if (kind === 'drawing') { flat = true; c = '#fff6d0';
    const dt = PTEX.drawing(), pg = new THREE.PlaneGeometry(.7, .52, 10, 6), p = pg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, Math.pow(Math.abs(x) / .35, 3) * .04 + Math.pow(Math.max(0, y) / .26, 2) * .02); } pg.computeVertexNormals();
    const sheet = mesh(pg, new THREE.MeshStandardMaterial({ map: dt, emissive: '#ffffff', emissiveMap: dt, emissiveIntensity: .25, roughness: .9, side: THREE.DoubleSide })); sheet.rotation.x = -Math.PI / 2; m.add(at(sheet, 0, .01, 0));
    ['#ef4444', '#3b82f6', '#22c55e'].forEach((col, i) => { const cr = new THREE.Group(), bd = cyl(.018, .018, .2, mat(col, { roughness: .6 }), {}, 8); bd.rotation.z = Math.PI / 2; cr.add(bd); const tp = mesh(new THREE.ConeGeometry(.018, .05, 8), mat(col)); tp.rotation.z = -Math.PI / 2; cr.add(at(tp, .125, 0, 0));
      const lb = cyl(.0186, .0186, .1, '#f5f0e1', {}, 8); lb.rotation.z = Math.PI / 2; cr.add(at(lb, -.02, 0, 0)); cr.rotation.y = .3 + i * .5; m.add(at(cr, .44 + i * .05, .018, .12 - i * .1)); });
  } else { /* a tiny magic door in a stone arch */ c = '#ffcf6b';
    const fs = archShape(.62, .86); fs.holes.push(archShape(.45, .73)); const fr = mesh(new THREE.ExtrudeGeometry(fs, { depth: .1, bevelEnabled: true, bevelThickness: .015, bevelSize: .015, bevelSegments: 1, curveSegments: 16 }), tmat(ST.stone(), '#c9c2b8')); worldUV(fr.geometry, .5); m.add(at(fr, 0, 0, -.05));
    const glowP = new THREE.Mesh(new THREE.ShapeGeometry(archShape(.45, .73), 16), gl('#ffd27a', 2.4)); m.add(at(glowP, 0, 0, -.035));
    const pk = PTEX.planks(), hinge = at(new THREE.Group(), -.21, 0, -.03); pk.repeat.set(.5, 1); m.add(hinge);
    const dr = mesh(fitUV(new THREE.ExtrudeGeometry(archShape(.42, .705), { depth: .04, bevelEnabled: false, curveSegments: 16 })), new THREE.MeshStandardMaterial({ map: pk, roughness: .7 })); hinge.add(at(dr, .21, 0, 0));
    const win = new THREE.Mesh(new THREE.CircleGeometry(.07, 20), gl('#ffd88a', 1.6)); hinge.add(at(win, .21, .5, .045)); hinge.add(at(box1(.14, .015, .01, '#3a2414', .003), .21, .5, .05)); hinge.add(at(box1(.015, .14, .01, '#3a2414', .003), .21, .5, .05)); hinge.add(at(new THREE.Mesh(new THREE.TorusGeometry(.075, .012, 6, 20), gold), .21, .5, .048));
    hinge.add(at(ball(.026, gold), .35, .32, .056)); for (const y of [.15, .52]) hinge.add(at(box1(.08, .025, .01, gold, .004), .04, y, .046));
    m.add(at(box1(.52, .035, .16, tmat(ST.stone(), '#b8b0a6'), .01), 0, .017, .09));
    for (const [x, s] of [[.38, 1], [.46, .7], [-.4, .8]]) { m.add(at(cyl(.02 * s, .025 * s, .08 * s, '#f4ead8', {}, 8), x, .04 * s, .06)); const cap = mesh(new THREE.SphereGeometry(.05 * s, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat('#e53935', { roughness: .5 })); m.add(at(cap, x, .075 * s, .06)); }
    parts.anim = t => { hinge.rotation.y = -(.42 + .12 * Math.sin(t * 1.3)); glowP.material.emissiveIntensity = 2.2 + Math.sin(t * 3) * .6; win.material.emissiveIntensity = 1.4 + Math.sin(t * 3 + 1) * .4; };
    parts.reset = () => { hinge.rotation.y = -.42; }; hinge.rotation.y = -.42;
  }

  m.scale.setScalar(scale); m.traverse(o => { if (o.isMesh) o.castShadow = true; }); m.updateMatrixWorld(true);
  const bb = new THREE.Box3(); m.traverse(o => { if (o.isMesh) { o.geometry.computeBoundingBox(); bb.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } });
  const ctr = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3()), g = new THREE.Group(); if (centred) m.position.y = -ctr.y; g.add(m);
  return { g, parts, kind, base: centred ? sz.y / 2 : -bb.min.y, cl: new THREE.Vector3(0, centred ? 0 : ctr.y, 0), size: Math.max(.28, Math.max(sz.x, sz.y, sz.z) / 2), float, flat, c, grip, rest: false, surfY: 0 };
}

// props get their own random stream (textures may call rng()), so the cast that follows never changes
function makeProp(kind) { const save = _s; _s = 1 + Math.floor(hash2(9173, SB.seed || 1) * 2147483645); try { return buildProp(kind); } finally { _s = save; } }

// light backgrounds (snow, sand, pale floors) get a softer glow so nothing washes out to white
const FXDIM = { snow: .45, beach: .6, desert: .7, coast: .7, school: .65, classroom: .7, home: .8, city: .85 };
// glow, light rays, light pool and twinkles around the found object (placed after the shot has set the camera)
const FX = (() => {
  const add = o => { o.visible = false; scene.add(o); return o; };
  const sp = t => add(new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
  const halo = sp(FX_TEX.halo()), burst = sp(FX_TEX.burst()), pool = add(new THREE.Mesh(new THREE.CircleGeometry(1, 32), new THREE.MeshBasicMaterial({ map: FX_TEX.halo(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
  pool.rotation.x = -Math.PI / 2;
  const stars = []; for (let i = 0; i < 16; i++) { const s = sp(FX_TEX.star()); s.userData = { a: hash2(i, 1) * 6.283, e: hash2(i, 2) * 2 - 1, r: .4 + hash2(i, 3) * .45, o: hash2(i, 4), sp: .7 + hash2(i, 5) * .7, sz: .12 + hash2(i, 6) * .14 }; stars.push(s); }
  const v = new THREE.Vector3(), q = new THREE.Quaternion(), qd = new THREE.Quaternion(), eu = new THREE.Euler();
  return { halo, burst, pool, stars, k: 0,
    reset() { this.k = 0; halo.visible = burst.visible = pool.visible = false; stars.forEach(s => s.visible = false); if (typeof PROP !== 'undefined') { PROP.rest = false; if (PROP.parts.reset) PROP.parts.reset(); } },
    update(T) { const p = PROP; syncPts(SET.ff || SET.dust, camera.position, true); syncPts(SET.flakes, camera.position);
      if (!p.g.visible) return; const held = p.g.parent !== scene;
      if (held) { const par = p.g.parent; par.updateWorldMatrix(true, false); par.getWorldQuaternion(q).invert(); qd.setFromEuler(eu.set(p.flat ? .95 : .1, 0, 0)); p.g.quaternion.copy(q.multiply(qd));   // upright in the hand; flat things show their face
        if (p.flat) { const w = p.g.getWorldPosition(v); w.add(new THREE.Vector3().subVectors(camera.position, w).setY(0).normalize().multiplyScalar(.12)); w.y += .05; p.g.position.copy(par.worldToLocal(w)); } }   // held up in front of the fist
      if (!this.k) return;
      const lit = clamp((hemi.intensity + sun.intensity * .35 - .5) / 1.1), dim = (FXDIM[SETNAME] ?? 1) * (1 - .6 * lit); glow.intensity *= (p.flat ? .55 : 1) * (1 - .45 * lit);
      p.g.updateWorldMatrix(true, false); const wp = p.g.localToWorld(p.cl.clone()), k = this.k, s = p.size * p.g.scale.x, away = v.copy(wp).sub(camera.position).normalize();
      glow.position.copy(wp).add(new THREE.Vector3(0, .6, .6)); glow.intensity *= .8;
      halo.visible = true; halo.material.color.set(p.c); halo.position.copy(wp).addScaledVector(away, s * 1.1);   // behind the whole object (lids, mirrors) so it glows around it, not over it halo.scale.setScalar(s * (held ? 2.2 : 3.2) * (1 + .08 * Math.sin(T * 5))); halo.material.opacity = clamp(.35 + .3 * k, 0, .95) * (.45 + .55 * dim);
      if (!held && p.rest) { burst.visible = true; burst.material.color.set(p.c); burst.position.copy(wp).addScaledVector(away, s * 1.3); burst.material.rotation = T * .3; burst.scale.setScalar(s * 4.6 * (1 + .05 * Math.sin(T * 3))); burst.material.opacity = clamp(.2 + .16 * k, 0, .55) * dim * clamp((camera.position.distanceTo(wp) - .7) / 2.3, .35, 1);
        pool.visible = true; pool.material.color.set(p.c); pool.position.set(wp.x, p.surfY + .012, wp.z); pool.scale.setScalar(s * (p.surfY > .05 ? 3.6 : 2.6)); pool.material.opacity = clamp(.28 * k, 0, .5) * dim; if (p.surfY > .05) pool.position.y = .012; }
    } };
})();
const propRest = () => { const p = PROP; p.g.visible = true; p.rest = true; p.surfY = SET.surf ?? Math.max(0, P[1] - .3); const hov = p.float ? .16 + Math.sin(NOW * 2.2) * .05 : 0;
  p.g.position.set(P[0], p.surfY + p.base + hov, P[2]); p.g.rotation.set(0, p.float ? (p.flat ? Math.sin(NOW * .7) * .5 : NOW * .8) : .35, 0); };   // flat things keep their face to us
function propGlow(t, k = 1) { glow.color.set(PROP.c); glow.intensity = (5 + Math.sin(t * 6) * 1.5) * k; FX.k = k; }
function propAnim(t) { const p = PROP.parts; if (p.anim) p.anim(t); else { if (p.spin) p.spin.rotation.y = -t * 3; if (p.needle) p.needle.rotation.y = Math.sin(t * 5) * 1.2 + t * 2; } }
function holdProp() { const p = PROP; p.g.visible = true; p.rest = false; hero.hold.add(p.g); const k = Math.min(1, .42 / p.size); p.g.scale.setScalar(k); p.g.position.set(0, p.flat ? -.1 : -.02, p.flat ? .24 : .1 + (p.base - p.grip) * k); p.g.rotation.set(-1.2, 0, 0); }
const propC = () => { PROP.g.updateWorldMatrix(true, false); return PROP.g.localToWorld(PROP.cl.clone()); };   // world centre of the object
function doSparks(t, pos, sc = 1) { FX.stars.forEach((s, i) => { const u = s.userData, ph = (t * u.sp + u.o) % 1, life = Math.sin(ph * Math.PI), a = u.a + t * .6; s.visible = true; s.material.color.set('#fff3c4');
  s.position.set(pos.x + Math.cos(a) * u.r * sc, pos.y + (u.e * .42 + ph * .35) * sc, pos.z + Math.sin(a) * u.r * sc * .7); s.scale.setScalar(u.sz * sc * life * (1.2 + .3 * Math.sin(t * 9 + i))); s.material.rotation = t * 1.5 + i; }); }
// impact accents done by the compositor: anime speed lines and a white flash on the big moments
function shotFx(a, t, d, v, sh) { const fade = (k, dur, t0 = 0) => k * (1 - clamp((t - t0) / dur)), kind = (sh && sh.fx) || SB.twist || 'glow'; let L = 0, F = 0;
  if (a === 'hook') { if (v % 2) { L = fade(.85, .55); F = fade(.35, .16); } else L = .26; }
  else if (a === 'twist') { if (v % 2) L = fade(.9, .55); else if (kind === 'crash') { L = fade(.6, .45); F = fade(.5, .16); } else if (kind === 'glow' || kind === 'lights') F = fade(.75, .3); }
  else if (a === 'react') L = fade(.75, .45);
  else if (a === 'discover' && v % 3 === 2) L = fade(.6, .45);
  else if (a === 'decide') L = fade(.5, .5);
  else if (a === 'run') { const st = v % 2 === 0 ? d * .9 : d * .6; L = t < st ? .22 : fade(.7, .45, st); }
  else if (a === 'power' || a === 'chase') L = .2;
  speedLines.style.opacity = L.toFixed(3); flashDiv.style.opacity = F.toFixed(3); }

const SET_ALIASES = { lighthouse: 'coast', ocean: 'beach', space: 'moon' };
const setKey = n => SETDEF[n] ? n : (SET_ALIASES[n] || 'forest');
for (const n of new Set([SB.set, ...(SB.shots || []).map(s => s.set || SB.set)])) buildSet(setKey(n));   // only the places this video visits
let SETNAME = setKey(SB.set), SET = sets[SETNAME];

// ---------- cast ----------
const PAL = { skin: ['#f6d5b8', '#f2c9a0', '#e0ac7e', '#c68a5e', '#8d5a3b', '#6b4430'], shirt: ['#ff8a1f', '#3b82f6', '#e11d48', '#10b981', '#8b5cf6', '#f59e0b', '#06b6d4', '#ec4899', '#84cc16'],
  pants: ['#27346b', '#1f2937', '#4b2e1a', '#334155', '#3f3f46', '#1e3a8a'], skirt: ['#ec4899', '#8b5cf6', '#1e3a8a', '#e11d48', '#0f766e'],
  hairC: ['#5a3418', '#1d1d1d', '#8a5a2b', '#d9a441', '#3b2414', '#b5482a', '#2b2b3a'], eyes: ['#6b3f1f', '#3a7bd5', '#2f8f4e', '#8a5a2b', '#5b4636'] };
function lookFor(c) {
  const f = c.gender === 'f', top = pick(['tee', 'tee', 'hoodie', 'jersey', 'stripes', 'jacket']);
  return { skin: pick(PAL.skin), shirt: pick(PAL.shirt), top, sleeves: top === 'hoodie' || top === 'jacket' || rng() < .2 ? 'long' : 'short', stripe: pick(['#ffffff', '#ffd43b', '#1f2937']),
    inner: pick(['#ffffff', '#ffd43b', '#e5e7eb']), graphic: pick(GRAPHICS), num: String(1 + Math.floor(rng() * 23)), pants: pick(PAL.pants), shorts: !f && rng() < .3,
    skirt: f && rng() < .4 ? pick(PAL.skirt) : null, socks: rng() < .3 ? '#ffffff' : null,
    hair: f ? pick(['long', 'pony', 'bun', 'pigtails', 'bob', 'curly']) : pick(['messy', 'short', 'spiky', 'fluffy', 'curly']), hairColor: pick(PAL.hairC), eyes: pick(PAL.eyes), lashes: f, freckles: rng() < .2,
    shoes: pick(['#ffffff', '#222222', '#e11d48', '#3b82f6', '#f59e0b']), glasses: rng() < .14, hat: rng() < .33 ? pick(['cap', 'beanie', 'headphones', 'crown', 'tophat']) : null, hatColor: pick(PAL.shirt),
    backpack: rng() < .3, backpackColor: pick(PAL.shirt), ...(c.look || {}) };
}
const hero = makeChar(lookFor(SB.hero || { gender: 'm' }));
const friendLook = lookFor(SB.friend || { gender: rng() < .5 ? 'f' : 'm' });
while (friendLook.shirt === hero.o.shirt) friendLook.shirt = pick(PAL.shirt);   // never dress them alike
if (friendLook.hat && friendLook.hat === hero.o.hat) friendLook.hat = null;
if (friendLook.hairColor === hero.o.hairColor) friendLook.hairColor = pick(PAL.hairC.filter(c => c !== hero.o.hairColor));
const friend = makeChar(friendLook);
const stranger = makeChar({ adult: true, skin: '#f2c9a0', shirt: '#4a2f7a', top: 'hoodie', sleeves: 'long', graphic: 'none', hood: true, hoodColor: '#3d2468', pants: '#2e1d4d', hair: 'none', hairColor: '#e8e8e8', mustache: true, shoes: '#222222' }); stranger.setFace('hidden');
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
const eyes = new THREE.Group(); const eyeM = new THREE.MeshBasicMaterial({ color: '#ffe04a' }); for (const x of [-.18, .18]) { const e = new THREE.Mesh(new THREE.SphereGeometry(.09, 12, 8), eyeM); e.scale.y = 1.4; eyes.add(at(e, x, 0, 0)); } scene.add(eyes);
const prints = []; const fpT = tex(64, 128, (c) => { c.fillStyle = '#fff'; c.beginPath(); c.ellipse(32, 40, 22, 34, 0, 0, 7); c.fill(); c.beginPath(); c.ellipse(32, 100, 17, 22, 0, 0, 7); c.fill(); });
for (let i = 0; i < 12; i++) { const p = new THREE.Mesh(new THREE.PlaneGeometry(.3, .6), new THREE.MeshBasicMaterial({ color: '#1f8bff', map: fpT, transparent: true, opacity: 0, depthWrite: false })); p.rotation.x = -Math.PI / 2; at(p, (i % 2 ? .28 : -.28), .03, -9 + i * .9); scene.add(p); prints.push(p); }
const noteT = tex(512, 512, (c, w, h) => { c.fillStyle = '#fbf3dc'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(0,0,0,.08)'; for (let y = 90; y < h; y += 56) { c.beginPath(); c.moveTo(20, y); c.lineTo(w - 20, y); c.stroke(); } c.fillStyle = '#2b2b6b'; c.font = 'italic 700 96px Georgia, serif'; c.textAlign = 'center'; const lines = String(SB.note_text || (SB.hero && SB.hero.name) || '???').split('\n'); lines.forEach((l, i) => c.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * 110 + 30)); });
const note = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshStandardMaterial({ map: noteT, emissive: '#fff', emissiveMap: noteT, emissiveIntensity: .35 })); scene.add(note);
const numT = { c: document.createElement('canvas') }; numT.c.width = numT.c.height = 256; numT.t = new THREE.CanvasTexture(numT.c); numT.t.colorSpace = THREE.SRGBColorSpace;
const num = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), new THREE.MeshBasicMaterial({ map: numT.t, transparent: true, depthWrite: false })); scene.add(num); let numLast = null;
function drawNum(n) { if (n === numLast) return; numLast = n; const g = numT.c.getContext('2d'); g.clearRect(0, 0, 256, 256); g.font = '900 200px Arial Black, Arial'; g.textAlign = 'center'; g.lineWidth = 16; g.strokeStyle = '#000'; g.strokeText(n, 128, 200); g.fillStyle = '#ff3b4a'; g.fillText(n, 128, 200); numT.t.needsUpdate = true; }

// ---------- camera ----------
let shake = 0, FILL = 10; const SUNDIR = new THREE.Vector3(.45, .8, .35).normalize();
function cam(pos, target, fov = 40, t = 0) {
  camera.position.set(...pos); camera.fov = fov; camera.updateProjectionMatrix(); const tg = new THREE.Vector3(...target);
  if (shake > 0) { camera.position.x += Math.sin(t * 61) * shake * .12; camera.position.y += Math.sin(t * 47 + 1) * shake * .1; tg.x += Math.sin(t * 53) * shake * .1; }
  if (!shake) { camera.position.x += Math.sin(t * 1.3 + NOW * .7) * .025; camera.position.y += Math.sin(t * 1.7 + NOW) * .02; }   // gentle hand-held drift
  camera.lookAt(tg);
  fill.position.copy(camera.position).add(new THREE.Vector3(.6, .8, 0)); fill.intensity = FILL;
  sun.target.position.set(tg.x, 0, tg.z); sun.position.set(tg.x + SUNDIR.x * 34, SUNDIR.y * 34, tg.z + SUNDIR.z * 34);
  const vd = new THREE.Vector3().subVectors(tg, camera.position).setY(0).normalize(); rim.target.position.set(tg.x, 1.6, tg.z); rim.position.set(tg.x + vd.x * 12, 8, tg.z + vd.z * 12);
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
  renderer.toneMappingExposure = 1.1; FILL = 9 - 3 * dark; SUNDIR.set(...o.sp).normalize();
  rim.color.set(dark > .35 ? '#9fb8ff' : (o.rim || '#fff0d8')); rim.intensity = (o.ri ?? 1.6) * (1 - .35 * dark) + dark * .9;
  if (SET.sunSpr) SET.sunSpr.visible = dark < .4;
}

// ---------- shots ----------
let P, HERO_FIND, FIND_YAW;
function useSet(name) {   // series can travel: each shot may use a different set
  SETNAME = setKey(name); SET = sets[SETNAME];
  for (const k in sets) sets[k].g.visible = k === SETNAME;
  P = SET.prop; HERO_FIND = [P[0] - 1.1, P[2] - .7]; FIND_YAW = Math.atan2(P[0] - HERO_FIND[0], P[2] - HERO_FIND[1]);
}
useSet(SB.set);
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
      const k = eOut(t / .25); cam(V([0, 2.9, 7.8], [0, 2.95, 5.1], k), [0, 2.7, 0], lerp(44, 38, k), t);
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
    applyLight(SET.light, .55); propRest(); propGlow(t); propAnim(t); doSparks(t, propC());
    const k = ease(t / (d * .7));
    pose(hero, { x: HERO_FIND[0], z: HERO_FIND[1], yaw: FIND_YAW, face: v % 3 === 2 ? 'shock' : 'curious', aR: -1.3 * k - .2, aRz: .25, lean: .25 * k, y: -.15 * k, look: [.5, .6] }); hero.lockLook = true;
    if (v % 3 === 0) cam(V([P[0] + 3.0, 2.7, P[2] + 5.4], [P[0] + 2.4, 2.5, P[2] + 4.4], eOut(t / d)), [P[0] - .45, 1.55, P[2] - .3], 40, t);
    else if (v % 3 === 1) { const c = propC(), r = clamp(PROP.size / .33, .85, 1.6); cam(V([c.x + .3 * r, c.y + .75 * r, c.z + 2.4 * r], [c.x + .2 * r, c.y + .5 * r, c.z + 1.6 * r], eOut(t / d)), [c.x, c.y, c.z], 36, t); }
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
      const k = eOut(t / .22); cam(V([0, 2.9, 8.2], [0, 2.95, 5.0], k), [0, 2.7, 0], lerp(46, 38, k), t); return;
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
    const k = eOut(t / .3); cam(V([0, 2.7, 7.6], [0, 2.95, 4.7], k), [0, 2.7, 0], lerp(44, 38, k), t);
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
    const LES = SB.kind === 'lesson'; applyLight(SET.light, LES ? .5 : .95); propRest(); if (PROP.float) PROP.g.rotation.y = Math.sin(t * .9) * .5; propGlow(t, 1.3); propAnim(t);   // the object glows where it was left; eyes watch from the dark
    const c = propC(), r = clamp(PROP.size / .33, .85, 1.6);
    eyes.visible = !LES && t > .5; eyes.position.set(c.x - .55, c.y + .95, c.z - 3.0);   // lessons end softly: no eyes in the dark eyes.scale.y = (t > 1.4 && t < 1.52) ? .1 : 1;
    cam(V([c.x - .25 * r, c.y + 1.0 * r, c.z + 3.4 * r], [c.x - .1 * r, c.y + .55 * r, c.z + 1.9 * r], ease(t / d)), [c.x, c.y + .05, c.z - .3], 40, t);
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
    const hop = Math.abs(Math.sin(t * 6)) * .5; PROP.g.position.set(.9 + Math.sin(t * 1.2) * .5, hop + PROP.base * 2.4, .8); propAnim(t); PROP.g.rotation.set(0, -.4 + Math.sin(t * 2) * .5, 0);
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

// the plant grows across the series: seed (part 1) → sprout (part 2) → sunflower (part 3, via the grow shot)
const PLANT_BASE = { 1: .02, 2: .28, 3: .6 }[SB.episode || 3] ?? .6;
function plantBase() { if (PROP.parts && PROP.parts.setGrow) PROP.parts.setGrow(PLANT_BASE); }

// --- third kid and adult ---
const kidLook = lookFor(SB.kid3 || { gender: rng() < .5 ? 'f' : 'm' });
while (kidLook.shirt === hero.o.shirt || kidLook.shirt === friend.o.shirt) kidLook.shirt = pick(PAL.shirt);
const kid3 = makeChar(kidLook);
const adultF = SB.adult && SB.adult.gender === 'f';
const adult = makeChar({ adult: true, skin: pick(PAL.skin), shirt: pick(['#6b7280', '#7c3aed', '#0f766e', '#9a3412', '#1e40af']), top: 'collar', sleeves: 'long', tie: adultF ? null : pick(['#e11d48', '#1f2937', '#f59e0b']),
  pants: '#374151', skirt: adultF && rng() < .5 ? '#374151' : null, hair: adultF ? pick(['bun', 'bob', 'long']) : 'short', hairColor: pick(['#d1d5db', '#9ca3af', '#4b2e1a', '#1d1d1d']),
  mustache: !adultF && rng() < .6, glasses: rng() < .5, shoes: '#222222', eyes: pick(PAL.eyes), lashes: adultF, hat: null });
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
    doSparks(t, new THREE.Vector3(.6, 3.2, 0)); const k = eOut(t / .25); cam(V([0, 2.8, 7.9], [0, 2.95, 5.3], k), [0, 2.7, 0], lerp(44, 38, k), t); },
  hug(t, d, v, T, sh) { applyLight(SET.light, 0); const a = sh && sh.who && sh.who !== 'h' ? who(sh) : friend;
    const k = ease(t / .5); pose(hero, { x: .55, z: 0, yaw: -Math.PI / 2, face: 'happy', aL: -1.4 * k, aR: -1.4 * k, aLz: .5 * k, aRz: -.5 * k, ...breathe(t) });
    pose(a, { x: -.55, z: 0, yaw: Math.PI / 2, face: 'happy', aL: -1.4 * k, aR: -1.4 * k, aLz: .5 * k, aRz: -.5 * k, ...breathe(t + 1) }); showEmote(hero, '♥', t);
    orbit([0, 2.2, 0], 6.8, lerp(-20, 20, ease(t / d)), 3, 40, t); },
  give(t, d, v, T, sh) { applyLight(SET.light, 0); const rec = sh && sh.who && sh.who !== 'h' ? who(sh) : (SB.kid3 ? kid3 : friend);
    pose(hero, { x: .75, z: 0, yaw: -Math.PI / 2 + .2, face: 'happy', aR: -1.4, ...breathe(t) }); pose(rec, { x: -.85, z: 0, yaw: Math.PI / 2 - .2, face: t > d * .5 ? 'grin' : 'curious', aL: t > d * .5 ? -1.4 : -.3, ...breathe(t) });
    const u = clamp((t - d * .3) / (d * .4)); releaseProp(); PROP.g.visible = true; PROP.g.scale.setScalar(1.1); PROP.g.position.set(lerp(.45, -.45, u), 1.6 - PROP.cl.y * 1.1, .75); PROP.g.rotation.set(PROP.flat ? .9 : 0, Math.PI / 2 - .5, 0); propAnim(t);
    if (u > .9) showEmote(rec, '♥', t - d * .7); doSparks(t, propC());
    if (v % 2) cam([.5, 2.4, 5.2], [0, 1.7, .5], 38, t); else orbit([0, 2, .2], 7.2, lerp(15, 30, ease(t / d)), 3.0, 40, t); },
  help(t, d, v, T, sh) { applyLight(SET.light, 0); propRest(); propAnim(t);
    const crowd = SB.kid3 ? [hero, friend, kid3] : [hero, friend];
    crowd.forEach((c, i) => { const a = (i - (crowd.length - 1) / 2) * 1.25; pose(c, { x: P[0] - .3 + Math.sin(a) * 1.7, z: P[2] - Math.cos(a) * 1.5, yaw: -a * .8, face: 'determined', lean: .3, y: -.15, aR: -1.2 + Math.sin(t * 10 + i) * .5, aL: -.9, ...breathe(t + i) }); });
    doSparks(t, propC()); if (v % 2) cam([P[0] + .3, P[1] + 2.2, P[2] + 4.6], [P[0], P[1] + .4, P[2]], 40, t); else orbit([P[0] - .3, 1.5, P[2]], 8, lerp(-25, 15, ease(t / d)), 3.8, 42, t); },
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
  grow(t, d, v, T, sh) { applyLight(SET.light, 0); propRest(); PROP.surfY = 0; PROP.g.position.set(0, 0, -1); const g = PROP.parts.grow; const k = PLANT_BASE + ease(t / d) * (1.6 - PLANT_BASE) * (v % 2 ? 1 : .7);
    if (PROP.parts.setGrow) PROP.parts.setGrow(k); else if (g) g.scale.set(1, k, 1); propGlow(t, .45); doSparks(t, new THREE.Vector3(0, .5 + k, -1));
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
  NOW = T; U.uTime.value = T; flashDiv.style.opacity = 0; speedLines.style.opacity = 0;
  for (const c of [hero, friend, stranger, kid3, adult]) { c.root.visible = false; c.emote.visible = false; c.st.sweat = false; c.st.tears = false; c.lockLook = false; }
  shards.forEach(x => x.visible = false);
  poof.visible = false; sparks.visible = false; FX.reset(); eyes.visible = false; note.visible = false; num.visible = false; dust.forEach(d => d.visible = false);
  prints.forEach(p => p.material.opacity = 0); flash.visible = false; beamLight.intensity = 0; beamCone.visible = false; glow.intensity = 0; shake = 0;
  releaseProp(); PROP.g.visible = false; PROP.g.scale.setScalar(1); plantBase(); hero.setFace('neutral'); friend.setFace('neutral'); stranger.setFace('hidden');
  const shots = SB.shots; let i = 0; while (i + 1 < shots.length && T >= shots[i + 1].t0) i++;
  const s = shots[i], d = (shots[i + 1]?.t0 ?? SB.duration) - s.t0;
  useSet(s.set || SB.set); if (SET.glass) { const crash = SB.shots.find(x => x.fx === 'crash'); SET.glass.visible = !((crash && T >= crash.t0) || SB.episode === 2); } animateSet(T); scene.updateMatrixWorld(true); confetti.visible = false; portalFx.visible = false; aura.intensity = 0;
  (SHOTS[s.action] || SHOTS.talk)(T - s.t0, d, s.v || 0, T, s); shotFx(s.action, T - s.t0, d, s.v || 0, s);
  const LESSON = SB.kind === 'lesson';
  life(hero, T, LESSON ? s.action === 'talk' : (TALKS.has(s.action) && hero.st.expr !== 'shock'), 0); life(friend, T, s.action === 'talkf', 7);
  if (kid3.root.visible) life(kid3, T, s.action === 'talkk', 11); if (adult.root.visible) life(adult, T, s.action === 'talka', 5);
  if (stranger.root.visible) life(stranger, T, s.action === 'meet' && (s.v || 0) > 0 && stranger.st.expr !== 'hidden', 3);
  if (T - s.t0 < .35 && i > 0 && s.poof) doPoof(T - s.t0, new THREE.Vector3(hero.root.position.x, 1.4, hero.root.position.z));
  for (const c of [hero, friend, stranger, kid3, adult]) { const sh = c.shadow; sh.visible = c.root.visible; if (!sh.visible) continue; const hgt = Math.max(0, c.root.position.y);
    sh.position.set(c.root.position.x, .045, c.root.position.z); sh.scale.setScalar((c.o.adult ? 1.15 : 1) * (1 + hgt * .5)); sh.material.opacity = .5 / (1 + hgt * 1.6); }
  FX.update(T);
  for (const L of [rim, glow, fill, aura]) L.visible = L.intensity > .001;   // a light at zero still costs every pixel its maths: leave it out
  cards(T);
  if (FLAT) toonFrame(); else renderer.render(scene, camera);
  return i;
};
// handle for inspecting a frame from the test tools (draw calls, triangles, which mesh covers what)
window.DBG = { THREE, scene, camera, renderer, sets, TX, ST, MATS, get SET() { return SET; } };
window.READY = true;
