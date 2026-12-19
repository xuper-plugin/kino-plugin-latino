// The welcome: a voluntary invitation to support; "Ingresar" lets the person in with no payment and no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkScreenTree } from "../sdk/screen.mjs";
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

test("the welcome passes the SDK check, phone and TV: voluntary support, Ko-fi, Cafecito, QR on TV, and Ingresar", async () => {
  setup();
  for (const device of ["phone", "tv"]) {
    const tree = await screen({ device, state: {}, installed });
    const bad = checkScreenTree(tree, "es");
    assert.ok(bad === undefined || bad === null || bad === true || (Array.isArray(bad) ? bad.length === 0 : !bad.error), JSON.stringify(bad));
    const s = JSON.stringify(tree);
    if (device === "tv") { assert.doesNotMatch(s, /"pwKofi"|"pwCafecito"|"pwMark"/); assert.ok(s.indexOf('"pwEnter"') < s.indexOf('"pwQrs"')); }
    else { assert.match(s, /"pwKofi"/); assert.match(s, /"pwCafecito"/); }
    assert.match(s, /Apoyar es voluntario/);
    assert.match(s, /"labelText":"Ingresar"/);
    assert.doesNotMatch(s, /"enabled":false/);
    assert.equal(/QrImage/.test(s), device === "tv");
    if (device === "tv") assert.equal((s.match(/"type":"QrImage"[^}]*"size":"medium"/g) || []).length, 2);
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
