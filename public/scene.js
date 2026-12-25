// Сцена подъезда в духе PS1. Чистый WebGL, без библиотек и внешних картинок.
// Приёмы: низкое разрешение, вершины прыгают по пикселям, текстуры плывут
// без коррекции перспективы, цвет урезан до 15 бит с дизерингом.
window.createScene = canvas => {
  const { sin, cos, tan, PI, min, max, abs, round, floor, exp, hypot, atan2 } = Math;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false });
  if (!gl) return null;

  /* ---------- Текстуры: рисуем пиксели в общий атлас ---------- */
  const SIZE = 512, sheet = document.createElement('canvas');
  sheet.width = sheet.height = SIZE;
  const ctx = sheet.getContext('2d', { willReadFrequently: true }), regions = {};
  let penX = 0, penY = 0, shelf = 0, seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function paint(name, w, h, base, noise, draw) {
    if (!regions[name]) {
      if (penX + w > SIZE) { penX = 0; penY += shelf; shelf = 0; }
      regions[name] = [penX, penY, w, h];
      penX += w; shelf = max(shelf, h);
    }
    const [ox, oy] = regions[name];
    const px = (x, y, a, b, color) => {
      const l = max(0, x), t = max(0, y), r = min(w, x + a), d = min(h, y + b);
      if (r > l && d > t) { ctx.fillStyle = color; ctx.fillRect(ox + l, oy + t, r - l, d - t); }
    };
    px(0, 0, w, h, base);
    if (draw) draw(px, w, h);
    if (noise) {
      const image = ctx.getImageData(ox, oy, w, h);
      for (let i = 0; i < image.data.length; i += 4) {
        const n = (rnd() - .5) * noise;
        for (let c = 0; c < 3; c++) image.data[i + c] += n;
      }
      ctx.putImageData(image, ox, oy);
    }
  }
  const glyph = { 0: '75557', 1: '26227', 2: '71747', 3: '71717', 4: '55711', 5: '74717', 6: '74757', 7: '71122', 8: '75757', 9: '75717' };
  function number(px, x, y, text, color, s = 1) {
    [...text].forEach((d, i) => [...glyph[d]].forEach((row, j) => {
      for (let b = 0; b < 3; b++) if (+row >> (2 - b) & 1) px(x + (i * 4 + b) * s, y + j * s, s, s, color);
    }));
  }

  paint('plain', 32, 32, '#efefef', 22);
  paint('knit', 32, 32, '#e8e8e8', 14, px => { for (let y = 0; y < 32; y += 2) for (let x = y % 4; x < 32; x += 4) px(x, y, 2, 1, '#b9b9b9'); });
  paint('stripes', 32, 32, '#eceae2', 10, px => { for (let y = 2; y < 32; y += 8) px(0, y, 32, 4, '#26395f'); });
  paint('leopard', 32, 32, '#d49a4c', 12, px => {
    for (let i = 0; i < 26; i++) { const x = floor(rnd() * 30), y = floor(rnd() * 30); px(x, y, 3, 3, '#47291b'); px(x + 1, y + 1, 1, 1, '#b06f2f'); }
  });
  paint('flowers', 32, 32, '#a92b32', 10, px => {
    for (const [x, y] of [[5, 6], [20, 3], [12, 18], [27, 14], [3, 27], [22, 26]]) { px(x - 1, y, 5, 3, '#f0c65a'); px(x, y - 1, 3, 5, '#f0c65a'); px(x + 1, y + 1, 1, 1, '#7b1a22'); px(x + 4, y + 3, 2, 2, '#5c7a3d'); }
  });
  paint('fur', 32, 32, '#a58a6c', 70);
  paint('deer', 32, 32, '#2f6b52', 8, px => {
    for (let x = 0; x < 32; x += 4) { px(x, 4, 2, 2, '#f2eee4'); px(x + 2, 6, 2, 2, '#f2eee4'); px(x, 25, 2, 2, '#c93c32'); }
    for (const x of [6, 21]) { px(x, 15, 6, 3, '#f2eee4'); px(x, 18, 1, 4, '#f2eee4'); px(x + 5, 18, 1, 4, '#f2eee4'); px(x + 5, 11, 2, 4, '#f2eee4'); px(x + 7, 9, 1, 3, '#f2eee4'); px(x + 4, 9, 1, 3, '#f2eee4'); }
  });
  paint('track', 32, 32, '#28407a', 10, px => { px(14, 0, 4, 32, '#dfe3ea'); px(15, 0, 1, 32, '#28407a'); });
  paint('vest', 32, 32, '#ee6a1f', 12, px => { px(0, 16, 32, 5, '#e8ecd0'); px(0, 25, 32, 4, '#e8ecd0'); });
  paint('petushok', 32, 32, '#d43d35', 12, px => { px(0, 9, 32, 6, '#f1eee6'); px(0, 20, 32, 5, '#2a5aa0'); });
  paint('kokoshnik', 32, 32, '#58a9d6', 8, px => {
    for (let i = 0; i < 9; i++) { px(3 + i * 3, 4 + abs(4 - i) * 2, 2, 2, '#ffffff'); px(i * 4, 26, 2, 3, '#ffffff'); }
    px(13, 13, 6, 6, '#eaf6ff'); px(15, 11, 2, 10, '#eaf6ff');
  });
  paint('tank', 32, 32, '#ecebe3', 8, (px, w, h) => { for (let x = 0; x < w; x += 3) px(x, 0, 1, h, '#cfcec4'); px(9, 14, 5, 4, '#c9b06a'); px(11, 17, 2, 4, '#c9b06a'); });
  paint('suit', 32, 32, '#d9d9d9', 8, px => { px(0, 0, 1, 32, '#8c8c8c'); px(31, 0, 1, 32, '#8c8c8c'); });
  paint('leather', 32, 32, '#2b2a2f', 10, px => { px(0, 3, 32, 1, '#55535c'); px(4, 6, 1, 20, '#77757f'); for (let y = 8; y < 28; y += 5) px(26, y, 2, 2, '#c9c9cf'); });
  paint('medic', 32, 32, '#eef0ec', 6, px => { px(15, 0, 1, 32, '#c4c8c4'); for (let y = 4; y < 30; y += 8) px(17, y, 2, 2, '#9aa09c'); px(3, 14, 8, 1, '#b5bab6'); });
  paint('tinsel', 32, 32, '#3b8f5a', 30, px => { for (let i = 0; i < 90; i++) px(floor(rnd() * 32), floor(rnd() * 32), 2, 1, ['#f2d64b', '#e8463a', '#d8f0e0', '#61c983'][i % 4]); });
  paint('bag', 32, 32, '#c49a63', 14, px => { px(0, 0, 32, 2, '#96713f'); px(15, 2, 1, 30, '#ae8550'); });
  paint('metal', 32, 32, '#a9b0b4', 12, px => { px(5, 0, 2, 32, '#d5dadc'); px(21, 0, 3, 32, '#858c91'); });
  paint('wood', 32, 32, '#7a4c2d', 16, px => { for (let i = 0; i < 9; i++) px(floor(rnd() * 32), 0, 1, 32, i % 2 ? '#5d371f' : '#8b5936'); });
  paint('wallpaper', 32, 32, '#a49a6d', 9, px => {
    for (let x = 0; x < 32; x += 16) px(x, 0, 1, 32, '#8d8258');
    for (const [x, y] of [[7, 7], [23, 23]]) { px(x, y, 3, 3, '#a4533d'); px(x + 1, y - 2, 1, 7, '#a4533d'); px(x - 2, y + 1, 7, 1, '#a4533d'); px(x + 1, y + 4, 1, 5, '#59683c'); px(x + 2, y + 6, 3, 1, '#59683c'); }
  });
  paint('lino', 32, 32, '#77553a', 14, px => { for (let y = 0; y < 32; y += 8) { px(0, y, 32, 1, '#4a3323'); px((y * 5) % 32, y, 1, 8, '#4a3323'); } });
  paint('paint', 32, 32, '#4d8078', 9, px => { px(8, 11, 3, 2, '#7d9d90'); px(23, 24, 2, 4, '#3b655f'); });
  paint('lime', 32, 32, '#c9c9b9', 14);
  paint('tiles', 32, 32, '#9b7a5a', 14, px => { px(0, 0, 16, 16, '#6e4b3d'); px(16, 16, 16, 16, '#6e4b3d'); px(0, 0, 32, 1, '#3c2f2a'); px(0, 16, 32, 1, '#3c2f2a'); px(0, 0, 1, 32, '#3c2f2a'); px(16, 0, 1, 32, '#3c2f2a'); });
  paint('shade', 32, 32, '#f0802c', 12, (px, w) => { for (let x = 0; x < w; x += 4) px(x, 0, 1, 32, '#c4521b'); px(0, 24, 32, 2, '#ffd08a'); });
  paint('needles', 32, 32, '#2f6340', 60);
  paint('teapot', 32, 32, '#3e76b5', 8, px => { for (const [x, y] of [[4, 6], [14, 3], [25, 8], [8, 17], [20, 19], [29, 25], [3, 27], [14, 28]]) px(x, y, 3, 3, '#f4f4ee'); });
  paint('radiator', 32, 32, '#d8d6c8', 6, px => { for (let x = 0; x < 32; x += 6) px(x, 0, 2, 32, '#77766c'); });

  paint('cloth', 64, 64, '#efe9da', 8, px => {
    for (let y = 0; y < 64; y += 8) for (let x = 0; x < 64; x += 8) {
      const a = x / 8 & 1, b = y / 8 & 1;
      if (a && b) px(x, y, 8, 8, '#b8302b'); else if (a || b) px(x, y, 8, 8, '#db8174');
    }
  });
  paint('carpet', 64, 64, '#7d1f28', 16, px => {
    px(0, 0, 64, 3, '#1f2335'); px(0, 61, 64, 3, '#1f2335'); px(0, 0, 3, 64, '#1f2335'); px(61, 0, 3, 64, '#1f2335');
    for (let i = 5; i < 59; i += 6) { px(i, 5, 3, 3, '#d8b06a'); px(i, 56, 3, 3, '#d8b06a'); px(5, i, 3, 3, '#d8b06a'); px(56, i, 3, 3, '#d8b06a'); }
    for (let r = 20; r > 0; r -= 4) for (let y = -r; y <= r; y++) { const w = r - abs(y); px(32 - w, 32 + y, w * 2, 1, ['#d8b06a', '#28345a', '#a9343a', '#e6d3a3', '#28345a'][r / 4 - 1]); }
    for (const x of [14, 50]) for (const y of [14, 50]) for (let r = 5; r > 0; r -= 2) px(x - r, y - r, r * 2, r * 2, r === 3 ? '#28345a' : '#d8b06a');
  });
  paint('window', 64, 64, '#101a33', 6, px => {
    px(3, 16, 27, 48, '#202a40'); px(35, 9, 29, 55, '#29324a');
    for (let y = 13; y < 62; y += 6) for (let x = 5; x < 62; x += 5) {
      if (x > 29 && x < 37 || x < 30 && y < 19) continue;
      const v = rnd(); px(x, y, 3, 3, v > .62 ? '#ffcf70' : v > .56 ? '#e88bc0' : v > .5 ? '#8fd0ff' : '#141c2e');
    }
    px(31, 0, 2, 64, '#cfcabb'); px(0, 0, 64, 3, '#cfcabb'); px(0, 61, 64, 3, '#cfcabb'); px(0, 0, 3, 64, '#cfcabb'); px(61, 0, 3, 64, '#cfcabb'); px(0, 19, 32, 2, '#cfcabb');
  });

  function plate(px, text) { px(24, 14, 16, 11, '#e9e9df'); px(24, 14, 16, 1, '#50504a'); px(24, 24, 16, 1, '#50504a'); number(px, 29, 17, text, '#23242b'); }
  const handle = px => { px(52, 66, 7, 14, '#30302f'); px(48, 70, 9, 3, '#d9d4bd'); px(54, 76, 2, 2, '#000'); };
  const peep = px => { px(30, 38, 4, 4, '#d9d4bd'); px(31, 39, 2, 2, '#101010'); };
  paint('door0', 64, 128, '#6c2230', 9, (px, w, h) => {
    for (let y = 0; y < h; y++) for (const s of [1, -1]) for (let k = -8; k < 12; k++) px(k * 16 + s * y, y, 1, 1, '#451019');
    for (let y = 0; y < h; y += 16) for (let x = 0; x < w; x += 16) { px(x - 1, y - 1, 3, 3, '#d8ab58'); px(x + 7, y + 7, 3, 3, '#d8ab58'); }
    plate(px, '12'); peep(px); handle(px);
  });
  paint('door1', 64, 128, '#56687d', 12, px => { px(5, 5, 54, 118, '#64788f'); px(5, 60, 54, 2, '#42505f'); px(9, 98, 13, 2, '#a34b2a'); px(14, 104, 20, 3, '#a34b2a'); plate(px, '13'); peep(px); handle(px); });
  paint('door2', 64, 128, '#8a562c', 18, px => { for (let x = 0; x < 64; x += 9) px(x, 0, 2, 128, '#5a3417'); px(0, 90, 64, 3, '#5a3417'); plate(px, '14'); peep(px); handle(px); });
  paint('door3', 64, 128, '#d5cfb9', 12, px => { px(8, 30, 48, 34, '#a52420'); px(10, 32, 44, 30, '#c93226'); px(27, 33, 1, 28, '#8b1914'); px(8, 74, 48, 44, '#bdb69d'); px(10, 76, 44, 40, '#cbc4ac'); plate(px, '15'); handle(px); });
  paint('door4', 64, 128, '#67745a', 24, px => { for (let i = 0; i < 128; i++) { px(floor(i / 2), i, 3, 1, '#48523d'); px(61 - floor(i / 2), i, 3, 1, '#48523d'); } px(22, 60, 20, 16, '#b7a14b'); px(26, 50, 3, 11, '#c9c9c0'); px(35, 50, 3, 11, '#c9c9c0'); px(26, 49, 12, 3, '#c9c9c0'); px(31, 66, 2, 6, '#20201a'); });

  /* ---------- Лица: у каждого места за столом свои две клетки атласа ---------- */
  const palette = key => window.LOOKS.find(item => item.key === key).swatches;
  const SKIN = palette('skin'), HAIR = palette('hairColor'), COLOR = palette('color'), SLOTS = 13;
  function paintFace(slot, look) {
    const skin = SKIN[look.skin], hair = HAIR[look.hairColor], old = look.age === 2, lady = look.body === 1;
    for (const open of ['', 'o']) paint('face' + slot + open, 32, 32, skin, 9, px => {
      px(0, 0, 3, 32, '#0000002b'); px(29, 0, 3, 32, '#0000002b'); px(4, 17, 5, 3, '#c9443a38'); px(23, 17, 5, 3, '#c9443a38');
      if (old) { px(8, 3, 16, 1, '#0000003a'); px(10, 5, 12, 1, '#0000003a'); for (const x of [5, 25]) { px(x, 16, 3, 1, '#00000045'); px(x + (x < 9 ? 3 : -2), 21, 1, 5, '#0000003a'); } }
      if (look.age === 0) for (const [x, y] of [[8, 18], [11, 19], [21, 18], [24, 19], [22, 20]]) px(x, y, 1, 1, '#a2553a');
      if (look.mouth === 6) px(5, 21, 22, 11, '#3b302c55');
      if (look.eyes === 4) { px(17, 9, 10, 9, '#54306b99'); px(18, 16, 8, 2, '#7a3a6d99'); }
      [7, 19].forEach((x, side) => {
        const wide = look.eyes === 3, sleepy = look.eyes === 1, top = wide ? 10 : 12, tall = wide ? 7 : 4;
        px(x - (wide ? 1 : 0), top, wide ? 8 : 6, tall, '#f5f2e8');
        const shift = look.eyes === 6 ? (side ? 3 : 0) : 2, drop = look.eyes === 6 && side ? 1 : 0;
        px(x + shift, top + (wide ? 2 : 0) + drop, 3, wide ? 3 : 4 - drop, '#221a18');
        if (sleepy) { px(x, 11, 6, 3, skin); px(x, 13, 6, 1, '#3a211a'); } else px(x - (wide ? 1 : 0), top - 1, wide ? 8 : 6, 1, '#3a211a');
        if (lady || look.eyes === 5) px(side ? x + 5 : x - 1, 10, 2, 2, '#1b1214');
        if (look.eyes === 5) { px(x, 11, 6, 2, '#141014'); px(side ? x + 6 : x - 3, 9, 3, 2, '#141014'); }
        const brow = lady ? 1 : 2;
        if (look.eyes === 2) for (let i = 0; i < 8; i++) px(x - 1 + i, 7 + floor((side ? 7 - i : i) / 2.4), 1, 2, hair);
        else px(x - 1, wide ? 5 : 7, 8, brow, hair);
      });
      px(14, 19, 4, 1, '#00000045');
      if (look.mouth === 7) { px(2, 20, 28, 12, '#f2f2ee'); px(6, 18, 20, 3, '#f2f2ee'); }
      if (look.mouth === 5) { px(3, 21, 26, 11, hair); px(7, 19, 18, 3, hair); }
      const lip = look.mouth === 3 ? '#d02045' : '#7e3a30', full = look.mouth === 3 ? 1 : 0;
      if (open) { px(11, 23, 10, 6, lip); px(12, 24, 8, 4, '#34110f'); px(13, 24, 6, 1, '#f5f2e8'); if (look.mouth === 2) px(17, 24, 2, 2, '#ffd23e'); }
      else if (look.mouth === 1 || look.mouth === 2) { px(10, 23, 12, 1, lip); px(11, 24, 10, 3, '#f5f2e8'); px(12, 27, 8, 1, lip); px(9, 22, 2, 1, lip); px(21, 22, 2, 1, lip); if (look.mouth === 2) px(17, 24, 3, 3, '#ffd23e'); }
      else { px(11, 25 - full, 10, 2 + full * 2, lip); if (full) px(12, 25, 8, 1, '#8f1030'); else px(20, 24, 2, 1, lip); }
      if (look.mouth === 4) { px(8, 20, 16, 3, hair); px(6, 22, 5, 4, hair); px(21, 22, 5, 4, hair); }
    });
  }
  for (let i = 0; i < SLOTS; i++) for (const open of ['', 'o']) paint('face' + i + open, 32, 32, '#d99b74', 0);

  /* ---------- Геометрия ---------- */
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = a => { const l = hypot(...a) || 1; return a.map(v => v / l); };
  const lerp = (a, b, t) => a + (b - a) * t;
  const mix3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));

  // Грань разворачивается наружу от точки inside, поэтому порядок вершин не важен.
  function face(m, pts, uvs, inside, o = {}) {
    const [rx, ry, rw, rh] = regions[o.tex || 'plain'], color = rgb(o.color || '#ffffff');
    const mid = [0, 1, 2].map(k => pts.reduce((s, p) => s + p[k], 0) / pts.length);
    let n = cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]));
    if (hypot(...n) < 1e-9 && pts[3]) n = cross(sub(pts[2], pts[0]), sub(pts[3], pts[0]));
    if (dot(n, sub(mid, inside)) < 0) { n = n.map(v => -v); pts = [...pts].reverse(); uvs = [...uvs].reverse(); }
    n = unit(n);
    for (let i = 1; i < pts.length - 1; i++) for (const k of [0, i, i + 1])
      m.push(...pts[k], ...n, (rx + .5 + uvs[k][0] * (rw - 1)) / SIZE, (ry + .5 + uvs[k][1] * (rh - 1)) / SIZE, ...color, o.glow || 0);
  }
  const QUAD = [[0, 0], [1, 0], [1, 1], [0, 1]];
  // Кольца [y, rx, rz, x, z] соединяются в гранёную форму.
  function loft(m, rings, n, o = {}) {
    const at = (r, i) => { const a = (i + .5) / n * 2 * PI; return [(r[3] || 0) + r[1] * sin(a), r[0], (r[4] || 0) + r[2] * cos(a)]; };
    const low = rings[0][0], high = rings[rings.length - 1][0];
    for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < n; i++) {
      const a = rings[k], b = rings[k + 1], pts = [at(b, i), at(b, i + 1), at(a, i + 1), at(a, i)];
      const front = o.face && cos((i + 1) / n * 2 * PI) > .35;
      const uvs = front ? pts.map(p => [min(1, max(0, p[0] / .33 + .5)), 1 - (p[1] - low) / (high - low)]) : QUAD;
      const c = [((a[3] || 0) + (b[3] || 0)) / 2, (a[0] + b[0]) / 2 - (b[1] - a[1]) * .01, ((a[4] || 0) + (b[4] || 0)) / 2];
      face(m, pts, uvs, c, front ? { tex: o.face } : o);
    }
    for (const [r, s] of [[rings[0], 1], [rings[rings.length - 1], -1]]) {
      if (r[1] < .001) continue;
      const pts = Array.from({ length: n }, (_, i) => at(r, i));
      face(m, pts, pts.map(p => [(p[0] - (r[3] || 0)) / r[1] / 2 + .5, (p[2] - (r[4] || 0)) / r[2] / 2 + .5]), [r[3] || 0, r[0] + s, r[4] || 0], o.cap || o);
    }
  }
  function tube(m, a, b, ra, rb, n, o) {
    const d = unit(sub(b, a)), u = unit(cross(d, abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), v = cross(d, u);
    const at = (c, r, i) => { const t = i / n * 2 * PI; return c.map((q, k) => q + (u[k] * cos(t) + v[k] * sin(t)) * r); };
    for (let i = 0; i < n; i++) face(m, [at(a, ra, i), at(a, ra, i + 1), at(b, rb, i + 1), at(b, rb, i)], QUAD, mix3(a, b, .5), o);
    face(m, Array.from({ length: n }, (_, i) => at(b, rb, i)), Array(n).fill([.5, .5]), a, o);
    face(m, Array.from({ length: n }, (_, i) => at(a, ra, i)), Array(n).fill([.5, .5]), b, o);
  }
  function box(m, x, y, z, w, h, d, o = {}) {
    const c = [x, y + h / 2, z], X = [x - w / 2, x + w / 2], Y = [y, y + h], Z = [z - d / 2, z + d / 2];
    for (const s of [0, 1]) {
      face(m, [[X[0], Y[1], Z[s]], [X[1], Y[1], Z[s]], [X[1], Y[0], Z[s]], [X[0], Y[0], Z[s]]], QUAD, c, s && o.front ? { ...o, tex: o.front } : o);
      face(m, [[X[s], Y[1], Z[0]], [X[s], Y[1], Z[1]], [X[s], Y[0], Z[1]], [X[s], Y[0], Z[0]]], QUAD, c, o);
      face(m, [[X[0], Y[s], Z[0]], [X[1], Y[s], Z[0]], [X[1], Y[s], Z[1]], [X[0], Y[s], Z[1]]], QUAD, c, o);
    }
  }
  // Сетка: мелкие клетки, чтобы свет в вершинах и плавающие текстуры не разваливались.
  function grid(m, p, u, v, nu, nv, from, o = {}) {
    const at = (i, j) => p.map((q, k) => q + u[k] * i / nu + v[k] * j / nv);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const uv = o.span ? [[i / nu, j / nv], [(i + 1) / nu, j / nv], [(i + 1) / nu, (j + 1) / nv], [i / nu, (j + 1) / nv]] : QUAD;
      const pts = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      face(m, pts, uv, pts[0].map((q, k) => q + from[k]), o);
    }
  }

  // Верх: какая ткань, красится ли в выбранный цвет, есть ли юбка халата.
  const TOPS = [
    { tex: 'plain', dye: 1, short: 1 }, { tex: 'knit', dye: 1 }, { tex: 'stripes' }, { tex: 'tank', bare: 1 }, { tex: 'track' },
    { tex: 'leopard', robe: 1 }, { tex: 'fur', color: '#8a6544', robe: 1 }, { tex: 'vest' }, { tex: 'deer' }, { tex: 'flowers', robe: 1 },
    { tex: 'suit', dye: 1, tie: 1 }, { tex: 'leather' }, { tex: 'medic', robe: 1 }, { tex: 'cloth', robe: 1 }, { tex: 'carpet', robe: 1 }, { tex: 'tinsel' },
  ];
  const COVERS = new Set([1, 2, 3, 5, 6, 8, 9, 10, 11, 12]);

  function hairdo(m, look, hidden) {
    const hair = { color: HAIR[look.hairColor] }, back = (top, r = .165, low = .1) => loft(m, [[low, r * .9, .12, 0, -.05], [.25, r, .14, 0, -.045], [top, r * .75, .13, 0, -.02]], 8, hair);
    const crown = h => loft(m, [[.29, .163, .165], [.34 + h, .15, .15], [.39 + h, .08, .09]], 8, hair);
    const cap = !hidden;
    switch (look.hair) {
      case 1: back(cap ? .36 : .28, .16, .12); if (cap) loft(m, [[.29, .157, .158], [.36, .12, .13]], 8, hair); break;
      case 2: back(cap ? .38 : .28, .185, .1); if (cap) { loft(m, [[.235, .185, .185], [.36, .165, .165], [.41, .08, .08]], 8, hair); } break;
      case 3: back(cap ? .38 : .28, .185, -.04); for (const x of [-.165, .165]) box(m, x, -.02, .03, .05, .28, .16, hair); if (cap) crown(.01); break;
      case 4: back(cap ? .36 : .28); if (cap) crown(0); tube(m, [0, .24, -.17], [0, -.2, -.24], .06, .025, 6, hair); box(m, 0, .2, -.2, .09, .05, .06, { color: '#e5472d' }); break;
      case 5: if (cap) for (let i = 0; i < 6; i++) { const z = .13 - i * .055; face(m, [[-.02, .32, z], [.02, .32, z], [0, .56 - abs(i - 2) * .025, z - .03]], [[0, 1], [1, 1], [.5, 0]], [0, .3, z - .1], hair); face(m, [[-.02, .32, z - .05], [.02, .32, z - .05], [0, .56 - abs(i - 2) * .025, z - .03]], [[0, 1], [1, 1], [.5, 0]], [0, .3, z + .1], hair); box(m, 0, .3, z - .02, .045, .16, .045, hair); } break;
      case 6: for (let i = 0; i < 17; i++) { const a = i * 2.4, y = cap ? .02 + i * .025 : .02 + i * .013, q = y > .3 ? .11 : .165; if (cos(a) > .45 && y < .28) continue; loft(m, [[y - .02, .03, .03, sin(a) * q, cos(a) * q - .02], [y + .04, .075, .075, sin(a) * q, cos(a) * q - .02], [y + .1, .03, .03, sin(a) * q, cos(a) * q - .02]], 5, hair); } break;
      case 7: back(cap ? .36 : .28, .17, .04); if (cap) for (const y of [.31, .4]) for (const x of [-.11, 0, .11]) for (const d of [.07, -.07]) { const z = d - (y > .35 ? .02 : 0); tube(m, [x - .045, y, z], [x + .045, y, z], .05, .05, 6, { color: x ? '#f07fab' : '#8bd0c0' }); } break;
      case 8: back(cap ? .37 : .28); if (cap) crown(0); for (const q of [-1, 1]) { tube(m, [q * .15, .2, -.02], [q * .24, -.05, .02], .045, .035, 5, hair); tube(m, [q * .24, -.05, .02], [q * .22, -.22, .06], .035, .02, 5, hair); box(m, q * .235, -.08, .02, .07, .04, .07, { color: '#58a9d6' }); } break;
      case 9: for (const q of [-1, 1]) box(m, q * .15, .12, -.05, .045, .12, .16, hair); box(m, 0, .11, -.14, .24, .11, .05, hair); break;
      case 10: back(cap ? .36 : .28); if (cap) crown(-.01); loft(m, [[-.2, .09, .03, 0, -.13], [.0, .15, .06, 0, -.13], [.2, .15, .07, 0, -.11]], 6, hair); break;
      case 11: back(cap ? .35 : .28); if (cap) { crown(0); box(m, 0, .38, 0, .06, .05, .06, { color: '#e5472d' }); for (let i = 0; i < 6; i++) { const a = i * PI / 3; tube(m, [0, .42, 0], [sin(a) * .12, .53, cos(a) * .12], .03, .012, 4, hair); } } break;
    }
  }

  function hat(m, look, tint) {
    const fur = { tex: 'fur', color: '#c0a07a' }, metal = { tex: 'metal' };
    switch (look.hat) {
      case 1:
        loft(m, [[.25, .2, .2], [.41, .21, .21], [.47, .15, .15]], 8, { tex: 'fur', color: '#8d7358' }); box(m, 0, .27, .17, .26, .14, .08, fur);
        for (const q of [-1, 1]) { box(m, q * .19, 0, -.01, .06, .3, .17, fur); tube(m, [q * .19, 0, 0], [q * .17, -.1, .03], .01, .01, 3, { color: '#33241a' }); } break;
      case 2: loft(m, [[.27, .175, .175], [.37, .165, .17], [.41, .08, .09]], 8, { color: tint }); box(m, 0, .27, .22, .21, .025, .15, { color: '#24252c' }); break;
      case 3:
        loft(m, [[-.03, .11, .1, 0, -.03], [.1, .175, .15, 0, -.045], [.28, .185, .175, 0, -.03], [.38, .13, .14, 0, -.02]], 8, { tex: 'flowers' });
        for (const q of [-1, 1]) tube(m, [q * .02, -.03, .1], [q * .09, -.1, .15], .02, .045, 4, { tex: 'flowers' }); loft(m, [[.29, .165, .17], [.33, .165, .17]], 8, { tex: 'flowers' }); break;
      case 4: {
        const shape = [[-.23, .2], [-.22, .4], [0, .58], [.22, .4], [.23, .2]], uv = [[0, 1], [.02, .5], [.5, 0], [.98, .5], [1, 1]];
        face(m, [...shape.map(([x, y]) => [x, y, .06]), [0, .3, .12]], [...uv, [.5, .85]], [0, .3, -1], { tex: 'kokoshnik' }); face(m, shape.map(([x, y]) => [x, y, .04]), uv, [0, .3, 1], { color: '#3d7fa8' }); break;
      }
      case 5:
        loft(m, [[.34, .16, .16], [.48, .12, .12, .03], [.6, .04, .04, .11]], 7, { color: '#c4262b' }); loft(m, [[.27, .195, .195], [.35, .195, .195]], 8, { tex: 'fur', color: '#ffffff', glow: .15 });
        loft(m, [[.57, .05, .05, .13], [.66, .05, .05, .13]], 5, { color: '#ffffff' }); break;
      case 6: loft(m, [[.26, .21, .23], [.285, .21, .23]], 9, { color: tint }); loft(m, [[.28, .18, .19], [.4, .15, .16], [.45, .07, .08]], 9, { color: tint }); box(m, 0, .3, 0, .05, .17, .3, { color: '#e8e8dc' }); break;
      case 7:
        for (const q of [-1, 1]) { tube(m, [q * .15, .16, 0], [q * .215, .16, 0], .08, .07, 7, { color: tint }); tube(m, [q * .19, .2, 0], [q * .13, .43, 0], .02, .02, 4, { color: '#d9d9d9' }); }
        tube(m, [-.14, .43, 0], [.14, .43, 0], .022, .022, 4, { color: '#d9d9d9' }); break;
      case 8: loft(m, [[.25, .178, .178], [.38, .165, .165], [.46, .07, .1]], 8, { tex: 'petushok' }); box(m, 0, .42, 0, .05, .13, .26, { tex: 'petushok' }); break;
      case 9: loft(m, [[.27, .17, .17], [.44, .16, .15]], 8, { color: '#f3f5f1' }); box(m, 0, .35, .165, .075, .025, .02, { color: '#d3302b' }); box(m, 0, .325, .165, .025, .075, .02, { color: '#d3302b' }); break;
      case 10: loft(m, [[.24, .215, .215], [.27, .22, .22], [.27, .205, .205], [.56, .15, .15]], 10, metal); tube(m, [-.21, .28, 0], [-.17, .05, .16], .01, .01, 4, metal); tube(m, [-.17, .05, .16], [.17, .05, .16], .01, .01, 4, metal); tube(m, [.17, .05, .16], [.21, .28, 0], .01, .01, 4, metal); break;
      case 11: loft(m, [[.25, .2, .2], [.28, .21, .21], [.28, .195, .195], [.47, .195, .195]], 10, { color: '#c83a30' }); for (const q of [-1, 1]) box(m, q * .23, .34, 0, .08, .03, .1, { color: '#26262a' }); box(m, 0, .47, 0, .3, .015, .3, { color: '#a82d25' }); break;
      case 13: for (const q of [-1, 1]) { tube(m, [q * .09, .32, .04], [q * .2, .44, .04], .045, .035, 5, { color: '#d8c9a5' }); tube(m, [q * .2, .44, .04], [q * .19, .58, .06], .035, .008, 5, { color: '#d8c9a5' }); } break;
      case 14: loft(m, [[.33, .15, .15], [.41, .165, .165]], 8, { color: '#e8b52f' }); for (let i = 0; i < 8; i++) { const a = i * PI / 4; loft(m, [[.4, .035, .035, sin(a) * .15, cos(a) * .15], [.5, .003, .003, sin(a) * .16, cos(a) * .16]], 4, { color: i % 2 ? '#ffd04c' : '#e8b52f' }); } break;
      case 15: {
        const grey = { color: '#8d95a3' }; loft(m, [[.36, .05, .08], [.43, .085, .13], [.5, .05, .08, 0, .02]], 7, grey);
        loft(m, [[.48, .04, .04, 0, .09], [.56, .045, .05, 0, .1], [.61, .02, .02, 0, .1]], 6, { color: '#5d7a78' }); box(m, 0, .55, .165, .02, .02, .05, { color: '#e59b3a' });
        for (const q of [-1, 1]) { box(m, q * .042, .565, .115, .012, .02, .02, { color: '#f0802c' }); box(m, q * .08, .4, -.02, .02, .07, .17, { color: '#707887' }); }
        box(m, 0, .42, -.17, .09, .02, .12, { color: '#525a68' }); break;
      }
    }
  }

  function specs(m, look) {
    const dark = { color: '#18181d' };
    const frame = (color, lens, glow = 0) => { for (const q of [-1, 1]) { box(m, q * .075, .125, .163, .115, .085, .02, { color: lens[q < 0 ? 0 : 1], glow }); box(m, q * .163, .19, .06, .014, .02, .22, { color }); } box(m, 0, .2, .165, .27, .02, .026, { color }); };
    switch (look.glasses) {
      case 1: for (const q of [-1, 1]) { for (const y of [.115, .2]) box(m, q * .075, y, .165, .12, .012, .02, { color: '#5b3b26' }); for (const x of [-.055, .055]) box(m, q * .075 + x, .115, .165, .012, .09, .02, { color: '#5b3b26' }); box(m, q * .163, .19, .06, .012, .015, .22, { color: '#5b3b26' }); } break;
      case 2: frame('#18181d', ['#18181d', '#18181d']); break;
      case 3: frame('#f0f0ea', ['#d8342c', '#2f8fd8'], .35); break;
      case 4: box(m, 0, .1, .17, .31, .13, .06, { color: '#f0c22e' }); box(m, 0, .118, .2, .26, .09, .012, { color: '#8fd3e8', glow: .3 }); for (const q of [-1, 1]) box(m, q * .163, .14, .02, .015, .05, .3, dark); tube(m, [.2, .1, .1], [.21, .5, .02], .02, .02, 5, { color: '#f0c22e' }); break;
      case 5: for (const q of [-1, 1]) { box(m, q * .075, .14, .165, .11, .05, .02, { color: '#ef3f78', glow: .2 }); for (const x of [-.03, .03]) box(m, q * .075 + x, .18, .165, .045, .03, .02, { color: '#ef3f78', glow: .2 }); box(m, q * .075, .115, .165, .05, .03, .02, { color: '#ef3f78', glow: .2 }); box(m, q * .163, .17, .06, .012, .015, .22, { color: '#ef3f78' }); } break;
      case 6: box(m, .075, .12, .165, .11, .09, .02, dark); box(m, 0, .205, .155, .33, .018, .02, dark); for (const q of [-1, 1]) box(m, q * .16, .205, .0, .012, .018, .3, dark); break;
    }
  }

  // Вещь в руке: начало координат в кулаке, рука смотрит вперёд по z.
  function held(m, look, [x, y, z]) {
    const up = (a, b, ra, rb, n, o) => tube(m, [x + a[0], y + a[1], z + a[2]], [x + b[0], y + b[1], z + b[2]], ra, rb, n, o);
    switch (look.hand) {
      case 1: up([0, -.1, 0], [.02, .42, .1], .055, .045, 6, { color: '#c98237' }); for (let i = 0; i < 4; i++) box(m, x + .01, y + .06 + i * .09, z + .075 + i * .018, .07, .02, .02, { color: '#efc98a' }); break;
      case 2: up([0, -.1, 0], [0, .3, .06], .018, .018, 5, { tex: 'wood' }); loft(m, [[y + .28, .05, .04, x, z + .06], [y + .6, .16, .05, x, z + .12]], 6, { tex: 'fur', color: '#e0b35a' }); break;
      case 3: up([0, -.08, 0], [0, .38, .06], .014, .014, 5, { tex: 'metal' }); loft(m, [[y + .36, .04, .04, x, z + .09], [y + .43, .085, .085, x, z + .09]], 8, { tex: 'metal' }); break;
      case 4: up([0, -.06, 0], [0, .24, .04], .045, .07, 7, { color: '#e8c793' }); up([0, -.08, 0], [0, .06, .01], .05, .058, 7, { color: '#e9e9e4' }); for (let i = 0; i < 5; i++) box(m, x - .04 + i * .02, y + .22, z + .02 + (i % 2) * .04, .035, .05, .035, { color: ['#6ba347', '#c9502f', '#8a5a35'][i % 3] }); break;
      case 5: loft(m, [[y - .12, .09, .09, x, z + .1], [y - .03, .13, .13, x, z + .1], [y + .07, .08, .08, x, z + .1]], 8, { tex: 'teapot' }); up([.1, -.05, .1], [.22, .05, .1], .03, .015, 5, { tex: 'teapot' }); break;
      case 6: loft(m, [[y - .08, .02, .01, x, z + .02], [y + .1, .04, .085, x, z + .04], [y + .32, .035, .07, x, z + .06], [y + .42, .01, .02, x, z + .07]], 6, { tex: 'metal', color: '#b9d3dd' }); box(m, x, y - .18, z + .02, .02, .11, .15, { color: '#7c98a5' }); box(m, x, y + .32, z + .12, .085, .025, .025, { color: '#111111' }); break;
      case 7: loft(m, [[y - .42, .13, .08, x, z + .02], [y - .1, .14, .09, x, z + .02], [y - .02, .04, .03, x, z + .01]], 6, { color: '#e23b30' }); up([.05, -.1, 0], [.07, .1, .02], .02, .02, 5, { color: '#6ba347' }); break;
      case 8: up([0, -.1, 0], [0, .1, .03], .022, .03, 6, { color: '#24242a' }); loft(m, [[y + .08, .035, .035, x, z + .03], [y + .13, .055, .055, x, z + .035], [y + .18, .03, .03, x, z + .04]], 7, { tex: 'metal' }); break;
    }
  }

  function person(look, slot) {
    const lady = look.body === 1, mid = look.body === 2, b = [.86, 1, 1.18, 1.36][look.size], tint = COLOR[look.color];
    const top = TOPS[look.top], cloth = { tex: top.tex, color: top.dye ? tint : top.color || '#ffffff' }, skin = { color: SKIN[look.skin] };
    const pants = { color: top.dye ? '#2f3340' : look.top === 4 ? '#28407a' : tint }, shoes = { color: '#1e1e22' };
    const sleeve = top.bare ? skin : cloth, cuff = top.bare || top.short ? skin : cloth;
    const w = lady ? .9 : mid ? .95 : 1, hip = lady ? 1.13 : 1, waist = lady ? .8 : 1, belly = look.size > 1 ? 1.15 : 1;
    const body = [], arm = [], sit = [], stand = [];
    loft(body, [[.44, .2 * b * hip, .17 * b], [.7, .2 * b * waist * (look.size > 1 ? 1.08 : 1), .16 * b * belly], [.93, .24 * b * w, .15 * b + (lady ? .02 : 0)], [1.05, .23 * b * w, .12], [1.12, .1, .09]], 8, cloth);
    loft(body, [[1.08, .075, .075], [1.2, .07, .07]], 6, skin);
    if (top.tie) { box(body, 0, .82, .15 * b, .07, .24, .035, { color: '#c5342b' }); box(body, 0, 1.03, .125, .12, .05, .05, { color: '#f1f1ea' }); }
    if (top.bare) for (const q of [-1, 1]) tube(body, [q * .14 * b, 1.0, .11], [q * .1, 1.09, .05], .02, .02, 4, cloth);
    for (const q of [-1, 1]) {
      tube(sit, [q * .1, .5, .05], [q * .12, .5, .42], .1 * min(b, 1.2), .08, 5, top.robe ? cloth : pants); tube(sit, [q * .12, .5, .4], [q * .12, .06, .44], .07, .06, 5, top.robe ? skin : pants); box(sit, q * .12, 0, .48, .11, .08, .2, shoes);
      tube(stand, [q * .1 * b, .52, 0], [q * .12 * b, .1 - .42, .02], .1 * min(b, 1.2), .06, 6, top.robe ? skin : pants); box(stand, q * .12 * b, -.42, .05, .12, .08, .24, shoes);
    }
    if (top.robe) loft(stand, [[-.12, .26 * b * hip, .22 * b], [.2, .23 * b * hip, .2 * b], [.46, .2 * b * hip, .17 * b]], 8, cloth);
    const arms = .23 * b * w, elbow = [-arms - .09, .8, .27], hand = slot % 3 === 1 ? [.1, .82, .42] : [-.16, .8, .52];
    tube(body, [-arms, 1, 0], elbow, .075 * min(b, 1.2), .065, 5, sleeve); tube(body, elbow, hand, .062, .046, 5, cuff);
    loft(body, [[hand[1] - .04, .045, .055, hand[0], hand[2]], [hand[1] + .05, .05, .06, hand[0], hand[2]]], 5, skin);
    const e = [.09, -.2, .27], h = [.09, -.2, .52];
    tube(arm, [0, 0, 0], e, .075 * min(b, 1.2), .065, 5, sleeve); tube(arm, e, h, .062, .046, 5, cuff);
    loft(arm, [[h[1] - .04, .045, .055, h[0], h[2]], [h[1] + .05, .05, .06, h[0], h[2]]], 5, skin); held(arm, look, h);

    const heads = ['', 'o'].map(open => {
      const m = [], fat = look.size > 1 ? 1.08 : 1, key = 'face' + slot + open;
      if (look.hat === 12) {
        box(m, 0, -.04, 0, .37, .5, .33, { tex: 'bag' });
        for (const q of [-1, 1]) { box(m, q * .08, .15, .165, .07, .07, .012, { color: '#1c130c' }); box(m, q * .08, .17, .17, .025, .03, .01, { color: '#f5f2e8' }); }
        box(m, .01, open ? .02 : .05, .165, open ? .11 : .13, open ? .08 : .025, .012, { color: '#1c130c' });
        specs(m, { glasses: look.glasses }); return upload(m);
      }
      loft(m, [[0, .085, .09, 0, .02], [.06, .135 * fat, .13, 0, .015], [.17, .155 * fat, .15], [.28, .15, .15], [.35, .1, .11]], 8, { color: SKIN[look.skin], face: key });
      const big = look.age === 2 ? 1.25 : look.age === 0 ? .75 : 1, tip = [0, .14, .15 + .05 * big], l = [-.028 * big, .125, .145], r = [.028 * big, .125, .145], t = [0, .21, .14], z = [0, .16, 0];
      face(m, [t, l, tip], QUAD, z, skin); face(m, [t, tip, r], QUAD, z, skin); face(m, [l, r, tip], QUAD, [0, .3, .1], skin);
      for (const q of [-1, 1]) box(m, q * .155 * fat, .13, 0, .03, look.age === 2 ? .1 : .08, .05, skin);
      if (look.mouth === 7) loft(m, [[-.27, .03, .03, 0, .14], [-.12, .12, .07, 0, .12], [.06, .14, .07, 0, .1]], 6, { color: '#f0f0ea' });
      if (look.mouth === 5) loft(m, [[-.1, .05, .04, 0, .1], [.0, .12, .08, 0, .07], [.05, .14, .09, 0, .06]], 6, { color: HAIR[look.hairColor] });
      hairdo(m, look, COVERS.has(look.hat)); hat(m, look, tint); specs(m, look);
      return upload(m);
    });
    return { body: upload(body), arm: upload(arm), sit: upload(sit), stand: upload(stand), heads, shoulder: arms, scale: [.84, 1, .97][look.age], headScale: [1.2, 1, 1][look.age], stoop: look.age === 2 ? .1 : 0 };
  }

  /* ---------- Шейдеры ---------- */
  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s)); return s; };
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER, `
    attribute vec3 aP, aN, aC; attribute vec2 aT; attribute float aG;
    uniform mat4 uV, uM; uniform vec2 uR; uniform vec3 uTint; uniform float uZone, uLamp; uniform vec3 uKey, uFrom;
    varying vec3 vC; varying vec3 vT;
    void main() {
      vec4 w = uM * vec4(aP, 1.); vec3 n = normalize(mat3(uM) * aN);
      vec4 p = uV * w;
      if (p.w > .05) p.xy = (floor(p.xy / p.w * uR * .5 + .5) / (uR * .5)) * p.w;
      gl_Position = p;
      vec3 lamp = uZone > .5 ? vec3(floor(w.x / 2.4 + .5) * 2.4, 2.45, 5.7) : uFrom;
      vec3 d = lamp - w.xyz; float r = length(d); d /= r;
      float light = max(0., dot(n, d) * .8 + .2) / (1. + r * r * (uZone > .5 ? .2 : .3));
      vec3 c;
      if (uZone > .5) c = light * vec3(1.45, 1.6, 1.25) + vec3(.13, .15, .19) + max(0., n.z) * vec3(.2, .2, .2);
      else {
        // Выше абажура темно, а под столом лежит его тень.
        light *= mix(.12, 1., smoothstep(-.12, .3, d.y + uFrom.y - 1.95));
        if (w.y < .7) { vec2 h = mix(lamp.xz, w.xz, (lamp.y - .75) / (lamp.y - w.y)); light *= mix(.12, 1., smoothstep(1.15, 1.45, length(h))); }
        c = light * uKey * uLamp + vec3(.14, .14, .2) + max(0., -n.z * .5 + n.y * .3) * vec3(.03, .06, .13);
      }
      vC = aC * mix(c, vec3(1.), min(aG, 1.)) * uTint;
      vT = vec3(aT * p.w, p.w);
    }`));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `
    precision highp float; varying vec3 vC; varying vec3 vT; uniform sampler2D uS;
    float b2(vec2 a) { a = floor(a); return fract(a.x / 2. + a.y * a.y * .75); }
    void main() {
      vec3 c = texture2D(uS, vT.xy / vT.z).rgb * vC;
      float d = b2(gl_FragCoord.xy * .5) * .25 + b2(gl_FragCoord.xy);
      gl_FragColor = vec4(floor(min(c, 1.) * 31. + d) / 31., 1.);
    }`));
  gl.linkProgram(program); gl.useProgram(program);
  const U = {}; for (const n of ['uV', 'uM', 'uR', 'uTint', 'uZone', 'uLamp', 'uKey', 'uFrom']) U[n] = gl.getUniformLocation(program, n);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, sheet);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.clearColor(.015, .016, .025, 1);
  function upload(data) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); return { b, n: data.length / 12 }; }
  const attributes = [['aP', 3, 0], ['aN', 3, 12], ['aT', 2, 24], ['aC', 3, 32], ['aG', 1, 44]].map(([n, s, o]) => [gl.getAttribLocation(program, n), s, o]);
  function draw(mesh, matrix, tint = [1, 1, 1], zone = 0) {
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.b);
    for (const [l, s, o] of attributes) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, gl.FLOAT, false, 48, o); }
    gl.uniformMatrix4fv(U.uM, false, matrix); gl.uniform3fv(U.uTint, tint); gl.uniform1f(U.uZone, zone);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.n);
  }
  const scale = (x, y = x) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, x, 0, 0, 0, 0, 1];
  const mul = (a, b) => { const o = Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
  const place = (x, y, z, ry = 0, rx = 0) => { const a = cos(ry), b = sin(ry), c = cos(rx), d = sin(rx); return [a, 0, -b, 0, b * d, c, a * d, 0, b * c, -d, a * c, 0, x, y, z, 1]; };

  /* ---------- Кухня и лестничная клетка ---------- */
  const room = [], H = 3.1, W = 2.9;
  grid(room, [-W, 0, -W], [2 * W, 0, 0], [0, 0, 7.1], 12, 14, [0, -1, 0], { tex: 'lino' });
  grid(room, [-W, H, -W], [2 * W, 0, 0], [0, 0, 7.1], 6, 7, [0, 1, 0], { color: '#8b887d' });
  grid(room, [-W, H, -W], [2 * W, 0, 0], [0, -H, 0], 11, 5, [0, 0, -1], { tex: 'wallpaper' });
  for (const s of [-1, 1]) grid(room, [s * W, H, -W], [0, 0, 7.1], [0, -H, 0], 13, 5, [s, 0, 0], { tex: 'wallpaper' });
  grid(room, [.15, 2.25, -W + .02], [1.7, 0, 0], [0, -1.35, 0], 4, 4, [0, 0, -1], { tex: 'window', span: 1, glow: .85 });
  box(room, 1, .85, -W + .12, 1.9, .05, .26, { color: '#dcd8c8' });
  box(room, 1, .22, -W + .1, 1.4, .5, .12, { tex: 'radiator' });
  grid(room, [-W + .03, 2.3, -1.9], [0, 0, 2.9], [0, -1.6, 0], 7, 4, [-1, 0, 0], { tex: 'carpet', span: 1 });
  // Холодильник, на нём телевизор с рябью вместо программы.
  box(room, 2.45, 0, -1.55, .72, 1.35, .72, { color: '#dedfd3' }); box(room, 2.07, .5, -1.3, .04, .3, .05, { color: '#77776f' }); box(room, 2.08, .95, -1.55, .02, .025, .7, { color: '#77776f' });
  box(room, 2.45, 1.36, -1.55, .56, .44, .5, { color: '#4a2c1b' });
  face(room, [[2.165, 1.75, -1.73], [2.165, 1.75, -1.42], [2.165, 1.43, -1.42], [2.165, 1.43, -1.73]], QUAD, [3, 1.5, -1.5], { tex: 'fur', color: '#8fb6d8', glow: 1 });
  box(room, 2.5, 0, .3, .7, .85, 1.6, { tex: 'wood', color: '#c7b79d' }); box(room, 2.5, .85, .3, .76, .05, 1.66, { color: '#8f8c80' });
  // Ёлка
  tube(room, [-1.75, 0, -2.2], [-1.75, .4, -2.2], .06, .06, 5, { tex: 'wood' });
  for (const [y, r] of [[.3, .62], [.72, .5], [1.12, .36], [1.48, .23]]) loft(room, [[y, r, r, -1.75, -2.2], [y + .55, .02, .02, -1.75, -2.2]], 7, { tex: 'needles' });
  for (let i = 0; i < 16; i++) { const y = .42 + i * .09, r = .56 - i * .027, a = i * 2.4; box(room, -1.75 + sin(a) * r, y, -2.2 + cos(a) * r, .055, .055, .055, { color: ['#ff4b36', '#ffd24a', '#58c7ff', '#ff84c4'][i % 4], glow: 1 }); }
  loft(room, [[2.0, .07, .03, -1.75, -2.2], [2.17, .004, .004, -1.75, -2.2]], 5, { color: '#ff3b2c', glow: 1 });
  // Стол под клеёнкой и угощение
  const table = [], T = .76, R = 1.28;
  for (let k = 0; k < 4; k++) for (let i = 0; i < 24; i++) {
    const p = (q, j) => { const a = j / 24 * 2 * PI, r = q / 4 * R; return [sin(a) * r, T, cos(a) * r]; };
    const pts = [p(k, i), p(k, i + 1), p(k + 1, i + 1), p(k + 1, i)];
    face(table, pts, pts.map(v => [v[0] / R / 2.02 + .5, v[2] / R / 2.02 + .5]), [0, 0, 0], { tex: 'cloth' });
  }
  for (let i = 0; i < 24; i++) {
    const p = (j, y, r) => { const a = j / 24 * 2 * PI; return [sin(a) * r, y, cos(a) * r]; };
    face(table, [p(i, T, R), p(i + 1, T, R), p(i + 1, i % 2 ? .62 : .54, R + .03), p(i, i % 2 ? .54 : .62, R + .03)], [[0, 0], [.13, 0], [.13, .13], [0, .13]], [0, .7, 0], { tex: 'cloth', glow: .28 });
  }
  loft(table, [[0, .3, .3], [.08, .1, .1], [.7, .1, .1]], 8, { tex: 'wood' });
  const kettle = [], pot = { tex: 'teapot' };
  loft(kettle, [[T, .13, .13], [T + .06, .19, .19], [T + .16, .19, .19], [T + .24, .12, .12]], 9, pot);
  loft(kettle, [[T + .24, .11, .11], [T + .28, .05, .05]], 9, pot); loft(kettle, [[T + .28, .025, .025], [T + .33, .03, .03]], 6, { color: '#22242a' });
  tube(kettle, [.15, T + .08, 0], [.31, T + .23, 0], .045, .022, 6, pot);
  tube(kettle, [-.15, T + .23, 0], [-.09, T + .38, 0], .015, .015, 4, { color: '#22242a' }); tube(kettle, [-.09, T + .38, 0], [.09, T + .38, 0], .02, .02, 4, { color: '#22242a' }); tube(kettle, [.09, T + .38, 0], [.15, T + .23, 0], .015, .015, 4, { color: '#22242a' });
  loft(table, [[T, .1, .1, .48, .34], [T + .1, .2, .2, .48, .34]], 9, { color: '#dfe7e8' });
  for (let i = 0; i < 7; i++) { const a = i * 1.05, r = i === 6 ? 0 : .1, x = .48 + sin(a) * r, z = .34 + cos(a) * r, y = T + (i === 6 ? .13 : .07); loft(table, [[y, .03, .03, x, z], [y + .045, .058, .058, x, z], [y + .09, .03, .03, x, z]], 6, { color: '#f58a1e' }); }
  loft(table, [[T, .13, .13, -.5, .3], [T + .08, .18, .18, -.5, .3]], 9, { color: '#e9e6da', cap: { tex: 'fur', color: '#eef0b0' } });
  for (let i = 0; i < 6; i++) { const a = i * PI / 3 + .45, x = sin(a) * .92, z = cos(a) * .92; loft(table, [[T, .042, .042, x, z], [T + .13, .055, .055, x, z]], 8, { color: i % 2 ? '#a65622' : '#b9cdd0' }); }
  const lamp = [];
  loft(lamp, [[0, .42, .42], [.12, .4, .4], [.36, .16, .16], [.4, .06, .06]], 10, { tex: 'shade', glow: .82 });
  for (let i = 0; i < 20; i++) { const a = i / 20 * 2 * PI; box(lamp, sin(a) * .4, -.08, cos(a) * .4, .02, .08, .02, { color: '#ffb45a', glow: .9 }); }
  tube(lamp, [0, .4, 0], [0, 1.15, 0], .012, .012, 4, { color: '#1a1a1a' });
  const stool = []; box(stool, 0, .4, 0, .42, .06, .42, { tex: 'wood', color: '#e9c79a' }); for (const x of [-.17, .17]) for (const z of [-.17, .17]) box(stool, x, 0, z, .05, .4, .05, { tex: 'wood', color: '#b98f62' });

  const hall = [], Z = 4.25, STEP = 2.4;
  for (let k = -2; k < 7; k++) {
    const x = k * STEP, isDoor = k >= 0 && k < 5, gaps = isDoor ? [[-1.2, .7], [.5, .7]] : [[-1.2, 2.4]];
    for (const [a, w] of gaps) {
      grid(hall, [x + a, 1.45, Z], [w, 0, 0], [0, -1.45, 0], 2, 3, [0, 0, -1], { tex: 'paint' });
      grid(hall, [x + a, 2.8, Z], [w, 0, 0], [0, -1.35, 0], 2, 3, [0, 0, -1], { tex: 'lime' });
    }
    grid(hall, [x - 1.2, 0, Z - .1], [2.4, 0, 0], [0, 0, 3.7], 5, 8, [0, -1, 0], { tex: 'tiles' });
    grid(hall, [x - 1.2, 2.8, Z], [2.4, 0, 0], [0, 0, 3.6], 3, 4, [0, 1, 0], { tex: 'lime' });
    if (!isDoor) { box(hall, x, .9, Z + .08, 1.1, .75, .16, { color: '#536d9b' }); for (let i = 0; i < 6; i++) { box(hall, x - .35 + i % 3 * .35, .95 + floor(i / 3) * .36, Z + .17, .31, .31, .02, { color: '#7793bf' }); box(hall, x - .35 + i % 3 * .35, 1.14 + floor(i / 3) * .36, Z + .185, .2, .025, .02, { color: '#1d2738' }); } continue; }
    grid(hall, [x - .52, 2.8, Z + .004], [1.04, 0, 0], [0, -.7, 0], 2, 2, [0, 0, -1], { tex: 'lime' });
    for (const s of [-1, 1]) box(hall, x + s * .5, 0, Z + .01, .08, 2.12, .08, { tex: 'wood' });
    box(hall, x, 2.08, Z + .01, 1.08, .08, .08, { tex: 'wood' });
    box(hall, x + .74, 1.2, Z + .02, .09, .14, .05, { color: '#e8e4d2' }); box(hall, x + .74, 1.24, Z + .05, .04, .04, .03, { color: '#26262a' });
    box(hall, x, .005, Z + .5, .85, .02, .5, { tex: k % 2 ? 'fur' : 'carpet', color: '#c9b9a0' });
    box(hall, x, 2.72, 5.7, .5, .07, .2, { color: '#f4ffe4', glow: 1 });
    if (k === 2) { box(hall, x - .8, .0, Z + .3, .5, .38, .22, { tex: 'wood', color: '#c98e5a' }); box(hall, x - .8, .38, Z + .3, .16, .04, .04, { color: '#222222' }); }
    if (k === 4) for (let i = 0; i < 6; i++) box(hall, x - .8, .3 + i * .36, Z + .1, .4, .035, .035, { color: '#8a8f8d' });
  }
  const doors = [0, 1, 2, 3, 4].map(k => { const m = []; for (const [z, s] of [[.03, -1], [-.03, 1]]) grid(m, [0, 2.08, z], [.94, 0, 0], [0, -2.08, 0], 3, 6, [0, 0, s], { tex: 'door' + k, span: 1 }); box(m, .94, 0, 0, .01, 2.08, .06, { tex: 'wood' }); return upload(m); });
  // Очки достаются только разоблачённому шпиону.
  const shades = []; box(shades, 0, .19, .16, .34, .025, .02, { color: '#15151a' }); for (const s of [-1, 1]) { box(shades, s * .075, .13, .165, .115, .075, .025, { color: '#15151a' }); box(shades, s * .055, .175, .18, .03, .015, .004, { color: '#ffffff', glow: 1 }); box(shades, s * .163, .19, .06, .014, .02, .22, { color: '#15151a' }); }
  const M = { room: upload(room), table: upload(table), kettle: upload(kettle), lamp: upload(lamp), stool: upload(stool), hall: upload(hall), shades: upload(shades) };

  /* ---------- Соседи за столом ---------- */
  const crew = new Map(), free = Array.from({ length: SLOTS }, (_, i) => i);
  const discard = p => { for (const m of [p.body, p.arm, p.sit, p.stand, ...p.heads]) gl.deleteBuffer(m.b); };
  function dress(id, look) {
    const key = JSON.stringify(look), old = crew.get(id);
    if (old && old.key === key) return old;
    const slot = old ? old.slot : free.shift() ?? 0;
    if (old) discard(old.mesh);
    paintFace(slot, look);
    for (const open of ['', 'o']) { const [x, y, w, h] = regions['face' + slot + open]; gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGB, gl.UNSIGNED_BYTE, ctx.getImageData(x, y, w, h)); }
    const made = { key, slot, mesh: person(look, slot), yaw: old?.yaw || 0, energy: 0, up: 0 };
    crew.set(id, made);
    return made;
  }
  function seatAll(people) {
    const keep = new Set(['mirror', ...people.map(p => p.id)]);
    for (const [id, p] of crew) if (!keep.has(id)) { discard(p.mesh); free.push(p.slot); crew.delete(id); }
    S.people = people.map(p => { dress(p.id, p.look); return p.id; });
  }

  /* ---------- Режиссура ---------- */
  // people: порядок мест, под номером 0 всегда сидишь ты. focus: номер того, на кого смотрит камера.
  const S = { view: 'home', people: [], focus: null, picked: null, shades: false, model: null, turn: 0, close: false, top: 0, bottom: 0, right: 0 };
  const cam = { eye: [0, 1.4, 7.4], at: [0, 1.1, 4], fov: .6, shift: 0, side: 0, zoom: 1 };
  let open = 0, lift = 0, reveal = 0, hype = 0, snap = true, matrix = null, last = 0, clock = 0, width = 1, height = 1;
  const outside = () => S.view === 'home' || S.view === 'mirror';
  const seat = i => { const a = i / max(1, S.people.length) * 2 * PI; return { x: -sin(a) * 1.62, z: cos(a) * 1.62, turn: atan2(sin(a), -cos(a)) }; };

  function goal() {
    const free = max(120, height - S.top - S.bottom), aspect = (width - S.right) / free, portrait = aspect < 1.1;
    const out = { side: S.right / width, shift: (S.bottom - S.top) / height, zoom: free / height };
    if (S.view === 'home') return { ...out, eye: [portrait ? .1 : .5, 1.5, 7.45], at: [0, 1.12, 4.2], fov: portrait ? max(.36, .22 / aspect) : .4 };
    const tall = crew.get('mirror')?.mesh.scale < .9 ? 1.5 : 1.72;
    if (S.view === 'mirror') return S.close
      ? { ...out, eye: [.12, tall, 7.4], at: [0, tall, 5.3], fov: max(.2, .17 / aspect) }
      : { ...out, eye: [.25, 1.35, 8.2], at: [0, 1.0, 5.3], fov: max(.41, .27 / aspect) };
    if (S.view === 'vote') { const f = .3, d = max(2.12 / (f * aspect), 1.75 / f) + .8; return { ...out, eye: [0, .7 + d * .75, d * .66], at: [0, .72, .06], fov: f }; }
    if (S.view === 'lobby') { const f = .34, d = max(2.05 / (f * aspect), 1.35 / f) + .7; return { ...out, eye: [0, .9 + d * .46, d * .88], at: [0, .92, 0], fov: f }; }
    if (S.view === 'battle') { const a = sin(clock * .23) * .75; return { ...out, eye: [sin(a) * 2.75, 1.95, cos(a) * 2.75], at: [0, 1.62, 0], fov: max(.4, .3 / aspect) }; }
    const s = seat(S.focus ?? 0);
    if (S.view === 'close' && S.focus !== null) return { ...out, eye: [s.x * .02 + s.z * .22, 1.42, s.z * .02 - s.x * .22], at: [s.x, 1.22, s.z], fov: portrait ? .42 : .36 };
    const k = !S.focus ? 0 : portrait ? .82 : .22;
    return { ...out, eye: [0, 1.72, 3.75], at: [s.x * k, lerp(1.02, 1.12, k), lerp(-.6, s.z, k * .6)], fov: portrait ? .47 : .42 };
  }

  // Один человек: сидит или стоит, поворачивает голову, машет рукой, открывает рот.
  function drawPerson(p, base, pose, tint, zone) {
    const m = p.mesh, still = calm.matches, beat = floor(clock * 12) / 12, breathe = still ? 0 : sin(beat * 1.6 + p.slot * 2) * .006, e = p.energy;
    const size = mul(base, mul(place(0, m.scale < .9 && !pose.stand ? .14 : 0, 0), scale(m.scale)));
    const root = pose.stand ? mul(size, place(0, .42 + (still ? 0 : e * abs(sin(clock * 4.6)) * .035), 0)) : size;
    draw(pose.stand ? m.stand : m.sit, root, tint, zone);
    const chest = mul(root, place(0, breathe, 0, pose.stand ? e * .16 * sin(beat * 4.6) : 0, e * .05 + m.stoop * .6));
    draw(m.body, chest, tint, zone);
    const swing = pose.stand ? e * (.75 + .5 * sin(beat * 9.2)) : e * (.45 + .22 * sin(beat * 7));
    if (!pose.portrait) draw(m.arm, mul(chest, place(m.shoulder, 1, 0, e * -.25, -swing - p.up * (1.35 + .25 * sin(clock * 11 + p.slot)))), tint, zone);
    const talk = pose.talk && !still && sin(beat * 17) > -.1 ? 1 : 0;
    const head = mul(mul(chest, place(0, 1.16, e * .03 + m.stoop * .4, p.yaw + e * .12 * sin(beat * 3), (still ? 0 : sin(beat * .9 + p.slot) * .03) - m.stoop * .4 + e * .07 * sin(beat * 6))), scale(m.headScale));
    draw(m.heads[talk], head, tint, zone);
    if (pose.shades) draw(M.shades, mul(head, place(0, (1 - reveal) * .9, .022)), tint, zone);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (now - last < 31) return; // приставочные 30 кадров, заодно бережём батарею
    const dt = min(.1, (now - last) / 1000); last = now;
    const still = calm.matches; if (!still) clock += dt;
    const ease = speed => snap || still ? 1 : 1 - exp(-dt * speed);
    const box = canvas.getBoundingClientRect(); width = box.width; height = box.height;
    if (!width || !height) return;
    const pixel = max(1, min(width, height) / (width < height ? 250 : 370));
    const w = round(width / pixel), h = round(height / pixel);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }

    open += ((outside() ? 0 : 1) - open) * ease(4);
    lift += ((S.view === 'vote' || S.view === 'battle' ? 1 : S.view === 'lobby' ? .25 : 0) - lift) * ease(4);
    reveal += ((S.shades ? 1 : 0) - reveal) * ease(S.shades ? 1.6 : 9);
    hype *= 1 - ease(1.4);
    const g = goal(), k = ease(S.view === 'talk' ? 2.4 : 3.4), waiting = !outside() && cam.eye[2] > 6 && S.view !== 'vote' && open < .55;
    if (!waiting || snap) { cam.eye = mix3(cam.eye, g.eye, k); cam.at = mix3(cam.at, g.at, k); cam.fov = lerp(cam.fov, g.fov, k); }
    cam.shift = lerp(cam.shift, g.shift, k); cam.zoom = lerp(cam.zoom, g.zoom, k); cam.side = lerp(cam.side, g.side, k);
    snap = false;
    const sway = still || S.view === 'vote' || S.view === 'mirror' ? 0 : .02, eye = [cam.eye[0] + sin(clock * .7) * sway, cam.eye[1] + sin(clock * 1.1) * sway * .6, cam.eye[2]];
    const back = unit(sub(eye, cam.at)), right = unit(cross([0, 1, 0], back)), up = cross(back, right);
    const fy = cam.zoom / cam.fov, fx = fy * height / width, near = .08, far = 60;
    const view = [right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0, -dot(right, eye), -dot(up, eye), -dot(back, eye), 1];
    matrix = mul([fx, 0, 0, 0, 0, fy, 0, 0, cam.side, -cam.shift, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0], view);

    gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(U.uV, false, matrix); gl.uniform2f(U.uR, w, h);
    gl.uniform1f(U.uLamp, 1 + sin(clock * 2.3) * .015 + (floor(clock * 9) % 71 === 0 ? -.25 : 0));
    // В батле лампа уходит под потолок, а свет меняется раз в такт.
    const party = S.view === 'battle' ? lift : 0, stage = sin(clock * .23) * .75, bar = floor(clock / 1.364) % 3;
    gl.uniform3fv(U.uFrom, [sin(stage) * 1.5 * party, 1.95 + party * .75, cos(stage) * 1.5 * party]);
    gl.uniform3fv(U.uKey, mix3([2.9, 2.05, 1.2], still ? [3.6, 2.6, 2] : [[4.2, 2.4, 1.5], [3.6, 1.5, 2.9], [1.7, 2.9, 3.6]][bar], party));
    const flat = place(0, 0, 0);
    if (outside() || cam.eye[2] > 4.2 && open < .97 && S.view !== 'vote') {
      draw(M.hall, flat, undefined, 1);
      doors.forEach((d, i) => draw(d, place(i * STEP - .47, 0, Z - .02, i ? 0 : open * 1.75), undefined, 1));
    }
    if (S.view === 'mirror' && crew.has(S.model)) {
      const p = crew.get(S.model); p.yaw = 0; p.energy = 0; p.up = 0;
      drawPerson(p, place(0, 0, 5.3, S.turn + (still || S.close ? 0 : sin(clock * .8) * .25)), { stand: true, talk: S.sing, portrait: S.close }, undefined, 1);
    }
    if (open > .01) {
      draw(M.room, flat); draw(M.table, flat);
      if (S.view !== 'battle') draw(M.kettle, flat);
      if (lift < .5) draw(M.lamp, place(0, 1.98 + lift * 5, 0, sin(clock * .5) * .1));
      const count = S.people.length;
      for (let i = 0; i < count; i++) {
        const p = crew.get(S.people[i]), s = seat(i), acting = S.view === 'battle' && i === S.focus, talking = S.view === 'talk' && i === S.focus;
        const dim = S.view === 'vote' && S.picked !== null && i !== S.picked, tint = dim ? [.42, .45, .6] : i === S.picked && S.view === 'vote' ? [1.35, 1.25, 1.1] : [1, 1, 1];
        if (acting) draw(M.stool, place(s.x, 0, s.z, s.turn), tint);
        if (!i && (S.view === 'talk' || S.view === 'battle' && !acting)) continue;
        // Соседи смотрят только на говорящего. Выбор в голосовании их не выдаёт.
        let look = 0;
        if (S.view === 'talk' && S.focus !== null && !talking) { const t = seat(S.focus); look = atan2(t.x - s.x, t.z - s.z) - s.turn; look = atan2(sin(look), cos(look)); }
        p.yaw += (max(-1.15, min(1.15, look)) - p.yaw) * ease(5);
        p.energy += ((talking || acting ? 1 : 0) - p.energy) * ease(6);
        p.up += ((S.view === 'battle' && !acting ? min(1, hype * (.6 + p.slot % 3 * .3)) : 0) - p.up) * ease(8);
        if (acting) drawPerson(p, mul(place(0, T + .01, 0, sin(clock * .23) * .75 + sin(clock * .9) * .35), scale(.9)), { stand: true, talk: S.sing }, undefined, 0);
        else { const base = place(s.x, 0, s.z, s.turn); draw(M.stool, base, tint); drawPerson(p, base, { talk: talking, shades: S.view === 'close' && S.shades && i === S.focus }, tint, 0); }
      }
    }
    api.onframe?.();
  }
  function project(x, y, z) {
    if (!matrix) return null;
    const v = [0, 1, 2, 3].map(r => matrix[r] * x + matrix[4 + r] * y + matrix[8 + r] * z + matrix[12 + r]);
    return v[3] < .1 ? null : { x: (v[0] / v[3] + 1) / 2 * width, y: (1 - v[1] / v[3]) / 2 * height };
  }
  const api = {
    set({ people, ...next }) { if (people) seatAll(people); Object.assign(S, next); },
    // Персонаж перед зеркалом живёт отдельно от стола.
    model(look) { dress('mirror', look); S.model = 'mirror'; },
    cheer() { hype = min(1.6, hype + .5); },
    cut() { snap = true; },
    head(i, y = 1.78) { const s = seat(i); return project(s.x, y, s.z); },
    // Имена дальних висят над головой, ближних лежат снаружи круга, чтобы не закрывать стол.
    label(i) { if (!i) return project(0, S.view === 'lobby' ? .55 : .72, 1.8); const s = seat(i), k = max(0, s.z / 1.62); return project(s.x * (1 + .32 * k), 1.84 - 1.3 * k, s.z * (1 + .3 * k)); },
    // Кто под пальцем: ближайшая фигура в пределах её силуэта.
    hit(x, y) {
      let best = null, limit = 1;
      for (let i = 1; i < S.people.length; i++) { const a = this.head(i, 1.6), b = this.head(i, .6); if (!a || !b) continue; const r = max(22, abs(b.y - a.y) * .62), d = hypot(x - (a.x + b.x) / 2, y - (a.y + b.y) / 2) / r; if (d < limit) { limit = d; best = i; } }
      return best;
    },
  };
  requestAnimationFrame(frame);
  return api;
};
