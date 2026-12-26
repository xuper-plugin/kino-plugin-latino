// Home "videoclub": writes home/videoclub.json from the three tab snapshots scripts/home-snapshot.mjs just wrote, asking the site
// only for what they do not hold (the curated lists through its search, a genre page a snapshot lacks). Runs in the same GitHub
// Action, right after it. Only titles with Latin Spanish audio and an https poster; on too little it writes nothing, and it never
// fails the Action. TMDB (KINO_TMDB_KEY) adds es-MX posters and popularity; without it the file is written all the same.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { slugify } from "../src/util/slug.js";

const ROOT = new URL("../", import.meta.url);
const DAY = 24 * 3600 * 1000;
const FOUND_MS = 7 * DAY;
const KEEP_DAYS = 30;
const KEEP_MS = 12 * 3600 * 1000; // an unchanged file under this age is not rewritten (no empty commit)
const MAX_SEARCHES = 40;
const AT_ONCE = 3;
const MIN_SHELF = 6, MAX_SHELF = 24, MIN_SHELVES = 5, MIN_HERO = 4, MAX_HERO = 6;
const LANG = { Latino: "L", Castellano: "E", Subtitulado: "S" };
const WEEKDAYS = [["DOMINGO", "SUNDAY"], ["LUNES", "MONDAY"], ["MARTES", "TUESDAY"], ["MIÉRCOLES", "WEDNESDAY"],
  ["JUEVES", "THURSDAY"], ["VIERNES", "FRIDAY"], ["SÁBADO", "SATURDAY"]];

// ---------- curated lists: [title, year, original title?, TMDB id?] ----------

const list = (kind, rows) => rows.map(([title, year, original, tmdb]) => ({ title, year, kind, ...(original ? { original } : {}), ...(tmdb ? { tmdb } : {}) }));
const movies = (rows) => list("movie", rows);
const series = (rows) => list("series", rows);
/** Films and series taken in turns, so a partial run fills the shelf with both. */
const mix = (a, b) => Array.from({ length: Math.max(a.length, b.length) }, (_, i) => [a[i], b[i]]).flat().filter(Boolean);

export const CURATED = {
  doblajes: mix(
    movies([["Shrek", 2001], ["Toy Story", 1995], ["La Máscara", 1994, "The Mask"], ["Una pareja explosiva", 1998, "Rush Hour"],
      ["Buscando a Nemo", 2003, "Finding Nemo"], ["El rey león", 1994, "The Lion King"], ["Mulán", 1998, "Mulan"], ["Aladdín", 1992, "Aladdin"],
      ["La era de hielo", 2002, "Ice Age"], ["Monsters Inc.", 2001, "Monsters, Inc."], ["Los Increíbles", 2004, "The Incredibles"],
      ["Kung Fu Panda", 2008], ["Shrek 2", 2004], ["Madagascar", 2005], ["Tarzán", 1999, "Tarzan"], ["Hércules", 1997, "Hercules"],
      ["Las locuras del emperador", 2000, "The Emperor's New Groove"], ["La bella y la bestia", 1991, "Beauty and the Beast"],
      ["Lilo & Stitch", 2002], ["Ratatouille", 2007]]),
    series([["Dragon Ball Z", 1989], ["Los Simpson", 1989, "The Simpsons"], ["Malcolm el de en medio", 2000, "Malcolm in the Middle"],
      ["Los Caballeros del Zodiaco", 1986, "Saint Seiya"], ["El príncipe del rap", 1990, "The Fresh Prince of Bel-Air"],
      ["Drake y Josh", 2004, "Drake & Josh"], ["Bob Esponja", 1999, "SpongeBob SquarePants"], ["Los padrinos mágicos", 2001, "The Fairly OddParents"],
      ["Oye Arnold!", 1996, "Hey Arnold!"], ["Rugrats", 1991], ["Sailor Moon", 1992], ["Supercampeones", 1983, "Captain Tsubasa"],
      ["Pokémon", 1997], ["Dr. House", 2004, "House"], ["Friends", 1994], ["Alf", 1986, "ALF"], ["La niñera", 1993, "The Nanny"],
      ["Kenan y Kel", 1996, "Kenan & Kel"], ["Las chicas superpoderosas", 1998, "The Powerpuff Girls"],
      ["El laboratorio de Dexter", 1996, "Dexter's Laboratory"]])),
  noventas: movies([["Titanic", 1997], ["Jurassic Park", 1993], ["Terminator 2: El juicio final", 1991, "Terminator 2: Judgment Day"],
    ["La Máscara", 1994, "The Mask"], ["Mi pobre angelito", 1990, "Home Alone"], ["Matrix", 1999, "The Matrix"], ["Forrest Gump", 1994],
    ["Hombres de negro", 1997, "Men in Black"], ["El quinto elemento", 1997, "The Fifth Element"], ["Máxima velocidad", 1994, "Speed"],
    ["Sexto sentido", 1999, "The Sixth Sense"], ["Jumanji", 1995], ["Space Jam", 1996], ["Día de la Independencia", 1996, "Independence Day"],
    ["Mortal Kombat", 1995], ["Pulp Fiction", 1994], ["Corazón valiente", 1995, "Braveheart"], ["Gladiador", 2000, "Gladiator"],
    ["Armageddon", 1998], ["Liar Liar", 1997], ["Ace Ventura: Un detective diferente", 1994, "Ace Ventura: Pet Detective"],
    ["Papá por siempre", 1993, "Mrs. Doubtfire"], ["Ghost, la sombra del amor", 1990, "Ghost"], ["Mujer bonita", 1990, "Pretty Woman"],
    ["El silencio de los inocentes", 1991, "The Silence of the Lambs"], ["Seven", 1995, "Se7en"], ["El club de la pelea", 1999, "Fight Club"],
    ["Scream", 1996], ["Twister", 1996], ["La momia", 1999, "The Mummy"], ["Misión imposible", 1996, "Mission: Impossible"],
    ["Duro de matar 3: La venganza", 1995, "Die Hard: With a Vengeance"], ["Bad Boys", 1995], ["Anaconda", 1997], ["Casper", 1995],
    ["Matilda", 1996], ["Los pequeños traviesos", 1994, "The Little Rascals"], ["American Pie", 1999], ["Contracara", 1997, "Face/Off"],
    ["El mundo perdido: Jurassic Park", 1997, "The Lost World: Jurassic Park"]]),
  anime: mix(
    series([["Guardianes de la Noche", 2019, "Demon Slayer: Kimetsu no Yaiba"], ["One Piece", 1999], ["Naruto", 2002],
      ["Ataque a los titanes", 2013, "Attack on Titan"], ["Jujutsu Kaisen", 2020], ["Death Note", 2006], ["My Hero Academia", 2016],
      ["Fullmetal Alchemist: Brotherhood", 2009], ["Chainsaw Man", 2022], ["Spy x Family", 2022], ["Dragon Ball Super", 2015],
      ["Naruto Shippuden", 2007], ["Hunter x Hunter", 2011], ["Tokyo Ghoul", 2014], ["One-Punch Man", 2015], ["Black Clover", 2017],
      ["Bleach", 2004], ["Dragon Ball", 1986], ["Solo Leveling", 2024], ["Dandadan", 2024, "Dan Da Dan"], ["Frieren: Más allá del final del viaje", 2023, "Frieren: Beyond Journey's End"],
      ["Haikyu!!", 2014], ["Tokyo Revengers", 2021], ["Sword Art Online", 2012], ["Los siete pecados capitales", 2014, "The Seven Deadly Sins"],
      ["Inuyasha", 2000], ["Neon Genesis Evangelion", 1995]]),
    movies([["El viaje de Chihiro", 2001, "Spirited Away"], ["Your Name", 2016, "Your Name."], ["Mi vecino Totoro", 1988, "My Neighbor Totoro"],
      ["El increíble castillo vagabundo", 2004, "Howl's Moving Castle"], ["La princesa Mononoke", 1997, "Princess Mononoke"],
      ["Una voz silenciosa", 2016, "A Silent Voice: The Movie"], ["Akira", 1988], ["Suzume", 2022], ["El niño y la garza", 2023, "The Boy and the Heron"],
      ["Jujutsu Kaisen 0", 2021], ["Dragon Ball Super: Broly", 2018], ["Guardianes de la Noche: Tren infinito", 2020, "Demon Slayer -Kimetsu no Yaiba- The Movie: Mugen Train"],
      ["One Piece Film: Red", 2022]])),
  corea: mix(
    series([["El juego del calamar", 2021, "Squid Game"], ["Aterrizaje de emergencia en tu corazón", 2019, "Crash Landing on You"],
      ["Goblin", 2016, "Guardian: The Lonely and Great God"], ["Vincenzo", 2021], ["La gloria", 2022, "The Glory"],
      ["Pretendiente al trono", 2022, "Under the Queen's Umbrella"], ["Estamos muertos", 2022, "All of Us Are Dead"], ["Sweet Home", 2020],
      ["Woo, una abogada extraordinaria", 2022, "Extraordinary Attorney Woo"], ["Descendientes del sol", 2016, "Descendants of the Sun"],
      ["Propuesta laboral", 2022, "Business Proposal"], ["Sonríe, es una orden", 2023, "King the Land"], ["La reina de las lágrimas", 2024, "Queen of Tears"],
      ["Kingdom", 2019], ["Itaewon Class", 2020], ["Start-Up", 2020], ["Está bien no estar bien", 2020, "It's Okay to Not Be Okay"],
      ["Mr. Sunshine", 2018], ["Belleza verdadera", 2020, "True Beauty"], ["¿Qué le pasa a la secretaria Kim?", 2018, "What's Wrong with Secretary Kim"],
      ["Los herederos", 2013, "The Heirs"], ["Boys Over Flowers", 2009], ["Hotel del Luna", 2019], ["El amor es como el chachachá", 2021, "Hometown Cha-Cha-Cha"],
      ["Mi adorable demonio", 2023, "My Demon"], ["Moving", 2023], ["Cuando la vida te da mandarinas", 2025, "When Life Gives You Tangerines"]]),
    movies([["Parásitos", 2019, "Parasite"], ["Tren a Busan", 2016, "Train to Busan"], ["Oldboy", 2003], ["Península", 2020, "Peninsula"],
      ["#Vivo", 2020, "#Alive"], ["Milagro en la celda 7", 2013, "Miracle in Cell No. 7"], ["La doncella", 2016, "The Handmaiden"],
      ["El huésped", 2006, "The Host"], ["Memorias de un asesino", 2003, "Memories of Murder"], ["Exhuma", 2024],
      ["La llamada", 2020, "The Call"], ["Barredoras espaciales", 2021, "Space Sweepers"], ["El extraño", 2016, "The Wailing"]])),
};

// ---------- cards ----------

/** A site item (snapshot, search or listing) as a Card; null without the basics, an https poster or Latin Spanish audio. */
export function cardOf(it) {
  if (!it || !it.id || !it.ref || !it.title || (it.kind !== "movie" && it.kind !== "series") || it.adult === true) return null;
  const badges = Array.isArray(it.badges) ? it.badges : [];
  if (!badges.includes("Latino") || !/^https:\/\//.test(it.poster || "")) return null;
  const genre = Array.isArray(it.genres) ? it.genres[0] : "";
  const ids = it.ids && it.ids.tmdb ? { tmdb: Number(it.ids.tmdb), ...(it.ids.imdb ? { imdb: it.ids.imdb } : {}) } : null;
  return {
    id: String(it.id), ref: String(it.ref), title: String(it.title), kind: it.kind,
    ...(it.year ? { year: String(it.year) } : {}), poster: it.poster,
    ...(/^https:\/\//.test(it.backdrop || "") ? { backdrop: it.backdrop } : {}),
    langs: [...new Set(badges.map((b) => LANG[b]).filter(Boolean))].join(""),
    ...(genre ? { genre } : {}), ...(ids ? { ids } : {}),
  };
}

/** The names a card goes by for "is it the same title": its TMDB id, and its name with kind and year. */
const keysOf = (c) => [c.ids && c.ids.tmdb ? `${c.kind}:${c.ids.tmdb}` : "", slugify(c.title) ? `${slugify(c.title)}|${c.kind}|${c.year || ""}` : ""].filter(Boolean);
function unique(cards, taken = new Set()) {
  const seen = new Set(taken);
  return cards.filter((c) => {
    const keys = keysOf(c);
    if (keys.some((k) => seen.has(k))) return false;
    keys.forEach((k) => seen.add(k));
    return true;
  });
}

/** Strictly the same title: by TMDB id when both have it, else one of its names, its kind and a year within one. */
export function isSame(entry, item) {
  if (!item || item.kind !== entry.kind) return false;
  const id = item.ids && item.ids.tmdb;
  if (entry.tmdb && id) return Number(id) === entry.tmdb;
  const wanted = new Set([entry.title, entry.original].map(slugify).filter(Boolean));
  return [item.title, item.originalTitle].some((n) => wanted.has(slugify(n))) && Math.abs(Number(item.year) - entry.year) <= 1;
}

// ---------- days and stickers ----------

/** The Bogotá day (UTC-5, no daylight saving) of a moment. */
export const dayOf = (ms) => new Date(ms - 5 * 3600 * 1000).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

/** [day] is the day the card was first seen, or null when nobody knows when it arrived. */
export function stickerOf(day, today) {
  const n = day ? daysBetween(day, today) : -1;
  if (n === 0) return { sticker: "LLEGÓ HOY", stickerEn: "ARRIVED TODAY" };
  if (n === 1) return { sticker: "LLEGÓ AYER", stickerEn: "ARRIVED YESTERDAY" };
  if (n >= 2 && n <= 6) {
    const [es, en] = WEEKDAYS[new Date(day + "T00:00:00Z").getUTCDay()];
    return { sticker: "LLEGÓ EL " + es, stickerEn: "ARRIVED " + en };
  }
  return { sticker: "RECIÉN LLEGADA", stickerEn: "JUST ARRIVED" };
}

// ---------- build ----------

/**
 * The file's content, or null when there is too little to replace the previous one.
 * `snapshots`: `{ inicio, peliculas, series }` as in home/; `previous`: the last videoclub.json or null; `search(q)` and
 * `genrePage(ref)`: the site's items (they throw when the site fails); `tmdb`: `{ find(entry), details(id, kind) }` or null.
 */
export async function buildVideoclub({ now, snapshots, previous = null, search, genrePage, tmdb = null, log = () => {} }) {
  const today = dayOf(now);
  const rows = Object.values(snapshots || {}).flatMap((s) => (s && Array.isArray(s.rows) ? s.rows : []));
  const rowItems = (id) => rows.filter((r) => r.id === id).flatMap((r) => r.items || []);
  const pool = rows.flatMap((r) => r.items || []).filter(cardOf);

  let failures = 0; // every request is to the same site: after two failures it is left alone for this run
  const ask = async (fn, arg) => {
    if (failures >= 2) return null;
    try { return await fn(arg); } catch (e) { failures++; log("site: " + String((e && (e.code || e.message)) || e).slice(0, 80)); return null; }
  };

  // Curated lists: what was found less than 7 days ago, else the snapshots, else the site's search.
  const found = {}, foundAt = {};
  const keyOf = (e) => `${e.title}|${e.kind}|${e.year}`;
  const remember = (key, card, at = now) => { found[key] = card; foundAt[key] = at; };
  const todo = [];
  const longest = Math.max(...Object.values(CURATED).map((l) => l.length));
  for (let i = 0; i < longest; i++) { // the lists take turns: each run's searches reach all of them
    for (const entries of Object.values(CURATED)) {
      const e = entries[i];
      if (!e) continue;
      const key = keyOf(e);
      if (key in found || todo.some((t) => keyOf(t) === key)) continue;
      const fresh = previous && previous.found && key in previous.found && now - previous.foundAt?.[key] < FOUND_MS;
      const here = !(fresh && previous.found[key]) && pool.find((it) => isSame(e, it));
      if (here) remember(key, cardOf(here));
      else if (fresh) remember(key, previous.found[key], previous.foundAt[key]);
      else todo.push(e);
    }
  }
  const queue = todo.slice(0, MAX_SEARCHES);
  let searched = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let e = queue.shift(); e; e = queue.shift()) {
      const known = tmdb && !e.tmdb ? await tmdb.find(e) : null;
      const wanted = known ? { ...e, tmdb: known.tmdb, original: e.original || known.original } : e;
      const items = await ask(search, e.title);
      if (!items) continue; // not remembered: asked again next run
      searched++;
      const hit = items.find((it) => isSame(wanted, it) && cardOf(it));
      const card = hit ? cardOf(hit) : null;
      if (card && wanted.tmdb && !card.ids) card.ids = { tmdb: wanted.tmdb };
      remember(keyOf(e), card);
    }
  }));
  const curated = (id) => CURATED[id].map((e) => found[keyOf(e)]).filter(Boolean);

  // A genre: the snapshot rows that hold it, else the site's own page of it.
  const genre = async (id, ref) => {
    let cards = rowItems(id).map(cardOf).filter(Boolean);
    if (cards.length < MIN_SHELF) cards = [...cards, ...((await ask(genrePage, ref)) || []).map(cardOf).filter(Boolean)];
    return cards;
  };
  const turns = (...lists) => Array.from({ length: Math.max(0, ...lists.map((l) => l.length)) }, (_, i) => lists.map((l) => l[i])).flat().filter(Boolean);

  // Arrivals. HackStore prints no language, so its titles count only through the Latino copy the snapshots hold.
  const latino = (it) => cardOf(it) || cardOf(pool.find((p) => isSame({ title: it.title, original: it.originalTitle, year: Number(it.year), kind: it.kind, tmdb: it.ids && it.ids.tmdb }, p)));
  const arrivals = unique(turns(...["lm-movies", "lm-series", "hs-latest", "hs-movies", "hs-series"].map((id) => rowItems(id).map(latino).filter(Boolean))));

  const since = (previous && previous.since) || today; // what the first run saw was already there: it has no arrival day
  const days = {};
  for (const [id, day] of Object.entries((previous && previous.days) || {})) if (daysBetween(day, today) <= KEEP_DAYS) days[id] = day;
  for (const c of arrivals) days[c.id] = (previous && previous.days && previous.days[c.id]) || today;
  const arrivedOn = (c) => (days[c.id] !== since ? days[c.id] : null);

  // TMDB, for the cards that have an id: popularity, es-MX poster, original language.
  const details = new Map();
  const learn = async (cards) => {
    if (!tmdb) return;
    const ask8 = cards.filter((c) => c.ids && c.ids.tmdb && !details.has(keysOf(c)[0]));
    for (let i = 0; i < ask8.length; i += 8) await Promise.all(ask8.slice(i, i + 8).map(async (c) => details.set(keysOf(c)[0], await tmdb.details(c.ids.tmdb, c.kind))));
  };
  const info = (c) => (c.ids && c.ids.tmdb && details.get(keysOf(c)[0])) || null;
  const picture = (c, size, back) => {
    const d = info(c);
    const out = { ...c };
    if (d && d.poster) out.poster = "https://image.tmdb.org/t/p/" + size + d.poster;
    if (back && d && d.backdrop) out.backdrop = "https://image.tmdb.org/t/p/" + back + d.backdrop;
    return out;
  };

  // Hero: the most popular of the last 7 days' arrivals, then the rows' first ones; at least 1 series and 2 films.
  await learn(arrivals);
  const recent = arrivals.filter((c) => arrivedOn(c) && daysBetween(arrivedOn(c), today) < 7)
    .sort((a, b) => ((info(b)?.popularity || 0) - (info(a)?.popularity || 0)) || days[b.id].localeCompare(days[a.id]));
  const ranked = unique([...recent, ...arrivals]);
  const of = (kind, n) => ranked.filter((c) => c.kind === kind).slice(0, n);
  const must = new Set([...of("series", 1), ...of("movie", 2)]);
  let room = MAX_HERO - must.size;
  const stars = ranked.filter((c) => must.has(c) || room-- > 0);
  const hero = stars.map((c) => ({ card: picture(c, "w780", "w1280"), ...stickerOf(arrivedOn(c), today) }));

  const japanese = [];
  if (tmdb) {
    const animated = unique(pool.filter((it) => (it.genres || []).includes("Animación")).map(cardOf));
    await learn(animated);
    japanese.push(...animated.filter((c) => info(c)?.language === "ja"));
  }

  const taken = new Set(stars.flatMap(keysOf));
  const shelves = [];
  const shelf = (id, title, titleEn, cards, extra = {}) => {
    const before = new Set((shelves.at(-1)?.items || []).flatMap(keysOf));
    const items = unique(cards, before).slice(0, MAX_SHELF);
    if (items.length >= MIN_SHELF) shelves.push({ id, title, titleEn, ...extra, items });
  };
  const top10 = Object.values(snapshots || {}).flatMap((s) => (s?.rows || []).filter((r) => r.id === "top10").flatMap((r) => r.items)); // Inicio's first
  shelf("alquiladas", "Las más alquiladas", "Most rented", unique(top10.map(cardOf).filter(Boolean)).slice(0, 10), { numbered: true });
  shelf("doblajes", "Doblajes que no se olvidan", "Unforgettable dubs", curated("doblajes"));
  shelf("llegadas", "Recién llegadas en latino", "Just arrived in Latin Spanish", arrivals.filter((c) => !keysOf(c).some((k) => taken.has(k))));
  shelf("terror", "Pasillo de terror", "Horror aisle", await genre("g-terror-movie", "genre:terror:movie"), { tone: "red" });
  shelf("ninos", "Pasillo de los niños", "Kids aisle", turns(await genre("g-animacion-movie", "genre:animacion:movie"),
    await genre("g-familia-movie", "genre:familia:movie"), await genre("g-kids-tv", "genre:kids:tv")), { tone: "yellow" });
  shelf("anime", "Pasillo de anime", "Anime aisle", [...curated("anime"), ...japanese], { tone: "blue" });
  shelf("noventas", "Clásicos de los 90", "90s classics", curated("noventas"));
  shelf("palomitas", "Para verla con palomitas", "With popcorn", turns(await genre("g-accion-movie", "genre:accion:movie"), await genre("g-aventura-movie", "genre:aventura:movie")));
  shelf("corea", "Pasillo de Corea", "Korean aisle", curated("corea"));
  shelf("risa", "Pasillo de la risa", "Comedy aisle", await genre("g-comedia-movie", "genre:comedia:movie"), { tone: "yellow" });
  shelf("maraton", "Para maratonear", "Binge-worthy", turns(await genre("g-drama-tv", "genre:drama:tv"), await genre("g-crimen-tv", "genre:crimen:tv")));

  log(`${searched} searches, ${Math.max(0, todo.length - MAX_SEARCHES)} titles left for later runs`);
  if (hero.length < MIN_HERO || shelves.length < MIN_SHELVES) {
    log(`too little (${hero.length} in the hero, ${shelves.length} shelves): previous file kept`);
    return null;
  }
  await learn(shelves.flatMap((s) => s.items));
  for (const s of shelves) s.items = s.items.map((c) => picture(c, "w342"));
  return { v: 1, at: now, since, days, hero, shelves, found, foundAt };
}

/** TMDB in Node; the key never reaches a log line. */
export function makeTmdb({ key, fetchFn = fetch, log = () => {} }) {
  const get = async (path, params) => {
    try {
      const q = new URLSearchParams({ api_key: key, language: "es-MX", ...params });
      const r = await fetchFn(`https://api.themoviedb.org/3/${path}?${q}`, { signal: AbortSignal.timeout(10000) });
      return r.ok ? await r.json() : null;
    } catch (e) { log("TMDB: " + String((e && e.message) || e).split(key).join("***").slice(0, 120)); return null; }
  };
  const type = (kind) => (kind === "series" ? "tv" : "movie");
  return {
    async find(e) {
      const j = await get("search/" + type(e.kind), { query: e.original || e.title, include_adult: "false" });
      const hit = (j?.results || []).find((r) => isSame(e, { kind: e.kind, title: r.title || r.name, originalTitle: r.original_title || r.original_name, year: String(r.release_date || r.first_air_date || "").slice(0, 4) }));
      return hit ? { tmdb: hit.id, original: hit.original_title || hit.original_name } : null;
    },
    async details(id, kind) {
      const j = await get(`${type(kind)}/${id}`);
      return j ? { popularity: Number(j.popularity) || 0, poster: j.poster_path, backdrop: j.backdrop_path, language: j.original_language } : null;
    },
  };
}

async function main() {
  const started = Date.now();
  const log = (m) => console.log("videoclub: " + m);
  const read = (name) => { try { return JSON.parse(readFileSync(new URL(`home/${name}.json`, ROOT), "utf8")); } catch (_) { return null; } };
  const { createKino } = await import("../sdk/kino-shim.mjs");
  const manifest = JSON.parse(readFileSync(new URL("kino-plugin.json", ROOT), "utf8"));
  const { kino } = createKino(manifest, { lang: "es-CO", device: "phone" });
  globalThis.kino = kino;
  const lamovie = await import("../src/sources/lamovie.js");
  const { makeRequester } = await import("../src/util/http.js");
  const { dress, browsePage } = await import("../src/catalog.js");
  const { readSettings } = await import("../src/settings.js");

  const key = String(process.env.KINO_TMDB_KEY || "").trim();
  if (!key) log("no TMDB key (KINO_TMDB_KEY): site posters, no popularity");
  const previous = read("videoclub");
  const data = await buildVideoclub({
    now: Date.now(), previous, log,
    snapshots: { inicio: read("inicio"), peliculas: read("peliculas"), series: read("series") },
    search: async (q) => {
      const req = makeRequester(kino, { budget: 3, deadline: Date.now() + 10000 });
      return (await lamovie.search(q, { req })).map((i) => dress(kino, i));
    },
    genrePage: async (ref) => (await browsePage(kino, readSettings(kino), ref)).items,
    tmdb: key ? makeTmdb({ key, log }) : null,
  });
  if (!data) return;
  const same = (d) => JSON.stringify([d.days, d.hero, d.shelves, d.found]);
  if (previous && same(previous) === same(data) && data.at - previous.at < KEEP_MS) return log("unchanged");
  writeFileSync(new URL("home/videoclub.json", ROOT), JSON.stringify(data) + "\n");
  log(`hero ${data.hero.length}; ${data.shelves.map((s) => `${s.id} ${s.items.length}`).join(", ")}; ${Math.round((Date.now() - started) / 1000)} s`);
}

// Never fails the Action: the previous file stays.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    const key = String(process.env.KINO_TMDB_KEY || "").trim();
    const text = String((e && e.message) || e);
    console.log("videoclub: failed: " + (key ? text.split(key).join("***") : text).slice(0, 160));
  });
}
