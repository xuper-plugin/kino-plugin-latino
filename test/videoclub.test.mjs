// "El videoclub del barrio", the phone's Inicio: the file's cleaning and copy, the screen, the dice, the pin invite and the fallbacks.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { checkScreenTree, countNodes } from "../sdk/screen.mjs";
import { cleanVideoclub, readVideoclub, ensureVideoclub, videoclubStale, clearVideoclub } from "../src/data/videoclub.js";
import { sectionTree, clearTreeCache } from "../src/ui/section.js";
import { resetHome } from "../src/data/home.js";
import { VC_SIGNS, VC_STICKERS } from "../src/ui/art.js";
import { menuView } from "../src/ui/menu.js";
import * as plugin from "../src/plugin.js";
import { ctx, ON, nodes, depth, full, range } from "./helpers/cine.mjs";
import { fakeKino } from "./helpers/fakeKino.mjs";

const card = (id) => ({ id, ref: `lm:${id}:movie:x-${id}:2026`, title: "Titulo " + id, kind: "movie", year: "2026", poster: `https://img.test/${id}.jpg`, backdrop: "https://img.test/b.jpg", langs: "L", genre: "Drama", ids: { tmdb: 1 } });
const shelf = (id, n = 24, o = {}) => ({ id, title: "Estante " + id, titleEn: "Shelf " + id, ...o, items: range(1, n).map((i) => card(`${id}-${i}`)) });
const IDS = ["alquiladas", "doblajes", "llegadas", "terror", "ninos", "anime", "noventas", "palomitas", "corea", "risa", "maraton"];
const file = (o = {}) => ({ v: 1, at: 1000, days: {}, found: {},
  hero: range(1, 6).map((i) => ({ card: card("h" + i), sticker: "LLEGÓ AYER", stickerEn: "ARRIVED YESTERDAY" })),
  shelves: IDS.map((id) => shelf(id, 24, id === "alquiladas" ? { numbered: true } : {})), ...o });

const use = (body = file()) => {
  const made = fakeKino({ fetch: (url) => (url.endsWith("/home/videoclub.json") && body ? { body: typeof body === "string" ? body : JSON.stringify(body) } : { status: 404, body: "" }) });
  globalThis.kino = made.kino;
  return made;
};
const load = async (body) => { const k = use(body); await ensureVideoclub(); return k; };
afterEach(() => { resetHome(); clearVideoclub(); clearTreeCache(); globalThis.kino = undefined; });

const home = (c = ctx("phone", ON), data = full()) => sectionTree(c, data, "home");
const find = (t, key) => nodes(t).find((n) => n.key === key);
const valid = (t) => {
  const r = checkScreenTree(t, "es", undefined, { apiVersion: 35 });
  assert.deepEqual(r.dropped, []);
  assert.ok(countNodes(r.tree) <= 560, "nodes " + countNodes(r.tree));
  assert.ok(depth(t) <= 10, "depth " + depth(t));
  const keys = nodes(t).map((n) => n.key).filter(Boolean);
  assert.equal(new Set(keys).size, keys.length, "keys are unique");
  for (const n of nodes(t).filter((x) => x.type === "Image")) assert.ok(n.aspect || n.h, "aspect or h on " + n.key);
  return countNodes(r.tree);
};

test("cleaning: only what is drawn, cards that open, the thresholds", () => {
  const d = cleanVideoclub(file());
  assert.equal(d.hero.length, 6);
  assert.equal(d.shelves[0].items.length, 16);
  assert.deepEqual(Object.keys(d.shelves[0].items[0]).sort(), ["genre", "id", "kind", "poster", "ref", "title", "year"]);
  assert.equal(cleanVideoclub(file({ v: 2 })), null);
  assert.equal(cleanVideoclub(file({ hero: file().hero.slice(0, 3) })), null, "3 in the hero");
  assert.equal(cleanVideoclub(file({ shelves: [...file().shelves.slice(0, 4), shelf("corea", 5)] })), null, "4 shelves of 6");
  assert.equal(cleanVideoclub(file({ shelves: [...file().shelves.slice(0, 5), shelf("corea", 5)] })).shelves.length, 5);
  const bad = file();
  bad.hero[0].card.poster = "http://no.test/x.jpg";
  assert.equal(cleanVideoclub(bad).hero.length, 5);
});

test("loading: the copy is under 80 KB, read back without network, stale after 3 h; a broken answer keeps it", async () => {
  const big = file();
  for (const s of big.shelves) for (const c of s.items) c.poster = `https://img.test/${"x".repeat(150)}/${c.id}.jpg`;
  const { kino, calls } = use(big);
  assert.equal(videoclubStale(), true);
  await ensureVideoclub();
  assert.match(calls[0].url, /kino-plugin-latino\/main\/home\/videoclub\.json$/);
  assert.equal(videoclubStale(), false);
  assert.equal(videoclubStale(Date.now() + 4 * 3600e3), true);
  assert.ok(Buffer.byteLength(kino.storage.get("vc1")) < 80000);
  clearVideoclub();
  assert.equal(readVideoclub().shelves.length, 11);
  assert.equal(calls.length, 1);
  globalThis.kino = { ...kino, fetch: async () => { throw new Error("offline"); } };
  assert.equal((await ensureVideoclub()).shelves.length, 11);
});

test("the screen: the order, within the limits with everything full, in every device shape", async () => {
  await load();
  const t = home();
  assert.deepEqual(find(t, "home-scroll").children.map((n) => n.key), ["vcNeon", "vcHero", "vcNotes", "vcDiceBox",
    "vcShelf-seen", ...IDS.map((id) => "vcShelf-" + id), "homeRows", "homeEnd"]);
  assert.ok(!find(t, "menuPill") && !find(t, "refreshButton"));
  assert.equal(find(t, "menuButton").onPressed, "nav.menu");
  console.log(`videoclub: ${valid(t)} nodes, depth ${depth(t)}`);
  const degraded = home(ctx("phone", null, { importing: true }));
  valid(degraded);
  assert.equal(degraded.appBar.type, "AppBar");
  valid(home(ctx("phone", ON), null));
  valid(home(ctx("phone", ON, { homeFailed: true }), null));
  assert.ok(find(home(ctx("phone", ON, { homeFailed: true }), null), "loadFailed"));
});

test("the counter: a page a title with its neighbours, its label and its button", async () => {
  await load();
  const t = home();
  assert.equal(find(t, "vcPages6").autoPlayMs, 6000);
  assert.equal(find(t, "vcPrev-h1").url, "https://img.test/h6.jpg");
  assert.equal(find(t, "vcNext-h1").url, "https://img.test/h2.jpg");
  for (const n of nodes(t)) if (n.type === "Image") assert.equal(n.onTap, undefined, "Kino takes no press on an Image: " + n.key);
  assert.equal(find(t, "vcBox-h1").onTap.go.title.id, "h1");
  assert.equal(find(t, "vcWatch-h1").onTap.go.play.id, "h1");
  assert.equal(find(t, "vcWatchT-h1").text, "▶ Ver Titulo h1 en latino");
  assert.equal(find(t, "vcSticker-h1").url, VC_STICKERS["LLEGÓ AYER"]);
  const en = home({ ...ctx("phone", ON), lang: "en" });
  assert.equal(find(en, "vcSticker-h1").url, VC_STICKERS["ARRIVED YESTERDAY"]);
  assert.equal(find(en, "vcSign-terror").url, VC_SIGNS.terror[1]);
  assert.equal(find(t, "vcSign-terror").url, VC_SIGNS.terror[0]);
});

test("unknown texts: a label and a sign Kino writes; a long title is cut", async () => {
  const f = file({ shelves: [...file().shelves.slice(0, 5), shelf("vaqueros")] });
  f.hero[0] = { card: { ...card("h1"), title: "Harry Potter y la piedra filosofal" }, sticker: "OTRA COSA" };
  await load(f);
  const t = home();
  assert.equal(find(t, "vcStickerT-h1").text, "OTRA COSA");
  assert.equal(find(t, "vcSign-vaqueros").type, "Text");
  assert.equal(find(t, "vcSign-vaqueros").textEn, "Shelf vaqueros");
  assert.match(find(t, "vcWatchT-h1").text, /^▶ Ver .{1,23}… en latino$/);
  valid(t);
});

test("shelves: discs on the numbered one, the history as one more, the home's rows none of them is at the end", async () => {
  await load(file({ shelves: file().shelves.slice(0, 5) }));
  const t = home();
  assert.equal(find(t, "vc-alquiladas-alquiladas-1-n").alt, "1");
  assert.equal(nodes(find(t, "vc-alquiladas-row")).filter((n) => n.key.endsWith("-n")).length, 10);
  assert.ok(!nodes(find(t, "vc-doblajes-row")).some((n) => n.key.endsWith("-n")));
  // of full()'s rows: top10, lm-movies are shelves here; lm-series is "llegadas" too; acción has no "palomitas" shelf
  assert.deepEqual(find(t, "home-scroll").children.map((n) => n.key).filter((k) => k.startsWith("vcShelf-")),
    ["seen", "alquiladas", "doblajes", "llegadas", "terror", "ninos", "g-accion-movie"].map((id) => "vcShelf-" + id));
  assert.equal(find(t, "vcSign-seen").url, VC_SIGNS.seen[0]);
  assert.ok(!find(home(ctx("phone", ON), full({ rows: [] })), "vcShelf-seen"));
  valid(t);
});

test("the dice: a title of the shelves, never the same twice in a row", async () => {
  await load();
  assert.equal(find(home(), "vcDice").onTap, "dice");
  const ids = new Set(cleanVideoclub(file()).shelves.flatMap((s) => s.items.map((c) => c.id)));
  let last;
  for (let i = 0; i < 300; i++) {
    const r = await plugin.screenEvent({ name: "dice", state: { dice: last }, device: "phone" });
    assert.ok(ids.has(r.go.title.id) && r.go.title.id !== last);
    assert.equal(r.state.dice, r.go.title.id);
    last = r.go.title.id;
  }
  clearVideoclub(); use(null);
  assert.deepEqual(await plugin.screenEvent({ name: "dice", state: {} }), {});
});

test("the pin invite: once, after the loads, never on a TV", async () => {
  const { kino } = await load();
  assert.ok(find(home(), "home-pin"));
  assert.ok(!find(home(ctx("phone", ON, { homeLoad: true })), "home-pin"));
  assert.ok(!find(home(ctx("tv", ON)), "home-pin"));
  const r = await plugin.screenEvent({ name: "pinYes", state: {} });
  assert.deepEqual(r.go, { addShortcut: true });
  assert.equal(kino.storage.get("pin1"), "1");
  assert.ok(!find(home(), "home-pin"));
});

test("without the file the screen is the one of today", async () => {
  use(null);
  const phone = home(), tv = home(ctx("tv", ON));
  assert.ok(find(phone, "menuPill") && !find(phone, "vcNeon"));
  assert.equal(phone.every.event, "homeTick", "the file is asked for");
  assert.ok(!home(ctx("phone", ON, { vcTried: true })).every, "once");
  const r = await plugin.screenEvent({ name: "homeTick", state: {}, device: "phone" });
  assert.equal(r.state.vcTried, true);
  const tiles = () => nodes(menuView(ctx("phone", ON))).map((n) => n.key);
  assert.ok(!tiles().includes("menu-refresh"));
  await load();
  clearTreeCache();
  assert.ok(tiles().includes("menu-refresh"), "the videoclub has no Reload button: the menu does");
  assert.notDeepEqual(home(ctx("tv", ON)).body, tv.body, "the TV has its own (videoclub-tv.test.mjs)");
});

// the file the Action writes, when it is at hand (never committed)
const REAL = new URL("../../diseno/videoclub.json", import.meta.url);
test("the real file: loaded, a valid screen", { skip: !existsSync(REAL) }, async () => {
  await load(readFileSync(REAL, "utf8"));
  const t = home();
  assert.ok(find(t, "vcHero"));
  assert.deepEqual(Object.keys(JSON.parse(globalThis.kino.storage.get("vc1"))).sort(), ["at", "hero", "shelves", "v"]);
  for (const h of readVideoclub().hero) assert.ok(VC_STICKERS[h.sticker] && VC_STICKERS[h.stickerEn], "a picture for " + h.sticker);
  console.log(`videoclub, real file: ${valid(t)} nodes, depth ${depth(t)}, copy ${Buffer.byteLength(globalThis.kino.storage.get("vc1"))} bytes`);
});
