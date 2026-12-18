import * as THREE from './lib/three.module.js';
import * as T from './toon.js';
import * as P from './paint.js';
import { SHOTS, TOTAL, shotAt, camAt, dofAt, LIGHTS, lightFor, actorsAt, worldAt, fxAt } from './story.js';

const W = 1080, H = 1920;
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(W, H, false);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, W / H, 0.08, 1500);
const rx = (a) => a * Math.PI / 180;

// ---------- materials ----------
const grad = (() => { const d = new Uint8Array([90, 90, 90, 255, 255, 255, 255, 255]); const t = new THREE.DataTexture(d, 2, 1); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; })();
const toon = (opts) => new THREE.MeshToonMaterial({ gradientMap: grad, ...opts });
const texM = (c, rx_ = 1, ry_ = 1, color = '#ffffff') => toon({ map: P.tex(c, rx_, ry_), color });
const M = {
  plank: texM(P.planks(1), 1, 6), beam: texM(P.beam(2), 1, 2), beamDark: texM(P.beam(3, [28, 36, 30]), 1, 2),
  rot: texM(P.rotten(4), 1, 1), rotB: texM(P.rotten(14), 1, 1),
  stone: texM(P.stone(4), 1, 1), stoneMoss: texM(P.mossy(P.stone(4), 5, 1.2), 1, 1),
  grass: texM(P.grass(6), 40, 40), dirt: texM(P.dirt(7), 6, 30), plaster: texM(P.plaster(8), 1, 1), plaster2: texM(P.plaster(18, 28), 1, 1),
  roof: texM(P.roof(9), 2, 2), marble: texM(P.marble(10), 1, 1), marbleTop: toon({ color: '#ece2cf' }),
  trunk: toon({ color: '#6a4a32' }), cypress: toon({ color: '#3f6b36' }), pine: toon({ color: '#5c8a3c' }), bush: toon({ color: '#6c9a42' }),
  hill: toon({ color: '#7aa64c' }), hillFar: toon({ color: '#86ad60' }), mount: toon({ color: '#8fa7b8' }), snow: toon({ color: '#f4f6fa' }),
  iron: toon({ color: '#5c5a57' }), bronze: toon({ color: '#b08a4a' }), wood: toon({ color: '#7a5434' }), door: toon({ color: '#5a3a24' }),
  window: toon({ color: '#2b2430' }), red: toon({ color: '#b8282b' }),
};
M.banner = new THREE.MeshToonMaterial({ gradientMap: grad, map: P.tex(P.banner()), alphaTest: 0.5, side: THREE.DoubleSide });
// helmet
const helmetIn = P.tex(P.helmetInside()); helmetIn.wrapS = helmetIn.wrapT = THREE.ClampToEdgeWrapping;
M.helmIn = new THREE.MeshToonMaterial({ gradientMap: grad, map: helmetIn, side: THREE.BackSide });
M.helmOut = toon({ color: '#8f8a7e' });

// ---------- ink / normal-depth contract ----------
const NOINK = 'noink'; // userData flag: never outlined (cards, fx, water handled specially)
const ndMat = new THREE.ShaderMaterial({
  vertexShader: `varying vec3 vN; varying float vD; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); vD = -mv.z; gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `varying vec3 vN; varying float vD; void main(){ vec3 n = normalize(vN); if(!gl_FrontFacing) n = -n; gl_FragColor = vec4(n*.5+.5, vD); }`,
  side: THREE.DoubleSide,
});
const cardNd = (map) => new THREE.ShaderMaterial({
  uniforms: { map: { value: map } },
  vertexShader: `varying vec2 vUv; varying float vD; void main(){ vUv=uv; vec4 mv = modelViewMatrix*vec4(position,1.); vD=-mv.z; gl_Position=projectionMatrix*mv; }`,
  fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying float vD; void main(){ if(texture2D(map,vUv).a<.5) discard; gl_FragColor=vec4(0.,0.,0.,vD); }`,
  side: THREE.DoubleSide,
});
const waterNd = new THREE.ShaderMaterial({
  vertexShader: `varying float vD; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vD=-mv.z; gl_Position=projectionMatrix*mv; }`,
  fragmentShader: `varying float vD; void main(){ gl_FragColor=vec4(.5,1.,.5,vD); }`,
});

// ---------- helpers ----------
const add = (geo, mat, x = 0, y = 0, z = 0, parent = scene, opts = {}) => {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = opts.cast ?? true; m.receiveShadow = true; parent.add(m); return m;
};
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const uvScale = (geo, su, sv) => { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); return geo; };
/** box with world-scaled UVs per face (texel density 1 tile per `t` metres) */
const tbox = (w, h, d, t = 2) => {
  const g = box(w, h, d), uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0] / t, uv.getY(i) * dims[f][1] / t); }
  return g;
};

// ---------- sky ----------
const skyU = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, sunCol: { value: new THREE.Color() }, sunSize: { value: 0 } };
const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 16), new THREE.ShaderMaterial({
  uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform vec3 top, hor, sunDir, sunCol; uniform float sunSize; varying vec3 vP;
    void main(){ float h = clamp(vP.y,0.,1.); vec3 c = mix(hor, top, pow(h, .4)); if(vP.y<0.) c = hor;
      float s = dot(normalize(vP), normalize(sunDir)); c += sunCol * (smoothstep(1.-sunSize, 1.-sunSize*.6, s) + .35*pow(max(s,0.), 24.)*step(.001,sunSize));
      gl_FragColor = vec4(c,1.); }`,
}));
sky.userData.sky = true; scene.add(sky);

// ---------- lights ----------
const hemi = new THREE.HemisphereLight('#ffffff', '#ffffff', 1); scene.add(hemi);
const sun = new THREE.DirectionalLight('#ffffff', 2); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 2;
scene.add(sun); scene.add(sun.target);
scene.fog = new THREE.Fog('#ffffff', 40, 600);

// ---------- world: bengkel sepeda kampung + jalan lomba (Keseharian Jaka Pilot 2) ----------
// LOCK SOLID: semua objek berjarak jelas, tidak saling menembus. Kaki sole y=0.08 di plaza/jalan/trotoar.
const DECK = 0;
const cloths = [];
const world = new THREE.Group(); scene.add(world);
const waterU = { t: { value: 0 }, deep: { value: new THREE.Color('#2f6f8f') }, shal: { value: new THREE.Color('#5fa8bf') }, glint: { value: new THREE.Color('#e9f6ff') } };
const metal = toon({ color: '#c8ccd4' }), metalDark = toon({ color: '#6a7078' }), yellow = toon({ color: '#e8a81c' }),
  orange = toon({ color: '#d96a1e' }), tyre = toon({ color: '#24262c' }), white = toon({ color: '#f2eee4' }),
  blueGlass = toon({ color: '#7ec8e8', emissive: '#2c6c9c', emissiveIntensity: 0.35 }),
  cream = toon({ color: '#fff3d8', emissive: '#e8d9a8', emissiveIntensity: 0.25 });
const beamBetween = (a, b, t, mat, parent = world) => {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = d.length();
  const m = add(box(t, t, len), mat, 0, 0, 0, parent);
  m.position.copy(A).addScaledVector(d, 0.5); m.lookAt(B); return m;
};
const textPlane = (w, h, draw) => {
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * h / w);
  const tex = P.tex(c); tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }));
  mesh.userData.ndSkip = false;
  return { mesh, canvas: c, tex, redraw: () => { draw(c.getContext('2d'), c.width, c.height); tex.needsUpdate = true; } };
};
// tanah: rumput, plaza bengkel (top y=0.08), jalan lomba (top y=0.08), trotoar penonton — tidak tumpang tindih
const ground = add(new THREE.PlaneGeometry(340, 340), M.grass, 0, -0.04, -6, world, { cast: false }); ground.rotation.x = -Math.PI / 2;
add(tbox(21, 0.12, 11, 1.6), M.stone, 0, 0.02, -1.5, world);              // plaza z -7..4
add(tbox(36, 0.12, 3.4, 1.4), M.dirt, 0, 0.02, 6.1, world);               // jalan z 4.4..7.8
add(tbox(36, 0.12, 1.6, 1.4), M.stone, 0, 0.02, 8.7, world);              // trotoar z 7.9..9.5
for (const z of [4.62, 7.58]) add(box(36, 0.03, 0.14), white, 0, 0.095, z, world, { cast: false });
add(box(0.35, 0.03, 3.2), white, -7.5, 0.095, 6.1, world, { cast: false }); // garis start
for (let i = 0; i < 4; i++) add(box(0.35, 0.032, 0.8), i % 2 ? tyre : white, 5.6, 0.096, 4.9 + i * 0.8, world, { cast: false }); // finis kotak-kotak

// ---- SEPEDA (profil samping, rantai BESAR di sisi kamera z+0.16) ----
function makeBike(frameCol, chainCol) {
  const g = new THREE.Group(); world.add(g);
  const frame = toon({ color: frameCol }), chainMat = toon({ color: chainCol, emissive: chainCol, emissiveIntensity: 0.12 });
  const wheels = [];
  for (const wx of [-1.15, 1.15]) {
    const wg = new THREE.Group(); wg.position.set(wx, 0.82, 0); g.add(wg);
    add(new THREE.TorusGeometry(0.82, 0.095, 10, 36), tyre, 0, 0, 0, wg);
    add(new THREE.TorusGeometry(0.68, 0.035, 8, 32), metal, 0, 0, 0, wg);
    for (let i = 0; i < 8; i++) {
      const sp = add(new THREE.CylinderGeometry(0.018, 0.018, 1.32, 5), metal, 0, 0, 0, wg, { cast: false });
      sp.rotation.z = i * Math.PI / 8;
    }
    add(new THREE.SphereGeometry(0.11, 10, 8), metalDark, 0, 0, 0, wg);
    wheels.push(wg);
  }
  const B = (a, b, t = 0.09) => beamBetween(a, b, t, frame, g);
  B([-1.15, 0.82, 0], [-0.35, 1.6, 0]); B([-0.35, 1.62, 0], [0.82, 1.56, 0]); B([0.82, 1.56, 0], [1.15, 0.82, 0]);
  B([0.82, 1.56, 0], [0.05, 0.78, 0]); B([0.05, 0.78, 0], [-0.35, 1.6, 0]); B([0.05, 0.78, 0], [-1.15, 0.82, 0], 0.07);
  B([-0.35, 1.6, 0], [-0.42, 1.78, 0], 0.07); B([0.82, 1.56, 0], [0.74, 1.82, 0], 0.07);
  const saddle = add(new THREE.SphereGeometry(0.3, 12, 8), toon({ color: '#5a3a24' }), -0.45, 1.84, 0, g);
  saddle.scale.set(1.25, 0.38, 0.8);
  const bar = add(new THREE.CylinderGeometry(0.04, 0.04, 0.85, 8), metalDark, 0.74, 1.86, 0, g); bar.rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.075, 8, 6), tyre, 0.74, 1.86, s * 0.44, g);
  // gir + rantai elips besar
  const crank = new THREE.Group(); crank.position.set(0.05, 0.78, 0.16); g.add(crank);
  add(new THREE.TorusGeometry(0.3, 0.05, 8, 28), metalDark, 0, 0, 0, crank);
  add(new THREE.SphereGeometry(0.09, 10, 8), metal, 0, 0, 0, crank);
  for (const s of [-1, 1]) {
    const armM = add(box(0.07, 0.52, 0.05), metalDark, 0, s * 0.24, 0.05, crank);
    add(box(0.3, 0.06, 0.16), tyre, 0, s * 0.5, 0.08, crank);
  }
  add(new THREE.TorusGeometry(0.17, 0.045, 8, 22), metalDark, -1.15, 0.82, 0.16, g);
  const chain = add(new THREE.TorusGeometry(0.6, 0.045, 8, 40), chainMat, -0.55, 0.8, 0.16, g);
  chain.scale.set(1.02, 0.42, 1);
  // lapisan lilin putih di atas rantai (muncul saat digosok; sepeda Teman tidak dipakai)
  const waxMat = new THREE.MeshToonMaterial({ color: '#fff6e0', emissive: '#e8d9a8', emissiveIntensity: 0.3, transparent: true, opacity: 0 });
  const wax = add(new THREE.TorusGeometry(0.6, 0.062, 8, 40), waxMat, -0.55, 0.8, 0.17, g, { cast: false });
  wax.scale.set(1.02, 0.42, 1);
  // butir pasir nempel (sepeda oli)
  const sand = new THREE.Group(); sand.position.set(-0.55, 0.8, 0.24); g.add(sand);
  const sandMat = toon({ color: '#d8b878' });
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2;
    add(new THREE.SphereGeometry(0.045 + (i % 3) * 0.014, 7, 6), sandMat,
      Math.cos(a) * 0.61, Math.sin(a) * 0.26, 0, sand, { cast: false });
  }
  sand.scale.setScalar(0.001);
  // standar parkir
  beamBetween([-0.9, 0.75, -0.1], [-1.05, 0.02, -0.42], 0.06, metalDark, g);
  beamBetween([-0.9, 0.75, 0.1], [-1.05, 0.02, 0.42], 0.06, metalDark, g);
  return { g, wheels, crank, waxMat, sand };
}
const bikeJ = makeBike('#c23a2a', '#8a929c'); bikeJ.g.scale.setScalar(1.12);
const bikeT = makeBike('#2a8a8a', '#2c2c30'); bikeT.g.scale.setScalar(1.05);
// tetesan oli mengkilap di rantai Teman
const oilDrop = add(new THREE.SphereGeometry(0.09, 10, 8),
  toon({ color: '#1c1c22', emissive: '#4a5a7a', emissiveIntensity: 0.5 }), 0, 0, 0, world, { cast: false });
oilDrop.scale.set(0.8, 1.35, 0.8);
// LILIN BESAR (prop utama): batang krem + sumbu + pita merah, ujung menyentuh rantai saat menggosok
const candle = new THREE.Group(); world.add(candle);
const candleBody = add(new THREE.CylinderGeometry(0.17, 0.19, 0.95, 16), cream, 0, 0, 0, candle);
add(new THREE.CylinderGeometry(0.185, 0.185, 0.22, 16), toon({ color: '#c23a2a' }), 0, -0.18, 0, candle);
add(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 6), tyre, 0, 0.55, 0, candle);
const candleTip = add(new THREE.SphereGeometry(0.13, 12, 8), cream, 0, 0.48, 0, candle); candleTip.scale.y = 0.6;
for (const [sx, sy, sz, ss] of [[0.24, 0.42, 0.1, 0.07], [-0.22, 0.2, 0.12, 0.055]]) {
  const sp = new THREE.Group(); sp.position.set(sx, sy, sz); candle.add(sp);
  const sm = toon({ color: '#fff6c8', emissive: '#ffe27a', emissiveIntensity: 1.1 });
  add(box(ss * 2, ss * 0.32, 0.02), sm, 0, 0, 0, sp, { cast: false });
  add(box(ss * 0.32, ss * 2, 0.02), sm, 0, 0, 0, sp, { cast: false });
}
// kaleng oli di meja kerja
const oilCan = new THREE.Group(); oilCan.position.set(-2.55, 1.02, -2.55); world.add(oilCan);
add(new THREE.CylinderGeometry(0.17, 0.19, 0.42, 14), toon({ color: '#3a4a6a' }), 0, 0.21, 0, oilCan);
const spout = add(new THREE.ConeGeometry(0.07, 0.34, 10), metal, 0.13, 0.52, 0, oilCan); spout.rotation.z = -0.6;
add(new THREE.CylinderGeometry(0.175, 0.175, 0.16, 14), yellow, 0, 0.2, 0, oilCan);

// ---- BENGKEL (kiri belakang) ----
const bengkel = new THREE.Group(); bengkel.position.set(-4.7, 0.08, -6.4); world.add(bengkel);
add(tbox(6.4, 3.5, 3.0, 1.6), M.plaster, 0, 1.75, 0, bengkel);
const roofB = add(new THREE.ConeGeometry(4.6, 1.7, 4), M.roof, 0, 4.35, 0, bengkel);
roofB.rotation.y = Math.PI / 4; roofB.scale.set(1.08, 1, 0.62);
add(tbox(1.1, 2.2, 0.14, 1), M.door, -1.7, 1.1, 1.53, bengkel);
for (const wx of [0.4, 2.1]) {
  add(tbox(1.15, 1.05, 0.12, 1), blueGlass, wx, 1.95, 1.53, bengkel);
  add(tbox(1.3, 0.1, 0.16, 1), M.wood, wx, 2.53, 1.53, bengkel);
}
// tenda bergaris miring di depan bengkel (di atas, tidak menyentuh karakter)
for (let i = 0; i < 7; i++) {
  const aw = add(tbox(0.92, 0.07, 1.7, 1), toon({ color: i % 2 ? '#f2eee4' : '#c23a2a' }), -2.76 + i * 0.92, 2.95, 2.25, bengkel);
  aw.rotation.x = 0.42;
}
const signB = textPlane(3.6, 0.8, (g, W, H) => {
  g.fillStyle = '#5a3a20'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#ffe9b8'; g.lineWidth = 10; g.strokeRect(14, 14, W - 28, H - 28);
  g.textAlign = 'center'; g.fillStyle = '#ffe9b8'; g.font = '900 118px DejaVu Sans, sans-serif';
  g.fillText('BENGKEL SEPEDA', W / 2, H / 2 + 46);
});
signB.redraw(); signB.mesh.position.set(1.55, 3.55, 2.62); bengkel.add(signB.mesh);
// papan baru sore hari (muncul di payoff)
const signNew = textPlane(4.2, 0.8, (g, W, H) => {
  g.fillStyle = '#fff6e0'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#c23a2a'; g.lineWidth = 12; g.strokeRect(12, 12, W - 24, H - 24);
  g.textAlign = 'center'; g.fillStyle = '#8a2f1d'; g.font = '900 92px DejaVu Sans, sans-serif';
  g.fillText('DI SINI BISA LILIN RANTAI', W / 2, H / 2 + 38);
});
signNew.redraw(); signNew.mesh.position.set(0.2, 2.62, 1.58); signNew.mesh.scale.setScalar(0.001); bengkel.add(signNew.mesh);
// meja kerja + ban tumpuk + peti + tong
const bench = new THREE.Group(); bench.position.set(-3.1, 0.08, -2.55); world.add(bench);
add(tbox(2.3, 0.12, 0.95, 1), M.plank, 0, 0.92, 0, bench);
for (const [lx, lz] of [[-1.0, -0.36], [1.0, -0.36], [-1.0, 0.36], [1.0, 0.36]])
  add(tbox(0.12, 0.92, 0.12, 1), M.wood, lx, 0.46, lz, bench);
add(tbox(0.7, 0.28, 0.5, 1), toon({ color: '#c23a2a' }), -0.65, 1.12, 0, bench); // kotak perkakas
for (let i = 0; i < 3; i++) {
  const t = add(new THREE.TorusGeometry(0.52, 0.17, 10, 24), tyre, -7.9, 0.42 + i * 0.34, -3.4, world);
  t.rotation.x = Math.PI / 2;
}
for (const [x, z, s, ry] of [[6.9, -3.2, 0.85, 0.4], [7.8, -3.7, 0.65, -0.2], [-8.3, -1.2, 0.8, 0.9]]) {
  const crate = add(tbox(s, s, s, 1), M.plank, x, 0.08 + s / 2, z, world); crate.rotation.y = ry;
}
for (const [x, z] of [[8.5, -2.6], [-8.6, -2.4]])
  add(new THREE.CylinderGeometry(0.36, 0.36, 0.9, 12), toon({ color: '#4a7a9e' }), x, 0.53, z, world);
// sepeda pajangan di rak kanan bengkel (jauh dari aktor)
const bikeShow = makeBike('#e8a81c', '#6a7078'); bikeShow.g.position.set(6.6, 0.08, -4.6); bikeShow.g.scale.setScalar(0.92);

// ---- rumah kampung kanan belakang + pohon + gunung + awan ----
const house = (x, z, w, h, wall, roofCol) => {
  const g = new THREE.Group(); g.position.set(x, 0.08, z); world.add(g);
  add(tbox(w, h, 2.6, 1.6), toon({ color: wall }), 0, h / 2, 0, g);
  const r = add(new THREE.ConeGeometry(w * 0.72, 1.4, 4), toon({ color: roofCol }), 0, h + 0.7, 0, g);
  r.rotation.y = Math.PI / 4; r.scale.z = 0.6;
  add(tbox(0.85, 1.7, 0.12, 1), M.door, -w * 0.22, 0.85, 1.33, g);
  add(tbox(0.9, 0.9, 0.12, 1), blueGlass, w * 0.24, h * 0.58, 1.33, g);
  return g;
};
house(4.6, -7.6, 4.4, 3.0, '#f2e2c4', '#a84a32');
house(9.6, -8.6, 3.8, 2.7, '#d8e8f0', '#5a7a9e');
house(-10.6, -8.2, 4.0, 2.9, '#f0d8c8', '#8a5d3b');
const pine = (x, z, s = 1) => {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s); world.add(g);
  add(new THREE.CylinderGeometry(0.14, 0.22, 1.1, 8), M.trunk, 0, 0.55, 0, g);
  add(new THREE.ConeGeometry(0.95, 2.2, 9), M.cypress, 0, 2.0, 0, g);
  add(new THREE.ConeGeometry(0.68, 1.7, 9), M.pine, 0, 3.05, 0, g);
};
pine(-9.4, 2.2, 1.2); pine(9.8, 1.6, 1.3); pine(-11, -4.5, 1.45); pine(11.5, -5.5, 1.35);
pine(-6.2, -11.5, 1.3); pine(2.2, -12.5, 1.25); pine(7.4, -12, 1.4);
const lampBulbs = [];
const lamp = (x, z) => {
  const g = new THREE.Group(); g.position.set(x, 0.08, z); world.add(g);
  add(new THREE.CylinderGeometry(0.06, 0.09, 2.9, 8), metalDark, 0, 1.45, 0, g);
  const bulbMat = toon({ color: '#fff2cf', emissive: '#ffbe5a', emissiveIntensity: 0.12 });
  add(new THREE.SphereGeometry(0.21, 12, 10), bulbMat, 0, 3.05, 0, g, { cast: false });
  add(new THREE.ConeGeometry(0.36, 0.3, 10), metalDark, 0, 3.34, 0, g);
  lampBulbs.push(bulbMat);
};
lamp(-8.8, 8.7); lamp(8.9, 8.7); lamp(-9.2, -0.6); lamp(9.4, -1.2);
for (const [x, z, s] of [[-6.4, 3.4, 0.75], [6.6, 3.2, 0.85], [-9.0, -6.4, 0.95], [8.8, -6.8, 0.8], [1.8, -10.6, 0.7]]) {
  const b = add(new THREE.SphereGeometry(s, 10, 8), M.bush, x, s * 0.55, z, world); b.scale.y = 0.65;
}
const mountain = (x, z, r, h, mat) => {
  add(new THREE.ConeGeometry(r, h, 9), mat, x, h / 2 - 0.05, z, world);
  add(new THREE.ConeGeometry(r * 0.34, h * 0.3, 9), M.snow, x, h - h * 0.15 - 0.05, z, world);
};
mountain(-26, -44, 11, 16, M.mount); mountain(27, -46, 12, 18, M.mount); mountain(0, -58, 16, 20, M.mount);
for (const [x, z, r] of [[-42, -62, 32], [44, -66, 36], [0, -92, 46]]) {
  const h = add(new THREE.SphereGeometry(r, 18, 10), M.hillFar, x, -r * 0.55, z, world, { cast: false }); h.scale.y = 0.5;
}
const nearClouds = [];
for (const [x, y, z, s] of [[-16, 22, -44, 2.2], [14, 24, -50, 2.7], [-4, 27, -58, 3.2], [24, 21, -36, 1.9], [-26, 23, -34, 2.0]]) {
  const g = new THREE.Group(); g.position.set(x, y, z); world.add(g);
  const cm = new THREE.MeshBasicMaterial({ color: '#eef4fb', fog: false, transparent: true, opacity: 0.88 });
  for (const [dx, dy, r] of [[0, 0, 1.6], [-1.7, -0.25, 1.15], [1.7, -0.2, 1.25], [0.6, 0.55, 1.05]]) {
    const puff = add(new THREE.SphereGeometry(r, 14, 10), cm, dx, dy, 0, g, { cast: false }); puff.scale.y = 0.55;
  }
  g.scale.setScalar(s); g.userData.x0 = x; nearClouds.push(g);
}

// ---- gerbang finis + kerucut + bendera start + umbul-umbul ----
add(new THREE.CylinderGeometry(0.09, 0.11, 3.6, 10), metalDark, 5.6, 1.88, 4.35, world);
add(new THREE.CylinderGeometry(0.09, 0.11, 1.15, 10), metalDark, 5.6, 0.65, 7.85, world);
add(box(0.14, 0.14, 3.7), metalDark, 5.6, 3.62, 6.1, world);
const finis = textPlane(2.3, 0.58, (g, W, H) => {
  g.fillStyle = '#1d2430'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? '#ffffff' : '#1d2430'; g.fillRect(i * W / 12, 0, W / 12, 34); g.fillStyle = i % 2 ? '#1d2430' : '#ffffff'; g.fillRect(i * W / 12, H - 34, W / 12, 34); }
  g.textAlign = 'center'; g.fillStyle = '#ffd94a'; g.font = '900 130px DejaVu Sans, sans-serif';
  g.fillText('FINIS', W / 2, H / 2 + 52);
});
finis.redraw(); finis.mesh.position.set(5.6, 3.28, 6.1); finis.mesh.rotation.y = -Math.PI / 2 + 0.0; world.add(finis.mesh);
finis.mesh.rotation.y = 0; finis.mesh.position.z = 4.32; // papan di tiang seberang, menghadap kamera
for (const [x, z] of [[-5.5, 4.7], [-2.5, 4.7], [0.5, 4.7], [3.5, 4.7], [6.8, 4.7]]) {
  add(new THREE.ConeGeometry(0.22, 0.55, 12), orange, x, 0.36, z, world);
  add(new THREE.CylinderGeometry(0.16, 0.19, 0.14, 12), white, x, 0.38, z, world);
}
const flagG = new THREE.Group(); flagG.position.set(-7.5, 0.08, 3.9); world.add(flagG);
add(new THREE.CylinderGeometry(0.05, 0.07, 3.1, 8), M.wood, 0, 1.55, 0, flagG);
const flagCloth = new THREE.Group(); flagCloth.position.set(0, 2.95, 0); flagG.add(flagCloth);
add(box(1.15, 0.72, 0.04), toon({ color: '#2a9e4a' }), 0.6, -0.36, 0, flagCloth);
add(box(1.15, 0.2, 0.045), white, 0.6, -0.36, 0, flagCloth);
for (const bx of [-12.5, 12.5]) { // umbul-umbul hanya di ujung jauh, jangan halangi kamera
  add(new THREE.CylinderGeometry(0.045, 0.06, 3.4, 8), M.wood, bx, 1.78, 8.9, world);
  const cols = ['#c23a2a', '#e8c832', '#2a8a8a', '#3a6ac8'];
  for (let i = 0; i < 4; i++) {
    const fl = add(box(0.34, 0.5, 0.03), toon({ color: cols[(i + Math.round(bx)) % 4 < 0 ? 0 : (i + Math.round(bx)) % 4] }),
      bx + 0.2, 3.15 - i * 0.55, 8.9, world, { cast: false });
    fl.rotation.z = 0.18;
  }
}
// debu lomba di belakang sepeda Teman
const dustMat = new THREE.MeshBasicMaterial({ color: '#e2cc9a', transparent: true, opacity: 0, depthWrite: false });
const dustPuffs = [];
for (let i = 0; i < 10; i++) {
  const d = new THREE.Mesh(new THREE.SphereGeometry(0.22 + (i % 3) * 0.09, 9, 7), dustMat);
  d.userData.ndSkip = true; d.renderOrder = 3; world.add(d); dustPuffs.push(d);
}

// ---- PAPAN BUKU CATATAN (mekanisme +-65%): sketsa oli vs lilin ----
const notebookG = new THREE.Group(); notebookG.position.set(0.2, 0.4, -2.9); world.add(notebookG);
add(tbox(5.0, 3.3, 0.16, 1), M.wood, 0, 1.65, -0.1, notebookG);
for (const s of [-1, 1]) add(tbox(0.16, 1.1, 0.16, 1), M.wood, s * 2.1, -0.4, 0, notebookG);
const nb = textPlane(4.7, 3.0, (g, W, H) => {
  g.fillStyle = '#fff6e0'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#c8b088'; g.lineWidth = 4;
  for (let y = 120; y < H - 40; y += 64) { g.beginPath(); g.moveTo(40, y); g.lineTo(W - 40, y); g.stroke(); }
  g.textAlign = 'center'; g.fillStyle = '#5a3a20'; g.font = '900 62px DejaVu Sans, sans-serif';
  g.fillText('BUKU CATATAN JAKA', W / 2, 82);
  const panel = (cx, title, col, stuck) => {
    g.fillStyle = col; g.font = '900 58px DejaVu Sans, sans-serif'; g.fillText(title, cx, 185);
    // rantai elips + gir
    g.strokeStyle = col; g.lineWidth = 17;
    g.beginPath(); g.ellipse(cx, 330, 165, 72, 0, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 11; g.beginPath(); g.arc(cx + 150, 330, 46, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(cx - 150, 330, 32, 0, Math.PI * 2); g.stroke();
    // butir pasir
    g.fillStyle = '#c89858';
    for (let i = 0; i < 22; i++) {
      const a = i / 22 * Math.PI * 2;
      const px = stuck ? cx + Math.cos(a) * 165 : cx - 150 + (i % 8) * 42;
      const py = stuck ? 330 + Math.sin(a) * 72 : 455 + Math.floor(i / 8) * 34;
      g.beginPath(); g.arc(px, py, 11, 0, Math.PI * 2); g.fill();
    }
    g.font = '900 50px DejaVu Sans, sans-serif'; g.fillStyle = col;
    g.fillText(stuck ? 'pasir NEMPEL' : 'pasir JATUH', cx, 575);
  };
  panel(W * 0.26, 'OLI BASAH', '#2c2c30', true);
  panel(W * 0.74, 'LILIN KERING', '#b8862a', false);
  g.strokeStyle = '#8a7a5a'; g.lineWidth = 5;
  g.beginPath(); g.moveTo(W / 2, 150); g.lineTo(W / 2, H - 60); g.stroke();
});
nb.redraw(); nb.mesh.position.set(0, 1.65, 0.02); notebookG.add(nb.mesh);
notebookG.scale.setScalar(0.001);
const lampBulb = { material: { emissiveIntensity: 1 } };

// clouds: painted billboards far away (no fog, no ink)
const clouds = [];
{ const r = P.rng(90);
  for (let i = 0; i < 14; i++) {
    const c = document.createElement('canvas'); c.width = 600; c.height = 400; const pen = new T.Pen(c.getContext('2d')); pen.ol = 0;
    pen.g.translate(300, 200); pen.g.scale(1.4, 1.2); pen.g.translate(-300, -200); T.fxCloud(pen, i + 1);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.667), new THREE.MeshBasicMaterial({ map: P.tex(c), transparent: true, fog: false, depthWrite: false }));
    const a = r() * Math.PI * 2, d = 650 + r() * 250; m.position.set(Math.cos(a) * d, 120 + r() * 160, Math.sin(a) * d); m.scale.setScalar(160 + r() * 140);
    m.userData.ndSkip = true; m.renderOrder = -1; scene.add(m); clouds.push(m);
  } }

// ---------- cards ----------
const CW = 1200, CH = 2000, CM = 2.25; // canvas px, card height in metres (design 600x1000 -> 2.25 m)
const cardGeo = new THREE.PlaneGeometry(CM * 0.6, CM); cardGeo.translate(0, CM / 2 - CM * 0.025, 0);
const blobTex = P.tex(P.radial('20,14,30', 0.6));
class Card {
  constructor(scale = 1) {
    [this.c, this.g] = (() => { const c = document.createElement('canvas'); c.width = CW; c.height = CH; return [c, c.getContext('2d')]; })();
    this.t = new THREE.CanvasTexture(this.c); this.t.colorSpace = THREE.SRGBColorSpace; this.t.anisotropy = 4;
    this.mat = new THREE.MeshBasicMaterial({ map: this.t, transparent: true, alphaTest: 0.02, side: THREE.DoubleSide, fog: true });
    this.mesh = new THREE.Mesh(cardGeo, this.mat); this.mesh.userData.nd = cardNd(this.t); this.mesh.castShadow = true;
    this.mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: this.t, alphaTest: 0.5 });
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, fog: true }));
    this.blob.rotation.x = -Math.PI / 2; this.blob.userData.ndSkip = true; this.blob.renderOrder = 1;
    scene.add(this.mesh); scene.add(this.blob); this.key = ''; this.mesh.visible = this.blob.visible = false;
  }
  draw(key, fn, sticker = false) {
    if (key === this.key) return; this.key = key;
    const g = this.g; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, CW, CH); g.setTransform(CW / 600, 0, 0, CH / 1000, 0, 0);
    const p = new T.Pen(g); fn(p); this.t.needsUpdate = true;
    if (sticker) {
      // ricksclips house style: thick white "sticker" halo around the character silhouette,
      // stamped in 8 directions behind the drawing so the character always pops off the background
      const sil = document.createElement('canvas'); sil.width = CW; sil.height = CH;
      const sg = sil.getContext('2d'); sg.drawImage(this.c, 0, 0);
      sg.globalCompositeOperation = 'source-in'; sg.fillStyle = '#ffffff'; sg.fillRect(0, 0, CW, CH);
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-over';
      const d = 24; // canvas px (~12 design units)
      for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d], [d, d], [-d, -d], [d, -d], [-d, d]]) g.drawImage(sil, dx, dy);
      g.restore();
      this.t.needsUpdate = true;
    }
  }
}
const cards = []; const getCard = (i) => cards[i] || (cards[i] = new Card());

// ---------- render targets & post ----------
const rtColor = new THREE.WebGLRenderTarget(W, H, { samples: 4, type: THREE.HalfFloatType });
const rtNd = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
const rtInk = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType });
const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), fsGeo = new THREE.PlaneGeometry(2, 2);
const fs = (mat) => { const s = new THREE.Scene(); s.add(new THREE.Mesh(fsGeo, mat)); return s; };
const inkU = { col: { value: rtColor.texture }, nd: { value: rtNd.texture }, res: { value: new THREE.Vector2(W, H) }, px: { value: 1.6 }, fogCol: { value: new THREE.Color() },
  sat: { value: 1.08 }, lift: { value: new THREE.Color(0, 0, 0) }, gain: { value: new THREE.Color(1, 1, 1) }, vig: { value: 0.22 }, flash: { value: 0 } };
const inkScene = fs(new THREE.ShaderMaterial({ uniforms: inkU, vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
  fragmentShader: `uniform sampler2D col, nd; uniform vec2 res; uniform float px, sat, vig, flash; uniform vec3 fogCol, lift, gain; varying vec2 vUv;
  float edgeAt(vec2 uv, float r){
    vec4 c = texture2D(nd, uv); if (dot(c.rgb,c.rgb) < .01) return 0.; float d = c.a; vec3 n = c.rgb*2.-1.;
    float e = 0.; float rr = r * clamp(7./d, .62, 1.25);
    for (int i=0;i<16;i++){ float a = float(i)*.785398 + (i>7 ? .39 : 0.); float k = i>7 ? .5 : 1.;
      vec2 o = vec2(cos(a), sin(a))*rr*k/res; vec4 s = texture2D(nd, uv+o);
      float ds = s.a; bool card = dot(s.rgb,s.rgb) < .01;
      if (card && ds > 0.) continue;            // character cards: never outlined by the world ink
      if (card) ds = 1e4;                        // sky
      vec3 ns = s.rgb*2.-1.;
      e = max(e, smoothstep(.006, .02, (ds - d)/d));                           // depth jump, near side only
      if (!card && abs(ds-d)/d < .06) e = max(e, smoothstep(.88, .72, dot(n, ns)) * .9); // crease
    }
    return e * (1. - smoothstep(100., 400., d)*.85);
  }
  void main(){
    vec3 c = texture2D(col, vUv).rgb;
    float e = edgeAt(vUv, px);
    c = mix(c, vec3(.012,.01,.014), e);
    if (flash < -0.5) c = vec3(e);
    float l = dot(c, vec3(.299,.587,.114)); c = mix(vec3(l), c, sat);
    c = c*gain + lift;
    vec2 q = vUv-.5; c *= 1. - vig*dot(q*vec2(1.,.75), q*vec2(1.,.75))*2.2;
    c = mix(c, vec3(1.), flash);
    gl_FragColor = vec4(c,1.); }` }));
const dofU = { src: { value: rtInk.texture }, nd: { value: rtNd.texture }, res: { value: new THREE.Vector2(W, H) }, focus: { value: 5 }, cinf: { value: 0 }, near: { value: 1 } };
const dofScene = fs(new THREE.ShaderMaterial({ uniforms: dofU, vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
  fragmentShader: `uniform sampler2D src, nd; uniform vec2 res; uniform float focus, cinf, near; varying vec2 vUv;
  float coc(vec2 uv){ float d = texture2D(nd, uv).a; if (d <= 0.) d = 2000.; float k = 1. - focus/d; return k > 0. ? cinf*k : min(-k*cinf*near, cinf*1.4); }
  void main(){
    float c0 = coc(vUv);
    if (cinf < .5 || c0 < .6) { gl_FragColor = linearToOutputTexel(vec4(texture2D(src, vUv).rgb, 1.)); return; }
    vec3 acc = vec3(0.); float wsum = 0.;
    for (int i=0;i<48;i++){ float fi = float(i); float r = sqrt((fi+.5)/48.); float a = fi*2.39996;
      vec2 o = vec2(cos(a), sin(a))*r*c0/res; float cs = coc(vUv+o);
      float w = smoothstep(r*c0-1.5, r*c0+.5, cs + .5);
      acc += texture2D(src, vUv+o).rgb*w; wsum += w; }
    gl_FragColor = linearToOutputTexel(vec4(acc/max(wsum,1e-3), 1.)); }` }));
// final copy with sRGB handled by the renderer output (we render to screen with linear->sRGB in the shader chunk)
dofScene.children[0].material.toneMapped = false;

// ---------- per-frame state ----------
const tmpV = new THREE.Vector3();
function applyLight(L, f) {
  hemi.color.set(L.sky); hemi.groundColor.set(L.ground); hemi.intensity = L.hemi;
  sun.color.set(L.sun); sun.intensity = L.sunI;
  scene.fog.color.set(L.fog); scene.fog.near = L.fogNear; scene.fog.far = L.fogFar;
  skyU.top.value.set(L.skyTop); skyU.hor.value.set(L.skyHor); skyU.sunCol.value.set(L.sunDisc || '#000'); skyU.sunSize.value = L.sunSize || 0;
  inkU.sat.value = L.sat; inkU.gain.value.set(L.gain || '#ffffff'); inkU.lift.value.set(L.lift || '#000000');
  waterU.deep.value.set(L.waterDeep); waterU.shal.value.set(L.waterShal); waterU.glint.value.set(L.glint);
}
function placeSun(L, focus) {
  // sun direction from azimuth/elevation in world space
  const az = rx(L.az), el = rx(L.el); tmpV.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
  skyU.sunDir.value.copy(tmpV);
  sun.position.copy(focus).addScaledVector(tmpV, 80); sun.target.position.copy(focus);
  const ext = L.shadowExt || 30, sc = sun.shadow.camera; sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 1; sc.far = 200; sc.updateProjectionMatrix();
}

function worldState(S, f) {
  const W = worldAt(f);
  // sepeda mengikuti track story (bengkel -> start -> lomba -> finis -> bengkel)
  bikeJ.g.position.set(W.bikeJ[0], 0.08, W.bikeJ[1]);
  bikeT.g.position.set(W.bikeT[0], 0.08, W.bikeT[1]);
  for (const w of bikeJ.wheels) w.rotation.z = -W.spinJ;
  for (const w of bikeT.wheels) w.rotation.z = -W.spinT;
  bikeJ.crank.rotation.z = -W.spinJ * 0.9;
  bikeT.crank.rotation.z = -W.spinT * 0.9;
  bikeJ.waxMat.opacity = W.wax * 0.95;
  bikeT.sand.scale.setScalar(Math.max(0.001, W.sandChain));
  // tetesan oli di rantai bawah Teman
  oilDrop.position.set(W.bikeT[0] - 0.58, 0.42, W.bikeT[1] + 0.2);
  oilDrop.scale.set(0.8, 1.35 * W.oilDrip, 0.8);
  // lilin: nempel rantai Jaka saat menggosok, di meja kerja saat lomba
  if (W.candleAt === 'chain') {
    candle.position.set(W.bikeJ[0] - 0.62 + W.rub * 0.38, 0.78, W.bikeJ[1] + 0.52);
    candle.rotation.z = 1.15; candle.rotation.x = 0.15;
  } else {
    candle.position.set(-2.15, 1.45, -2.55);
    candle.rotation.z = 0; candle.rotation.x = 0;
  }
  // debu lomba beterbangan di belakang roda Teman
  dustMat.opacity = W.dust * 0.32;
  dustPuffs.forEach((d, i) => {
    const ph = (f * 0.06 + i * 0.37) % 1;
    d.position.set(W.bikeT[0] - 1.6 - ph * 1.7, 0.3 + ph * 0.8 + Math.sin(i * 2.4) * 0.12, W.bikeT[1] - 0.35);
    d.scale.setScalar((0.38 + ph * 0.7) * Math.max(0.001, W.dust));
  });
  // papan buku catatan naik saat mekanisme, turun sebelum putaran 2
  notebookG.scale.setScalar(Math.max(0.001, W.notebook));
  notebookG.position.y = 0.35 + W.notebook * 0.55;
  // bendera start terangkat, papan baru muncul, lampu sore menyala
  flagCloth.rotation.z = -W.flag * 0.55 + Math.sin(f * 0.11) * 0.05;
  signNew.mesh.scale.setScalar(f >= 3480 ? Math.min(1, (f - 3480) / 40 + 0.001) : 0.001);
  for (const m of lampBulbs) m.emissiveIntensity = 0.12 + W.lamp * 1.5;
  for (const [i, g] of nearClouds.entries()) g.position.x = g.userData.x0 + Math.sin(f * 0.0022 + i * 1.7) * 1.6;
}

function drawActors(list, cam) {
  cards.forEach((c) => { c.mesh.visible = c.blob.visible = false; });
  list.forEach((a, i) => {
    const c = getCard(i);
    c.draw(a.key, a.draw, a.sticker);
    c.mesh.visible = true; c.mesh.position.set(a.x, a.y, a.z);
    const s = a.s || 1; c.mesh.scale.set(s * (a.flip ? -1 : 1), s, s);
    c.mesh.rotation.set(0, Math.atan2(cam.position.x - a.x, cam.position.z - a.z) + (a.yaw || 0), a.roll || 0);
    c.mat.color.set(a.tint || '#ffffff'); c.mat.opacity = a.alpha ?? 1;
    c.mesh.castShadow = a.shadow !== false;
    c.mesh.renderOrder = a.order || 2;
    if (a.blob !== false && a.y < DECK + 0.5) { c.blob.visible = true; c.blob.position.set(a.x, (a.ground ?? DECK) + 0.02, a.z); c.blob.scale.set(0.95 * s, 0.6 * s, 1); }
  });
}


const swapForNd = (on) => {
  scene.traverse((o) => {
    if (!o.isMesh) return;
    if (on) {
      o.userData.mat0 = o.material;
      if (o.userData.ndSkip) { o.userData.vis0 = o.visible; o.visible = false; return; }
      if (o === sky || o.userData.sky) { o.userData.vis0 = o.visible; o.visible = false; return; }
      o.material = o.userData.nd || ndMat;
    } else {
      o.material = o.userData.mat0; if (o.userData.vis0 !== undefined) { o.visible = o.userData.vis0; delete o.userData.vis0; }
    }
  });
};

// Timing visual langsung mengikuti VO 127,1 dtk (338 kata, 159,6 kata/menit), total 3870 frame.
const TIME_WARP = 1;
window.renderFrame = (fIn) => {
  const f = Math.min(TOTAL - 1, fIn);
  const S = shotAt(f), L = lightFor(S, f), C = camAt(f);
  applyLight(L, f);
  camera.position.set(...C.pos); camera.up.set(0, 1, 0); camera.lookAt(...C.look); camera.rotateZ(rx(C.roll || 0));
  camera.fov = C.fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  const W_ = worldAt(f); worldState(W_, f);
  placeSun(L, new THREE.Vector3(...(C.shadowAt || C.look)));
  drawActors([...actorsAt(f, T), ...fxAt(f, T)], camera);
  sky.position.copy(camera.position);
  for (const c of clouds) c.quaternion.copy(camera.quaternion);
  // pass A: colour
  renderer.setRenderTarget(rtColor); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, camera);
  // pass B: normal + depth
  const fog = scene.fog; scene.fog = null; const sm = renderer.shadowMap.enabled; renderer.shadowMap.enabled = false; renderer.shadowMap.autoUpdate = false;
  swapForNd(true); renderer.setRenderTarget(rtNd); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, camera); swapForNd(false);
  scene.fog = fog; renderer.shadowMap.enabled = sm; renderer.shadowMap.autoUpdate = true;
  if (window.DEBUG_ND) { const dm = new THREE.MeshBasicMaterial({ map: rtNd.texture }); const ds = fs(dm); renderer.setRenderTarget(null); renderer.render(ds, fsCam); return true; }
  // ink + grade
  const D = dofAt(f);
  inkU.px.value = 2.0; inkU.flash.value = window.DEBUG_E ? -1 : (C.flash || 0); inkU.vig.value = L.vig ?? 0.22;
  renderer.setRenderTarget(rtInk); renderer.render(inkScene, fsCam);
  // lens
  dofU.focus.value = D.focus; dofU.cinf.value = D.cinf; dofU.near.value = D.near ?? 1;
  renderer.setRenderTarget(null); renderer.render(dofScene, fsCam);
  return true;
};
window.TOTAL = TOTAL;
window.ready = true;
