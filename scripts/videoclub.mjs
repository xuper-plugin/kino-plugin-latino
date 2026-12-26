// Home "videoclub": writes home/videoclub.json from the three tab snapshots scripts/home-snapshot.mjs just wrote, asking the site
// only for what they do not hold (the curated lists through its search, a genre page a snapshot lacks). Runs in the same GitHub
// Action, right after it. Only titles with Latin Spanish audio (a HackStore listing prints no language: it is read per title from
// its player rows) and an https poster; on too little it writes nothing, and it never
// fails the Action. TMDB (KINO_TMDB_KEY) adds es-MX posters and popularity; without it the file is written all the same.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { slugify } from "../src/util/slug.js";

const ROOT = new URL("../", import.meta.url);
const DAY = 24 * 3600 * 1000;
const FOUND_MS = 7 * DAY;
const KEEP_DAYS = 30;
const KEEP_MS = 12 * 3600 * 1000; // an unchanged file under this age is not rewritten (no empty commit)
const FIRST_SEARCHES = 240, MAX_SEARCHES = 60, MAX_CHECKS = 60; // the first run has nothing remembered yet
const AT_ONCE = 3;
const TRENDING = 10, RECENT_IN_GENRE = 3, OLDEST_UNCURATED = 1985, TOP_SINCE = 2015, ENOUGH = 12;
const NOT_FICTION = [10763, 10767, 10764, 10766]; // TMDB's news, talk, reality and soap
const MIN_SHELF = 6, MAX_SHELF = 24, MIN_SHELVES = 5, MIN_HERO = 4, MAX_HERO = 6;
const LANG = { Latino: "L", Castellano: "E", Subtitulado: "S" };
const WEEKDAYS = [["DOMINGO", "SUNDAY"], ["LUNES", "MONDAY"], ["MARTES", "TUESDAY"], ["MIÉRCOLES", "WEDNESDAY"],
  ["JUEVES", "THURSDAY"], ["VIERNES", "FRIDAY"], ["SÁBADO", "SATURDAY"]];

// ---------- curated lists: [title, year, original title?, ...other names the sites use] ----------

const list = (kind, rows) => rows.map(([title, year, original, ...aka]) => ({ title, year, kind, ...(original ? { original } : {}), ...(aka.length ? { aka } : {}) }));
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
  noventas: movies([["Titanic", 1997], ["Jurassic Park", 1993, "Jurassic Park", "Parque Jurásico"], ["Terminator 2: El juicio final", 1991, "Terminator 2: Judgment Day"],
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
    movies([["Parásitos", 2019, "Parasite"], ["Tren a Busan", 2016, "Train to Busan", "Estación Zombie: Tren a Busan"], ["Oldboy", 2003], ["Península", 2020, "Peninsula"],
      ["#Vivo", 2020, "#Alive"], ["Milagro en la celda 7", 2013, "Miracle in Cell No. 7"], ["La doncella", 2016, "The Handmaiden"],
      ["El huésped", 2006, "The Host"], ["Memorias de un asesino", 2003, "Memories of Murder"], ["Exhuma", 2024],
      ["La llamada", 2020, "The Call"], ["Barredoras espaciales", 2021, "Space Sweepers"], ["El extraño", 2016, "The Wailing"]])),
  terror: mix(
    movies([["It (Eso)", 2017, "It", "Eso", "It"], ["El conjuro", 2013, "The Conjuring"], ["Annabelle", 2014], ["La monja", 2018, "The Nun"],
      ["It: Capítulo dos", 2019, "It Chapter Two", "It Capítulo 2"], ["El exorcista", 1973, "The Exorcist"], ["Scream", 1996], ["Halloween", 2018],
      ["El juego del miedo", 2004, "Saw"], ["Destino final", 2000, "Final Destination"], ["El aro", 2002, "The Ring"], ["El resplandor", 1980, "The Shining"],
      ["El conjuro 2", 2016, "The Conjuring 2"], ["El conjuro 3: El diablo me obligó a hacerlo", 2021, "The Conjuring: The Devil Made Me Do It"],
      ["Pesadilla en lo profundo de la noche", 1984, "A Nightmare on Elm Street", "Pesadilla en la calle Elm"], ["Sonríe", 2022, "Smile"], ["M3GAN", 2022],
      ["Un lugar en silencio", 2018, "A Quiet Place"], ["La noche del demonio", 2010, "Insidious"], ["Siniestro", 2012, "Sinister"],
      ["El legado del diablo", 2018, "Hereditary"], ["Actividad paranormal", 2007, "Paranormal Activity"], ["La bruja", 2015, "The Witch"], ["Terrifier", 2016],
      ["Terrifier 3", 2024], ["Chucky: El muñeco diabólico", 1988, "Child's Play", "Chucky"], ["Háblame", 2022, "Talk to Me"], ["El telefono negro", 2021, "The Black Phone"]]),
    series([["It: Bienvenidos a Derry", 2025, "It: Welcome to Derry"], ["Chucky", 2021], ["Stranger Things", 2016], ["American Horror Story", 2011]])),
  ninos: mix(
    movies([["Moana", 2016], ["Frozen", 2013, "Frozen", "Frozen: Una aventura congelada"], ["Coco", 2017], ["Encanto", 2021], ["Zootopia", 2016],
      ["Minions", 2015], ["Mi villano favorito", 2010, "Despicable Me"], ["Intensa-Mente", 2015, "Inside Out", "Intensamente"], ["Cars", 2006],
      ["Up: Una aventura de altura", 2009, "Up"], ["Cómo entrenar a tu dragón", 2010, "How to Train Your Dragon"],
      ["Super Mario Bros.: La película", 2023, "The Super Mario Bros. Movie"], ["Sonic, la película", 2020, "Sonic the Hedgehog"],
      ["El Gato con Botas: El último deseo", 2022, "Puss in Boots: The Last Wish"], ["Trolls", 2016], ["Hotel Transylvania", 2012], ["Intensa-Mente 2", 2024, "Inside Out 2"],
      ["Moana 2", 2024], ["Frozen 2", 2019, "Frozen II"], ["Ratatouille", 2007], ["Madagascar", 2005]]),
    series([["Bluey", 2018], ["Paw Patrol", 2013, "PAW Patrol"], ["Peppa Pig", 2004], ["Pocoyó", 2005, "Pocoyo"], ["Hora de aventura", 2010, "Adventure Time"],
      ["Un show más", 2010, "Regular Show"], ["Gravity Falls", 2012], ["Phineas y Ferb", 2007, "Phineas and Ferb"], ["Las chicas superpoderosas", 1998, "The Powerpuff Girls"]])),
  palomitas: movies([["Avengers: Endgame", 2019], ["Avengers: Infinity War", 2018], ["Spider-Man: Sin camino a casa", 2021, "Spider-Man: No Way Home"],
    ["Deadpool", 2016], ["Batman: El caballero de la noche", 2008, "The Dark Knight", "El caballero de la noche"], ["Rápidos y furiosos", 2001, "The Fast and the Furious"],
    ["Rápidos y furiosos 7", 2015, "Furious 7"], ["John Wick", 2014, "John Wick", "Sin control"], ["Misión imposible: Sentencia mortal", 2023, "Mission: Impossible - Dead Reckoning Part One"],
    ["Top Gun: Maverick", 2022], ["Mad Max: Furia en el camino", 2015, "Mad Max: Fury Road"],
    ["Piratas del Caribe: La maldición del Perla Negra", 2003, "Pirates of the Caribbean: The Curse of the Black Pearl"],
    ["Indiana Jones y los cazadores del arca perdida", 1981, "Raiders of the Lost Ark"], ["Transformers", 2007], ["Iron Man", 2008], ["Gladiador", 2000, "Gladiator"],
    ["300", 2006], ["Duna", 2021, "Dune"], ["Avatar", 2009], ["Jurassic World", 2015, "Jurassic World", "Mundo Jurásico"], ["Godzilla y Kong: El nuevo imperio", 2024, "Godzilla x Kong: The New Empire"],
    ["Deadpool & Wolverine", 2024, "Deadpool & Wolverine", "Deadpool y Wolverine"], ["Rápidos y furiosos 5", 2011, "Fast Five"], ["John Wick 4", 2023, "John Wick: Chapter 4"],
    ["Avengers", 2012, "The Avengers", "Los Vengadores"], ["Black Panther", 2018, "Black Panther", "Pantera Negra"], ["Duna: Parte dos", 2024, "Dune: Part Two"],
    ["Avatar: El camino del agua", 2022, "Avatar: The Way of Water"], ["Matrix", 1999, "The Matrix"], ["Gladiador II", 2024, "Gladiator II"]]),
  risa: movies([["¿Qué pasó ayer?", 2009, "The Hangover"], ["Supercool", 2007, "Superbad"], ["Son como niños", 2010, "Grown Ups"], ["Click: Perdiendo el control", 2006, "Click"],
    ["Una esposa de mentira", 2011, "Just Go with It"], ["Ted", 2012], ["Scary Movie", 2000], ["¿Y dónde están las rubias?", 2004, "White Chicks"], ["Norbit", 2007],
    ["El dictador", 2012, "The Dictator"], ["Mentiroso, mentiroso", 1997, "Liar Liar"], ["Todopoderoso", 2003, "Bruce Almighty"], ["Una noche en el museo", 2006, "Night at the Museum"],
    ["Las vacaciones de Mr. Bean", 2007, "Mr. Bean's Holiday"], ["Austin Powers: El espía seductor", 1999, "Austin Powers: The Spy Who Shagged Me"], ["Tonto y retonto", 1994, "Dumb and Dumber"],
    ["Loco por Mary", 1998, "There's Something About Mary"], ["Damas en guerra", 2011, "Bridesmaids"], ["Virgen a los 40", 2005, "The 40-Year-Old Virgin"],
    ["Hazme reír", 2009, "Funny People"], ["Pequeños gigantes", 1960], ["Ahí está el detalle", 1940], ["La máscara", 1994, "The Mask"], ["¿Qué pasó ayer? Parte II", 2011, "The Hangover Part II"],
    ["Son como niños 2", 2013, "Grown Ups 2"], ["Como si fuera la primera vez", 2004, "50 First Dates"], ["El aguador", 1998, "The Waterboy"], ["Zoolander", 2001],
    ["Escuela de rock", 2003, "School of Rock"], ["No se aceptan devoluciones", 2013]]),
  maraton: series([["Breaking Bad", 2008], ["Game of Thrones", 2011, "Game of Thrones", "Juego de tronos"], ["Prison Break", 2005], ["The Walking Dead", 2010],
    ["La casa de papel", 2017, "Money Heist"], ["Stranger Things", 2016], ["Lost", 2004], ["Dexter", 2006], ["Supernatural", 2005, "Supernatural", "Sobrenatural"],
    ["La ley y el orden: Unidad de víctimas especiales", 1999, "Law & Order: Special Victims Unit"], ["Grey's Anatomy", 2005, "Grey's Anatomy", "Anatomía de Grey"],
    ["Pablo Escobar: El patrón del mal", 2012, "Pablo Escobar, el patrón del mal", "El patrón del mal"], ["Pasión de gavilanes", 2003], ["Yo soy Betty, la fea", 1999, "Betty la fea"],
    ["Rosario Tijeras", 2016], ["El señor de los cielos", 2013], ["Vikingos", 2013, "Vikings"], ["Peaky Blinders", 2013], ["The Last of Us", 2023], ["Merlina", 2022, "Wednesday"],
    ["Los Soprano", 1999, "The Sopranos"], ["Narcos", 2015], ["Better Call Saul", 2015], ["Sons of Anarchy", 2008], ["La casa del dragón", 2022, "House of the Dragon"],
    ["The Boys", 2019], ["Outlander", 2014], ["Élite", 2018], ["Lucifer", 2016], ["Mentes criminales", 2005, "Criminal Minds"]]),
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

const namesOf = (e) => [e.title, ...(e.aka || []), e.original].filter(Boolean);
/** Letters, but none Latin (功夫). */
const foreign = (title) => /\p{L}/u.test(title) && !/\p{Script=Latin}/u.test(title);

/** Strictly the same title: by TMDB id when both have it, else one of its names, its kind and a year within one. */
export function isSame(entry, item) {
  if (!item || item.kind !== entry.kind) return false;
  const id = item.ids && item.ids.tmdb;
  if (entry.tmdb && id) return Number(id) === entry.tmdb;
  const wanted = new Set(namesOf(entry).map(slugify).filter(Boolean));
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
 * `snapshots`: `{ inicio, peliculas, series }` as in home/; `previous`: the last videoclub.json or null. The site calls (they
 * throw when the site fails): `search(q)` LaMovie's items, `genrePage(ref)` its genre page, `hsFind(slug, kind)` HackStore's
 * item or null, `hsLatino(item)` whether its player offers Latin Spanish (null: it has no links yet). `tmdb`:
 * `{ find(entry), details(id, kind), trending() }` or null.
 */
export async function buildVideoclub({ now, snapshots, previous = null, search, genrePage, hsFind, hsLatino, tmdb = null, log = () => {} }) {
  const today = dayOf(now);
  const year = Number(today.slice(0, 4));
  const isNew = (c) => Number(c.year) >= year - 1;
  let rows = Object.values(snapshots || {}).flatMap((s) => (s && Array.isArray(s.rows) ? s.rows : []));
  const rowItems = (id) => rows.filter((r) => r.id === id).flatMap((r) => r.items || []);

  const FAILED = Symbol("failed");
  const failures = { lamovie: 0, hackstore: 0 }; // after two failures a site is left alone for this run
  const ask = async (site, fn, ...args) => {
    if (failures[site] >= 2) return FAILED;
    try { return await fn(...args); } catch (e) { failures[site]++; log(`${site}: ${String((e && (e.code || e.message)) || e).slice(0, 80)}`); return FAILED; }
  };
  const inThrees = async (queue, work) => { await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let x = queue.shift(); x; x = queue.shift()) await work(x); })); };

  // HackStore's language, per title, remembered 7 days (1 day when its player is still empty: a new upload gets links later).
  // true, false, or undefined when it cannot be asked in this run.
  const latino = {};
  for (const [ref, v] of Object.entries((previous && previous.latino) || {})) if (now - v.at < (v.empty ? DAY : FOUND_MS)) latino[ref] = v;
  let checks = 0, passed = 0;
  const isLatino = async (it) => {
    if (latino[it.ref]) return latino[it.ref].ok;
    if (checks >= MAX_CHECKS || failures.hackstore >= 2) return undefined;
    checks++;
    const ok = await ask("hackstore", hsLatino, it);
    if (ok === FAILED) return undefined;
    if (ok) passed++;
    latino[it.ref] = { ok: ok === true, at: now, ...(ok === null ? { empty: true } : {}) };
    return ok === true;
  };

  // The snapshots' HackStore titles: the Top 10s first, then the newest of its own rows. One with a LaMovie copy needs no check.
  const sameAs = (it, list) => list.find((p) => isSame({ title: it.title, original: it.originalTitle, year: Number(it.year), kind: it.kind, tmdb: it.ids && it.ids.tmdb }, p));
  const printed = rows.flatMap((r) => r.items || []).filter(cardOf);
  const unchecked = [...rowItems("top10"), ...[...rowItems("hs-latest"), ...rowItems("hs-movies"), ...rowItems("hs-series")].sort((a, b) => isNew(b) - isNew(a))]
    .filter((it) => String(it.ref).startsWith("hs:") && cardOf({ ...it, badges: ["Latino"] }) && !sameAs(it, printed));
  await inThrees([...new Map(unchecked.map((it) => [it.ref, it])).values()], isLatino);
  rows = rows.map((r) => ({ ...r, items: (r.items || []).map((it) => (latino[it.ref]?.ok ? { ...it, badges: ["Latino", ...(it.badges || [])] } : it)) }));
  const pool = rows.flatMap((r) => r.items).filter(cardOf);

  // TMDB, for the cards that have an id: popularity, es-MX title and poster, original language.
  const details = new Map();
  const learn = async (cards) => {
    if (!tmdb) return;
    const todo = cards.filter((c) => c.ids && c.ids.tmdb && !details.has(keysOf(c)[0]));
    for (let i = 0; i < todo.length; i += 8) await Promise.all(todo.slice(i, i + 8).map(async (c) => details.set(keysOf(c)[0], await tmdb.details(c.ids.tmdb, c.kind))));
  };
  const info = (c) => (c.ids && c.ids.tmdb && details.get(`${c.kind}:${c.ids.tmdb}`)) || null;
  const popularity = (c) => info(c)?.popularity || 0;
  await learn(pool.map(cardOf).filter((c) => foreign(c.title)));
  /** A card the screen can name: a title in another script takes TMDB's es-MX one, or is left out. */
  const named = (card) => {
    if (!card || !foreign(card.title)) return card;
    const title = info(card)?.title;
    return title && !foreign(title) ? { ...card, title } : null;
  };
  const toCard = (it) => named(cardOf(it));

  // Curated lists and TMDB's trending titles: what was found less than 7 days ago, else the snapshots, else LaMovie's search and HackStore's slug.
  const found = {}, foundAt = {};
  const keyOf = (e) => `${e.title}|${e.kind}|${e.year}`;
  const remember = (key, card, at = now) => { found[key] = card; foundAt[key] = at; };
  /** Whether [e] is settled without asking the site. */
  const recall = (e) => {
    const key = keyOf(e);
    if (key in found) return true;
    const fresh = previous && previous.found && key in previous.found && now - previous.foundAt?.[key] < FOUND_MS;
    const here = !(fresh && previous.found[key]) && pool.find((it) => isSame(e, it));
    if (here) remember(key, cardOf(here));
    else if (fresh) remember(key, previous.found[key], previous.foundAt[key]);
    return Boolean(here || fresh);
  };
  const budget = previous && Object.keys(previous.found || {}).length ? MAX_SEARCHES : FIRST_SEARCHES;
  let searched = 0, left = 0;
  const lookup = async (e, limit) => {
    const spent = () => searched >= limit && ++left > 0;
    if (spent()) return;
    const known = tmdb && !e.tmdb ? await tmdb.find(e) : null;
    const wanted = known ? { ...e, tmdb: known.tmdb, original: e.original || known.original } : e;
    const names = [...new Map(namesOf(wanted).map((n) => [slugify(n), n])).entries()].filter(([slug]) => slug);
    let whole = true; // false: something could not be asked, so "not found" is not remembered
    const done = (card) => remember(keyOf(e), card && wanted.tmdb && !card.ids ? { ...card, ids: { tmdb: wanted.tmdb } } : card);
    for (const [slug, name] of names) {
      if (spent()) return;
      searched++;
      const items = await ask("lamovie", search, name);
      if (items === FAILED) whole = false;
      else {
        const hit = items.find((it) => isSame(wanted, it) && cardOf(it));
        if (hit) return done(cardOf(hit));
      }
      if (spent()) return;
      searched++;
      const hs = await ask("hackstore", hsFind, `${slug}-${e.year}`, e.kind);
      if (hs === FAILED) whole = false;
      else if (hs && isSame(wanted, hs)) {
        const ok = await isLatino(hs);
        if (ok === undefined) whole = false;
        const card = ok && cardOf({ ...hs, badges: ["Latino"] });
        if (card) return done(card);
      }
    }
    if (whole) done(null);
  };

  // Trending first (what people watch now), with at most half the run's searches, until ten are found.
  const trending = tmdb ? await tmdb.trending() : [];
  const trendingHits = () => trending.filter((e) => found[keyOf(e)]).length;
  await inThrees(trending.filter((e) => !recall(e)), async (e) => { if (trendingHits() < TRENDING) await lookup(e, budget / 2); });

  const todo = [];
  const longest = Math.max(...Object.values(CURATED).map((l) => l.length));
  for (let i = 0; i < longest; i++) { // the lists take turns: each run's searches reach all of them
    for (const entries of Object.values(CURATED)) {
      const e = entries[i];
      if (e && !recall(e) && !todo.some((t) => keyOf(t) === keyOf(e))) todo.push(e);
    }
  }
  await inThrees(todo, (e) => lookup(e, budget));
  const curated = (id) => CURATED[id].map((e) => named(found[keyOf(e)])).filter(Boolean);

  // A genre: the snapshot rows that hold it, else the site's own page of it.
  const genre = async (id, ref) => {
    let cards = rowItems(id).map(toCard).filter(Boolean);
    if (cards.length < MIN_SHELF) {
      const page = await ask("lamovie", genrePage, ref);
      if (page !== FAILED) cards = [...cards, ...page.map(toCard).filter(Boolean)];
    }
    return cards;
  };
  const turns = (...lists) => Array.from({ length: Math.max(0, ...lists.map((l) => l.length)) }, (_, i) => lists.map((l) => l[i])).flat().filter(Boolean);

  // Arrivals. A HackStore title that did not pass may still count through the Latino copy the snapshots hold.
  const inLatino = (it) => toCard(cardOf(it) ? it : sameAs(it, pool));
  const arrivals = unique(turns(...["hs-latest", "lm-movies", "hs-series", "lm-series", "hs-movies"].map((id) => rowItems(id).map(inLatino).filter(Boolean))));

  const since = (previous && previous.since) || today; // what the first run saw was already there: it has no arrival day
  const days = {};
  for (const [id, day] of Object.entries((previous && previous.days) || {})) if (daysBetween(day, today) <= KEEP_DAYS) days[id] = day;
  for (const c of arrivals) days[c.id] = (previous && previous.days && previous.days[c.id]) || today;
  const arrivedOn = (c) => (days[c.id] !== since ? days[c.id] : null);

  const plain = (t) => String(t).normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase();
  const picture = (c, size, back) => {
    const d = info(c);
    const out = { ...c };
    if (d && d.title && plain(d.title) === plain(c.title)) out.title = d.title; // the site's, but for its accents and capitals
    if (d && d.poster) out.poster = "https://image.tmdb.org/t/p/" + size + d.poster;
    if (back && d && d.backdrop) out.backdrop = "https://image.tmdb.org/t/p/" + back + d.backdrop;
    return out;
  };

  // What people watch: TMDB's trending ones found here, in its order.
  const watched = trending.map((e) => named(found[keyOf(e)])).filter(Boolean).slice(0, TRENDING);
  const wanted = watched.filter(isNew);
  // Hero: this year's and last year's only; the most popular of the last 7 days' arrivals (4 at most lead), what people watch,
  // then the rows' order; series and films mixed.
  await learn([...arrivals, ...wanted]);
  const fresh = arrivals.filter(isNew);
  const recent = fresh.filter((c) => arrivedOn(c) && daysBetween(arrivedOn(c), today) < 7)
    .sort((a, b) => (popularity(b) - popularity(a)) || days[b.id].localeCompare(days[a.id]));
  const ranked = unique([...recent.slice(0, 4), ...wanted, ...recent.slice(4), ...[...fresh].sort((a, b) => popularity(b) - popularity(a))]);
  const of = (kind, n) => ranked.filter((c) => c.kind === kind).slice(0, n);
  const must = new Set([...of("series", 1), ...of("movie", 2)]);
  let room = MAX_HERO - must.size;
  const stars = ranked.filter((c) => must.has(c) || room-- > 0);
  const hero = stars.map((c) => ({ card: picture(c, "w780", "w1280"), ...(!arrivedOn(c) && wanted.includes(c) ? { sticker: "LA MÁS PEDIDA", stickerEn: "MOST WANTED" } : stickerOf(arrivedOn(c), today)) }));

  const japanese = [];
  if (tmdb) {
    const animated = unique(pool.filter((it) => (it.genres || []).includes("Animación")).map(toCard).filter(Boolean));
    await learn(animated);
    japanese.push(...animated.filter((c) => info(c)?.language === "ja"));
  }

  const rated = new Set(pool.filter((it) => it.rating > 0).map((it) => String(it.id)));
  const ratedFirst = (cards) => [...cards].sort((a, b) => rated.has(b.id) - rated.has(a.id));
  const byPopularity = (a, b) => popularity(b) - popularity(a);
  const taken = new Set(stars.flatMap(keysOf));
  const shelves = [];
  /** [hand]: the cards that come from a curated list; one already in sight earlier (a shelf's first 6) counts once. */
  const shelf = async (id, title, titleEn, cards, { order = byPopularity, hand = new Set(), ...extra } = {}) => {
    await learn(cards);
    const before = new Set((shelves.at(-1)?.items || []).flatMap(keysOf));
    const all = unique(order ? [...cards].sort(order) : cards, before);
    const seen = new Set(shelves.flatMap((s) => s.items.slice(0, 6).flatMap(keysOf)));
    const again = new Set(all.filter((c) => hand.has(c) && keysOf(c).some((k) => seen.has(k))));
    const others = all.filter((c) => !again.has(c));
    const items = (others.length >= ENOUGH ? others : [...others, ...again]).slice(0, MAX_SHELF);
    if (items.length >= MIN_SHELF) shelves.push({ id, title, titleEn, ...extra, items });
  };
  const list = (id, title, titleEn, more = [], extra = {}) => {
    const cards = curated(id);
    return shelf(id, title, titleEn, [...cards, ...more], { hand: new Set(cards), ...extra });
  };
  /** A genre's shelf: a few of its newest, then the curated ones by popularity, then the rest of it that is not too old. */
  const themed = async (id, title, titleEn, row, extra = {}) => {
    const hand = curated(id);
    await learn([...row, ...hand]);
    const ordered = (cards) => [...cards].sort(byPopularity);
    await shelf(id, title, titleEn, [...ordered(row.filter(isNew)).slice(0, RECENT_IN_GENRE), ...ordered(hand),
      ...ordered(row.filter((c) => Number(c.year) >= OLDEST_UNCURATED))], { order: null, hand: new Set(hand), ...extra });
  };
  // What people watch, then the Top 10s' (Inicio's first), the newer ones first.
  const top = rowItems("top10").map(inLatino).filter(Boolean);
  const newer = (c) => Number(c.year) >= TOP_SINCE;
  await shelf("alquiladas", "Las más alquiladas", "Most rented",
    unique([...watched, ...top.filter(newer), ...top.filter((c) => !newer(c))]).slice(0, TRENDING), { order: null, numbered: true });
  await list("doblajes", "Doblajes que no se olvidan", "Unforgettable dubs");
  await shelf("llegadas", "Recién llegadas en latino", "Just arrived in Latin Spanish", arrivals.filter((c) => !keysOf(c).some((k) => taken.has(k))),
    { order: (a, b) => (isNew(b) - isNew(a)) || byPopularity(a, b) });
  await themed("terror", "Pasillo de terror", "Horror aisle", await genre("g-terror-movie", "genre:terror:movie"), { tone: "red" });
  await themed("ninos", "Pasillo de los niños", "Kids aisle", ratedFirst(turns(await genre("g-animacion-movie", "genre:animacion:movie"),
    await genre("g-familia-movie", "genre:familia:movie"), await genre("g-kids-tv", "genre:kids:tv"))), { tone: "yellow" });
  await list("anime", "Pasillo de anime", "Anime aisle", japanese, { tone: "blue" });
  await list("noventas", "Clásicos de los 90", "90s classics");
  await themed("palomitas", "Para verla con palomitas", "With popcorn",
    ratedFirst(turns(await genre("g-accion-movie", "genre:accion:movie"), await genre("g-aventura-movie", "genre:aventura:movie"))));
  await list("corea", "Pasillo de Corea", "Korean aisle");
  await themed("risa", "Pasillo de la risa", "Comedy aisle", ratedFirst(await genre("g-comedia-movie", "genre:comedia:movie")), { tone: "yellow" });
  await themed("maraton", "Para maratonear", "Binge-worthy", turns(await genre("g-drama-tv", "genre:drama:tv"), await genre("g-crimen-tv", "genre:crimen:tv")));

  log(`${searched} searches (${left} titles left for later runs), ${checks} HackStore language checks, ${passed} Latino`);
  if (hero.length < MIN_HERO || shelves.length < MIN_SHELVES) {
    log(`too little (${hero.length} in the hero, ${shelves.length} shelves): previous file kept`);
    return null;
  }
  for (const s of shelves) s.items = s.items.map((c) => picture(c, "w342"));
  return { v: 1, at: now, since, days, hero, shelves, found, foundAt, latino };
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
    async trending() {
      const out = [];
      for (let page = 1; page <= 3; page++) {
        for (const r of (await get("trending/all/week", { page }))?.results || []) {
          const kind = r.media_type === "tv" ? "series" : r.media_type === "movie" ? "movie" : null;
          const year = Number(String(r.release_date || r.first_air_date || "").slice(0, 4));
          if (!kind || !year || (r.genre_ids || []).some((g) => NOT_FICTION.includes(g))) continue;
          out.push({ title: r.title || r.name, original: r.original_title || r.original_name, year, kind, tmdb: r.id });
        }
      }
      return out;
    },
    async details(id, kind) {
      const j = await get(`${type(kind)}/${id}`);
      return j ? { title: j.title || j.name, popularity: Number(j.popularity) || 0, poster: j.poster_path, backdrop: j.backdrop_path, language: j.original_language } : null;
    },
  };
}

async function main() {
  const started = Date.now();
  const log = (m) => console.log("videoclub: " + m);
  const read = (name) => { try { return JSON.parse(readFileSync(new URL(`home/${name}.json`, ROOT), "utf8")); } catch (_) { return null; } };
  const { createKino } = await import("../sdk/kino-shim.mjs");
  const manifest = JSON.parse(readFileSync(new URL("kino-plugin.json", ROOT), "utf8"));
  let requests = 0;
  const { kino, resetBudget } = createKino(manifest, { lang: "es-CO", device: "phone", fetchImpl: (...args) => { requests++; return fetch(...args); } });
  globalThis.kino = kino;
  const lamovie = await import("../src/sources/lamovie.js");
  const hackstore = await import("../src/sources/hackstore.js");
  const { toEmbeds, toItem, getJsonStrict, parseSiteRef } = await import("../src/sources/wpapi.js");
  const { makeRequester } = await import("../src/util/http.js");
  const { dress, browsePage } = await import("../src/catalog.js");
  const { readSettings } = await import("../src/settings.js");

  const key = String(process.env.KINO_TMDB_KEY || "").trim();
  if (!key) log("no TMDB key (KINO_TMDB_KEY): site posters, no popularity");
  const previous = read("videoclub");
  // The kit counts requests per plugin call and cuts at 60: each operation here is a call of its own.
  const requester = () => { resetBudget(); return makeRequester(kino, { budget: 4, deadline: Date.now() + 10000 }); };
  const hsApi = (req, path) => getJsonStrict(req, `${hackstore.ORIGIN}/api/rest/${path}`);
  const data = await buildVideoclub({
    now: Date.now(), previous, log,
    snapshots: { inicio: read("inicio"), peliculas: read("peliculas"), series: read("series") },
    search: async (q) => (await lamovie.search(q, { req: requester() })).map((i) => dress(kino, i)),
    hsFind: async (slug, kind) => {
      const type = kind === "series" ? "tvshows" : "movies";
      const j = await hsApi(requester(), `single?post_name=${slug}&post_type=${type}`);
      return j && !j.error && j.data ? dress(kino, toItem({ ...j.data, type }, { prefix: "hs", base: hackstore.ORIGIN + "/wp-content/uploads" })) : null;
    },
    // A series has no player of its own: its latest episode's, else its first one's.
    hsLatino: async (it) => {
      const req = requester();
      const { postId } = parseSiteRef(it.ref);
      let posts = [postId];
      if (it.kind === "series") {
        const list = ((await hsApi(req, `episodes?post_id=${postId}`))?.data || [])
          .sort((a, b) => a.season_number - b.season_number || a.episode_number - b.episode_number);
        posts = [...new Set([list.at(-1)?._id, list[0]?._id])].filter(Boolean);
      }
      let links = 0;
      for (const id of posts) {
        const embeds = toEmbeds(hackstore.id, (await hsApi(req, `player?post_id=${id}`))?.data);
        if (embeds.some((e) => e.lang === "lat")) return true;
        links += embeds.length;
      }
      return links ? false : null;
    },
    genrePage: async (ref) => (resetBudget(), await browsePage(kino, readSettings(kino), ref)).items,
    tmdb: key ? makeTmdb({ key, log }) : null,
  });
  if (!data) return;
  const same = (d) => JSON.stringify([d.days, d.hero, d.shelves, d.found, d.latino]);
  if (previous && same(previous) === same(data) && data.at - previous.at < KEEP_MS) return log("unchanged");
  writeFileSync(new URL("home/videoclub.json", ROOT), JSON.stringify(data) + "\n");
  log(`hero ${data.hero.length}; ${data.shelves.map((s) => `${s.id} ${s.items.length}`).join(", ")}; ${requests} requests, ${Math.round((Date.now() - started) / 1000)} s`);
}

// Never fails the Action: the previous file stays.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    const key = String(process.env.KINO_TMDB_KEY || "").trim();
    const text = String((e && e.message) || e);
    console.log("videoclub: failed: " + (key ? text.split(key).join("***") : text).slice(0, 160));
  });
}
