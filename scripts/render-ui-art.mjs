// The videoclub's pictures (Kino paints only theme colours: the neon, the wood, the signs and the stickers are PNGs). Rewrites the
// section of src/ui/art.js after its marker; the lines above (the Cine scrims and numbers) are kept as they are.
//   node scripts/render-ui-art.mjs          (needs Chrome, for the lettering; CHROME=<path> when it is not at the usual place)
// The lettered ones are screenshots of one HTML sheet of fixed cells; the flat ones are computed here.
import { deflateSync, inflateSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const MARK = "// --- videoclub (scripts/render-ui-art.mjs) ---";
const ART = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "ui", "art.js");
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const SCALE = 2; // pixels per dp of the lettered pictures

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const head = Buffer.alloc(8); head.writeUInt32BE(data.length, 0); head.write(type, 4, "ascii");
  const tail = Buffer.alloc(4); tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
};

/** An indexed PNG: `palette` = [[r,g,b,a], ...], `pixel(x, y)` = its index. */
export function png(w, h, palette, pixel) {
  const bits = palette.length <= 2 ? 1 : palette.length <= 4 ? 2 : palette.length <= 16 ? 4 : 8;
  const stride = Math.ceil((w * bits) / 8);
  const raw = Buffer.alloc((stride + 1) * h);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const line = Buffer.alloc(stride);
    for (let x = 0; x < w; x++) { const at = x * bits; line[at >> 3] |= pixel(x, y) << (8 - bits - (at & 7)); }
    const same = y > 0 && line.equals(prev); // filter "Up": a run of zeros deflates to almost nothing
    raw[y * (stride + 1)] = same ? 2 : 0;
    if (!same) line.copy(raw, y * (stride + 1) + 1);
    prev = line;
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = bits; ihdr[9] = 3;
  const buf = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr),
    chunk("PLTE", Buffer.from(palette.flatMap((c) => [c[0], c[1], c[2]]))), chunk("tRNS", Buffer.from(palette.map((c) => c[3]))),
    chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
  return "data:image/png;base64," + buf.toString("base64");
}

/** Chrome's screenshot (8-bit RGB or RGBA) as `{ w, h, px }`, px RGBA. */
function decode(buf) {
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20), bpp = buf[25] === 6 ? 4 : 3, stride = w * bpp;
  const idat = [];
  for (let at = 8; at < buf.length; at += 12 + buf.readUInt32BE(at)) if (buf.toString("ascii", at + 4, at + 8) === "IDAT") idat.push(buf.subarray(at + 8, at + 8 + buf.readUInt32BE(at)));
  const raw = inflateSync(Buffer.concat(idat));
  const data = Buffer.alloc(stride * h);
  const paeth = (a, b, c) => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };
  for (let y = 0; y < h; y++) for (let x = 0; x < stride; x++) {
    const filter = raw[y * (stride + 1)], at = y * stride + x;
    const a = x >= bpp ? data[at - bpp] : 0, b = y ? data[at - stride] : 0, c = y && x >= bpp ? data[at - stride - bpp] : 0;
    data[at] = raw[y * (stride + 1) + 1 + x] + [0, a, b, (a + b) >> 1, paeth(a, b, c)][filter];
  }
  const px = Buffer.alloc(w * h * 4, 255);
  for (let i = 0; i < w * h; i++) data.copy(px, i * 4, i * bpp, i * bpp + bpp);
  return { w, h, px };
}

/** The w x h (dp) cell of the sheet at [y0] dp, its colours cut to [max] by median cut (weighted by alpha-premultiplied colour). */
function crop(sheet, y0, w, h, max) {
  const W = w * SCALE, H = h * SCALE, seen = new Map(), keys = new Int32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = ((y + y0 * SCALE) * sheet.w + x) * 4;
    const a = sheet.px[i + 3], v = a ? [sheet.px[i], sheet.px[i + 1], sheet.px[i + 2], a] : [0, 0, 0, 0];
    const k = ((v[0] << 24) | (v[1] << 16) | (v[2] << 8) | v[3]) | 0;
    keys[y * W + x] = k;
    const e = seen.get(k);
    if (e) e.n++; else seen.set(k, { k, v, p: [(v[0] * a) / 255, (v[1] * a) / 255, (v[2] * a) / 255, a], n: 1 });
  }
  const spread = (box) => {
    let best = [0, 0];
    for (let c = 0; c < 4; c++) {
      let lo = 255, hi = 0;
      for (const e of box) { lo = Math.min(lo, e.p[c]); hi = Math.max(hi, e.p[c]); }
      if (hi - lo > best[0]) best = [hi - lo, c];
    }
    return best;
  };
  // the clear pixels keep an entry of their own, so nothing faint is averaged into them
  const boxes = [[...seen.values()].filter((e) => e.p[3]), [...seen.values()].filter((e) => !e.p[3])].filter((b) => b.length);
  const info = boxes.map(spread);
  while (boxes.length < max) {
    let at = -1;
    for (let i = 0; i < boxes.length; i++) if (boxes[i].length > 1 && (at < 0 || info[i][0] > info[at][0])) at = i;
    if (at < 0 || info[at][0] < 2) break;
    const c = info[at][1], box = boxes[at].sort((a, b) => a.p[c] - b.p[c]);
    const total = box.reduce((n, e) => n + Math.sqrt(e.n), 0);
    let cut = 0;
    for (let sum = 0; cut < box.length - 1 && sum < total / 2; cut++) sum += Math.sqrt(box[cut].n);
    const a = box.slice(0, cut || 1), b = box.slice(cut || 1);
    boxes[at] = a; info[at] = spread(a); boxes.push(b); info.push(spread(b));
  }
  const index = new Map();
  const palette = boxes.map((box, i) => {
    const n = box.reduce((s, e) => s + e.n, 0);
    for (const e of box) index.set(e.k, i);
    const p = [0, 1, 2, 3].map((c) => box.reduce((s, e) => s + e.p[c] * e.n, 0) / n);
    return p[3] < 1 ? [0, 0, 0, 0] : [...p.slice(0, 3).map((x) => Math.min(255, Math.round((x * 255) / p[3]))), Math.round(p[3])];
  });
  return png(W, H, palette, (x, y) => index.get(keys[y * W + x]));
}

// ---- the lettering: one sheet of cells ----

const SIGN = { w: 320, h: 48 }, STICKER = { w: 240, h: 86 }, NEON = { w: 426, h: 105 }, FRAME = { w: 394, h: 80 }, NUMBER = { w: 32, h: 32 };
const CARD = { w: 404, h: 272 }, COFFEE = { w: 170, h: 52 }; // the welcome's (src/paywall.js)
const CARDS = [["CARNÉ DE SOCIO", "N.º 0001", "Nombre:", "tú", "Entrada:", "gratis", "Multas:", "ninguna", "Vence:", "nunca", "APROBADO"],
  ["MEMBERSHIP CARD", "No. 0001", "Name:", "you", "Entry:", "free", "Fines:", "none", "Expires:", "never", "APPROVED"]];
const TONES = { plain: ["#fff3d6", "#2a120a", "#c9a566"], red: ["#3a0808", "#ff6a5e", "#1c0303"], yellow: ["#ffd23c", "#2a120a", "#b98a12"], blue: ["#1f3a8a", "#cfe0ff", "#101d45"] };
const SIGNS = {
  alquiladas: ["Las más vistas", "Most watched"], doblajes: ["Doblajes que no se olvidan", "Unforgettable dubs"],
  llegadas: ["Recién llegadas en latino", "Just arrived in Latin Spanish"], terror: ["Pasillo de terror", "Horror aisle", "red"],
  ninos: ["Pasillo de los niños", "Kids aisle", "yellow"], anime: ["Pasillo de anime", "Anime aisle", "blue"],
  noventas: ["Clásicos de los 90", "90s classics"], palomitas: ["Para verla con palomitas", "With popcorn"], corea: ["Pasillo de Corea", "Korean aisle"],
  risa: ["Pasillo de la risa", "Comedy aisle", "yellow"], maraton: ["Para maratonear", "Binge-worthy"], seen: ["Las que dejaste a medias", "Pick up where you left off"],
};
const DAYS = [["LUNES", "MONDAY"], ["MARTES", "TUESDAY"], ["MIÉRCOLES", "WEDNESDAY"], ["JUEVES", "THURSDAY"], ["VIERNES", "FRIDAY"], ["SÁBADO", "SATURDAY"], ["DOMINGO", "SUNDAY"]];
const STICKERS = [...["LLEGÓ HOY", "ARRIVED TODAY", "LLEGÓ AYER", "ARRIVED YESTERDAY", "RECIÉN LLEGADA", "JUST ARRIVED", "LA MÁS VISTA", "MOST WATCHED"],
  ...DAYS.flatMap(([es, en]) => ["LLEGÓ EL " + es, "ARRIVED " + en])];
const SUB = ["VIDEOCLUB · ABIERTO 24 HORAS", "VIDEO STORE · OPEN 24 HOURS"];

function cells() {
  const out = [];
  let y = 0;
  const add = (size, max, html) => { out.push({ ...size, y, max, html }); y += size.h + 4; };
  for (const sub of SUB) add(NEON, 144, `<div style="text-align:center;padding-top:20px"><div style="font-size:46px;font-weight:800;font-style:italic;line-height:1;color:#ffe9e6;text-shadow:0 0 6px #ff4a3f,0 0 18px #ff2a20,0 0 38px #ff2a20">Latino</div><div style="font-size:12px;letter-spacing:5px;font-weight:700;color:#ffd9a0;margin-top:9px">${sub}</div></div>`);
  for (const [id, [es, en, tone = "plain"]] of Object.entries(SIGNS)) for (const text of [es, en]) {
    const [bg, fg, drop] = TONES[tone];
    add(SIGN, 12, `<div style="display:inline-block;margin-left:16px;background:${bg};color:${fg};font-weight:800;font-size:17px;padding:7px 16px;border-radius:6px;box-shadow:0 3px 0 ${drop}">${text}</div>`);
  }
  for (const text of STICKERS) add(STICKER, 8, `<div style="position:absolute;left:12px;top:16px;transform:rotate(-9deg);background:#ffd23c;color:#2a120a;font-weight:900;font-size:16px;padding:8px 14px;border-radius:6px;white-space:nowrap">${text}</div>`);
  for (let n = 1; n <= 10; n++) add(NUMBER, 12, `<div style="background:#ffd23c;color:#2a120a;font-weight:900;font-size:15px;width:32px;height:32px;border-radius:32px;text-align:center;line-height:32px">${n}</div>`);
  add(FRAME, 64, `<div style="position:absolute;left:0;top:5px;width:394px;height:70px;background:#241210;border:2px dashed #ffd9a066;border-radius:16px;padding-left:16px;display:flex;align-items:center;font-size:30px">🎲</div>`);
  for (const [title, no, k1, v1, k2, v2, k3, v3, k4, v4, stamp] of CARDS) add(CARD, 32, `<div style="position:absolute;left:32px;top:16px;width:340px;height:212px;border-radius:14px;background:#fff3d6;color:#2a120a;box-shadow:0 8px 0 #0006,0 14px 0 #0003;transform:rotate(-3deg);padding:16px 18px"><div style="display:flex;justify-content:space-between;align-items:center;border-bottom:4px solid #BA2D2A;padding-bottom:8px"><b style="font-size:18px">${title}</b><span style="font-weight:800;color:#BA2D2A">${no}</span></div><div style="display:flex;gap:14px;margin-top:14px"><svg width="78" height="94" style="background:#d9c08d;border-radius:6px"><circle cx="39" cy="47" r="27" fill="#ffc22e"/><circle cx="30" cy="40" r="4" fill="#4a2a12"/><circle cx="48" cy="40" r="4" fill="#4a2a12"/><path d="M27 55q12 11 24 0" fill="none" stroke="#4a2a12" stroke-width="4" stroke-linecap="round"/></svg><div style="font-size:14px;line-height:1.65"><b>${k1}</b> ${v1}<br><b>${k2}</b> ${v2}<br><b>${k3}</b> ${v3}<br><b>${k4}</b> ${v4}</div></div><div style="position:absolute;right:12px;bottom:12px;border:4px solid #BA2D2A;color:#BA2D2A;font-weight:900;font-size:19px;padding:2px 10px;border-radius:8px;transform:rotate(-12deg);opacity:.85">${stamp}</div></div>`);
  for (const text of ["Ko-fi", "Cafecito"]) add(COFFEE, 16, `<div style="width:170px;height:52px;border-radius:26px;background:#ffd23c;color:#2a120a;font-weight:700;font-size:16px;text-align:center;line-height:52px">☕ ${text}</div>`);
  return { list: out, height: y };
}

export function lettered({ list, height } = cells()) {
  const dir = mkdtempSync(join(tmpdir(), "vc-art-"));
  const html = `<!doctype html><meta charset="utf-8"><style>*{margin:0;box-sizing:border-box}body{font-family:"Segoe UI",Roboto,sans-serif;width:426px}</style>${
    list.map((c) => `<div style="position:absolute;left:0;top:${c.y}px;width:${c.w}px;height:${c.h}px;overflow:hidden">${c.html}</div>`).join("")}`;
  writeFileSync(join(dir, "sheet.html"), html);
  execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--default-background-color=00000000", `--force-device-scale-factor=${SCALE}`,
    `--window-size=500,${height}`, `--screenshot=${join(dir, "sheet.png")}`, pathToFileURL(join(dir, "sheet.html")).href], { stdio: "ignore" });
  const sheet = decode(readFileSync(join(dir, "sheet.png")));
  rmSync(dir, { recursive: true, force: true });
  return list.map((c) => crop(sheet, c.y, c.w, c.h, c.max));
}

// ---- the flat ones ----

const erfc = (x) => { const t = 1 / (1 + 0.5 * Math.abs(x)); const r = t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))); return x >= 0 ? r : 2 - r; };
/** A CSS shadow's strength [d] px outside its box's edge (negative inside), for a blur radius. */
const shade = (d, blur) => 0.5 * erfc(d / ((blur / 2) * Math.SQRT2));

/** An 8-bit picture of `rgba(x, y)` with alpha in steps of 4: few enough colours for a palette. */
export function drawn(w, h, rgba) {
  const palette = [], at = new Map(), px = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b, alpha] = rgba(x, y);
    const a = Math.min(255, Math.round(alpha / 4) * 4);
    const v = a ? [Math.round(r), Math.round(g), Math.round(b), a] : [0, 0, 0, 0];
    const k = v.join();
    if (!at.has(k)) { at.set(k, palette.length); palette.push(v); }
    px[y * w + x] = at.get(k);
  }
  if (palette.length > 256) throw new Error("palette " + palette.length);
  return png(w, h, palette, (x, y) => px[y * w + x]);
}

/** The wall: planks of 54 dp with a 2 dp joint, 426 x 952 dp. */
const wall = () => png(426, 952, [[0x1b, 0x0d, 0x0a, 255], [0x17, 0x0a, 0x08, 255]], (x) => (x % 56 < 54 ? 0 : 1));
/** radial-gradient(circle at 50% 12%, #ff2a2055, #0000 62%) on 426 x 420 dp, a pixel every 3 dp. */
const glow = () => {
  const far = Math.hypot(213, 420 * 0.88);
  return drawn(142, 140, (x, y) => [255, 42, 32, 0x55 * Math.max(0, 1 - Math.hypot((x + 0.5) * 3 - 213, (y + 0.5) * 3 - 50.4) / (0.62 * far))]);
};
/** A shelf: [t] dp of wood and under it its shadow (offset [off], blur [blur], alpha [alpha]) in [h] dp; uniform along x, so `cover` may crop it. */
function wood(t, h, top, off, blur, alpha) {
  const stops = [[0, top], [0.6, [0x7a, 0x45, 0x19]], [1, [0x3c, 0x1f, 0x0a]]];
  return drawn(2048, h * 2, (x, y) => {
    const dp = (y + 0.5) / 2;
    if (dp < t) {
      const f = dp / t, i = f <= 0.6 ? 0 : 1, [p, a] = stops[i], [q, b] = stops[i + 1];
      return [...[0, 1, 2].map((c) => Math.round((a[c] + ((b[c] - a[c]) * (f - p)) / (q - p)) / 3) * 3), 255];
    }
    return [0, 0, 0, alpha * shade(dp - (t + off), blur)];
  });
}
/** The distance from (x, y) to a box of w x h at (0, 0) with round corners of r (negative inside). */
const boxDist = (x, y, w, h, r) => {
  const qx = Math.abs(x - w / 2) - (w / 2 - r), qy = Math.abs(y - h / 2) - (h / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
/**
 * Over a 104 x 156 box, 112 x 156 dp: the spine's shade on its left 7 dp (linear-gradient 90deg #0009, #fff3, #0004) and the shadow
 * it throws to the right (4px 0 8px #000b).
 */
const spine = () => drawn(224, 312, (px, py) => {
  const x = (px + 0.5) / 2, y = (py + 0.5) / 2;
  if (boxDist(x, y, 104, 156, 8) > 0) return [0, 0, 0, 187 * shade(boxDist(x - 4, y, 104, 156, 8), 8)];
  if (x > 7) return [0, 0, 0, 0];
  const t = x / 7;
  return t < 0.5 ? [2 * t * 255, 2 * t * 255, 2 * t * 255, 153 - (153 - 51) * 2 * t].map((v, i) => (i < 3 ? Math.round(v / 32) * 32 : v))
    : [...Array(3).fill(Math.round(((2 - 2 * t) * 255) / 32) * 32), 51 + (68 - 51) * (2 * t - 1)].map((v) => Math.min(255, v));
});
/** The hero box's shadow (0 0 34px #000) around 204 x 306 at (34, 4), cut at the canvas's top: 272 x 344 dp. */
const boxGlow = () => drawn(136, 172, (x, y) => {
  const d = boxDist((x + 0.5) * 2 - 34, (y + 0.5) * 2 - 4, 204, 306, 8);
  // the canvas starts 4 dp over the box: the shadow above it fades out instead of ending in a line
  return [0, 0, 0, d <= 0 ? 0 : 255 * shade(d, 34) * Math.min(1, ((y + 0.5) * 2) / 40)];
});

/** The section of src/ui/art.js this script writes. */
export function art() {
  const shots = lettered();
  const take = (n) => shots.splice(0, n);
  const neon = take(2);
  const signs = Object.fromEntries(Object.keys(SIGNS).map((id) => [id, take(2)]));
  const stickers = Object.fromEntries(STICKERS.map((s) => [s, take(1)[0]]));
  const numbers = take(10);
  const [frame] = take(1);
  const card = take(2), coffee = take(2);
  const line = (name, v) => `export const ${name} = ${JSON.stringify(v)};`;
  return [MARK, line("VC_CLEAR", png(1, 1, [[0, 0, 0, 0]], () => 0)), line("VC_WALL", wall()), line("VC_GLOW", glow()),
    line("VC_WOOD16", wood(16, 32, [0xb9, 0x76, 0x3a], 10, 18, 170)), line("VC_WOOD20", wood(20, 64, [0xc9, 0x84, 0x43], 14, 24, 187)),
    line("VC_SPINE", spine()), line("VC_BOX_GLOW", boxGlow()), line("VC_NEON", neon), line("VC_SIGNS", signs), line("VC_STICKERS", stickers),
    line("VC_NUMBERS", numbers), line("VC_FRAME", frame), line("VC_CARD", card), line("VC_COFFEE", coffee), ""].join("\n");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(ART, readFileSync(ART, "utf8").split(MARK)[0] + art());
}
