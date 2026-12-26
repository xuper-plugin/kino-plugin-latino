// The Cine home on the phone: the hero carousel edge to edge under the floating pill and Search, then the rows. It is a pure view
// of `data` (src/data/home.js loads it by an event); without data it draws skeletons, or a retry banner when the load failed.
import { caps } from "./caps.js";
import { shell, snap, sp } from "./shell.js";
import { heroSlides, heroView, heroSkeleton } from "./hero.js";
import { homeRows } from "./rows.js";
import { readVideoclub, videoclubStale } from "../data/videoclub.js";
import { videoclubBody } from "./videoclub.js";

export const HOME_TICK = "homeTick"; // the timer event that loads the data (a state flag `homeLoad` keeps it running)
export const HOME_RETRY = "homeRetry";
export const PIN_YES = "pinYes";
export const PIN_NO = "pinNo";
/** Once, on a phone: invite the person to pin Latino to Android's home screen. */
const pinned = () => { try { return !!globalThis.kino.storage.get("pin1"); } catch { return true; } };
/** Whether videoclub.json (the phone's Inicio) is still to be asked for on this screen: once, when the copy is old or missing. */
export const askVideoclub = (ctx) => { const s = (ctx && ctx.state) || {}; return !(ctx && ctx.device === "tv") && !s.vcTried && !s.homeFailed && videoclubStale(); };
const LOAD_MS = 1000; // Kino's shortest timer

const gen = (state) => { const n = Math.trunc(Number(state && state.homeGen)); return Number.isFinite(n) && n > 0 ? n : 0; };
/**
 * The load timer's event name: Retry gives it a new one ("homeTick", then "homeTick.<n>"), as Kino switches a timer off by name
 * after failed ticks. A name is ^[A-Za-z0-9._~-]{1,128}$.
 */
export const homeTickEvent = (state) => (gen(state) > 0 ? `${HOME_TICK}.${gen(state)}` : HOME_TICK);
/** Whether [name] is a load timer's event (any generation). */
export const isHomeTick = (name) => /^homeTick(\.\d+)?$/.test(String(name));
/** The next generation of the timer's name, for Retry. */
export const nextHomeGen = (state) => gen(state) + 1;

/** The root fields of a home screen: the load timer while `state.homeLoad` is set, or `waiting` (no data and no failure: a draw that never had one asked for). */
export const loadRoot = (state, waiting = false) => (state && state.homeLoad) || waiting ? { every: { ms: LOAD_MS, event: homeTickEvent(state) } } : {};

const railSkeleton = (n) => ({ type: "Column", key: "skel" + n, gap: 8, children: [
  { type: "Skeleton", key: `skelT${n}`, shape: "line", width: 120 },
  { type: "Row", key: `skelR${n}`, gap: 12, children: [1, 2, 3].map((i) => ({ type: "Skeleton", key: `sk${n}c${i}`, shape: "card", flex: 1 })) },
] });

/** The root fields of a section's screen: the load timer, and Back to the first section from any other one. */
export const sectionRoot = (state, section, waiting = false) => ({ ...loadRoot(state, waiting), ...(section === "home" ? {} : { onBack: "nav.home" }) });

/** The home screen for [ctx] from [data] (or null while it is not in). `section` / `kind` let the sections reuse it. */
export function homeView(ctx, data, { section = "home", kind } = {}) {
  const c = caps(ctx);
  const state = (ctx && ctx.state) || {};
  // A padding is on Kino's spacing scale (at most 48 dp): the rows clear a side inset of up to 48 dp, with the 16 dp margin only up
  // to 32 (more than 48 dp is not a cutout any phone reports; the hero's text is positioned, so it clears whatever the inset is).
  const side = { top: 0, bottom: 0, start: sp(16 + c.insets.left), end: sp(16 + c.insets.right) };
  const slides = data ? heroSlides(data, kind) : [];
  const failed = !data && state.homeFailed === true;
  const head = slides.length ? heroView(ctx, slides) : data || failed ? { type: "Spacer", key: "heroGap", h: snap(c.insets.top + 56) } : heroSkeleton();
  const rows = [...(data ? homeRows(data, kind)
    : failed ? [{ type: "MaterialBanner", key: "loadFailed", role: "error", text: "No pudimos cargar el catálogo.", textEn: "We could not load the catalog.",
      action: { label: "Reintentar", labelEn: "Retry", onTap: HOME_RETRY } }]
      : [railSkeleton(1), railSkeleton(2)])];
  const body = { type: "SingleChildScrollView", key: "home-scroll", ...(c.immersive || (ctx && ctx.device === "tv") ? { positioned: { top: 0, left: 0, right: 0, bottom: 0 } } : { flex: 1 }), children: [
    head,
    { type: "Column", key: "homeRows", gap: 24, padding: side, crossAxisAlignment: "stretch", children: rows },
    { type: "Spacer", key: "homeEnd", h: snap(c.insets.bottom + 16) },
  ] };
  const inicio = section === "home" && !(ctx && ctx.device === "tv");
  const vc = inicio ? readVideoclub() : null;
  const ask = inicio && askVideoclub(ctx);
  const root = sectionRoot(state, section, (!data && !failed) || ask);
  if (!vc) return shell(ctx, { section, body, root, inset: false });
  // Kino drops a go.addShortcut answered more than 5 s after the tap: the invite waits until no load is due
  const scene = videoclubBody(ctx, vc, data, { pin: !ask && !state.homeLoad && !pinned(), tail: failed ? rows : [] });
  // without immersive the body is one node under Kino's bar: the wall and the page go in a Stack of their own
  return shell(ctx, { section, body: c.immersive ? scene : { type: "Stack", key: "vcScene", flex: 1, children: scene }, root, inset: false, bare: true });
}
