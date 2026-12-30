// "El videoclub del barrio" made from the home's rows (src/data/home.js), for when videoclub.json is not there, and what completes a
// thin one. Pure, except for videoclubDesign, which reads the kept file.
import { heroSlides, trendingOf } from "./hero.js";
import { SAME } from "./videoclub.js";
import { readVideoclub } from "../data/videoclub.js";

const MIN_HERO = 4, MAX_HERO = 6; // the counter's pages: a file with fewer is completed up to the first, the rows give up to the second
const page = (card) => ({ card, sticker: "", stickerEn: "" }); // the rows do not say when a title arrived: no label

/** A home card as a box; null for one with no picture and for an 18+ one (only Kino's own cards hide those until unlocked). */
function boxOf(data, c) {
  const poster = c && (c.poster || c.backdrop);
  if (!poster || c.adult) return null;
  const genre = data.genre && data.genre[c.id];
  const lang = data.lang && data.lang[c.id];
  return { id: c.id, ref: c.ref, title: c.title, kind: c.kind, poster, ...(c.year ? { year: String(c.year) } : {}), ...(genre ? { genre } : {}),
    ...(String(lang || "").includes("L") ? {} : { latin: false }) };
}

/** The videoclub's shape from the home's rows: the counter from the hero's titles, one shelf a row. Null with no title to show. */
export function videoclubFromRows(data) {
  if (!data || !Array.isArray(data.rows)) return null;
  const taken = new Set();
  const shelves = data.rows.filter((r) => r.id !== "seen").map((r) => {
    const id = SAME[r.id] && !taken.has(SAME[r.id]) ? SAME[r.id] : r.id;
    taken.add(id);
    const top = id === "alquiladas";
    return { id, title: top ? "Las más vistas" : r.title, titleEn: top ? "Most watched" : r.titleEn || r.title, ...(top ? { numbered: true } : {}),
      ...(r.ref ? { ref: r.ref } : {}), items: r.items.map((c) => boxOf(data, c)).filter(Boolean) };
  }).filter((s) => s.items.length);
  const byId = new Map([...(data.fresh || []), ...data.rows.flatMap((r) => r.items)].map((c) => [c.id, c]));
  let hero = heroSlides(data).map((s) => boxOf(data, byId.get(s.id))).filter(Boolean);
  // a short history would leave one poster on the counter three times over
  for (const c of trendingOf(data)) { const b = hero.length < MIN_HERO && !hero.some((h) => h.id === c.id) && boxOf(data, c); if (b) hero.push(b); }
  if (!hero.length) hero = [...(shelves[0] ? shelves[0].items : []), ...data.rows.flatMap((r) => r.items.map((c) => boxOf(data, c)).filter(Boolean))].slice(0, 1);
  return hero.length ? { v: 1, at: data.at, hero: hero.slice(0, MAX_HERO).map(page), shelves } : null;
}

/** What the Home draws: the kept file (its counter completed when it is thin), else the rows; null when there is neither. */
export function videoclubDesign(data) {
  const file = readVideoclub();
  if (file && file.hero.length >= MIN_HERO) return file;
  const rows = videoclubFromRows(data);
  if (!file) return rows;
  const hero = new Map(file.hero.map((h) => [h.card.id, h]));
  for (const h of [...(rows ? rows.hero : []), ...file.shelves.flatMap((s) => s.items).map(page)]) if (hero.size < MIN_HERO && !hero.has(h.card.id)) hero.set(h.card.id, h);
  return hero.size ? { ...file, hero: [...hero.values()] } : rows;
}
