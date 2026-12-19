// The Telegram welcome and floating button (std/telegram.js) around Latino's own supporter welcome: that welcome goes first,
// the Telegram one waits for a later opening over the drawn home.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkScreenTree } from "../sdk/screen.mjs";
import { screen, screenEvent } from "../src/plugin.js";
import { RESOLVER_REPO } from "../src/resolve-door.js";
import { fakeKino } from "./helpers/fakeKino.mjs";

test.before(() => { globalThis.__realSupporter = true; });
test.after(() => { delete globalThis.__realSupporter; delete globalThis.kino; });

const CONFIG = "https://raw.githubusercontent.com/xuper-plugin/kino-assets/main/config.json";
const ON = { enabled: true, welcome: true, button: true, welcomeVersion: 1, url: "https://t.me/Kinoapptv",
  imageTv: "https://raw.githubusercontent.com/xuper-plugin/kino-assets/main/telegram/welcome-tv.jpg",
  imagePhone: "https://raw.githubusercontent.com/xuper-plugin/kino-assets/main/telegram/welcome-phone.jpg", exclude: [] };
const installed = { [RESOLVER_REPO]: true };
const main = { name: "main", params: {} };
let kino;
const setup = (telegram = ON) => {
  ({ kino } = fakeKino({ fetch: async (url) => String(url) === CONFIG && telegram
    ? { status: 200, body: JSON.stringify({ telegram }) } : { status: 503, body: "no" } }));
  globalThis.kino = kino;
};
const ev = (name, extra = {}) => screenEvent({ name, state: {}, route: main, device: "phone", installed, ...extra });
const welcome = (a) => !!(a && a.state && a.state.tg && a.state.tg.welcome); // 1.2.0: state, never a pop-up (`ui`)
const has = (t, f) => JSON.stringify(t).includes(f);

test("the supporter welcome goes first: no switch read, nothing from Telegram over it", async () => {
  setup();
  const a = await ev("open");
  assert.ok(!welcome(a));
  assert.equal(a.state.tg, undefined);
});

test("Ingresar opens the home with the button but without the welcome; the next opening shows the welcome once", async () => {
  setup();
  const first = await ev("pwEnter");
  assert.ok(!welcome(first));
  assert.equal(first.state.tg.fab, true);
  const tree = await screen({ state: { ...first.state, homeLoad: false }, device: "phone", installed, route: main });
  assert.ok(has(tree, "FloatingActionButton") || has(tree, '"fab"'));
  for (const device of ["phone", "tv"]) {
    assert.equal(checkScreenTree(await screen({ state: { ...first.state, homeLoad: false }, device, installed, route: main }), { device }).dropped.length, 0);
  }
  assert.ok(!has(await screen({ state: { ...first.state, homeLoad: false, section: "kind.s" }, device: "phone", installed, route: main }), "FloatingActionButton"), "home only");
  const second = await ev("open");
  assert.ok(welcome(second));
  assert.equal(second.ui, undefined, "no pop-up");
  for (const device of ["phone", "tv"]) {
    const drawn = await screen({ state: { ...second.state, homeLoad: false }, device, installed, route: main });
    assert.equal(drawn.body && drawn.body.key, "tgWelcome", "the home is the welcome while due");
    assert.equal(checkScreenTree(drawn, { device }).dropped.length, 0);
  }
  assert.equal(JSON.parse(kino.storage.get("tgSeen") || "null"), null, "open does not mark it seen");
  const closed = await ev("tgJoin", { state: second.state, arg: "close" });
  assert.equal(closed.state.tg.welcome, false);
  assert.ok(JSON.parse(kino.storage.get("tgSeen")).at > 0);
  assert.ok(!welcome(await ev("open")), "once per device");
});

test("switch off or unreadable: nothing", async () => {
  for (const cfg of [{ ...ON, enabled: false }, null]) {
    setup(cfg);
    await ev("pwEnter");
    const a = await ev("open");
    assert.ok(!welcome(a));
    assert.ok(!a.state.tg);
  }
});

test("tgJoin opens Telegram", async () => {
  setup();
  const a = await ev("pwEnter");
  const j = await ev("tgJoin", { state: a.state, arg: "join" });
  assert.equal(j.go.url.href, "https://t.me/Kinoapptv");
  assert.match(j.go.url.title, /grupo de Telegram oficial de Kino/);
});

test("round 3: a later opening allows the welcome whatever the resolver gate says (it is only drawn with the home)", async () => {
  setup();
  await ev("pwEnter");
  assert.ok(welcome(await ev("open", { installed: {} })));
});
