// What the Cine home draws, built from Latino's home snapshot (home/{inicio,peliculas,series}.json on the repo's main branch, read like
// the standard screen reads them, with the live section page as the fallback). The screen is a pure view, so the data is loaded by an
// event (loadHome), kept in memory and as a copy in kino.storage, and read back synchronously (readHome).
//
// HomeData: { at, seenAt, partial?, rows, fresh, m: { rows, fresh }, s: { rows, fresh }, genre, lang, logo }
//   rows / fresh   Inicio's rows (Seguir viendo first when there is history) and its first titles with a backdrop (the hero's fallback)
//   m / s          the same for Películas and Series
//   genre / lang / logo   by card id: the first genre's name, the languages as letters L (Latino) / E (Castellano) / S (Subtitulado),
//                  the title's logo picture (all from the snapshot: the screen asks the network for nothing)
// A row is { id, title, titleEn?, ref?, items }; the snapshot's `top10` row stays a row of its own (the Top 10 and the hero read it).
import { snapshotUrl, snapshotRows, SNAPSHOT_TIMEOUT_MS } from "../std/index.js";
import { recentOf } from "../std/model.js";
import { sectionPage } from "../catalog.js";
import { readSettings } from "../settings.js";
import { within } from "../util/time.js";
import { readVideoclub } from "./videoclub.js";

const getKino = () => globalThis.kino;
const REPO = "xuper-plugin/kino-plugin-latino";
const KEY = "ui1:home";
const SEEN_KEY = "recent1"; // the standard screen's "played" list (resolve notes it); the history is read from it
const MAX_AGE_MS = 3 * 60 * 60 * 1000; // the snapshot is rewritten every 6 h: a copy older than this is read again
const TABS = [["inicio", "home"], ["peliculas", "m"], ["series", "s"]]; // snapshot tab, HomeData part
const ROWS_MAX = 10; // rows of a tab besides the Top 10 (a TV card is a node: the tree stays well under Kino's 600)
const ITEMS_MAX = 12; // titles of a row
const FRESH_MAX = 8;
const KEEP_TTL_MS = 7 * 24 * 3600 * 1000;
// limits.loadMs: one budget for the whole load: Kino cuts an event at 20 s, and a cut load would never reach the Retry banner
const LIVE_MIN_MS = 3000; // the live section page is not tried with less than this left
/** The kept copy's size limit in UTF-8 BYTES (kino.storage holds 256 KB for the whole plugin; cards are kept once, by id). */
export const limits = { maxBytes: 90000, loadMs: 17000 };
// the standard screen's tab copies (src/std/index.js: SNAP_PREFIX + tab, TAB_KEY): this screen no longer reads them, so they go
const OLD_STD_KEYS = ["browse1:inicio", "browse1:peliculas", "browse1:series", "browseTab"];

let memo = /** @type {any} */ (null);

const https = (u) => typeof u === "string" && /^https:\/\//.test(u);
const LANG = { Latino: "L", Castellano: "E", Subtitulado: "S", Subtitulada: "S" };

/** The played list's keys (newest first), as a string: it changes when something is played. */
function seenKeys() {
  try { const a = JSON.parse(getKino().storage.get(SEEN_KEY) || "[]"); return Array.isArray(a) ? a.filter((k) => typeof k === "string") : []; } catch { return []; }
}
const seenKey = () => seenKeys().join("|");

/** A snapshot item as the card Kino draws (and what the Top 10 / the trailer need: `ids`); null when it lacks the basics. */
function cardOf(it) {
  if (!it || !it.id || !it.ref || !it.title || (it.kind !== "movie" && it.kind !== "series")) return null;
  const c = { id: String(it.id), ref: String(it.ref), title: String(it.title), kind: it.kind };
  if (https(it.poster)) c.poster = it.poster;
  if (https(it.backdrop)) c.backdrop = it.backdrop;
  if (Array.isArray(it.badges) && it.badges.length) c.badges = it.badges.slice(0, 3);
  if (it.rating !== undefined) c.rating = it.rating;
  if (it.year !== undefined) c.year = it.year;
  if (it.ids && (it.ids.tmdb || it.ids.imdb)) c.ids = { ...(it.ids.tmdb ? { tmdb: it.ids.tmdb } : {}), ...(it.ids.imdb ? { imdb: it.ids.imdb } : {}) };
  if (it.adult === true) c.adult = true; // Kino shows it only while the 18+ code is unlocked
  return c;
}

/** A tab's snapshot rows trimmed to what the screen draws: `{ rows, fresh }`, and the genre / language / logo maps filled in. */
function slim(rows, maps) {
  const out = [];
  const keep = rows.filter((r) => r && !r.hidden && Array.isArray(r.items));
  for (const r of [...keep.filter((x) => x.id === "top10"), ...keep.filter((x) => x.id !== "top10").slice(0, ROWS_MAX)]) {
    const items = r.items.slice(0, ITEMS_MAX).map((it) => {
      const c = cardOf(it);
      if (!c) return null;
      const g = Array.isArray(it.genres) && typeof it.genres[0] === "string" ? it.genres[0] : "";
      if (g) maps.genre[c.id] = g;
      const l = [...new Set((c.badges || []).map((b) => LANG[b]).filter(Boolean))].join("");
      if (l) maps.lang[c.id] = l;
      if (https(it.logo)) maps.logo[c.id] = it.logo;
      return c;
    }).filter(Boolean);
    if (items.length) out.push({ id: String(r.id), title: String(r.title || ""), ...(r.titleEn ? { titleEn: String(r.titleEn) } : {}), ...(r.ref ? { ref: String(r.ref) } : {}), items });
  }
  return { rows: out, fresh: freshOf(out) };
}

/** The first titles with a backdrop of [rows] (the hero's fallback). */
function freshOf(rows) {
  const seen = new Set();
  const fresh = [];
  for (const c of rows.flatMap((r) => r.items)) if (c.backdrop && !seen.has(c.id) && fresh.length < FRESH_MAX) { seen.add(c.id); fresh.push(c); }
  return fresh;
}

/** The history's row (the titles played, newest first, that are on the screens), or []. */
function seenRows(d) {
  const rails = [...d.rows, ...d.m.rows, ...d.s.rows].filter((r) => r.id !== "seen" && r.id !== "top10");
  // a title played from a videoclub shelf is in the history too
  const items = recentOf(seenKeys(), [{ rails: [...rails, ...((readVideoclub() || {}).shelves || [])] }]);
  return items.length ? [{ id: "seen", title: "Seguir viendo", titleEn: "Continue watching", items }] : [];
}
const withSeen = (d) => { const home = d.rows.filter((r) => r.id !== "seen"); const x = { ...d, rows: home, seenAt: seenKey() }; return { ...x, rows: [...seenRows(x), ...home] }; };

/** The home data in memory, else the kept copy, else null. Synchronous: the screen calls it. */
export function readHome() {
  if (memo) return memo;
  try {
    const t = getKino().storage.get(KEY);
    const d = t ? unpack(JSON.parse(t)) : null;
    if (d) memo = d;
  } catch { /* no copy */ }
  return memo;
}

/** The kept form: the cards once, by id, and each row as a list of ids; no history row, no `fresh` (both are rebuilt on read). */
function pack(data, cut = 0) {
  const c = {};
  const rows = (l) => l.filter((r, i) => r.id !== "seen" && (!cut || r.id === "top10" || i < cut)).map(({ items, ...rest }) => {
    for (const x of items) c[x.id] = x;
    return { ...rest, ids: items.map((x) => x.id) };
  });
  const home = rows(data.rows), m = rows(data.m.rows), s = rows(data.s.rows);
  return { at: data.at, ...(cut ? { partial: true } : {}), genre: data.genre, lang: data.lang, logo: data.logo, c, home, m, s };
}

function unpack(o) {
  if (!o || !o.c || !Array.isArray(o.home) || !Array.isArray(o.m) || !Array.isArray(o.s)) return null;
  const rows = (l) => l.map(({ ids, ...rest }) => ({ ...rest, items: ids.map((i) => o.c[i]).filter(Boolean) })).filter((r) => r.items.length);
  const home = rows(o.home), m = rows(o.m), s = rows(o.s);
  return withSeen({ at: Number(o.at), seenAt: "", ...(o.partial ? { partial: true } : {}), rows: home, fresh: freshOf(home), m: { rows: m, fresh: freshOf(m) }, s: { rows: s, fresh: freshOf(s) }, genre: o.genre || {}, lang: o.lang || {}, logo: o.logo || {} });
}

const utf8 = (t) => { let n = t.length; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); if (c > 0x7ff) n += 2; else if (c > 0x7f) n += 1; } return n; };

/** The data has to be read again: none yet, a trimmed copy, one older than MAX_AGE_MS, or the history changed since. */
export function homeStale() {
  const d = readHome();
  return !d || d.partial === true || Date.now() - Number(d.at) > MAX_AGE_MS || d.seenAt !== seenKey();
}

/** [tab]'s rows from the repository's snapshot, or null. */
async function fromSnapshot(kino, tab, left) {
  if (left < 500) return null;
  const ms = Math.min(SNAPSHOT_TIMEOUT_MS, left);
  const run = async () => { const r = await kino.fetch(snapshotUrl(REPO, tab), { timeoutMs: ms }); return r && r.ok ? snapshotRows(await r.text(), tab) : null; };
  // `within` also covers a fetch that ignores its timeout
  const o = await within(kino, run(), ms, null);
  return o.e || o.late ? null : o.v;
}

/**
 * Reads the three tabs (the snapshot, else the live section page for a tab that has nothing kept), builds the data, keeps it and
 * returns it. Only the history moved (or the data is young): the kept rows are used as they are, no network. With no tab at all
 * and nothing kept it throws (the screen's Retry banner).
 */
export async function loadHome({ force = false } = {}) {
  const kino = getKino();
  const old = readHome();
  if (old && !force && old.partial !== true && Date.now() - Number(old.at) < MAX_AGE_MS) { const d = withSeen(old); keep(d); return d; }
  const partOf = (key) => (!old ? null : key === "home" ? { rows: old.rows.filter((r) => r.id !== "seen"), fresh: old.fresh } : old[key]);
  const until = Date.now() + limits.loadMs;
  const got = await Promise.all(TABS.map(([tab]) => fromSnapshot(kino, tab, until - Date.now())));
  for (let i = 0; i < TABS.length; i++) {
    const left = until - Date.now();
    if (got[i] || partOf(TABS[i][1]) || left < LIVE_MIN_MS) continue;
    try {
      const o = await within(kino, sectionPage(kino, readSettings(kino), TABS[i][0], { untilMs: until }), left, null);
      const page = o.e || o.late ? null : o.v;
      got[i] = page && page.rows && page.rows.length ? page.rows : null;
    } catch (e) { try { kino.log("[latino]", "home live", (e && e.code) || "error"); } catch { /* no log */ } }
  }
  if (!got.some(Boolean) && !old) throw kino.error("unavailable", "home: no snapshot and no live rows");
  const maps = { genre: {}, lang: {}, logo: {} };
  const parts = {};
  TABS.forEach(([, key], i) => { parts[key] = got[i] ? slim(got[i], maps) : partOf(key) || { rows: [], fresh: [] }; });
  const ids = new Set([...parts.home.rows, ...parts.m.rows, ...parts.s.rows].flatMap((r) => r.items.map((c) => c.id)));
  const merged = (k) => Object.fromEntries(Object.entries({ ...(old ? old[k] : {}), ...maps[k] }).filter(([id]) => ids.has(id)));
  const data = withSeen({ at: Date.now(), seenAt: "", rows: parts.home.rows, fresh: parts.home.fresh, m: parts.m, s: parts.s, genre: merged("genre"), lang: merged("lang"), logo: merged("logo") });
  keep(data);
  return data;
}

/** [data] in memory and as the kept copy (kept with a TTL, cut to fewer rows and marked `partial` when it is over the limit). */
function keep(data) {
  memo = data;
  const kino = getKino();
  try {
    let text = JSON.stringify(pack(data));
    for (const n of [6, 4]) {
      if (utf8(text) <= limits.maxBytes) break;
      text = JSON.stringify(pack(data, n));
    }
    if (utf8(text) <= limits.maxBytes) {
      for (const k of OLD_STD_KEYS) kino.storage.remove(k);
      kino.storage.set(KEY, text, { ttlMs: KEEP_TTL_MS });
    }
  } catch { /* no storage: the copy in memory is all there is */ }
}

/**
 * `{ imdb?, tmdb? }` of the title [ref] names, from the home data kept on this device (no network); null when it is not there or has no ids.
 * A card matches by its own ref; an `m:<tmdb>` / `s:<tmdb>` ref also matches the card of that kind with that TMDB id.
 */
export function localIds(ref) {
  const d = readHome();
  const r = String(ref || "");
  if (!d || !r) return null;
  const t = /^([ms]):(\d{1,10})$/.exec(r);
  const kind = t ? (t[1] === "m" ? "movie" : "series") : null;
  for (const row of [...d.rows, ...d.m.rows, ...d.s.rows]) {
    for (const c of row.items) {
      const ids = c.ids;
      if (!ids || !(ids.imdb || ids.tmdb)) continue;
      if (c.ref === r || (t && c.kind === kind && Number(ids.tmdb) === Number(t[2]))) return { ...(ids.imdb ? { imdb: ids.imdb } : {}), ...(ids.tmdb ? { tmdb: Number(ids.tmdb) } : {}) };
    }
  }
  return null;
}

/** Forgets what is in memory (tests start from a clean sandbox). */
export function resetHome() { memo = null; }
