// Shared by the Cine tests: cards, rows, a HomeData, a fake kino whose fetch serves a snapshot, and a node walker.
import { readFileSync } from "node:fs";
import { fakeKino } from "./fakeKino.mjs";

export const ZERO = { top: 0, bottom: 0, left: 0, right: 0 };
export const INSETS = { top: 37, bottom: 24, left: 8, right: 12 };
export const ON = ["immersive", "focusDetails"];
export const ctx = (device, caps, state = {}) => ({ device, state, ...(caps ? { caps, insets: device === "tv" ? ZERO : INSETS } : {}) });
export const range = (a, b) => Array.from({ length: b - a + 1 }, (_, n) => a + n);
export const nodes = (t, out = []) => {
  if (Array.isArray(t)) { for (const x of t) nodes(x, out); return out; }
  if (!t || typeof t !== "object") return out;
  if (typeof t.type === "string") out.push(t);
  for (const v of Object.values(t)) if (v && typeof v === "object") nodes(v, out);
  return out;
};
export const depth = (n, d = 1) => Math.max(d, ...Object.values(n).flatMap((v) => (Array.isArray(v) ? v : [v])).filter((v) => v && typeof v === "object").map((v) => (typeof v.type === "string" ? depth(v, d + 1) : depth(v, d))));

export const card = (i, o = {}) => ({ id: "c" + i, ref: (o.kind === "series" ? "s:" : "m:") + i, title: `Titulo ${i}`, kind: o.kind || "movie", year: "2020",
  poster: `https://img.test/p/${i}.jpg`, ...(o.nob ? {} : { backdrop: `https://img.test/b/${i}.jpg` }), ...(o.ids ? { ids: o.ids } : {}), ...(o.badges ? { badges: o.badges } : {}) });
export const row = (id, title, items, ref) => ({ id, title, titleEn: title, ...(ref ? { ref } : {}), items });
export const movies = (a, b) => range(a, b).map((i) => card(i));
export const series = (a, b) => range(a, b).map((i) => card(i, { kind: "series" }));

/** A HomeData: Inicio (history, Top 10, three rows), Películas and Series. */
export const full = (o = {}) => ({
  at: Date.now(), seenAt: "", genre: { c50: "Drama" }, lang: { c50: "LE" }, logo: { c50: "https://image.tmdb.org/t/p/w500/logo50.png" },
  fresh: movies(60, 63), 
  rows: [
    row("seen", "Seguir viendo", [card(30, { kind: "series" }), card(31)]),
    row("top10", "Top 10", [...movies(1, 6), ...series(7, 10)]),
    row("lm-movies", "Estrenos en latino", movies(50, 60), "latest:lamovie:movie"),
    row("lm-series", "Series en latino", series(40, 50), "latest:lamovie:tv"),
    row("g-accion-movie", "Acción", movies(70, 80), "genre:accion:movie"),
  ],
  m: { fresh: movies(60, 63), rows: [row("top10", "Top 10", movies(1, 8)), row("lm-movies", "Estrenos en latino", movies(50, 60), "latest:lamovie:movie"), row("g-drama-movie", "Drama", movies(90, 100), "genre:drama:movie")] },
  s: { fresh: series(60, 63), rows: [row("lm-series", "Series en latino", series(40, 50), "latest:lamovie:tv"), row("g-drama-tv", "Series de drama", series(90, 100), "genre:drama:tv")] },
  ...o,
});

/** The three snapshot files as the repo keeps them (`at` now), with a Top 10 row on `inicio`. */
export function snapshotFiles(at = Date.now()) {
  const out = {};
  for (const tab of ["inicio", "peliculas", "series"]) {
    const j = JSON.parse(readFileSync(new URL(`../../home/${tab}.json`, import.meta.url), "utf8"));
    out[tab] = { ...j, at };
  }
  return out;
}

/** A fake kino whose fetch serves the snapshot URLs (or fails them with `fail`). */
export function snapshotKino({ files = snapshotFiles(), fail = false, extra = {} } = {}) {
  return fakeKino({ fetch: (url) => {
    const m = /\/home\/(\w+)\.json$/.exec(url);
    if (!m || fail) return { status: 404, body: "" };
    return { body: JSON.stringify(files[m[1]]) };
  }, extra });
}
