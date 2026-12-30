// The Home is always the videoclub: every state walked through the real screen(), phone and TV, both languages.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { checkScreenTree, countNodes } from "../sdk/screen.mjs";
import * as plugin from "../src/plugin.js";
import { enter } from "../src/paywall.js";
import { cleanVideoclub, readVideoclub, ensureVideoclub, videoclubStale, clearVideoclub } from "../src/data/videoclub.js";
import { videoclubFromRows } from "../src/ui/videoclubRows.js";
import { clearTreeCache } from "../src/ui/section.js";
import { resetHome, readHome } from "../src/data/home.js";
import { nodes, depth, full, card, row, movies, range, snapshotFiles, INSETS, ZERO } from "./helpers/cine.mjs";
import { fakeKino } from "./helpers/fakeKino.mjs";

const RESOLVER = "xuper-plugin/kino-plugin-kino-resolver";
const CAPS = ["immersive", "focusDetails"];
const vcCard = (id) => ({ id, ref: `lm:${id}:movie:x-${id}:2026`, title: "Titulo " + id, kind: "movie", year: "2026", poster: `https://img.test/${id}.jpg`, genre: "Drama" });
const shelf = (id, n = 24) => ({ id, title: "Estante " + id, titleEn: "Shelf " + id, ...(id === "alquiladas" ? { numbered: true } : {}), items: range(1, n).map((i) => vcCard(`${id}-${i}`)) });
const IDS = ["alquiladas", "doblajes", "llegadas", "terror", "ninos", "anime", "noventas", "palomitas", "corea", "risa", "maraton"];
const file = (o = {}) => ({ v: 1, at: 1000, hero: range(1, 6).map((i) => ({ card: vcCard("h" + i), sticker: "LLEGÓ AYER", stickerEn: "ARRIVED YESTERDAY" })), shelves: IDS.map((id) => shelf(id)), ...o });

/** `vc`: what videoclub.json answers (null = 404); `snap`: whether the home snapshot answers; `offline`: every fetch throws. */
function use({ vc = null, snap = false, offline = false, store = {} } = {}) {
  const files = snapshotFiles();
  const made = fakeKino({ fetch: (url) => {
    if (offline) throw new Error("offline");
    if (url.endsWith("/home/videoclub.json")) return vc ? { body: typeof vc === "string" ? vc : JSON.stringify(vc) } : { status: 404, body: "" };
    const m = /\/home\/(inicio|peliculas|series)\.json$/.exec(url);
    return m && snap ? { body: JSON.stringify(files[m[1]]) } : { status: 404, body: "" };
  } });
  globalThis.kino = made.kino;
  enter();
  for (const [k, v] of Object.entries(store)) made.kino.storage.set(k, v);
  return made;
}
const fresh = () => { resetHome(); clearVideoclub(); clearTreeCache(); };
afterEach(() => { fresh(); globalThis.kino = undefined; });

const ev = (device, lang, state = {}, extra = {}) => ({ device, lang, state, caps: CAPS, insets: device === "tv" ? ZERO : INSETS, installed: { [RESOLVER]: true }, ...extra });
const draw = (device, lang, state, extra) => plugin.screen(ev(device, lang, state, extra));
const find = (t, key) => nodes(t).find((n) => n.key === key);
const isDesign = (t, device, where) => {
  assert.ok(find(t, device === "tv" ? "tvVcWall" : "vcWall"), where + ": the videoclub");
  for (const k of ["menuPill", "tvRows", "tvNav", "heroSkeleton", "homeRows-plain"]) assert.ok(!find(t, k), `${where}: no ${k}`);
  const r = checkScreenTree(t, "es", undefined, { apiVersion: 35 });
  assert.deepEqual(r.dropped, [], where);
  assert.ok(countNodes(r.tree) <= 590, where + " nodes " + countNodes(r.tree));
  assert.ok(depth(t) <= 10, where + " depth " + depth(t));
  const keys = nodes(t).map((n) => n.key).filter(Boolean);
  assert.equal(new Set(keys).size, keys.length, where + " keys");
  return countNodes(r.tree);
};
/** open + the load tick, as Kino does; returns the state after. */
async function load(device) {
  const opened = (await plugin.screenEvent(ev(device, "es", {}, { name: "open" }))).state;
  const ticked = (await plugin.screenEvent(ev(device, "es", opened, { name: "homeTick" }))).state;
  return { ...opened, ...ticked };
}
const each = (fn) => async () => { for (const device of ["phone", "tv"]) for (const lang of ["es", "en"]) { fresh(); await fn(device, lang, `${device} ${lang}`); } };

test("first run, before any answer: the design with grey boxes, the timer, search, menu and the dice", each(async (device, lang, where) => {
  use();
  const t = await draw(device, lang, {});
  isDesign(t, device, where);
  assert.equal(t.every.event, "homeTick");
  assert.ok(nodes(t).filter((n) => n.type === "Skeleton").length >= 4, where);
  assert.equal(nodes(t).filter((n) => /VcSkel-\d$|^vcSkel-\d$/.test(n.key)).length, 3, where + ": three shelves");
  assert.ok(find(t, device === "tv" ? "tvVcDice" : "vcDice"), where);
  assert.ok(find(t, device === "tv" ? "tvVcNav-menu" : "menuButton"), where);
  assert.ok(find(t, device === "tv" ? "tvVcNav-search" : "searchButton"), where);
  const dice = await plugin.screenEvent(ev(device, lang, {}, { name: "dice" }));
  assert.ok(dice.toast && dice.toast.text && dice.toast.textEn, "the dice answers while it loads");
}));

test("the file is asked for first, and again the next time the page opens", async () => {
  const { calls } = use({ snap: true });
  await load("phone");
  assert.match(calls.find((c) => c.url.includes("kino-plugin-latino")).url, /videoclub\.json$/);
  const n = calls.filter((c) => c.url.endsWith("videoclub.json")).length;
  const again = (await plugin.screenEvent(ev("phone", "es", { vcTried: true }, { name: "open" }))).state;
  assert.equal(again.vcTried, false);
  await plugin.screenEvent(ev("phone", "es", again, { name: "homeTick" }));
  assert.equal(calls.filter((c) => c.url.endsWith("videoclub.json")).length, n + 1);
});

test("the file 404 or refused: the design is built from the rows, and a title opens from its first shelf", async () => {
  for (const vc of [null, { v: 2, rows: [] }, "not json"]) {
    await each(async (device, lang, where) => {
      use({ vc, snap: true });
      const state = await load(device);
      const t = await draw(device, lang, state);
      isDesign(t, device, where);
      assert.ok(!find(t, "loadFailed"), where);
      const top = find(t, device === "tv" ? "tvVc-alquiladas-row" : "vc-alquiladas-row");
      assert.ok(top, where + ": the Top 10 is the most watched shelf");
      const first = nodes(top).find((n) => n.onTap && n.onTap.go);
      assert.ok((first.onTap.go.title || {}).ref, where + ": opens a title");
      assert.ok(!nodes(t).some((n) => /Sticker/.test(n.key || "")), where + ": no arrival label without a date");
      // every row of the plain Home is a shelf, with its "see more"
      for (const r of readHome().rows.filter((x) => x.ref)) assert.ok(nodes(t).some((n) => JSON.stringify(n.onTap || n.onPressed || "").includes(`"browse":{"ref":"${r.ref}"`)), `${where}: see more ${r.ref}`);
    })();
  }
});

test("the real file takes the rows' place when it arrives", each(async (device, lang, where) => {
  use({ snap: true });
  const state = await load(device);
  assert.ok(!find(await draw(device, lang, state), device === "tv" ? "tvVc-terror-row" : "vc-terror-row"), where);
  use({ vc: file(), snap: true });
  await ensureVideoclub();
  clearTreeCache();
  assert.ok(find(await draw(device, lang, state), device === "tv" ? "tvVc-terror-row" : "vc-terror-row"), where);
}));

test("nothing at all: one sentence and Retry, asked again after a few minutes; Retry asks", each(async (device, lang, where) => {
  for (const offline of [true, false]) {
    fresh();
    const { calls } = use({ offline });
    const state = await load(device);
    const t = await draw(device, lang, state);
    isDesign(t, device, where);
    assert.ok(find(t, "loadFailed"), where);
    assert.ok(t.every.ms >= 60000 && t.every.event === "homeRetry", where);
    assert.ok(JSON.stringify(t).includes('"homeRetry"'), where);
    const before = calls.filter((c) => c.url.endsWith("videoclub.json")).length;
    const retry = (await plugin.screenEvent(ev(device, lang, state, { name: "homeRetry" }))).state;
    const loading = await draw(device, lang, { ...state, ...retry });
    isDesign(loading, device, where);
    assert.ok(!find(loading, "loadFailed"), where + ": loading again");
    await plugin.screenEvent(ev(device, lang, { ...state, ...retry }, { name: loading.every.event }));
    assert.equal(calls.filter((c) => c.url.endsWith("videoclub.json")).length, before + 1, where);
  }
}));

test("a copy a year old stays, with no network", each(async (device, lang, where) => {
  use({ offline: true, store: { vc1: JSON.stringify(cleanVideoclub(file())), vc1At: String(Date.now() - 365 * 864e5) } });
  const state = await load(device);
  const t = await draw(device, lang, state);
  isDesign(t, device, where);
  assert.ok(find(t, device === "tv" ? "tvVc-terror-row" : "vc-terror-row"), where);
}));

test("the home's kept rows never expire", async () => {
  const sets = [];
  const made = use({ snap: true });
  globalThis.kino = { ...made.kino, storage: { ...made.kino.storage, set: (k, v, o) => { sets.push([k, o]); made.kino.storage.set(k, v, o); } } };
  await load("phone");
  assert.equal((sets.find(([k]) => k === "ui1:home")[1] || {}).ttlMs, undefined);
});

test("the view throwing: the design with Retry, not the plain Home", each(async (device, lang, where) => {
  use({ vc: file(), snap: true });
  const state = await load(device);
  let thrown = false;
  const c = ev(device, lang, state);
  Object.defineProperty(c, "insets", { get() { if (!thrown) { thrown = true; throw new Error("boom"); } return ZERO; } });
  const t = await plugin.screen(c);
  assert.ok(thrown);
  isDesign(t, device, where);
  assert.ok(find(t, "loadFailed") && t.every, where);
}));

test("a thin file is completed from the rows, not refused", async () => {
  const thin = file({ hero: file().hero.slice(0, 1), shelves: [shelf("terror", 2)] });
  assert.ok(cleanVideoclub(thin));
  assert.equal(cleanVideoclub(file({ hero: [], shelves: [] })), null);
  assert.equal(cleanVideoclub({ v: 1, rows: [] }), null, "another shape");
  await each(async (device, lang, where) => {
    use({ vc: thin, snap: true });
    const t = await draw(device, lang, await load(device));
    isDesign(t, device, where);
    assert.ok(find(t, device === "tv" ? "tvVc-terror-row" : "vc-terror-row"), where);
    assert.ok(find(t, device === "tv" ? "tvVc-top10-row" : "vc-top10-row"), where);
    if (device === "phone") assert.equal(find(t, "vcPages4").children.length, 4);
  })();
});

test("a copy too big to keep: no vc1At, kept in memory, asked again; a big one is trimmed until it fits", async () => {
  const long = (c, n) => ({ ...c, poster: c.poster + "x".repeat(n) });
  const huge = file({ hero: file().hero.map((h) => ({ ...h, card: long(h.card, 12000) })) });
  const { kino } = use({ vc: huge });
  await ensureVideoclub();
  assert.equal(kino.storage.get("vc1At"), null);
  assert.ok(readVideoclub());
  assert.equal(videoclubStale(), true);
  fresh();
  const big = file({ shelves: IDS.map((id) => ({ ...shelf(id), items: shelf(id).items.map((c) => long(c, 2000)) })) });
  const second = use({ vc: big });
  await ensureVideoclub();
  assert.ok(second.kino.storage.get("vc1").length <= 64000);
  clearVideoclub();
  assert.equal(readVideoclub().shelves.length, 11);
  assert.equal(videoclubStale(), false);
  second.kino.storage.set("vc1", "{broken");
  clearVideoclub();
  assert.equal(videoclubStale(), true, "a copy that cannot be read never blocks asking again");
});

test("from rows: no adult pictures, and Latin Spanish only claimed where the row says it", () => {
  const data = full({ rows: [row("top10", "Top 10", [...movies(1, 5), { ...card(6), adult: true }])], lang: { c1: "E", c2: "L" } });
  const d = videoclubFromRows(data);
  assert.ok(!JSON.stringify(d).includes('"c6"'));
  assert.equal(d.hero.find((h) => h.card.id === "c1").card.latin, false);
  assert.equal(d.hero.find((h) => h.card.id === "c2").card.latin, undefined);
  assert.equal(videoclubFromRows(null), null);
  assert.equal(videoclubFromRows(full({ rows: [], fresh: [] })), null);
});

test("the fullest page: history of 20, pin invite, Telegram button, 590 nodes at most", async () => {
  for (const vc of [null, file()]) {
    await each(async (device, lang, where) => {
      const { kino } = use({ vc, snap: true });
      await load(device);
      const refs = [...new Set(readHome().rows.flatMap((r) => r.items.map((c) => c.ref)))].slice(0, 20);
      kino.storage.set("recent1", JSON.stringify(refs));
      const state = { ...(await load(device)), tg: { fab: true, welcome: false, url: "https://t.me/Kinoapptv", img: "https://raw.githubusercontent.com/a/b.jpg" } };
      assert.equal(readHome().rows.find((r) => r.id === "seen").items.length, 20, "history of 20");
      const t = await draw(device, lang, state);
      if (device === "phone") assert.ok(find(t, "home-pin") && t.floatingActionButton, where);
      const top = find(t, device === "tv" ? "tvVc-alquiladas-row" : "vc-alquiladas-row");
      assert.equal(nodes(top).filter((n) => n.type === "Image" && /-n$/.test(n.key)).length, 10, where + ": the ten most watched");
      console.log(`fullest ${where} ${vc ? "file" : "rows"}: ${isDesign(t, device, where)} nodes`);
    })();
  }
});

test("one title in the history: the counter is completed from the Top 10, no repeats", () => {
  const data = full({ rows: [row("seen", "Seguir viendo", [card(3)]), row("top10", "Top 10", movies(1, 6))] });
  assert.deepEqual(videoclubFromRows(data).hero.map((h) => h.card.id), ["c3", "c1", "c2", "c4"]);
});

test("a file with no shelves does not take the place of a copy that has them", async () => {
  const bare = file({ at: 2000, shelves: [] });
  const { kino } = use({ vc: bare, store: { vc1: JSON.stringify(cleanVideoclub(file())), vc1At: "1" } });
  assert.equal((await ensureVideoclub()).shelves.length, 11);
  assert.equal(JSON.parse(kino.storage.get("vc1")).shelves.length, 11);
  assert.equal(videoclubStale(), true, "asked again");
  fresh();
  use({ vc: bare });
  assert.equal((await ensureVideoclub()).at, 2000, "with nothing better it is used");
});
