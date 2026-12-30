// "El videoclub del barrio", the phone's Inicio once videoclub.json is kept (src/data/videoclub.js): the neon sign, the counter with the
// newest arrivals, the dice and the wooden shelves, over a wall of planks. A pure view; sizes are the drawing's, in its 426 dp.
import { caps } from "./caps.js";
import { snap, sp, searchGo } from "./shell.js";
import { watchAction } from "./hero.js";
import { moodsNode } from "./rows.js";
import { LOGO, LOGO_ASPECT } from "../logo.js";
import { VC_CLEAR, VC_WALL, VC_GLOW, VC_WOOD16, VC_WOOD20, VC_SPINE, VC_BOX_GLOW, VC_NEON, VC_SIGNS, VC_STICKERS, VC_NUMBERS, VC_FRAME } from "./art.js";

const W = 426, HERO_H = 392, NEON_H = 105; // 95 dp of sign and 10 of the 14 before the counter (the page gap is 4)
const BOX_W = 104, BOX_H = 156, GAP = 9;
const SHELF_MAX = 16, BOXES = 118, TOP = 10; // a sideways scroll draws all it holds: these keep the screen under Kino's 600 nodes
/** The home's rows a shelf of the file already is, by the shelf's id. */
export const SAME = { "top10": "alquiladas", "lm-movies": "llegadas", "lm-series": "llegadas", "hs-latest": "llegadas", "g-accion-movie": "palomitas",
  "g-comedia-movie": "risa", "g-animacion-movie": "ninos", "g-kids-tv": "ninos", "g-drama-tv": "maraton", "g-crimen-tv": "maraton" };
/** On a tablet, or a phone on its side, the counter stays a phone wide, in the middle. */
const PHONE = { fill: true, alignSelf: "center", maxWidth: { medium: 480, expanded: 480 } };
const FILL = { top: 0, left: 0, right: 0, bottom: 0 };

const twin = (es, en, k = "text") => ({ [k]: es, [k + "En"]: en });
const titleGo = (c) => ({ go: { title: { ref: c.ref, kind: c.kind, id: c.id, title: c.title } } });
const img = (key, url, alt, aspect, extra) => ({ type: "Image", key, url, fit: "cover", ...(aspect ? { aspect } : {}), alt, altEn: alt, ...extra });
const pct = (v, total) => `${Math.min(100, Math.round((v / total) * 1e6) / 1e4)}%`;
const at = (left, top, width, height) => ({ left: pct(left, W), top: pct(top, HERO_H), width: pct(width, W), height: pct(height, HERO_H) });
const cut = (s, n = 24) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

/** The sign over the door, under the status bar; Search and the menu on its right, left of Kino's own Close. */
function neon(c, lang) {
  const { top, right } = c.insets;
  const drop = c.immersive ? 26 : 0; // under the buttons' row: beside it, Search sat on the sign's glow
  const h = top + drop + NEON_H;
  const button = (key, icon, es, en, onPressed) => ({ type: "IconButton", key, icon, ...twin(es, en, "labelText"), ...twin(es, en, "tooltip"), onPressed });
  return { type: "Stack", key: "vcNeon", ...PHONE, children: [
    img("vcNeonBox", VC_CLEAR, "", `${W}:${h}`),
    img("vcNeonSign", VC_NEON[lang], "Latino", `${W}:${NEON_H}`, { positioned: { left: 0, top: pct(top + drop, h), width: "100%", height: pct(NEON_H, h) } }),
    ...(c.immersive ? [{ type: "Row", key: "vcBar", positioned: { top, right: right + 56 }, children: [
      button("searchButton", "search", "Buscar", "Search", searchGo(c)),
      button("menuButton", "more_vert", "Menú", "Menu", "nav.menu"),
    ] }] : []),
  ] };
}

/** A poster to press: the press on a box around the picture, as Kino takes none on an Image. */
const pressed = (key, c, aspect, positioned) => ({ type: "Stack", key, radius: "medium", onTap: titleGo(c), positioned, children: [
  img(key + "-i", c.poster, c.title, aspect, { radius: "medium", positioned: { top: 0, left: 0, right: 0, bottom: 0 } })] });

/** A box on the counter: the poster and the spine's shade over it (the picture of the shade is 112 wide for a 104 box). */
const counterBox = (key, c, left, w, h) => [
  pressed(key, c, `${w}:${h}`, at(left, 310 - h, w, h)),
  img(key + "-s", VC_SPINE, "", `${Math.round((w * 112000) / 104) / 1000}:${h}`, { positioned: at(left, 310 - h, (w * 112) / 104, h) }),
];

/** The yellow label, rotated in its picture; a text the pictures do not have is Kino's own. */
function sticker(k, h, en) {
  const art = VC_STICKERS[en ? h.stickerEn : h.sticker];
  if (art) return img("vcSticker-" + k, art, en ? h.stickerEn : h.sticker, "240:86", { positioned: at(74, 0, 240, 86) });
  return { type: "Row", key: "vcSticker-" + k, background: "secondary", radius: "medium", padding: { x: 12, y: 8 }, positioned: { left: pct(86, W), top: pct(14, HERO_H) },
    children: [{ type: "Text", key: "vcStickerT-" + k, style: "h5", bold: true, ...twin(h.sticker, h.stickerEn) }] };
}

/** One page: the one before and the one after behind, this one big in the middle, its label and its button. */
function page(hero, i, en) {
  const h = hero[i], c = h.card, n = hero.length, k = c.id;
  return { type: "Stack", key: "vcSlide-" + k, fill: true, children: [
    img("vcPage-" + k, VC_CLEAR, "", `${W}:${HERO_H}`),
    // the two behind are only seen: each opens from its own page
    ...[["vcPrev-", hero[(i + n - 1) % n].card, 16], ["vcNext-", hero[(i + 1) % n].card, W - 16 - 118]].map(([key, c2, left]) =>
      img(key + k, c2.poster, c2.title, "118:177", { radius: "medium", positioned: at(left, 310 - 177, 118, 177) })),
    img("vcGlow-" + k, VC_BOX_GLOW, "", "272:344", { positioned: at(77, 0, 272, 344) }),
    ...counterBox("vcBox-" + k, c, 111, 204, 306),
    ...(h.sticker ? [sticker(k, h, en)] : []),
    { type: "Column", key: "vcWatchBox-" + k, crossAxisAlignment: "center", positioned: { left: 0, right: 0, bottom: 0 }, children: [
      { type: "Row", key: "vcWatch-" + k, background: "primary", radius: "full", padding: { x: 24, y: 12 }, onTap: watchAction(c), children: [
        { type: "Text", key: "vcWatchT-" + k, style: "h5", bold: true, maxLines: 1, ...(c.latin === false ? twin(`▶ Ver ${cut(c.title)}`, `▶ Watch ${cut(c.title)}`) : twin(`▶ Ver ${cut(c.title)} en latino`, `▶ Watch ${cut(c.title)} in Latin Spanish`)) }] }] },
  ] };
}

/** The counter: a fixed shelf of wood and, over it, the pages. */
const counter = (hero, en) => ({ type: "Stack", key: "vcHero", ...PHONE, children: [
  img("vcHeroBox", VC_CLEAR, "", `${W}:${HERO_H}`),
  img("vcHeroWood", VC_WOOD20, "", null, { h: 64, positioned: { left: 0, right: 0, top: pct(310, HERO_H) } }),
  { type: "PageView", key: "vcPages" + hero.length, autoPlayMs: 6000, positioned: FILL, children: hero.map((h, i) => page(hero, i, en)) },
] });

/** The card that picks a title for whoever cannot. */
const dice = () => ({ type: "Stack", key: "vcDice", fill: true, onTap: "dice", children: [
  img("vcDiceFrame", VC_FRAME, "", "394:80"),
  { type: "Column", key: "vcDiceText", positioned: { left: pct(73, 394), right: 8, top: pct(19, 80) }, children: [
    { type: "Text", key: "vcDiceT", style: "h4", bold: true, maxLines: 1, ...twin("¿No sabes qué ver?", "Not sure what to watch?") },
    { type: "Text", key: "vcDiceS", style: "p", color: "muted", maxLines: 1, ...twin("Que el del videoclub te escoja una", "Let the video store guy pick one") },
  ] },
] });

/** The pin invite in one row: the icon, a line, Add and a cross. */
const pinRow = () => ({ type: "Row", key: "home-pin", background: "surface", radius: "large", padding: { top: 8, bottom: 8, start: 12, end: 4 }, gap: 8, crossAxisAlignment: "center", children: [
  { type: "Image", key: "home-pin-av", url: LOGO, aspect: LOGO_ASPECT, fit: "contain", h: 32, radius: "medium", alt: "", altEn: "" },
  { type: "Text", key: "home-pin-h", style: "p", bold: true, flex: 1, maxLines: 2, ...twin("Ponla en tu pantalla de inicio", "Put it on your home screen") },
  { type: "TextButton", key: "home-pin-yes", ...twin("Agregar", "Add", "labelText"), onPressed: { event: "pinYes" } },
  { type: "IconButton", key: "home-pin-no", icon: "close", ...twin("Ahora no", "Not now", "labelText"), onPressed: { event: "pinNo" } },
] });

/**
 * A sideways row of boxes: one Stack as wide as the whole row, each box placed in it (a picture's own size is on Kino's scale, a
 * placed one is not). Numbered ones get their disc, which needs 4 dp more above.
 */
function strip(c, key, items, numbered) {
  const top = numbered ? 8 : 4;
  const start = 16 + c.insets.left, total = start + items.length * (BOX_W + GAP) - GAP + 16 + c.insets.right;
  const nodes = items.flatMap((it, i) => {
    const x = start + i * (BOX_W + GAP), id = `${key}-${it.id}`;
    const place = (dx, y, width, height) => ({ top: y, height, left: pct(x + dx, total), width: pct(width, total) });
    return [
      pressed(id, it, `${BOX_W}:${BOX_H}`, place(0, top, BOX_W, BOX_H)),
      img(id + "-s", VC_SPINE, "", `112:${BOX_H}`, { positioned: place(0, top, 112, BOX_H) }),
      ...(numbered && VC_NUMBERS[i] ? [img(id + "-n", VC_NUMBERS[i], String(i + 1), "1:1", { positioned: place(BOX_W + 6 - 32, 0, 32, 32) })] : []),
    ];
  });
  // What gives the Stack its size: clear pictures 160 high (on Kino's size scale), as many as it takes for Kino's widest aspect, 5:1
  const parts = Math.ceil(total / 800);
  return { type: "SingleChildScrollView", key: key + "-row", direction: "horizontal", children: [{ type: "Stack", key: key + "-strip", children: [
    { type: "Row", key: key + "-size", gap: 0, ...(numbered ? { padding: { top: 4 } } : {}), children: Array.from({ length: parts }, (_, i) => img(`${key}-box${i}`, VC_CLEAR, "", `${total}:${160 * parts}`, { h: 160 })) },
    ...nodes,
  ] }] };
}

/** A shelf: its sign, the boxes and the wood they stand on (which does not scroll). */
function shelf(c, s, lang) {
  const art = VC_SIGNS[s.id];
  const sign = art ? img("vcSign-" + s.id, art[lang], lang ? s.titleEn : s.title, null, { w: 320, h: 48, fit: "contain", alignSelf: "start" })
    : { type: "Text", key: "vcSign-" + s.id, style: "h4", bold: true, padding: { top: 8, bottom: 8, start: sp(16 + c.insets.left), end: 16 }, ...twin(s.title, s.titleEn) };
  return { type: "Column", key: "vcShelf-" + s.id, crossAxisAlignment: "stretch", children: [
    sign,
    // a shelf made of one of the home's rows opens the whole row
    ...(s.ref ? [{ type: "TextButton", key: "vcMore-" + s.id, alignSelf: "end", ...twin("Ver más", "See more", "labelText"), onPressed: { go: { browse: { ref: s.ref, title: s.title, titleEn: s.titleEn } } } }] : []),
    strip(c, "vc-" + s.id, s.items, s.numbered), img("vcWood-" + s.id, VC_WOOD16, "", null, { h: 32 })] };
}

/** The file's shelves with the history first and, at the end, the home's rows none of them is. */
export function shelvesOf(vc, data, { max = SHELF_MAX, boxes = BOXES } = {}) {
  const rows = data ? data.rows : [];
  const have = new Set(vc.shelves.map((s) => s.id));
  const own = (r) => ({ id: r.id, title: r.title, titleEn: r.titleEn || r.title, ...(r.ref ? { ref: r.ref } : {}), items: r.items.filter((x) => x.poster && !x.adult) });
  const seen = rows.filter((r) => r.id === "seen").map(own);
  const left = rows.filter((r) => r.id !== "seen" && !have.has(r.id) && !have.has(SAME[r.id])).map(own);
  const all = [...seen, ...vc.shelves, ...left].filter((s) => s.items.length);
  const per = Math.min(max, Math.floor(boxes / all.length));
  // a numbered shelf always shows its ten; the others give up the room
  const tops = all.filter((s) => s.numbered);
  const rest = Math.floor((boxes - tops.reduce((n, s) => n + Math.min(TOP, s.items.length), 0)) / Math.max(1, all.length - tops.length));
  return all.map((s) => ({ ...s, items: s.items.slice(0, s.numbered ? Math.max(per, TOP) : Math.min(per, rest)) }));
}

/**
 * The body of Inicio: the wall, its red glow and the page that scrolls over them. `data` is the home's (null while it loads), `pin`:
 * whether to invite, `tail`: what stands for the history while the home's data is not in. `blank`: with no `vc`, what goes
 * under the sign (src/ui/videoclubHome.js).
 */
export function videoclubBody(ctx, vc, data, { pin = false, tail = [], blank } = {}) {
  const c = caps(ctx);
  const lang = ctx && ctx.lang === "en" ? 1 : 0;
  const padded = (key, children) => ({ type: "Column", key, gap: 16, crossAxisAlignment: "stretch",
    padding: { top: 16, bottom: 16, start: sp(16 + c.insets.left), end: sp(16 + c.insets.right) }, children });
  // a list places no item across itself: on a big screen a Column does it for the two that stay a phone wide
  const wide = c.immersive && ctx.size && ctx.size.widthClass !== "compact";
  const centred = ({ alignSelf, ...node }) => (wide ? { type: "Column", key: node.key + "Row", fill: true, children: [{ alignSelf, ...node }] } : node);
  return [
    img("vcWall", VC_WALL, "", "426:952", { positioned: FILL }),
    img("vcRed", VC_GLOW, "", "426:420", { positioned: { top: 0, left: 0, right: 0 } }),
    // a list: Kino draws only what shows. It loads four pictures at a time, first come first served: with every shelf drawn at once
    // the counter waited behind a hundred posters.
    { type: "ListView", key: "home-scroll", positioned: FILL, gap: 4, items: [
      centred(neon(c, lang)),
      ...(blank ? blank({ centred, padded, dice }) : [
      centred(counter(vc.hero, lang === 1)),
      ...(pin || tail.length ? [padded("vcNotes", [...(pin ? [pinRow()] : []), ...tail])] : []),
      padded("vcDiceBox", [dice()]),
      ...shelvesOf(vc, data).map((s) => shelf(c, s, lang)),
      ...(data ? [padded("homeRows", [moodsNode()])] : []),
      ]),
      { type: "Spacer", key: "homeEnd", h: snap(c.insets.bottom + 16) },
    ] },
  ];
}
