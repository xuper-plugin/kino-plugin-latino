// The sections (Inicio / Películas / Series / Seguir viendo), the home data loaded from the snapshot (and its failures), and the plugin's
// screen / screenEvent routing: the Cine for the catalog, std for the resolver gate and Ajustes. Review Focus 1, 2, 3.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { checkScreenTree, countNodes } from "../sdk/screen.mjs";
import { sectionData, sectionView, seenView, sectionTree, clearTreeCache } from "../src/ui/section.js";
import { homeView } from "../src/ui/home.js";
import { tvHomeView } from "../src/ui/tv.js";
import { resetHome, readHome, loadHome, homeStale, limits } from "../src/data/home.js";
import * as plugin from "../src/plugin.js";
import { ctx, ON, nodes, card, row, range, full, snapshotFiles, snapshotKino } from "./helpers/cine.mjs";
import { fakeKino } from "./helpers/fakeKino.mjs";

const RESOLVER = "xuper-plugin/kino-plugin-kino-resolver";
const installed = { [RESOLVER]: true };
const check = (tree) => checkScreenTree(tree, "es", undefined, { apiVersion: 35 });
afterEach(() => { resetHome(); clearTreeCache(); globalThis.kino = undefined; }); // not `delete`: it would remove test/preload.mjs's supporter hook

test("a kind section is its tab's rows after the history of that kind; Series has no mood tiles", () => {
  const m = sectionData(full(), "kind.m");
  assert.deepEqual(m.rows.map((r) => r.id), ["seen", "top10", "lm-movies", "g-drama-movie"]);
  assert.ok(m.rows[0].items.every((c) => c.kind === "movie") && m.rows[0].items.length === 1);
  const s = sectionData(full(), "kind.s");
  assert.deepEqual(s.rows.map((r) => r.id), ["seen", "lm-series", "g-drama-tv"]);
  assert.equal(s.noMoods, true);
  assert.equal(sectionData(null, "kind.m"), null);
  assert.equal(sectionData(full(), "nope"), null);
  assert.equal(sectionData(full(), "home").rows.length, 5);
});

test("an empty section says so; Seguir viendo is a grid with its own empty and loading text", () => {
  const d = full({ s: { rows: [], fresh: [] }, rows: [] });
  assert.ok(nodes(sectionView(ctx("phone", ON), d, "kind.s")).some((n) => n.key === "sectionEmpty"));
  const grid = nodes(seenView(ctx("phone", ON), full())).find((n) => n.type === "titleGrid");
  assert.equal(grid.items.length, 2);
  assert.ok(nodes(seenView(ctx("phone", ON), full({ rows: [] }))).some((n) => n.key === "seenEmpty"));
  assert.ok(nodes(seenView(ctx("phone", ON), null)).some((n) => n.key === "seenSkeleton"));
});

for (const device of ["phone", "tv"]) {
  for (const [label, caps] of [["caps on", ON], ["caps off", null]]) {
    test(`${device}, ${label}: every section is a valid tree and the same data gives the same tree object (cache)`, () => {
      for (const k of ["home", "kind.m", "kind.s", "seen", "bogus"]) {
        const c = ctx(device, caps);
        const d = full();
        const tree = sectionTree(c, d, k);
        assert.deepEqual(check(tree).dropped, [], k);
        assert.equal(sectionTree(c, d, k), tree, k + ": revisit");
      }
    });
  }
}

test("Review Focus 3: a card with no ids, no backdrop and no logo is drawn; its focusData has no backdrop and no logo", () => {
  const bare = { id: "g1", ref: "lm:1:movie:x", title: "Sin nada", kind: "movie" };
  const d = full({ rows: [row("top10", "Top 10", range(1, 6).map((i) => card(i)).concat(bare)), row("g-kids-tv", "Infantil", [bare, card(2, { nob: true })], "genre:kids:tv")] });
  const rows = (c) => (c.device === "tv" ? tvHomeView : homeView)(c, d, { section: "kind.m" });
  const tree = rows(ctx("tv", [...ON, "focusLogo"]));
  assert.deepEqual(check(tree).dropped, []);
  const n = nodes(tree).find((x) => x.type === "titleCard" && x.item.id === "g1");
  assert.equal(n.focusData.logo, undefined);
  assert.equal(n.focusData.backdrop, undefined);
  assert.deepEqual(check(rows(ctx("phone", ON))).dropped, []);
});

test("Review Focus 2: a snapshot with 25 rows of 24 titles per tab stays well under 600 nodes on the TV and the phone", async () => {
  const big = (tab, kind) => ({ v: 1, tab, at: Date.now(), rows: [
    { id: "top10", title: "Top 10", items: range(1, 10).map((i) => ({ ...card(i, { kind }), id: tab + "-t" + i, ids: { tmdb: i } })) },
    ...range(1, 25).map((r) => ({ id: "r" + r, title: "Fila " + r, ref: "latest:lamovie:movie", items: range(1, 24).map((i) => ({ ...card(r * 100 + i, { kind }), id: `${tab}-${r}-${i}` })) }))] });
  const { kino } = snapshotKino({ files: { inicio: big("inicio", "movie"), peliculas: big("peliculas", "movie"), series: big("series", "series") } });
  globalThis.kino = kino;
  const data = await loadHome();
  for (const k of ["home", "kind.m", "kind.s"]) for (const device of ["tv", "phone"]) for (const caps of [ON, null]) {
    const r = check(sectionTree(ctx(device, caps), data, k));
    assert.deepEqual(r.dropped, []);
    assert.ok(countNodes(r.tree) < 560, `${k} ${device} ${caps ? "caps" : "nocaps"}: ${countNodes(r.tree)}`);
    if (device === "tv" && caps) console.log(`big snapshot, ${k} tv: ${countNodes(r.tree)} nodes`);
  }
  assert.ok(data.rows.filter((r) => r.id !== "top10").length <= 10);
});

test("the real snapshot files: loaded, every section a valid tree, node counts measured", async () => {
  const { kino } = snapshotKino();
  globalThis.kino = kino;
  const data = await loadHome();
  assert.ok(data.rows.length >= 5 && data.m.rows.length >= 5 && data.s.rows.length >= 5);
  assert.ok(data.genre && Object.keys(data.genre).length > 20);
  assert.ok(Object.values(data.lang).every((l) => /^[LES]+$/.test(l)));
  for (const device of ["tv", "phone"]) for (const k of ["home", "kind.m", "kind.s"]) {
    const r = check(sectionTree(ctx(device, ON), data, k));
    assert.deepEqual(r.dropped, []);
    console.log(`real snapshot ${k} ${device}: ${countNodes(r.tree)} nodes`);
  }
});

test("loadHome: kept in kino.storage (a new sandbox reads it), fresh data is not fetched again, a play moves only the history", async () => {
  const { kino, calls } = snapshotKino();
  globalThis.kino = kino;
  assert.equal(homeStale(), true);
  await loadHome();
  assert.equal(calls.length, 3);
  assert.equal(homeStale(), false);
  resetHome();
  assert.ok(readHome() && readHome().rows.length, "from kino.storage");
  const first = readHome().m.rows[0].items[0];
  kino.storage.set("recent1", JSON.stringify([first.ref]));
  assert.equal(homeStale(), true, "the history moved");
  const d = await loadHome();
  assert.equal(calls.length, 3, "no network for that");
  assert.equal(d.rows[0].id, "seen");
  assert.equal(d.rows[0].items[0].ref, first.ref);
  assert.equal(homeStale(), false);
  await loadHome({ force: true });
  assert.equal(calls.length, 6, "Reload reads the snapshot again");
});

test("loadHome: a tab whose snapshot fails keeps its older rows; a failure of all with nothing kept throws", async () => {
  const good = snapshotKino();
  globalThis.kino = good.kino;
  await loadHome();
  const before = readHome();
  const bad = fakeKino({ fetch: () => ({ status: 500, body: "" }) });
  // same storage file: reuse the kept copy under a failing network
  bad.kino.storage.set("ui1:home", good.kino.storage.get("ui1:home"));
  globalThis.kino = bad.kino;
  resetHome();
  const again = await loadHome({ force: true });
  assert.equal(again.m.rows.length, before.m.rows.length);
  assert.ok(again.at >= before.at, "marked as read now: it is not asked again on every draw");
  // Review Focus 1: nothing kept and no network
  globalThis.kino = fakeKino({ fetch: () => { throw new Error("offline"); } }).kino;
  resetHome();
  await assert.rejects(() => loadHome(), /home: no snapshot/);
});

test("Review Focus 1: first run with no snapshot and no network: skeleton and a timer, then the Retry banner; never an invalid tree", async () => {
  globalThis.kino = fakeKino({ fetch: () => { throw new Error("offline"); } }).kino;
  const c = (extra = {}) => ({ device: "phone", installed, caps: ON, insets: { top: 30, bottom: 20, left: 0, right: 0 }, route: { name: "main" }, state: {}, ...extra });
  const first = await plugin.screen(c());
  assert.deepEqual(check(first).dropped, []);
  assert.ok(first.every, "a timer loads it");
  assert.ok(nodes(first).some((n) => n.type === "Skeleton"));
  const opened = await plugin.screenEvent({ name: "open", state: {}, device: "phone" });
  assert.equal(opened.state.homeLoad, true);
  const tick = await plugin.screenEvent({ name: "homeTick", state: { homeLoad: true }, device: "phone" });
  assert.deepEqual(tick.state, { vcTried: true, homeLoad: false, homeFailed: true, homeForce: false });
  const failed = await plugin.screen(c({ state: tick.state }));
  assert.deepEqual(check(failed).dropped, []);
  assert.ok(nodes(failed).some((n) => n.key === "loadFailed" && n.action.onTap === "homeRetry"));
  assert.equal(failed.every.event, "homeRetry", "asked again after a few minutes");
  const retry = await plugin.screenEvent({ name: "homeRetry", state: tick.state });
  assert.equal(retry.state.homeLoad, true);
  assert.equal(retry.state.homeGen, 1);
  assert.deepEqual(check(await plugin.screen(c({ state: retry.state }))).dropped, []);
  assert.equal((await plugin.screenEvent({ name: "homeTick.1", state: retry.state })).state.homeFailed, true, "any generation of the timer");
});

test("plugin.screen: the Cine once the resolver is there; std's gate before; std's Ajustes on the settings route", async () => {
  const { kino } = snapshotKino();
  globalThis.kino = kino;
  await loadHome();
  const base = { device: "phone", state: {}, caps: ON, insets: { top: 30, bottom: 20, left: 0, right: 0 } };
  const gate = await plugin.screen({ ...base, installed: {} });
  assert.ok(nodes(gate).some((n) => n.key === "installResolver"));
  const cine = await plugin.screen({ ...base, installed });
  assert.ok(nodes(cine).some((n) => n.key === "vcWall"));
  const settings = await plugin.screen({ ...base, installed, route: { name: "settings" } });
  assert.ok(!nodes(settings).some((n) => n.key === "menuPill") && settings.appBar);
  assert.ok(nodes(await plugin.screen({ ...base, installed, state: { section: "kind.s" } })).some((n) => n.key === "menuPill"));
  assert.ok(nodes(await plugin.screen({ ...base, installed, state: { section: "menu", from: "kind.s" } })).some((n) => n.key === "menu"));
  assert.ok(nodes(await plugin.screen({ ...base, installed, state: { section: "zzz" } })).some((n) => n.key === "home-scroll"), "a stale section is the first one");
  const tv = await plugin.screen({ ...base, device: "tv", installed });
  assert.ok(nodes(tv).some((n) => n.key === "tvVcWall"));
});

test("plugin.screenEvent: nav.*, the TV's tabs, the menu's Back, Reload, Ajustes through std", async () => {
  const { kino } = snapshotKino();
  globalThis.kino = kino;
  await loadHome();
  const ev = (o) => plugin.screenEvent({ state: {}, device: "phone", ...o });
  assert.equal((await ev({ name: "nav.kind.m" })).state.section, "kind.m");
  assert.equal((await ev({ name: "nav", value: "kind.s" })).state.section, "kind.s");
  const menu = await ev({ name: "nav.menu", state: { section: "kind.s" } });
  assert.deepEqual([menu.state.section, menu.state.from], ["menu", "kind.s"]);
  const reopened = await ev({ name: "nav.menu", state: { section: "menu", from: "kind.m" } });
  assert.equal(reopened.state.from, "kind.m");
  const reload = await ev({ name: "refreshHome" });
  assert.deepEqual([reload.state.homeLoad, reload.state.homeForce], [true, true]);
  assert.ok(reload.toast);
  const tick = await ev({ name: "homeTick", state: { homeLoad: true, homeForce: true } });
  assert.deepEqual(tick.state, { vcTried: true, homeLoad: false, homeFailed: false, homeForce: false });
  assert.deepEqual(await ev({ name: "openSettings" }), { route: { push: "settings" }, state: { fromBrowse: true } });
  const pop = await ev({ name: "nav.home", route: { name: "settings" }, state: { section: "home" } });
  assert.deepEqual(pop.route, { pop: true });
  assert.deepEqual(await ev({ name: "close_screen" }), { close: true });
  assert.deepEqual(await ev({ name: "unknown" }), {});
});

test("a stale draw (the history moved) asks for a load once, not while a load or the failure banner is up", async () => {
  const { kino } = snapshotKino();
  globalThis.kino = kino;
  await loadHome();
  kino.storage.set("recent1", JSON.stringify(["m:603"]));
  const c = (state) => ({ device: "phone", installed, caps: ON, insets: { top: 0, bottom: 0, left: 0, right: 0 }, state });
  assert.ok((await plugin.screen(c({}))).every);
  assert.ok((await plugin.screen(c({ homeLoad: true }))).every);
  assert.ok(!(await plugin.screen(c({ homeFailed: true }))).every);
});

test("the kept copy: UTF-8 bytes under the cap with the real snapshot, no TTL, no `fresh`, all of Inicio's rows, and std's unused tab copies removed", async () => {
  // the real snapshot as the GitHub Action enriches it: imdb id + logo on every card with a tmdb id, and a Top 10 row of 10
  const files = snapshotFiles();
  for (const f of Object.values(files)) {
    for (const r of f.rows) for (const c of r.items) if (c.ids && c.ids.tmdb) { c.ids.imdb = "tt" + String(c.ids.tmdb).padStart(7, "0"); c.logo = "https://image.tmdb.org/t/p/w500/" + "a".repeat(27) + ".png"; }
    f.rows.unshift({ id: "top10", title: "Top 10", items: f.rows.flatMap((r) => r.items).filter((c) => c.ids && c.ids.imdb).slice(0, 10) });
  }
  const base = snapshotKino({ files }).kino;
  const sets = [];
  const set = (k, v, o) => { sets.push([k, o]); return base.storage.set(k, v, o); };
  const kino = { ...base, storage: { get: (k) => base.storage.get(k), set, remove: (k) => base.storage.remove(k) } };
  globalThis.kino = kino;
  for (const k of ["browse1:inicio", "browse1:peliculas", "browse1:series", "browseTab", "std:inflight"]) set(k, "x".repeat(10));
  const d = await loadHome();
  const text = kino.storage.get("ui1:home");
  assert.ok(Buffer.byteLength(text) <= 90000 && Buffer.byteLength(text) <= limits.maxBytes, "bytes " + Buffer.byteLength(text));
  console.log(`kept copy: ${Buffer.byteLength(text)} bytes`);
  assert.ok(!JSON.parse(text).partial, "the enriched snapshot is kept whole, not cut to a partial copy");
  assert.equal(sets.find(([k]) => k === "ui1:home")[1], undefined, "never dropped for its age");
  assert.ok(!text.includes('"fresh"') && !text.includes('"seen"'));
  for (const k of ["browse1:inicio", "browse1:peliculas", "browse1:series", "browseTab"]) assert.equal(kino.storage.get(k), null, k);
  assert.equal(kino.storage.get("std:inflight"), "xxxxxxxxxx", "nothing else of std is touched");
  assert.equal(d.rows.filter((r) => r.id !== "seen" && r.id !== "top10").length, 10, "Inicio keeps its ten snapshot rows");
  resetHome();
  const back = readHome();
  assert.equal(back.rows.length, d.rows.length);
  assert.equal(back.fresh.length, d.fresh.length, "fresh is rebuilt from the rows");
  assert.deepEqual(back.m.rows.map((r) => r.id), d.m.rows.map((r) => r.id));
});

test("loadHome settles inside its budget when the network hangs (Kino cuts an event at 20 s): it throws, so the Retry banner shows", async () => {
  const hang = () => new Promise(() => {}); // never answers, ignores timeoutMs
  const { kino } = fakeKino({ fetch: hang, extra: { sleep: (ms) => new Promise((r) => setTimeout(r, ms)) } });
  globalThis.kino = kino;
  const saved = limits.loadMs;
  limits.loadMs = 1200;
  try {
    const t = Date.now();
    const tick = await plugin.screenEvent({ name: "homeTick", state: { homeLoad: true }, device: "phone" });
    const took = Date.now() - t;
    assert.deepEqual(tick.state, { vcTried: true, homeLoad: false, homeFailed: true, homeForce: false });
    assert.ok(took < 2500, "took " + took);
  } finally { limits.loadMs = saved; }
});
