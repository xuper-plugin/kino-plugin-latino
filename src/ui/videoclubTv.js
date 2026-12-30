// "El videoclub del barrio" on the TV: a fixed wall of planks and, over it, one page that scrolls: the entry (the neon, the featured
// title and the section bar over its shelf) and the wooden shelves. A pure view; the sizes are the drawing's, in its 960 x 540 dp.
// Focus is the point: every stop is a box with its own stable key, and what opens a page puts the focus back on that key.
import { caps } from "./caps.js";
import { searchGo } from "./shell.js";
import { sectionRoot } from "./home.js";
import { lineOf, watchAction } from "./hero.js";
import { moodTiles } from "./rows.js";
import { shelvesOf } from "./videoclub.js";
import { VC_CLEAR, VC_WOOD16, VC_BOX_GLOW, VC_SIGNS, VC_STICKERS, VC_NUMBERS } from "./art.js";
import { TV_WALL, TV_LAMPS, TV_NEON, TV_NEON_LINE, TV_FRAME, TV_SPINE } from "./artTv.js";

export const W = 960, SIDE = 48;
export const H = 372; // the drawing's 356 of entry and the rest of its shelf's shadow
// a sideways scroll draws all it holds: these keep the screen under Kino's 600 nodes
const SHELF_MAX = 10, BOXES = 128;
const FILL = { top: 0, left: 0, right: 0, bottom: 0 };

const twin = (es, en, k = "text") => ({ [k]: es, [k + "En"]: en });
const pct = (v, total) => `${Math.min(100, Math.round((v / total) * 1e6) / 1e4)}%`;
export const at = (x, y, w, h) => ({ left: pct(x, W), top: pct(y, H), width: pct(w, W), height: pct(h, H) });
export const img = (key, url, alt, aspect, extra) => ({ type: "Image", key, url, fit: "cover", ...(aspect ? { aspect } : {}), alt, altEn: alt, ...extra });
export const label = (key, es, en, extra) => ({ type: "Text", key, style: "label", bold: true, maxLines: 1, ...twin(es, en), ...extra });
const cut = (s) => (s.length > 80 ? s.slice(0, 79) + "…" : s); // Kino's tooltip limit
/** A press that opens a page: the focus is put on the pressed box first, so coming back lands on it. */
const open = (key, go) => ({ ui: [{ focus: key }], go });
const titleGo = (c) => ({ title: { ref: c.ref, kind: c.kind, id: c.id, title: c.title } });

/** What the entry's two lines and Kino's hint say of a title; `latin`: one of the file's, all of them dubbed. */
function about(data, c, latin = c.latin !== false) {
  const l = lineOf(data, c);
  const [kind, kindEn] = c.kind === "series" ? ["Serie", "Series"] : ["Película", "Movie"];
  const join = (...x) => x.filter(Boolean).join(" · ");
  return {
    focusData: { title: c.title, titleEn: c.title, subtitle: join(kind, c.genre || l.g, latin ? "Audio latino" : l.langs), subtitleEn: join(kindEn, c.genre || l.g, latin ? "Latin Spanish audio" : l.langsEn) },
    tooltip: cut(join(c.title, kind, c.year)), tooltipEn: cut(join(c.title, kindEn, c.year)),
  };
}

/** A focusable box of exactly the poster, with the spine's shade over it. `size`: how high, or its share of the entry's row. */
function box(key, c, info, size) {
  const h = size.h ? { h: size.h } : {};
  return { type: "Stack", key, radius: "medium", ...(size.weight ? { weight: size.weight } : {}), onTap: open(key, titleGo(c)), ...info, children: [
    img(key + "-i", c.poster, c.title, "2:3", { radius: "medium", ...h }),
    img(key + "-s", TV_SPINE, "", "2:3", h),
  ] };
}

/** The section bar, inside the entry so it scrolls away with it. There is no Anime section: its word goes to the anime aisle. */
export function bar(c, anime) {
  const items = [
    ["search", "Buscar", "Search", open("tvVcNav-search", searchGo(c).go)],
    ["home", "Inicio", "Home", "nav.home"],
    ["movies", "Películas", "Movies", "nav.kind.m"],
    ["series", "Series", "Series", "nav.kind.s"],
    ...(anime ? [["anime", "Anime", "Anime", { ui: [{ focus: anime }] }]] : []),
    ["menu", "Menú", "Menu", "nav.menu"],
  ];
  return { type: "Row", key: "tvVcNav", gap: 4, positioned: { top: 18, right: SIDE - 8 }, children: items.map(([id, es, en, onTap]) => ({ type: "Stack", key: "tvVcNav-" + id, radius: "medium", onTap, children: [
    { type: "Row", key: `tvVcNav-${id}-b`, padding: { x: 8, y: 8 }, children: [label(`tvVcNav-${id}-t`, es, en, id === "home" ? {} : { opacity: 0.7 })] },
    ...(id === "home" ? [{ type: "Row", key: "tvVcNavLine", background: "primary", positioned: { left: 8, right: 8, bottom: 2, height: 3 } }] : []),
  ] })) };
}

/** The yellow label over the featured box; a text the pictures do not have is Kino's own. */
function sticker(h, en) {
  const art = VC_STICKERS[en ? h.stickerEn : h.sticker];
  if (art) return img("tvVcSticker", art, en ? h.stickerEn : h.sticker, "240:86", { positioned: at(482, 46, 240, 86) });
  return { type: "Row", key: "tvVcSticker", background: "secondary", radius: "medium", padding: { x: 12, y: 8 }, positioned: { left: pct(494, W), top: pct(58, H) },
    children: [label("tvVcStickerT", h.sticker, h.stickerEn)] };
}

export const tvDice = (more) => ({ type: "Stack", key: "tvVcDice", radius: "large", positioned: at(SIDE, 274, 290, 66), onTap: { ui: [{ focus: "tvVcDice" }], event: "dice" }, ...more, children: [
  img("tvVcDiceFrame", TV_FRAME, "", "290:66"),
  { type: "Column", key: "tvVcDiceText", positioned: { left: pct(62, 290), right: 8, top: pct(12, 66) }, children: [
    label("tvVcDiceT", "¿No sabes qué ver?", "Not sure what to watch?"),
    { type: "Text", key: "tvVcDiceS", style: "p", color: "muted", maxLines: 1, ...twin("Te escogemos una al azar", "We pick one at random") },
  ] },
] });

/** The entry: the featured title's words and buttons on the left, its box and three more on the shelf at the right. */
function entry(c, data, hero, en, anime) {
  const [first, ...rest] = hero;
  const lead = about(data, first.card);
  const shown = [rest[0], first, ...rest.slice(1, 3)];
  return { type: "Stack", key: "tvVcEntry", children: [
    img("tvVcEntryBox", VC_CLEAR, "", `${W}:${H}`),
    img("tvVcNeon", TV_NEON, "Latino", "240:96", { positioned: at(24, 0, 240, 96) }),
    img("tvVcNeonLine", TV_NEON_LINE[en ? 1 : 0], en ? "Video store, open 24 hours" : "Videoclub, abierto 24 horas", "330:66", { positioned: at(50, 84, 330, 66) }),
    // anchored by its foot: a title of two lines grows upwards
    { type: "Column", key: "tvVcWords", gap: 4, positioned: { left: pct(SIDE, W), width: pct(312, W), bottom: pct(H - 206, H) }, children: [
      { type: "Text", key: "tvVcTitle", style: first.card.title.length > 28 ? "h3" : "h2", bold: true, maxLines: 2, focusSlot: "title", ...twin(first.card.title, first.card.title) },
      { type: "Text", key: "tvVcSub", style: "h5", color: "muted", maxLines: 1, focusSlot: "subtitle", ...twin(lead.focusData.subtitle, lead.focusData.subtitleEn) },
    ] },
    { type: "Row", key: "tvVcWatch", radius: "full", background: "primary", justify: "center", crossAxisAlignment: "center", positioned: at(SIDE, 212, 200, 40),
      autofocus: true, onTap: open("tvVcWatch", watchAction(first.card).go), focusData: lead.focusData, children: [first.card.latin === false ? label("tvVcWatchT", "\u25b6\ufe0e Ver ahora", "\u25b6\ufe0e Watch now") : label("tvVcWatchT", "\u25b6\ufe0e Ver en latino", "\u25b6\ufe0e Watch in Spanish")] },
    tvDice({ focusData: lead.focusData }),
    img("tvVcWood", VC_WOOD16, "", null, { h: 32, positioned: at(372, 340, W - 372, 32) }),
    img("tvVcGlow", VC_BOX_GLOW, "", "272:344", { positioned: at(486, 57, 248, 314) }),
    // a real Row (in a Stack placed by hand they count as one stop); weights 4 and 7 give the drawing's 108 and 186 dp
    { type: "Row", key: "tvVcBoxes", gap: 12, crossAxisAlignment: "end", positioned: { left: pct(396, W), width: pct(549, W), bottom: pct(H - 340, H) },
      children: shown.filter(Boolean).map((h) => box("tvVcHero-" + h.card.id, h.card, about(data, h.card), { weight: h === first ? 7 : 4 })) },
    ...(first.sticker ? [sticker(first, en)] : []),
    bar(c, anime),
  ] };
}

/** A sideways row. Its cells are children of a real Row: only there does Kino keep the column from one row to the next. */
const strip = (key, gap, cells, padding) => ({ type: "SingleChildScrollView", key: key + "-row", direction: "horizontal", children: [
  { type: "Row", key: key + "-strip", gap, padding: { start: SIDE, ...padding }, children: cells }] });

/** A shelf: its sign, the boxes and the wood they stand on (which does not scroll). */
function shelf(data, s, lang, latin) {
  const art = VC_SIGNS[s.id], key = "tvVc-" + s.id;
  const sign = art
    // the sign's picture has 16 dp of its own before the letters' board
    ? { type: "Row", key: key + "-sign", padding: { start: SIDE - 16 }, children: [img(key + "-signArt", art[lang], lang ? s.titleEn : s.title, null, { w: 320, h: 48, fit: "contain" })] }
    : { type: "Text", key: key + "-sign", style: "h4", bold: true, padding: { top: 8, bottom: 8, start: SIDE }, ...twin(s.title, s.titleEn) };
  const cells = s.items.map((it, i) => {
    const b = box(`${key}-${it.id}`, it, about(data, it, latin && it.latin !== false), { h: 160 });
    if (!s.numbered || !VC_NUMBERS[i]) return b;
    // the disc sits 8 dp out of the box's corner, outside what takes the focus
    return { type: "Stack", key: b.key + "-c", children: [
      { type: "Column", key: b.key + "-p", padding: { top: 8, end: 8 }, children: [b] },
      img(b.key + "-n", VC_NUMBERS[i], String(i + 1), "1:1", { positioned: { top: 0, right: 0, width: 32, height: 32 } }),
    ] };
  });
  // a shelf made of one of the home's rows ends in the way to the whole row
  if (s.ref) cells.push({ type: "Row", key: key + "-more", w: 120, h: 160, radius: "medium", background: "surfaceVariant", justify: "center", crossAxisAlignment: "center",
    onTap: open(key + "-more", { browse: { ref: s.ref, title: s.title, titleEn: s.titleEn } }), children: [label(key + "-moreT", "Ver más", "See more")] });
  return [sign, strip(key, s.numbered ? 0 : 8, cells, { end: SIDE }), img(key + "-wood", VC_WOOD16, "", null, { h: 32 })];
}

/** Today's moods, at the end. */
const moods = () => [{ type: "Text", key: "tvVcMoodsT", style: "h4", bold: true, padding: { top: 8, bottom: 8, start: SIDE }, ...twin("¿Qué te provoca?", "What are you in the mood for?") },
  strip("tvVcMood", 8, moodTiles().map((m) => {
    const key = "tvVcMood-" + m.ref.split(":")[1];
    return { type: "Row", key, w: 160, h: 80, radius: "medium", background: "surfaceVariant", justify: "center", crossAxisAlignment: "center",
      onTap: open(key, { browse: { ref: m.ref, title: m.label, titleEn: m.labelEn } }), children: [label(key + "-t", m.label, m.labelEn)] };
  }), { end: SIDE })];

/**
 * The TV's Inicio from [vc] (the file, or the rows) and [data] (today's home, null while it loads); [ask]: the file is still to be
 * asked for. With no [vc], `blank` draws the page under the wall and `root` holds its timer (src/ui/videoclubHome.js).
 */
export function videoclubTvView(ctx, vc, data, { ask = false, blank, root } = {}) {
  const c = caps(ctx);
  const state = (ctx && ctx.state) || {};
  const lang = ctx && ctx.lang === "en" ? 1 : 0;
  const mine = new Set(vc ? vc.shelves.map((s) => s.id) : []);
  const shelves = vc ? shelvesOf(vc, data, { max: SHELF_MAX, boxes: BOXES }) : [];
  const anime = shelves.find((s) => s.id === "anime");
  const failed = !data && state.homeFailed === true;
  const view = { type: "SingleChildScrollView", key: "tvVcHome", gap: 0, positioned: FILL, children: blank ? blank(bar(c)) : [
    entry(c, data, vc.hero, lang === 1, anime ? `tvVc-anime-${anime.items[0].id}` : null),
    ...shelves.flatMap((s) => shelf(data, s, lang, mine.has(s.id))),
    ...(data ? moods() : []),
    ...(failed ? [{ type: "MaterialBanner", key: "loadFailed", role: "error", text: "No pudimos cargar el catálogo.", textEn: "We could not load the catalog.",
      action: { label: "Reintentar", labelEn: "Retry", onTap: "homeRetry" } }] : []),
    { type: "Spacer", key: "tvVcEnd", h: 24 },
  ] };
  return { type: "Scaffold", ...(c.immersive ? { immersive: true } : {}), ...(blank ? root : sectionRoot(state, "home", (!data && !failed) || ask)), body: { type: "Stack", key: "cine", children: [
    img("tvVcWall", TV_WALL, "", "16:9", { positioned: FILL }),
    img("tvVcLamps", TV_LAMPS, "", "16:9", { positioned: FILL }),
    view,
  ] } };
}
