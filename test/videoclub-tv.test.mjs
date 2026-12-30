// "El videoclub del barrio" on the TV: the screen's order, the focus (autofocus, boxes, keys, the way back), the shelves, no Telegram
// button on a TV, the limits.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { checkScreenTree, countNodes } from "../sdk/screen.mjs";
import { ensureVideoclub, clearVideoclub } from "../src/data/videoclub.js";
import { sectionTree, clearTreeCache } from "../src/ui/section.js";
import { resetHome } from "../src/data/home.js";
import { menuView } from "../src/ui/menu.js";
import { tgDecorate } from "../src/std/telegram.js";
import * as plugin from "../src/plugin.js";
import { ctx, nodes, depth, full, range } from "./helpers/cine.mjs";
import { fakeKino } from "./helpers/fakeKino.mjs";

const CAPS = ["immersive", "focusDetails", "focusLogo"];
const card = (id, o = {}) => ({ id, ref: `lm:${id}:movie:x-${id}:2026`, title: "Titulo " + id, kind: "movie", year: "2026", poster: `https://img.test/${id}.jpg`, genre: "Drama", ...o });
const shelf = (id, o = {}) => ({ id, title: "Estante " + id, titleEn: "Shelf " + id, ...o, items: range(1, 24).map((i) => card(`${id}-${i}`)) });
const IDS = ["alquiladas", "doblajes", "llegadas", "terror", "ninos", "anime", "noventas", "palomitas", "corea", "risa", "maraton"];
const file = (o = {}) => ({ v: 1, at: 1000,
  hero: range(1, 6).map((i) => ({ card: card("h" + i, i === 1 ? { kind: "series", genre: "Fantasía" } : {}), sticker: "LLEGÓ AYER", stickerEn: "ARRIVED YESTERDAY" })),
  shelves: IDS.map((id) => shelf(id, id === "alquiladas" ? { numbered: true } : {})), ...o });
const use = (body) => {
  globalThis.kino = fakeKino({ fetch: (url) => (url.endsWith("/home/videoclub.json") && body ? { body: typeof body === "string" ? body : JSON.stringify(body) } : { status: 404, body: "" }) }).kino;
};
const load = async (body = file()) => { clearVideoclub(); clearTreeCache(); use(body); await ensureVideoclub(); };
afterEach(() => { resetHome(); clearVideoclub(); clearTreeCache(); globalThis.kino = undefined; });

const draw = (state = {}, data = full(), extra = {}) => sectionTree({ ...ctx("tv", CAPS, state), ...extra }, data, "home");
const find = (t, key) => nodes(t).find((n) => n.key === key);
const stops = (t) => nodes(t).filter((n) => n.onTap);
const valid = (t) => {
  const r = checkScreenTree(t, "es", undefined, { apiVersion: 35 });
  assert.deepEqual(r.dropped, []);
  assert.ok(countNodes(r.tree) <= 560, "nodes " + countNodes(r.tree));
  assert.ok(depth(t) <= 10, "depth " + depth(t));
  const keys = nodes(t).map((n) => n.key).filter(Boolean);
  assert.equal(new Set(keys).size, keys.length, "keys are unique");
  for (const n of nodes(t)) {
    if (n.type === "Image") assert.ok(n.aspect || n.h, "aspect or h: " + n.key);
    for (const k of ["w", "h"]) if (n[k] !== undefined) assert.ok([16, 24, 32, 40, 48, 64, 80, 96, 120, 160, 200, 240, 320].includes(n[k]), n.key + "." + k);
  }
  return countNodes(r.tree);
};

test("order, one autofocus on the red button, valid and within the limits", async () => {
  await load();
  const t = draw();
  assert.equal(t.immersive, true);
  assert.ok(!t.floatingActionButton);
  assert.deepEqual(find(t, "tvVcHome").children.map((n) => n.key), ["tvVcEntry",
    ...["seen", ...IDS].flatMap((id) => ["sign", "row", "wood"].map((k) => `tvVc-${id}-${k}`)), "tvVcMoodsT", "tvVcMood-row", "tvVcEnd"]);
  assert.deepEqual(nodes(t).filter((n) => n.autofocus).map((n) => n.key), ["tvVcWatch"]);
  console.log(`videoclub tv: ${valid(t)} nodes, depth ${depth(t)}`);
  valid(draw({}, null));
  valid(draw({ homeFailed: true }, null));
});

test("focus: boxes with a radius and their own key; every go remembers it; strips are real Rows", async () => {
  await load();
  const t = draw();
  const keys = stops(t).map((n) => n.key);
  for (const n of stops(t)) {
    assert.ok(["Stack", "Row"].includes(n.type) && n.radius && n.key, n.type + " " + n.key);
    if (typeof n.onTap === "object") assert.deepEqual(n.onTap.ui.map((o) => Object.keys(o)), [["focus"]], n.key);
    else assert.match(n.onTap, /^nav\./, n.key);
    if (n.onTap.go || n.onTap.event) assert.equal(n.onTap.ui[0].focus, n.key, n.key);
  }
  for (const s of nodes(t).filter((n) => n.type === "SingleChildScrollView" && n.direction === "horizontal")) {
    assert.ok(s.children.length === 1 && s.children[0].type === "Row" && s.children[0].children.length > 1, s.key);
  }
  assert.equal(find(t, "tvVcNav").type, "Row");
  assert.deepEqual(find(t, "tvVcBoxes").children.map((n) => n.key), ["h2", "h1", "h3", "h4"].map((i) => "tvVcHero-" + i));
  // the word without a section goes to the anime aisle's first box
  assert.equal(find(t, "tvVcNav-anime").onTap.ui[0].focus, "tvVc-anime-anime-1");
  assert.ok(find(t, "tvVc-anime-anime-1").onTap);
  await load(file({ at: 2000 }));
  assert.deepEqual(stops(draw()).map((n) => n.key), keys, "a newer file with the same titles: the same keys");
});

test("the entry: the words follow the focused box; the button plays the featured title and, with the dice, says it", async () => {
  await load();
  const t = draw();
  assert.deepEqual(nodes(t).filter((n) => n.focusSlot).map((n) => n.focusSlot), ["title", "subtitle"]);
  assert.equal(find(t, "tvVcSub").text, "Serie · Fantasía · Audio latino");
  const lead = find(t, "tvVcHero-h1").focusData;
  assert.deepEqual(find(t, "tvVcWatch").focusData, lead);
  assert.deepEqual(find(t, "tvVcDice").focusData, lead);
  assert.equal(find(t, "tvVcHero-h2").focusData.title, "Titulo h2");
  assert.equal(find(t, "tvVcWatch").onTap.go.play.id, "h1");
  assert.equal(find(t, "tvVcDice").onTap.event, "dice");
  assert.equal(find(t, "tvVc-terror-terror-1").tooltip, "Titulo terror-1 · Película · 2026");
  assert.equal(find(t, "tvVc-alquiladas-alquiladas-1-n").alt, "1");
  const en = draw({}, full(), { lang: "en" });
  assert.equal(find(en, "tvVcSub").textEn, "Series · Fantasía · Latin Spanish audio");
  assert.equal(find(en, "tvVcWatchT").textEn, "▶︎ Watch in Spanish");
});

test("a sticker with no picture is Kino's own text", async () => {
  const f = file();
  f.hero[0].sticker = "OTRA COSA";
  await load(f);
  assert.equal(find(draw(), "tvVcStickerT").text, "OTRA COSA");
  valid(draw());
});

test("no Telegram button on a TV, still on the phone", () => {
  const tg = { fab: true, welcome: false, url: "https://t.me/Kinoapptv", img: "https://raw.githubusercontent.com/a/b.jpg" };
  const tree = { type: "Scaffold", body: { type: "Column", key: "x", children: [] } };
  assert.equal(tgDecorate(tree, ctx("tv", CAPS, { tg })), tree);
  assert.equal(tgDecorate(tree, ctx("phone", CAPS, { tg })).floatingActionButton.key, "tgFab");
});

test("the file is asked for from the TV; without it the page is the videoclub from the rows; the menu has Reload", async () => {
  use(null);
  const t = draw();
  assert.ok(find(t, "tvVcHome") && !find(t, "tvRows"));
  assert.ok(!find(t, "tvVc-terror-row"));
  assert.equal(t.every.event, "homeTick");
  assert.ok(!draw({ vcTried: true }).every);
  use(file());
  assert.equal((await plugin.screenEvent({ name: "homeTick", state: {}, device: "tv" })).state.vcTried, true);
  clearTreeCache();
  assert.ok(find(draw(), "tvVc-terror-row"));
  assert.ok(find(menuView(ctx("tv", CAPS)), "menu-refresh"));
});

const REAL = new URL("../../diseno/videoclub.json", import.meta.url);
test("the real file plus the history: a valid screen", { skip: !existsSync(REAL) }, async () => {
  await load(readFileSync(REAL, "utf8"));
  const t = draw();
  console.log(`videoclub tv, real file: ${valid(t)} nodes, depth ${depth(t)}, copy ${Buffer.byteLength(globalThis.kino.storage.get("vc1"))} bytes`);
});
