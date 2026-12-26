// The welcome: a voluntary invitation to support; its red button (the pwEnter event, "Ingresar" below) lets the person in with no payment and no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkScreenTree, countNodes } from "../sdk/screen.mjs";
import { nodes, depth } from "./helpers/cine.mjs";
import { home, search, resolve, screen, screenEvent } from "../src/plugin.js";
import { RESOLVER_REPO } from "../src/resolve-door.js";
import { fakeKino } from "./helpers/fakeKino.mjs";

test.before(() => { globalThis.__realSupporter = true; });
test.after(() => { delete globalThis.__realSupporter; delete globalThis.kino; });

function setup() {
  const calls = [];
  const { kino } = fakeKino({ fetch: async (url) => { calls.push(String(url)); return { status: 404, body: "no" }; } });
  globalThis.kino = kino;
  return { kino: globalThis.kino, calls };
}
const installed = { [RESOLVER_REPO]: true };

test("Ingresar lets the person in at once, with no request (but the Telegram switch)", async () => {
  const { kino, calls } = setup();
  await screenEvent({ name: "pwEnter", state: {} });
  assert.ok(JSON.parse(kino.storage.get("supporter")).at > 0);
  assert.deepEqual(calls.filter((u) => !u.endsWith("/kino-assets/main/config.json")), [], "only the Telegram switch may be read");
  assert.doesNotMatch(JSON.stringify(await screen({ state: {}, device: "phone", installed })), /"pwEnter"/, "the welcome is gone");
});

test("before Ingresar: home and search are empty, but resolve still plays (no catalog to download)", async () => {
  setup();
  assert.deepEqual(await home(), []);
  assert.deepEqual(await search("peli"), []);
  await assert.rejects(() => resolve("not-a-ref"), (e) => e.code !== "permission_denied");
});

const INSETS = { top: 24, bottom: 48, left: 0, right: 0 };
const size = (widthClass, heightClass, orientation = "portrait") => ({ widthClass, heightClass, orientation });
const SHAPES = {
  "compact 360x640": { device: "phone", caps: ["immersive"], insets: INSETS, size: size("compact", "medium") },
  "393x873": { device: "phone", caps: ["immersive"], insets: INSETS, size: size("compact", "medium") },
  "old Kino": { device: "phone" },
  landscape: { device: "phone", caps: ["immersive"], insets: INSETS, size: size("medium", "compact", "landscape") },
  tablet: { device: "phone", caps: ["immersive"], insets: INSETS, size: size("expanded", "expanded", "landscape") },
  tv: { device: "tv", size: size("expanded", "medium", "landscape") },
  "tv immersive": { device: "tv", caps: ["immersive"], size: size("expanded", "medium", "landscape") },
};

test("the welcome is valid for Kino, with nothing dropped, in every device shape and both languages", async () => {
  for (const lang of ["es", "en"]) for (const [name, shape] of Object.entries(SHAPES)) {
    const { kino } = setup();
    kino.lang = lang;
    const tree = await screen({ ...shape, lang, state: {}, installed });
    const r = checkScreenTree(tree, lang, undefined, { apiVersion: 35 });
    assert.deepEqual(r.dropped, [], name);
    assert.ok(countNodes(r.tree) <= 60 && depth(tree) <= 10, `${name}: ${countNodes(r.tree)} nodes, depth ${depth(tree)}`);
    if (lang === "es" && /^(393|tv imm)/.test(name)) console.log(`welcome ${name}: ${countNodes(r.tree)} nodes, depth ${depth(tree)}`);
    const all = nodes(tree);
    const keys = all.map((n) => n.key).filter(Boolean);
    assert.equal(new Set(keys).size, keys.length, name);
    for (const n of all.filter((x) => x.type === "Image")) assert.ok((n.aspect || n.h) && !n.onTap && !n.onPressed, `${name}: ${n.key}`);
    const tv = shape.device === "tv";
    const taps = all.filter((n) => n.onTap);
    assert.deepEqual(taps.map((n) => n.onTap), tv ? ["pwEnter"] : ["pwKofi", "pwCafecito", "pwEnter"], name);
    for (const n of taps) assert.ok(["Stack", "Row"].includes(n.type) && n.radius && n.key, name);
    assert.deepEqual(all.filter((n) => n.autofocus).map((n) => n.key), tv ? ["pwEnter"] : [], name);
    const codes = all.filter((n) => n.type === "QrImage");
    assert.deepEqual(codes.map((n) => n.value), tv ? ["https://ko-fi.com/xuperplugins", "https://cafecito.app/xuperpluginx"] : [], name);
    for (const n of codes) assert.ok(n.positioned.width >= 184 && n.positioned.height >= 184, name);
    const said = all.flatMap((n) => [n.text, n.textEn, n.alt, n.altEn, n.labelText, n.labelTextEn]).filter(Boolean).join(" ");
    assert.doesNotMatch(said, /cuota|alquil|cobr|\bpag[ao]|suscri|\brent|\bfee\b|\bpay|subscri/i);
    assert.match(said, /voluntario, desde 1 dólar.*|voluntary, from 1 dollar/);
    const side = shape.device !== "tv" && shape.size && shape.size.heightClass === "compact"; // a phone on its side draws no card
    if (!side) assert.match(said, /Entrada: gratis/);
    if (!side) assert.match(said, /Entry: free/);
    assert.equal(!!tree.immersive, !!shape.caps, name);
    assert.equal(!!tree.appBar, !tv && !shape.caps, name);
  }
});

test("the support buttons open Ko-fi or Cafecito and change nothing else", async () => {
  const { kino } = setup();
  assert.deepEqual(await screenEvent({ name: "pwKofi", state: {} }), { go: { url: { href: "https://ko-fi.com/xuperplugins", title: "Latino" } } });
  assert.equal((await screenEvent({ name: "pwCafecito", state: {} })).go.url.href, "https://cafecito.app/xuperpluginx");
  assert.equal(kino.storage.get("supporter"), null);
});

test("the welcome opens with the focus on Ingresar; after entering, open loads the home", async () => {
  setup();
  assert.equal((await screenEvent({ name: "open", state: {} })).focus, "pwEnter");
  await screenEvent({ name: "pwEnter", state: {} });
  assert.equal((await screenEvent({ name: "open", state: {} })).focus, undefined);
});

test("open over the resolver gate or Ajustes does not ask for the welcome's focus", async () => {
  setup();
  assert.equal((await screenEvent({ name: "open", state: {}, installed: {} })).focus, undefined);
  assert.equal((await screenEvent({ name: "open", state: {}, installed, route: { name: "settings" } })).focus, undefined);
  assert.equal((await screenEvent({ name: "open", state: {}, installed })).focus, "pwEnter");
});

test("Review Focus 4: Ajustes and the resolver's install gate are reachable without the supporter flag", async () => {
  const { kino } = setup();
  const settings = JSON.stringify(await screen({ state: {}, device: "phone", installed, route: { name: "settings" } }));
  assert.doesNotMatch(settings, /"pwEnter"/);
  const gate = JSON.stringify(await screen({ state: {}, device: "phone", installed: {} }));
  assert.doesNotMatch(gate, /"pwEnter"/);
  assert.equal(kino.storage.get("supporter"), null);
});

test("live sports are blocked before Ingresar and unchanged after", async () => {
  setup();
  const { liveCategories } = await import("../src/plugin.js");
  assert.deepEqual(await liveCategories(), []);
  await screenEvent({ name: "pwEnter", state: {} });
  const out = await liveCategories();
  assert.ok(out.length === 1 && out[0].playlist.format === "m3u");
});

test("a storage failure on Ingresar still lets the person in for the session", async () => {
  const { kino } = setup();
  const real = globalThis.kino;
  globalThis.kino = { ...real, storage: { ...real.storage, set: () => { throw new Error("full"); } } };
  assert.doesNotMatch(JSON.stringify(await screenEvent({ name: "pwEnter", state: {} })), /pwEnter/);
  assert.deepEqual(await home().then(() => 1), 1);
  assert.equal((await screenEvent({ name: "open", state: {} })).focus, undefined);
});
