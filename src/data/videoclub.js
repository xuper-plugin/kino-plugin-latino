// "El videoclub del barrio" (Inicio on the phone and the TV): home/videoclub.json on the repo's main branch, read like the other snapshots, kept in
// memory and as a trimmed copy in kino.storage. Shape: { v:1, at, hero:[{ card, sticker, stickerEn }],
// shelves:[{ id, title, titleEn, tone?, numbered?, items:[card] }] }; card: { id, ref, title, kind, year?, poster, genre? }.
import { snapshotUrl, SNAPSHOT_TIMEOUT_MS } from "../std/index.js";
import { within } from "../util/time.js";

const REPO = "xuper-plugin/kino-plugin-latino";
const KEY = "vc1";
const AT_KEY = "vc1At";
const STALE_MS = 3 * 60 * 60 * 1000;
const MIN_HERO = 4, MAX_HERO = 6, MIN_SHELF = 6, MAX_SHELF = 16, MIN_SHELVES = 5, MAX_SHELVES = 12;
/** The kept copy's size limit in characters: kino.storage holds 256 KB for the whole plugin. */
const MAX_COPY = 64000;
let mem = null;

const getKino = () => globalThis.kino;
const str = (v) => (typeof v === "string" && v ? v : "");
const list = (v) => (Array.isArray(v) ? v : []);

/** Only what the screen draws; null when it cannot be drawn or opened. */
function card(c) {
  if (!c || !str(c.id) || !str(c.ref) || !str(c.title) || !/^https:\/\//.test(str(c.poster)) || (c.kind !== "movie" && c.kind !== "series")) return null;
  const year = /^\d{4}$/.test(String(c.year)) ? String(c.year) : "";
  return { id: c.id, ref: c.ref, title: c.title, kind: c.kind, poster: c.poster, ...(year ? { year } : {}), ...(str(c.genre) ? { genre: c.genre } : {}) };
}

/** The file's content with the thresholds applied; null when it is not this file or it is too thin. */
export function cleanVideoclub(d) {
  if (!d || d.v !== 1) return null;
  const hero = list(d.hero).map((h) => {
    const c = card(h && h.card);
    return c && { card: c, sticker: str(h.sticker), stickerEn: str(h.stickerEn) || str(h.sticker) };
  }).filter(Boolean).slice(0, MAX_HERO);
  const shelves = list(d.shelves).map((s) => (s && /^[A-Za-z0-9_-]{1,40}$/.test(s.id) && str(s.title)
    ? { id: s.id, title: s.title, titleEn: str(s.titleEn) || s.title, ...(str(s.tone) ? { tone: s.tone } : {}), ...(s.numbered === true ? { numbered: true } : {}),
      items: list(s.items).map(card).filter(Boolean).slice(0, MAX_SHELF) } : null))
    .filter((s) => s && s.items.length >= MIN_SHELF).slice(0, MAX_SHELVES);
  if (hero.length < MIN_HERO || shelves.length < MIN_SHELVES) return null;
  return { v: 1, at: Number(d.at) || 0, hero, shelves };
}

/** What is kept (memory, else the stored copy), no network (for the pure view). */
export function readVideoclub() {
  if (mem) return mem;
  try { const t = getKino().storage.get(KEY); if (t) mem = cleanVideoclub(JSON.parse(t)); } catch { /* no copy, or a broken one */ }
  return mem;
}

/** Whether the file should be asked for: never downloaded, or more than 3 h ago. */
export function videoclubStale(now = Date.now()) {
  try { const at = Number(getKino().storage.get(AT_KEY)) || 0; return now - at > STALE_MS || at > now; } catch { return false; }
}

/** The copy to store: fewer titles per shelf until it fits. */
function copyOf(d) {
  let text = "";
  for (const n of [MAX_SHELF, 12, 8, MIN_SHELF]) {
    text = JSON.stringify({ ...d, shelves: d.shelves.map((s) => ({ ...s, items: s.items.slice(0, n) })) });
    if (text.length <= MAX_COPY) return text;
  }
  return "";
}

/** Downloads the file and keeps it; on any failure what was kept stays. Never throws. */
export async function ensureVideoclub(budgetMs = SNAPSHOT_TIMEOUT_MS) {
  const kino = getKino();
  try {
    const ms = Math.min(SNAPSHOT_TIMEOUT_MS, budgetMs);
    const run = async () => { const r = await kino.fetch(snapshotUrl(REPO, "videoclub"), { timeoutMs: ms }); return r && r.ok ? cleanVideoclub(JSON.parse(await r.text())) : null; };
    // `within` also covers a fetch that ignores its timeout
    const o = await within(kino, run(), ms, null);
    if (o.e) throw o.e;
    const d = o.late ? null : o.v;
    if (d) {
      mem = d;
      const text = copyOf(d);
      if (text) kino.storage.set(KEY, text);
      kino.storage.set(AT_KEY, String(Date.now()));
    }
  } catch (e) { try { kino.log("[latino]", "videoclub failed", (e && (e.code || e.message)) || "error"); } catch { /* no log */ } }
  return readVideoclub();
}

/** Forgets the copy in memory (tests). */
export const clearVideoclub = () => { mem = null; };
