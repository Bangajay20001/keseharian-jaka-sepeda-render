// Keseharian Jaka Pilot 2: Kenapa Jaka Mengoles Lilin ke Rantai Sepeda?
// Formula Bang Andy versi kita: paradoks -> ditertawakan -> proses berlabel -> buku catatan +-65%
// -> payoff angka -> VS + pertanyaan komentar -> IKUTI. VO 127,1 dtk, total 129 dtk.
// LOCK SOLID: kaki sole persis y=0.08 (tanah plaza/jalan), contact shadow, objek berjarak, anti-tembus.
export const FPS = 30, TOTAL = 3870, DECK = 0.08;
export const SHOTS = [{ id: 'glide', a: 0, b: 3869, light: 'siang' }];
export const shotAt = () => SHOTS[0];
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const smooth = (t) => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };
const lerp = (a, b, t) => a + (b - a) * t;
const lerp3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const ramp = (f, a, b) => clamp((f - a) / (b - a));
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mixHex = (a, b, t) => '#' + hex(a).map((v, i) => Math.round(lerp(v, hex(b)[i], t)).toString(16).padStart(2, '0')).join('');
// track posisi [frame,x,z] meluncur smooth antar kunci
const track = (f, keys) => {
  if (f <= keys[0][0]) return [keys[0][1], keys[0][2]];
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (f >= a[0] && f <= b[0]) { const t = smooth((f - a[0]) / (b[0] - a[0])); return [lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  }
  const l = keys[keys.length - 1]; return [l[1], l[2]];
};

export const LIGHTS = {
  siang: { az: 52, el: 40, sky: '#d8e8f8', ground: '#6a7a4a', hemi: 1.32, sun: '#fff0c8', sunI: 2.9, fog: '#cfe0ee', fogNear: 60, fogFar: 520,
    skyTop: '#3f7fc4', skyHor: '#d8ecf6', sunDisc: '#fff3d0', sunSize: 0.0035, sat: 1.14, gain: '#fff4e6', waterDeep: '#2c6c8c', waterShal: '#5aaec4',
    glint: '#ffe2a8', vig: 0.16, shadowExt: 22 },
  sore: { az: 74, el: 17, sky: '#f2d2a8', ground: '#5a5240', hemi: 1.05, sun: '#ffb868', sunI: 2.55, fog: '#ecd0ac', fogNear: 58, fogFar: 500,
    skyTop: '#5a6eae', skyHor: '#ffb060', sunDisc: '#ffd9a0', sunSize: 0.005, sat: 1.18, gain: '#ffe8d0', waterDeep: '#2c5c7c', waterShal: '#5a9ec4',
    glint: '#ffb060', vig: 0.2, shadowExt: 22 },
};
const blend = (A, B, t) => {
  const o = {};
  for (const k in A) o[k] = typeof A[k] === 'number' ? lerp(A[k], B[k], t) : (A[k][0] === '#' ? mixHex(A[k], B[k], t) : A[k]);
  return o;
};
// siang bengkel+lomba -> sore hangat di papan baru/penutup
export const lightFor = (S, f) => f < 3300 ? { ...LIGHTS.siang }
  : f < 3620 ? blend(LIGHTS.siang, LIGHTS.sore, smooth(ramp(f, 3300, 3620))) : { ...LIGHTS.sore };

// ---------- posisi sepeda (dipakai worldAt untuk 3D + actorsAt untuk penunggang) ----------
// Sepeda Jaka: bengkel (0,1.0) -> jalan start (-7.5,5.2) -> lomba -> finis (5.6,5.2) -> bengkel lagi
const bikeJAt = (f) => track(f, [
  [0, 0, 1.0], [1380, 0, 1.0], [1470, -8.4, 5.2], [1536, -8.4, 5.2],
  [2000, -1.2, 5.2], [2190, 0.4, 5.2], [2920, 1.8, 5.2], [3062, 5.6, 5.2],
  [3200, 5.6, 5.2], [3380, 0, 1.0], [3869, 0, 1.0],
]);
// Sepeda Teman: bengkel (3.6,0.1) -> start (-7.5,7.0 jalur depan) -> memimpin -> melambat -> finis -> bengkel
const bikeTAt = (f) => track(f, [
  [0, 3.6, 0.1], [1380, 3.6, 0.1], [1470, -7.5, 7.0], [1536, -7.5, 7.0],
  [1697, 0.8, 7.0], [2000, 2.2, 7.0], [2190, 2.9, 7.0], [2920, 3.6, 7.0], [3062, 4.4, 7.0],
  [3180, 5.6, 7.0], [3300, 5.6, 7.0], [3460, 3.6, 0.1], [3869, 3.6, 0.1],
]);
const racing = (f) => f >= 1470 && f < 3200;

const KEYS = [
  { f: 0,    pos: [-1.55, 1.65, 9.4], look: [-0.95, 1.1, 1.5], fov: 44 },  // hook: sepeda+rantai+lilin BESAR
  { f: 150,  pos: [2.8, 3.4, 13.5],  look: [0.4, 1.2, 0.4],   fov: 48 },  // tarik lebar bengkel
  { f: 300,  pos: [3.7, 1.9, 9.8],   look: [3.3, 1.1, 0.8],  fov: 44 },  // rantai oli Teman mengkilap
  { f: 480,  pos: [2.2, 1.9, 10.6],  look: [2.35, 1.25, 2.2],  fov: 44 },  // Teman+Anak tertawa
  { f: 660,  pos: [-3.3, 1.95, 10.0],  look: [-3.0, 1.3, 1.8],  fov: 44 },  // Pak Darma menggeleng
  { f: 800,  pos: [-2.3, 1.85, 9.6],  look: [-1.6, 1.2, 2.0],  fov: 43 },  // Jaka mencatat tenang
  { f: 950,  pos: [-0.7, 1.6, 8.6],  look: [-0.5, 1.0, 1.4], fov: 43 }, // proses gosok lilin close
  { f: 1130, pos: [-1.8, 1.9, 8.8],  look: [-0.8, 1.1, 1.6],  fov: 45 },  // roda 38 putaran
  { f: 1300, pos: [3.2, 2.1, 9.6],   look: [2.6, 1.2, 1.2],   fov: 46 },  // roda Teman 24 + Anak hitung
  { f: 1470, pos: [-5.6, 3.0, 15.2], look: [-6.9, 1.2, 5.8],  fov: 48 },  // pagi lomba, garis start
  { f: 1650, pos: [-1.5, 2.45, 15.2], look: [-0.6, 1.3, 5.8],  fov: 48 },  // Teman memimpin
  { f: 1900, pos: [1.6, 2.4, 14.8],  look: [1.9, 1.25, 6.0],   fov: 48 },  // pasir nempel, kresek
  { f: 2120, pos: [0.2, 2.45, 15.0],  look: [0.8, 1.3, 5.6],   fov: 48 },  // Jaka tenang, Pak memperhatikan
  { f: 2380, pos: [-2.6, 2.8, 9.4],   look: [0.2, 2.4, -2.6], fov: 45 },  // buku catatan mekanisme
  { f: 2780, pos: [-2.0, 2.6, 10.2],  look: [0.1, 2.3, -2.4],    fov: 46 },  // mekanisme lanjut
  { f: 3000, pos: [2.9, 2.45, 15.2],  look: [3.7, 1.3, 5.8],   fov: 48 },  // putaran 2 menyusul
  { f: 3180, pos: [4.1, 2.45, 15.0],  look: [5.6, 1.35, 5.9],   fov: 48 },  // finis + angka waktu
  { f: 3420, pos: [-0.7, 2.35, 12.2], look: [-1.1, 1.35, 1.0], fov: 47 },  // Pak minta diajari, papan baru
  { f: 3660, pos: [0.4, 2.5, 13.6],  look: [0.2, 1.5, 0.8],   fov: 47 },  // VS + pertanyaan
  { f: 3869, pos: [0.2, 2.4, 13.2],  look: [0.1, 1.45, 1.2],  fov: 47 },  // end card IKUTI
];
export const camAt = (f) => {
  let c;
  if (f <= KEYS[0].f) c = { ...KEYS[0] };
  else if (f >= KEYS[KEYS.length - 1].f) c = { ...KEYS[KEYS.length - 1] };
  else for (let i = 0; i < KEYS.length - 1; i++) if (f >= KEYS[i].f && f <= KEYS[i + 1].f) {
    const t = smooth((f - KEYS[i].f) / (KEYS[i + 1].f - KEYS[i].f)), a = KEYS[i], b = KEYS[i + 1];
    c = { pos: lerp3(a.pos, b.pos, t), look: lerp3(a.look, b.look, t), fov: lerp(a.fov, b.fov, t), roll: 0 };
  }
  c.shadowAt = [c.look[0], 1.2, c.look[2]];
  return c;
};
export const dofAt = (f) => (f < 200 || (f >= 860 && f < 1080) || (f >= 2250 && f < 2900))
  ? { focus: 6.2, cinf: 4.5, near: 1 } : { focus: 8.5, cinf: 3.2, near: 1 };

export const worldAt = (f) => {
  const bj = bikeJAt(f), bt = bikeTAt(f);
  // putaran roda: proses diputar tangan (933-1230), lalu lomba mengikuti jarak tempuh kasar
  const spinJ = f < 933 ? 0 : f < 1230 ? (f - 933) * 0.55 * Math.exp(-(f - 933) / 260)
    : racing(f) ? 40 + Math.max(0, bj[0] + 7.5) * 2.4 : 72;
  const spinT = f < 1104 ? 0 : f < 1300 ? (f - 1104) * 0.4 * Math.exp(-(f - 1104) / 170)
    : racing(f) ? 26 + Math.max(0, bt[0] + 7.5) * 2.4 : 58;
  return {
    bikeJ: bj, bikeT: bt, spinJ, spinT,
    rub: (f >= 800 && f < 933) || (f >= 3320 && f < 3560) ? Math.sin(f * 0.32) : 0, // gosok lilin bolak-balik
    candleAt: f < 1380 ? 'chain' : f < 3260 ? 'bench' : 'chain',
    wax: ramp(f, 800, 933),                                  // lapisan lilin putih muncul di rantai
    oilDrip: f < 1470 ? 1 : 0.35,
    dust: ramp(f, 1697, 1900) * (1 - ramp(f, 3062, 3200)),   // debu/pasir di sepeda Teman
    sandChain: ramp(f, 1760, 2000),                          // pasir nempel rantai oli
    notebook: ramp(f, 2190, 2320) * (1 - ramp(f, 2860, 2960)),
    flag: ramp(f, 1470, 1536),                               // bendera start diangkat
    signNew: f >= 3480 ? 1 : 0,                              // papan "bisa lilin rantai"
    lamp: ramp(f, 3400, 3660),
  };
};

const blinkAt = (f, seed) => { const per = 42 + (seed * 17) % 31, ph = (f + seed * 13) % per; return ph < 2 ? 0.5 : ph < 4 ? 1 : 0; };
const q = (x, n = 2) => Math.round(x * 10 ** n) / 10 ** n;

export const actorsAt = (f, T) => {
  const out = [];
  const bj = bikeJAt(f), bt = bikeTAt(f), race = racing(f);
  const idle = Math.sin(f * 0.07) * 0.006;
  // ---- JAKA ----
  let jo = { expr: 'wow', blink: blinkAt(f, 3), look: 0.6, L: 'hang', R: 'point', bob: q(idle, 3) };
  let [jx, jz] = track(f, [[0, -2.05, 2.55], [760, -2.05, 2.55], [860, -1.75, 2.35], [1380, -1.75, 2.35],
    [1470, -7.6, 5.65], [3200, 5.5, 5.65], [3380, -1.2, 2.55], [3869, -1.2, 2.55]]);
  let jy = 0.08;
  if (f >= 360 && f < 770) jo = { ...jo, expr: 'think', R: 'hold', L: 'hold', accessory: 'book', look: 0.5 }; // ditertawakan -> mencatat
  else if (f >= 770 && f < 933) jo = { ...jo, expr: 'think', R: 'point', look: 0.85, bob: q(Math.sin(f * 0.32) * 0.012, 3) }; // menggosok
  else if (f >= 933 && f < 1380) jo = { ...jo, expr: 'smile', R: 'point', look: 0.7 };
  else if (race) {
    jx = bj[0] + 0.12; jz = bj[1] + 0.30; jy = 0.82;
    jo = { ...jo, expr: f >= 2920 ? 'grin' : 'think', L: 'ride', R: 'ride', legs: 'ride',
      pedal: q(f * 0.42, 2), look: 0.7, bob: q(Math.abs(Math.sin(f * 0.42)) * 0.02, 3) };
  } else if (f >= 3200 && f < 3380) jo = { ...jo, expr: 'laugh', L: 'up', R: 'up', look: 0.2 };
  else if (f >= 3380 && f < 3560) jo = { ...jo, expr: 'smile', R: 'point', look: -0.5 };
  else if (f >= 3560) jo = { ...jo, expr: 'grin', R: 'wave', wv: q(f * 0.35, 1), look: 0 };
  out.push({ key: 'jaka' + JSON.stringify(jo), draw: (p) => T.jakaFront(p, jo), x: q(jx), y: jy, z: q(jz), s: 1.02, ground: 0.08, sticker: true });
  // ---- TEMAN (teal, topi dome) ----
  let fo = { expr: 'grin', blink: blinkAt(f, 7), look: -0.6, L: 'hang', R: 'hang', bob: q(Math.sin(f * 0.06 + 2) * 0.006, 3),
    body: '#2a8a8a', bodyDark: '#1c5f5f', cap: '#1c5f5f', arm: '#173f3f' };
  let [fx, fz] = track(f, [[0, 2.35, 1.95], [1380, 2.35, 1.95], [1470, -7.6, 7.45], [3300, 5.5, 7.45],
    [3460, 1.15, 1.95], [3869, 1.15, 1.95]]);
  let fy = 0.08;
  if (f >= 360 && f < 660) fo = { ...fo, expr: 'laugh', R: 'point', tilt: q(Math.sin(f * 0.45) * 4, 1), bob: q(Math.abs(Math.sin(f * 0.45)) * 0.03, 3) };
  else if (f >= 660 && f < 1104) fo = { ...fo, expr: 'grin', R: 'point', look: -0.8 };
  else if (f >= 1104 && f < 1380) fo = { ...fo, expr: 'shock', L: 'palm', R: 'palm', look: -0.5 };
  else if (race) {
    fx = bt[0] + 0.12; fz = bt[1] + 0.30; fy = 0.82;
    fo = { ...fo, expr: f < 1831 ? 'laugh' : f < 2920 ? 'shock' : 'think', L: 'ride', R: 'ride', legs: 'ride',
      pedal: q(f * (f < 1831 ? 0.5 : 0.34), 2), look: 0.6, bob: q(Math.abs(Math.sin(f * 0.4)) * 0.02, 3) };
  } else if (f >= 3300 && f < 3460) fo = { ...fo, expr: 'shock', L: 'palm', R: 'palm' };
  else if (f >= 3460) fo = { ...fo, expr: 'grin', R: 'wave', wv: q(f * 0.33 + 2, 1), look: -0.3 };
  out.push({ key: 'teman' + JSON.stringify(fo), draw: (p) => T.beanFront(p, fo), x: q(fx), y: fy, z: q(fz), s: 0.98, ground: 0.08, sticker: true });
  // ---- ANAK (biru, topi oranye, bola merah, 72%) ----
  let ao = { expr: 'wow', blink: blinkAt(f, 13), look: -0.5, L: 'hang', R: 'hang', accessory: 'ball',
    bob: q(Math.sin(f * 0.08 + 4) * 0.008, 3), body: '#3a6ac8', bodyDark: '#274a8f', cap: '#e8781e', arm: '#274a8f' };
  let [ax, az] = track(f, [[0, 3.55, 2.75], [1380, 3.55, 2.75], [1500, -4.6, 3.55], [2120, 0.6, 3.55],
    [3062, 6.9, 3.55], [3380, 2.35, 2.75], [3869, 2.35, 2.75]]);
  if (f >= 360 && f < 770) ao = { ...ao, expr: 'laugh', L: 'point', tilt: q(Math.sin(f * 0.5) * 4, 1), bob: q(Math.abs(Math.sin(f * 0.5)) * 0.035, 3) };
  else if (f >= 1104 && f < 1380) ao = { ...ao, expr: 'grin', L: 'clap', R: 'clap', accessory: null, bob: q(Math.abs(Math.sin(f * 0.55)) * 0.04, 3) }; // menghitung + tepuk tangan
  else if (f >= 1470 && f < 3200) ao = { ...ao, expr: 'grin', L: 'wave', wv: q(f * 0.4, 1), bob: q(Math.abs(Math.sin(f * 0.45)) * 0.04, 3) };
  else if (f >= 3560) ao = { ...ao, expr: 'grin', L: 'wave', wv: q(f * 0.38 + 1, 1) };
  out.push({ key: 'anak' + JSON.stringify(ao), draw: (p) => T.beanFront(p, ao), x: q(ax), y: 0.08, z: q(az), s: 0.72, ground: 0.08, sticker: true });
  // ---- PAK DARMA pemilik bengkel (coklat, topi dome gelap, kunci inggris) ----
  let po = { expr: 'stern', blink: blinkAt(f, 11), look: 0.6, L: 'hang', R: 'hang', accessory: 'wrench',
    bob: q(Math.sin(f * 0.055 + 1) * 0.006, 3), body: '#8a5d3b', bodyDark: '#5f3d24', cap: '#3d2c1c', arm: '#5f3d24', stripe: '#d8c9a6' };
  let [px, pz] = track(f, [[0, -3.85, 1.75], [1380, -3.85, 1.75], [1500, -5.9, 3.55], [2120, -0.9, 3.55],
    [3062, 4.1, 3.55], [3380, -2.9, 1.75], [3869, -2.9, 1.75]]);
  if (f >= 570 && f < 800) po = { ...po, expr: 'stern', L: 'point', tilt: q(Math.sin(f * 0.22) * 3, 1) }; // menggeleng
  else if (f >= 1104 && f < 1380) po = { ...po, expr: 'think', L: 'hold', R: 'hold', accessory: 'book' };   // ikut mencatat angka
  else if (f >= 1831 && f < 2190) po = { ...po, expr: 'shock', L: 'palm', accessory: 'wrench' };            // berhenti tertawa
  else if (f >= 3200 && f < 3380) po = { ...po, expr: 'laugh', L: 'up' };
  else if (f >= 3380 && f < 3620) po = { ...po, expr: 'grin', L: 'point', look: 0.8 };                      // minta diajari
  else if (f >= 3620) po = { ...po, expr: 'grin', L: 'wave', wv: q(f * 0.3 + 3, 1) };
  out.push({ key: 'pak' + JSON.stringify(po), draw: (p) => T.beanFront(p, po), x: q(px), y: 0.08, z: q(pz), s: 1.0, ground: 0.08, sticker: true });
  return out;
};

export const fxAt = (f, T) => {
  const out = [];
  const FX = (text, pos, s, a, b) => {
    if (f >= a && f < b) out.push({ key: 'tag' + text + q(ramp(f, a, a + 24) * (1 - ramp(f, b - 24, b))),
      draw: (p) => T.fxCard(p, 'tag', { text, t: ramp(f, a, a + 24) * (1 - ramp(f, b - 24, b)) }),
      x: pos[0], y: pos[1], z: pos[2], s, blob: false, shadow: false, order: 5 });
  };
  FX('LILIN?!', [-0.3, 2.85, 1.6], 0.95, 10, 210);
  FX('LOMBA BESOK', [0.4, 3.6, 0.6], 0.85, 150, 360);
  FX('SORE SEBELUM LOMBA', [-0.4, 3.3, 1.2], 0.8, 800, 1010);
  FX('38 PUTARAN', [-0.7, 2.9, 1.8], 0.9, 1000, 1230);
  FX('24 PUTARAN', [3.1, 2.9, 1.4], 0.85, 1130, 1360);
  FX('PAGI LOMBA', [-6.4, 3.7, 5.8], 0.9, 1440, 1660);
  FX('PUTARAN 1', [-0.6, 3.8, 5.8], 0.85, 1560, 1760);
  FX('kresek... kresek...', [2.0, 3.5, 6.4], 0.8, 1860, 2090);
  FX('PUTARAN 2', [3.4, 3.8, 5.8], 0.85, 2940, 3120);
  FX('JAKA 3:12', [5.2, 3.6, 5.9], 0.9, 3080, 3320);
  FX('TEMAN 3:41', [5.9, 2.75, 6.6], 0.8, 3160, 3380);
  FX('SELISIH 29 DETIK', [0.0, 3.4, 2.6], 1.1, 3260, 3480);
  FX('OLI vs LILIN?', [0.3, 3.35, 3.0], 1.35, 3560, 3760);
  FX('IKUTI', [0.2, 3.2, 3.2], 1.5, 3720, 3870);
  return out;
};
