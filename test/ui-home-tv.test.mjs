// The pages of rows (Películas, Series; the Home is the videoclub, videoclub*.test.mjs). On the TV: the focus-driven backdrop and text (Kino's focusDetails slots, asserted on the RAW tree), the top nav, the Top 10
// with giant numbers, «Ver más» as the last card of a row, the layout without those capabilities, and localIds for the trailer.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { checkScreenTree, countNodes } from "../sdk/screen.mjs";
import { tvHomeView, focusDataOf } from "../src/ui/tv.js";
import { homeView } from "../src/ui/home.js";
import { resetHome, localIds, loadHome, readHome } from "../src/data/home.js";
import { ctx, ON, nodes, depth, card, row, movies, series, full, snapshotKino } from "./helpers/cine.mjs";

// the views of rows, as a section draws them; `kind` is left out so the fixture's own rows show
const rowsTv = (c, d) => tvHomeView(c, d, { section: "kind.m" });
const rowsPhone = (c, d) => homeView(c, d, { section: "kind.m" });
const check = (tree) => checkScreenTree(tree, "es", undefined, { apiVersion: 35 });
afterEach(() => { resetHome(); delete globalThis.kino; });

for (const [label, caps] of [["caps on", ON], ["caps off", null], ["only focusDetails", ["focusDetails"]], ["only immersive", ["immersive"]], ["with focusLogo", [...ON, "focusLogo"]]]) {
  for (const device of ["tv", "phone"]) {
    test(`rows ${device}, ${label}: valid tree, no drops, within the limits and Kino's depth`, () => {
      const tree = (device === "tv" ? rowsTv : rowsPhone)(ctx(device, caps), full());
      const r = check(tree);
      assert.deepEqual(r.dropped, []);
      assert.ok(countNodes(r.tree) <= 560, "nodes " + countNodes(r.tree));
      assert.ok(nodes(tree).filter((n) => n.animate).length <= 24);
      assert.ok(depth(tree) <= 8, "depth " + depth(tree));
      assert.equal(!!tree.immersive, !!(caps && caps.includes("immersive")));
      const keys = nodes(tree).map((n) => n.key).filter(Boolean);
      assert.equal(new Set(keys).size, keys.length, "keys are unique");
      console.log(`home ${device} ${label}: ${countNodes(r.tree)} nodes`);
    });
  }
}

test("focusDetails on: every card is a titleCard with focusData {backdrop,title,subtitle,ref,kind,id}; one node per slot", () => {
  const tree = rowsTv(ctx("tv", ON), full());
  const all = nodes(tree);
  for (const slot of ["backdrop", "title", "subtitle"]) assert.equal(all.filter((n) => n.focusSlot === slot).length, 1, slot);
  assert.ok(!all.some((n) => n.type === "titleRail"), "no titleRail: Kino ignores the focusData of its items");
  const cards = all.filter((n) => n.type === "titleCard" && !n.key.endsWith("-more"));
  assert.ok(cards.length > 20);
  for (const n of cards) {
    const f = n.focusData;
    assert.ok(f && f.title && f.subtitle && f.ref && f.kind && f.id, "focusData on " + n.key);
    assert.equal(f.backdrop, n.item.backdrop);
  }
  const one = cards.find((n) => n.item.id === "c50");
  assert.equal(one.focusData.subtitle, "Película · 2020 · Drama · Latino · Castellano");
  assert.equal(one.focusData.ref, "m:50");
  const tops = all.filter((n) => n.key && n.key.startsWith("top-"));
  assert.equal(tops.length, 10);
  assert.ok(tops.every((n) => n.focusData && n.focusData.title && n.focusData.ref && n.focusData.id));
  assert.equal(one.focusData.logo, undefined, "no logo without focusLogo");
});

test("focusLogo on: a card whose title has a logo sends it, and a logo slot is drawn", () => {
  const tree = rowsTv(ctx("tv", [...ON, "focusLogo"]), full());
  const all = nodes(tree);
  const c1 = all.find((n) => n.type === "titleCard" && n.item && n.item.id === "c50");
  assert.equal(c1.focusData.logo, "https://image.tmdb.org/t/p/w500/logo50.png");
  assert.equal(all.filter((n) => n.focusSlot === "logo").length, 1);
  assert.ok(!JSON.stringify(rowsTv(ctx("tv", ON), full())).includes('"logo"'));
});

test("«Ver más» is the last card of a row that has a ref: https art, go.browse to the row's ref", () => {
  const all = nodes(rowsTv(ctx("tv", ON), full()));
  const more = all.find((n) => n.key === "rail-lm-movies-more");
  assert.equal(more.type, "titleCard");
  assert.match(more.item.poster, /^https:\/\/raw\.githubusercontent\.com\/xuper-plugin\/kino-plugin-latino\/main\/assets\/more-poster\.png$/);
  assert.match(more.item.backdrop, /^https:\/\/raw\.githubusercontent\.com\/xuper-plugin\/kino-plugin-latino\/main\/assets\/more-backdrop\.png$/);
  assert.deepEqual(more.onTap, { ui: [{ focus: "rail-lm-movies-more" }], go: { browse: { ref: "latest:lamovie:movie", title: "Estrenos en latino", titleEn: "Estrenos en latino" } } });
  const scroll = all.find((n) => n.key === "rail-lm-movies-row");
  assert.equal(scroll.children[scroll.children.length - 1], more, "the last card of its row");
  assert.ok(!all.some((n) => n.key === "rail-seen-more"), "history has no ref, so no «Ver más»");
  // without focus the row is a titleRail with its ref
  const rail = nodes(rowsTv(ctx("tv", null), full())).find((n) => n.type === "titleRail" && n.title === "Estrenos en latino");
  assert.equal(rail.ref, "latest:lamovie:movie");
});

test("the Top 10: numbered pictures beside the posters when the data has a top10 row, none without it", () => {
  const top = nodes(rowsTv(ctx("tv", ON), full())).find((n) => n.key === "top10");
  assert.equal(nodes(top).find((n) => n.type === "Text").text, "Top 10 de la semana");
  assert.deepEqual(nodes(top).filter((n) => n.key && n.key.startsWith("topN-")).map((n) => n.alt), range10());
  const d = full();
  d.rows = d.rows.filter((r) => r.id !== "top10");
  assert.ok(!nodes(rowsTv(ctx("tv", ON), d)).some((n) => n.key === "top10"));
  assert.ok(!nodes(rowsPhone(ctx("phone", ON), d)).some((n) => n.key === "top10"));
  assert.ok(nodes(rowsPhone(ctx("phone", ON), full())).some((n) => n.key === "top10"));
});
const range10 = () => Array.from({ length: 10 }, (_, i) => String(i + 1));

test("the top nav of the TV is Inicio · Películas · Series + Más, Buscar and Recargar; no Explorar", () => {
  const all = nodes(rowsTv(ctx("tv", ON), full()));
  const tabs = all.find((n) => n.type === "tabs");
  assert.deepEqual(tabs.tabs.map((t) => t.value), ["home", "kind.m", "kind.s", "menu"]);
  assert.deepEqual(all.filter((n) => n.type === "IconButton" && n.key.startsWith("nav-")).map((n) => n.onPressed.go ? "search" : n.onPressed), ["search", "refreshHome"]);
});

test("focusDetails off: no focusSlot or focusData at all", () => {
  for (const caps of [["immersive"], null]) {
    const text = JSON.stringify(rowsTv(ctx("tv", caps), full()));
    assert.ok(!text.includes("focusSlot") && !text.includes("focusData"));
  }
});

test("focusDataOf: the line has type, year, genre and languages in both languages of the app", () => {
  const f = focusDataOf(full(), card(50));
  assert.equal(f.subtitleEn, "Movie · 2020 · Drama · Latin Spanish · Castilian");
  assert.deepEqual([f.ref, f.kind, f.id], ["m:50", "movie", "c50"]);
});

test("localIds reads the loaded snapshot: by ref, and m:<tmdb> / s:<tmdb> by tmdb id and kind; no network", async () => {
  const files = { inicio: { v: 1, tab: "inicio", at: Date.now(), rows: [
    { id: "top10", title: "Top 10", items: [{ ...card(1), id: "lm-1", ref: "lm:1:movie:x:2020", ids: { tmdb: 603, imdb: "tt0133093" } }, { ...card(2, { kind: "series" }), id: "lm-2", ref: "lm:2:tv:y:2019", kind: "series", ids: { tmdb: 603 } }] },
    { id: "r", title: "R", items: [{ ...card(3), id: "lm-3", ref: "lm:3:movie:z:2021" }] }] },
  peliculas: { v: 1, tab: "peliculas", at: Date.now(), rows: [{ id: "r", title: "R", items: [card(5)] }] }, series: { v: 1, tab: "series", at: Date.now(), rows: [{ id: "r", title: "R", items: [card(6, { kind: "series" })] }] } };
  const { kino, calls } = snapshotKino({ files });
  globalThis.kino = kino;
  assert.equal(localIds("m:603"), null, "nothing loaded yet");
  await loadHome();
  const n = calls.length;
  assert.deepEqual(localIds("m:603"), { imdb: "tt0133093", tmdb: 603 });
  assert.deepEqual(localIds("lm:1:movie:x:2020"), { imdb: "tt0133093", tmdb: 603 });
  assert.deepEqual(localIds("s:603"), { tmdb: 603 }, "the series with that tmdb id, not the movie");
  assert.equal(localIds("lm:3:movie:z:2021"), null, "a card with no ids");
  assert.equal(localIds("m:1"), null);
  assert.equal(localIds(""), null);
  resetHome(); // a new sandbox: the kept copy answers
  assert.deepEqual(localIds("m:603"), { imdb: "tt0133093", tmdb: 603 });
  assert.equal(calls.length, n, "no request");
  assert.ok(readHome());
});

// Kino puts the focus back on the key `onTap.ui` recorded: without it, Back from a title lands on the first card of the Top 10.
test("on the TV every card and tile of the rows records its own key before its go", () => {
  for (const caps of [ON, ["focusDetails"]]) {
    const tree = rowsTv(ctx("tv", caps), full());
    const list = nodes(tree).find((n) => n.key === "tvRows");
    const go = nodes(list).filter((n) => n.type === "titleCard" || (n.onTap && n.onTap.go));
    for (const part of [/^rail-.*-more$/, /^rail-(?!.*-more$)/, /^top-/, /^mood-/]) assert.ok(go.some((n) => part.test(n.key)), String(part));
    for (const n of go) assert.deepEqual([n.onTap && n.onTap.ui, !!(n.onTap && n.onTap.go)], [[{ focus: n.key }], true], n.key);
    const one = go.find((n) => n.type === "titleCard" && !n.key.endsWith("-more"));
    assert.deepEqual(one.onTap.go, { title: { ref: one.item.ref, kind: one.item.kind, id: one.item.id, title: one.item.title } });
    const r = check(tree);
    assert.deepEqual(r.dropped, []);
    assert.ok(countNodes(r.tree) <= 560, "nodes " + countNodes(r.tree));
  }
});
