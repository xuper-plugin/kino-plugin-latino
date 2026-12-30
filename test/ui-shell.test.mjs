// The Cine frame: the phone's floating pill and Search over Kino's immersive screen, the degraded merged bar of a Kino without the
// caps (Review Focus 5), the TV's top nav, the menu, the nav events and the sandbox's limits (no timers in src/).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { checkScreenTree } from "../sdk/screen.mjs";
import { shell, SECTIONS, navSection, isSection, snap, sp } from "../src/ui/shell.js";
import { menuView, fromOf } from "../src/ui/menu.js";
import { caps } from "../src/ui/caps.js";
import { homeView } from "../src/ui/home.js";
import { tvHomeView } from "../src/ui/tv.js";
import { ctx, ON, nodes, full } from "./helpers/cine.mjs";

const check = (tree) => checkScreenTree(tree, "es", undefined, { apiVersion: 35 });
const body = { type: "Column", key: "b", children: [{ type: "Text", key: "t", text: "x", textEn: "x" }] };

test("caps: reads the list and the insets, anything else is false / 0", () => {
  assert.deepEqual(caps({ caps: ["immersive", "focusLogo"], insets: { top: 30, bottom: -2, left: "x", right: 9999 } }), { immersive: true, focusDetails: false, searchHere: false, focusLogo: true, steadyTimers: false, insets: { top: 30, bottom: 0, left: 0, right: 400 } });
  assert.equal(caps(null).immersive, false);
});

test("phone, immersive: a floating pill LATINO that opens the menu, Reload and Search, all positioned clear of the insets", () => {
  const tree = shell(ctx("phone", ON), { section: "home", body });
  assert.equal(tree.immersive, true);
  const all = nodes(tree);
  const pill = all.find((n) => n.key === "menuPill");
  assert.equal(pill.onTap, "nav.menu");
  assert.equal(nodes(pill).find((n) => n.key === "wordmark").text, "LATINO");
  assert.equal(pill.positioned.top, 37 + 8);
  assert.equal(all.find((n) => n.key === "searchButton").onPressed.go.searchScreen, true);
  assert.equal(all.find((n) => n.key === "refreshButton").onPressed, "refreshHome");
  assert.ok(!all.some((n) => n.type === "AppBar"));
  assert.deepEqual(check(tree).dropped, []);
});

test("searchHere: Search opens Kino's search narrowed to Latino, with an empty box", () => {
  const tree = shell({ ...ctx("phone", ON), caps: [...ON, "searchHere"] }, { body });
  assert.deepEqual(nodes(tree).find((n) => n.key === "searchButton").onPressed, { go: { search: { q: "" } } });
});

for (const device of ["phone", "tv"]) {
  test(`${device} without caps (an older Kino): the degraded frame, nothing unreachable, no focusData, no immersive`, () => {
    const c = ctx(device, null);
    const tree = (device === "tv" ? tvHomeView : homeView)(c, full(), { section: "kind.m" });
    const text = JSON.stringify(tree);
    assert.ok(!tree.immersive && !text.includes("focusData") && !text.includes("focusSlot"));
    const all = nodes(tree);
    if (device === "phone") {
      assert.equal(tree.appBar.mergeWithKinoBar, true);
      const acts = tree.appBar.actions.map((a) => a.key);
      assert.deepEqual(acts, ["menuButton", "refreshButton", "searchButton", "settingsButton"]);
      assert.equal(tree.appBar.title.text, "LATINO");
    } else assert.ok(all.some((n) => n.type === "tabs"));
    assert.deepEqual(check(tree).dropped, []);
  });
}

test("the menu lists every destination and Ajustes, marks where it was opened and returns there with Back", () => {
  const tree = menuView(ctx("phone", ON, { from: "kind.s" }));
  const tiles = nodes(tree).filter((n) => n.type === "ListTile");
  assert.deepEqual(tiles.map((t) => t.onTap), ["nav.home", "nav.kind.m", "nav.kind.s", "nav.seen", "refreshHome", "openSettings"]);
  assert.ok(tiles[2].trailing && !tiles[0].trailing);
  assert.equal(tree.onBack, "nav.kind.s");
  assert.equal(fromOf({ from: "bogus" }), "home");
  assert.deepEqual(check(tree).dropped, []);
});

test("sections: Inicio, Películas, Series, Seguir viendo; nav events name them; no Explorar, no categories", () => {
  assert.deepEqual(SECTIONS.map((s) => s.id), ["home", "kind.m", "kind.s", "seen"]);
  assert.equal(navSection("nav.kind.m"), "kind.m");
  assert.equal(navSection("nav.explore"), null);
  assert.equal(navSection("nav.cat.1"), null);
  assert.equal(isSection("menu"), true);
  assert.equal(isSection("explore"), false);
});

test("sizes and spacing come from Kino's scales", () => {
  assert.equal(snap(100), 120);
  assert.equal(sp(10), 12);
  assert.equal(sp(100), 48);
});

test("src/ has no setTimeout / clearTimeout (Kino's sandbox lacks them)", () => {
  const walk = (d) => readdirSync(d).flatMap((n) => { const p = d + "/" + n; return statSync(p).isDirectory() ? walk(p) : p.endsWith(".js") ? [p] : []; });
  for (const f of walk(new URL("../src", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"))) {
    assert.ok(!/\b(setTimeout|clearTimeout)\b/.test(readFileSync(f, "utf8").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "")), f);
  }
});
