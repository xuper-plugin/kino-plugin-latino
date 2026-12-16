import { test } from "node:test";
import assert from "node:assert/strict";
import { makeDetails, enrichRows } from "../scripts/snapshot-enrich.mjs";

const typeOf = (c) => (c.kind === "series" ? "series" : "movie");
const card = (n, kind = "movie", tmdb = n) => ({ id: "c" + n, ref: "r" + n, title: "T" + n, kind, ...(tmdb ? { ids: { tmdb } } : {}) });
// fake TMDB: popularity = id, imdb tt + id (7 digits), logos per id table
function fakeFetch(logos = {}) {
  const calls = [];
  const f = async (url) => {
    calls.push(String(url));
    const m = /\/3\/(movie|tv)\/(\d+)\?/.exec(url);
    const id = Number(m[2]);
    return { ok: true, json: async () => ({ popularity: id, external_ids: { imdb_id: "tt" + String(id).padStart(7, "0") }, images: { logos: logos[id] || [] } }) };
  };
  f.calls = calls;
  return f;
}
const run = (rows, tabId, fetchFn) => enrichRows(rows, { details: makeDetails({ key: "K", fetchFn }), tabId, typeOf });

test("adds imdb from external_ids", async () => {
  const rows = await run([{ id: "a", title: "A", items: [card(5)] }], "inicio", fakeFetch());
  const it = rows.find((r) => r.id === "a").items[0];
  assert.equal(it.ids.imdb, "tt0000005");
  assert.equal(it.ids.tmdb, 5);
  assert.equal(it.ref, "r5");
});

test("adds logo (es, then en, then null)", async () => {
  const L = (l, p) => ({ iso_639_1: l, file_path: p });
  const f = fakeFetch({ 1: [L("en", "/en.png"), L("es", "/es.png"), L(null, "/n.png")], 2: [L(null, "/n.png"), L("en", "/en.png")], 3: [L(null, "/n.png")], 4: [L("fr", "/fr.png")] });
  const rows = await run([{ id: "a", title: "A", items: [1, 2, 3, 4].map((n) => card(n)) }], "inicio", f);
  const by = Object.fromEntries(rows.find((r) => r.id === "a").items.map((c) => [c.ids.tmdb, c.logo]));
  assert.equal(by[1], "https://image.tmdb.org/t/p/w500/es.png");
  assert.equal(by[2], "https://image.tmdb.org/t/p/w500/en.png");
  assert.equal(by[3], "https://image.tmdb.org/t/p/w500/n.png");
  assert.equal(by[4], undefined);
});

test("top10 first, <=10, sorted by popularity, only titles already in the tab", async () => {
  const items = Array.from({ length: 14 }, (_, i) => card(i + 1));
  const rows = await run([{ id: "a", title: "A", items: items.slice(0, 8) }, { id: "b", title: "B", items: [...items.slice(6), card(3)] }], "inicio", fakeFetch());
  assert.equal(rows[0].id, "top10");
  assert.equal(rows[0].title, "Top 10");
  assert.deepEqual(rows[0].items.map((c) => c.ids.tmdb), [14, 13, 12, 11, 10, 9, 8, 7, 6, 5]); // no duplicates by ref
  const inTab = new Set(rows.slice(1).flatMap((r) => r.items.map((c) => c.ref)));
  assert.ok(rows[0].items.every((c) => inTab.has(c.ref)));
});

test("top10 lists one film once even under two refs (same tmdb id)", async () => {
  const dup = { ...card(7), id: "hs7", ref: "hs:7" };
  const rows = await run([{ id: "a", title: "A", items: [card(7), dup, card(3)] }], "inicio", fakeFetch());
  assert.deepEqual(rows[0].items.map((c) => c.ids.tmdb), [7, 3]);
});

test("top10 by tab: peliculas only movies, series only series", async () => {
  const mk = () => [{ id: "a", title: "A", items: [card(1), card(2, "series", 2), card(3), card(4, "series", 4)] }];
  const p = await run(mk(), "peliculas", fakeFetch());
  assert.deepEqual(p[0].items.map((c) => c.kind), ["movie", "movie"]);
  const s = await run(mk(), "series", fakeFetch());
  assert.deepEqual(s[0].items.map((c) => c.kind), ["series", "series"]);
  const i = await run(mk(), "inicio", fakeFetch());
  assert.equal(i[0].items.length, 4);
});

test("items without tmdb untouched", async () => {
  const bare = card(9, "movie", 0);
  const rows = await run([{ id: "a", title: "A", items: [bare, card(2)] }], "inicio", fakeFetch());
  assert.deepEqual(rows.find((r) => r.id === "a").items[0], bare);
  assert.ok(!rows[0].items.some((c) => c.id === bare.id));
});

test("failed TMDB call leaves the card as is", async () => {
  const rows = await run([{ id: "a", title: "A", items: [card(2)] }], "inicio", async () => { throw new Error("boom K"); });
  assert.deepEqual(rows, [{ id: "a", title: "A", items: [card(2)] }]);
});

test("no key -> files as today (no imdb/logo/top10)", async () => {
  // The script itself scrapes the live site, so the guard is checked in its source: enrichment only runs with a key.
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../scripts/home-snapshot.mjs", import.meta.url), "utf8");
  assert.match(src, /if \(tmdb\) rows = await enrichRows\(/);
});
