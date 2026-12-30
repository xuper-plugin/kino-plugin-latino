// The Home, phone and TV: always "El videoclub del barrio". With the file or the home's rows it is the full page; with neither, the
// same wall and sign with grey boxes while it loads, or one sentence and Retry when nothing could be read or drawn.
import { caps } from "./caps.js";
import { shell, sp } from "./shell.js";
import { sectionRoot, askVideoclub, loadRoot, HOME_RETRY } from "./home.js";
import { videoclubBody } from "./videoclub.js";
import { videoclubTvView, tvDice, at, img, W, H, SIDE } from "./videoclubTv.js";
import { videoclubDesign } from "./videoclubRows.js";
import { VC_CLEAR, VC_WOOD16, VC_WOOD20 } from "./art.js";
import { TV_NEON, TV_NEON_LINE } from "./artTv.js";

const RETRY_MS = 3 * 60 * 1000; // a failed page left open asks again by itself
const SHELVES = [1, 2, 3];
const SORRY = ["No pudimos cargar el catálogo.", "We could not load the catalog."];

/** Once, on a phone: invite the person to pin Latino to Android's home screen. */
const pinned = () => { try { return !!globalThis.kino.storage.get("pin1"); } catch { return true; } };
const banner = () => ({ type: "MaterialBanner", key: "loadFailed", role: "error", text: SORRY[0], textEn: SORRY[1], action: { label: "Reintentar", labelEn: "Retry", onTap: HOME_RETRY } });
// Kino sizes a Skeleton by its style (`w` / `h`, on its size scale), not by `width` / `height`
const grey = (key, w, h, extra) => ({ type: "Skeleton", key, shape: "block", w, h, ...extra });
const line = (key, w) => ({ type: "Skeleton", key, shape: "line", w });
const failedRoot = (state) => (state.homeLoad ? loadRoot(state) : { every: { ms: RETRY_MS, event: HOME_RETRY } });

/** The phone's page with no title to show, under the sign. */
const phoneBlank = (c, loading) => ({ centred, padded, dice }) => {
  const counter = centred({ type: "Stack", key: "vcHero", fill: true, alignSelf: "center", maxWidth: { medium: 480, expanded: 480 }, children: [
    img("vcHeroBox", VC_CLEAR, "", "426:392"),
    img("vcHeroWood", VC_WOOD20, "", null, { h: 64, positioned: { left: 0, right: 0, top: "79%" } }),
    ...(loading ? [grey("vcHeroSkel", 200, 320, { positioned: { left: "26%", top: "1%", width: "48%", height: "78%" } })] : []),
  ] });
  if (!loading) return [padded("vcNotes", [banner()]), counter];
  return [counter, padded("vcDiceBox", [dice()]), ...SHELVES.map((i) => ({ type: "Column", key: "vcSkel-" + i, gap: 8, crossAxisAlignment: "stretch", children: [
    { type: "Row", key: `vcSkel-${i}-sign`, padding: { start: sp(16 + c.insets.left) }, children: [line(`vcSkel-${i}-t`, 160)] },
    { type: "Row", key: `vcSkel-${i}-row`, gap: 8, padding: { start: sp(16 + c.insets.left), end: 16 }, children: [1, 2, 3].map((n) => grey(`vcSkel-${i}-${n}`, 96, 160)) },
    img(`vcSkel-${i}-wood`, VC_WOOD16, "", null, { h: 32 }),
  ] }))];
};

/** The TV's page with no title to show; `bar` is the section bar. */
const tvBlank = (en, loading) => (bar) => [
  { type: "Stack", key: "tvVcEntry", children: [
    img("tvVcEntryBox", VC_CLEAR, "", `${W}:${H}`),
    img("tvVcNeon", TV_NEON, "Latino", "240:96", { positioned: at(24, 0, 240, 96) }),
    img("tvVcNeonLine", TV_NEON_LINE[en ? 1 : 0], en ? "Video store, open 24 hours" : "Videoclub, abierto 24 horas", "330:66", { positioned: at(50, 84, 330, 66) }),
    ...(loading ? [tvDice({ autofocus: true }), ...[0, 1, 2, 3].map((n) => grey("tvVcHeroSkel-" + n, 120, 200, { positioned: at(410 + n * 134, 130, 120, 210) }))]
      : [{ type: "Column", key: "loadFailed", gap: 12, positioned: { left: `${(SIDE * 100) / W}%`, top: "50%" }, children: [
        { type: "Text", key: "tvVcSorry", style: "h4", bold: true, text: SORRY[0], textEn: SORRY[1] },
        { type: "Row", key: "tvVcRetry", alignSelf: "start", radius: "full", background: "primary", padding: { x: 24, y: 12 }, autofocus: true, onTap: HOME_RETRY,
          children: [{ type: "Text", key: "tvVcRetryT", style: "label", bold: true, text: "Reintentar", textEn: "Retry" }] },
      ] }]),
    img("tvVcWood", VC_WOOD16, "", null, { h: 32, positioned: at(372, 340, W - 372, 32) }),
    bar,
  ] },
  ...(loading ? SHELVES.flatMap((i) => [
    { type: "Row", key: `tvVcSkel-${i}-sign`, padding: { start: SIDE }, children: [line(`tvVcSkel-${i}-t`, 240)] },
    { type: "Row", key: "tvVcSkel-" + i, gap: 8, padding: { start: SIDE, end: SIDE }, children: [1, 2, 3, 4, 5, 6].map((n) => grey(`tvVcSkel-${i}-${n}`, 120, 160)) },
    img(`tvVcSkel-${i}-wood`, VC_WOOD16, "", null, { h: 32 }),
  ]) : []),
];

/** The wall and the page, in Kino's frame (without immersive the body is one node under Kino's bar: they go in a Stack). */
const phonePage = (ctx, c, root, scene) => shell(ctx, { section: "home", body: c.immersive ? scene : { type: "Stack", key: "vcScene", flex: 1, children: scene }, root, inset: false, bare: true });

function blankPage(ctx, loading, root) {
  const c = caps(ctx);
  if (ctx && ctx.device === "tv") return videoclubTvView(ctx, null, null, { blank: tvBlank(ctx.lang === "en", loading), root });
  return phonePage(ctx, c, root, videoclubBody(ctx, null, null, { blank: phoneBlank(c, loading) }));
}

/** The Home for [ctx] from the home's [data] (null while it is not in). */
export function videoclubHome(ctx, data) {
  const c = caps(ctx);
  const state = (ctx && ctx.state) || {};
  const failed = !data && state.homeFailed === true;
  const ask = askVideoclub(ctx);
  const vc = videoclubDesign(data);
  if (!vc) {
    const loading = !!state.homeLoad || ask || (!data && !failed);
    return blankPage(ctx, loading, loading ? sectionRoot(state, "home", true) : failedRoot(state));
  }
  if (ctx && ctx.device === "tv") return videoclubTvView(ctx, vc, data, { ask });
  // Kino drops a go.addShortcut answered more than 5 s after the tap: the invite waits until no load is due
  const scene = videoclubBody(ctx, vc, data, { pin: !ask && !state.homeLoad && !pinned(), tail: failed ? [banner()] : [] });
  return phonePage(ctx, c, sectionRoot(state, "home", (!data && !failed) || ask), scene);
}

/** The page when the Home could not be drawn. */
export const videoclubFailed = (ctx) => blankPage(ctx, false, failedRoot((ctx && ctx.state) || {}));
