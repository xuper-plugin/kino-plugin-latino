import { test } from "node:test";
import assert from "node:assert/strict";
import { buildVideoclub, cardOf, isSame, stickerOf, dayOf, makeTmdb, CURATED } from "../scripts/videoclub.mjs";

const NOW = Date.parse("2026-12-26T15:00:00Z"); // Saturday in Bogotá
const DAY = 24 * 3600 * 1000;
const item = (n, kind = "movie", extra = {}) => ({ id: "lm-" + n, ref: `lm:${n}:${kind === "series" ? "tv" : "movie"}:t-${n}:2026`, title: "T" + n, kind,
  year: "2026", poster: `https://x.test/${n}.webp`, badges: ["Latino", "1080p"], genres: ["Drama"], ...extra });
const many = (from, n, kind) => Array.from({ length: n }, (_, i) => item(from + i, kind));
const row = (id, items) => ({ id, title: id, items });
const snapshots = () => ({
  inicio: { rows: [row("top10", many(1, 10)), row("lm-movies", many(100, 8)), row("lm-series", many(200, 8, "series")),
    row("hs-latest", [item(900, "movie", { badges: undefined })]), row("g-kids-tv", many(300, 8, "series"))] },
  peliculas: { rows: [row("g-terror-movie", many(400, 8)), row("g-comedia-movie", many(500, 8)), row("g-accion-movie", many(600, 8))] },
  series: { rows: [row("g-drama-tv", many(700, 8, "series"))] },
});
const none = async () => [];
const build = (opts = {}) => buildVideoclub({ now: NOW, snapshots: snapshots(), search: none, genrePage: none, ...opts });

test("writes the hero and the shelves in order, only Latino cards with an https poster", async () => {
  const d = await build();
  assert.equal(d.v, 1);
  assert.equal(d.hero.length, 6);
  assert.ok(d.hero.some((h) => h.card.kind === "series"));
  assert.ok(d.hero.filter((h) => h.card.kind === "movie").length >= 2);
  assert.deepEqual(d.shelves.map((s) => s.id), ["alquiladas", "llegadas", "terror", "ninos", "palomitas", "risa", "maraton"]);
  assert.equal(d.shelves[0].numbered, true);
  assert.equal(d.shelves[2].tone, "red");
  const heroRefs = new Set(d.hero.map((h) => h.card.ref));
  assert.ok(d.shelves[1].items.every((c) => !heroRefs.has(c.ref)));
  assert.deepEqual(d.shelves[2].items[0], { id: "lm-400", ref: "lm:400:movie:t-400:2026", title: "T400", kind: "movie", year: "2026",
    poster: "https://x.test/400.webp", langs: "L", genre: "Drama" });
  assert.equal(cardOf(item(1, "movie", { badges: ["Castellano"] })), null);
  assert.equal(cardOf(item(1, "movie", { poster: "http://x.test/a.jpg" })), null);
});

test("too little: nothing to write", async () => {
  assert.equal(await build({ snapshots: { inicio: { rows: [row("lm-movies", many(1, 3))] } } }), null);
});

test("days are Bogotá's, the first run dates nothing, later arrivals are dated and kept", async () => {
  assert.equal(dayOf(Date.parse("2026-12-26T04:59:00Z")), "2026-12-25");
  assert.equal(stickerOf("2026-12-22", "2026-12-26").sticker, "LLEGÓ EL MARTES");
  assert.equal(stickerOf("2026-12-22", "2026-12-26").stickerEn, "ARRIVED TUESDAY");
  assert.equal(stickerOf("2026-12-19", "2026-12-26").sticker, "RECIÉN LLEGADA");
  const first = await build();
  assert.ok(first.hero.every((h) => h.sticker === "RECIÉN LLEGADA"));
  const more = snapshots();
  more.inicio.rows[1].items.push(item(150));
  const next = await build({ now: NOW + DAY, previous: first, snapshots: more });
  assert.deepEqual(next.hero.map((h) => [h.card.id, h.sticker])[0], ["lm-150", "LLEGÓ HOY"]);
  assert.equal(next.days["lm-100"], "2026-12-26");
  assert.equal((await build({ now: NOW + 2 * DAY, previous: next, snapshots: more })).hero[0].sticker, "LLEGÓ AYER");
  const gone = await build({ now: NOW + 40 * DAY, previous: next });
  assert.equal(gone.days["lm-150"], undefined);
});

test("a hit counts only when it is the same title", () => {
  const e = { title: "Matrix", original: "The Matrix", year: 1999, kind: "movie" };
  assert.ok(isSame(e, { title: "MATRIX", kind: "movie", year: "2000" }));
  assert.ok(isSame(e, { title: "La matriz", originalTitle: "The Matrix", kind: "movie", year: "1999" }));
  assert.ok(!isSame(e, { title: "Matrix Recargado", kind: "movie", year: "1999" }));
  assert.ok(!isSame(e, { title: "Matrix", kind: "series", year: "1999" }));
  assert.ok(!isSame(e, { title: "Matrix", kind: "movie", year: "2003" }));
  assert.ok(!isSame(e, { title: "Matrix", kind: "movie" }));
  assert.ok(!isSame({ ...e, tmdb: 603 }, { title: "Matrix", kind: "movie", year: "1999", ids: { tmdb: 1 } }));
});

test("at most 40 searches, 3 at a time; found and not found are remembered 7 days", async () => {
  let calls = 0, active = 0, peak = 0;
  const search = async (q) => {
    calls++; peak = Math.max(peak, ++active);
    await null;
    active--;
    return q === "Shrek" ? [item(1000, "movie", { title: "Shrek", year: "2001" })] : [];
  };
  const first = await build({ search });
  assert.equal(calls, 40);
  assert.equal(peak, 3);
  assert.equal(first.found["Shrek|movie|2001"].ref, "lm:1000:movie:t-1000:2026");
  assert.equal(first.found["Titanic|movie|1997"], null);
  calls = 0;
  const asked = [];
  await build({ previous: first, search: async (q) => { asked.push(q); return []; } });
  assert.ok(!asked.includes("Shrek") && !asked.includes("Titanic"));
  const later = [];
  await build({ now: NOW + 8 * DAY, previous: first, search: async (q) => { later.push(q); return []; } });
  assert.ok(later.includes("Titanic"));
});

test("a site that fails twice is left alone and nothing is remembered as missing", async () => {
  let calls = 0;
  const d = await build({ search: async () => { calls++; throw new Error("down"); } });
  assert.ok(calls <= 3);
  assert.deepEqual(d.found, {});
});

test("curated lists hold about 40 titles each", () => {
  for (const [id, list] of Object.entries(CURATED)) assert.ok(list.length >= 38 && list.every((e) => e.title && e.year > 1970 && e.kind), id);
});

test("with TMDB: es-MX posters, w780 and w1280 in the hero; the key never reaches a log", async () => {
  const tmdb = { find: async () => null, details: async () => ({ popularity: 1, poster: "/p.jpg", backdrop: "/b.jpg", language: "ja" }) };
  const s = snapshots();
  for (const r of Object.values(s).flatMap((x) => x.rows)) r.items = r.items.map((i) => ({ ...i, ids: { tmdb: Number(i.id.slice(3)) } }));
  const d = await build({ tmdb, snapshots: s });
  assert.equal(d.hero[0].card.poster, "https://image.tmdb.org/t/p/w780/p.jpg");
  assert.equal(d.hero[0].card.backdrop, "https://image.tmdb.org/t/p/w1280/b.jpg");
  assert.equal(d.shelves[0].items[0].poster, "https://image.tmdb.org/t/p/w342/p.jpg");
  const lines = [];
  await makeTmdb({ key: "SECRET", log: (m) => lines.push(m), fetchFn: async (url) => { throw new Error("boom " + url); } }).details(1, "movie");
  assert.ok(lines.length === 1 && !lines[0].includes("SECRET"));
});
