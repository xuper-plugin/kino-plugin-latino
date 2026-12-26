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
    row("hs-latest", [hs(900)]), row("g-kids-tv", many(300, 8, "series"))] },
  peliculas: { rows: [row("g-terror-movie", many(400, 8)), row("g-comedia-movie", many(500, 8)), row("g-accion-movie", many(600, 8))] },
  series: { rows: [row("g-drama-tv", many(700, 8, "series"))] },
});
const none = async () => [];
const build = (opts = {}) => buildVideoclub({ now: NOW, snapshots: snapshots(), search: none, genrePage: none,
  hsFind: async () => null, hsLatino: async () => false, ...opts });
const hs = (n, kind = "movie", extra = {}) => item(n, kind, { id: "hs-" + n, ref: `hs:${n}:${kind === "series" ? "tv" : "movie"}:t-${n}:2026`, badges: undefined, ...extra });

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

test("HackStore titles count once their player says Latino; the verdict is kept 7 days, at most 60 checks", async () => {
  const s = snapshots();
  s.inicio.rows[0].items = [hs(901, "series"), ...many(1, 9), hs(902)];
  s.inicio.rows[3].items = [hs(900), ...Array.from({ length: 80 }, (_, i) => hs(2000 + i))];
  const asked = [];
  const hsLatino = async (it) => { asked.push(it.ref); return it.id !== "hs-902"; };
  const d = await build({ snapshots: s, hsLatino });
  assert.equal(asked.length, 60);
  assert.equal(d.shelves[0].items[0].id, "hs-901"); // the Top 10's own order
  assert.equal(d.shelves[0].items[0].langs, "L");
  assert.ok(!d.shelves[0].items.some((c) => c.id === "hs-902"));
  assert.ok(d.hero.some((h) => h.card.id === "hs-900"));
  asked.length = 0;
  await build({ snapshots: s, hsLatino, previous: d });
  assert.ok(!asked.includes("hs:901:tv:t-901:2026") && !asked.includes("hs:902:movie:t-902:2026"));
  const empty = await build({ snapshots: s, hsLatino: async () => null });
  asked.length = 0;
  await build({ now: NOW + 2 * DAY, snapshots: s, hsLatino, previous: empty }); // no links yet: asked again the next day
  assert.ok(asked.includes("hs:901:tv:t-901:2026"));
});

test("the hero takes this year's and last year's only; llegadas puts them first", async () => {
  const s = snapshots();
  s.inicio.rows[1].items.unshift(item(150, "movie", { year: "1949" }));
  s.inicio.rows[1].items.push(item(151, "movie", { year: "2025" }));
  const d = await build({ snapshots: s });
  assert.ok(d.hero.every((h) => Number(h.card.year) >= 2025));
  assert.equal(d.shelves.find((x) => x.id === "llegadas").items.at(-1).id, "lm-150");
});

test("a title with no Latin letters takes TMDB's es-MX one, or is left out", async () => {
  const s = snapshots();
  s.peliculas.rows[0].items.unshift(item(450, "movie", { title: "功夫", ids: { tmdb: 450 } }));
  const terror = async (opts) => (await build({ snapshots: s, ...opts })).shelves.find((x) => x.id === "terror").items;
  assert.ok(!(await terror()).some((c) => c.id === "lm-450"));
  const tmdb = { find: async () => null, trending: async () => [], details: async () => ({ title: "Kung Fu", popularity: 9 }) };
  assert.equal((await terror({ tmdb }))[0].title, "Kung Fu");
});

test("curated: other names and HackStore by slug; a miss is remembered only when everything was asked", async () => {
  const asked = [];
  const d = await build({
    search: async (q) => (q === "Parque Jurásico" ? [item(1001, "movie", { title: "Parque Jurásico", year: "1993" })] : []),
    hsFind: async (slug) => { asked.push(slug); return slug === "dragon-ball-z-1989" ? hs(1002, "series", { title: "Dragon Ball Z", year: "1989" }) : null; },
    hsLatino: async (it) => it.id === "hs-1002",
  });
  assert.equal(d.found["Jurassic Park|movie|1993"].id, "lm-1001");
  assert.equal(d.found["Dragon Ball Z|series|1989"].id, "hs-1002");
  assert.ok(asked.includes("the-mask-1994"));
  assert.equal(d.found["Shrek|movie|2001"], null);
});

test("240 searches the first run, then 60, 3 at a time; found and not found are remembered 7 days", async () => {
  let calls = 0, active = 0, peak = 0;
  const search = async (q) => {
    calls++; peak = Math.max(peak, ++active);
    await null;
    active--;
    return q === "Shrek" ? [item(1000, "movie", { title: "Shrek", year: "2001" })] : [];
  };
  const first = await build({ search });
  assert.ok(calls <= 240 && calls > 60);
  assert.equal(peak, 3);
  assert.equal(first.found["Shrek|movie|2001"].ref, "lm:1000:movie:t-1000:2026");
  assert.equal(first.found["Titanic|movie|1997"], null);
  const asked = [];
  let slugs = 0;
  await build({ previous: first, search: async (q) => { asked.push(q); return []; }, hsFind: async () => { slugs++; return null; } });
  assert.ok(asked.length + slugs <= 60);
  assert.ok(!asked.includes("Shrek") && !asked.includes("Titanic"));
  const later = [];
  await build({ now: NOW + 8 * DAY, previous: first, search: async (q) => { later.push(q); return []; } });
  assert.ok(later.includes("Titanic"));
});

test("a site that fails twice is left alone and nothing is remembered as missing", async () => {
  let calls = 0;
  const d = await build({ search: async () => { calls++; throw new Error("down"); } });
  assert.ok(calls <= 3, String(calls));
  assert.deepEqual(d.found, {});
});

test("curated lists hold about 30 to 40 titles each", () => {
  for (const [id, list] of Object.entries(CURATED)) assert.ok(list.length >= 30 && list.every((e) => e.title && e.year >= 1940 && e.kind), id);
});

test("alquiladas: TMDB's trending in its order, then the Top 10's from 2015 on, then older", async () => {
  const s = snapshots();
  s.inicio.rows[0].items = [item(1, "movie", { year: "1990" }), ...many(2, 9)];
  assert.equal((await build({ snapshots: s })).shelves[0].items.at(-1).id, "lm-1");
  const trending = [{ title: "Hot", year: 2026, kind: "movie", tmdb: 77 }, { title: "Gone", year: 2026, kind: "movie", tmdb: 78 }];
  const tmdb = { find: async () => null, trending: async () => trending, details: async () => null };
  const d = await build({ snapshots: s, tmdb, search: async (q) => (q === "Hot" ? [item(1500, "movie", { title: "Hot" })] : []) });
  assert.deepEqual(d.shelves[0].items.slice(0, 2).map((c) => c.id), ["lm-1500", "lm-2"]);
  assert.equal(d.shelves[0].items.length, 10);
});

test("a genre shelf: 3 new ones, then the curated, then the rest from 1985 on", async () => {
  const s = snapshots();
  s.peliculas.rows[0].items = [item(399, "movie", { year: "1950" }), ...many(400, 10), item(420, "movie", { year: "1990" })];
  const d = await build({ snapshots: s, search: async (q) => (q === "Annabelle" ? [item(1600, "movie", { title: "Annabelle", year: "2014" })] : []) });
  const ids = d.shelves.find((x) => x.id === "terror").items.map((c) => c.id);
  assert.equal(ids[3], "lm-1600");
  assert.ok(ids.includes("lm-420") && !ids.includes("lm-399"));
});

test("trending skips news, talk, reality and soaps; a title takes TMDB's accents", async () => {
  const results = [{ id: 1, media_type: "tv", name: "A", first_air_date: "2026-01-01", genre_ids: [18] }, { id: 2, media_type: "tv", name: "B", first_air_date: "2026-01-01", genre_ids: [10764] }, { id: 3, media_type: "person" }];
  const t = await makeTmdb({ key: "K", fetchFn: async () => ({ ok: true, json: async () => ({ results }) }) }).trending();
  assert.deepEqual([...new Set(t.map((e) => e.tmdb))], [1]);
  const s = snapshots();
  s.inicio.rows[1].items = many(100, 8).map((i, n) => ({ ...i, title: "Resurreccion " + n, ids: { tmdb: 100 + n } }));
  const d = await build({ snapshots: s, tmdb: { find: async () => null, trending: async () => [], details: async (id) => (id >= 100 && id < 108 ? { title: "Resurrección " + (id - 100) } : null) } });
  assert.ok(d.hero.some((h) => h.card.title.startsWith("Resurrección")));
});

test("with TMDB: es-MX posters, w780 and w1280 in the hero; the key never reaches a log", async () => {
  const tmdb = { find: async () => null, trending: async () => [], details: async () => ({ popularity: 1, poster: "/p.jpg", backdrop: "/b.jpg", language: "ja" }) };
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

test("the hero also takes this year's most watched, under their own sticker", async () => {
  const e = { title: "La Odisea", year: 2026, tmdb: 77, kind: "movie" };
  const d = await build({ tmdb: { find: async () => null, trending: async () => [e], details: async () => ({ popularity: 1 }) },
    search: async (q) => (q === "La Odisea" ? [item(1700, "movie", { title: "La Odisea", year: "2026", ids: { tmdb: 77 } })] : []) });
  const h = d.hero.find((x) => x.card.id === "lm-1700");
  assert.equal(h && h.sticker, "LA MÁS VISTA");
  assert.equal(h.stickerEn, "MOST WATCHED");
});
