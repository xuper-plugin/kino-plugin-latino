// trailer(ref): the title's trailer from API KIMDb (door "imdb"); every failure is null.
import { test } from "node:test";
import assert from "node:assert/strict";
import { trailer } from "../src/plugin.js";
import { resetHome } from "../src/data/home.js";

const SRC = [{ url: "https://imdb-video.media-imdb.com/a.m3u8", mime: "application/x-mpegURL", height: 1080 }];
const OK = { sources: SRC, expiresInSeconds: 600, thumbnail: "https://m.media-amazon.com/t.jpg", name: "Matrix: Trailer", subtitles: [{ url: "x" }] };
const card = (id, ref, kind, ids) => ({ id, ref, kind, title: id, ids });

/** A kino with the home snapshot copy, the stored site matches and an imdb door answering with `handler(call, arg)`. */
function setup(handler, extra = {}) {
  const store = new Map(Object.entries(extra));
  const items = [card("a", "m:603", "movie", { imdb: "tt0133093", tmdb: 603 }), card("b", "m:77", "movie", { tmdb: 77 }), card("c", "s:70523", "series", { tmdb: 70523 })];
  store.set("ui1:home", JSON.stringify({ at: Date.now(), c: Object.fromEntries(items.map((c) => [c.id, c])), home: [{ id: "r", title: "R", ids: ["a", "b", "c"] }], m: [], s: [] }));
  const calls = [];
  resetHome();
  globalThis.kino = {
    storage: { get: (k) => (store.has(k) ? store.get(k) : null), set: (k, v) => store.set(k, v) },
    log() {}, error: (c, d) => Object.assign(new Error(d), { code: c }),
    plugins: { call: async (alias, call, arg) => { calls.push([call, arg]); return handler(call, arg); } },
  };
  return calls;
}
test.after(() => { delete globalThis.kino; resetHome(); });

test("movie with imdb in the snapshot: only trailer({id})", async () => {
  const calls = setup(() => OK);
  assert.deepEqual(await trailer("m:603"), { sources: SRC, expiresInSeconds: 600, thumbnail: OK.thumbnail, title: "Matrix: Trailer" });
  assert.deepEqual(calls, [["trailer", { id: "tt0133093" }]]);
});

test("no imdb: fromTmdb first (movie, series, and a ref the snapshot lacks)", async () => {
  let calls = setup((c) => (c === "fromTmdb" ? { id: "tt0000077" } : { sources: SRC }));
  assert.deepEqual(await trailer("m:77"), { sources: SRC });
  assert.deepEqual(calls, [["fromTmdb", { tmdb: 77, kind: "movie" }], ["trailer", { id: "tt0000077" }]]);
  calls = setup((c) => (c === "fromTmdb" ? { id: "tt0000070" } : { sources: SRC }));
  await trailer("s:70523");
  assert.deepEqual(calls[0], ["fromTmdb", { tmdb: 70523, kind: "series" }]);
  calls = setup(() => ({ id: "tt0000001", sources: SRC }));
  await trailer("m:5");
  assert.deepEqual(calls[0], ["fromTmdb", { tmdb: 5, kind: "movie" }]);
});

test("site refs use the kept TMDB match", async () => {
  let calls = setup(() => ({ id: "tt0000009", sources: SRC }), { "tmdb:lm:123": "9" });
  assert.ok(await trailer("lm:123:movie:foo-2020"));
  assert.deepEqual(calls[0], ["fromTmdb", { tmdb: 9, kind: "movie" }]);
  calls = setup(() => ({ id: "tt0000009", sources: SRC }), { "tmdb:hs:5": "11" });
  await trailer("hs:5:tv:bar");
  assert.deepEqual(calls[0], ["fromTmdb", { tmdb: 11, kind: "series" }]);
  setup(() => OK, { "tmdb:lm:7": "none" });
  assert.equal(await trailer("lm:7:movie:x"), null);
});

test("a site ref whose snapshot card has a tmdb id does not ask the network match", async () => {
  const calls = setup(() => ({ id: "tt0000042", sources: SRC }), {});
  const store = JSON.parse(globalThis.kino.storage.get("ui1:home"));
  store.c.d = card("d", "lm:123:movie:foo-2020", "movie", { tmdb: 42 });
  store.home[0].ids.push("d");
  globalThis.kino.storage.set("ui1:home", JSON.stringify(store));
  resetHome();
  globalThis.kino.plugins.call = async (a, c, arg) => { calls.push([c, arg]); return c === "fromTmdb" ? { id: "tt0000042" } : { sources: SRC }; };
  assert.ok(await trailer("lm:123:movie:foo-2020"));
  assert.deepEqual(calls[0], ["fromTmdb", { tmdb: 42, kind: "movie" }]);
});

test("refs without a trailer are null and ask nothing", async () => {
  const calls = setup(() => OK);
  for (const r of ["e:603:1:1", "x|a|b", "latest:lm:movie", "genre:accion:movie", "live:1", "", undefined]) assert.equal(await trailer(r), null, String(r));
  assert.deepEqual(calls, []);
});

test("an old url/mime answer is one source", async () => {
  setup(() => ({ url: "https://imdb-video.media-imdb.com/a.mp4", mime: "video/mp4" }));
  assert.deepEqual((await trailer("m:603")).sources, [{ url: "https://imdb-video.media-imdb.com/a.mp4", mime: "video/mp4" }]);
});

test("every door failure is null", async () => {
  setup((c) => (c === "fromTmdb" ? null : OK));
  assert.equal(await trailer("m:77"), null);
  setup(() => null);
  assert.equal(await trailer("m:603"), null);
  setup(() => { throw Object.assign(new Error("x"), { code: "provider_missing" }); });
  assert.equal(await trailer("m:603"), null);
  setup(() => { throw new Error("boom"); });
  assert.equal(await trailer("m:603"), null);
});

test("works without timers (Kino's sandbox has no setTimeout/clearTimeout)", async () => {
  setup((call) => (call === "trailer" ? { sources: SRC } : null));
  const saved = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout };
  delete globalThis.setTimeout; delete globalThis.clearTimeout;
  try { assert.equal((await trailer("m:603")).sources[0].height, 1080); } finally { Object.assign(globalThis, saved); }
});
