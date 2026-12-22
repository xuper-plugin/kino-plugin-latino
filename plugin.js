var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name12 in all)
    __defProp(target, name12, { get: all[name12], enumerable: true });
};

// src/util/time.js
async function waitFor(kino2, ms, done = () => false) {
  const end = Date.now() + ms;
  while (!done()) {
    const left = end - Date.now();
    if (left <= 0) return;
    await kino2.sleep(Math.min(250, left));
  }
}
async function within(kino2, promise, ms, fallback) {
  let settled = false;
  const guarded2 = Promise.resolve(promise).then((v) => {
    settled = true;
    return { v };
  }, (e) => {
    settled = true;
    return { e };
  });
  const r = await Promise.race([guarded2, waitFor(kino2, ms, () => settled).then(() => null, () => null)]);
  return r || { v: fallback, late: true };
}
async function bounded(kino2, run, ms, what) {
  await null;
  if (!(ms > 0)) throw kino2.error("timeout", `${what}: no time left`);
  const r = await within(kino2, Promise.resolve().then(run), ms, void 0);
  if (r.late) throw kino2.error("timeout", `${what}: over ${Math.round(ms)} ms`);
  if (r.e) throw r.e;
  return r.v;
}
var LIMIT_MS = {
  search: 15e3,
  scopedSearch: 6e3,
  home: 2e4,
  section: 2e4,
  browse: 2e4,
  categories: 2e4,
  episodes: 2e4,
  details: 2e4,
  resolve: 2e4,
  action: 3e4,
  settingsStatus: 1e4,
  validateSettings: 2e4,
  panel: 2e4,
  panelAction: 2e4,
  playerEvent: 5e3
};
var BROWSER_RESOLVE_MS = 45e3;
function callDeadline(kino2, call) {
  const limit = call === "resolve" && kino2 && kino2.browser ? BROWSER_RESOLVE_MS : LIMIT_MS[call] || 15e3;
  const margin = limit <= 6e3 ? 1e3 : 1500;
  const end = Date.now() + limit - margin;
  return { end, left: () => Math.max(0, end - Date.now()) };
}

// src/util/titles.js
function plainTitle(text5) {
  return String(text5 || "").normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
}
var EPISODES = /\b(episod|cap[ií]tul|temporada|season)/i;
function withoutSeriesScreenings(items) {
  const series = /* @__PURE__ */ new Map();
  for (const i of items) {
    if (i.kind !== "series") continue;
    const key = plainTitle(i.title);
    const year2 = Number(i.year) || null;
    if (!series.has(key) || year2 && year2 < series.get(key)) series.set(key, year2);
  }
  if (!series.size) return items;
  return items.filter((i) => {
    if (i.kind !== "movie" || !series.has(plainTitle(i.title))) return true;
    const first = series.get(plainTitle(i.title));
    const year2 = Number(i.year) || null;
    if (first && year2 && year2 < first) return true;
    const sameYear = first && year2 && year2 === first;
    return !(sameYear || !i.overview || EPISODES.test(i.overview));
  });
}

// src/tmdb.js
var IMG = "https://image.tmdb.org/t/p/";
var TMDB_MS = 6e3;
async function tmdb(kino2, path, params, { untilMs, maxMs = TMDB_MS } = {}) {
  await null;
  if (typeof kino2.tmdb !== "function") throw kino2.error("unavailable", "kino.tmdb missing (Kino older than 0.9.53)");
  const ms = Math.min(maxMs, untilMs == null ? TMDB_MS : untilMs - Date.now());
  return bounded(kino2, () => kino2.tmdb(path, params), ms, "tmdb " + path.split("/").slice(0, 2).join("/"));
}
var year = (d) => typeof d === "string" && /^\d{4}/.test(d) ? Number(d.slice(0, 4)) : null;
var img = (size, p) => p ? IMG + size + p : null;
function translated(translations, country) {
  const list12 = translations && translations.translations || [];
  const hit = list12.find((t2) => t2.iso_3166_1 === country && t2.iso_639_1 === (country === "US" ? "en" : "es") && t2.data && (t2.data.title || t2.data.name));
  return hit ? hit.data.title || hit.data.name : "";
}
async function titleContext(kino2, { kind, tmdbId, season = null, episode = null }, { untilMs } = {}) {
  const d = await tmdb(kino2, `/${kind === "tv" ? "tv" : "movie"}/${tmdbId}`, { language: "es-MX", append_to_response: "external_ids,translations" }, { untilMs });
  const original = d.original_title || d.original_name || d.title || d.name || "";
  const esMX = d.title || d.name || original;
  return {
    kind: kind === "tv" ? "tv" : "movie",
    tmdbId: Number(tmdbId),
    imdbId: d.external_ids && d.external_ids.imdb_id || d.imdb_id || null,
    year: year(d.release_date || d.first_air_date),
    // A series' last year on air (null for a film or when TMDB does not say): episode pages are judged against the run.
    lastYear: kind === "tv" ? year(d.last_air_date) : null,
    titles: {
      esMX,
      esES: translated(d.translations, "ES") || esMX,
      en: translated(d.translations, "US") || original,
      original
    },
    season: kind === "tv" ? season ?? null : null,
    episode: kind === "tv" ? episode ?? null : null
  };
}
var SEARCH_TMDB_MS = 9e3;
var SEARCH_RETRY_MIN_MS = 4e3;
var RETRYABLE = /* @__PURE__ */ new Set(["timeout", "network"]);
async function searchTitles(kino2, query, { untilMs, onFirstFailure } = {}) {
  if (typeof query !== "string" || !query.trim()) return [];
  const ask = (maxMs) => tmdb(kino2, "/search/multi", { query, language: "es-MX" }, { untilMs, maxMs });
  const end = untilMs == null ? Date.now() + 14e3 : untilMs;
  let r;
  try {
    r = await ask(Math.min(SEARCH_TMDB_MS, end - Date.now() - 1e3));
  } catch (e) {
    if (onFirstFailure) onFirstFailure(e);
    if (!(e && RETRYABLE.has(e.code)) || end - Date.now() < SEARCH_RETRY_MIN_MS) throw e;
    r = await ask(Math.min(SEARCH_TMDB_MS, end - Date.now() - 500));
  }
  const items = [];
  for (const x of r && r.results || []) {
    if (x.media_type !== "movie" && x.media_type !== "tv") continue;
    const title = x.title || x.name;
    if (!title) continue;
    const movie = x.media_type === "movie";
    const ref = (movie ? "m:" : "s:") + x.id;
    const item3 = {
      id: (movie ? "m-" : "s-") + x.id,
      // Kino's item ids allow no ":"
      ref,
      title,
      kind: movie ? "movie" : "series",
      year: String(year(x.release_date || x.first_air_date) ?? ""),
      poster: img("w342", x.poster_path),
      originalTitle: x.original_title || x.original_name || title,
      ids: { tmdb: x.id }
    };
    if (x.backdrop_path) item3.backdrop = img("w780", x.backdrop_path);
    if (x.overview) item3.overview = x.overview;
    if (typeof x.vote_average === "number" && x.vote_average > 0 && x.vote_average <= 10) item3.rating = Math.round(x.vote_average * 10) / 10;
    items.push(item3);
  }
  return withoutSeriesScreenings(items);
}
var CHUNK = 20;
async function episodeList(kino2, tmdbId, { untilMs } = {}) {
  const s = await tmdb(kino2, `/tv/${tmdbId}`, { language: "es-MX" }, { untilMs });
  const runtime = s.episode_run_time && s.episode_run_time[0] || s.last_episode_to_air && s.last_episode_to_air.runtime || null;
  const numbers = (s.seasons || []).map((x) => x.season_number).filter((n) => n > 0);
  const episodes2 = [];
  let failure = null;
  let okChunks = 0;
  for (let i = 0; i < numbers.length; i += CHUNK) {
    const chunk = numbers.slice(i, i + CHUNK);
    let r;
    try {
      r = await tmdb(kino2, `/tv/${tmdbId}`, { language: "es-MX", append_to_response: chunk.map((n) => "season/" + n).join(",") }, { untilMs });
    } catch (e) {
      failure = e;
      continue;
    }
    okChunks++;
    for (const n of chunk) {
      for (const e of r["season/" + n] && r["season/" + n].episodes || []) {
        if (!(e.episode_number >= 1)) continue;
        const item3 = { season: n, number: e.episode_number, ref: `e:${tmdbId}:${n}:${e.episode_number}`, title: e.name || "", still: img("w300", e.still_path), overview: e.overview || "" };
        if (e.air_date) item3.airDate = e.air_date;
        if (e.runtime) item3.runtimeMinutes = e.runtime;
        episodes2.push(item3);
      }
    }
  }
  if (failure && !okChunks) throw failure;
  return { series: { rating: typeof s.vote_average === "number" ? s.vote_average : null, runtimeMinutes: runtime }, episodes: episodes2 };
}
var SUMMARY_CAST = 5;
async function summaryOf(kino2, kind, tmdbId, { untilMs } = {}) {
  if (typeof kino2.tmdb !== "function") return null;
  try {
    const d = await tmdb(kino2, `/${kind === "tv" ? "tv" : "movie"}/${tmdbId}`, { language: "es-MX", append_to_response: "credits" }, { untilMs });
    if (!d || typeof d !== "object") return null;
    const rating = typeof d.vote_average === "number" && d.vote_average > 0 ? Math.round(d.vote_average * 10) / 10 : null;
    return {
      poster: img("w342", d.poster_path),
      rating,
      genres: (d.genres || []).map((g) => g && g.name).filter(Boolean),
      overview: typeof d.overview === "string" ? d.overview.trim() : "",
      cast: (d.credits && d.credits.cast || []).map((c) => c && c.name).filter(Boolean).slice(0, SUMMARY_CAST)
    };
  } catch (e) {
    try {
      kino2.log("[latino]", "summary", e && e.code || "error");
    } catch (_) {
    }
    return null;
  }
}

// src/sources/lamovie.js
var lamovie_exports = {};
__export(lamovie_exports, {
  HOSTS: () => HOSTS2,
  ORIGIN: () => ORIGIN,
  byGenre: () => byGenre,
  id: () => id,
  kinds: () => kinds,
  latest: () => latest,
  list: () => list,
  name: () => name,
  post: () => post,
  search: () => search,
  seasonList: () => seasonList
});

// src/util/servers.js
var HLS_MIME = "application/vnd.apple.mpegurl";
var HOSTS = {
  voe: ["voe.sx"],
  streamwish: ["hlswish.com", "streamwish.com", "streamwish.to", "strwish.com", "wishembed.com", "filelions.com", "hglink.to", "vibuxer.com"],
  vidhide: ["vidhide.com", "vidhidepro.com", "vidhideplus.com", "vidhidefast.com", "dintezuvio.com", "minochinos.com", "filelions.to", "morencius.com"],
  goodstream: ["goodstream.one"],
  nupload: ["nupload.me", "nupload.my"],
  vimeos: ["vimeos.net", "vimeos.zip"],
  fastream: ["fastream.to"],
  okru: ["ok.ru"],
  mixdrop: ["mixdrop.ag", "mixdrop.co", "mixdrop.to", "mixdrop.club", "mixdrop.ps", "mixdrop.sx", "mixdrop.my"],
  lulustream: ["lulustream.com", "luluvdo.com", "luluvid.to", "luluvdoo.com"],
  wolfstream: ["wolfstream.tv", "aparat.cam"]
};
function serverFromHost(url) {
  let host2;
  try {
    host2 = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
  for (const [id12, list12] of Object.entries(HOSTS)) {
    if (list12.some((h) => host2 === h || host2.endsWith("." + h))) return id12;
  }
  if (/voe/i.test(host2)) return "voe";
  if (/vidhide/i.test(host2)) return "vidhide";
  if (/stream\.?wish|wish|filelion/i.test(host2)) return "streamwish";
  if (/vimeos/i.test(host2)) return "vimeos";
  if (/fastream/i.test(host2)) return "fastream";
  if (/goodstream/i.test(host2)) return "goodstream";
  if (/mi+x+dro{1,2}ps?|m1xdrop|mxdrop|mdbekjwqa/i.test(host2)) return "mixdrop";
  if (/lulu(?:vdo|stream|vid)/i.test(host2)) return "lulustream";
  if (/wolfstream|aparat\.cam/i.test(host2)) return "wolfstream";
  return null;
}

// src/util/slug.js
function slugify(title) {
  return String(title || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

// src/util/lang.js
function normLang(text5) {
  const s = String(text5 || "").toLowerCase();
  if (/\b(sub|subs|vose|subtitulado|subtitulada)\b/.test(s)) return "sub";
  if (/\b(lat|latino|latam|mx|mex|col|es-mx)\b/.test(s)) return "lat";
  if (/\b(cast|castellano|esp|español|espanol|es-es|spain)\b/.test(s)) return "esp";
  if (/(?:^|[^a-z0-9ñ])(españa|espana)(?:$|[^a-z0-9ñ])/.test(s)) return "esp";
  return null;
}

// src/util/quality.js
function qualityOf(text5) {
  const s = String(text5 || "").toLowerCase();
  const p = /(?<!\d)(2160|1440|1080|720|576|480|360|240)p/.exec(s);
  if (p) return p[1] + "p";
  if (/\b(4k|uhd)\b/.test(s)) return "2160p";
  if (/\b(fhd|full\s?hd|fullhd)\b/.test(s)) return "1080p";
  if (/\bhd\b/.test(s)) return "720p";
  return null;
}

// src/sources/wpapi.js
var MAX_PROBES = 6;
async function getJson(req, url) {
  const r = await req(url);
  if (!r.ok) return null;
  try {
    return JSON.parse(r.text());
  } catch (_) {
    return null;
  }
}
var siteError = (message) => Object.assign(new Error(message), { code: "unavailable", siteFailure: true });
async function getJsonStrict(req, url) {
  const r = await req(url);
  if (r.status === 429 || r.status >= 500) throw siteError("site answered " + r.status);
  if (!r.ok) return null;
  try {
    return JSON.parse(r.text());
  } catch (_) {
    throw siteError("site answered no JSON");
  }
}
function yearMatches(found, wanted) {
  if (!wanted || !found) return true;
  return Math.abs(Number(found) - Number(wanted)) <= 1;
}
function episodeYearOk(found, title) {
  if (!title || !title.year || found == null) return true;
  const first = Number(title.year);
  const last = Number(title.lastYear) || (/* @__PURE__ */ new Date()).getFullYear();
  const y = Number(found);
  return y >= first - 1 && y <= Math.max(first, last) + 1;
}
var yearIn = (text5) => {
  const m = /\((\d{4})\)/.exec(String(text5 || ""));
  return m ? Number(m[1]) : null;
};
async function firstHit(candidates, probe2, max = MAX_PROBES) {
  for (const c of candidates.slice(0, max)) {
    try {
      const hit = await probe2(c);
      if (hit) return hit;
    } catch (e) {
      if (e && e.local) return null;
      throw e;
    }
  }
  return null;
}
function titleSlugs(titles, year2, { withYear = true, plain = true } = {}) {
  const base = [];
  for (const t2 of [titles.esMX, titles.esES, titles.original, titles.en]) {
    const s = slugify(t2);
    if (s && !base.includes(s)) base.push(s);
  }
  return [...withYear && year2 ? base.map((s) => `${s}-${year2}`) : [], ...plain ? base : []];
}
function episodeMissing(seasonFound = null) {
  return Object.defineProperty([], "missing", { value: { seasonFound: seasonFound === true ? true : seasonFound === false ? false : null } });
}
var missingOf = (out) => Array.isArray(out) && out.missing && typeof out.missing === "object" ? out.missing : null;
async function orEmpty(fn) {
  try {
    return await fn();
  } catch (e) {
    if (e && e.local) return [];
    throw e;
  }
}
function hostLabel(url) {
  try {
    const parts2 = new URL(url).hostname.replace(/^www\./, "").split(".");
    return parts2.length > 1 ? parts2[parts2.length - 2] : parts2[0];
  } catch (_) {
    return "";
  }
}
function toEmbeds(source, rows3) {
  const out = [];
  for (const row of rows3 || []) {
    const embedUrl = row && row.url;
    if (typeof embedUrl !== "string" || !/^https?:\/\//i.test(embedUrl)) continue;
    const lang = normLang(row.lang);
    if (!lang) continue;
    const known = serverFromHost(embedUrl);
    const label3 = String(row.server || "").trim().toLowerCase();
    const server = known || (label3 && label3 !== "online" ? label3 : hostLabel(embedUrl));
    out.push({ source, lang, server, embedUrl, quality: qualityOf(row.quality) });
  }
  return out;
}
var tvKind = (kind) => kind === "tv" || kind === "series";
var postTypeOf = (kind) => tvKind(kind) ? "tvshows" : "movies";
var PLACEHOLDER = /a[uú]n no hemos a[ñn]adido/i;
var ENTITIES = { amp: "&", quot: '"', "#039": "'", apos: "'", lt: "<", gt: ">", nbsp: " " };
function cleanText(s) {
  const text5 = String(s || "").replace(/<[^>]*>/g, " ").replace(/&(amp|quot|#039|apos|lt|gt|nbsp);/g, (_, e) => ENTITIES[e]).replace(/\s+/g, " ").trim();
  return PLACEHOLDER.test(text5) ? "" : text5;
}
function siteRef(prefix, postId, kind, slug2, year2) {
  const clean = String(slug2 || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 200);
  return `${prefix}:${postId}:${kind}:${clean}` + (/^\d{4}$/.test(year2 || "") ? ":" + year2 : "");
}
var LANG_ORDER = ["lat", "esp", "sub"];
var qualityRank = (q) => Number(/^(\d+)p$/.exec(q || "")?.[1] || 0);
var namesQuality = (name12) => /\d|4k|uhd|full\s?hd|fhd/i.test(name12 || "") ? qualityOf(name12) : null;
function toItem(post3, { prefix, base, tables = {} }) {
  const tv = post3.type === "tvshows" || post3.type === "animes";
  const kind = tv ? "tv" : "movie";
  const y = /^\d{4}/.test(post3.release_date || "") ? post3.release_date.slice(0, 4) : "";
  const title = cleanText(post3.title).replace(/\s*\(\d{4}\)\s*$/, "");
  const item3 = {
    id: `${prefix}-${post3._id}`,
    ref: siteRef(prefix, post3._id, kind, post3.slug, y),
    title,
    kind: tv ? "series" : "movie",
    year: y,
    overview: cleanText(post3.overview)
  };
  const img2 = (p) => p ? /^https?:/.test(p) ? p : base + p : null;
  const poster = img2(post3.images && post3.images.poster);
  const backdrop = img2(post3.images && post3.images.backdrop);
  if (poster) item3.poster = poster;
  if (backdrop) item3.backdrop = backdrop;
  const original = cleanText(post3.original_title);
  if (original && original !== title) item3.originalTitle = original;
  const rating = Number(post3.rating);
  if (rating > 0 && rating <= 10) item3.rating = Math.round(rating * 10) / 10;
  const minutes = Math.round(Number(post3.runtime));
  if (!tv && minutes >= 1 && minutes <= 1e3) item3.runtimeMinutes = minutes;
  const ids = (v) => Array.isArray(v) ? v.map(String) : [];
  item3.genreSlugs = [...new Set(ids(post3.genres).map((g) => (tables.genres || {})[g]).filter(Boolean))];
  const langs = new Set(ids(post3.lang).map((l) => (tables.langs || {})[l]).filter(Boolean));
  item3.langs = LANG_ORDER.filter((l) => langs.has(l));
  const best = ids(post3.quality).map((q) => namesQuality((tables.qualities || {})[q])).filter(Boolean).sort((a, b) => qualityRank(b) - qualityRank(a))[0];
  if (best) item3.quality = best;
  return item3;
}
var bySlug = (table) => Object.fromEntries(Object.entries(table).map(([slug2, id12]) => [String(id12), slug2]));
function parseSiteRef(ref) {
  const m = /^(lm|hs):(\d{1,12}):(movie|tv)(?::([a-z0-9-]{0,200}))?(?::(\d{4}))?$/.exec(String(ref || ""));
  return m ? { prefix: m[1], postId: m[2], kind: m[3], slug: m[4] || "", year: m[5] ? Number(m[5]) : null } : null;
}
function genreId(genre, table) {
  if (genre == null) return null;
  if (/^\d+$/.test(String(genre))) return Number(genre);
  const s = slugify(genre);
  return table[ALIASES[s] || s] ?? null;
}
var ALIASES = {
  action: "accion",
  comedy: "comedia",
  horror: "terror",
  thriller: "suspense",
  mystery: "misterio",
  adventure: "aventura",
  animation: "animacion",
  crime: "crimen",
  documentary: "documental",
  family: "familia",
  fantasy: "fantasia",
  history: "historia",
  music: "musica",
  war: "belica",
  "science-fiction": "ciencia-ficcion",
  "sci-fi": "ciencia-ficcion"
};

// src/sources/lamovie.js
var id = "lamovie";
var name = "LaMovie";
var kinds = ["movie", "tv"];
var HOSTS2 = ["lamovie.org"];
var SITE = "https://lamovie.org";
var ORIGIN = SITE;
var API = SITE + "/wp-api/v1";
var IMAGES = SITE + "/wp-content/uploads";
var GENRES = {
  drama: 17,
  comedia: 18,
  suspense: 33,
  accion: 32,
  animacion: 520,
  terror: 96,
  crimen: 180,
  aventura: 130,
  romance: 115,
  familia: 398,
  misterio: 97,
  "ciencia-ficcion": 131,
  fantasia: 229,
  "sci-fi-fantasy": 704,
  "action-adventure": 705,
  documental: 164,
  historia: 165,
  musica: 8,
  belica: 3056,
  western: 674,
  kids: 703,
  "war-politics": 786,
  reality: 12485
};
var LANG_TERMS = { 58651: "lat", 58653: "esp", 58655: "sub" };
var QUALITY_TERMS = {
  495: "Full HD",
  496: "Dual 1080p",
  88953: "HD 720p",
  58679: "BDRip",
  58681: "HDTV",
  59268: "Dual 720p",
  649: "HD",
  58683: "WEB-DL 720p",
  53691: "DVDRip",
  58680: "BDRip 1080p IMAX",
  12703: "HD1080p",
  58678: "WEB-DL 1080p",
  88954: "4K Ultra HD",
  49673: "1080P",
  88459: "dual_1080p",
  91529: "480p",
  69831: "WEB-DL 4k",
  82756: "4K HDR",
  80922: "WEB-DL 4k HDR",
  80332: "REMUX 1080p",
  87134: "HD 1080P",
  88875: "hdcam",
  58682: "BRRip 1080p IMAX"
};
var TABLES = { genres: bySlug(GENRES), langs: LANG_TERMS, qualities: QUALITY_TERMS };
var item = (p) => toItem(p, { prefix: "lm", base: IMAGES, tables: TABLES });
var pageId = (html) => {
  const m = /rel=['"]shortlink['"]\s+href=['"][^'"]*\?p=(\d+)['"]/.exec(html);
  return m ? m[1] : null;
};
async function findPostId(title, req) {
  const tv = title.kind === "tv";
  const slugs = titleSlugs(title.titles, title.year);
  const probes = [];
  for (const f of tv ? ["series", "animes"] : ["peliculas"]) {
    for (const slug2 of slugs) probes.push({ url: `${SITE}/${f}/${slug2}/`, withYear: !!title.year && slug2.endsWith("-" + title.year) });
  }
  return firstHit(probes, async ({ url, withYear }) => {
    const r = await req(url, { headers: { "Accept-Language": "es-MX,es;q=0.9" } });
    if (!r.ok) return null;
    const html = r.text();
    const found = yearIn((/<meta property="og:title" content="([^"]*)"/.exec(html) || [])[1] || (/<title>([^<]*)<\/title>/.exec(html) || [])[1]);
    if (found == null && !withYear) return null;
    if (!yearMatches(found, title.year)) return null;
    return pageId(html);
  }, tv ? 8 : 6);
}
var seasonNumbers = (list12) => Array.isArray(list12) ? [...new Set(list12.map(Number).filter((n) => Number.isInteger(n) && n >= 1))] : null;
async function episodeLookup(seriesId, season, episode, req) {
  const j = await getJson(req, `${API}/single/episodes/list?_id=${seriesId}&season=${season}&page=1&postsPerPage=100`);
  if (!j || !j.data) return null;
  const posts = j.data.posts || [];
  const hit = posts.find((p) => Number(p.season_number) === Number(season) && Number(p.episode_number) === Number(episode));
  if (hit) return { id: hit._id, seasonFound: true };
  const seasons = seasonNumbers(j.data.seasons);
  const listed = posts.some((p) => Number(p.season_number) === Number(season));
  return { id: null, seasonFound: listed || (seasons && seasons.length ? seasons.includes(Number(season)) : null) };
}
async function list(title, { req }) {
  const postId = await findPostId(title, req);
  if (!postId) return [];
  return orEmpty(async () => {
    let target = postId;
    if (title.kind === "tv") {
      if (title.season == null || title.episode == null) return [];
      const found = await episodeLookup(postId, title.season, title.episode, req);
      if (!found) return [];
      if (!found.id) return episodeMissing(found.seasonFound);
      target = found.id;
    }
    const j = await getJson(req, `${API}/player?postId=${target}`);
    return toEmbeds(id, j && j.data && j.data.embeds);
  });
}
async function seasonList(title, { req }) {
  const postId = await findPostId(title, req);
  if (!postId) return req.exhausted && req.exhausted() ? null : { found: false };
  const j = await getJson(req, `${API}/single/episodes/list?_id=${postId}&season=1&page=1&postsPerPage=1`);
  const seasons = j && j.data ? seasonNumbers(j.data.seasons) : null;
  return seasons && seasons.length ? { found: true, seasons } : null;
}
async function listing(kind, page3, extraFilter, { req }) {
  const type = postTypeOf(kind);
  const filter = encodeURIComponent(JSON.stringify(extraFilter));
  const url = `${API}/listing/${type}?filter=${filter}&page=${page3 || 1}&orderBy=latest&order=desc&postType=${type}&postsPerPage=24`;
  const j = await getJsonStrict(req, url);
  if (!j || !j.data) throw siteError("listing missing");
  return (j.data.posts || []).map(item);
}
async function post({ postId, kind, slug: slug2 }, { req }) {
  if (kind !== "movie" || !slug2) return null;
  const j = await getJsonStrict(req, `${API}/single/movies?slug=${encodeURIComponent(slug2)}`);
  const d = j && !j.error && j.data;
  return d && String(d._id) === String(postId) ? item(d) : null;
}
var latest = (kind, page3, ctx) => listing(kind, page3, {}, ctx);
async function byGenre(genre, kind, page3, ctx) {
  const gid = genreId(genre, GENRES);
  return gid == null ? [] : listing(kind, page3, { genres: [gid] }, ctx);
}
async function search(q, { req }) {
  const j = await getJsonStrict(req, `${API}/search?postType=any&q=${encodeURIComponent(q)}&postsPerPage=12`);
  const posts = j && j.data && j.data.posts || [];
  return posts.filter((p) => p && p._id != null && ["movies", "tvshows", "animes"].includes(p.type)).map(item);
}

// src/sources/hackstore.js
var hackstore_exports = {};
__export(hackstore_exports, {
  HOSTS: () => HOSTS3,
  ORIGIN: () => ORIGIN2,
  byGenre: () => byGenre2,
  id: () => id2,
  kinds: () => kinds2,
  latest: () => latest2,
  list: () => list2,
  name: () => name2,
  post: () => post2
});
var id2 = "hackstore";
var name2 = "HackStore";
var kinds2 = ["movie", "tv"];
var HOSTS3 = ["hackstore2.com"];
var SITE2 = "https://hackstore2.com";
var ORIGIN2 = SITE2;
var API2 = SITE2 + "/api/rest";
var IMAGES2 = SITE2 + "/wp-content/uploads";
var GENRES2 = {
  accion: 96,
  "action-adventure": 4179,
  animacion: 71,
  aventura: 72,
  belica: 1094,
  "ciencia-ficcion": 293,
  comedia: 25,
  crimen: 24,
  documental: 3118,
  drama: 114,
  familia: 50,
  fantasia: 51,
  historia: 375,
  kids: 5008,
  misterio: 115,
  musica: 1968,
  reality: 11652,
  romance: 26,
  "sci-fi-fantasy": 4178,
  suspense: 116,
  terror: 270,
  "war-politics": 7925,
  western: 1184
};
var item2 = (p) => toItem(p, { prefix: "hs", base: IMAGES2, tables: { genres: bySlug(GENRES2) } });
var yearOf = (date) => /^\d{4}/.test(date || "") ? Number(date.slice(0, 4)) : null;
async function findPostId2(title, req) {
  const tv = title.kind === "tv";
  if (tv && (title.season == null || title.episode == null)) return null;
  const slugs = tv ? titleSlugs(title.titles, null).map((s) => `${s}-temporada-${title.season}-episodio-${title.episode}`) : titleSlugs(title.titles, title.year, { plain: !title.year });
  return firstHit(slugs, async (slug2) => {
    const j = await getJson(req, `${API2}/single?post_name=${slug2}&post_type=${tv ? "episodes" : "movies"}`);
    const d = j && !j.error && j.data;
    if (!d) return null;
    if (tv) return yearMatches(yearOf(d.serie && d.serie.release_date), title.year) && d.episode ? d.episode._id : null;
    return yearMatches(yearOf(d.release_date), title.year) ? d._id : null;
  });
}
async function list2(title, { req }) {
  const postId = await findPostId2(title, req);
  if (!postId) return [];
  return orEmpty(async () => {
    const j = await getJson(req, `${API2}/player?post_id=${postId}`);
    return toEmbeds(id2, j && j.data);
  });
}
async function listing2(kind, page3, genre, { req }) {
  let url = `${API2}/listing?post_type=${postTypeOf(kind)}&page=${page3 || 1}&order=latest`;
  if (genre != null) url += `&genres=${genre}`;
  const j = await getJsonStrict(req, url);
  if (!j || !j.data) throw siteError("listing missing");
  return (j.data.posts || []).map(item2);
}
async function post2({ postId, kind, slug: slug2 }, { req }) {
  if (!slug2) return null;
  const j = await getJsonStrict(req, `${API2}/single?post_name=${encodeURIComponent(slug2)}&post_type=${kind === "tv" ? "tvshows" : "movies"}`);
  const d = j && !j.error && j.data;
  return d && String(d._id) === String(postId) ? item2(d) : null;
}
var latest2 = (kind, page3, ctx) => listing2(kind, page3, null, ctx);
async function byGenre2(genre, kind, page3, ctx) {
  const gid = genreId(genre, GENRES2);
  return gid == null ? [] : listing2(kind, page3, gid, ctx);
}

// src/sources/cinecalidad.js
var cinecalidad_exports = {};
__export(cinecalidad_exports, {
  HOSTS: () => HOSTS4,
  ORIGIN: () => ORIGIN3,
  id: () => id3,
  kinds: () => kinds3,
  list: () => list3,
  name: () => name3,
  options: () => options,
  slugCandidates: () => slugCandidates
});
var id3 = "cinecalidad";
var name3 = "CineCalidad";
var kinds3 = ["movie"];
var HOSTS4 = ["www.cinecalidad.vg"];
var SITE3 = "https://www.cinecalidad.vg";
var ORIGIN3 = SITE3;
var MAX_INTERMEDIATE = 2;
var isOwn = (url) => /^https?:\/\/([^/]+\.)?cinecalidad\.[a-z]+\//i.test(url);
var decode = (b64) => {
  try {
    return atob(b64);
  } catch (_) {
    return "";
  }
};
function pageYear(html) {
  for (const m of html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)) {
    const y = yearIn(m[1]);
    if (y != null) return y;
  }
  return null;
}
function slugCandidates(titles) {
  const base = titleSlugs(titles, null);
  return [...base, ...base.map((s) => s + "-2"), ...base.map((s) => s + "-3")];
}
async function findPage(title, req) {
  return firstHit(slugCandidates(title.titles), async (slug2) => {
    const r = await req(`${SITE3}/pelicula/${slug2}/`, { headers: { "Accept-Language": "es-MX,es;q=0.9" } });
    if (!r.ok) return null;
    const html = r.text();
    const found = pageYear(html);
    if (found == null && title.year) return null;
    return yearMatches(found, title.year) ? html : null;
  }, 6);
}
function options(html) {
  const out = [];
  for (const m of html.matchAll(/<a\b[^>]*\bdata-src="([A-Za-z0-9+/=]{16,})"[^>]*>([\s\S]*?)<\/a>/g)) {
    const url = decode(m[1]);
    if (/^https?:\/\//i.test(url)) out.push({ url, label: m[2].replace(/<[^>]+>/g, "").trim() });
  }
  return out;
}
async function resolveIntermediate(url, req) {
  const r = await req(url, { headers: { Referer: SITE3 + "/" } });
  if (!r.ok) return null;
  const html = r.text();
  const btn = /<a\b[^>]*id=["']btn_enlace["'][^>]*>/i.exec(html);
  const href = btn && /href=["']([^"']+)["']/i.exec(btn[0]);
  const frame = /<iframe\b[^>]*\bsrc=["'](https?:\/\/[^"']+)["']/i.exec(html);
  const found = href && href[1] || frame && frame[1];
  return found && /^https?:\/\//i.test(found) ? found : null;
}
async function list3(title, { req }) {
  if (title.kind !== "movie") return [];
  const html = await findPage(title, req);
  if (!html) return [];
  const rows3 = [];
  let followed = 0;
  for (const o of options(html)) {
    let url = o.url;
    if (isOwn(url)) {
      if (followed >= MAX_INTERMEDIATE) continue;
      followed++;
      try {
        url = await resolveIntermediate(url, req);
      } catch (e) {
        if (e && e.code === "host_not_allowed") {
          if (e.local) followed--;
          continue;
        }
        if (e && e.local) break;
        throw e;
      }
      if (!url) continue;
    }
    rows3.push({ url, lang: "latino", server: o.label });
  }
  return toEmbeds(id3, rows3);
}

// src/sources/seriesmetro.js
var seriesmetro_exports = {};
__export(seriesmetro_exports, {
  HOSTS: () => HOSTS5,
  ORIGIN: () => ORIGIN4,
  id: () => id4,
  kinds: () => kinds4,
  list: () => list4,
  name: () => name4,
  options: () => options2
});
var id4 = "seriesmetro";
var name4 = "SeriesMetro";
var kinds4 = ["movie", "tv"];
var HOSTS5 = ["www3.seriesmetro.net"];
var SITE4 = "https://www3.seriesmetro.net";
var ORIGIN4 = SITE4;
var MAX_OPTIONS = 8;
var AT_ONCE = 3;
var yearOnPage = (html) => {
  const m = /<span class="year[^"]*fa-calendar[^"]*">(\d{4})<\/span>/.exec(html);
  return m ? Number(m[1]) : null;
};
var accepted = (html, title, episode = false) => {
  const found = yearOnPage(html);
  if (found == null) return !title.year;
  return episode ? episodeYearOk(found, title) : yearMatches(found, title.year);
};
function options2(html) {
  const labels = {};
  for (const m of html.matchAll(/href="#options-(\d+)"[\s\S]*?<span class="server">([\s\S]*?)<\/span>/g)) labels[m[1]] = m[2].replace(/\s+/g, " ").trim();
  const out = [];
  for (const m of html.matchAll(/<div id="options-(\d+)"[\s\S]*?<iframe[^>]*?(?:data-src|src)="([^"]*trembed=[^"]*)"/g)) {
    const url = m[2].replace(/&#0?38;|&amp;/g, "&");
    if (url.startsWith(SITE4 + "/") && labels[m[1]] != null) out.push({ url, label: labels[m[1]] });
  }
  return out;
}
var splitLabel = (label3) => {
  const i = label3.lastIndexOf("-");
  return i < 0 ? { server: "", lang: label3 } : { server: label3.slice(0, i).trim(), lang: label3.slice(i + 1).trim() };
};
async function embedRows(page3, req) {
  const opts = options2(page3).slice(0, MAX_OPTIONS);
  const failures = [];
  const one = async (o) => {
    try {
      const r = await req(o.url, { headers: { Referer: SITE4 + "/" } });
      if (!r.ok) return null;
      const m = /<iframe[^>]*\bsrc=["'](https?:\/\/[^"']+)["']/i.exec(r.text());
      return m ? { url: m[1], ...splitLabel(o.label) } : null;
    } catch (e) {
      if (e && e.local) return null;
      failures.push(e);
      return null;
    }
  };
  const rows3 = [];
  for (let i = 0; i < opts.length; i += AT_ONCE) rows3.push(...await Promise.all(opts.slice(i, i + AT_ONCE).map(one)));
  const ok = rows3.filter(Boolean);
  if (!ok.length && opts.length && failures.length === opts.length) throw failures[0];
  return ok;
}
async function movieHit(title, req) {
  return firstHit(titleSlugs(title.titles, null), async (slug2) => {
    const r = await req(`${SITE4}/pelicula/${slug2}/`);
    if (!r.ok) return null;
    const html = r.text();
    return html.includes("trembed=") && accepted(html, title) ? html : null;
  }, 4);
}
async function episodeHit(title, req, onMissing = () => {
}) {
  return firstHit(titleSlugs(title.titles, null), async (slug2) => {
    const r = await req(`${SITE4}/serie/${slug2}/`);
    if (!r.ok) return null;
    const post3 = /data-post="(\d+)"/.exec(r.text());
    if (!post3) return null;
    const list12 = await req(`${SITE4}/wp-admin/admin-ajax.php`, {
      method: "POST",
      headers: { Referer: `${SITE4}/serie/${slug2}/` },
      body: { form: { action: "action_select_season", season: String(title.season), post: post3[1] } }
    });
    if (!list12.ok) return null;
    const wantS = Number(title.season), wantE = Number(title.episode);
    let href = null;
    let seasonSeen = false;
    for (const m of list12.text().matchAll(/href="([^"]+\/capitulo\/[^"]+)"/g)) {
      const n = /temporada-(\d+)-capitulo-(\d+)/i.exec(m[1]);
      if (!n || Number(n[1]) !== wantS) continue;
      seasonSeen = true;
      if (Number(n[2]) === wantE) {
        href = m[1];
        break;
      }
    }
    if (!href) {
      onMissing(seasonSeen);
      return null;
    }
    const ep = await req(href, { headers: { Referer: `${SITE4}/serie/${slug2}/` } });
    if (!ep.ok) return null;
    const html = ep.text();
    return html.includes("trembed=") && accepted(html, title, true) ? html : null;
  }, 3);
}
async function list4(title, { req }) {
  const tv = title.kind === "tv";
  if (tv && (title.season == null || title.episode == null)) return [];
  let missing = null;
  const page3 = await (tv ? episodeHit(title, req, (seasonFound) => {
    if (!missing || seasonFound) missing = { seasonFound };
  }) : movieHit(title, req));
  if (!page3) return missing ? episodeMissing(missing.seasonFound) : [];
  return orEmpty(async () => toEmbeds(id4, await embedRows(page3, req)));
}

// src/sources/seriesflix.js
var seriesflix_exports = {};
__export(seriesflix_exports, {
  HOSTS: () => HOSTS6,
  ORIGIN: () => ORIGIN5,
  id: () => id5,
  kinds: () => kinds5,
  list: () => list5,
  name: () => name5,
  rows: () => rows,
  seasonCheck: () => seasonCheck
});
var id5 = "seriesflix";
var name5 = "Seriesflix";
var kinds5 = ["tv"];
var HOSTS6 = ["seriesflixhd.homes"];
var SITE5 = "https://seriesflixhd.homes";
var ORIGIN5 = SITE5;
var decode2 = (b64) => {
  try {
    return atob(b64);
  } catch (_) {
    return "";
  }
};
function unwrap(url) {
  const m = /^https?:\/\/[^/]+\/iframe\/?\?url=([^&]+)/i.exec(url);
  if (!m) return url;
  try {
    const inner = decodeURIComponent(m[1]);
    return /^https?:\/\//i.test(inner) ? inner : url;
  } catch (_) {
    return url;
  }
}
function rows(html) {
  const out = [];
  for (const block of html.split('<div class="drpdn">').slice(1)) {
    const lang = (/<span>([A-ZÁÉÍÓÚÑ ]+)<span>Idioma<\/span>/.exec(block) || [])[1];
    if (!lang) continue;
    for (const m of block.matchAll(/data-url="([^"]+)"[^>]*>([\s\S]*?)<\/div>/g)) {
      const url = unwrap(decode2(m[1]));
      if (!/^https?:\/\//i.test(url)) continue;
      const info = ((/<span>[^<]*<span>([^<]*)<\/span><\/span>/.exec(m[2]) || [])[1] || "").split("\u2022");
      out.push({ url, lang, quality: (info[0] || "").trim(), server: (info[1] || "").trim() });
    }
  }
  return out;
}
async function episodePage(title, slug2, season, episode, req) {
  const r = await req(`${SITE5}/episodio/${slug2}-${season}x${episode}`);
  if (!r.ok) return null;
  const page3 = r.text();
  const y = /<span class="Date">(\d{4})<\/span>/.exec(page3);
  if (!y && title.year) return null;
  return !title.year || episodeYearOk(Number(y[1]), title) ? page3 : null;
}
async function list5(title, { req }) {
  if (title.kind !== "tv" || title.season == null || title.episode == null) return [];
  const html = await firstHit(titleSlugs(title.titles, null), (slug2) => episodePage(title, slug2, title.season, title.episode, req), 4);
  if (!html) return [];
  return orEmpty(async () => toEmbeds(id5, rows(html)));
}
var AT_ONCE2 = 3;
async function seasonCheck(title, seasons, { req }) {
  if (title.kind !== "tv") return { found: false };
  const slug2 = await firstHit(titleSlugs(title.titles, null), async (s) => await episodePage(title, s, 1, 1, req) ? s : null, 4);
  if (!slug2) return req.exhausted && req.exhausted() ? null : { found: false };
  const has2 = {};
  const one = async (n) => {
    if (Number(n) === 1) {
      has2[n] = true;
      return;
    }
    try {
      const r = await req(`${SITE5}/episodio/${slug2}-${n}x1`, { retry: false });
      has2[n] = r.ok ? true : r.status === 404 ? false : null;
    } catch (e) {
      if (!(e && e.local)) throw e;
      has2[n] = null;
    }
  };
  for (let i = 0; i < seasons.length; i += AT_ONCE2) await Promise.all(seasons.slice(i, i + AT_ONCE2).map(one));
  return { found: true, has: has2 };
}

// src/sources/embed69.js
var embed69_exports = {};
__export(embed69_exports, {
  HOSTS: () => HOSTS7,
  ORIGIN: () => ORIGIN6,
  decryptLink: () => decryptLink,
  hasEpisode: () => hasEpisode,
  id: () => id6,
  kinds: () => kinds6,
  list: () => list6,
  name: () => name6,
  solvePow: () => solvePow
});

// src/sources/anubis.js
var API3 = "/.within.website/x/cmd/anubis/api/pass-challenge";
function anubisChallenge(html) {
  const m = /<script id="anubis_challenge"[^>]*>([\s\S]*?)<\/script>/.exec(String(html || ""));
  if (!m) return null;
  let j;
  try {
    j = JSON.parse(m[1]);
  } catch (_) {
    return null;
  }
  const c = j && j.challenge, r = j && j.rules;
  if (!c || typeof c.randomData !== "string" || typeof c.id !== "string" || !r) return null;
  const difficulty = Number(r.difficulty);
  if (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 6) return null;
  return { data: c.randomData, id: c.id, difficulty };
}
function solveAnubis(kino2, data, difficulty) {
  const zeros = "0".repeat(difficulty);
  for (let nonce = 0; nonce < 2e7; nonce++) {
    const hash = kino2.crypto.hash("sha256", data + nonce);
    if (hash.startsWith(zeros)) return { hash, nonce };
  }
  return null;
}
async function passAnubis(kino2, req, url, opts) {
  const started = Date.now();
  let r = await req(url, opts);
  let html = r.ok ? await r.text() : "";
  const ch = r.ok ? anubisChallenge(html) : null;
  if (ch) {
    const sol = solveAnubis(kino2, ch.data, ch.difficulty);
    if (sol) {
      const origin = new URL(url).origin;
      const elapsed = Math.max(1e3, Date.now() - started);
      const pass = `${origin}${API3}?id=${encodeURIComponent(ch.id)}&response=${sol.hash}&nonce=${sol.nonce}&redir=${encodeURIComponent(url)}&elapsedTime=${elapsed}`;
      try {
        const rp = await req(pass, opts);
        if (rp && typeof rp.text === "function") await rp.text();
      } catch (_) {
      }
      r = await req(url, opts);
      html = r.ok ? await r.text() : "";
    }
  }
  return { ok: r.ok, status: r.status, html };
}
async function getThroughAnubis(kino2, req, url, opts) {
  const res = await passAnubis(kino2, req, url, opts);
  return res.ok ? res.html : null;
}

// src/sources/embed69.js
var id6 = "embed69";
var name6 = "Embed69";
var kinds6 = ["movie", "tv"];
var HOSTS7 = ["embed69.org"];
var SITE6 = "https://embed69.org";
var ORIGIN6 = SITE6;
var HEADERS = { Referer: "https://sololatino.net/" };
var POW_CAP = 1e5;
function solvePow(kino2, challenge, difficulty, cap = POW_CAP) {
  const zeros = "0".repeat(difficulty);
  for (let n = 0; n <= cap; n++) if (kino2.crypto.hash("sha256", challenge + n).startsWith(zeros)) return n;
  return null;
}
function decryptLink(kino2, keyHex, b64) {
  const raw = atob(b64);
  let ivHex = "";
  for (let i = 0; i < 16; i++) ivHex += raw.charCodeAt(i).toString(16).padStart(2, "0");
  return kino2.crypto.decrypt("aes-256-cbc", { key: keyHex, keyEncoding: "hex", iv: ivHex, ivEncoding: "hex", data: btoa(raw.slice(16)) });
}
var quoted = (html, name12) => {
  const m = new RegExp(name12 + "\\s*=\\s*'([^']*)'").exec(html);
  return m ? m[1] : null;
};
async function list6(title, { kino: kino2, req }) {
  if (!title.imdbId) return [];
  const tv = title.kind === "tv";
  if (tv && (title.season == null || title.episode == null)) return [];
  const path = tv ? `${title.imdbId}-${Number(title.season)}x${String(title.episode).padStart(2, "0")}` : title.imdbId;
  return orEmpty(async () => {
    const html = await getThroughAnubis(kino2, req, `${SITE6}/f/${path}`, { headers: HEADERS });
    if (html == null) return [];
    const data = /let\s+dataLink\s*=\s*(\[.+\]);/.exec(html);
    const challenge = quoted(html, "LINK_CHALLENGE"), salt = quoted(html, "LINK_SALT");
    if (!data || !challenge || salt == null) return [];
    let langs;
    try {
      langs = JSON.parse(data[1]);
    } catch (_) {
      return [];
    }
    const keyHex = kino2.crypto.hash("sha256", challenge + salt);
    const rows3 = [];
    for (const l of langs) {
      for (const e of l && l.sortedEmbeds || []) {
        if (!e || e.servername === "download" || typeof e.link !== "string") continue;
        try {
          rows3.push({ url: decryptLink(kino2, keyHex, e.link).replace(/`/g, "").trim(), lang: l.video_language, server: e.servername });
        } catch (_) {
        }
      }
    }
    return toEmbeds(id6, rows3);
  });
}
async function hasEpisode(title, season, episode, { kino: kino2, req }) {
  if (!title.imdbId) return false;
  let res;
  try {
    res = await passAnubis(kino2, req, `${SITE6}/f/${title.imdbId}-${Number(season)}x${String(episode).padStart(2, "0")}`, { headers: HEADERS, retry: false });
  } catch (e) {
    if (e && e.local) return null;
    throw e;
  }
  if (res.status === 404) return false;
  if (!res.ok) return null;
  if (/let\s+dataLink\s*=\s*\[/.test(res.html)) return true;
  return /^\s*\{\s*"error"\s*:/.test(res.html) ? false : null;
}

// src/sources/zoowomaniacos.js
var zoowomaniacos_exports = {};
__export(zoowomaniacos_exports, {
  HOSTS: () => HOSTS8,
  ORIGIN: () => ORIGIN7,
  id: () => id7,
  kinds: () => kinds7,
  list: () => list7,
  name: () => name7,
  overlap: () => overlap,
  pick: () => pick,
  playerRows: () => playerRows
});
var id7 = "zoowomaniacos";
var name7 = "Zoowomaniacos";
var kinds7 = ["movie"];
var HOSTS8 = ["zoowomaniacos.org"];
var SITE7 = "https://zoowomaniacos.org";
var ORIGIN7 = SITE7;
var AJAX = { Referer: SITE7 + "/", Origin: SITE7, "X-Requested-With": "XMLHttpRequest" };
var MAX_SEARCHES = 1;
var THRESHOLD = 0.8;
var tokens = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").filter(Boolean);
function overlap(a, b) {
  const x = tokens(a), y = tokens(b);
  if (!x.length || !y.length) return 0;
  const common = x.filter((t2) => y.includes(t2)).length;
  return common / Math.max(x.length, y.length);
}
var parts = (a2) => [a2, ...String(a2).split(/\s+-\s+|[()]/)].filter((p) => p.trim());
function pick(rows3, titles, year2) {
  let best = null, bestScore = 0;
  for (const row of rows3) {
    if (!row || !row.a1 || !yearMatches(row.a4, year2)) continue;
    const score = Math.max(...titles.flatMap((t2) => parts(row.a2 || "").map((p) => overlap(t2, p))), 0);
    if (score >= THRESHOLD && score > bestScore) {
      best = row;
      bestScore = score;
    }
  }
  return best;
}
var MEDIA = /^https?:\/\/(?:www\.)?archive\.org\/.+\.(?:mp4|mkv|avi)(?:\?.*)?$/i;
function playerRows(html, lang) {
  const urls = [...new Set([...html.matchAll(/src=["'](https?:\/\/[^"']+)["']/g)].map((m) => m[1]))];
  const rows3 = urls.filter((u) => u.includes("ok.ru/videoembed/")).map((url) => ({ url, lang, server: "okru" }));
  const direct = urls.filter((u) => MEDIA.test(u)).map((embedUrl) => ({ source: id7, lang: normLang(lang), server: "direct", embedUrl, quality: null }));
  return { embeds: toEmbeds(id7, rows3), direct };
}
async function list7(title, { req }) {
  if (title.kind !== "movie") return [];
  const wanted = [], seen = /* @__PURE__ */ new Set();
  for (const t2 of [title.titles.original, title.titles.esMX, title.titles.en, title.titles.esES]) {
    const k = tokens(t2).join(" ");
    if (k && !seen.has(k)) {
      seen.add(k);
      wanted.push(t2);
    }
  }
  return orEmpty(async () => {
    let row = null;
    for (const q of wanted.slice(0, MAX_SEARCHES)) {
      const r = await req(`${SITE7}/alternativo3/server.php`, {
        method: "POST",
        headers: AJAX,
        body: { form: { start: "0", length: "20", metodo: "ObtenerListaTotal", "search[value]": q } }
      });
      if (!r.ok) continue;
      let data;
      try {
        data = JSON.parse(r.text()).data;
      } catch (_) {
        continue;
      }
      row = Array.isArray(data) ? pick(data, wanted, title.year) : null;
      if (row) break;
    }
    if (!row) return [];
    const p = await req(`${SITE7}/testplayer.php?id=${encodeURIComponent(row.a1)}`, { headers: { Referer: SITE7 + "/" } });
    if (!p.ok) return [];
    const html = p.text();
    const lang = /castellano/i.test(html) ? "esp" : /latino/i.test(html) ? "lat" : "sub";
    const { embeds, direct } = playerRows(html, lang);
    return [...embeds, ...direct];
  });
}

// src/sources/deepflix.js
var deepflix_exports = {};
__export(deepflix_exports, {
  HOSTS: () => HOSTS9,
  ORIGIN: () => ORIGIN8,
  id: () => id8,
  kinds: () => kinds8,
  list: () => list8,
  name: () => name8,
  streamPath: () => streamPath
});
var id8 = "deepflix";
var name8 = "DeepFlix";
var kinds8 = ["movie", "tv"];
var HOSTS9 = ["mg.homelabx.qzz.io"];
var SITE8 = "https://mg.homelabx.qzz.io";
var ORIGIN8 = SITE8;
function streamPath(title) {
  if (!title || !/^tt\d{5,12}$/.test(String(title.imdbId || ""))) return null;
  if (title.kind === "tv") {
    if (title.season == null || title.episode == null) return null;
    const s = Number(title.season), e = Number(title.episode);
    if (!Number.isInteger(s) || !Number.isInteger(e) || s < 0 || e < 1) return null;
    return `series/${title.imdbId}:${s}:${e}`;
  }
  return `movie/${title.imdbId}`;
}
async function list8(title, { req }) {
  const path = streamPath(title);
  if (!path) return [];
  return orEmpty(async () => {
    const r = await req(`${SITE8}/stream/${path}.json`);
    if (!r.ok) return [];
    let streams;
    try {
      streams = JSON.parse(r.text()).streams;
    } catch (_) {
      return [];
    }
    if (!Array.isArray(streams)) return [];
    const out = [];
    for (const s of streams) {
      const url = s && s.url;
      if (typeof url !== "string" || !url.startsWith(SITE8 + "/resolve/")) continue;
      if (out.some((e) => e.embedUrl === url)) continue;
      out.push({ source: id8, lang: "lat", server: "direct", embedUrl: url, quality: null });
    }
    return out;
  });
}

// src/sources/pelisplus.js
var pelisplus_exports = {};
__export(pelisplus_exports, {
  HOSTS: () => HOSTS10,
  ORIGIN: () => ORIGIN9,
  id: () => id9,
  kinds: () => kinds9,
  list: () => list9,
  matches: () => matches,
  name: () => name9,
  results: () => results,
  rows: () => rows2
});
var id9 = "pelisplus";
var name9 = "PelisPlusHD";
var kinds9 = ["movie", "tv"];
var HOSTS10 = ["ww6.pelisplushd.to", "pelisplushd.la", "www.pelisplushd.la"];
var SITE9 = "https://ww6.pelisplushd.to";
var ORIGIN9 = SITE9;
var HEADERS2 = { Referer: SITE9 + "/", "Accept-Language": "es-MX,es;q=0.9" };
var MAX_SEARCHES2 = 2;
var MAX_PAGES = 2;
var attr = (tag, name12) => (new RegExp(`\\b${name12}="([^"]*)"`, "i").exec(tag) || [])[1] || "";
var resultTitle = (t2) => t2.replace(/^VER\s+/i, "").replace(/\s+Online\b.*$/i, "").trim();
function results(html, kind) {
  const dir = kind === "tv" ? "/serie/" : "/pelicula/";
  const out = [];
  for (const m of html.matchAll(/<a\b[^>]*class="Posters-link"[^>]*>/g)) {
    const href = attr(m[0], "href");
    if (!href.startsWith(dir)) continue;
    const t2 = resultTitle(attr(m[0], "data-title"));
    out.push({ url: new URL(href, SITE9).href, title: t2.replace(/\s*\(\d{4}\)\s*$/, ""), year: yearIn(t2) });
  }
  return out;
}
function matches(list12, title) {
  const wanted = new Set(Object.values(title.titles || {}).map(slugify).filter(Boolean));
  return list12.filter((r) => wanted.has(slugify(r.title)) && yearMatches(r.year, title.kind === "tv" ? null : title.year));
}
function rows2(html) {
  const out = [];
  for (const m of html.matchAll(/<li\b[^>]*\bdata-url="(https?:\/\/[^"]+)"[^>]*>/g)) out.push({ url: m[1], lang: attr(m[0], "data-name"), server: "" });
  const names = {};
  for (const m of html.matchAll(/<li\b[^>]*\bdata-id="(\d+)"[^>]*>([\s\S]*?)<\/li>/g)) names[m[1]] = m[2].replace(/<[^>]+>/g, " ").trim();
  for (const m of html.matchAll(/<span\b[^>]*\blid="(\d+)"[^>]*\burl="(https?:\/\/[^"]+)"/g)) out.push({ url: m[2], lang: "Latino", server: names[m[1]] || "" });
  return out;
}
var pageYear2 = (html) => yearIn((/<title>([^<]*)<\/title>/i.exec(html) || [])[1]);
async function page(url, req) {
  const r = await req(url, { headers: HEADERS2 });
  return r.ok ? r.text() : null;
}
async function list9(title, { req }) {
  const tv = title.kind === "tv";
  if (tv && (title.season == null || title.episode == null)) return [];
  const terms = [...new Set([title.titles && title.titles.esMX, title.titles && title.titles.original].filter(Boolean))].slice(0, MAX_SEARCHES2);
  return orEmpty(async () => {
    for (const term of terms) {
      const html = await page(`${SITE9}/search?s=${encodeURIComponent(term)}`, req);
      const found = html ? matches(results(html, title.kind), title).slice(0, MAX_PAGES) : [];
      for (const hit of found) {
        const own = await page(hit.url, req);
        if (!own || !yearMatches(pageYear2(own), title.year)) continue;
        const body = tv ? await page(`${hit.url}/temporada/${Number(title.season)}/capitulo/${Number(title.episode)}`, req) : own;
        if (!body) continue;
        return toEmbeds(id9, rows2(body).filter((r) => normLang(r.lang)));
      }
    }
    return [];
  });
}

// src/sources/pelispanda.js
var pelispanda_exports = {};
__export(pelispanda_exports, {
  HOSTS: () => HOSTS11,
  ORIGIN: () => ORIGIN10,
  id: () => id10,
  kinds: () => kinds10,
  list: () => list10,
  name: () => name10,
  pick: () => pick2,
  queries: () => queries
});
var id10 = "pelispanda";
var name10 = "PelisPanda";
var kinds10 = ["movie", "tv"];
var HOSTS11 = ["pelispanda.org"];
var SITE10 = "https://pelispanda.org";
var ORIGIN10 = SITE10;
var API4 = SITE10 + "/wp-json/wpreact/v1";
var HEADERS3 = { Referer: SITE10 + "/", "Accept-Language": "es-MX,es;q=0.9" };
var TYPES = { movie: ["pelicula"], tv: ["serie", "anime"] };
function queries(titles) {
  const out = [];
  for (const t2 of [titles && titles.esMX, titles && titles.original, titles && titles.esES]) {
    const q = String(t2 || "").trim();
    if (q && !out.some((o) => o.toLowerCase() === q.toLowerCase())) out.push(q);
  }
  return out.slice(0, 2);
}
function pick2(results3, title) {
  const types = TYPES[title.kind] || [];
  return (Array.isArray(results3) ? results3 : []).find((r) => r && r.slug && String(r.tmdb_id) === String(title.tmdbId) && types.includes(r.type)) || null;
}
async function list10(title, { req }) {
  const tv = title.kind === "tv";
  if (!title.tmdbId || tv && (title.season == null || title.episode == null)) return [];
  return orEmpty(async () => {
    let match = null;
    for (const q of queries(title.titles)) {
      const j = await getJson(req, `${API4}/search?query=${encodeURIComponent(q)}`);
      match = pick2(j && j.results, title);
      if (match) break;
    }
    if (!match) return [];
    const data = await getJson(req, `${API4}/${tv ? "serie" : "movie"}/${encodeURIComponent(match.slug)}/related`);
    let embeds = data && Array.isArray(data.embeds) ? data.embeds : [];
    if (tv) embeds = embeds.filter((e) => e && Number(e.season) === Number(title.season) && Number(e.episode) === Number(title.episode));
    return toEmbeds(id10, embeds.filter((e) => e && typeof e.url === "string").map((e) => ({ url: e.url, lang: e.lang || "Latino", quality: e.quality, server: "" })));
  });
}

// src/sources/tioplus.js
var tioplus_exports = {};
__export(tioplus_exports, {
  HOSTS: () => HOSTS12,
  ORIGIN: () => ORIGIN11,
  id: () => id11,
  kinds: () => kinds11,
  list: () => list11,
  matches: () => matches2,
  name: () => name11,
  players: () => players,
  results: () => results2
});
var id11 = "tioplus";
var name11 = "TioPlus";
var kinds11 = ["movie", "tv"];
var HOSTS12 = ["tioplus.app"];
var SITE11 = "https://tioplus.app";
var ORIGIN11 = SITE11;
var HEADERS4 = { Referer: SITE11 + "/", "Accept-Language": "es-MX,es;q=0.9" };
var SKIP = /^(netu|plus|vidg)\b/i;
var MAX_PLAYERS = 3;
var searchTerm = (t2) => String(t2 || "").split(/\s*[:(]/)[0].trim();
function results2(html, kind) {
  const dir = kind === "tv" ? "/serie/" : "/pelicula/";
  const out = [];
  for (const m of html.matchAll(/<a class='itemA' href="([^"]+)">([\s\S]*?)<\/a>/g)) {
    if (!m[1].startsWith(SITE11 + dir)) continue;
    const h2 = ((/<h2>([^<]*)<\/h2>/.exec(m[2]) || [])[1] || "").trim();
    out.push({ url: m[1], title: h2.replace(/\s*\(\d{4}\)\s*$/, ""), year: yearIn(h2) });
  }
  return out;
}
function matches2(list12, title) {
  const wanted = new Set(Object.values(title.titles || {}).map(slugify).filter(Boolean));
  return list12.filter((r) => wanted.has(slugify(r.title)) && yearMatches(r.year, title.year));
}
function players(html) {
  const out = [];
  for (const tab of html.split(/<button\b[^>]*class='[^']*\bbutton\b[^']*'/).slice(1)) {
    const lang = (/>([^<]{3,40})<svg/.exec(tab) || [])[1] || "";
    for (const m of tab.matchAll(/<li\b[^>]*\bdata-server="([^"]+)"[^>]*>([\s\S]*?)<\/li>/g)) {
      const label3 = m[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      out.push({ value: m[1], name: label3.split(/\s+-\s+/)[0].trim(), lang: lang.trim() });
    }
  }
  return out;
}
async function page2(url, req, referer) {
  const r = await req(url, { headers: referer ? { ...HEADERS4, Referer: referer } : HEADERS4 });
  return r.ok ? r.text() : null;
}
async function list11(title, { req }) {
  const tv = title.kind === "tv";
  if (tv && (title.season == null || title.episode == null)) return [];
  const t2 = title.titles || {};
  const terms = [...new Set([t2.esMX, t2.original].map(searchTerm).filter(Boolean))];
  return orEmpty(async () => {
    let body = null, at = null;
    for (const q of terms) {
      const html = await page2(`${SITE11}/search/${encodeURIComponent(q + " ")}`, req);
      const hit = html && matches2(results2(html, title.kind), title)[0];
      if (!hit) continue;
      at = tv ? `${hit.url}/season/${Number(title.season)}/episode/${Number(title.episode)}` : hit.url;
      body = await page2(at, req);
      if (!body) continue;
      const y = yearIn((/<title>([^<]*)<\/title>/i.exec(body) || [])[1]);
      if (tv ? episodeYearOk(y, title) : yearMatches(y, title.year)) break;
      body = null;
    }
    if (!body) return [];
    const wanted = players(body).filter((p) => normLang(p.lang) && !SKIP.test(p.name)).slice(0, MAX_PLAYERS);
    const rows3 = [];
    for (const p of wanted) {
      try {
        const html = await page2(`${SITE11}/player/${btoa(p.value)}`, req, at);
        const url = html && (/location\.href\s*=\s*['"](https?:\/\/[^'"]+)['"]/.exec(html) || [])[1];
        if (url) rows3.push({ url, lang: p.lang, server: p.name });
      } catch (e) {
        if (!(e && e.local)) throw e;
        break;
      }
    }
    return toEmbeds(id11, rows3);
  });
}

// src/sources/index.js
var SOURCES = [lamovie_exports, hackstore_exports, cinecalidad_exports, seriesmetro_exports, seriesflix_exports, embed69_exports, zoowomaniacos_exports, deepflix_exports, pelisplus_exports, pelispanda_exports, tioplus_exports];
var sourceById = (id12) => SOURCES.find((s) => s.id === id12) || null;

// src/resolve-door.js
var RESOLVER_ALIAS = "resolver";
var RESOLVER_REPO = "xuper-plugin/kino-plugin-kino-resolver";
var CAPTURE_MS = 18e3;
function headersOf(s) {
  const out = {};
  if (s.referer) out.Referer = s.referer;
  const h = s.headers;
  if (Array.isArray(h)) for (const x of h) {
    if (x && x.name) out[x.name] = String(x.value);
  }
  else if (h && typeof h === "object") for (const [k, v] of Object.entries(h)) {
    if (v != null) out[k] = String(v);
  }
  return out;
}
function pickBest(streams) {
  return streams.find((s) => s && s.url && (s.kind === "hls" || /\.m3u8(\?|$)/i.test(s.url))) || streams.find((s) => s && s.url) || null;
}
async function captureStreams(kino2, embedUrl, referer) {
  const b = kino2 && kino2.browser;
  if (!b || typeof b.capture !== "function") return [];
  const opts = { timeoutMs: CAPTURE_MS };
  if (referer) opts.headers = { Referer: referer };
  let cap;
  try {
    cap = await b.capture(embedUrl, opts);
  } catch {
    return [];
  }
  const out = [];
  for (const m of cap && cap.media || []) {
    if (!m || !m.url) continue;
    out.push({ url: m.url, kind: /\.m3u8(\?|$)/i.test(m.url) ? "hls" : "mp4", server: "browser", headers: m.headers || {} });
  }
  return out;
}
async function resolveViaHelper(e, kino2, source) {
  const embedUrl = e.embedUrl;
  const referer = source && source.ORIGIN ? String(source.ORIGIN).replace(/\/+$/, "") + "/" : void 0;
  let res = null;
  try {
    res = await kino2.plugins.call(RESOLVER_ALIAS, "resolve", { url: embedUrl, referer });
  } catch (err) {
    if (kino2 && kino2.log) kino2.log("[latino]", "resolver", err && err.code || "call_failed");
  }
  let streams = res && Array.isArray(res.streams) ? res.streams.slice() : [];
  const subtitles = res && Array.isArray(res.subtitles) ? res.subtitles.filter((x) => x && x.lang && x.url) : [];
  if (!streams.length && !(res && res.error === "dead")) streams = await captureStreams(kino2, embedUrl, referer);
  const s = pickBest(streams);
  if (!s) return null;
  const headers = headersOf(s);
  return {
    url: s.url,
    ...s.kind === "hls" || /\.m3u8(\?|$)/i.test(s.url) ? { mime: HLS_MIME } : {},
    ...Object.keys(headers).length ? { headers } : {},
    ...subtitles.length ? { subtitles } : {}
  };
}
async function resolverInstalled(kino2) {
  try {
    await kino2.plugins.call(RESOLVER_ALIAS, "normalizeHost", { url: "https://probe.invalid/" });
    return true;
  } catch (err) {
    return (err && err.code) !== "provider_missing";
  }
}

// kino-plugin.json
var kino_plugin_default = { id: "latino", name: "Latino", version: "2.8.1", apiVersion: 31, recommends: ["xuper-plugin/kino-plugin-kino-resolver"], consumes: { resolver: { repo: "xuper-plugin/kino-plugin-kino-resolver", door: "resolver", calls: ["resolve", "normalizeHost", "rank"] }, imdb: { repo: "kinotvapp/kino-plugin-imdb-api", door: "imdb", calls: ["fromTmdb", "trailer"] } }, panel: { label: "Latino", labelEn: "Latino", iconFile: "panel-icon.png" }, entry: "plugin.js", icon: "icon.png", description: "Pel\xEDculas y series en espa\xF1ol latino, castellano o subtituladas desde varias fuentes, y una lista de canales de eventos deportivos en vivo", author: "xuper-plugin", homepage: "https://github.com/xuper-plugin/kino-plugin-latino", hosts: ["lamovie.org", "hackstore2.com", "www.cinecalidad.vg", "cinecalidad.vg", "www3.seriesmetro.net", "seriesmetro.net", "seriesflixhd.homes", "seriesflixhd.boats", "seriesflixhd.pw", "seriesflixhd.casa", "seriesflixhd.best", "embed69.org", "mg.homelabx.qzz.io", "image.tmdb.org", "zoowomaniacos.org", "goodstream.one", "*.goodstream.one", "vimeos.net", "*.vimeos.net", "vimeos.zip", "*.vimeos.zip", "hlswish.com", "*.hlswish.com", "streamwish.com", "*.streamwish.com", "streamwish.to", "*.streamwish.to", "strwish.com", "*.strwish.com", "wishembed.com", "*.wishembed.com", "filelions.com", "*.filelions.com", "hglink.to", "*.hglink.to", "vibuxer.com", "*.vibuxer.com", "vidhide.com", "*.vidhide.com", "vidhidepro.com", "*.vidhidepro.com", "dintezuvio.com", "*.dintezuvio.com", "minochinos.com", "*.minochinos.com", "filelions.to", "*.filelions.to", "morencius.com", "*.morencius.com", "fastream.to", "*.fastream.to", "voe.sx", "*.voe.sx", "ok.ru", "*.ok.ru", "archive.org", "*.archive.org", "nupload.me", "*.nupload.me", "nupload.my", "*.nupload.my", "ww6.pelisplushd.to", "www.pelisplushd.la", "pelisplushd.la", "pelispanda.org", "tioplus.app", "vidhidefast.com", "*.vidhidefast.com", "vidhideplus.com", "*.vidhideplus.com", "callistanise.com", "*.callistanise.com", "raw.githubusercontent.com", "imdb-video.media-imdb.com"], capabilities: ["search", "home", "browse", "episodes", "resolve", "scopedSearch", "download", "channels", "screen"], fetchHosts: "any", streamHosts: "any", categories: ["movies", "series"], color: "#C62828", section: { label: "Latino", labelEn: "Latino" }, theme: { accent: "#BA2D2A", onAccent: "#FFFFFF", background: "#0B0707", surface: "#1A1212", highlight: "#F4C7C3" }, browser: true, telemetry: true, settings: [{ key: "langSection", type: "section", label: "Idioma y calidad", labelEn: "Language and quality", hint: "Qu\xE9 copia se abre primero cuando un t\xEDtulo tiene varias.", hintEn: "Which copy opens first when a title has several." }, { key: "preferred", type: "select", label: "Idioma preferido", labelEn: "Preferred language", default: "lat", options: [{ value: "lat", label: "Latino", labelEn: "Latin Spanish" }, { value: "esp", label: "Castellano", labelEn: "Spain Spanish" }, { value: "sub", label: "Subtitulado", labelEn: "Subtitled" }], hint: "Lo que cambies en el panel manda hasta que uses Restablecer all\xED.", hintEn: "Set in the player panel, it wins until you use Reset there." }, { key: "maxQuality", type: "select", label: "Calidad m\xE1xima", labelEn: "Maximum quality", default: "auto", options: [{ value: "auto", label: "Autom\xE1tica", labelEn: "Automatic" }, { value: "1080p", label: "Hasta 1080p", labelEn: "Up to 1080p" }, { value: "720p", label: "Hasta 720p", labelEn: "Up to 720p" }, { value: "480p", label: "Hasta 480p (ahorra datos)", labelEn: "Up to 480p (saves data)" }], hint: "Lo que cambies en el panel manda hasta que uses Restablecer all\xED.", hintEn: "Set in the player panel, it wins until you use Reset there." }, { key: "srcSection", type: "section", label: "Fuentes", labelEn: "Sources", hint: "Apaga una fuente si te da problemas.", hintEn: "Turn a source off if it gives you trouble." }, { key: "src_lamovie", type: "toggle", label: "LaMovie", labelEn: "LaMovie", default: true }, { key: "src_hackstore", type: "toggle", label: "HackStore", labelEn: "HackStore", default: true }, { key: "src_cinecalidad", type: "toggle", label: "CineCalidad", labelEn: "CineCalidad", default: true }, { key: "src_seriesmetro", type: "toggle", label: "SeriesMetro", labelEn: "SeriesMetro", default: true }, { key: "src_seriesflix", type: "toggle", label: "Seriesflix", labelEn: "Seriesflix", default: true }, { key: "src_embed69", type: "toggle", label: "Embed69", labelEn: "Embed69", default: true }, { key: "src_zoowomaniacos", type: "toggle", label: "Zoowomaniacos", labelEn: "Zoowomaniacos", default: true }, { key: "liveSection", type: "section", label: "En vivo", labelEn: "Live" }, { key: "liveSports", type: "toggle", label: "Eventos deportivos en vivo", labelEn: "Live sports events", default: true, hint: "Partidos y canales deportivos, al d\xEDa. Salen en En vivo.", hintEn: "Matches and sports channels, updated daily. Shown in Live." }, { key: "homeSection", type: "section", label: "Inicio", labelEn: "Home" }, { key: "homeRows", type: "toggle", label: "Filas en Inicio", labelEn: "Rows on Home", default: true, hint: "Muestra los estrenos de Latino en el Inicio de Kino.", hintEn: "Shows Latino's new releases on Kino's Home." }, { key: "toolsSection", type: "section", label: "Estado", labelEn: "Status", hint: "Cada fuente dice si respondi\xF3 en su \xFAltima consulta.", hintEn: "Each source says whether it answered its last request." }, { key: "health", type: "status", label: "Fuentes", labelEn: "Sources" }, { key: "probe", type: "action", label: "Probar fuentes ahora", labelEn: "Test the sources now" }, { key: "clearCache", type: "action", label: "Borrar cach\xE9", labelEn: "Clear cache" }, { key: "resetPrefs", type: "action", label: "Restablecer preferencias", labelEn: "Reset preferences", confirm: "\xBFVolver a los valores de f\xE1brica de Latino?", confirmEn: "Go back to Latino's default settings?" }], liveStreamHosts: "any", screen: { label: "Latino", labelEn: "Latino", icon: "movie", menuOpens: "screen", opensFrom: ["menu", "settings"], settingsButton: { label: "Abrir Latino", labelEn: "Open Latino" }, settingsIn: "both" }, provides: { catalog: { summary: "Titles this plugin finds, for the author's other plugins", calls: { search: { in: { q: "string", type: "string?", tmdb: "number?" }, out: "Item[]" }, episodes: { in: { ref: "string" }, out: "Episode[]" } }, types: { Item: { id: "string", ref: "string", title: "string", kind: "string", poster: "string?", backdrop: "string?", year: "string?", overview: "string?", tmdb: "number?" }, Episode: { season: "number", number: "number", ref: "string", title: "string?" } } } }, bundles: ["xuper-plugin/kino-plugin-kino-resolver", "kinotvapp/kino-plugin-imdb-api"], enhancements: { "40": { capabilities: ["trailer"] } } };

// src/util/hosts.js
function hostMatcher(entries) {
  const exact = /* @__PURE__ */ new Set();
  const suffixes = [];
  for (const raw of entries || []) {
    const h = String(typeof raw === "string" ? raw : raw && raw.host || "").toLowerCase();
    if (!h) continue;
    if (h.startsWith("*.")) suffixes.push(h.slice(1));
    else exact.add(h);
  }
  return (host2) => {
    const h = String(host2 || "").toLowerCase();
    return exact.has(h) || suffixes.some((s) => h.length > s.length && h.endsWith(s));
  };
}
var hostDeclared = hostMatcher(kino_plugin_default.hosts);
function urlDeclared(url) {
  let host2;
  try {
    host2 = new URL(url).hostname;
  } catch (_) {
    return false;
  }
  return hostDeclared(host2);
}

// src/util/http.js
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
var RETRY_STATUS = /* @__PURE__ */ new Set([408, 425, 429, 500, 502, 503, 504, 520, 521, 522, 524]);
var SLOW_ATTEMPT_MS = 3e3;
var fetchAllowed = (kino2, url) => kino2 && kino2.fetchAnyHost === true || urlDeclared(url);
var requestPool = (n) => ({ left: n });
function makeRequester(kino2, { budget = 12, deadline = Date.now() + 8e3, pools = [], concurrency = Infinity, maxMs = 8e3 } = {}) {
  let used = 0;
  let active = 0;
  const waiting = [];
  const acquire = () => active < concurrency ? (active++, Promise.resolve()) : new Promise((r) => waiting.push(r));
  const release = () => {
    const next = waiting.shift();
    if (next) next();
    else active--;
  };
  function makeLocalError(code, message) {
    const e = kino2.error(code, message);
    e.local = true;
    return e;
  }
  async function once(url, opts, timing = {}) {
    if (!fetchAllowed(kino2, url)) throw makeLocalError("host_not_allowed", "host not declared: " + hostOf(url));
    await acquire();
    try {
      if (used >= budget) throw makeLocalError("unavailable", "budget spent at " + url);
      if (pools.some((p) => p.left <= 0)) throw makeLocalError("unavailable", "call allowance spent at " + url);
      const left = deadline - Date.now();
      if (left <= 0) throw makeLocalError("unavailable", "deadline before " + url);
      used++;
      for (const p of pools) p.left--;
      const headers = { "User-Agent": UA, ...opts.headers || {} };
      const { retry, ...rest } = opts;
      const sentAt = Date.now();
      try {
        return await kino2.fetch(url, { ...rest, headers, timeoutMs: Math.min(maxMs, left) });
      } finally {
        timing.spentMs = Date.now() - sentAt;
      }
    } finally {
      release();
    }
  }
  let degraded = false;
  const roomToRetry = () => used < budget && !pools.some((p) => p.left <= 0) && deadline - Date.now() > 600;
  async function send(url, opts = {}) {
    const timing = {};
    try {
      const r = await once(url, opts, timing);
      if (opts.retry === false || !RETRY_STATUS.has(r.status)) return r;
      if (roomToRetry() && timing.spentMs < SLOW_ATTEMPT_MS) {
        await kino2.sleep(600);
        return once(url, opts);
      }
      return r;
    } catch (e) {
      if (opts.retry === false || e && (e.local || e.code === "host_not_allowed")) throw e;
      if (roomToRetry() && !(timing.spentMs >= SLOW_ATTEMPT_MS)) {
        await kino2.sleep(600);
        return once(url, opts);
      }
      throw e;
    }
  }
  async function req(url, opts = {}) {
    const r = await send(url, opts);
    if (r && (r.status === 429 || r.status >= 500)) degraded = true;
    return r;
  }
  req.degraded = () => degraded;
  req.used = () => used;
  req.exhausted = () => used >= budget || deadline - Date.now() <= 0 || pools.some((p) => p.left <= 0);
  req.left = () => Math.max(0, deadline - Date.now());
  return req;
}
var hostOf = (url) => {
  try {
    return new URL(url).hostname;
  } catch (_) {
    return String(url).slice(0, 80);
  }
};

// src/i18n.js
var WORDS = {
  es: {
    notFound: "No encontr\xE9 este t\xEDtulo en espa\xF1ol.",
    seasonMissing: "Latino todav\xEDa no tiene la temporada {season} de {title} en espa\xF1ol.",
    episodeMissing: "Latino todav\xEDa no tiene el cap\xEDtulo {episode} de la temporada {season} de {title} en espa\xF1ol.",
    notInSpanish: "no disponible en espa\xF1ol",
    sourcesDown: "Las fuentes en espa\xF1ol no responden ahora.",
    tmdbDown: "TMDB no responde ahora. Intenta de nuevo en un rato.",
    noPlayable: "Encontr\xE9 el t\xEDtulo, pero ninguna copia abri\xF3. Intenta de nuevo en un rato.",
    needResolver: "Para reproducir, abre Latino desde el men\xFA e instala el motor de reproducci\xF3n que te pedir\xE1.",
    copyFailed: "Esta copia no abri\xF3. Prueba con otro servidor.",
    lat: "Latino",
    esp: "Castellano",
    sub: "Subtitulado",
    direct: "Directo",
    keepOneSource: "Deja al menos una fuente encendida.",
    healthOk: "ok",
    healthFail: "falla",
    healthNone: "sin datos",
    healthOff: "apagada",
    probeDone: "Prob\xE9 las fuentes con un t\xEDtulo de prueba: {ok} responden, {fail} fallan.",
    probeNoTmdb: "No pude consultar TMDB para la prueba. Intenta de nuevo en un rato.",
    probeNone: "No hay fuentes encendidas para probar.",
    cacheCleared: "Listo: borr\xE9 {n} datos guardados.",
    cacheClearedOne: "Listo: borr\xE9 1 dato guardado.",
    prefsReset: "Restablec\xED tus preferencias.",
    rowMovies: "Estrenos en latino",
    rowSeries: "Series en latino",
    rowHackstore: "Reci\xE9n agregadas",
    rowHackstoreSeries: "Series reci\xE9n agregadas",
    panelTitle: "Latino",
    tabCopy: "Esta copia",
    tabSummary: "Resumen",
    tabAvail: "Disponibilidad",
    tabPrefs: "Preferencias",
    tabFail: "Si falla",
    tabError: "No se pudo cargar esta pesta\xF1a",
    nowPlaying: "Reproduciendo ahora",
    copyLang: "Idioma: {v}",
    copyQuality: "Calidad: {v}",
    copyServer: "Servidor: {v}",
    copySite: "Fuente: {v}",
    copyManual: "Cambiaste de copia: la elegida sola era {v}",
    copyChosen: "Elegida entre {n} copias",
    copyChosenOne: "Elegida entre 1 copia",
    copyNoInfo: "Todav\xEDa no s\xE9 qu\xE9 copia suena.",
    statResolution: "Imagen {v}",
    statNetwork: "Red {v}",
    statStalls: "Cortes en esta sesi\xF3n: {v}",
    netWifi: "Wi-Fi",
    netEthernet: "cable",
    netCellular: "datos m\xF3viles",
    netOther: "otra red",
    availNoTmdb: "Este t\xEDtulo no tiene ficha para revisar",
    availPartial: "Respuesta parcial: algunas fuentes no contestaron",
    availSeasons: "Temporadas sin versi\xF3n en espa\xF1ol: {v}",
    availNone: "Ninguna fuente contest\xF3 con copias de este t\xEDtulo",
    prefPreferred: "Idioma preferido",
    prefMaxQuality: "Calidad m\xE1xima",
    langLat: "Latino",
    langEsp: "Castellano",
    langSub: "Subtitulado",
    qAuto: "Autom\xE1tica",
    qUpTo: "Hasta {v}",
    qUpTo480: "Hasta 480p (ahorra datos)",
    prefAvoid: "Evitar {v}",
    prefAvoidHint: "Pasa al final de la lista, no se borra",
    prefReset: "Restablecer preferencias",
    prefResetConfirm: "\xBFVolver a tus ajustes de siempre?",
    prefApplies: "Se aplica al abrir la pr\xF3xima copia",
    prefSaved: "Listo: se aplica en la pr\xF3xima copia",
    nextEp: "Siguiente: T{s} \xB7 E{e}{tail}",
    nextSeason: "Siguiente: temporada {s}, E{e}{tail}",
    nextEnd: "Fin de la temporada {s}",
    nextSpanish: "en espa\xF1ol en {v}",
    nextSubOnly: "solo subtitulado",
    nextNone: "no encontrado en espa\xF1ol",
    nextChecking: "comprobando\u2026",
    prefNow: "Ahora: {v}",
    prefFirst: "{v} primero",
    prefUpTo: "hasta {v}",
    prefAutoQ: "calidad autom\xE1tica",
    prefAvoidList: "evitar: {v}",
    failTips: "Si una copia no abre: prueba otra desde el men\xFA Servidor, revisa tu Wi-Fi o int\xE9ntalo m\xE1s tarde.",
    availNoEpisode: "sin este cap\xEDtulo",
    availNoTitle: "sin esta pel\xEDcula",
    availSeasonGone: "Esta temporada no tiene versi\xF3n en espa\xF1ol",
    prefWins: "Lo que cambies aqu\xED manda sobre Ajustes hasta que uses Restablecer (abajo)",
    failAllGood: "Todo bien: en esta sesi\xF3n no ha fallado ninguna copia",
    failTimeout: "El servidor tard\xF3 en contestar",
    failNetwork: "No hubo conexi\xF3n con el servidor",
    failNotFound: "El servidor ya no tiene esta copia",
    failUnavailable: "El servidor no est\xE1 disponible ahora",
    failGeneric: "La copia no abri\xF3",
    failTried: "Copias probadas: {v}",
    failHowTo: "Abre el men\xFA Servidor del reproductor para elegir otra copia",
    failReport: "Avisar de esta copia",
    failReportConfirm: "Se enviar\xE1 un aviso t\xE9cnico sin datos personales",
    failReported: "Listo: se env\xEDa el aviso si tienes los reportes activados",
    failAlready: "Ya avis\xE9 de esta copia en las \xFAltimas 12 horas",
    failReportOff: "El aviso no est\xE1 activo en Ajustes",
    stallsHint: "Se ha cortado {n} veces: mira la pesta\xF1a Si falla",
    sumRating: "Calificaci\xF3n {v}",
    sumCast: "Reparto: {v}",
    tabHome: "Inicio",
    tabMovies: "Pel\xEDculas",
    tabSeries: "Series",
    seriesGenre: "Series de {g}",
    badge_2160p: "4K",
    g_accion: "Acci\xF3n",
    g_comedia: "Comedia",
    g_drama: "Drama",
    g_terror: "Terror",
    g_suspense: "Suspenso",
    g_animacion: "Animaci\xF3n",
    g_crimen: "Crimen",
    g_aventura: "Aventura",
    g_romance: "Romance",
    g_familia: "Familia",
    g_misterio: "Misterio",
    "g_ciencia-ficcion": "Ciencia ficci\xF3n",
    g_fantasia: "Fantas\xEDa",
    "g_sci-fi-fantasy": "Ciencia ficci\xF3n y fantas\xEDa",
    "g_action-adventure": "Acci\xF3n y aventura",
    g_documental: "Documental",
    g_historia: "Historia",
    g_musica: "M\xFAsica",
    g_belica: "B\xE9lica",
    g_western: "Del Oeste",
    g_kids: "Infantil",
    "g_war-politics": "Guerra y pol\xEDtica",
    g_reality: "Reality"
  },
  en: {
    notFound: "I couldn't find this title in Spanish.",
    seasonMissing: "Latino doesn't have season {season} of {title} in Spanish yet.",
    episodeMissing: "Latino doesn't have episode {episode} of season {season} of {title} in Spanish yet.",
    notInSpanish: "not available in Spanish",
    sourcesDown: "The Spanish sources aren't answering right now.",
    tmdbDown: "TMDB isn't answering right now. Try again in a while.",
    noPlayable: "I found the title, but no copy opened. Try again in a while.",
    needResolver: "To play, open Latino from the menu and install the playback engine it asks for.",
    copyFailed: "This copy didn't open. Try another server.",
    lat: "Latin Spanish",
    esp: "Spain Spanish",
    sub: "Subtitled",
    direct: "Direct",
    keepOneSource: "Keep at least one source on.",
    healthOk: "ok",
    healthFail: "fails",
    healthNone: "no data",
    healthOff: "off",
    probeDone: "Tested the sources with a sample title: {ok} answer, {fail} fail.",
    probeNoTmdb: "I couldn't reach TMDB for the test. Try again in a while.",
    probeNone: "No sources are on to test.",
    cacheCleared: "Done: cleared {n} saved items.",
    cacheClearedOne: "Done: cleared 1 saved item.",
    prefsReset: "Your preferences are back to the defaults.",
    rowMovies: "New in Latin Spanish",
    rowSeries: "Series in Latin Spanish",
    rowHackstore: "Just added",
    rowHackstoreSeries: "Series just added",
    panelTitle: "Latino",
    tabCopy: "This copy",
    tabSummary: "Summary",
    tabAvail: "Availability",
    tabPrefs: "Preferences",
    tabFail: "If it fails",
    tabError: "This tab couldn't load",
    nowPlaying: "Playing now",
    copyLang: "Language: {v}",
    copyQuality: "Quality: {v}",
    copyServer: "Server: {v}",
    copySite: "Source: {v}",
    copyManual: "You switched copies: the automatic pick was {v}",
    copyChosen: "Chosen from {n} copies",
    copyChosenOne: "Chosen among 1 copy",
    copyNoInfo: "I don't know yet which copy is playing.",
    statResolution: "Picture {v}",
    statNetwork: "Network {v}",
    statStalls: "Stalls this session: {v}",
    netWifi: "Wi-Fi",
    netEthernet: "wired",
    netCellular: "mobile data",
    netOther: "other network",
    availNoTmdb: "This title has no page to check",
    availPartial: "Partial answer: some sources did not reply",
    availSeasons: "Seasons without a Spanish version: {v}",
    availNone: "No source answered with copies of this title",
    prefPreferred: "Preferred language",
    prefMaxQuality: "Maximum quality",
    langLat: "Latin Spanish",
    langEsp: "Castilian",
    langSub: "Subtitled",
    qAuto: "Automatic",
    qUpTo: "Up to {v}",
    qUpTo480: "Up to 480p (saves data)",
    prefAvoid: "Avoid {v}",
    prefAvoidHint: "Moves to the end of the list, never removed",
    prefReset: "Reset preferences",
    prefResetConfirm: "Go back to your usual settings?",
    prefApplies: "Applies when the next copy opens",
    prefSaved: "Done: applies on the next copy",
    nextEp: "Next: S{s} \xB7 E{e}{tail}",
    nextSeason: "Next: season {s}, E{e}{tail}",
    nextEnd: "End of season {s}",
    nextSpanish: "in Spanish on {v}",
    nextSubOnly: "subtitled only",
    nextNone: "not found in Spanish",
    nextChecking: "checking\u2026",
    prefNow: "Now: {v}",
    prefFirst: "{v} first",
    prefUpTo: "up to {v}",
    prefAutoQ: "automatic quality",
    prefAvoidList: "avoid: {v}",
    failTips: "If a copy won't open: try another from the Server menu, check your Wi-Fi or try again later.",
    availNoEpisode: "no copy of this episode",
    availNoTitle: "no copy of this film",
    availSeasonGone: "This season has no Spanish version",
    prefWins: "What you change here beats Settings until you use Reset (below)",
    failAllGood: "All good: no copy has failed in this session",
    failTimeout: "The server took too long to answer",
    failNetwork: "There was no connection to the server",
    failNotFound: "The server no longer has this copy",
    failUnavailable: "The server isn't available right now",
    failGeneric: "The copy didn't open",
    failTried: "Copies tried: {v}",
    failHowTo: "Open the player's Server menu to pick another copy",
    failReport: "Report this copy",
    failReportConfirm: "A technical notice with no personal data will be sent",
    failReported: "Done: the notice is sent if you have reports turned on",
    failAlready: "I already reported this copy in the last 12 hours",
    failReportOff: "Reporting isn't turned on in Settings",
    stallsHint: 'Playback has stalled {n} times: see the "If it fails" tab',
    sumRating: "Rating {v}",
    sumCast: "Cast: {v}",
    tabHome: "Home",
    tabMovies: "Movies",
    tabSeries: "Series",
    seriesGenre: "{g} series",
    badge_2160p: "4K",
    g_accion: "Action",
    g_comedia: "Comedy",
    g_drama: "Drama",
    g_terror: "Horror",
    g_suspense: "Thriller",
    g_animacion: "Animation",
    g_crimen: "Crime",
    g_aventura: "Adventure",
    g_romance: "Romance",
    g_familia: "Family",
    g_misterio: "Mystery",
    "g_ciencia-ficcion": "Science fiction",
    g_fantasia: "Fantasy",
    "g_sci-fi-fantasy": "Sci-fi and fantasy",
    "g_action-adventure": "Action and adventure",
    g_documental: "Documentary",
    g_historia: "History",
    g_musica: "Music",
    g_belica: "War",
    g_western: "Western",
    g_kids: "Kids",
    "g_war-politics": "War and politics",
    g_reality: "Reality"
  }
};
function langOf(kino2 = globalThis.kino) {
  return String(kino2 && kino2.lang || "").toLowerCase().startsWith("en") ? "en" : "es";
}
function t(key, kino2 = globalThis.kino) {
  const words = WORDS[langOf(kino2)];
  return words[key] ?? WORDS.es[key] ?? key;
}
function tf(key, vars, kino2 = globalThis.kino) {
  return t(key, kino2).replace(/\{(\w+)\}/g, (m, k) => vars && vars[k] != null ? String(vars[k]) : m);
}
var both = (key, vars) => {
  const one = (lang) => tf(key, vars && Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, typeof v === "function" ? v(lang) : v])), { lang });
  return { es: one("es"), en: one("en") };
};
var has = (key) => Object.prototype.hasOwnProperty.call(WORDS.es, key);
var KEYS = { es: Object.keys(WORDS.es), en: Object.keys(WORDS.en) };

// src/panel/state.js
var PREFS_KEY = "pp:prefs";
var LAST_PREFIX = "pp:last:";
var LATEST_KEY = "pp:latest";
var EVENTS_KEY = "pp:ev";
var LAST_TTL_MS = 6 * 3600 * 1e3;
var EVENTS_TTL_MS = 12 * 3600 * 1e3;
var MAX_EVENTS = 20;
var MAX_ALTERNATIVES = 5;
function readJson(kino2, key) {
  try {
    const v = JSON.parse(kino2.storage.get(key) || "null");
    return v && typeof v === "object" && v.v === 1 ? v : null;
  } catch (_) {
    return null;
  }
}
function writeJson(kino2, key, value, ttlMs) {
  try {
    kino2.storage.set(key, JSON.stringify({ v: 1, ...value }), ttlMs ? { ttlMs } : void 0);
  } catch (_) {
  }
}
var serverIds = () => Object.keys(SERVER_LABEL);
var isStr = (x) => typeof x === "string";
function readPrefs(kino2) {
  const p = readJson(kino2, PREFS_KEY);
  const out = { avoid: [] };
  if (!p) return out;
  if (LANGS.includes(p.preferred)) out.preferred = p.preferred;
  if (QUALITIES.includes(p.maxQuality)) out.maxQuality = p.maxQuality;
  if (Array.isArray(p.avoid)) {
    const known = serverIds();
    out.avoid = [...new Set(p.avoid.filter((s) => isStr(s) && known.includes(s)))];
  }
  return out;
}
function writePrefs(kino2, patch = {}) {
  const next = { ...readPrefs(kino2), ...patch && typeof patch === "object" ? patch : {} };
  for (const k of Object.keys(next)) if (next[k] === null || next[k] === void 0) delete next[k];
  writeJson(kino2, PREFS_KEY, next);
}
function clearPrefs(kino2) {
  try {
    kino2.storage.remove(PREFS_KEY);
  } catch (_) {
  }
}
function writeLast(kino2, ref, rec) {
  if (!isStr(ref) || !ref || !rec || typeof rec !== "object") return;
  writeJson(kino2, LATEST_KEY, { ref }, LAST_TTL_MS);
  writeJson(kino2, LAST_PREFIX + ref, {
    at: Number(rec.at) || 0,
    total: Number(rec.total) || 0,
    order: isStr(rec.order) ? rec.order : "",
    chosen: isStr(rec.chosen) ? rec.chosen : "",
    alternatives: Array.isArray(rec.alternatives) ? rec.alternatives.filter(isStr).slice(0, MAX_ALTERNATIVES) : []
  }, LAST_TTL_MS);
}
function readLatest(kino2) {
  const l = readJson(kino2, LATEST_KEY);
  return l && isStr(l.ref) ? readLast(kino2, l.ref) : null;
}
function readLast(kino2, ref) {
  if (!isStr(ref) || !ref) return null;
  const r = readJson(kino2, LAST_PREFIX + ref);
  if (!r || !isStr(r.chosen) || !Array.isArray(r.alternatives)) return null;
  return { at: Number(r.at) || 0, total: Number(r.total) || 0, order: isStr(r.order) ? r.order : "", chosen: r.chosen, alternatives: r.alternatives.filter(isStr) };
}
function pushEvent(kino2, ev) {
  if (!ev || typeof ev !== "object" || !isStr(ev.type)) return;
  const rec = { t: Number(ev.t) || Date.now(), type: ev.type };
  if (isStr(ev.kind)) rec.kind = ev.kind;
  if (isStr(ev.label)) rec.label = ev.label;
  if (isStr(ev.ref) && ev.ref) rec.ref = ev.ref;
  writeJson(kino2, EVENTS_KEY, { events: [...readEvents(kino2), rec].slice(-MAX_EVENTS) }, EVENTS_TTL_MS);
}
function readEvents(kino2, ref) {
  const r = readJson(kino2, EVENTS_KEY);
  if (!r || !Array.isArray(r.events)) return [];
  const want = isStr(ref) ? ref : "";
  return r.events.filter((e) => e && isStr(e.type) && Number.isFinite(e.t) && (isStr(e.ref) ? e.ref : "") === want).slice(-MAX_EVENTS);
}
var REPORTED_PREFIX = "pp:rep:";
function markReported(kino2, ref) {
  writeJson(kino2, REPORTED_PREFIX + (isStr(ref) ? ref : ""), { at: Date.now() }, EVENTS_TTL_MS);
}
function wasReported(kino2, ref) {
  return !!readJson(kino2, REPORTED_PREFIX + (isStr(ref) ? ref : ""));
}

// src/settings.js
function bool(v, fallback) {
  if (v === true || v === "true") return true;
  if (v === false || v === "false") return false;
  return fallback;
}
function readSettings(kino2) {
  const get = (key) => {
    try {
      return kino2 && kino2.config ? kino2.config.get(key) : void 0;
    } catch (_) {
      return void 0;
    }
  };
  const enabled = {};
  for (const s of SOURCES) {
    const v = bool(get("src_" + s.id), void 0);
    if (v !== void 0) enabled[s.id] = v;
  }
  const prefs = readPrefs(kino2);
  const base = normalizeSettings({ preferred: prefs.preferred ?? get("preferred"), maxQuality: prefs.maxQuality ?? get("maxQuality"), enabled });
  return { ...base, homeRows: bool(get("homeRows"), true), liveSports: bool(get("liveSports"), true), avoid: prefs.avoid };
}
var sourceOn = (settings, id12) => settings.enabled[id12] !== false;

// src/health.js
var KEY = "health";
var DOWN_AFTER = 3;
var OFFLINE_RUN = 3;
var MAX_LINE = 200;
function readHealth(kino2) {
  try {
    const h = JSON.parse(kino2.storage.get(KEY) || "{}");
    return h && typeof h === "object" && !Array.isArray(h) ? h : {};
  } catch (_) {
    return {};
  }
}
function recordRun(kino2, results3) {
  try {
    const h = readHealth(kino2);
    const at = Date.now();
    const offline = results3.length >= OFFLINE_RUN && results3.every((r) => !r.ok);
    for (const { id: id12, ok } of results3) {
      const before = h[id12] || {};
      const fails = ok ? 0 : (Number.isFinite(before.fails) ? before.fails : 0) + 1;
      let reported = !ok && before.reported === true;
      if (!ok && fails >= DOWN_AFTER && !reported && !offline) {
        try {
          kino2.log.report("latino:source_down", id12);
        } catch (_) {
        }
        reported = true;
      }
      h[id12] = { ok: !!ok, fails, at, ...reported ? { reported: true } : {} };
    }
    kino2.storage.set(KEY, JSON.stringify(h));
  } catch (_) {
  }
}
function healthLine(kino2, health = readHealth(kino2)) {
  const settings = readSettings(kino2);
  const parts2 = SOURCES.map((s) => {
    const h = health[s.id];
    const state = !sourceOn(settings, s.id) ? "healthOff" : !h ? "healthNone" : h.ok ? "healthOk" : "healthFail";
    return `${s.name} ${t(state, kino2)}`;
  });
  return parts2.join(" \xB7 ").slice(0, MAX_LINE);
}

// src/std/rank.js
var NEVER_OFFER = /waaw|netu|hqq\./i;
function offered(url, score) {
  if (NEVER_OFFER.test(String(url || ""))) return false;
  return !(typeof score === "number" && score < 0);
}
async function scoresFromResolver(kino2, urls) {
  if (!Array.isArray(urls) || urls.length === 0) return null;
  try {
    const r = await kino2.plugins.call("resolver", "rank", { urls: urls.slice(0, 64).map(String) });
    const s = r && Array.isArray(r.scores) ? r.scores : null;
    return s && s.length === Math.min(urls.length, 64) ? s : null;
  } catch (_) {
    return null;
  }
}

// src/resolver.js
var canCapture = (kino2) => !!(kino2 && kino2.browser);
var LANGS = ["lat", "esp", "sub"];
var QUALITIES = ["auto", "2160p", "1080p", "720p", "480p"];
var SERVER_TIER = {
  direct: 0,
  vimeos: 0,
  voe: 0,
  fastream: 0,
  goodstream: 0,
  nupload: 0,
  mixdrop: 0,
  lulustream: 0,
  wolfstream: 0,
  streamtape: 0,
  vidoza: 0,
  uqload: 0,
  supervideo: 0,
  mp4upload: 0,
  streamlare: 0,
  streamvid: 0,
  streamhide: 0,
  vidmoly: 0,
  okru: 1,
  streamwish: 2,
  vidhide: 2,
  filemoon: 2,
  doodstream: 2,
  waaw: 2
};
var HEIGHT = (q) => {
  const m = /^(\d{3,4})p$/.exec(q || "");
  return m ? Number(m[1]) : null;
};
var qualityOrder = (q) => {
  const h = HEIGHT(q);
  if (h == null) return 5e3;
  if (h >= 2160) return 1e4 + h;
  return h <= 1080 ? 1080 - h : 2e3 + h;
};
var MAX_REF = 512;
var SERVER_LABEL = { goodstream: "GoodStream", vimeos: "Vimeos", streamwish: "StreamWish", vidhide: "VidHide", fastream: "Fastream", voe: "VOE", okru: "OkRu", nupload: "Nupload", mixdrop: "MixDrop", lulustream: "LuluStream", wolfstream: "WolfStream" };
var KNOWN_QUALITIES = ["2160p", "1440p", "1080p", "720p", "576p", "480p", "360p", "240p"];
var NETWORK_CODES = /* @__PURE__ */ new Set(["network", "timeout", "unavailable", "rate_limited"]);
var PHASE_MS = 9e3;
var SOURCE = { budget: 12, deadlineMs: 8e3, concurrency: 2 };
var EXTRACT = { budget: 6, deadlineMs: 6e3, tries: 2 };
var VOE_ATTEMPT_MS = 14e3;
var MIN_PHASE_MS = 3e3;
var CALL_MS = 18500;
var BROWSER_CALL_MS = BROWSER_RESOLVE_MS - 1500;
var MAX_COPIES = 8;
var CALL_REQUESTS = 54;
var PHASE_REQUESTS = 36;
var PANEL_CALL_REQUESTS = 27;
var EARLY = { ms: 2500, copies: 6 };
var CACHE_TTL_MS = 18e5;
var FALLBACK_MS = 13e3;
var MIN_FALLBACK_MS = 9500;
var FALLBACK_RESERVE_MS = 1500;
function normalizeSettings(s = {}) {
  const v = s && typeof s === "object" ? s : {};
  return {
    preferred: LANGS.includes(v.preferred) ? v.preferred : "lat",
    maxQuality: QUALITIES.includes(v.maxQuality) ? v.maxQuality : "auto",
    enabled: { ...v.enabled && typeof v.enabled === "object" ? v.enabled : {} }
  };
}
var isOn = (enabled, id12) => (enabled || {})[id12] !== false;
var cacheKey = (title, prefix = "emb:") => `${prefix}${title.kind}:${title.tmdbId}:${title.season ?? ""}:${title.episode ?? ""}`;
var validEmbed = (e) => e && typeof e === "object" && typeof e.source === "string" && LANGS.includes(e.lang) && typeof e.server === "string" && typeof e.embedUrl === "string" && /^https?:\/\//i.test(e.embedUrl) && (e.quality == null || typeof e.quality === "string");
function readCache(kino2, key) {
  try {
    const c = JSON.parse(kino2.storage.get(key) || "null");
    if (!c || c.v !== 1 || !Array.isArray(c.done) || !Array.isArray(c.embeds) || !c.embeds.every(validEmbed)) return null;
    return c;
  } catch (_) {
    return null;
  }
}
function writeCache(kino2, key, done, embeds, ttlMs = CACHE_TTL_MS) {
  try {
    kino2.storage.set(key, JSON.stringify({ v: 1, done, embeds }), { ttlMs });
  } catch (_) {
  }
}
async function askSource(kino2, source, title, start, pools, deadlineMs = SOURCE.deadlineMs) {
  try {
    const req = makeRequester(kino2, { budget: SOURCE.budget, deadline: start + deadlineMs, pools, concurrency: SOURCE.concurrency, maxMs: source.REQUEST_MS || 8e3 });
    const out = await source.list(title, { kino: kino2, req });
    const embeds = (Array.isArray(out) ? out : []).filter(validEmbed);
    return { embeds, failed: null, degraded: req.degraded(), missing: embeds.length ? null : missingOf(out) };
  } catch (e) {
    const code = e && e.code || e && e.name || "error";
    kino2.log("[latino]", source.id, code);
    return { embeds: [], failed: code, missing: null };
  }
}
async function collect(kino2, title, { enabled, sources = SOURCES, phaseMs = PHASE_MS, fresh = false, skip = [], cachePrefix = "emb:", ttlMs, call = requestPool(CALL_REQUESTS), enough = null, fallbackPass = false } = {}) {
  const start = Date.now();
  const phase = requestPool(Math.min(PHASE_REQUESTS, call.left));
  const pools = [call, phase];
  const active = sources.filter((s) => isOn(enabled, s.id) && (!s.kinds || s.kinds.includes(title.kind)) && (fallbackPass ? s.fallback === true : !s.fallback));
  const key = cacheKey(title, cachePrefix);
  const cached = fresh ? null : readCache(kino2, key);
  const done = new Set(cached ? cached.done : []);
  const bySource = /* @__PURE__ */ new Map();
  for (const e of cached ? cached.embeds : []) {
    if (!bySource.has(e.source)) bySource.set(e.source, []);
    bySource.get(e.source).push(e);
  }
  const toAsk = active.filter((s) => !done.has(s.id) && !skip.includes(s.id));
  let down = toAsk.length > 0 && active.every((s) => toAsk.includes(s));
  let missing = null;
  const failed = [];
  if (toAsk.length) {
    const answers = /* @__PURE__ */ new Map();
    let pending = toAsk.length;
    let allIn;
    const allAnswered = new Promise((r) => {
      allIn = r;
    });
    for (const s of toAsk) askSource(kino2, s, title, start, pools, fallbackPass ? Math.max(phaseMs, SOURCE.deadlineMs) : SOURCE.deadlineMs).then((r) => {
      answers.set(s.id, r);
      if (--pending === 0) allIn();
    });
    const sofar = () => [...bySource.values(), ...[...answers.values()].map((r) => r.embeds)].flat();
    let early = false;
    const timeUp = waitFor(kino2, Math.max(0, start + phaseMs - Date.now()), () => pending === 0 || (early = !!enough && Date.now() - start >= EARLY.ms && enough(sofar())));
    await Promise.race([allAnswered, timeUp.catch(() => {
    })]);
    phase.left = 0;
    const cut2 = (s) => early && !answers.has(s.id);
    recordRun(kino2, toAsk.filter((s) => !cut2(s)).map((s) => ({ id: s.id, ok: !!answers.get(s.id) && !answers.get(s.id).failed })));
    for (const s of toAsk) {
      const r = answers.get(s.id);
      if (cut2(s)) {
        down = false;
        done.add(s.id);
        continue;
      }
      if (!r) {
        kino2.log("[latino]", s.id, "late");
        failed.push(s.id);
        continue;
      }
      if (!r.failed || !NETWORK_CODES.has(r.failed)) down = false;
      if (r.failed) {
        failed.push(s.id);
        continue;
      }
      if (r.degraded) failed.push(s.id);
      if (r.missing) missing = { seasonFound: !!(missing && missing.seasonFound) || r.missing.seasonFound === true };
      done.add(s.id);
      bySource.set(s.id, r.embeds.map((e) => ({ ...e, source: s.id })));
    }
  }
  const order = sources.map((s) => s.id);
  const rank2 = (id12) => {
    const i = order.indexOf(id12);
    return i < 0 ? order.length : i;
  };
  const everything = [...bySource.keys()].sort((a, b) => rank2(a) - rank2(b)).flatMap((id12) => bySource.get(id12));
  const seen = /* @__PURE__ */ new Set();
  const unique = everything.filter((e) => seen.has(e.embedUrl) ? false : (seen.add(e.embedUrl), true));
  if (toAsk.length && unique.length) writeCache(kino2, key, [...done], unique, ttlMs);
  const on = new Set(active.map((s) => s.id));
  const embeds = unique.filter((e) => on.has(e.source));
  return { embeds, down: down && embeds.length === 0, missing: embeds.length ? null : missing, failed, cached: !!cached, key, answered: active.filter((s) => done.has(s.id) && !failed.includes(s.id)).map((s) => s.id), asked: toAsk.map((s) => s.id), contributed: new Set(unique.map((e) => e.source)) };
}
async function listEmbeds(kino2, title, options3 = {}) {
  return (await collect(kino2, title, options3)).embeds;
}
var NEG_TTL_MS = 10 * 60 * 1e3;
var negKey = (title, prefix = "emb:") => prefix.replace(/emb:$/, "embn:") + cacheKey(title, prefix).slice(prefix.length);
function readNeg(kino2, key) {
  try {
    const n = JSON.parse(kino2.storage.get(key) || "null");
    return n && n.v === 1 && Array.isArray(n.skip) && Array.isArray(n.failed) ? n : null;
  } catch (_) {
    return null;
  }
}
async function listEmbedsDetailed(kino2, title, options3 = {}) {
  const key = negKey(title, options3.cachePrefix);
  const neg = options3.fresh ? null : readNeg(kino2, key);
  const r = await collect(kino2, title, neg ? { ...options3, skip: neg.skip } : options3);
  const failed = [.../* @__PURE__ */ new Set([...neg ? neg.failed : [], ...r.failed])];
  const quiet = r.asked.filter((id12) => r.failed.includes(id12) || !r.contributed.has(id12));
  if (quiet.length) {
    const skip = [.../* @__PURE__ */ new Set([...neg ? neg.skip : [], ...quiet])];
    try {
      kino2.storage.set(key, JSON.stringify({ v: 1, skip, failed }), { ttlMs: NEG_TTL_MS });
    } catch (_) {
    }
  }
  const answered = [.../* @__PURE__ */ new Set([...r.answered, ...neg ? neg.skip.filter((id12) => !neg.failed.includes(id12)) : []])];
  return { embeds: r.embeds, failed, answered };
}
function pickLanguage(embeds, preferred) {
  const have = new Set((embeds || []).map((e) => e.lang));
  for (const l of [preferred, ...LANGS]) if (l && have.has(l)) return l;
  return null;
}
var isDirect = (e) => e.server === "direct" || e.server.startsWith("direct-");
var serverOf = (e) => isDirect(e) ? "direct" : serverFromHost(e.embedUrl) || e.server;
function rank(embeds, { maxQuality = "auto", avoid = [], scores = null } = {}) {
  const cap = HEIGHT(maxQuality);
  const avoided = new Set(Array.isArray(avoid) ? avoid : []);
  const key = (e, i) => {
    const h = HEIGHT(e.quality);
    const server = isDirect(e) ? -1e3 : scores && typeof scores[i] === "number" ? -scores[i] : SERVER_TIER[serverOf(e)] ?? 3;
    return [avoided.has(serverOf(e)) ? 2 : cap && h && h > cap ? 1 : 0, server, qualityOrder(e.quality)];
  };
  return (embeds || []).map((e, i) => ({ e, i, k: key(e, i) })).sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.k[2] - b.k[2] || a.i - b.i).map((x) => x.e);
}
function label(kino2, e, sourceName) {
  const id12 = serverOf(e);
  const server = id12 === "direct" ? t("direct", kino2) : SERVER_LABEL[id12] || e.server;
  const q = e.quality ? " " + e.quality : "";
  const full = `${t(e.lang, kino2)} \xB7 ${sourceName} \xB7 ${server}${q}`;
  return full.length <= 48 ? full : `${t(e.lang, kino2)} \xB7 ${server}${q}`.slice(0, 48);
}
function mimeOf(url) {
  let path;
  try {
    path = new URL(url).pathname.toLowerCase();
  } catch (_) {
    return void 0;
  }
  if (path.endsWith(".m3u8")) return HLS_MIME;
  const ext = (/\.(mp4|mkv|avi|webm)$/.exec(path) || [])[1];
  return ext ? { mp4: "video/mp4", mkv: "video/x-matroska", avi: "video/x-msvideo", webm: "video/webm" }[ext] : void 0;
}
function directStream(e, source) {
  if (e.server !== "direct") {
    const p = source && source.DIRECT && source.DIRECT[e.server.slice("direct-".length)];
    if (!p) return null;
    const mime2 = mimeOf(e.embedUrl) || p.mime;
    return { url: e.embedUrl, ...mime2 ? { mime: mime2 } : {}, headers: { "User-Agent": UA, ...p.headers } };
  }
  const origin = source && source.ORIGIN;
  if (!origin) return null;
  const mime = mimeOf(e.embedUrl);
  return { url: e.embedUrl, ...mime ? { mime } : {}, headers: { "User-Agent": UA, Referer: origin.replace(/\/+$/, "") + "/" } };
}
async function defaultExtract(e, req, kino2, source) {
  if (isDirect(e)) return directStream(e, source);
  return resolveViaHelper(e, kino2, source);
}
defaultExtract.accepts = (e) => isDirect(e) || /^https?:\/\//i.test(e.embedUrl || "");
var callLimitMs = (kino2) => kino2 && kino2.browser ? BROWSER_CALL_MS : CALL_MS;
var attemptMs = (kino2, e) => canCapture(kino2) ? VOE_ATTEMPT_MS : EXTRACT.deadlineMs;
async function attempt(kino2, extract, e, source, untilMs, pools = []) {
  const deadline = Math.min(Date.now() + attemptMs(kino2, e), untilMs);
  const req = makeRequester(kino2, { budget: EXTRACT.budget, deadline, pools });
  const r = await within(kino2, Promise.resolve().then(() => extract(e, req, kino2, source)), Math.max(0, Math.min(deadline + 500, untilMs) - Date.now()), null);
  if (r.e) kino2.log("[latino]", e.source, serverOf(e), r.e && r.e.code || "extract_failed");
  else if (r.late) kino2.log("[latino]", e.source, serverOf(e), "late");
  const s = r.v;
  const ok = s && typeof s.url === "string" && s.url ? s : null;
  if (!ok && !r.e && !r.late) kino2.log("[latino]", e.source, serverOf(e), "no stream");
  return ok;
}
function toStream(kino2, s, e, sourceName) {
  const out = { url: s.url };
  if (s.mime) out.mime = s.mime;
  out.headers = { "User-Agent": UA, ...s.headers && typeof s.headers === "object" ? s.headers : {} };
  out.label = label(kino2, e, sourceName);
  const subs = Array.isArray(s.subtitles) ? s.subtitles.filter((x) => x && x.lang && x.url) : [];
  if (subs.length) out.subtitles = subs;
  if (Number.isFinite(s.durationMs) && s.durationMs > 0) out.durationMs = Math.round(s.durationMs);
  return out;
}
var hasSubs = (s) => Array.isArray(s.subtitles) && s.subtitles.length > 0;
function b64url(text5) {
  const bytes = new TextEncoder().encode(text5);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function unb64url(s) {
  if (!/^[A-Za-z0-9_-]+$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch (_) {
    return null;
  }
}
function lazyRef(e) {
  return ["x", e.source, b64url(e.embedUrl), e.lang, e.server, KNOWN_QUALITIES.includes(e.quality) ? e.quality : "-"].join("|");
}
function readRef(ref) {
  if (typeof ref !== "string" || ref.length > 512) return null;
  const parts2 = ref.split("|");
  if (parts2.length !== 5 && parts2.length !== 6 || parts2[0] !== "x") return null;
  const [, source, enc, lang, server, q = "-"] = parts2;
  if (q !== "-" && !KNOWN_QUALITIES.includes(q)) return null;
  const embedUrl = unb64url(enc);
  if (!/^[a-z0-9]+$/.test(source) || !LANGS.includes(lang) || !/^[\w .-]{1,40}$/.test(server)) return null;
  if (!embedUrl || !/^https?:\/\//i.test(embedUrl)) return null;
  try {
    new URL(embedUrl);
  } catch (_) {
    return null;
  }
  return { source, lang, server, embedUrl, quality: q === "-" ? null : q };
}
async function resolveLazy(kino2, ref, { sources = SOURCES, extract = defaultExtract, untilMs } = {}) {
  const fail = (detail) => kino2.error("not_found", detail, { userMessage: t("copyFailed", kino2) });
  const e = readRef(ref);
  if (!e) throw fail("bad copy ref");
  const source = sources.find((s2) => s2.id === e.source);
  const accepts = extract.accepts || (() => true);
  if (!accepts(e) || isDirect(e) && !source) throw fail("copy not playable: " + e.source + "/" + e.server);
  const s = await attempt(kino2, extract, e, source, untilMs ?? Date.now() + attemptMs(kino2, e));
  if (!s) throw fail("copy did not open: " + e.source + "/" + serverOf(e));
  return toStream(kino2, s, e, source ? source.name : e.source);
}
async function resolveTitle(kino2, title, settings, { sources = SOURCES, extract = defaultExtract, phaseMs = PHASE_MS, callMs, ref } = {}) {
  const ms = Math.min(callMs ?? Infinity, callLimitMs(kino2));
  const until = Date.now() + ms;
  const set = normalizeSettings(settings);
  const phase = Math.min(phaseMs, ms, Math.max(MIN_PHASE_MS, ms - 7e3));
  const call = requestPool(CALL_REQUESTS);
  const sourceOf = (e) => sources.find((s) => s.id === e.source);
  const profiled = (e) => !e.server.startsWith("direct-") || !!((sourceOf(e) || {}).DIRECT || {})[e.server.slice("direct-".length)];
  const accepts = (e) => (extract.accepts || (() => true))(e) && profiled(e);
  const enough = (es) => new Set(es.filter((e) => e.lang === set.preferred && accepts(e)).map((e) => e.embedUrl)).size >= EARLY.copies;
  let { embeds, down, missing, cached, key } = await collect(kino2, title, { enabled: set.enabled, sources, phaseMs: phase, call, enough });
  let playable = embeds.filter(accepts);
  if (!playable.length) {
    const fbSources = sources.filter((s) => s.fallback);
    const fbLeft = until - Date.now() - FALLBACK_RESERVE_MS;
    if (fbSources.length && fbLeft >= MIN_FALLBACK_MS) {
      const fb = await collect(kino2, title, { enabled: set.enabled, sources: fbSources, phaseMs: Math.min(FALLBACK_MS, fbLeft), call, cachePrefix: "fb:", fallbackPass: true });
      if (fb.embeds.length) {
        embeds = fb.embeds;
        playable = embeds.filter(accepts);
        down = false;
        missing = null;
      } else if (fb.asked.length) {
        down = down && fb.down;
      }
    }
  }
  const lang = pickLanguage(playable, set.preferred);
  if (!lang) {
    if (down) throw kino2.error("unavailable", "every source failed", { userMessage: t("sourcesDown", kino2) });
    if (missing && title.kind === "tv" && !embeds.length) {
      const what = missing.seasonFound ? "episode" : "season";
      throw kino2.error("not_found", `no playable embed (0 listed): series found, ${what} missing`, { userMessage: missingMessage(kino2, title, missing) });
    }
    throw kino2.error("not_found", `no playable embed (${embeds.length} listed)`, { userMessage: t("notFound", kino2) });
  }
  const inLangAll = playable.filter((e) => e.lang === lang && offered(e.embedUrl || "") && offered(e.server || ""));
  const allScores = await scoresFromResolver(kino2, inLangAll.map((e) => e.embedUrl || e.server || ""));
  const keep2 = inLangAll.map((e, i) => offered("", allScores ? allScores[i] : null));
  const inLang = inLangAll.filter((_, i) => keep2[i]);
  const scores = allScores ? allScores.filter((_, i) => keep2[i]) : null;
  const pool = rank(inLang, { maxQuality: set.maxQuality, avoid: settings && settings.avoid, scores });
  const nameOf = (e) => (sourceOf(e) || {}).name || e.source;
  const failed = /* @__PURE__ */ new Set();
  let main = null;
  let tries = 0;
  for (const e of pool) {
    if (tries >= EXTRACT.tries || until - Date.now() < 1500) break;
    tries++;
    const s = await attempt(kino2, extract, e, sourceOf(e), until, [call]);
    if (!s) {
      failed.add(e);
      continue;
    }
    if (!main || lang === "sub" && !hasSubs(main.s) && hasSubs(s)) main = { e, s };
    if (lang !== "sub" || hasSubs(s)) break;
  }
  const rest = pool.filter((e) => !failed.has(e) && (!main || e !== main.e));
  if (!main) {
    const first = rest.shift();
    const s = first && until - Date.now() >= 1500 ? await attempt(kino2, extract, first, sourceOf(first), until, [call]) : null;
    if (s) {
      noteChoice(kino2, ref, { total: pool.length, order: set.preferred, chosen: label(kino2, first, nameOf(first)), rest: rest.map((e) => label(kino2, e, nameOf(e))) });
      return withCopies(kino2, toStream(kino2, s, first, nameOf(first)), rest, nameOf);
    }
    if (cached) {
      try {
        kino2.storage.remove(key);
      } catch (_) {
      }
    }
    if (!await resolverInstalled(kino2)) throw kino2.error("unavailable", "resolver missing", { userMessage: t("needResolver", kino2) });
    throw kino2.error("not_found", `no copy opened (${tries + (first ? 1 : 0)} tried)`, { userMessage: t("noPlayable", kino2) });
  }
  noteChoice(kino2, ref, { total: pool.length, order: set.preferred, chosen: label(kino2, main.e, nameOf(main.e)), rest: rest.map((e) => label(kino2, e, nameOf(e))) });
  return withCopies(kino2, toStream(kino2, main.s, main.e, nameOf(main.e)), rest, nameOf);
}
function noteChoice(kino2, ref, { total, order, chosen, rest }) {
  if (!ref) return;
  try {
    writeLast(kino2, ref, { at: Date.now(), total, order, chosen, alternatives: rest.slice(0, 5) });
  } catch (_) {
  }
}
function missingMessage(kino2, title, missing) {
  const names = title.titles || {};
  const name12 = (langOf(kino2) === "en" ? names.en || names.original || names.esMX : names.esMX || names.original || names.en) || "";
  const vars = { season: title.season, episode: title.episode, title: name12 };
  return tf(missing && missing.seasonFound ? "episodeMissing" : "seasonMissing", vars, kino2);
}
function withCopies(kino2, stream, rest, nameOf) {
  const alternatives = rest.map((e) => ({ label: label(kino2, e, nameOf(e)), ref: lazyRef(e) })).filter((a) => a.ref.length <= MAX_REF).slice(0, MAX_COPIES);
  return alternatives.length ? { ...stream, alternatives } : stream;
}

// src/catalog.js
var SITES = { lamovie: lamovie_exports, hackstore: hackstore_exports };
var LIST_TTL_MS = 10 * 60 * 1e3;
var MAX_PAGE = 500;
var memo = /* @__PURE__ */ new Map();
var PAGE_MS = 1e4;
var upTo = (cap, untilMs) => Math.min(cap, untilMs == null ? cap : untilMs - Date.now());
async function listing3(kino2, { site, kind, genre = null, page: page3 = 1, deadlineMs = PAGE_MS }) {
  const key = `${site}:${kind}:${genre || ""}:${page3}`;
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < LIST_TTL_MS) return hit.items;
  const source = SITES[site];
  const req = makeRequester(kino2, { budget: 3, deadline: Date.now() + deadlineMs });
  const items = genre ? await source.byGenre(genre, kind, page3, { req }) : await source.latest(kind, page3, { req });
  if (memo.size > 80) memo.clear();
  if (items.length) memo.set(key, { at: Date.now(), items });
  return items;
}
var genreName = (kino2, slug2) => has("g_" + slug2) ? t("g_" + slug2, kino2) : null;
function seriesTitle(kino2, slug2) {
  const g = genreName(kino2, slug2);
  return t("seriesGenre", kino2).replace("{g}", langOf(kino2) === "es" ? g.toLowerCase() : g);
}
function dress(kino2, raw) {
  const { genreSlugs = [], langs = [], ...item3 } = raw;
  const m = /^(lm|hs)-(\d+)$/.exec(item3.id || "");
  if (m && !(item3.ids && item3.ids.tmdb)) {
    let hit = null;
    try {
      hit = kino2.storage.get(`tmdb:${m[1]}:${m[2]}`);
    } catch (_) {
    }
    if (hit && /^\d+$/.test(hit)) item3.ids = { ...item3.ids || {}, tmdb: Number(hit) };
  }
  const genres = genreSlugs.map((g) => genreName(kino2, g)).filter(Boolean).slice(0, 5);
  if (genres.length) item3.genres = genres;
  const badges = langs.slice(0, item3.quality ? 2 : 3).map((l) => t(l, kino2));
  if (item3.quality) badges.push(has("badge_" + item3.quality) ? t("badge_" + item3.quality, kino2) : item3.quality);
  if (badges.length) item3.badges = badges;
  if (langs.includes("lat")) item3.lang = "es-419";
  else if (langs.includes("esp")) item3.lang = "es-ES";
  if (!item3.overview) delete item3.overview;
  return item3;
}
function parseBrowseRef(ref) {
  let m = /^latest:(lamovie|hackstore):(movie|tv)$/.exec(String(ref || ""));
  if (m) return { site: m[1], kind: m[2], genre: null };
  m = /^genre:([a-z0-9-]{1,40}):(movie|tv)(?::(lamovie|hackstore))?$/.exec(String(ref || ""));
  if (m && has("g_" + m[1])) return { site: m[3] || "lamovie", kind: m[2], genre: m[1] };
  return null;
}
var pageOf = (cursor) => {
  const n = Number.parseInt(cursor, 10);
  return n >= 1 && n <= MAX_PAGE ? n : 1;
};
function siteFor(settings, b) {
  if (sourceOn(settings, b.site)) return b.site;
  const other = b.site === "lamovie" ? "hackstore" : "lamovie";
  return b.genre && sourceOn(settings, other) ? other : null;
}
var dedup = (items) => {
  const seen = /* @__PURE__ */ new Set();
  return items.filter((i) => seen.has(i.id) ? false : (seen.add(i.id), true));
};
async function browsePage(kino2, settings, ref, cursor, { untilMs } = {}) {
  const b = parseBrowseRef(ref);
  if (!b) throw kino2.error("not_found", "unknown browse ref");
  const site = siteFor(settings, b);
  if (!site) return { items: [] };
  const page3 = pageOf(cursor);
  let raw;
  try {
    raw = await listing3(kino2, { ...b, site, page: page3, deadlineMs: upTo(PAGE_MS, untilMs) });
  } catch (e) {
    kino2.log("[latino]", "browse", site, e && e.code || "error");
    throw kino2.error("unavailable", `listing failed: ${site} page ${page3}`, { userMessage: t("sourcesDown", kino2) });
  }
  const items = dedup(raw.map((i) => dress(kino2, i)));
  return items.length && page3 < MAX_PAGE ? { items, next: String(page3 + 1) } : { items };
}
var fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
var PAGES_PER_CALL = 4;
var SCOPED_DEADLINE_MS = 5e3;
async function searchWithin(kino2, settings, within2, q, cursor, { untilMs } = {}) {
  const b = parseBrowseRef(within2);
  if (!b) return null;
  const words = fold(q).split(/[^a-z0-9ñ]+/).filter(Boolean);
  const site = siteFor(settings, b);
  if (!words.length || !site) return { items: [] };
  const start = pageOf(cursor);
  const pages = [];
  for (let p = start; p < start + PAGES_PER_CALL && p <= MAX_PAGE; p++) pages.push(p);
  const deadlineMs = upTo(SCOPED_DEADLINE_MS, untilMs);
  const got = await Promise.all(pages.map((page3) => listing3(kino2, { ...b, site, page: page3, deadlineMs }).catch(() => null)));
  if (got.every((l) => l === null)) return null;
  const lists = got.map((l) => l || []);
  const hits = lists.flat().filter((i) => {
    const text5 = fold(i.title + " " + (i.originalTitle || ""));
    return words.every((w) => text5.includes(w));
  });
  const items = dedup(hits.map((i) => dress(kino2, i)));
  const more = lists[lists.length - 1].length > 0 && start + PAGES_PER_CALL <= MAX_PAGE;
  return more ? { items, next: String(start + PAGES_PER_CALL) } : { items };
}
var SITE_SEARCH_MS = 4e3;
async function searchSites(kino2, settings, q, { untilMs } = {}) {
  if (!sourceOn(settings, "lamovie") || typeof q !== "string" || !q.trim()) return [];
  const ms = upTo(SITE_SEARCH_MS, untilMs);
  if (!(ms > 0)) return [];
  try {
    const req = makeRequester(kino2, { budget: 3, deadline: Date.now() + ms });
    const raw = await search(q.trim(), { req });
    return dedup(raw.map((i) => dress(kino2, i)));
  } catch (e) {
    kino2.log("[latino]", "search sites", e && e.code || "error");
    return [];
  }
}
var latestRow = (id12, site, kind, titleKey) => ({ id: id12, site, kind, titleKey, ref: `latest:${site}:${kind}`, genre: kind === "tv" ? "series" : "peliculas" });
var genreRow = (slug2, kind) => ({
  id: `g-${slug2}-${kind}`,
  site: "lamovie",
  kind,
  genreSlug: slug2,
  ref: `genre:${slug2}:${kind}`,
  genre: slug2 === "documental" ? "documentales" : kind === "tv" ? "series" : "peliculas"
});
var kidsRow = () => ({ ...genreRow("kids", "tv"), titleKey: "g_kids", genre: "infantil" });
var HOME_ROWS = [
  latestRow("lm-movies", "lamovie", "movie", "rowMovies"),
  latestRow("lm-series", "lamovie", "tv", "rowSeries"),
  latestRow("hs-latest", "hackstore", "movie", "rowHackstore"),
  genreRow("accion", "movie"),
  genreRow("comedia", "movie"),
  genreRow("animacion", "movie"),
  genreRow("drama", "tv"),
  genreRow("crimen", "tv"),
  genreRow("animacion", "tv"),
  kidsRow()
];
var TABS = {
  inicio: HOME_ROWS,
  peliculas: [
    latestRow("lm-movies", "lamovie", "movie", "rowMovies"),
    latestRow("hs-movies", "hackstore", "movie", "rowHackstore"),
    ...[
      "accion",
      "comedia",
      "drama",
      "terror",
      "suspense",
      "animacion",
      "aventura",
      "romance",
      "ciencia-ficcion",
      "fantasia",
      "familia",
      "misterio",
      "documental",
      "historia",
      "belica",
      "western"
    ].map((g) => genreRow(g, "movie"))
  ],
  series: [
    latestRow("lm-series", "lamovie", "tv", "rowSeries"),
    latestRow("hs-series", "hackstore", "tv", "rowHackstoreSeries"),
    ...[
      "drama",
      "comedia",
      "crimen",
      "animacion",
      "sci-fi-fantasy",
      "action-adventure",
      "suspense",
      "familia",
      "misterio",
      "reality",
      "war-politics"
    ].map((g) => genreRow(g, "tv"))
  ]
};
async function buildRows(kino2, settings, defs, { untilMs, stragglerMs = STRAGGLER_MS } = {}) {
  const deadlineMs = upTo(PAGE_MS, untilMs);
  const patience = makePatience(kino2, defs.length, stragglerMs);
  const rows3 = await Promise.all(defs.map((d) => {
    const row = buildRow(kino2, settings, d, deadlineMs).finally(patience.rowSettled);
    return withinRowTime(kino2, row, deadlineMs + ROW_GRACE_MS, d.id, patience.over);
  }));
  return rows3.filter(Boolean);
}
function makePatience(kino2, total, stragglerMs) {
  const quorum = Math.ceil(total * 2 / 3);
  const started = Date.now();
  let settled = 0;
  let resolve2;
  const over = new Promise((r) => {
    resolve2 = r;
  });
  const rowSettled = () => {
    if (++settled !== quorum || quorum >= total) return;
    const grace = Math.min(Math.max(stragglerMs, Date.now() - started), SLEEP_CHUNK_MS);
    const from = Date.now();
    kino2.sleep(grace).then(() => resolve2(Date.now() - from >= grace - 50), () => resolve2(false));
  };
  return { over, rowSettled };
}
var ROW_GRACE_MS = 600;
var STRAGGLER_MS = 3e3;
var SLEEP_CHUNK_MS = 4500;
async function sleepUpTo(kino2, ms) {
  let left = Math.max(ms, 0);
  while (left > 0) {
    const chunk = Math.min(left, SLEEP_CHUNK_MS);
    await kino2.sleep(chunk);
    left -= chunk;
  }
}
async function withinRowTime(kino2, row, ms, id12, over) {
  const late = Symbol("late");
  const giveUp = Symbol("giveUp");
  const started = Date.now();
  const contenders = [row, sleepUpTo(kino2, ms).then(() => late)];
  if (over) contenders.push(over.then((really) => really ? giveUp : new Promise(() => {
  })));
  const first = await Promise.race(contenders);
  if (first === late && Date.now() - started < ms - 50) return row;
  if (first === late || first === giveUp) {
    kino2.log("[latino]", "row", id12, first === late ? "skipped: its source did not answer in time" : "skipped: the other rows were in and it was still out");
    row.catch(() => {
    });
    return null;
  }
  return first;
}
async function buildRow(kino2, settings, d, deadlineMs) {
  {
    const site = siteFor(settings, { site: d.site, genre: d.genreSlug || null });
    if (!site) return null;
    try {
      const raw = await listing3(kino2, { site, kind: d.kind, genre: d.genreSlug || null, page: 1, deadlineMs });
      const items = dedup(raw.map((i) => dress(kino2, i))).slice(0, 60);
      if (!items.length) return null;
      const title = d.titleKey ? t(d.titleKey, kino2) : d.kind === "tv" ? seriesTitle(kino2, d.genreSlug) : genreName(kino2, d.genreSlug);
      const ref = d.genreSlug && site !== d.site ? `${d.ref}:${site}` : d.ref;
      return { id: d.id, title, ref, genre: d.genre, items };
    } catch (e) {
      kino2.log("[latino]", "row", d.id, e && e.code || "error");
      return null;
    }
  }
}
var clip = (s, n = 300) => s.length <= n ? s : s.slice(0, s.lastIndexOf(" ", n - 1) > 0 ? s.lastIndexOf(" ", n - 1) : n - 1).replace(/[\s,.;:]+$/, "") + "\u2026";
var tabs = (kino2) => [
  { id: "inicio", label: t("tabHome", kino2) },
  { id: "peliculas", label: t("tabMovies", kino2) },
  { id: "series", label: t("tabSeries", kino2) }
];
async function sectionPage(kino2, settings, tab, { untilMs } = {}) {
  const chosen = Object.prototype.hasOwnProperty.call(TABS, tab) ? tab : "inicio";
  const rows3 = await buildRows(kino2, settings, TABS[chosen], { untilMs });
  const out = { tabs: tabs(kino2), tab: chosen, rows: rows3 };
  if (chosen === "inicio") {
    const star = rows3.flatMap((r) => r.items).find((i) => i.backdrop && i.overview);
    if (star) out.hero = { title: star.title, text: clip(star.overview), image: star.backdrop };
  }
  return out;
}
var MOVIE_TILES = [
  "accion",
  "comedia",
  "drama",
  "terror",
  "suspense",
  "animacion",
  "ciencia-ficcion",
  "aventura",
  "crimen",
  "romance",
  "familia",
  "fantasia",
  "misterio",
  "documental",
  "historia",
  "belica",
  "musica",
  "western"
];
var SERIES_TILES = ["drama", "comedia", "crimen", "animacion", "sci-fi-fantasy", "action-adventure"];
var TILE_ART_SIZE = "w780";
var MOVIE_ART = {
  accion: "/gqrnQA6Xppdl8vIb2eJc58VC1tW.jpg",
  // Mad Max: Fury Road
  comedia: "/jK65srQczOKTpW62wPxwwKztGgE.jpg",
  // The Grand Budapest Hotel
  drama: "/pNjh59JSxChQktamG3LMp9ZoQzp.jpg",
  // The Shawshank Redemption
  terror: "/nHRUtBwFNnNN70vcQ7lAsjc2T6S.jpg",
  // A Quiet Place
  suspense: "/iWak7wT0j6ycCc8lKr4NBz9c7n5.jpg",
  // Gone Girl
  animacion: "/g7CHF8gTLGooTbP4GznIGwaqAGL.jpg",
  // Coco
  "ciencia-ficcion": "/xJHokMbljvjADYdit5fK5VQsXEG.jpg",
  // Interstellar
  aventura: "/zPACwR32amTNvzId9qyapCWXYDJ.jpg",
  // Raiders of the Lost Ark
  crimen: "/ejdD20cdHNFAYAN2DlqPToXKyzx.jpg",
  // The Godfather
  romance: "/zdXnJqBaGFVtLoPNuMeKfEYUViZ.jpg",
  // The Notebook
  familia: "/iJgNOTSBNrC90U2xyYq9ln0b35o.jpg",
  // Paddington 2
  fantasia: "/oiwc338EoBgS4sEI2ixAny4KQKg.jpg",
  // The Lord of the Rings: The Fellowship of the Ring
  misterio: "/4HWAQu28e2yaWrtupFPGFkdNU7V.jpg",
  // Knives Out
  documental: "/sW7VOrkHKYIeV9PaYc5IqGU2XK8.jpg",
  // My Octopus Teacher
  historia: "/m4MGxxEgAMqIX9x8MCg5pYeyYjU.jpg",
  // The King's Speech
  belica: "/bdD39MpSVhKjxarTxLSfX6baoMP.jpg",
  // Saving Private Ryan
  musica: "/dcvbs8z0GEXslC1kCT77x19XDeR.jpg",
  // Bohemian Rhapsody
  western: "/x4biAVdPVCghBlsVIzB6NmbghIz.jpg"
  // The Good, the Bad and the Ugly
};
var SERIES_ART = {
  drama: "/jP0Rhj9OTPDAwQlHQwOLFDdeE8t.jpg",
  // Grey's Anatomy
  comedia: "/l0qVZIpXtIo7km9u5Yqh0nKPOr5.jpg",
  // Friends
  crimen: "/xGexTKCJDkl12dTW4YCBDXWb1AD.jpg",
  // Money Heist
  animacion: "/qcSHGC5BfoqBoP99PzDIERYG5Qm.jpg",
  // The Simpsons
  "sci-fi-fantasy": "/9P4IIMYY3HifqeruZq0ZZ9g7YUi.jpg",
  // Stranger Things
  "action-adventure": "/yUOFocKDW7MCC5isx4FK8A68QFp.jpg"
  // Lost
};
var tileArt = (table, genre) => `https://image.tmdb.org/t/p/${TILE_ART_SIZE}${table[genre]}`;
function categoryTiles(kino2) {
  const movie = MOVIE_TILES.map((g) => ({ id: `${g}-movie`, title: genreName(kino2, g), ref: `genre:${g}:movie`, art: tileArt(MOVIE_ART, g) }));
  const tv = SERIES_TILES.map((g) => ({ id: `${g}-tv`, title: seriesTitle(kino2, g), ref: `genre:${g}:tv`, art: tileArt(SERIES_ART, g) }));
  return [...movie, ...tv].slice(0, 24);
}

// src/match.js
var SITE12 = { lm: lamovie_exports, hs: hackstore_exports };
var HIT_TTL_MS = 30 * 24 * 3600 * 1e3;
var MISS_TTL_MS = 24 * 3600 * 1e3;
var yearOf2 = (d) => typeof d === "string" && /^\d{4}/.test(d) ? Number(d.slice(0, 4)) : null;
var siteOf = (site) => SITE12[site.prefix];
function guessFromRef(site) {
  let slug2 = site.slug || "";
  let year2 = site.year;
  const y = /-(\d{4})$/.exec(slug2);
  if (y) {
    slug2 = slug2.slice(0, -5);
    year2 = year2 || Number(y[1]);
  }
  return { title: slug2.replace(/-/g, " ").trim(), year: year2 || null };
}
async function sitePostResult(kino2, site, { untilMs } = {}) {
  const source = siteOf(site);
  if (!source || typeof source.post !== "function") return { post: null, failed: false };
  try {
    const req = makeRequester(kino2, { budget: 2, deadline: Math.min(Date.now() + 8e3, untilMs ?? Infinity) });
    return { post: await source.post(site, { req }), failed: false };
  } catch (e) {
    kino2.log("[latino]", "post", site.prefix, e && e.code || "error");
    return { post: null, failed: true };
  }
}
var sitePost = async (kino2, site, options3) => (await sitePostResult(kino2, site, options3)).post;
function pick3(results3, names, year2) {
  const wanted = new Set(names.map(slugify).filter(Boolean));
  const near = (r) => {
    const y = yearOf2(r.release_date || r.first_air_date);
    return !year2 || !y || Math.abs(y - year2) <= 1;
  };
  const namesOf = (r) => [r.title, r.name, r.original_title, r.original_name].map(slugify).filter(Boolean);
  const list12 = (results3 || []).filter((r) => r && Number.isInteger(r.id) && near(r));
  const exact = [...new Set(list12.filter((r) => namesOf(r).some((n) => wanted.has(n))).map((r) => r.id))];
  if (exact.length > 1 && !year2) return null;
  if (exact.length) return exact[0];
  const close = (n, w) => {
    const [short, long] = n.length <= w.length ? [n, w] : [w, n];
    return short.length >= 4 && short.length >= 0.6 * long.length && long.startsWith(short);
  };
  const prefix = list12.find((r) => namesOf(r).some((n) => [...wanted].some((w) => close(n, w))));
  return prefix && year2 ? prefix.id : null;
}
async function searchTmdb(kino2, kind, names, year2, untilMs) {
  const tried = /* @__PURE__ */ new Set();
  for (const q of names) {
    const key = slugify(q);
    if (!key || tried.has(key)) continue;
    tried.add(key);
    const r = await tmdb(kino2, `/search/${kind === "tv" ? "tv" : "movie"}`, { query: q, language: "es-MX" }, { untilMs });
    const id12 = pick3(r && r.results, names, year2);
    if (id12) return id12;
  }
  return null;
}
var mapKey = (site) => `tmdb:${site.prefix}:${site.postId}`;
async function tmdbIdFor(kino2, site, { post: post3, postFailed = false, untilMs } = {}) {
  const key = mapKey(site);
  let cached = null;
  try {
    cached = kino2.storage.get(key);
  } catch (_) {
  }
  if (cached === "none") return null;
  if (cached && /^\d+$/.test(cached)) return Number(cached);
  const remember = (v, ttlMs) => {
    try {
      kino2.storage.set(key, String(v), { ttlMs });
    } catch (_) {
    }
  };
  try {
    const guess = guessFromRef(site);
    let id12 = guess.title ? await searchTmdb(kino2, site.kind, [guess.title], guess.year, untilMs) : null;
    let failed = false;
    if (!id12) {
      const r = post3 !== void 0 ? { post: post3, failed: postFailed } : await sitePostResult(kino2, site, { untilMs });
      failed = r.failed;
      if (r.post) id12 = await searchTmdb(kino2, site.kind, [r.post.title, r.post.originalTitle].filter(Boolean), Number(r.post.year) || guess.year, untilMs);
    }
    if (id12 || !failed) remember(id12 || "none", id12 ? HIT_TTL_MS : MISS_TTL_MS);
    return id12;
  } catch (e) {
    kino2.log("[latino]", "tmdb match", e && e.code || "error");
    return null;
  }
}
function siteContext(site, post3, { season = null, episode = null } = {}) {
  const guess = guessFromRef(site);
  const title = post3 && post3.title || guess.title;
  const original = post3 && post3.originalTitle || title;
  const tv = site.kind === "tv";
  return {
    kind: tv ? "tv" : "movie",
    tmdbId: `${site.prefix}${site.postId}`,
    imdbId: null,
    year: post3 && Number(post3.year) || guess.year || null,
    lastYear: null,
    titles: { esMX: title, esES: title, en: original, original },
    season: tv ? season : null,
    episode: tv ? episode : null
  };
}

// src/availability.js
var TTL_MS = 12 * 3600 * 1e3;
var CHECK_MS = 8e3;
var MIN_MS = 2500;
var MAX_PROBED = 10;
var MAX_TITLE = 200;
var AT_ONCE3 = 3;
var CHECKED = [lamovie_exports, seriesflix_exports, embed69_exports];
var isOn2 = (enabled, id12) => (enabled || {})[id12] !== false;
var cacheKeyOf = (tmdbId, ids, prefix = "avail:") => `${prefix}${tmdbId}:${ids.join(",")}`;
function readCache2(kino2, key) {
  try {
    const c = JSON.parse(kino2.storage.get(key) || "null");
    return c && c.v === 1 && Array.isArray(c.missing) && c.missing.every(Number.isInteger) ? c.missing : null;
  } catch (_) {
    return null;
  }
}
function writeCache2(kino2, key, missing) {
  try {
    kino2.storage.set(key, JSON.stringify({ v: 1, missing }), { ttlMs: TTL_MS });
  } catch (_) {
  }
}
function watched(kino2, deadline, budget) {
  const req = makeRequester(kino2, { budget, deadline });
  const out = async (url, opts) => {
    const r = await req(url, opts);
    if (r.status === 429 || r.status >= 500) out.failed = true;
    return r;
  };
  out.failed = false;
  out.exhausted = req.exhausted;
  return out;
}
async function guarded(kino2, id12, fn, req, failedWhen = () => true) {
  try {
    const v = await fn();
    return req.failed && failedWhen(v) ? null : v;
  } catch (e) {
    kino2.log("[latino]", "availability", id12, e && e.code || "error");
    return null;
  }
}
async function missingSeasons(kino2, title, seasons, { enabled, untilMs, cachePrefix = "avail:" }) {
  const numbers = [...new Set(seasons)].filter((n) => Number.isInteger(n) && n >= 1).sort((a, b) => a - b);
  const on = CHECKED.filter((s) => isOn2(enabled, s.id) && !(s === embed69_exports && !title.imdbId));
  if (!numbers.length || !on.length) return [];
  const key = cacheKeyOf(title.tmdbId, on.map((s) => s.id), cachePrefix);
  const cached = readCache2(kino2, key);
  if (cached) return cached.filter((n) => numbers.includes(n));
  const deadline = Math.min(Date.now() + CHECK_MS, (untilMs ?? Infinity) - 300);
  if (deadline - Date.now() < MIN_MS) return [];
  const r = await within(kino2, check(kino2, title, numbers, on, deadline), Math.max(0, deadline + 200 - Date.now()), null);
  const v = r.v;
  if (!v || r.e) return [];
  if (v.complete) writeCache2(kino2, key, v.missing);
  return v.missing;
}
async function check(kino2, title, numbers, on, deadline) {
  const has2 = /* @__PURE__ */ new Set();
  let found = false;
  let complete = true;
  if (on.includes(lamovie_exports)) {
    const req = watched(kino2, deadline, 10);
    const r = await guarded(kino2, "lamovie", () => seasonList(title, { req }), req);
    if (!r) return null;
    if (r.found) {
      found = true;
      for (const n of r.seasons) has2.add(n);
    }
  }
  const rest = numbers.filter((n) => !has2.has(n));
  const probed = rest.slice(0, MAX_PROBED);
  if (rest.length > probed.length) complete = false;
  const answers = [];
  const jobs = [];
  if (probed.length && on.includes(seriesflix_exports)) {
    const req = watched(kino2, deadline, 4 + probed.length);
    jobs.push(guarded(kino2, "seriesflix", () => seasonCheck(title, probed, { req }), req, (r) => !r || !r.found).then((r) => {
      if (r && r.found) found = true;
      answers.push(!r ? null : r.found ? r.has : Object.fromEntries(probed.map((n) => [n, false])));
    }));
  }
  if (probed.length && on.includes(embed69_exports)) {
    const req = watched(kino2, deadline, probed.length);
    jobs.push(guarded(kino2, "embed69", async () => {
      const out = {};
      for (let i = 0; i < probed.length; i += AT_ONCE3) {
        await Promise.all(probed.slice(i, i + AT_ONCE3).map(async (n) => {
          out[n] = await hasEpisode(title, n, 1, { kino: kino2, req });
        }));
      }
      return out;
    }, req, () => false).then((r) => {
      if (r && Object.values(r).some((x) => x === true)) found = true;
      answers.push(r);
    }));
  }
  await Promise.all(jobs);
  if (!found) return null;
  const missing = [];
  for (const n of probed) {
    const said = answers.map((a) => a ? a[n] : null);
    if (said.some((x) => x === true)) continue;
    if (said.every((x) => x === false)) missing.push(n);
    else complete = false;
  }
  return { missing, complete };
}
function markTitle(title, kino2) {
  const words = t("notInSpanish", kino2);
  const base = String(title || "").trim();
  if (!base) return words.charAt(0).toUpperCase() + words.slice(1);
  const tail = ` (${words})`;
  return (base.length + tail.length > MAX_TITLE ? base.slice(0, MAX_TITLE - tail.length - 1).trimEnd() + "\u2026" : base) + tail;
}
function markEpisodes(kino2, out, missing) {
  if (!missing.length) return out;
  const gone = new Set(missing);
  return { ...out, episodes: out.episodes.map((e) => gone.has(e.season) ? { ...e, title: markTitle(e.title, kino2) } : e) };
}

// src/std/model.js
var MAX_SLIDES = 5;
var MAX_RAILS = 8;
var MAX_RAIL_ITEMS = 20;
var MAX_SLIDE_TEXT = 160;
var HTTPS = /^https:\/\//;
function cardOf(item3) {
  const out = { id: item3.id, ref: item3.ref, title: item3.title, kind: item3.kind };
  if (item3.poster && HTTPS.test(item3.poster)) out.poster = item3.poster;
  if (item3.backdrop && HTTPS.test(item3.backdrop)) out.backdrop = item3.backdrop;
  if (item3.badges) out.badges = item3.badges;
  if (item3.rating !== void 0) out.rating = item3.rating;
  if (item3.year !== void 0) out.year = item3.year;
  if (item3.ids && item3.ids.tmdb) out.ids = { tmdb: item3.ids.tmdb };
  if (item3.lang) out.lang = item3.lang;
  if (item3.adult === true) out.adult = true;
  return out;
}
var slidesOf = (rows3) => pickSlides(rows3, (item3) => item3.backdrop);
var posterSlidesOf = (rows3) => pickSlides(rows3, (item3) => item3.poster);
function slideText(overview, item3 = {}) {
  const text5 = typeof overview === "string" ? overview.trim() : "";
  if (text5 === "") return [item3.year, item3.rating ? "\u2605 " + item3.rating : null].filter(Boolean).join(" \xB7 ");
  return text5.length <= MAX_SLIDE_TEXT ? text5 : `${text5.slice(0, MAX_SLIDE_TEXT - 1).trimEnd()}\u2026`;
}
function pickSlides(rows3, pictureOf) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const row of rows3) {
    for (const item3 of row.items || []) {
      if (out.length >= MAX_SLIDES) return out;
      const image = pictureOf(item3);
      if (item3.adult === true || seen.has(item3.id) || !image || !HTTPS.test(image)) continue;
      seen.add(item3.id);
      out.push({ id: item3.id, ref: item3.ref, kind: item3.kind, title: item3.title, image, text: slideText(item3.overview, item3) });
    }
  }
  return out;
}
var uniform = (items) => items.every((i) => i.backdrop) ? items : items.map(({ backdrop, ...rest }) => rest);
function railsOf(rows3) {
  return rows3.filter((r) => !r.hidden && r.items && r.items.length > 0).slice(0, MAX_RAILS).map((r) => ({
    id: r.id,
    title: r.title,
    ...r.titleEn ? { titleEn: r.titleEn } : {},
    ...r.ref ? { ref: r.ref } : {},
    items: uniform(r.items.slice(0, MAX_RAIL_ITEMS).map(cardOf))
  }));
}
function tabOf(page3) {
  const rows3 = page3 && Array.isArray(page3.rows) ? page3.rows : [];
  const rails = railsOf(rows3);
  if (rails.length === 0) return null;
  return { slides: slidesOf(rows3), posterSlides: posterSlidesOf(rows3), rails };
}
function playedKey(ref) {
  const m = /^(?:m|s|e):(\d{1,10})(?::|$)/.exec(String(ref || ""));
  return m ? `t:${m[1]}` : String(ref || "");
}
function recentOf(keys, tabs2) {
  if (keys.length === 0) return [];
  const byKey = /* @__PURE__ */ new Map();
  for (const data of tabs2) {
    for (const rail2 of data.rails) {
      for (const card of rail2.items) {
        const ks = [card.ref];
        if (card.ids && card.ids.tmdb) ks.push(`t:${card.ids.tmdb}`);
        for (const k of ks) if (!byKey.has(k)) byKey.set(k, card);
      }
    }
  }
  const out = [];
  const used = /* @__PURE__ */ new Set();
  for (const key of keys) {
    const card = byKey.get(key);
    if (card && !used.has(card.id)) {
      used.add(card.id);
      out.push(card);
    }
  }
  return out;
}

// src/std/strings.js
var WORDS2 = {
  watch: ["Ver", "Watch"],
  info: ["M\xE1s informaci\xF3n", "More info"],
  recent: ["Continuar viendo", "Continue watching"],
  search: ["Buscar", "Search"],
  searchHint: ["Buscar en {name}", "Search {name}"],
  failed: ["No se pudo cargar esta secci\xF3n. Revisa tu conexi\xF3n e int\xE9ntalo de nuevo.", "This section could not be loaded. Check your connection and try again."],
  retry: ["Reintentar", "Retry"],
  empty: ["A\xFAn no hay nada aqu\xED.", "Nothing here yet."],
  back: ["Atr\xE1s", "Back"],
  close: ["Cerrar", "Close"],
  settings: ["Ajustes", "Settings"],
  resultsTitle: ["Resultados: {q}", "Results: {q}"],
  resultsIn: ["En {name}", "In {name}"],
  resultsSearching: ["Buscando en {name}\u2026", "Searching {name}\u2026"],
  resultsFailed: ["{name} no respondi\xF3 esta vez.", "{name} did not answer this time."],
  noResults: ["No encontramos nada con esas palabras en tus plugins.", "Nothing in your plugins matched those words."],
  supportTv: ["Si te gusta mi trabajo, escan\xE9alo y ap\xF3yame", "If you like my work, scan it and support me"],
  support: ["Si te gusta mi trabajo, ap\xF3yame", "If you like my work, support me"],
  gateTitle: ["Necesitas el motor de reproducci\xF3n", "You need the playback engine"],
  gateText: [
    "{name} reproduce a trav\xE9s de Kino Resolver (gratis). Inst\xE1lalo una vez y sirve para este y para otros plugins de sitios.",
    "{name} plays through Kino Resolver (free). Install it once and it works here and in other site plugins."
  ],
  gateInstall: ["Instalar Kino Resolver", "Install Kino Resolver"]
};
var fill = (s, vars) => s.replace(/\{(\w+)\}/g, (m, k) => vars && vars[k] != null ? String(vars[k]) : m);
function twin(key, field = "text", vars) {
  const [es, en] = WORDS2[key];
  const pick4 = (i) => vars && Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, Array.isArray(v) ? v[i] : v]));
  return { [field]: fill(es, pick4(0)), [field + "En"]: fill(en, pick4(1)) };
}
var STRING_KEYS = Object.keys(WORDS2);

// src/std/view.js
var SUPPORT_URL = "https://ko-fi.com/xuperplugins";
var RESOLVER_REPO2 = "xuper-plugin/kino-plugin-kino-resolver";
var POLL_MS = 1500;
function brand(cfg) {
  return {
    type: "Row",
    key: "brand",
    gap: 12,
    crossAxisAlignment: "center",
    children: [
      ...cfg.logo ? [{ type: "Image", key: "logo", url: cfg.logo, aspect: cfg.logoAspect || "1:1", fit: "contain", h: 32, alt: cfg.name, altEn: cfg.nameEn || cfg.name }] : [],
      // std 1.11.1: one line, never wrapped under the bar's buttons; `nameStyle` (Kino's text styles, per size class) for a
      // long name or a bar with more buttons.
      { type: "Text", key: "name", style: cfg.nameStyle || "h4", maxLines: 1, text: cfg.name, textEn: cfg.nameEn || cfg.name }
    ]
  };
}
var tabBar = (tabs2, active) => ({
  type: "TabBar",
  key: "tabs",
  divider: false,
  value: active,
  onChanged: "tab",
  tabs: tabs2.map((t2) => ({ value: t2.id, label: t2.label, labelEn: t2.labelEn || t2.label }))
});
var iconButton = (key, icon, word, onPressed) => ({ type: "IconButton", key, icon, ...twin(word, "labelText"), ...twin(word, "tooltip"), onPressed });
var searchOpenOps = (tabsInBar) => [
  { hide: "close" },
  { hide: "brand" },
  { hide: "searchButton" },
  { hide: "settingsButton" },
  ...tabsInBar ? [{ hide: "tabs" }] : [],
  { show: "closeSearch" },
  { show: "q" },
  { focus: "q" }
];
var searchClosedOps = (tabsInBar) => [
  { hide: "closeSearch" },
  { hide: "q" },
  { clear: "q" },
  { show: "close" },
  { show: "brand" },
  { show: "searchButton" },
  { show: "settingsButton" },
  ...tabsInBar ? [{ show: "tabs" }] : []
];
var leaveButton = (cfg) => cfg.backArrow ? iconButton("close", "arrow_back", "back", { go: { close: true } }) : iconButton("close", "close", "close", { go: { close: true } });
function supportNode(device) {
  if (device === "tv") return { type: "QrImage", key: "donate", value: SUPPORT_URL, size: "large", ...twin("supportTv", "labelText") };
  return { type: "ElevatedButton", key: "donate", icon: "heart", ...twin("support", "labelText"), onPressed: { go: { url: { href: SUPPORT_URL } } } };
}
var bar = ({ leading, title, actions = [] }) => ({ type: "AppBar", mergeWithKinoBar: true, dense: true, divider: false, leading, title, actions });
var railSkeleton = (n) => ({
  type: "Column",
  key: "skel" + n,
  gap: 8,
  children: [
    { type: "Skeleton", shape: "line", width: 120 },
    { type: "Row", gap: 12, sizes: ["compact"], children: [1, 2, 3].map((i) => ({ type: "Skeleton", shape: "card", key: `sk${n}c${i}`, flex: 1 })) },
    { type: "Row", gap: 12, sizes: ["medium", "expanded"], children: [1, 2, 3, 4, 5, 6].map((i) => ({ type: "Skeleton", shape: "card", key: `sk${n}w${i}`, flex: 1 })) }
  ]
});
var heroSkeleton = () => ({ type: "Skeleton", key: "heroSkeleton", shape: "block", height: { compact: 200, expanded: 320 } });
var titleOf = (s) => ({ ref: s.ref, kind: s.kind, id: s.id, title: s.title });
var withHeaders = (headers) => headers ? { headers } : {};
var slideNode = (s, headers) => ({
  type: "heroCard",
  key: "slide-" + s.id,
  h: { compact: 200, expanded: 240 },
  ...s.logo ? { logo: s.logo } : {},
  title: s.title,
  text: s.text,
  image: s.image,
  ...withHeaders(headers),
  buttons: [
    { type: "ElevatedButton", key: "watch-" + s.id, ...twin("watch", "labelText"), icon: "play", onPressed: { go: { play: titleOf(s) } } },
    { type: "TextButton", key: "info-" + s.id, ...twin("info", "labelText"), onPressed: { go: { title: titleOf(s) } } }
  ]
});
var hero = (slides, headers) => slides.length === 1 ? slideNode(slides[0], headers) : {
  type: "PageView",
  key: "hero" + slides.length,
  autoPlayMs: 6e3,
  children: slides.map((s) => slideNode(s, headers))
};
var rail = (r, key, words, headers) => ({
  type: "titleRail",
  key,
  ...words || { title: r.title, titleEn: r.titleEn || r.title },
  ...r.ref ? { ref: r.ref } : {},
  items: r.items,
  ...withHeaders(headers)
});
function browseView(cfg, { tab, data, recent, pending, failed, searching = false, device = "phone", own = null, ownActions = [], ownNodes = [], ownTop = [] }) {
  const tv = device === "tv";
  const tabs2 = own ? [cfg.tabs[0]] : cfg.tabs;
  const active = tabs2.some((t2) => t2.id === tab) ? tab : tabs2[0].id;
  const withTabs = tabs2.length > 1;
  const body = [];
  const ownBlocks = own && !Array.isArray(own) && Array.isArray(own.blocks) ? own.blocks : null;
  if (ownBlocks) {
  } else if (own) {
    body.push(...own);
  } else if (data) {
    const h = cfg.imageHeaders;
    if (data.slides.length > 0) body.push(hero(data.slides, h));
    if (recent.length > 0) body.push(rail({ items: recent }, "recent", twin("recent", "title"), h));
    for (const r of data.rails) body.push(rail(r, "rail-" + String(r.id).replace(/[^A-Za-z0-9_-]/g, "_"), null, h));
    if (data.rails.length === 0) body.push({ type: "Text", key: "empty", ...twin("empty"), color: "muted" });
  } else if (failed) {
    body.push({ type: "MaterialBanner", key: "loadFailed", role: "error", ...twin("failed"), action: { ...twin("retry", "label"), onTap: "retry" } });
  } else {
    body.push(heroSkeleton(), railSkeleton(1), railSkeleton(2), railSkeleton(3));
  }
  const isBanner = (n) => !!n && (n.type === "heroCard" || n.key === "heroSkeleton" || n.type === "PageView" && String(n.key).startsWith("hero"));
  const banner = body.length > 0 && isBanner(body[0]) ? body.shift() : null;
  const tabsInBar = tv && withTabs;
  const appBar = bar({
    leading: leaveButton(cfg),
    title: { type: "Row", key: "titleRow", gap: tabsInBar ? 24 : 8, crossAxisAlignment: "center", children: [
      { ...iconButton("closeSearch", "arrow_back", "back", { ui: searchClosedOps(tabsInBar), event: "searchClosed" }), hidden: true },
      brand(cfg),
      ...tabsInBar ? [tabBar(tabs2, active)] : [],
      {
        type: "TextField",
        key: "q",
        hidden: true,
        flex: 1,
        kind: "search",
        maxLength: 200,
        ...twin("searchHint", "hintText", { name: [cfg.name, cfg.nameEn || cfg.name] }),
        onSubmitted: "search",
        trailingIcon: "search",
        ...twin("search", "trailingLabel"),
        onTrailingTap: "search"
      }
    ] },
    actions: [
      // barSearch: false (std 1.7.0): the plugin draws its own search field in its page instead of the bar's icon.
      ...cfg.barSearch ? [iconButton("searchButton", "search", "search", { ui: searchOpenOps(tabsInBar), event: "searchOpened" })] : [],
      // std 1.9.0: the page's own bar buttons (page.actions), before the settings gear.
      ...Array.isArray(ownActions) ? ownActions : [],
      iconButton("settingsButton", "settings", "settings", "openSettings")
    ]
  });
  return {
    type: "Scaffold",
    ...searching ? { onBack: { ui: searchClosedOps(tabsInBar), event: "searchClosed" } } : {},
    appBar,
    body: { type: "Column", key: "page", children: [
      ...withTabs && !tv ? [{ type: "Column", key: "tabsRow", padding: { compact: 0, expanded: 24 }, children: [tabBar(tabs2, active)] }] : [],
      { type: "SingleChildScrollView", key: "browse-" + active, flex: 1, children: ownBlocks ? ownBlocks.filter((b) => b && Array.isArray(b.nodes) && b.nodes.length).flatMap((b, i) => b.edge ? b.nodes : [{ type: "Column", key: "block-" + i, padding: { compact: 12, expanded: 24 }, gap: 16, crossAxisAlignment: "stretch", children: b.nodes }]) : [...banner ? [banner] : [], { type: "Column", padding: { compact: 12, expanded: 24 }, gap: 16, children: [...Array.isArray(ownTop) ? ownTop : [], ...body] }] },
      // std 1.11.0: the plugin's own nodes (extras.nodes): pop-ups declared in the tree, drawn only once opened.
      ...Array.isArray(ownNodes) ? ownNodes : []
    ] },
    ...pending ? { every: { ms: POLL_MS, event: "tick" } } : {}
  };
}
function resultsView(cfg, { q, order, names, pending, found, device = "phone" }) {
  const body = [];
  let shown = 0;
  order.forEach((repo, i) => {
    const name12 = [names[repo] || repo, names[repo] || repo];
    if (pending.includes(repo)) {
      body.push({ type: "Column", key: "wait-" + i, gap: 8, children: [{ type: "Text", key: "waitText-" + i, color: "muted", ...twin("resultsSearching", "text", { name: name12 }) }, railSkeleton(i)] });
      return;
    }
    const r = found.get(repo);
    if (!r || !r.ok) {
      body.push({ type: "Text", key: "failed-" + i, color: "muted", ...twin("resultsFailed", "text", { name: name12 }) });
      return;
    }
    if (!r.items.length) return;
    shown++;
    body.push(rail({ items: r.items }, "found-" + i, twin("resultsIn", "title", { name: name12 }), cfg.imageHeaders));
  });
  if (!pending.length && shown === 0 && order.some((r) => {
    const x = found.get(r);
    return x && x.ok;
  })) body.unshift({ type: "Text", key: "noResults", ...twin("noResults") });
  return {
    type: "Scaffold",
    appBar: bar({ leading: iconButton("back", "arrow_back", "back", "back"), title: { type: "Text", key: "resultsTitle", style: "h4", ...twin("resultsTitle", "text", { q }) } }),
    body: { type: "SingleChildScrollView", key: "results-page", children: [{ type: "Column", padding: { compact: 12, expanded: 24 }, gap: 16, children: body }] },
    ...pending.length ? { every: { ms: 1500, event: "tick" } } : {}
  };
}
function settingsView(cfg, device = "phone") {
  return {
    type: "Scaffold",
    appBar: bar({ leading: iconButton("back", "arrow_back", "back", "back"), title: brand(cfg) }),
    body: { type: "SingleChildScrollView", key: "settings-page", children: [{ type: "Column", padding: { compact: 12, expanded: 24 }, gap: 16, children: [
      ...cfg.hasSettings ? [{ type: "settings", key: "form" }, { type: "Divider", key: "supportDivider" }] : [],
      supportNode(device)
    ] }] }
  };
}
function gateView(cfg, device = "phone") {
  const name12 = [cfg.name, cfg.nameEn || cfg.name];
  return {
    type: "Scaffold",
    appBar: bar({ leading: leaveButton(cfg), title: brand(cfg) }),
    body: { type: "Column", key: "gate", mainAxisAlignment: "center", crossAxisAlignment: "center", padding: 24, gap: 16, children: [
      { type: "Text", key: "gateTitle", style: "h3", ...twin("gateTitle") },
      { type: "Text", key: "gateText", style: "p", ...twin("gateText", "text", { name: name12 }) },
      { type: "ElevatedButton", key: "installResolver", ...twin("gateInstall", "labelText"), onPressed: { go: { installPlugin: { repo: RESOLVER_REPO2 } } } },
      supportNode(device)
    ] }
  };
}

// src/std/metaCache.js
var KEY2 = "meta3";
var MAX = 160;
var CONCURRENCY = 3;
var OVERVIEW_MAX = 160;
var HTTPS2 = /^https:\/\//;
function makeMetaCache({ kino: kino2, titleOf: titleOf2 = (c) => c.title, typeOf = (c) => c.kind === "series" ? "series" : "movie", tmdbPictures = false, clock = { now: () => Date.now() } }) {
  const usable = () => {
    try {
      return typeof kino2.meta === "function" && kino2.meta.byTitle === true;
    } catch (_) {
      return false;
    }
  };
  let book = null;
  function read() {
    if (book) return book;
    try {
      const o = JSON.parse(kino2.storage.get(KEY2) || "null");
      book = o && typeof o === "object" && !Array.isArray(o) ? o : {};
    } catch (_) {
      book = {};
    }
    return book;
  }
  function write() {
    try {
      const ids = Object.keys(book);
      if (ids.length > MAX) for (const id12 of ids.slice(0, ids.length - MAX)) delete book[id12];
      kino2.storage.set(KEY2, JSON.stringify(book));
    } catch (_) {
    }
  }
  function known(id12) {
    const e = read()[id12];
    if (!e) return {};
    return {
      ...e.t > 0 ? { tmdb: e.t } : {},
      ...e.l && HTTPS2.test(e.l) ? { logo: e.l } : {},
      ...e.p && HTTPS2.test(e.p) ? { poster: e.p } : {},
      ...e.b && HTTPS2.test(e.b) ? { backdrop: e.b } : {},
      ...typeof e.o === "string" && e.o ? { overview: e.o } : {}
    };
  }
  const asked = (id12) => Object.hasOwn(read(), id12);
  function dress2(cards) {
    return cards.map((c) => {
      const k = known(c.id);
      const poster = tmdbPictures && k.poster ? k.poster : null;
      if (!k.tmdb && !poster) return c;
      return { ...c, ...k.tmdb && !(c.ids && c.ids.tmdb) ? { ids: { ...c.ids || {}, tmdb: k.tmdb } } : {}, ...poster ? { poster } : {} };
    });
  }
  async function fill3(cards, budgetMs) {
    if (!usable()) return 0;
    const b = read();
    const end = clock.now() + budgetMs;
    let count = 0;
    let stop = false;
    const seen = /* @__PURE__ */ new Set();
    const todo = cards.filter((c) => {
      if (!c || typeof c.id !== "string" || seen.has(c.id) || Object.hasOwn(b, c.id) || c.ids && c.ids.tmdb && c.noLogo) return false;
      seen.add(c.id);
      return true;
    });
    let next = 0;
    const str = (v, max) => typeof v === "string" ? v.slice(0, max) : "";
    const worker = async () => {
      while (!stop && next < todo.length && clock.now() < end) {
        const c = todo[next++];
        const year2 = c.year !== void 0 ? { year: c.year } : {};
        try {
          const a = await kino2.meta({ type: typeOf(c), title: titleOf2(c), ...year2 });
          b[c.id] = {
            t: a && a.ids && Number.isInteger(a.ids.tmdb) ? a.ids.tmdb : 0,
            l: str(a && a.logo, 2048),
            p: str(a && a.poster, 2048),
            b: str(a && a.backdrop, 2048),
            o: str(a && a.overview, OVERVIEW_MAX)
          };
          count++;
        } catch (e) {
          if (e && e.code === "rate_limited") stop = true;
        }
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    if (count > 0) write();
    return count;
  }
  return { known, asked, dress: dress2, fill: fill3, usable, tmdbPictures };
}

// src/std/telegram.js
var CONFIG_URL = "https://raw.githubusercontent.com/xuper-plugin/kino-assets/main/config.json";
var TG_URL = "https://t.me/Kinoapptv";
var IMG_TV = "https://raw.githubusercontent.com/xuper-plugin/kino-assets/main/telegram/welcome-tv.jpg";
var IMG_PHONE = "https://raw.githubusercontent.com/xuper-plugin/kino-assets/main/telegram/welcome-phone.jpg";
var KEY3 = "tgSeen";
var CFG_KEY = "tgConfig";
var CFG_TTL_MS = 5 * 60 * 1e3;
var CFG_TIMEOUT_MS = 8e3;
var CFG_RETRY_MS = 60 * 1e3;
var host = (k) => k || globalThis.kino;
var isHttps = (s) => typeof s === "string" && s.length <= 2048 && /^https:\/\/[^\s/]+\.[^\s/]+\/\S*$/.test(s);
var isTgUrl = (s) => isHttps(s) && (s.startsWith("https://t.me/") || s.startsWith("https://telegram.me/"));
function tgParse(t2) {
  if (!t2 || typeof t2 !== "object" || Array.isArray(t2)) return null;
  if (!isTgUrl(t2.url) || !isHttps(t2.imageTv) || !isHttps(t2.imagePhone)) return null;
  if (!Number.isInteger(t2.welcomeVersion) || t2.welcomeVersion < 1) return null;
  const exclude = t2.exclude === void 0 ? [] : t2.exclude;
  if (!Array.isArray(exclude) || !exclude.every((x) => typeof x === "string")) return null;
  return {
    enabled: t2.enabled === true,
    welcome: t2.welcome === true,
    button: t2.button === true,
    welcomeVersion: t2.welcomeVersion,
    url: t2.url,
    imageTv: t2.imageTv,
    imagePhone: t2.imagePhone,
    exclude
  };
}
var readCache3 = (k) => {
  try {
    const o = JSON.parse(host(k).storage.get(CFG_KEY) || "null");
    return o && typeof o === "object" && Number.isFinite(o.at) ? o : null;
  } catch (_) {
    return null;
  }
};
async function tgLoad(k) {
  const now = Date.now();
  const kept = readCache3(k);
  if (kept && kept.cfg && now - kept.at >= 0 && now - kept.at < CFG_TTL_MS) return tgParse(kept.cfg);
  if (kept && Number.isFinite(kept.failAt) && now - kept.failAt >= 0 && now - kept.failAt < CFG_RETRY_MS) return kept.cfg ? tgParse(kept.cfg) : null;
  try {
    const r = await host(k).fetch(CONFIG_URL, { timeoutMs: CFG_TIMEOUT_MS });
    if (!r || !r.ok) throw new Error("config " + (r && r.status));
    let o = null;
    try {
      o = JSON.parse(await r.text());
    } catch (_) {
      o = null;
    }
    const cfg = tgParse(o && o.telegram);
    try {
      host(k).storage.set(CFG_KEY, JSON.stringify({ at: now, cfg }));
    } catch (_) {
    }
    return cfg;
  } catch (_) {
    const cfg = kept && kept.cfg ? tgParse(kept.cfg) : null;
    try {
      host(k).storage.set(CFG_KEY, JSON.stringify({ at: kept && kept.cfg ? kept.at : 0, cfg, failAt: now }));
    } catch (_2) {
    }
    return cfg;
  }
}
function tgShouldWelcome(cfg, k) {
  if (!cfg) return false;
  try {
    const o = JSON.parse(host(k).storage.get(KEY3) || "null");
    const v = o && Number.isInteger(o.v) ? o.v : o ? 0 : -1;
    return v < cfg.welcomeVersion;
  } catch (_) {
    return false;
  }
}
function tgMarkWelcomed(v, k) {
  try {
    host(k).storage.set(KEY3, JSON.stringify({ at: Date.now(), v }));
  } catch (_) {
  }
}
function tgPlainHome(ev) {
  const r = ev && ev.route;
  return !r || (r.name == null || r.name === "main") && !(r.args && typeof r.args === "object" && Object.keys(r.args).length);
}
async function tgOpen(answer, ev, { id: id12, allowWelcome = true, kino: k } = {}) {
  const base = answer && typeof answer === "object" ? answer : {};
  let tg = null;
  try {
    const cfg = typeof id12 === "string" && id12 ? await tgLoad(k) : null;
    if (cfg && cfg.enabled && !cfg.exclude.includes(id12)) {
      const welcome = !!allowWelcome && cfg.welcome && tgShouldWelcome(cfg, k);
      const tv = !!ev && ev.device === "tv";
      tg = { fab: cfg.button, welcome, url: cfg.url, img: tv ? cfg.imageTv : cfg.imagePhone };
    }
  } catch (_) {
    tg = null;
  }
  return { ...base, state: { ...base.state || {}, tg } };
}
var tgOf = (ctx) => {
  const t2 = ctx && ctx.state && ctx.state.tg;
  return t2 && typeof t2 === "object" && isTgUrl(t2.url) && isHttps(t2.img) ? t2 : null;
};
var LINK_TITLE = { es: "Vas a salir al grupo de Telegram oficial de Kino", en: "You will go to Kino's official Telegram group" };
var goUrl = (url, lang) => ({ go: { url: { href: url, title: lang === "en" ? LINK_TITLE.en : LINK_TITLE.es } } });
var JOIN = { event: "tgJoin", arg: "join" };
var CLOSE = { event: "tgJoin", arg: "close" };
function tgWelcomeView(ctx) {
  const tv = !!ctx && ctx.device === "tv";
  const t2 = tgOf(ctx);
  const image = {
    type: "Image",
    key: "tgWelcomeImage",
    url: t2 ? t2.img : tv ? IMG_TV : IMG_PHONE,
    aspect: tv ? "16:9" : "3:4",
    fit: "contain",
    alt: "\xDAnete a Kino en Telegram",
    altEn: "Join Kino on Telegram"
  };
  const picture = tv ? { ...image, maxWidth: 560 } : { type: "Card", key: "tgWelcomeCard", flush: true, maxWidth: 400, onTap: JOIN, children: [image] };
  const close = {
    type: tv ? "ElevatedButton" : "Button",
    ...tv ? {} : { variant: "secondary" },
    key: "tgClose",
    icon: "arrow_forward",
    labelText: "Continuar",
    labelTextEn: "Continue",
    onPressed: CLOSE,
    ...tv ? { autofocus: true } : {}
  };
  const corner = {
    type: "IconButton",
    key: "tgCloseX",
    icon: "close",
    labelText: "Cerrar",
    labelTextEn: "Close",
    onPressed: CLOSE,
    positioned: { top: 8, right: 8 }
  };
  const framed = { type: "Stack", key: "tgWelcomeFrame", children: [picture, corner] };
  const buttons = tv ? [close] : [{ type: "ElevatedButton", key: "tgJoinButton", icon: "send", labelText: "Unirme", labelTextEn: "Join", onPressed: JOIN }, close];
  return { type: "SingleChildScrollView", key: "tgWelcome", flex: 1, children: [{
    type: "Column",
    key: "tgWelcomeColumn",
    padding: { compact: 16, expanded: 24 },
    gap: 16,
    crossAxisAlignment: "center",
    children: [
      framed,
      { type: "Row", key: "tgWelcomeButtons", gap: 12, mainAxisAlignment: "center", children: buttons }
    ]
  }] };
}
function tgFab(ctx) {
  const t2 = tgOf(ctx);
  return { type: "FloatingActionButton", key: "tgFab", icon: "send", labelText: "Telegram", labelTextEn: "Telegram", onPressed: goUrl(t2 ? t2.url : TG_URL, ctx && ctx.lang) };
}
function tgHandle(event, k) {
  const name12 = event && (event.name != null ? event.name : event.event);
  if (name12 !== "tgJoin") return null;
  const t2 = tgOf(event);
  if (!t2) return null;
  const closing = event.arg === "close";
  if (!closing && !t2.welcome) return goUrl(t2.url, event.lang);
  const kept = readCache3(k);
  const cfg = kept && tgParse(kept.cfg);
  if (cfg) tgMarkWelcomed(cfg.welcomeVersion, k);
  const state = { state: { tg: { ...t2, welcome: false } } };
  return closing ? state : { ...goUrl(t2.url, event.lang), ...state };
}
function tgDecorate(tree, ctx) {
  const t2 = tgOf(ctx);
  if (!t2 || !t2.fab && !t2.welcome || !tree || typeof tree !== "object") return tree;
  if (t2.welcome) {
    return {
      type: "Scaffold",
      ...tree.type === "Scaffold" && tree.appBar ? { appBar: tree.appBar } : {},
      ...tree.every ? { every: tree.every } : {},
      ...tree.lifecycle ? { lifecycle: tree.lifecycle } : {},
      body: tgWelcomeView(ctx)
    };
  }
  if (tree.type !== "Scaffold") {
    if (Array.isArray(tree.children) && tree.children.some((n) => n && n.type === "FloatingActionButton")) return tree;
    const { every, lifecycle, layout, ...inner } = tree;
    return tgDecorate({ type: "Scaffold", ...every ? { every } : {}, ...lifecycle ? { lifecycle } : {}, ...layout ? { layout } : {}, body: inner }, ctx);
  }
  return tree.floatingActionButton ? tree : { ...tree, floatingActionButton: tgFab(ctx) };
}

// src/std/index.js
var TAB_KEY = "browseTab";
var SNAP_PREFIX = "browse1:";
var SNAP_TTL_MS = 7 * 24 * 3600 * 1e3;
var SNAP_MAX = 20 * 1024;
var SNAPS_TOTAL = 96 * 1024;
var RECENT_KEY = "recent1";
var RECENT_MAX = 12;
var Q_MAX = 200;
var META_TICK_MS = 3e3;
var META_TICK_CARDS = 24;
var INFLIGHT_KEY = "std:inflight";
var INFLIGHT_STALE_MS = 18e3;
var MAX_META_TICKS = 10;
var DEFAULT_TABS = [{ id: "inicio", label: "Inicio", labelEn: "Home" }];
var SNAPSHOT_VERSION = 1;
var SNAPSHOT_MAX_AGE_MS = 24 * 60 * 60 * 1e3;
var SNAPSHOT_TIMEOUT_MS = 8e3;
var snapshotUrl = (repo, tab) => "https://raw.githubusercontent.com/" + repo + "/main/home/" + encodeURIComponent(tab) + ".json";
function snapshotRows(text5, tab, now = Date.now()) {
  let o;
  try {
    o = JSON.parse(String(text5));
  } catch (_) {
    return null;
  }
  if (!o || o.v !== SNAPSHOT_VERSION || o.tab !== tab || !Array.isArray(o.rows) || o.rows.length === 0) return null;
  const at = Number(o.at);
  if (!Number.isFinite(at) || now - at > SNAPSHOT_MAX_AGE_MS || at - now > 60 * 60 * 1e3) return null;
  return o.rows;
}
var lastSource = null;
function makeStandardScreen({ kino: kino2, name: name12, nameEn, nameStyle = null, logo = null, logoAspect = "1:1", needsResolver, hasSettings, tabs: tabs2, loadTab, homeKey = null, titleOf: titleOf2, typeOf, tmdbPictures = false, imageHeaders = null, searchHere = null, page: page3 = null, extras = null, barSearch = true, backArrow = true, snapshot = null, pluginId = null }) {
  const cfg = { name: name12, nameEn, nameStyle, logo, logoAspect, imageHeaders, hasSettings: !!hasSettings, barSearch: barSearch !== false, backArrow: backArrow !== false, tabs: Array.isArray(tabs2) && tabs2.length > 0 ? tabs2 : DEFAULT_TABS };
  const TAB_IDS = cfg.tabs.map((t2) => t2.id);
  lastSource = { tabs: cfg.tabs, loadTab, titleOf: titleOf2, typeOf };
  async function fromSnapshot2(tab) {
    if (typeof snapshot !== "string" || !/^[\w.-]+\/[\w.-]+$/.test(snapshot)) return null;
    try {
      const r = await kino2.fetch(snapshotUrl(snapshot, tab), { timeoutMs: SNAPSHOT_TIMEOUT_MS });
      if (!r || !r.ok) return null;
      const rows3 = snapshotRows(await r.text(), tab);
      return rows3 ? { rows: rows3 } : null;
    } catch (_) {
      return null;
    }
  }
  const meta = makeMetaCache({ kino: kino2, titleOf: titleOf2, typeOf, tmdbPictures });
  function slidesFromMeta(rails) {
    const out = [];
    for (const r of rails) {
      for (const c of r.items) {
        if (out.length >= MAX_SLIDES) return out;
        const k = meta.known(c.id);
        if (!k.backdrop || c.adult === true || out.some((x) => x.id === c.id)) continue;
        out.push({ id: c.id, ref: c.ref, kind: c.kind, title: c.title, image: k.backdrop, text: slideText(k.overview, c), ...k.logo ? { logo: k.logo } : {} });
      }
    }
    return out;
  }
  const enrich = (data) => {
    if (!data) return data;
    const own = data.slides.map((s) => {
      const k = meta.known(s.id);
      const image = tmdbPictures && k.backdrop ? k.backdrop : null;
      return k.logo || image ? { ...s, ...k.logo ? { logo: k.logo } : {}, ...image ? { image } : {} } : s;
    });
    const learned = own.length > 0 ? [] : slidesFromMeta(data.rails);
    return {
      // The site's own backdrops, else TMDB's, else the posters: every plugin has a hero.
      slides: own.length > 0 ? own : learned.length > 0 ? learned : data.posterSlides || [],
      rails: data.rails.map((r) => ({ ...r, items: meta.dress(r.items) }))
    };
  };
  const metaTicks = /* @__PURE__ */ new Map();
  const found = /* @__PURE__ */ new Map();
  const SOURCES_PER_TICK = 3;
  const asFound = (a, index) => ({
    ok: !!(a && a.ok),
    items: a && a.ok && Array.isArray(a.items) ? a.items.filter((x) => x && x.id && x.ref && x.title).slice(0, 40).map((x) => ({ ...x, id: ("p" + index + "~" + x.id).slice(0, 128), origin: a.repo })) : []
  });
  const memo3 = /* @__PURE__ */ new Map();
  const log = (...a) => {
    try {
      kino2.log("[std]", ...a);
    } catch (_) {
    }
  };
  const get = (k) => {
    try {
      return kino2.storage.get(k);
    } catch (_) {
      return null;
    }
  };
  const set = (k, v, opts) => {
    try {
      kino2.storage.set(k, v, opts);
    } catch (_) {
    }
  };
  function readSnap(tab) {
    try {
      const o = JSON.parse(get(SNAP_PREFIX + tab) || "null");
      return o && Date.now() - o.at < SNAP_TTL_MS && o.data && Array.isArray(o.data.rails) ? o.data : null;
    } catch (_) {
      return null;
    }
  }
  const snapMax = Math.min(SNAP_MAX, Math.floor(SNAPS_TOTAL / TAB_IDS.length));
  function writeSnap(tab, data) {
    for (let per = 10; per >= 3; per -= 2) {
      const slim2 = { slides: data.slides, posterSlides: data.posterSlides || [], rails: data.rails.map((r) => ({ ...r, items: r.items.slice(0, per) })) };
      const text5 = JSON.stringify({ at: Date.now(), data: slim2 });
      if (text5.length <= snapMax) {
        set(SNAP_PREFIX + tab, text5, { ttlMs: SNAP_TTL_MS });
        return;
      }
    }
  }
  function homeSeed(tab) {
    if (!homeKey || tab !== TAB_IDS[0]) return null;
    try {
      const o = JSON.parse(get(homeKey) || "null");
      return o && Array.isArray(o.rows) && o.rows.length ? tabOf({ rows: o.rows }) : null;
    } catch (_) {
      return null;
    }
  }
  const stored = () => {
    const t2 = get(TAB_KEY);
    return TAB_IDS.includes(t2) ? t2 : null;
  };
  function dataOf(tab) {
    if (memo3.has(tab)) return memo3.get(tab).data;
    const snap2 = readSnap(tab) || homeSeed(tab);
    if (snap2) {
      memo3.set(tab, { data: snap2, whole: false });
      return snap2;
    }
    return null;
  }
  const readKeys = () => {
    try {
      const a = JSON.parse(get(RECENT_KEY) || "[]");
      return Array.isArray(a) ? a.filter((k) => typeof k === "string") : [];
    } catch (_) {
      return [];
    }
  };
  function notePlayed(ref) {
    try {
      const key = playedKey(ref);
      if (key === "" || key.startsWith("x|")) return;
      const keys = readKeys();
      if (keys[0] === key) return;
      set(RECENT_KEY, JSON.stringify([key, ...keys.filter((k) => k !== key)].slice(0, RECENT_MAX)));
    } catch (_) {
    }
  }
  const tabFromArgs = (route) => {
    const a = route && route.args && typeof route.args === "object" ? route.args : {};
    return TAB_IDS.includes(a.tab) ? a.tab : null;
  };
  function needed(tab) {
    return memo3.get(tab) && memo3.get(tab).whole ? [] : [tab];
  }
  function screen2(ctx) {
    const c = ctx || {};
    const device = c.device || "phone";
    if (needsResolver && !(c.installed && c.installed[RESOLVER_REPO2])) return gateView(cfg, device);
    if (c.route && c.route.name === "settings") return settingsView(cfg, device);
    if (searchHere && c.route && c.route.name === "results") {
      const st0 = c.state && typeof c.state === "object" ? c.state : {};
      return resultsView(cfg, {
        q: String(st0.rq || ""),
        order: Array.isArray(st0.rorder) ? st0.rorder : [],
        names: st0.rnames || {},
        pending: Array.isArray(st0.rpending) ? st0.rpending : [],
        found,
        device
      });
    }
    const st = c.state && typeof c.state === "object" ? c.state : {};
    const tab = TAB_IDS.includes(st.tab) ? st.tab : tabFromArgs(c.route) ?? stored() ?? TAB_IDS[0];
    const data = enrich(dataOf(tab));
    const loaded = TAB_IDS.map((t2) => memo3.get(t2)).filter(Boolean).map((m) => m.data);
    const pending = Array.isArray(st.pending) && st.pending.length > 0;
    const searching = st.searching === true;
    if (page3) {
      const tree = browseView(cfg, {
        tab: TAB_IDS[0],
        data: null,
        recent: [],
        pending: false,
        failed: false,
        searching,
        device,
        own: page3.view({ ...c, state: st }) || [],
        ownActions: page3.actions ? page3.actions({ ...c, state: st }) || [] : []
      });
      const every = page3.every ? page3.every({ ...c, state: st }) : null;
      return tgDecorate(every ? { ...tree, every } : tree, c);
    }
    const x = { ...c, state: st };
    return tgDecorate(browseView(cfg, {
      tab,
      data,
      recent: meta.dress(recentOf(readKeys(), loaded)),
      pending,
      failed: !!(st.failed && st.failed[tab]),
      searching,
      device,
      ownActions: extras && extras.actions ? extras.actions(x) || [] : [],
      ownNodes: extras && extras.nodes ? extras.nodes(x) || [] : [],
      ownTop: extras && extras.top ? extras.top(x) || [] : []
    }), c);
  }
  function cutShort() {
    try {
      const o = JSON.parse(get(INFLIGHT_KEY) || "null");
      if (!o || typeof o.tab !== "string") return null;
      if (Date.now() - Number(o.at) < INFLIGHT_STALE_MS) return null;
      kino2.storage.remove(INFLIGHT_KEY);
      return o.tab;
    } catch (_) {
      return null;
    }
  }
  async function load(tab) {
    set(INFLIGHT_KEY, JSON.stringify({ tab, at: Date.now() }));
    let page4;
    try {
      page4 = await fromSnapshot2(tab) || await loadTab(tab);
    } finally {
      try {
        kino2.storage.remove(INFLIGHT_KEY);
      } catch (_) {
      }
    }
    const data = tabOf(page4);
    if (data) {
      memo3.set(tab, { data, whole: true });
      writeSnap(tab, data);
    }
    return data !== null;
  }
  const events = {
    // std 1.12.0: the owner's Telegram switch (state.tg: the home's floating button) and its welcome, once per device, only on a
    // plain opening of the home, never under the resolver gate.
    async open(ev) {
      const gated = needsResolver && !(ev.installed && ev.installed[RESOLVER_REPO2]);
      return tgOpen(await events.openHome(ev), ev, { id: pluginId, kino: kino2, allowWelcome: tgPlainHome(ev) && !gated });
    },
    async openHome(ev) {
      if (page3) {
        let patch = {};
        try {
          patch = (page3.open ? await page3.open(ev) : {}) || {};
        } catch (e) {
          log("page open", e && e.code || "error");
        }
        return { state: { ...patch, tab: TAB_IDS[0], pending: [], failed: null } };
      }
      return events.openTabs(ev);
    },
    openTabs({ route, state, device }) {
      const tab = tabFromArgs(route) ?? (TAB_IDS.includes(state.tab) ? state.tab : stored() ?? TAB_IDS[0]);
      for (const t2 of TAB_IDS) dataOf(t2);
      return { state: { tab, pending: needed(tab), failed: null } };
    },
    tab({ value, arg, state }) {
      const tab = TAB_IDS.includes(value) ? value : TAB_IDS.includes(arg) ? arg : null;
      if (!tab) return null;
      set(TAB_KEY, tab);
      dataOf(tab);
      const failed = { ...state.failed || {} };
      delete failed[tab];
      const pending = [tab, ...Array.isArray(state.pending) ? state.pending.filter((t2) => t2 !== tab) : []];
      return { state: { tab, pending: memo3.get(tab) && memo3.get(tab).whole ? pending.slice(1) : pending, failed } };
    },
    retry({ state }) {
      const tab = TAB_IDS.includes(state.tab) ? state.tab : TAB_IDS[0];
      const queued = Array.isArray(state.pending) ? state.pending.filter((t2) => t2 !== tab) : [];
      return { state: { failed: null, pending: [tab, ...queued] } };
    },
    async tick({ state, route }) {
      if (searchHere && route && route.name === "results") {
        const rp = Array.isArray(state.rpending) ? state.rpending : [];
        if (rp.length === 0) return null;
        const batch = rp.slice(0, SOURCES_PER_TICK);
        const order = Array.isArray(state.rorder) ? state.rorder : [];
        let answers = [];
        try {
          answers = await searchHere.searchIn(String(state.rq || ""), batch);
        } catch (e) {
          log("results", (e && e.code || "error") + " " + String(e && e.message || "").slice(0, 200));
        }
        for (const repo of batch) {
          const a = (Array.isArray(answers) ? answers : []).find((x) => x && x.repo === repo);
          found.set(repo, asFound(a, order.indexOf(repo)));
        }
        return { state: { rpending: rp.slice(SOURCES_PER_TICK) } };
      }
      const pending = Array.isArray(state.pending) ? state.pending : [];
      if (pending.length === 0) return null;
      const [next, ...rest] = pending;
      const failed = { ...state.failed || {} };
      if (next.startsWith("meta:")) {
        const tab = next.slice(5);
        const m = memo3.get(tab);
        if (!m) return { state: { pending: rest } };
        const ask = (x) => ({ id: x.id, title: x.title, kind: x.kind, ...x.year !== void 0 ? { year: x.year } : {} });
        const noOwnSlides = m.data.slides.length === 0;
        const cards = [...m.data.slides.map(ask), ...m.data.rails.flatMap((r) => r.items.slice(0, noOwnSlides ? MAX_SLIDES * 3 : 6).map(ask))].filter((c) => !meta.asked(c.id)).slice(0, META_TICK_CARDS);
        const count = await meta.fill(cards, META_TICK_MS);
        const ticks = (metaTicks.get(tab) || 0) + 1;
        metaTicks.set(tab, ticks);
        const again = noOwnSlides && count > 0 && ticks < MAX_META_TICKS && slidesFromMeta(m.data.rails).length < MAX_SLIDES && cards.some((c) => !meta.asked(c.id));
        return { state: { pending: again ? [next, ...rest] : rest } };
      }
      if (cutShort() === next) {
        log("tab", next, "cut short by Kino last time");
        failed[next] = true;
        return { state: { pending: rest, failed } };
      }
      try {
        const ok = await load(next);
        if (!ok) failed[next] = true;
        else delete failed[next];
        if (ok && meta.usable()) rest.unshift("meta:" + next);
      } catch (e) {
        log("tab", e && e.code || "error");
        failed[next] = true;
      }
      return { state: { pending: rest, failed } };
    },
    // The words go to Kino's own search, with this plugin as the source; the bar is put back as it was, locally.
    // The search button's own event (after its local ops): while searching, the tree declares onBack, so Back closes the box.
    searchOpened() {
      return { state: { searching: true } };
    },
    // The box was closed (its arrow, or Back through onBack, already ran the local ops): the flag and the ops go, so the next
    // tree declares no onBack and draws the bar's defaults.
    searchClosed() {
      return { state: { searching: false, ui: null } };
    },
    async search({ value, state, device }) {
      const typed = value && typeof value === "object" ? value.q : value;
      const raw = typed != null && String(typed).trim() !== "" ? typed : state.inputs && state.inputs.q;
      const q = String(raw == null ? "" : raw).trim().slice(0, Q_MAX);
      if (!q) return null;
      const closed = searchClosedOps(device === "tv" && TAB_IDS.length > 1);
      if (searchHere) {
        let sources = [];
        try {
          sources = await searchHere.sources() || [];
        } catch (e) {
          log("sources", e && e.code || "error");
        }
        const order = sources.map((x) => x.repo).filter((r) => typeof r === "string");
        found.clear();
        return { route: { push: "results" }, ui: closed, state: {
          searching: false,
          ui: null,
          rq: q,
          rorder: order,
          rnames: Object.fromEntries(sources.map((x) => [x.repo, String(x.name || x.repo)])),
          rpending: order
        } };
      }
      return { go: { search: { q } }, ui: closed, state: { searching: false, ui: null } };
    },
    openSettings() {
      return { route: { push: "settings" }, state: { fromBrowse: true } };
    },
    back({ state, route }) {
      if (route && route.name === "settings" && !state.fromBrowse) return { close: true };
      return { route: { pop: true }, state: { fromBrowse: false } };
    }
  };
  async function screenEvent2(ev) {
    const e = ev || {};
    const name13 = e.name != null ? e.name : e.event;
    if (name13 === "tgJoin") return tgHandle(e, kino2);
    const ownEvents = page3 && page3.events ? page3.events : extras && extras.events ? extras.events : null;
    const own = ownEvents && typeof name13 === "string" && Object.hasOwn(ownEvents, name13) && !Object.hasOwn(events, name13) ? ownEvents[name13] : null;
    if (own) return await own({ ...e, state: e.state || {} }) ?? null;
    const handler = typeof name13 === "string" && name13 !== "openTabs" && name13 !== "openHome" && Object.hasOwn(events, name13) ? events[name13] : null;
    return handler ? await handler({ ...e, state: e.state || {} }) ?? null : null;
  }
  return { screen: screen2, screenEvent: screenEvent2, notePlayed };
}

// src/logo.js
var LOGO = "data:image/png;base64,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";
var LOGO_ASPECT = "1:1";

// src/ui/caps.js
var dp = (v) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, 400) : 0;
};
function caps(ctx) {
  const c = ctx && typeof ctx === "object" ? ctx : {};
  const list12 = Array.isArray(c.caps) ? c.caps : [];
  const i = c.insets && typeof c.insets === "object" ? c.insets : {};
  return {
    immersive: list12.includes("immersive"),
    focusDetails: list12.includes("focusDetails"),
    searchHere: list12.includes("searchHere"),
    focusLogo: list12.includes("focusLogo"),
    steadyTimers: list12.includes("steadyTimers"),
    insets: { top: dp(i.top), bottom: dp(i.bottom), left: dp(i.left), right: dp(i.right) }
  };
}

// src/ui/art.js
var SCRIM_DOWN = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAABAAAAABACAMAAACz1PXOAAAAilBMVEULChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChAHP+/HAAAALnRSTlMABgwRFx0jKC40OkBFS1FXXWJobnR5f4WLkZacoqits7m/xcrQ1tzi5+3z+f7/wVStEAAAAN5JREFUeNrt1As2QgEABcDbo4SE/EL+Esr+t9c2nHNnFjEJ0GsE1MoA1MoBUCuHQK2MgVqZALVyBNTKFKiVY6BWToBaOQVqZQbUyhlQK3OgVs6BWrkAauUSqJUFUCtXQK1cA7VyA9TKLVArd0CtLIFauQdq5QGolUegVlZArTwBtfIM1MoLUCuvQK28AbXyDtTKB1Arn0CtrIFa+QJqZQPUyjdQKz9ArfwCtbIFamUH1MofUGsIUEsAIABAAIAAAAEAAgAEAAgAEAAgAEAAgAAAAQACAAQACAAQAPCP7AGUwi0VwR7qHwAAAABJRU5ErkJggg==";
var SCRIM_TOP = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAABAAAAABACAMAAACz1PXOAAAAwFBMVEULChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChB35UxOAAAAQHRSTlMABQsQFhsgJisxNjtBRkxRVlxhZ2xxd3yCh4ySl5qcnqGjpaepq62vsbO1t7m7vb/BxMbIyszO0NLU1tja3N7g3FmP2QAAAOpJREFUeNrtwYNhAAAAA7DOtm3b3v7/aoc0Sf6AWvkFauUHqJVvoFa+gFr5BGrlA6iVd6BW3oBaeQVq5QWolWegVp6AWnkEauUBqJV7oFbugFq5BWrlBqiVa6BWroBauQRq5QKolXOgVs6AWjkFauUEqJVjoFaOgFo5BGrlAKiVfaBW9oBa2QVqZQeolW2gVraAWtkEamUDqJV1oFbWgFpZBWplBaiVZaBWloBaWQRqZQGolXmgVuaAWpkFamUGqJVpoFamgFqZBGplAqiVcaBWxoBaGQVqZQSolWGgVoaAWhkEamUAqBWg1z/c3oHSGYPitgAAAABJRU5ErkJggg==";
var SCRIM_RIGHT = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAAEACAMAAAA0mIA0AAAAilBMVEULChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChALChAHP+/HAAAALnRSTlMAAQwXISw3QkxXYm13go2Yoq24w83Y2tzd3+Hi5OXn6ers7e/x8vT19/n6/P3/IHZCjAAAAIZJREFUeNrtzFkCgVAAAMCnSLZQ2Sn77v7XcwCfPps5wITP+/V83G/Xy/l0POzrarfdrFfLxXxWFvl0Ms5Gw0G/l3aTTjuOWuFXFP4kEAgEAoFAIBAIBAKBQCAQCAQCgUAgEAgEAoFAIBAIBAKBQCAQCAQCgUAgEAgEAoFAIBAIBAKBoOnBF57SBgp9IujEAAAAAElFTkSuQmCC";
var NUMBERS = [
  ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHoAAADGBAMAAADvf4nZAAAAG1BMVEUAAABuZpBuZpBuZpBuZpBVT3A9OFAkITALChApzJBKAAAACXRSTlMAQIC///////8trPVxAAACc0lEQVR42u3aa1LCMBAH8D48AIM9AKMcwAcHEFnAA1ThADh6AHwcQCXHdpoWaNMm2X+q44yz+cxvNs1uOg3ZKOozkug3x3BCNLsaBNl4THrMRiG6wkQ06oNpBk8+odq4RfWkUPP7xzxk7qeFeVBKqdccDh4XeKX0+MrR4BkRLVQ1vohoii7Z+16rDRGB2VoesA4+gkLPj6F18CmUrXUNq09g1dMidB2rHf/B4yL0c0OrnGgQkK1qbLnLpgvFCK0+iC5CsnVYtpuAQjlmfMoNvVKBup0tRLcKBdGnHdli685ssXVmCc3S3dni6s5C4erWtoa0JVs8bSkUnu7a1nxtzRZHWwuFpe3ZYmh7oXB097Zm6sSRLb8e2wvFrxNXtrw6c2XLqyee0E4d+0I7depecI/OXGXm1WPfxJ3aWaQ+HXsf26MX4TrxLppLp0R3AbrfyeIv9Y+sWpfe9cr3CqpU8wtrydcTc5fs8iW0x9bGhyWgT4wH3xGiE2OLbiAdtQ8SiB43Pjk2oE7rv38hUOtPltVx3qDODme/V8J1XB5aH6pDK6j1kx8PzKhuHNaHsC7nXv7PkMC6/idFgK79QRKkHS+b//VGFi1atGjRokWLFi1atGjRokWLFi1atGjRokX/J20b7QvST+C+pH0Zz+1A06N1vbrldr9F5VVds41ggzQstq5Xid31V16vLo1rohmQSmPZtlCPaWw0y+TIoukHXzTyRUhrbtoInkOPXU79cLe7JaRWqqnvub7ZxXqKdXfU/Empt0cCG2uj5v0oHLrqCtuPS3zz92iF3jc0axzUQz4sL3evQt8xw/Prs8GvvL56vhW/AZveFvYaNvu/AAAAAElFTkSuQmCC", "122:198"],
  ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHoAAADGBAMAAADvf4nZAAAAG1BMVEUAAABuZpBuZpBuZpBuZpBVT3A9OFAkITALChApzJBKAAAACXRSTlMAQIC///////8trPVxAAAEc0lEQVR42u1aa3LiMAwmYQ+QQg6QbnMASnOALjHQA4S2B0gLB6AdDkAex97Jw8QPyZFDO9PZjf4m31j6JEuWrcnkGnEn3yPO7wfGGIuXt541dlZDW1na4Z2QyWKDn0VMlfiWCr5jkNzTwJ3Wu91ul9jB+crP+7KW4vONDm/Bz6eykyIlwuf1b+t9KctnY0DQE3r1T5tTqUpRw2Oz42pXbUpAGvjKBPZRMDf+vkdvBMxX94x6r0tUcqPu0+rrAUeXmYF3p1r6pTRJii8+NxktmB6gS5/M6Fr3GPPWtuyTSvcFQvipF53Dlk9JSzeLB9CuXp8I6GrxP1CYvZQlcXGIsxMJnQO8RTSrK0k03qY9Mar63NM4I4LLQlOdMfZKRZdHRXWXzBnnzZMZ35R0UVSPbBRXVXesFG9Yl/y1tgDXrAeiv7Y26CpaH0WzD1boTDC8MtsKXPksFsyGy8f7ju32mM+4x38x9gQt0FQ+cNenncdD0Ns5r/prgJNzlyIiyNt5d+YAVu9oc0Bvp8KRZQN63EBa1pyU2lPbAUoRHk5awk9ZM3jxlEebD5CWdQcFF1z8yEkPgY9ivQLrW8ZjNdQpl5N2yMA/VtxhgF5C9nCBvFXwWAXQiVwvQkB17jIdnSu1asrABTwYfVbzPcB6iqKlzd+q/qRTE8CcJ2qRBcLx3Dpc83ehVUlX3wocrcVarh8PdI/zcJmqOfGs13c9HvP2J02tVC/Q+l7gaLUWFMBpVN+HhRCqT7JFMXAmwtC+rHoKH2u2CFreBdC5pPplg6Ar1bvMl0CHcMeA9oX9n0LnMQBdilm1bWWa9iGwQjf9CHt+f8NaFxAdC3WwE88S3TQVhobR0Su8GBXzC3iFdEuYvyX4Emt4jOimZceadD3Oc9Wxzo1naBJfe9Dmjv4wHB2huYVyB6LnNQu0IacSxMfzOc3sV6z8UxTXSnBiasVVf6E1tP8WzVS/KZzhZ4degTrUjBpqYK92pgYL2KulxGBxwV6N6jCwvy2oDgO7eirlcH97JlIO97dHGmkwZ/q5yIIzMmnwTUhGIw25E0hpkYbcCTCS2QhnOc1s5B7lSDMbuT1KSN5GOMsZaYsgnKWkrIRwVjBSkCOcZSR/OThnq6s4W4yc/T+ceSNn/x5nm5/F2fnHcxaNnI2cjZyNnOmcwW9KI2cjZyNnBs4AUQeMDJyBckvljPUOGBk4wyQgcYZJ3MvZOyw7WXeX2T1/y0M2vu07cA1fmDnreQCP7WcduHxcaA/tRgYuiz8OGRmQLy5cy5EB+dJkOkDx7p7Kh9/OCYMDC+QhlyDtpWY0xOzL3X1kO3AgvVlYzll8Dbp9qxnmsAZ97YzotZpfw9pAj7X+DodFS3v97g/ZoPUWfWwer7bDdkkAv20Tk4s3YKBIeSyOhqh+eSz2iVNzcGF37fN5Xdi9blrQLr18CC+fU2R4B5VPsQY377h7qu3Fm/zoOmf2EigDtVay0oZ5LUQe73WvAU8mro3yK/3wObt7oMny5ovm46/LqX8B2uy51b0NBmsAAAAASUVORK5CYII=", "122:198"],
  ["data:image/png;base64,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", "122:198"],
  ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHoAAADGBAMAAADvf4nZAAAAG1BMVEUAAABuZpBuZpBuZpBuZpBVT3A9OFAkITALChApzJBKAAAACXRSTlMAQIC///////8trPVxAAAD50lEQVR42u2aW1bbQAyGkzgLSNssIBQvgIsXQIgCLMBcFhAoCzA0CyjOLLvHNo4vkUa/xvSlJ/PUh35n5h/9UoRHo9GQNRn98zU+TYhWJ4HnS6hc17MBMNHKjo/3MNG1mZ5Ta51Zz11S64fnNOTscQH9cs65t+JfS5vqAnl1rsZXZtWP7nNlVuUJ0U0Nu11qu/ZJc+56cwM9JVo3sNsR0cJ047ct2m2IrnC6e3DnPizCC9lt2OWWmE3bN14uy7XFRE9dekM0Mxht26Uz/NKjbryM9LwXL+fcH9yryYFsA83INtCMbAPNyDbQSc+mJvrApib60KYWOia6C6eJkQ3TEyZeOD3nZMM0Y1Oc5myK0xErG6U5m+I0LxukBdkgHbHxQmnWpjDN2hSl2eyE6akgG6Ml2RgtyYZoPjtRWrApSAs2xWjJphgdibIRWpaN0LJsgPbIBmgpOzFatClEizZFaDE7IXrqka3TsRwvnR77ZKu0x6YA7bEpQCc+2Rrts6lO+2VrtF+2Rie+eGm016Yq7bWpSvuyU6fJL9tPa7L9tCbbT3uzU6MVmyq0YlOFVmyq0Ikm20frsn20LttH67J9tJKdfpq16StKszaFaS47c5jmsjNDabbF26A09wfYjlCas+kHSrM2zVCatWmK0pxNd4TSvGyQZmVvUJpt8VKUZm1KKE385xGMZrNzg9JsdhJKS7Ixms1OlJ7wNgVpwaYgLdgUo4XsBGkhOymBaEn2HKIF2St274tvWHbyuvuPNpFkU4HuPnyINpXoDi5lp0y3vsGL2emhm2/RaovXC+VzZ3O1xeuv99bmY9Jbht56azYHeh32VmZor+O4eJ6BLR6/+RJs8Zj18flwMgmQXWXgrIr2rZ0ujr6oLu0pgM6q96Y4RHYpfFldeQBcxGxZJtg6hN5VbgukXRUyW4J16aHv30NPPuTWAiPW0NvweMfmylKXx6vK53dhWXKmfMnzrLTKsUlQdcjrh9GgypTVRTUOOHpRWq7qimy+9bf9z0FRFtdb89ar1tu+6ezFC/6+ASlHGm62Nrh5TC5nGuj+hVu9G8lfXu7L/33eHWoQlvD73X5D/2GmOw/Rp0b6vFthTk30wZjN90uYvgDf7qdKpzmsph7pI32kj/SR/j9o9bfkKXgSi6ENU2BFO3UXPL9WdDS3Bw0mTI/7rf/ONLDY72Fz07Bk/6NCZpoS7f9ln5rGPKPu0XMyXFrVyT124mUaUI3bm+fW4dio1QGX/enCZPVinvihgjf2meJyoPjmt3PvKZm37gwzB4wzR216YU7yuIHPA2pEPATeN9CBA+ij8c/Ly5PZV9e9YTX1L3BFm7pGbht/AAAAAElFTkSuQmCC", "122:198"],
  ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHoAAADGBAMAAADvf4nZAAAAG1BMVEUAAABuZpBuZpBuZpBuZpBVT3A9OFAkITALChApzJBKAAAACXRSTlMAQIC///////8trPVxAAAFHElEQVR42uVa7XniMAwmpQPAlQEozQBcywCFCNoB0pYBAscAlGaAkmTsezBfiSTbkuHufpz/wvtIcmzp1Su3Wpesm/8UjVfUdS8n9gE8K7m3hzEC/5p0LJYlYIAJj5aBAcYcuAfS1Wf8Nj+8Ld0rtfhuTP+qfOuTNW5Mr6pKBCfG2wDwUUlWBgD4q8UAUxG4KgBgSB2fy9A748j1GwAQgo3xJvoW4EWKrlK867HcceP6EJ/SXIze4tMq3vFD4BO05TM5ugRI0JbLN62qLkOnzU/WBnj9a+jsyrbn4ejbv4lGX0yHxmdNh8bnvCfLaYe1BngOR+P7rUIXOC2q0Guc12JFcigBha1CZ8CktVz+uXBClqM3QItBTLL5F7s2C0M/aOFnorOt4SXoScuLTu20qUPRUymagpliYEM/MoSLRQ/oumfJGodOxPSUokGOZsqYCH0Nhs3anoSjSwWallAZ+t/3JdTzwkLDLejXcHQ7EH2NuKntLc7ZbvQ8HH0biL5G3KztYTj6W4GmBViGvkbcrO1+OHoN0O8OHp4sOdhTgNe1AvB0fwna3rHL0AD3KnQmFQxY6kDLd2L9Bmzxf1t+VdXXZvFmL7029KLWx5cLN5yim9tQpG61w9cJLhxwQR9ZGPjPQPQB3g9E79WOSSh6Dx9KyreVHSfB6DLlNk7cfZud64SizdUbewuwq6vAxhW9O2NcgTYb1wlFm7ZkGIze0d9J4J4fjHfC1Ra4SOlZ4+OqUpkKfFFjbQONm/dXletYMFEEXiLXI1C5niHXRyqVaosOzE7IzVWud5CkOVPteh+r3yrl4RkLwbPgwI1xLPeUm10ZtQROVOgpk7+nv6R6bEPELo8E4F0QuNn2+lc7s4cPQeDmm8+abh/WnLtniUO9L+qUZcqmCJTW787w4jCY6Q5GvO8ZLcbmn+/5kaiYihXFwJ3iNa2mbVYYibnIv5nOI+ZUlYiLfMv0a7VJUY1e9Zg7UHA04jSlqjPDiLn9Jass7DcJsdIe4zr9ZGZ1B0+DLh1o5PSkd4S9w4jueiZvPXo08LW85WIytqJhi+gkR9Pm0kKnQdNCp5EWemTTNejbS2UNKgZpJBVOSrruDPqPiGAC8e/Hk7Xf9aKPeYVtOH3oc1LiWj6Gizbijp0Dbo/4d+dSuDkhqkRZdze/frP47pbQesd6sy8jY9UtiWqz70+u6aI3tHa/G+PrjNf27dmhMb4uCfu3ZKYhO75ek8alTQ/LOSuilFkS15mMfEbjHzOGjs1pPu+fflzhxsVXibJTdPhH7DpXBU9jyYj8iFwHVwWmV2DbYP93zurPXoHzefMwD2YInNUOu431DK3DUMPXHs8Xn2NcffsoNfOwvTN14NBypsmOcessd+V6N8CPzqUMu802Yyd2/+Fm9zeWhkbWWUTWLtTV1XRq51jeCJLGItbN7U3Y4/oNnKnQjYaqrXhYQx/XaB71MP1UrHskkjWZns71y5SDb8zs44uUJo3oQd9SKZ9SJbTEzuR7NmbawJX0Y3OyptB4ytGiWGh8y7IiqeKS8uNlmfFPy4tDkXFOjXVUHCbRTmz835ehCqvpvfGZb8v40cHR+ItHEkxcPZtr3z9tY4c6R8+1U4eG79PcDnZ37IamT1e6aQtuET74JzXeHurQnrw3vd+kIvAhdIDpMhdPuBpd2YlvLPOq/NosFyAHW98VJ0KBhH1ZLAW3Wi36JPpR0/P+GHmf47jxD6Ng7ElxGnS7Qdg//0rkN3gCwtjrUSyOAAAAAElFTkSuQmCC", "122:198"],
  ["data:image/png;base64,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", "122:198"],
  ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHoAAADGBAMAAADvf4nZAAAAG1BMVEUAAABuZpBuZpBuZpBuZpBVT3A9OFAkITALChApzJBKAAAACXRSTlMAQIC///////8trPVxAAACLElEQVR42u2aXVLCMBRGg7AAZFgAYBeAyAKEfhUXwCgLQGEBjHYBYLNsJ00rqfQn93bUB+/33DNJTm6SPlyl2uTqn9JOrn1Twg7m8E04/sZ2AlAyK9I0GLh14SGomTriQU+/OO/o1TMva/P5ojD0s/ZOsnUHD2iw1np7HrwD4IEE62QNhJbuAtjTaH0CMMonThxaa73Op84YWusjsMyMR2RYJwCyZdMnnk59ZKt0w6APtloDzrJT6/dKqTkQM+gPK30OMGCjbZluWPT7tLa1ytuwMx39Cd3eGnPHsv3m19qidZ33gBWD3tozxjvf5oT2s0txz1Ee5vfaiqM8vZnMwuln9JTfildglPrh6yE0b8mGpzx7DrBjKVe2WIGn3XtNqpTng9fmoUq514/Hqkp5+ow2/TBtKpX74PtK5Ra/qaXjauUZP5hU5PIYucqbfmUblNen26C8PsMm5bUJGpXXZe6hvDIdUS7KRbkoF+WiXJSLclEuykW5KBflolyUi3JRLspFuSgX5aJclItyUS7KRbkoP6fXSvmwlfIS2l+52e6YrbyEJigvoQnKS2iC8hJrBOUlR4yg3FTLI1v5ZaVSlF+26RwJytMWwPibtKk/HRS1JSAoT6VHxVrxl2bbdPYlTY3+F1tUaKicUuih0zBqVg0K7Darmk5Q2sSzPpunWCdv62IHrf/gXyEOXWwQDvtU2u0RGpFhp8lnrBjJmnzCkeLlenI3G6sfTrvu9U+nZ59JxlcgsQAAAABJRU5ErkJggg==", "122:198"],
  ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHoAAADGBAMAAADvf4nZAAAAG1BMVEUAAABuZpBuZpBuZpBuZpBVT3A9OFAkITALChApzJBKAAAACXRSTlMAQIC///////8trPVxAAAFSUlEQVR42uVa63niOhDlVQCwFACJCyCBAi5Yhi3ASSgACAVwEwoAW2Xfzw/A9pyRRmizf65+hhzmKc2ZYVotn9P5n6LNZzAYPIp8mqnszJ76ztj2XN3PqyN+qGonnLgIDlTzvD6m9fUs+67gt/1+/3aDy9Cl2u8nXZzvXfGHFzk4Ouj7+Yql8F+FYF07aSF+bM3c/N8+dfP8mwfO5rncYx9aY/jCDO5yYK23dt0z0SsI1mlsC1vmsuikGbhFeJ4nB82di1n4SCm11vzJTJ+yojPVTgZ0kkXN5HCT6EL4mHd4dDKiEz7mWZpttLYK73M+iyzgXPiUU3xtQ2fCl5ziByv6wqgeCBQvEu4fHOyNHZ2pHuJgnwToBKo+Yi9X48TI63OZ4lofQcK0hYrnqocgXpEInHu9T81ey9CZ16c02hshGhguNjtPt/BRs5HhPbnZecTHTadtxOhj020BvF9fcb0a3g1fNDPthIsP+NakeceR0y5l2T8At4WNPF0h5+SHfqKUagRsjfWGwuN6yLpK/UaiwxkUvq2HDAQsKYpWXtpO5pCBgB3LjEKv/Ln+tgX0++NrUAOqelIP+FwpNpm7NJoEHdFgL9nrl9bThX79+f719Opb0ZWg9Gg468lGHVNJiC5NpRoaJGolGTvoUxs6rHwaUc1MaV7zC4/+Ax2VRTbNpe1fk23xGvS5Hzo0fBpb4h3LswXnuTRTAbry+Izc71jlhs7Js9VA03y484u29XWg6OySTYbPs9fJyPoygVdxW+lg1+YyOKIv8rmCPphf5B59s9M7OLIUcBDSiuroo379mqwQIS3OSZvSHD4+Wu/2nyedfu0+QAUOm4RLTFua4WaYh4GpLgSshznnZnswAuVfTlS7Um4PiEdxFRzMVrQ1kBp+oS1ZIDf8SHsqB8Nj2ge7dRakIiip4RfUiQZShr5FrWRPqHoK2/+OUPUL10mK0VPkNXEfukQtsNjnRPVAnC0pnXtIe/cyU8PHevfrHRs3r5jT/V48Euw78X8k0XC6BS5taJ7qi0cuGLpmHSfFmz10z03xxvMSuPTP5GlzNLtuuKvZ9bet55JoxPDApYgRw3Ed2b1/ZvcGlv+K4biG5e13VMz9N5pv/xFpqVIm6NOb2xBhqpE9NBO/0SbQKVYIE0ObjlenA6LYEA0sv7EPQFIzq8P28HmmZk+TAbL8RlUBQb7U7v8vkMnXiQ1ievWJbRtMea8hAwFLG9UGTZjLkIGAJXSYg6YafRywIxhibXDIADcndA7MLM/F/4BwkzrXhU0TRqekUIGLdCnShSZLQkeelEOz6AvlNZRDJze0beqIuslSQTgXGFNq8VuO7kunA3NzZ29Bq59Hs7MF21zAhPadt/hq7uO1uSfaL1t8MtXvlnjfUI/Xwe9l8nsV/V5kv2rgV4n8qqBfBfar/izzqAabZx4c61lWli941sMyrpf7tgrPuHi2F04GT3ML2/NjmgaWy3G96kXCDHtrYKnV1gKz+/T6+9i7md1znUVB0T8tnQXb1aTf+2/7xMaro/Ls5vw6Sb8u1q+D9uze/SYHflMLv4mJ57TGb1LkN6XynJD5Tec8J4MdmfD8xenjjbuNKFMWzCZVJHE4XmiSCD+yy1QdJdrEYnapcuErq8teTBtoH+Z7zW+g5TE3wPP3fWrZ0DyYwEvbwiHjucS+Lhmw8ESyqhkwm5Y70ZZpuZy6qotPYuGKaqesuxXx5YaofcmzAldv5a9r1+3YULRbO1TwhGNZf9fx2epttVrPBOyykNwUv3Rdph7ObtjZ5JH+dpD/itxv/dTx67//A4PQhxCh1koOAAAAAElFTkSuQmCC", "122:198"],
  ["data:image/png;base64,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", "122:198"],
  ["data:image/png;base64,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", "240:198"]
];

// src/ui/brand.js
var scrimDown = () => SCRIM_DOWN;
var scrimTop = () => SCRIM_TOP;
var scrimRight = () => SCRIM_RIGHT;
var numberArt = (n) => {
  const a = NUMBERS[Math.trunc(Number(n)) - 1];
  return a ? { url: a[0], aspect: a[1] } : null;
};

// src/ui/shell.js
var PILL_TOP = 8;
var PILL_H = 48;
var SEARCH_RIGHT = 56;
var TV_RIGHT = 96;
var SIZES = [16, 24, 32, 40, 48, 64, 80, 96, 120, 160, 200, 240, 320, 400, 480, 560, 640];
var SPACES = [0, 4, 8, 12, 16, 24, 32, 48];
var snap = (n) => SIZES.find((x) => x >= n) || SIZES[SIZES.length - 1];
var sp = (n) => {
  const v = SPACES.find((x) => x >= n);
  return v === void 0 ? SPACES[SPACES.length - 1] : v;
};
var SECTIONS = [
  { id: "home", label: "Inicio", labelEn: "Home" },
  { id: "kind.m", label: "Pel\xEDculas", labelEn: "Movies" },
  { id: "kind.s", label: "Series", labelEn: "Series" },
  { id: "seen", label: "Seguir viendo", labelEn: "Continue watching" }
];
var NAV_RE = /^nav\.(home|menu|seen|kind\.[ms])$/;
var navSection = (name12) => {
  const m = typeof name12 === "string" ? NAV_RE.exec(name12) : null;
  return m ? m[1] : null;
};
var isSection = (id12) => id12 === "menu" || SECTIONS.some((s) => s.id === id12);
var searchGo = (c) => c.searchHere ? { go: { search: { q: "" } } } : { go: { searchScreen: true } };
var twin2 = (es, en, k = "labelText") => ({ [k]: es, [k + "En"]: en });
var mark = () => ({ type: "Text", key: "wordmark", style: "h5", bold: true, color: "primary", text: "LATINO", textEn: "LATINO" });
var iconButton2 = (key, icon, es, en, onPressed) => ({ type: "IconButton", key, icon, ...twin2(es, en), ...twin2(es, en, "tooltip"), onPressed });
function pill(top, left) {
  return {
    type: "Row",
    key: "menuPill",
    gap: 4,
    crossAxisAlignment: "center",
    padding: { top: 0, bottom: 0, start: 12, end: 8 },
    h: PILL_H,
    radius: "full",
    background: "surface",
    onTap: "nav.menu",
    ...twin2("Men\xFA", "Menu", "tooltip"),
    positioned: { top, left },
    children: [mark(), { type: "Icon", key: "pillChevron", name: "expand_more" }]
  };
}
function searchHolder(top, right, SEARCH) {
  return {
    type: "Stack",
    key: "searchHolder",
    w: PILL_H,
    h: PILL_H,
    radius: "full",
    background: "surface",
    positioned: { top, right },
    children: [iconButton2("searchButton", "search", "Buscar", "Search", SEARCH)]
  };
}
var refreshButton = () => iconButton2("refreshButton", "refresh", "Recargar", "Reload", "refreshHome");
function refreshHolder(top, right) {
  return {
    type: "Stack",
    key: "refreshHolder",
    w: PILL_H,
    h: PILL_H,
    radius: "full",
    background: "surface",
    positioned: { top, right },
    children: [refreshButton()]
  };
}
function tvNav(section2, SEARCH) {
  const s = (id12) => SECTIONS.find((x) => x.id === id12);
  const tab = (id12) => ({ value: id12, ...twin2(s(id12).label, s(id12).labelEn, "label") });
  const tabs2 = ["home", "kind.m", "kind.s"].map(tab).concat({ value: "menu", label: "M\xE1s", labelEn: "More" });
  const value = tabs2.some((t2) => t2.value === section2) ? { value: section2 } : {};
  return { type: "Row", key: "tvNav", gap: 8, crossAxisAlignment: "center", children: [
    { ...mark(), key: "tvWordmark" },
    { type: "tabs", key: "tvTabs", flex: 1, divider: false, onChange: "nav", tabs: tabs2, ...value },
    iconButton2("nav-search", "search", "Buscar", "Search", SEARCH),
    iconButton2("nav-refresh", "refresh", "Recargar", "Reload", "refreshHome")
  ] };
}
function shell(ctx, { section: section2 = "home", body, root = {}, inset = true, back = [], leading } = {}) {
  const c = caps(ctx);
  const SEARCH = searchGo(c);
  const tv = ctx && ctx.device === "tv";
  const nodes = Array.isArray(body) ? body : [body];
  const { insets } = c;
  const top = insets.top + PILL_TOP;
  const fill3 = { top: 0, left: 0, right: 0, bottom: 0 };
  if (c.immersive || tv && !inset) {
    const head = tv ? PILL_TOP + 56 : top + PILL_H + PILL_TOP;
    const content = inset ? [{ type: "Column", key: "cineBody", positioned: fill3, children: [
      { type: "Spacer", key: "cineTop", h: snap(head) },
      { type: "Column", key: "cineContent", flex: 1, padding: { start: sp(insets.left), end: sp(insets.right), bottom: sp(insets.bottom) }, children: nodes }
    ] }] : nodes;
    const floating = tv ? [{ ...tvNav(section2, SEARCH), positioned: { top: PILL_TOP + insets.top, left: 48 + insets.left, right: TV_RIGHT + insets.right } }] : [pill(top, insets.left + 12), refreshHolder(top, insets.right + SEARCH_RIGHT + PILL_H + 8), searchHolder(top, insets.right + SEARCH_RIGHT, SEARCH)];
    const topScrim = tv ? [{ type: "Image", key: "tvScrimTop", url: scrimTop(), fit: "cover", alt: "", altEn: "", h: snap(140 + insets.top), positioned: { top: 0, left: 0, right: 0, height: snap(140 + insets.top) } }] : [];
    return { type: "Scaffold", ...c.immersive ? { immersive: true } : {}, ...root, body: { type: "Stack", key: "cine", children: [...back, ...topScrim, ...content, ...floating] } };
  }
  if (tv) {
    return { type: "Scaffold", ...root, body: { type: "Column", key: "cine", children: [tvNav(section2, SEARCH), { type: "Column", key: "cineContent", flex: 1, children: nodes }] } };
  }
  const appBar = {
    type: "AppBar",
    mergeWithKinoBar: true,
    dense: true,
    divider: false,
    leading: { type: "IconButton", key: "close", icon: "arrow_back", ...twin2("Atr\xE1s", "Back"), onPressed: leading || root.onBack || { go: { close: true } } },
    title: mark(),
    actions: [
      iconButton2("menuButton", "list", "Men\xFA", "Menu", "nav.menu"),
      refreshButton(),
      iconButton2("searchButton", "search", "Buscar", "Search", SEARCH),
      iconButton2("settingsButton", "settings", "Ajustes", "Settings", "openSettings")
    ]
  };
  return { type: "Scaffold", ...root, appBar, body: { type: "Column", key: "cine", children: nodes } };
}

// src/ui/menu.js
var ICONS = { home: "home", "kind.m": "movie", "kind.s": "tv", seen: "bookmark" };
var twin3 = (es, en, k = "text") => ({ [k]: es, [k + "En"]: en });
var fromOf = (state) => state && typeof state.from === "string" && SECTIONS.some((s) => s.id === state.from && s.id !== "menu") ? state.from : "home";
function menuView(ctx) {
  const c = caps(ctx);
  const from = fromOf(ctx && ctx.state);
  const tile = (key, icon, es, en, onTap, here) => ({
    type: "ListTile",
    key,
    leading: { type: "Icon", key: key + "-icon", name: icon },
    ...twin3(es, en, "title"),
    onTap,
    ...here ? { trailing: { type: "Icon", key: key + "-here", name: "check" } } : {}
  });
  const body = { type: "SingleChildScrollView", key: "menu", flex: 1, padding: { top: 0, bottom: 0, start: sp(8 + c.insets.left), end: sp(8 + c.insets.right) }, children: [
    { type: "Text", key: "menuTitle", style: "h4", bold: true, padding: { x: 16, y: 8 }, ...twin3("Men\xFA", "Menu") },
    ...SECTIONS.map((s) => tile("menu-" + s.id, ICONS[s.id] || "list", s.label, s.labelEn, "nav." + s.id, s.id === from)),
    tile("menu-settings", "settings", "Ajustes", "Settings", "openSettings", false)
  ] };
  return shell(ctx, { section: "menu", body, root: { onBack: "nav." + from } });
}

// src/ui/hero.js
var MAX_HERO = 5;
var HERO_H = 480;
var KIND_NAME = { movie: ["Pel\xEDcula", "Movie"], series: ["Serie", "Series"] };
var LANG_NAME = { L: ["Latino", "Latin Spanish"], E: ["Castellano", "Castilian"], S: ["Subtitulado", "Subtitled"] };
function langLine(l, es = true) {
  return [...new Set(String(l || ""))].filter((c) => LANG_NAME[c]).map((c) => LANG_NAME[c][es ? 0 : 1]).join(" \xB7 ");
}
function lineOf(data, c) {
  const [kes, ken] = KIND_NAME[c.kind] || KIND_NAME.movie;
  const g = data && data.genre && data.genre[c.id] ? data.genre[c.id] : "";
  const l = data && data.lang ? data.lang[c.id] : "";
  return {
    g,
    sub: [kes, c.year, g || null].filter(Boolean).join(" \xB7 "),
    subEn: [ken, c.year, g || null].filter(Boolean).join(" \xB7 "),
    langs: langLine(l, true),
    langsEn: langLine(l, false)
  };
}
function trendingOf(data) {
  const row = data && Array.isArray(data.rows) ? data.rows.find((r) => r.id === "top10") : null;
  return row ? row.items : [];
}
function historySlides(data, kind) {
  if (!data || data.noMoods || !Array.isArray(data.rows)) return [];
  const seen = data.rows.find((r) => r.id === "seen");
  const want = kind === "m" ? "movie" : kind === "s" ? "series" : null;
  return seen ? seen.items.filter((c) => c && c.backdrop && (!want || c.kind === want)).slice(0, MAX_HERO) : [];
}
function heroSlides(data, kind) {
  const hist = historySlides(data, kind);
  if (hist.length) {
    return hist.map((c) => {
      const l = lineOf(data, c);
      return {
        id: c.id,
        ref: c.ref,
        kind: c.kind,
        title: c.title,
        backdrop: c.backdrop,
        logo: data.logo ? data.logo[c.id] : void 0,
        ...l,
        tag: "SIGUE VIENDO",
        tagEn: "CONTINUE"
      };
    });
  }
  const want = kind === "m" ? "movie" : kind === "s" ? "series" : null;
  const withPic = (l) => l.filter((c) => c && c.backdrop);
  let list12 = withPic(trendingOf(data));
  let curated = list12.length > 0;
  if (!curated) list12 = withPic((data && Array.isArray(data.fresh) ? data.fresh : []).filter((c) => !want || c.kind === want));
  return list12.slice(0, MAX_HERO).map((c, i) => {
    return {
      id: c.id,
      ref: c.ref,
      kind: c.kind,
      title: c.title,
      backdrop: c.backdrop,
      logo: data && data.logo ? data.logo[c.id] : void 0,
      ...lineOf(data, c),
      tag: curated ? `TENDENCIA #${i + 1}` : "NUEVO",
      tagEn: curated ? `TRENDING #${i + 1}` : "NEW"
    };
  });
}
var twin4 = (es, en, k = "text") => ({ [k]: es, [k + "En"]: en });
var titleGo = (s) => ({ ref: s.ref, kind: s.kind, id: s.id, title: s.title });
function watchAction(s) {
  return { go: { play: titleGo(s) } };
}
var FILL = { top: 0, left: 0, right: 0, bottom: 0 };
function slide(s, c) {
  const pad = (side) => 20 + c.insets[side];
  return { type: "Stack", key: "slide-" + s.id, h: HERO_H, onTap: { go: { title: titleGo(s) } }, children: [
    { type: "Image", key: "slideImage-" + s.id, url: s.backdrop, fit: "cover", h: HERO_H, alt: s.title, altEn: s.title, positioned: FILL },
    { type: "Image", key: "scrim-" + s.id, url: scrimDown(), fit: "cover", h: 240, alt: "", altEn: "", positioned: { left: 0, right: 0, bottom: 0, height: 240 } },
    { type: "Column", key: "slideText-" + s.id, gap: 12, positioned: { left: pad("left"), right: pad("right"), bottom: 16 }, children: [
      { type: "Row", key: "slideTagBox-" + s.id, alignSelf: "start", padding: { x: 8, y: 4 }, radius: "small", background: "primary", children: [
        { type: "Text", key: "slideTag-" + s.id, style: "label", bold: true, ...twin4(s.tag, s.tagEn) }
      ] },
      s.logo ? { type: "Image", key: "slideLogo-" + s.id, url: s.logo, aspect: "3:1", fit: "contain", h: 96, alignSelf: "start", alt: s.title, altEn: s.title } : { type: "Text", key: "slideTitle-" + s.id, style: "h1", bold: true, maxLines: 2, text: s.title, textEn: s.title },
      { type: "Text", key: "slideSub-" + s.id, style: "caption", color: "muted", maxLines: 1, text: s.sub, textEn: s.subEn },
      ...s.langs ? [{ type: "Text", key: "slideLangs-" + s.id, style: "caption", color: "muted", maxLines: 1, text: s.langs, textEn: s.langsEn }] : [],
      { type: "Row", key: "slideButtons-" + s.id, gap: 8, crossAxisAlignment: "center", children: [
        { type: "ElevatedButton", key: "watch-" + s.id, flex: 1, icon: "play", ...twin4("Ver ahora", "Watch now", "labelText"), onPressed: watchAction(s) },
        { type: "TextButton", key: "info-" + s.id, ...twin4("M\xE1s info", "More info", "labelText"), onPressed: { go: { title: titleGo(s) } } }
      ] }
    ] }
  ] };
}
function heroView(ctx, slides) {
  const c = caps(ctx);
  const nodes = slides.map((s) => slide(s, c));
  return nodes.length === 1 ? nodes[0] : { type: "PageView", key: "hero" + nodes.length, autoPlayMs: 6e3, h: HERO_H, children: nodes };
}
var heroSkeleton2 = () => ({ type: "Skeleton", key: "heroSkeleton", shape: "block", height: HERO_H });

// src/ui/rows.js
var TOP_N = 10;
var TOP_MIN = 5;
var MOODS = [
  ["comedia", "Para re\xEDr", "To laugh"],
  ["accion", "Adrenalina", "Adrenaline"],
  ["terror", "Miedo", "Fear"],
  ["romance", "Romance", "Romance"],
  ["fantasia", "Fantas\xEDa", "Fantasy"],
  ["ciencia-ficcion", "Ciencia ficci\xF3n", "Sci-fi"]
];
var MOOD_ROLES = ["primaryContainer", "surfaceVariant", "primaryContainer", "surfaceVariant", "primaryContainer", "surfaceVariant"];
var twin5 = (es, en, k = "text") => ({ [k]: es, [k + "En"]: en });
var slug = (id12) => String(id12).replace(/[^A-Za-z0-9_-]/g, "_");
var heading = (key, es, en) => ({ type: "Text", key, style: "h5", bold: true, ...twin5(es, en) });
function top10(data) {
  const items = trendingOf(data);
  return items.length >= TOP_MIN ? items.slice(0, TOP_N) : [];
}
var moodTiles = () => MOODS.map(([slug2, label3, labelEn]) => ({ label: label3, labelEn, ref: `genre:${slug2}:movie` }));
var railItems = (items, wide = false) => items;
function railNode(row, { wide = false, focus } = {}) {
  const items = railItems(row.items, wide);
  const key = "rail-" + slug(row.id);
  const titleEn = row.titleEn || row.title;
  if (!focus) return { type: "titleRail", key, title: row.title, titleEn, ...row.ref ? { ref: row.ref } : {}, items };
  const ART = "https://raw.githubusercontent.com/xuper-plugin/kino-plugin-latino/main/assets/";
  const more = row.ref ? [{
    type: "titleCard",
    key: key + "-more",
    size: wide ? "large" : "medium",
    onTap: { go: { browse: { ref: row.ref, title: row.title, titleEn } } },
    item: { id: key + "-more", ref: key + "-more", title: "Ver m\xE1s", kind: "movie", poster: ART + "more-poster.png", backdrop: ART + "more-backdrop.png" }
  }] : [];
  return { type: "Column", key, gap: 8, children: [
    { type: "Text", key: key + "-title", style: "h5", bold: true, ...twin5(row.title, titleEn) },
    { type: "SingleChildScrollView", key: key + "-row", direction: "horizontal", gap: 12, children: [
      ...items.map((it, i) => ({ type: "titleCard", key: `${key}-${it.id}`, item: it, size: wide ? "large" : "medium", focusData: focus(row.items[i]) })),
      ...more
    ] }
  ] };
}
var titleGo2 = (c) => ({ ref: c.ref, kind: c.kind, id: c.id, title: c.title });
function top10Node(items, { h = 160, focus } = {}) {
  const numH = snap(h * 0.75);
  const posterW = Math.round(h * 2 / 3);
  const cell = (c, i) => {
    const art = numberArt(i + 1);
    const numW = art ? Math.round(numH * art.aspect.split(":")[0] / art.aspect.split(":")[1]) : numH;
    const lap = Math.round(numW * 0.45);
    const num = art ? { type: "Image", key: "topN-" + c.id, url: art.url, aspect: art.aspect, fit: "contain", h: numH, w: snap(numW), alt: String(i + 1), altEn: String(i + 1), positioned: { left: 0, bottom: 0 } } : { type: "Text", key: "topN-" + c.id, style: "hero", bold: true, color: "muted", text: String(i + 1), textEn: String(i + 1), positioned: { left: 0, bottom: 0 } };
    const poster = c.poster || c.backdrop ? [{ type: "Image", key: "topPoster-" + c.id, url: c.poster || c.backdrop, aspect: "2:3", fit: "cover", h, w: snap(posterW), radius: "medium", alt: c.title, altEn: c.title, positioned: { left: numW - lap, top: 0 } }] : [];
    return { type: "Stack", key: "top-" + c.id, w: snap(numW - lap + posterW), h, onTap: { go: { title: titleGo2(c) } }, ...focus ? { focusData: focus(c) } : {}, children: [...poster, num] };
  };
  return { type: "Column", key: "top10", gap: 8, children: [
    heading("top10Title", "Top 10 de la semana", "This week's Top 10"),
    { type: "SingleChildScrollView", key: "top10Row", direction: "horizontal", gap: 16, children: items.map(cell) }
  ] };
}
function moodsNode({ row = false } = {}) {
  const tile = (m, i) => ({
    type: "Column",
    key: "mood-" + slug(m.ref),
    ...row ? { w: 160 } : { fill: true },
    h: 80,
    radius: "medium",
    background: MOOD_ROLES[i % MOOD_ROLES.length],
    align: "center",
    justify: "center",
    onTap: { go: { browse: { ref: m.ref, title: m.label, titleEn: m.labelEn } } },
    children: [{ type: "Text", key: "moodLabel-" + slug(m.ref), style: "h5", bold: true, textAlign: "center", ...twin5(m.label, m.labelEn) }]
  });
  return { type: "Column", key: "moods", gap: 8, children: [
    heading("moodsTitle", "\xBFQu\xE9 te provoca?", "What are you in the mood for?"),
    row ? { type: "SingleChildScrollView", key: "moodsRow", direction: "horizontal", gap: 8, children: moodTiles().map(tile) } : { type: "GridView", key: "moodsGrid", columns: 2, gap: 8, children: moodTiles().map(tile) }
  ] };
}
function homeRows(data, kind, { focus, topH, moodsRow = false, keepSeen = false } = {}) {
  const rows3 = data && Array.isArray(data.rows) ? data.rows : [];
  const out = [];
  const seen = rows3.find((r) => r.id === "seen");
  if (seen && seen.items.length && (keepSeen || !historySlides(data, kind).length)) out.push(railNode(seen, { wide: true, focus }));
  const top = top10(data);
  if (top.length) out.push(top10Node(top, { ...topH ? { h: topH } : {}, focus }));
  const rest = rows3.filter((r) => r.id !== "seen" && r.id !== "top10" && r.items.length);
  if (rest.length) out.push(railNode(rest[0], { focus }));
  if (!(data && data.noMoods)) out.push(moodsNode({ row: moodsRow }));
  for (const r of rest.slice(1)) out.push(railNode(r, { focus }));
  return out;
}

// src/ui/home.js
var HOME_TICK = "homeTick";
var HOME_RETRY = "homeRetry";
var LOAD_MS = 1e3;
var gen = (state) => {
  const n = Math.trunc(Number(state && state.homeGen));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
var homeTickEvent = (state) => gen(state) > 0 ? `${HOME_TICK}.${gen(state)}` : HOME_TICK;
var isHomeTick = (name12) => /^homeTick(\.\d+)?$/.test(String(name12));
var nextHomeGen = (state) => gen(state) + 1;
var loadRoot = (state, waiting = false) => state && state.homeLoad || waiting ? { every: { ms: LOAD_MS, event: homeTickEvent(state) } } : {};
var railSkeleton2 = (n) => ({ type: "Column", key: "skel" + n, gap: 8, children: [
  { type: "Skeleton", key: `skelT${n}`, shape: "line", width: 120 },
  { type: "Row", key: `skelR${n}`, gap: 12, children: [1, 2, 3].map((i) => ({ type: "Skeleton", key: `sk${n}c${i}`, shape: "card", flex: 1 })) }
] });
var sectionRoot = (state, section2, waiting = false) => ({ ...loadRoot(state, waiting), ...section2 === "home" ? {} : { onBack: "nav.home" } });
function homeView(ctx, data, { section: section2 = "home", kind } = {}) {
  const c = caps(ctx);
  const state = ctx && ctx.state || {};
  const side = { top: 0, bottom: 0, start: sp(16 + c.insets.left), end: sp(16 + c.insets.right) };
  const slides = data ? heroSlides(data, kind) : [];
  const failed = !data && state.homeFailed === true;
  const head = slides.length ? heroView(ctx, slides) : data || failed ? { type: "Spacer", key: "heroGap", h: snap(c.insets.top + 56) } : heroSkeleton2();
  const rows3 = [...data ? homeRows(data, kind) : failed ? [{
    type: "MaterialBanner",
    key: "loadFailed",
    role: "error",
    text: "No pudimos cargar el cat\xE1logo.",
    textEn: "We could not load the catalog.",
    action: { label: "Reintentar", labelEn: "Retry", onTap: HOME_RETRY }
  }] : [railSkeleton2(1), railSkeleton2(2)]];
  const body = { type: "SingleChildScrollView", key: "home-scroll", ...c.immersive || ctx && ctx.device === "tv" ? { positioned: { top: 0, left: 0, right: 0, bottom: 0 } } : { flex: 1 }, children: [
    head,
    { type: "Column", key: "homeRows", gap: 24, padding: side, crossAxisAlignment: "stretch", children: rows3 },
    { type: "Spacer", key: "homeEnd", h: snap(c.insets.bottom + 16) }
  ] };
  return shell(ctx, { section: section2, body, root: sectionRoot(state, section2, !data && !failed), inset: false });
}

// src/ui/tv.js
var INFO_H = 240;
var NAV_CLEAR = 64;
var POSTER_H = 160;
var FILL2 = { top: 0, left: 0, right: 0, bottom: 0 };
function focusDataOf(data, card, withLogo = false) {
  const l = lineOf(data, card);
  return {
    ...card.backdrop ? { backdrop: card.backdrop } : {},
    title: card.title,
    titleEn: card.title,
    subtitle: [l.sub, l.langs].filter(Boolean).join(" \xB7 "),
    subtitleEn: [l.subEn, l.langsEn].filter(Boolean).join(" \xB7 "),
    ref: card.ref,
    kind: card.kind,
    id: card.id,
    ...withLogo && data && data.logo && data.logo[card.id] ? { logo: data.logo[card.id] } : {}
    // the title's logo (caps focusLogo)
  };
}
function tvHomeView(ctx, data, { section: section2 = "home", kind } = {}) {
  if (!data) return homeView(ctx, data, { section: section2, kind });
  const c = caps(ctx);
  const fd = c.focusDetails;
  const side = sp(48 + c.insets.left);
  const slides = heroSlides(data, kind);
  let first = null;
  let firstBackdrop = "";
  const fl = fd && c.focusLogo;
  let firstLogo = "";
  const focus = (card) => {
    const f = focusDataOf(data, card, fl);
    if (!first) first = { card, f };
    if (!firstBackdrop && f.backdrop) firstBackdrop = f.backdrop;
    if (!firstLogo && f.logo) firstLogo = f.logo;
    return f;
  };
  const rows3 = homeRows(data, kind, { topH: POSTER_H, moodsRow: true, keepSeen: true, ...fd ? { focus } : {} });
  const lead = fd && first ? { title: first.f.title, sub: first.f.subtitle, subEn: first.f.subtitleEn, backdrop: first.f.backdrop, slide: first.card } : slides[0] ? { title: slides[0].title, sub: [slides[0].sub, slides[0].langs].filter(Boolean).join(" \xB7 "), subEn: [slides[0].subEn, slides[0].langsEn].filter(Boolean).join(" \xB7 "), backdrop: slides[0].backdrop, slide: slides[0] } : null;
  const slot = (name12) => fd ? { focusSlot: name12 } : {};
  const backdrop = lead && (lead.backdrop || (fd ? firstBackdrop || (slides.find((s) => s.backdrop) || {}).backdrop : "")) || "";
  const back = [
    ...lead && backdrop ? [{ type: "Image", key: "tvBackdrop", url: backdrop, fit: "cover", alt: lead.title, altEn: lead.title, positioned: FILL2, ...slot("backdrop") }] : [],
    { type: "Image", key: "tvScrimRight", url: scrimRight(), fit: "cover", alt: "", altEn: "", positioned: FILL2 },
    { type: "Image", key: "tvScrimDown", url: scrimDown(), fit: "cover", h: 320, alt: "", altEn: "", positioned: { left: 0, right: 0, bottom: 0, height: 320 } }
  ];
  const info = { type: "Column", key: "tvHead", padding: { top: 0, bottom: 0, start: side, end: 0 }, positioned: { top: 0, left: 0, right: 0, height: INFO_H }, children: [
    { type: "Spacer", key: "tvHeadTop", h: NAV_CLEAR },
    ...lead ? [{ type: "Column", key: "tvHeadText", w: 560, gap: 8, children: [
      // the title's logo where no slot drives the title (Kino's title slot is text only)
      // with focusLogo: a logo slot (Kino shows it and hides the title text while the focused title has one); the picture at first is the
      // first card's logo, else the first any card has
      ...fl && (first && first.f.logo || firstLogo) ? [{ type: "Image", key: "tvLogoSlot", url: first && first.f.logo || firstLogo, fit: "contain", w: 320, h: 120, alignSelf: "start", alt: lead.title, altEn: lead.title, focusSlot: "logo" }] : [],
      !fd && lead.slide && lead.slide.logo ? { type: "Image", key: "tvLogo", url: lead.slide.logo, aspect: "3:1", fit: "contain", h: 120, alignSelf: "start", alt: lead.title, altEn: lead.title } : { type: "Text", key: "tvTitle", style: "h1", bold: true, maxLines: 1, text: lead.title, textEn: lead.title, ...slot("title") },
      { type: "Text", key: "tvSub", style: "caption", color: "muted", maxLines: 2, text: lead.sub, textEn: lead.subEn, ...slot("subtitle") }
    ] }] : []
  ] };
  const list12 = {
    type: "SingleChildScrollView",
    key: "tvRows",
    gap: 24,
    padding: { top: 0, bottom: 24, start: side, end: sp(16 + c.insets.right) },
    positioned: { top: INFO_H, left: 0, right: 0, bottom: 0 },
    children: rows3
  };
  return shell(ctx, { section: section2, body: [info, list12], back, root: sectionRoot(ctx && ctx.state, section2), inset: false });
}

// src/ui/section.js
var KIND = { "kind.m": ["m", "movie"], "kind.s": ["s", "series"] };
var twin6 = (es, en, k = "text") => ({ [k]: es, [k + "En"]: en });
function sectionData(data, key) {
  if (!data || !Array.isArray(data.rows)) return null;
  if (key === "home") return data;
  const k = KIND[key];
  if (!k || !data[k[0]]) return null;
  const seen = data.rows.filter((r) => r.id === "seen").map((r) => ({ ...r, items: r.items.filter((c) => c.kind === k[1]) })).filter((r) => r.items.length);
  return { ...data, rows: [...seen, ...data[k[0]].rows], fresh: data[k[0]].fresh, ...k[0] === "s" ? { noMoods: true } : {} };
}
var emptyView = (ctx, section2) => shell(ctx, { section: section2, root: sectionRoot(ctx && ctx.state, section2), body: { type: "Column", key: "sectionEmpty", flex: 1, mainAxisAlignment: "center", crossAxisAlignment: "center", padding: 24, gap: 8, children: [
  { type: "Text", key: "sectionEmptyText", style: "h5", textAlign: "center", ...twin6("Todav\xEDa no hay t\xEDtulos aqu\xED.", "No titles here yet.") },
  { type: "Text", key: "sectionEmptyHint", style: "caption", color: "muted", textAlign: "center", ...twin6("Vuelve en un rato o toca Recargar.", "Come back later or tap Reload.") }
] } });
function sectionView(ctx, data, key) {
  const d = sectionData(data, key);
  const kind = KIND[key] ? KIND[key][0] : void 0;
  const view = ctx && ctx.device === "tv" ? tvHomeView : homeView;
  if (data && d && !d.rows.length && !d.fresh.length) return emptyView(ctx, key);
  return view(ctx, d, { section: key, kind });
}
function seenView(ctx, data) {
  const c = caps(ctx);
  const state = ctx && ctx.state || {};
  const row = data && Array.isArray(data.rows) ? data.rows.find((r) => r.id === "sec.seen") || data.rows.find((r) => r.id === "seen") : null;
  const items = row ? row.items : [];
  const tv = ctx && ctx.device === "tv";
  const heading2 = { type: "Text", key: "seenTitle", style: "h4", bold: true, ...twin6("Seguir viendo", "Continue watching") };
  const side = { top: 0, bottom: 0, start: sp(16 + c.insets.left), end: sp(16 + c.insets.right) };
  const content = !data ? [{ type: "Skeleton", key: "seenSkeleton", shape: "block", height: 160 }] : !items.length ? [{ type: "Text", key: "seenEmpty", color: "muted", ...twin6("A\xFAn no has visto nada. Lo que reproduzcas aparece aqu\xED.", "You have not watched anything yet. What you play shows up here.") }] : [{ type: "titleGrid", key: "seenGrid", items, columns: tv ? 6 : 3, flex: 1, done: true }];
  const body = { type: "Column", key: "seenPage", flex: 1, gap: 12, padding: side, children: [heading2, ...content] };
  return shell(ctx, { section: "seen", body, root: sectionRoot(state, "seen", !data && state.homeFailed !== true) });
}
var CACHE_MAX = 24;
var cache = /* @__PURE__ */ new Map();
var dataVersion = (data) => data ? JSON.stringify([data.at, data.seenAt]) : "none";
var cacheKey2 = (ctx, section2, data) => JSON.stringify([section2, ctx && ctx.device || "phone", caps(ctx), dataVersion(data)]);
function sectionTree(ctx, data, section2) {
  if (section2 !== "home" && section2 !== "seen" && !KIND[section2]) section2 = "home";
  const build = () => section2 === "home" ? (ctx && ctx.device) === "tv" ? tvHomeView(ctx, data) : homeView(ctx, data) : section2 === "seen" ? seenView(ctx, data) : sectionView(ctx, data, section2);
  const state = ctx && ctx.state || {};
  if (!data || state.homeLoad || state.homeFailed) return build();
  const key = cacheKey2(ctx, section2, data);
  const hit = cache.get(key);
  if (hit) return hit;
  const tree = build();
  cache.set(key, tree);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return tree;
}

// src/data/home.js
var getKino = () => globalThis.kino;
var REPO = "xuper-plugin/kino-plugin-latino";
var KEY4 = "ui1:home";
var SEEN_KEY = "recent1";
var MAX_AGE_MS = 3 * 60 * 60 * 1e3;
var TABS2 = [["inicio", "home"], ["peliculas", "m"], ["series", "s"]];
var ROWS_MAX = 10;
var ITEMS_MAX = 12;
var FRESH_MAX = 8;
var KEEP_TTL_MS = 7 * 24 * 3600 * 1e3;
var LIVE_MIN_MS = 3e3;
var limits = { maxBytes: 9e4, loadMs: 17e3 };
var OLD_STD_KEYS = ["browse1:inicio", "browse1:peliculas", "browse1:series", "browseTab"];
var memo2 = (
  /** @type {any} */
  null
);
var https = (u) => typeof u === "string" && /^https:\/\//.test(u);
var LANG = { Latino: "L", Castellano: "E", Subtitulado: "S", Subtitulada: "S" };
function seenKeys() {
  try {
    const a = JSON.parse(getKino().storage.get(SEEN_KEY) || "[]");
    return Array.isArray(a) ? a.filter((k) => typeof k === "string") : [];
  } catch {
    return [];
  }
}
var seenKey = () => seenKeys().join("|");
function cardOf2(it) {
  if (!it || !it.id || !it.ref || !it.title || it.kind !== "movie" && it.kind !== "series") return null;
  const c = { id: String(it.id), ref: String(it.ref), title: String(it.title), kind: it.kind };
  if (https(it.poster)) c.poster = it.poster;
  if (https(it.backdrop)) c.backdrop = it.backdrop;
  if (Array.isArray(it.badges) && it.badges.length) c.badges = it.badges.slice(0, 3);
  if (it.rating !== void 0) c.rating = it.rating;
  if (it.year !== void 0) c.year = it.year;
  if (it.ids && (it.ids.tmdb || it.ids.imdb)) c.ids = { ...it.ids.tmdb ? { tmdb: it.ids.tmdb } : {}, ...it.ids.imdb ? { imdb: it.ids.imdb } : {} };
  if (it.adult === true) c.adult = true;
  return c;
}
function slim(rows3, maps) {
  const out = [];
  const keep2 = rows3.filter((r) => r && !r.hidden && Array.isArray(r.items));
  for (const r of [...keep2.filter((x) => x.id === "top10"), ...keep2.filter((x) => x.id !== "top10").slice(0, ROWS_MAX)]) {
    const items = r.items.slice(0, ITEMS_MAX).map((it) => {
      const c = cardOf2(it);
      if (!c) return null;
      const g = Array.isArray(it.genres) && typeof it.genres[0] === "string" ? it.genres[0] : "";
      if (g) maps.genre[c.id] = g;
      const l = [...new Set((c.badges || []).map((b) => LANG[b]).filter(Boolean))].join("");
      if (l) maps.lang[c.id] = l;
      if (https(it.logo)) maps.logo[c.id] = it.logo;
      return c;
    }).filter(Boolean);
    if (items.length) out.push({ id: String(r.id), title: String(r.title || ""), ...r.titleEn ? { titleEn: String(r.titleEn) } : {}, ...r.ref ? { ref: String(r.ref) } : {}, items });
  }
  return { rows: out, fresh: freshOf(out) };
}
function freshOf(rows3) {
  const seen = /* @__PURE__ */ new Set();
  const fresh = [];
  for (const c of rows3.flatMap((r) => r.items)) if (c.backdrop && !seen.has(c.id) && fresh.length < FRESH_MAX) {
    seen.add(c.id);
    fresh.push(c);
  }
  return fresh;
}
function seenRows(d) {
  const rails = [...d.rows, ...d.m.rows, ...d.s.rows].filter((r) => r.id !== "seen" && r.id !== "top10");
  const items = recentOf(seenKeys(), [{ rails }]);
  return items.length ? [{ id: "seen", title: "Seguir viendo", titleEn: "Continue watching", items }] : [];
}
var withSeen = (d) => {
  const home2 = d.rows.filter((r) => r.id !== "seen");
  const x = { ...d, rows: home2, seenAt: seenKey() };
  return { ...x, rows: [...seenRows(x), ...home2] };
};
function readHome() {
  if (memo2) return memo2;
  try {
    const t2 = getKino().storage.get(KEY4);
    const d = t2 ? unpack(JSON.parse(t2)) : null;
    if (d) memo2 = d;
  } catch {
  }
  return memo2;
}
function pack(data, cut2 = 0) {
  const c = {};
  const rows3 = (l) => l.filter((r, i) => r.id !== "seen" && (!cut2 || r.id === "top10" || i < cut2)).map(({ items, ...rest }) => {
    for (const x of items) c[x.id] = x;
    return { ...rest, ids: items.map((x) => x.id) };
  });
  const home2 = rows3(data.rows), m = rows3(data.m.rows), s = rows3(data.s.rows);
  return { at: data.at, ...cut2 ? { partial: true } : {}, genre: data.genre, lang: data.lang, logo: data.logo, c, home: home2, m, s };
}
function unpack(o) {
  if (!o || !o.c || !Array.isArray(o.home) || !Array.isArray(o.m) || !Array.isArray(o.s)) return null;
  const rows3 = (l) => l.map(({ ids, ...rest }) => ({ ...rest, items: ids.map((i) => o.c[i]).filter(Boolean) })).filter((r) => r.items.length);
  const home2 = rows3(o.home), m = rows3(o.m), s = rows3(o.s);
  return withSeen({ at: Number(o.at), seenAt: "", ...o.partial ? { partial: true } : {}, rows: home2, fresh: freshOf(home2), m: { rows: m, fresh: freshOf(m) }, s: { rows: s, fresh: freshOf(s) }, genre: o.genre || {}, lang: o.lang || {}, logo: o.logo || {} });
}
var utf8 = (t2) => {
  let n = t2.length;
  for (let i = 0; i < t2.length; i++) {
    const c = t2.charCodeAt(i);
    if (c > 2047) n += 2;
    else if (c > 127) n += 1;
  }
  return n;
};
function homeStale() {
  const d = readHome();
  return !d || d.partial === true || Date.now() - Number(d.at) > MAX_AGE_MS || d.seenAt !== seenKey();
}
async function fromSnapshot(kino2, tab, left) {
  if (left < 500) return null;
  const ms = Math.min(SNAPSHOT_TIMEOUT_MS, left);
  const run = async () => {
    const r = await kino2.fetch(snapshotUrl(REPO, tab), { timeoutMs: ms });
    return r && r.ok ? snapshotRows(await r.text(), tab) : null;
  };
  const o = await within(kino2, run(), ms, null);
  return o.e || o.late ? null : o.v;
}
async function loadHome({ force = false } = {}) {
  const kino2 = getKino();
  const old = readHome();
  if (old && !force && old.partial !== true && Date.now() - Number(old.at) < MAX_AGE_MS) {
    const d = withSeen(old);
    keep(d);
    return d;
  }
  const partOf = (key) => !old ? null : key === "home" ? { rows: old.rows.filter((r) => r.id !== "seen"), fresh: old.fresh } : old[key];
  const until = Date.now() + limits.loadMs;
  const got = await Promise.all(TABS2.map(([tab]) => fromSnapshot(kino2, tab, until - Date.now())));
  for (let i = 0; i < TABS2.length; i++) {
    const left = until - Date.now();
    if (got[i] || partOf(TABS2[i][1]) || left < LIVE_MIN_MS) continue;
    try {
      const o = await within(kino2, sectionPage(kino2, readSettings(kino2), TABS2[i][0], { untilMs: until }), left, null);
      const page3 = o.e || o.late ? null : o.v;
      got[i] = page3 && page3.rows && page3.rows.length ? page3.rows : null;
    } catch (e) {
      try {
        kino2.log("[latino]", "home live", e && e.code || "error");
      } catch {
      }
    }
  }
  if (!got.some(Boolean) && !old) throw kino2.error("unavailable", "home: no snapshot and no live rows");
  const maps = { genre: {}, lang: {}, logo: {} };
  const parts2 = {};
  TABS2.forEach(([, key], i) => {
    parts2[key] = got[i] ? slim(got[i], maps) : partOf(key) || { rows: [], fresh: [] };
  });
  const ids = new Set([...parts2.home.rows, ...parts2.m.rows, ...parts2.s.rows].flatMap((r) => r.items.map((c) => c.id)));
  const merged = (k) => Object.fromEntries(Object.entries({ ...old ? old[k] : {}, ...maps[k] }).filter(([id12]) => ids.has(id12)));
  const data = withSeen({ at: Date.now(), seenAt: "", rows: parts2.home.rows, fresh: parts2.home.fresh, m: parts2.m, s: parts2.s, genre: merged("genre"), lang: merged("lang"), logo: merged("logo") });
  keep(data);
  return data;
}
function keep(data) {
  memo2 = data;
  const kino2 = getKino();
  try {
    let text5 = JSON.stringify(pack(data));
    for (const n of [6, 4]) {
      if (utf8(text5) <= limits.maxBytes) break;
      text5 = JSON.stringify(pack(data, n));
    }
    if (utf8(text5) <= limits.maxBytes) {
      for (const k of OLD_STD_KEYS) kino2.storage.remove(k);
      kino2.storage.set(KEY4, text5, { ttlMs: KEEP_TTL_MS });
    }
  } catch {
  }
}
function localIds(ref) {
  const d = readHome();
  const r = String(ref || "");
  if (!d || !r) return null;
  const t2 = /^([ms]):(\d{1,10})$/.exec(r);
  const kind = t2 ? t2[1] === "m" ? "movie" : "series" : null;
  for (const row of [...d.rows, ...d.m.rows, ...d.s.rows]) {
    for (const c of row.items) {
      const ids = c.ids;
      if (!ids || !(ids.imdb || ids.tmdb)) continue;
      if (c.ref === r || t2 && c.kind === kind && Number(ids.tmdb) === Number(t2[2])) return { ...ids.imdb ? { imdb: ids.imdb } : {}, ...ids.tmdb ? { tmdb: Number(ids.tmdb) } : {} };
    }
  }
  return null;
}

// src/paywall.js
var isEs = () => langOf() !== "en";
var KOFI = "https://ko-fi.com/xuperplugins";
var CAFECITO = "https://cafecito.app/xuperpluginx";
var session = false;
var isSupporter = () => {
  if (session) return true;
  try {
    return !!kino.storage.get("supporter");
  } catch {
    return false;
  }
};
var enter = () => {
  try {
    kino.storage.set("supporter", JSON.stringify({ at: Date.now() }));
  } catch {
    session = true;
  }
};
var T = {
  es: {
    title: "Latino es especial",
    body: "A diferencia de otros plugins, Latino re\xFAne pel\xEDculas y series en espa\xF1ol latino de varios sitios y las mantiene al d\xEDa para que siempre encuentres una copia que cargue. Mantenerlo cuesta dinero cada mes.",
    pitch: "Apoyar es voluntario: si Latino te sirve, con lo que quieras, desde 1 d\xF3lar, nos ayudas a mantenerlo vivo para ti y para todos.",
    support: "\xBFQuieres apoyar?",
    kofi: "\u2615 Apoyar en Ko-fi",
    cafecito: "\u2615 Apoyar en Cafecito",
    scan: "O escanea el c\xF3digo con tu celular:",
    enter: "Ingresar",
    enterHint: "Puedes entrar ahora, apoyes o no."
  },
  en: {
    title: "Latino is special",
    body: "Unlike other plugins, Latino gathers Spanish-language movies and series from several sites and keeps them up to date so you can always find a copy that loads. Keeping it running costs money every month.",
    pitch: "Support is voluntary: if Latino is useful to you, any amount from 1 dollar helps keep it alive for you and everyone.",
    support: "Want to support?",
    kofi: "\u2615 Support on Ko-fi",
    cafecito: "\u2615 Support on Cafecito",
    scan: "Or scan the code with your phone:",
    enter: "Enter",
    enterHint: "You can come in now, whether you support or not."
  }
};
function paywallView(ctx) {
  const tv = ctx && ctx.device === "tv";
  const w = isEs() ? T.es : T.en;
  const tvKids = [
    { type: "Text", key: "pwSupport", style: "h4", bold: true, textAlign: "center", text: T.es.support, textEn: T.en.support },
    { type: "Text", key: "pwPitch", style: "p", textAlign: "center", text: T.es.pitch, textEn: T.en.pitch },
    { type: "ElevatedButton", key: "pwEnter", autofocus: true, labelText: T.es.enter, labelTextEn: T.en.enter, onPressed: "pwEnter" },
    { type: "Text", key: "pwScan", style: "caption", color: "muted", textAlign: "center", text: w.scan },
    { type: "Row", key: "pwQrs", mainAxisAlignment: "center", gap: 24, children: [
      { type: "Column", key: "pwQrK", crossAxisAlignment: "center", gap: 4, children: [
        { type: "QrImage", key: "pwQr", value: KOFI, size: "medium" },
        { type: "Text", key: "pwUrl", style: "caption", color: "muted", text: "Ko-fi" }
      ] },
      { type: "Column", key: "pwQrC", crossAxisAlignment: "center", gap: 4, children: [
        { type: "QrImage", key: "pwQr2", value: CAFECITO, size: "medium" },
        { type: "Text", key: "pwUrl2", style: "caption", color: "muted", text: "Cafecito" }
      ] }
    ] }
  ];
  const children = [
    { type: "Image", key: "pwMark", url: LOGO, aspect: LOGO_ASPECT, fit: "contain", h: 48, alt: "Latino", altEn: "Latino" },
    { type: "Text", key: "pwTitle", style: "h2", bold: true, textAlign: "center", text: T.es.title, textEn: T.en.title },
    { type: "Text", key: "pwBody", style: "p", textAlign: "center", text: T.es.body, textEn: T.en.body },
    { type: "Card", key: "pwSupportCard", variant: "outlined", children: [{ type: "Column", key: "pwSupportIn", padding: 16, gap: 12, crossAxisAlignment: "center", children: [
      { type: "Text", key: "pwSupport", style: "h4", bold: true, textAlign: "center", text: T.es.support, textEn: T.en.support },
      { type: "Text", key: "pwPitch", style: "p", textAlign: "center", text: T.es.pitch, textEn: T.en.pitch },
      { type: "ElevatedButton", key: "pwKofi", labelText: T.es.kofi, labelTextEn: T.en.kofi, onPressed: "pwKofi" },
      { type: "ElevatedButton", key: "pwCafecito", labelText: T.es.cafecito, labelTextEn: T.en.cafecito, onPressed: "pwCafecito" }
    ] }] },
    { type: "ElevatedButton", key: "pwEnter", labelText: T.es.enter, labelTextEn: T.en.enter, onPressed: "pwEnter" },
    { type: "Text", key: "pwEnterHint", style: "caption", color: "muted", textAlign: "center", text: T.es.enterHint, textEn: T.en.enterHint }
  ];
  return {
    type: "Scaffold",
    // TV: no app bar of the plugin's (Kino's own bar, with its close, is shown instead). Kino < 1.1.2 drops the D-pad focus
    // when the enter button turns busy and it lands on the screen's first stop: with the plugin's X there a second OK closed it.
    ...tv ? {} : { appBar: {
      type: "AppBar",
      title: "Latino",
      mergeWithKinoBar: true,
      dense: true,
      leading: { type: "IconButton", icon: "close", onPressed: "close_screen", labelText: "Cerrar", labelTextEn: "Close" }
    } },
    body: { type: "SingleChildScrollView", key: "paywall", children: [{ type: "Column", key: "pwCol", crossAxisAlignment: "center", padding: 24, gap: 16, children: tv ? tvKids : children }] }
  };
}

// src/panel/ids.js
var WRAPPED = "plg1:latino:";
function plainRef(ref) {
  if (typeof ref !== "string") return "";
  if (!ref.startsWith(WRAPPED)) return ref;
  const b64 = ref.slice(WRAPPED.length);
  if (!/^[A-Za-z0-9_-]+$/.test(b64)) return ref;
  try {
    const bin = atob(b64.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64.length + 3) % 4));
    const j = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    return j && typeof j.r === "string" ? j.r : ref;
  } catch (_) {
    return ref;
  }
}
function episodeOf(ctx) {
  if (!ctx || ctx.kind !== "episode") return null;
  const m = /^e:(\d+):(\d+):(\d+)$/.exec(plainRef(ctx.ref));
  if (m) return { id: Number(m[1]), season: Number(m[2]), episode: Number(m[3]) };
  const id12 = ctx.ids && ctx.ids.tmdb;
  return Number.isInteger(id12) && Number.isInteger(ctx.season) && Number.isInteger(ctx.episode) ? { id: id12, season: ctx.season, episode: ctx.episode } : null;
}
function titleTmdbId(ctx) {
  if (!ctx) return null;
  const at = episodeOf(ctx);
  if (at) return at.id;
  return ctx.ids && ctx.ids.tmdb || null;
}

// src/panel/copy.js
var STALLS_HINT_AT = 3;
var NETWORK_KEY = { wifi: "netWifi", ethernet: "netEthernet", cellular: "netCellular", other: "netOther" };
var text = (p) => ({ type: "text", text: p.es, textEn: p.en });
var LABEL_MAX = 200;
var isNum = (n) => typeof n === "number" && Number.isFinite(n);
function fromLabel(label3) {
  const parts2 = typeof label3 === "string" ? label3.split(" \xB7 ") : [];
  if (parts2.length < 2 || parts2.length > 3) return {};
  const lang = LANGS.find((id12) => t(id12, { lang: "es" }) === parts2[0] || t(id12, { lang: "en" }) === parts2[0]);
  if (!lang) return {};
  const tail = parts2[parts2.length - 1].split(" ");
  const quality = /^\d{3,4}p$/.test(tail[tail.length - 1]) ? tail.pop() : null;
  return { parsed: true, lang, site: parts2.length === 3 ? parts2[1] : null, server: tail.join(" ") || null, quality };
}
function copyTab(kino2, ctx) {
  const playing = ctx && ctx.playing || {};
  const stats = ctx && ctx.stats || {};
  const lines = [];
  const rows3 = playing.lang || playing.server || playing.quality ? playing : fromLabel(playing.label);
  if (!rows3.parsed && playing.label) {
    const l = String(playing.label).slice(0, LABEL_MAX);
    lines.push({ type: "text", text: l, textEn: l });
  }
  if (LANGS.includes(rows3.lang)) lines.push(text(both("copyLang", { v: (l) => t(rows3.lang, { lang: l }) })));
  if (rows3.site) lines.push(text(both("copySite", { v: String(rows3.site).slice(0, LABEL_MAX) })));
  if (rows3.server) lines.push(text(both("copyServer", { v: String(SERVER_LABEL[rows3.server] || rows3.server).slice(0, LABEL_MAX) })));
  if (rows3.quality) lines.push(text(both("copyQuality", { v: String(rows3.quality).slice(0, LABEL_MAX) })));
  const last = (ctx && ctx.ref ? readLast(kino2, plainRef(ctx.ref)) : null) || readLatest(kino2);
  if (last && last.total > 0) {
    if (playing.label && last.chosen && last.chosen !== String(playing.label)) lines.push(text(both("copyManual", { v: last.chosen.slice(0, 100) })));
    else lines.push(text(last.total === 1 ? both("copyChosenOne") : both("copyChosen", { n: last.total })));
  }
  if (!lines.length) lines.push(text(both("copyNoInfo")));
  const elements = [{ type: "card", title: t("nowPlaying", { lang: "es" }), titleEn: t("nowPlaying", { lang: "en" }), children: lines }];
  const statLines = [];
  if (isNum(stats.width) && isNum(stats.height)) statLines.push(text(both("statResolution", { v: `${stats.width}x${stats.height}` })));
  if (stats.network) {
    const key = NETWORK_KEY[stats.network] || "netOther";
    statLines.push(text(both("statNetwork", { v: (l) => t(key, { lang: l }) })));
  }
  if (isNum(stats.stallsThisSession)) statLines.push(text(both("statStalls", { v: stats.stallsThisSession })));
  elements.push(...statLines);
  if (isNum(stats.stallsThisSession) && stats.stallsThisSession >= STALLS_HINT_AT) {
    const m = both("stallsHint", { n: stats.stallsThisSession });
    elements.push({ type: "status", text: m.es, textEn: m.en });
  }
  return { elements, refreshMs: 5e3 };
}

// src/panel/summary.js
var MAX_OVERVIEW = 150;
var cut = (s) => s.length <= MAX_OVERVIEW ? s : s.slice(0, MAX_OVERVIEW - 1).trimEnd() + "\u2026";
var text2 = (p) => ({ type: "text", text: p.es, textEn: p.en });
async function summaryTab(kino2, ctx, { untilMs } = {}) {
  const id12 = titleTmdbId(ctx);
  if (!ctx || ctx.kind === "live" || !id12 || typeof kino2.tmdb !== "function") return null;
  const s = await summaryOf(kino2, ctx.kind === "episode" ? "tv" : "movie", id12, { untilMs });
  if (!s) return null;
  const col = [];
  const head = [];
  if (s.rating != null) head.push(both("sumRating", { v: s.rating }));
  if (s.genres.length) head.push({ es: s.genres.join(", "), en: s.genres.join(", ") });
  if (head.length) col.push(text2({ es: head.map((h) => h.es).join(" \xB7 "), en: head.map((h) => h.en).join(" \xB7 ") }));
  if (s.overview) col.push({ type: "text", text: cut(s.overview) });
  if (s.cast.length) col.push(text2(both("sumCast", { v: s.cast.join(", ") })));
  if (!col.length) return null;
  return { elements: col };
}

// src/panel/avail.js
var PANEL_EMB = "pa2:emb:";
var PANEL_AVAIL = "pa2:avail:";
var PANEL_TTL_MS = 6 * 3600 * 1e3;
var BUDGET_MS = 12e3;
var SETTLE_MS = 1500;
var text3 = (m) => ({ type: "text", text: m.es, textEn: m.en });
var status = (m) => ({ type: "status", text: m.es, textEn: m.en });
var pair = (f) => ({ es: f("es"), en: f("en") });
var siteLabel = (id12) => (sourceById(id12) || {}).name || id12;
async function availTab(kino2, ctx, { untilMs } = {}) {
  const tmdbId = titleTmdbId(ctx);
  if (!tmdbId) return { elements: [status(both("availNoTmdb"))] };
  const isMovie = ctx.kind === "movie";
  const at = episodeOf(ctx);
  const season = at ? at.season : ctx.season ?? null;
  const episode = at ? at.episode : ctx.episode ?? null;
  const end = Math.min(untilMs ?? Infinity, Date.now() + BUDGET_MS);
  const settings = readSettings(kino2);
  const enabled = normalizeSettings({ enabled: settings.enabled }).enabled;
  const title = await titleContext(kino2, { kind: isMovie ? "movie" : "tv", tmdbId, season, episode }, { untilMs: end });
  let partial = false;
  const elements = [];
  if (isMovie || season != null && episode != null) {
    if (!isMovie) elements.push({ type: "text", text: `T${season} \xB7 E${episode}`, textEn: `S${season} \xB7 E${episode}` });
    const phaseMs = Math.max(1e3, end - Date.now() - SETTLE_MS);
    const { embeds, failed, answered } = await listEmbedsDetailed(kino2, title, { enabled, phaseMs, cachePrefix: PANEL_EMB, ttlMs: PANEL_TTL_MS, call: requestPool(PANEL_CALL_REQUESTS) });
    if (failed.length) partial = true;
    const bySite = /* @__PURE__ */ new Map();
    for (const e of embeds) {
      if (!bySite.has(e.source)) bySite.set(e.source, /* @__PURE__ */ new Set());
      bySite.get(e.source).add(e.lang);
    }
    for (const [id12, langs] of bySite) {
      const ordered = LANGS.filter((l) => langs.has(l));
      elements.push(text3(pair((l) => `${siteLabel(id12)}: ${ordered.map((x) => t(x, { lang: l })).join(", ")}`)));
    }
    for (const id12 of answered) {
      if (!bySite.has(id12)) elements.push(text3(pair((l) => `${siteLabel(id12)}: ${t(isMovie ? "availNoTitle" : "availNoEpisode", { lang: l })}`)));
    }
    if (!bySite.size && !partial) elements.push(text3(both("availNone")));
  }
  if (!isMovie) {
    try {
      const { episodes: episodes2 } = await episodeList(kino2, tmdbId, { untilMs: end });
      const seasons = [...new Set(episodes2.map((e) => e.season))];
      const gone = await missingSeasons(kino2, title, seasons, { enabled, untilMs: end, cachePrefix: PANEL_AVAIL });
      if (gone.length) elements.push(text3(both("availSeasons", { v: gone.join(", ") })));
      if (season != null && gone.includes(season)) elements.push(text3(both("availSeasonGone")));
    } catch (e) {
      partial = true;
      try {
        kino2.log("[latino]", "panel avail", e && e.code || "error");
      } catch (_) {
      }
    }
  }
  if (partial || Date.now() >= end) elements.push(status(both("availPartial")));
  if (!elements.length) elements.push(text3(both("availNone")));
  return { elements };
}

// src/panel/prefs.js
var MAX_VALUE_CHARS = 500;
var AVOID = "avoid.";
var LANG_KEY = { lat: "langLat", esp: "langEsp", sub: "langSub" };
var PANEL_QUALITIES = QUALITIES.filter((q) => q !== "2160p");
var SIMPLE_KEYS = ["preferred", "maxQuality"];
var serverIds2 = () => Object.keys(SERVER_LABEL);
var allKeys = () => [...SIMPLE_KEYS, ...serverIds2().map((s) => AVOID + s)];
var label2 = (m) => ({ label: m.es, labelEn: m.en });
var bool2 = (v) => v === true || v === "true";
function qualityLabel(q) {
  if (q === "auto") return both("qAuto");
  return q === "480p" ? both("qUpTo480") : both("qUpTo", { v: q });
}
function prefsTab(kino2, ctx) {
  const panelValues = ctx && ctx.values && ctx.values.plugin || {};
  const current = readSettings(kino2);
  const quality = current.maxQuality === "auto" ? both("prefAutoQ") : both("prefUpTo", { v: current.maxQuality });
  const parts2 = [
    both("prefFirst", { v: (l) => t(LANG_KEY[current.preferred], { lang: l }) }),
    quality
  ];
  if (current.avoid.length) parts2.push(both("prefAvoidList", { v: current.avoid.map((id12) => SERVER_LABEL[id12] || id12).join(", ") }));
  const now = both("prefNow", { v: (l) => parts2.map((p) => p[l]).join(" \xB7 ") });
  const wins = both("prefWins");
  const elements = [
    { type: "text", text: now.es, textEn: now.en },
    { type: "text", text: wins.es, textEn: wins.en },
    {
      type: "select",
      key: "preferred",
      scope: "plugin",
      autoSave: true,
      ...label2(both("prefPreferred")),
      value: LANGS.includes(panelValues.preferred) ? panelValues.preferred : current.preferred,
      options: LANGS.map((l) => ({ value: l, ...label2(both(LANG_KEY[l])) }))
    },
    {
      type: "select",
      key: "maxQuality",
      scope: "plugin",
      autoSave: true,
      ...label2(both("prefMaxQuality")),
      value: PANEL_QUALITIES.includes(panelValues.maxQuality) ? panelValues.maxQuality : current.maxQuality,
      options: PANEL_QUALITIES.map((q) => ({ value: q, ...label2(qualityLabel(q)) }))
    }
  ];
  const hint = both("prefAvoidHint");
  for (const id12 of serverIds2()) {
    const key = AVOID + id12;
    const on = key in panelValues ? bool2(panelValues[key]) : current.avoid.includes(id12);
    elements.push({ type: "toggle", key, scope: "plugin", autoSave: true, value: on, ...label2(both("prefAvoid", { v: SERVER_LABEL[id12] })), hint: hint.es, hintEn: hint.en });
  }
  const confirm = both("prefResetConfirm");
  elements.push({ type: "button", key: "reset", ...label2(both("prefReset")), confirm: confirm.es, confirmEn: confirm.en });
  const note = both("prefApplies");
  elements.push({ type: "status", text: note.es, textEn: note.en });
  return { elements };
}
function patchOf(panelValues, stored) {
  const patch = {};
  if (LANGS.includes(panelValues.preferred)) patch.preferred = panelValues.preferred;
  if (PANEL_QUALITIES.includes(panelValues.maxQuality)) patch.maxQuality = panelValues.maxQuality;
  const avoid = new Set(stored.avoid);
  let touched = false;
  for (const id12 of serverIds2()) {
    const key = AVOID + id12;
    if (!(key in panelValues)) continue;
    touched = true;
    if (bool2(panelValues[key])) avoid.add(id12);
    else avoid.delete(id12);
  }
  if (touched) patch.avoid = [...avoid];
  return patch;
}
function reconcile(kino2, ctx) {
  try {
    const panelValues = ctx && ctx.values && ctx.values.plugin;
    if (!panelValues || typeof panelValues !== "object") return;
    if (!allKeys().some((k) => k in panelValues)) {
      clearPrefs(kino2);
      return;
    }
    const stored = readPrefs(kino2);
    const patch = patchOf(panelValues, stored);
    const differs = Object.keys(patch).some((k) => JSON.stringify(patch[k]) !== JSON.stringify(k === "avoid" ? stored.avoid : stored[k]));
    if (differs) writePrefs(kino2, patch);
  } catch (_) {
  }
}
function prefsAction(kino2, ev, ctx) {
  const key = ev && ev.key;
  if (key === "reset" && ev.trigger === "press") {
    clearPrefs(kino2);
    const values = Object.fromEntries(allKeys().map((k) => [k, null]));
    return { values, save: allKeys() };
  }
  if (!ev || ev.trigger !== "change" || typeof key !== "string") return null;
  const value = ev.value;
  if (typeof value === "string" && value.length > MAX_VALUE_CHARS) return null;
  let patch;
  if (key === "preferred" && LANGS.includes(value)) patch = { preferred: value };
  else if (key === "maxQuality" && PANEL_QUALITIES.includes(value)) patch = { maxQuality: value };
  else if (key.startsWith(AVOID) && serverIds2().includes(key.slice(AVOID.length)) && (typeof value === "boolean" || value === "true" || value === "false")) {
    const id12 = key.slice(AVOID.length);
    const avoid = new Set(readPrefs(kino2).avoid);
    if (bool2(value)) avoid.add(id12);
    else avoid.delete(id12);
    patch = { avoid: [...avoid] };
  } else return null;
  writePrefs(kino2, patch);
  return { values: { [key]: value }, save: [key], message: t("prefSaved", { lang: ctx && typeof ctx.lang === "string" && ctx.lang.toLowerCase().startsWith("en") ? "en" : "es" }) };
}

// src/panel/next.js
var PROBE_MS = 2500;
var PHASE_MS2 = 6e3;
var TITLE_MAX = 60;
var inflight = /* @__PURE__ */ new Map();
var line = (m) => ({ type: "text", text: m.es, textEn: m.en });
async function seasonEpisodes(kino2, id12, season, untilMs) {
  const s = await tmdb(kino2, `/tv/${id12}/season/${season}`, { language: "es-MX" }, { untilMs });
  return s && Array.isArray(s.episodes) ? s.episodes : null;
}
var tailOf = (ep) => {
  const name12 = typeof ep.name === "string" && ep.name ? ` \xAB${ep.name.slice(0, TITLE_MAX)}\xBB` : "";
  const mins = Number.isFinite(ep.runtime) && ep.runtime > 0 ? ` \xB7 ${Math.round(ep.runtime)} min` : "";
  return name12 + mins;
};
async function nextEpisode(kino2, at, untilMs) {
  const eps = await seasonEpisodes(kino2, at.id, at.season, untilMs);
  if (!eps) return null;
  const same = eps.find((e) => e.episode_number === at.episode + 1);
  if (same) return { season: at.season, ep: same, nextSeason: false };
  try {
    const more = await seasonEpisodes(kino2, at.id, at.season + 1, untilMs);
    const first = more && more.filter((e) => e.episode_number >= 1).sort((a, b) => a.episode_number - b.episode_number)[0];
    return first ? { season: at.season + 1, ep: first, nextSeason: true } : { end: at.season };
  } catch (e) {
    return e && e.code === "not_found" ? { end: at.season } : null;
  }
}
function lookup(kino2, id12, season, episode, untilMs) {
  const key = `${PANEL_EMB}tv:${id12}:${season}:${episode}`;
  if (!inflight.has(key)) {
    const run = (async () => {
      const title = await titleContext(kino2, { kind: "tv", tmdbId: id12, season, episode }, { untilMs });
      const enabled = normalizeSettings({ enabled: readSettings(kino2).enabled }).enabled;
      return listEmbedsDetailed(kino2, title, { enabled, phaseMs: PHASE_MS2, cachePrefix: PANEL_EMB, ttlMs: PANEL_TTL_MS, call: requestPool(PANEL_CALL_REQUESTS) });
    })().finally(() => inflight.delete(key));
    inflight.set(key, run);
  }
  return inflight.get(key);
}
function availabilityLine(r) {
  const spanish = [...new Set(r.embeds.filter((e) => e.lang === "lat" || e.lang === "esp").map((e) => e.source))];
  if (spanish.length) return line(both("nextSpanish", { v: spanish.map(siteLabel).join(", ") }));
  if (r.embeds.length) return line(both("nextSubOnly"));
  return r.failed.length || !r.answered.length ? null : line(both("nextNone"));
}
var why = (kino2, reason) => {
  try {
    kino2.log("[latino]", "strip", reason);
  } catch (_) {
  }
};
async function nextStrip(kino2, ctx, { untilMs = Date.now() + 6e3, probeMs = PROBE_MS } = {}) {
  try {
    if (!ctx || ctx.kind !== "episode") return [];
    if (!kino2 || typeof kino2.tmdb !== "function") {
      why(kino2, "no_tmdb");
      return [];
    }
    const at = episodeOf(ctx);
    if (!at) {
      why(kino2, "no_position");
      return [];
    }
    const next = await nextEpisode(kino2, at, untilMs);
    if (!next) {
      why(kino2, "no_season_data");
      return [];
    }
    if (next.end) return [line(both("nextEnd", { s: next.end }))];
    const num = next.ep.episode_number;
    const head = line(both(next.nextSeason ? "nextSeason" : "nextEp", { s: next.season, e: num, tail: tailOf(next.ep) }));
    const r = await within(kino2, lookup(kino2, at.id, next.season, num, untilMs), Math.max(0, Math.min(probeMs, untilMs - Date.now())), null);
    if (r.late) return [head, line(both("nextChecking"))];
    if (r.e || !r.v) {
      why(kino2, "lookup_" + (r.e && r.e.code || "failed"));
      return [head];
    }
    const avail = availabilityLine(r.v);
    return avail ? [head, avail] : [head];
  } catch (e) {
    why(kino2, "error_" + (e && e.code || "unknown"));
    return [];
  }
}

// src/panel/fail.js
var AREA = "panel_bad_copy";
var KIND_KEY = { timeout: "failTimeout", network: "failNetwork", not_found: "failNotFound", unavailable: "failUnavailable" };
var MAX_TRIED = 5;
var text4 = (m) => ({ type: "text", text: m.es, textEn: m.en });
var status2 = (m) => ({ type: "status", text: m.es, textEn: m.en });
function recordPlayerEvent(kino2, ev, ctx) {
  try {
    if (!ev || ev.type !== "failed" && ev.type !== "copyChanged") return;
    pushEvent(kino2, { t: Date.now(), type: ev.type, kind: ev.kind, label: ev.label, ref: ctx && ctx.ref });
  } catch (_) {
  }
}
function failTab(kino2, ctx) {
  const events = readEvents(kino2, ctx && ctx.ref);
  const failures = events.filter((e) => e.type === "failed");
  const last = failures[failures.length - 1];
  const elements = [];
  if (last) {
    elements.push(text4(both(KIND_KEY[last.kind] || "failGeneric")));
    const tried = [...new Set(events.filter((e) => e.label).map((e) => e.label))].slice(-MAX_TRIED);
    if (tried.length) elements.push(text4(both("failTried", { v: tried.join(", ") })));
  } else {
    elements.push(status2(both("failAllGood")));
  }
  elements.push(text4(both("failTips")));
  elements.push(text4(both("failHowTo")));
  const confirm = both("failReportConfirm");
  const label3 = both("failReport");
  elements.push({ type: "button", key: "report", label: label3.es, labelEn: label3.en, confirm: confirm.es, confirmEn: confirm.en });
  return { elements };
}
function failAction(kino2, ev, ctx) {
  if (!ev || ev.key !== "report" || ev.trigger !== "press") return null;
  const lang = ctx && typeof ctx.lang === "string" && ctx.lang.toLowerCase().startsWith("en") ? "en" : "es";
  const say = (key) => ({ message: both(key)[lang] });
  const report = kino2 && kino2.log && kino2.log.report;
  if (typeof report !== "function") return say("failReportOff");
  const ref = ctx && ctx.ref;
  if (wasReported(kino2, ref)) return say("failAlready");
  const events = readEvents(kino2, ref);
  const failures = events.filter((e) => e.type === "failed");
  const kind = (failures[failures.length - 1] || {}).kind;
  try {
    report(AREA, Object.prototype.hasOwnProperty.call(KIND_KEY, kind) ? kind : "unknown");
  } catch (_) {
    return say("failReportOff");
  }
  markReported(kino2, ref);
  return say("failReported");
}

// src/panel/index.js
var TITLE_MAX2 = 60;
var DEFAULT_TAB = "copy";
var TABS3 = [
  { id: "copy", label: "tabCopy", when: () => true, load: async (kino2, ctx) => copyTab(kino2, ctx) },
  { id: "summary", label: "tabSummary", when: (kino2, ctx) => ctx.kind !== "live" && !!titleTmdbId(ctx) && typeof kino2.tmdb === "function", load: (kino2, ctx, dl) => summaryTab(kino2, ctx, { untilMs: dl.end }) },
  { id: "avail", label: "tabAvail", when: (kino2, ctx) => ctx.kind !== "live", load: (kino2, ctx, dl) => availTab(kino2, ctx, { untilMs: dl.end }) },
  { id: "prefs", label: "tabPrefs", when: () => true, load: (kino2, ctx) => prefsTab(kino2, ctx) },
  { id: "fail", label: "tabFail", when: () => true, load: (kino2, ctx) => failTab(kino2, ctx) }
];
async function panel(ctx) {
  const kino2 = globalThis.kino;
  ctx = ctx || {};
  const dl = callDeadline(kino2, "panel");
  reconcile(kino2, ctx);
  const available = TABS3.filter((x) => x.when(kino2, ctx));
  const active = available.find((x) => x.id === ctx.tab) || available.find((x) => x.id === DEFAULT_TAB);
  const strip = nextStrip(kino2, ctx, { untilMs: Math.min(dl.end, Date.now() + 6e3) }).catch(() => []);
  let body = null;
  try {
    if (active.load) body = await active.load(kino2, ctx, dl);
  } catch (e) {
    try {
      kino2.log("[latino]", "panel tab", active.id, e && e.code || "error");
    } catch (_) {
    }
  }
  if (!body || !Array.isArray(body.elements)) {
    const m = both("tabError");
    body = { elements: [{ type: "status", text: m.es, textEn: m.en }] };
  }
  const title = String(ctx.title || t("panelTitle", { lang: "es" })).slice(0, TITLE_MAX2);
  const out = {
    title,
    titleEn: title,
    presentation: ctx.device === "tv" ? "panel" : "modal",
    tabs: available.map((x) => ({ id: x.id, label: t(x.label, { lang: "es" }), labelEn: t(x.label, { lang: "en" }) })),
    tab: active.id,
    elements: [...await strip, ...body.elements]
  };
  if (active.id === "copy" && body.refreshMs) out.refreshMs = body.refreshMs;
  return out;
}
async function panelAction(ev, ctx) {
  try {
    const kino2 = globalThis.kino;
    return prefsAction(kino2, ev, ctx) || failAction(kino2, ev, ctx);
  } catch (_) {
    return null;
  }
}
async function playerEvent(ev, ctx) {
  try {
    reconcile(globalThis.kino, ctx);
  } catch (_) {
  }
  recordPlayerEvent(globalThis.kino, ev, ctx);
  return null;
}

// src/trailer.js
var TT = /^tt\d{5,10}$/;
var MATCH_MS = 4e3;
async function lookup2(ref) {
  const kino2 = globalThis.kino;
  const r = String(ref || "");
  const t2 = /^([ms]):(\d{1,10})$/.exec(r);
  const site = t2 ? null : parseSiteRef(r);
  if (!t2 && !site) return null;
  const ids = localIds(r) || {};
  let id12 = TT.test(String(ids.imdb || "")) ? ids.imdb : null;
  if (!id12) {
    const tmdb2 = t2 ? Number(ids.tmdb || t2[2]) : Number(ids.tmdb) || await tmdbIdFor(kino2, site, { untilMs: Date.now() + MATCH_MS });
    if (!(tmdb2 > 0)) return null;
    const kind = (t2 ? t2[1] === "s" : site.kind === "tv") ? "series" : "movie";
    const f = await kino2.plugins.call("imdb", "fromTmdb", { tmdb: tmdb2, kind });
    id12 = f && f.id;
  }
  if (!id12) return null;
  const a = await kino2.plugins.call("imdb", "trailer", { id: id12 });
  if (!a) return null;
  const sources = Array.isArray(a.sources) && a.sources.length ? a.sources : a.url ? [{ url: a.url, ...a.mime ? { mime: a.mime } : {} }] : [];
  if (!sources.length) return null;
  return {
    sources,
    ...Number(a.expiresInSeconds) > 0 ? { expiresInSeconds: Number(a.expiresInSeconds) } : {},
    ...a.thumbnail ? { thumbnail: a.thumbnail } : {},
    ...a.name ? { title: a.name } : {}
  };
}
async function trailer(ref) {
  try {
    return await lookup2(ref);
  } catch {
    return null;
  }
}

// src/std/catalog.js
var CATALOG_MAX = 40;
var CATALOG_EPISODES_MAX = 500;
var OVERVIEW_MAX2 = 300;
var HTTPS3 = /^https:\/\//;
function catalogItems(found) {
  const out = [];
  const list12 = Array.isArray(found) ? found : found && Array.isArray(found.items) ? found.items : [];
  for (const it of list12) {
    if (out.length >= CATALOG_MAX) break;
    if (!it || typeof it.id !== "string" || !it.id || typeof it.ref !== "string" || !it.ref || typeof it.title !== "string" || !it.title) continue;
    const item3 = { id: it.id, ref: it.ref, title: it.title, kind: typeof it.kind === "string" && it.kind ? it.kind : "movie" };
    if (typeof it.poster === "string" && HTTPS3.test(it.poster)) item3.poster = it.poster;
    if (typeof it.backdrop === "string" && HTTPS3.test(it.backdrop)) item3.backdrop = it.backdrop;
    if (it.year !== void 0 && it.year !== null && String(it.year)) item3.year = String(it.year);
    if (typeof it.overview === "string" && it.overview.trim()) item3.overview = it.overview.trim().slice(0, OVERVIEW_MAX2);
    const tmdb2 = it.ids && Number.isInteger(it.ids.tmdb) ? it.ids.tmdb : Number.isInteger(it.tmdb) ? it.tmdb : 0;
    if (tmdb2 > 0) item3.tmdb = tmdb2;
    out.push(item3);
  }
  return out;
}
function catalogQuery(arg) {
  const q = String(arg && arg.q || "").trim().slice(0, 200);
  const type = arg && (arg.type === "movie" || arg.type === "series") ? arg.type : "any";
  const tmdbId = arg && Number.isInteger(arg.tmdb) && arg.tmdb > 0 ? arg.tmdb : 0;
  return { q, type, season: 0, episode: 0, tmdbId, year: 0, originalTitle: "", altTitles: [], cursor: null };
}
function catalogDoor(search3) {
  return async (arg) => {
    const query = catalogQuery(arg);
    if (!query.q) return [];
    return catalogItems(await search3(query));
  };
}
function wholeNumber(v) {
  if (Number.isInteger(v)) return v;
  if (typeof v === "string" && /^\s*\d+\s*$/.test(v)) return parseInt(v, 10);
  return null;
}
function catalogEpisodes(list12) {
  const rows3 = Array.isArray(list12) ? list12 : list12 && Array.isArray(list12.episodes) ? list12.episodes : [];
  const out = [];
  for (const e of rows3) {
    if (!e) continue;
    const number = wholeNumber(e.number);
    if (number === null || number < 1 || typeof e.ref !== "string" || !e.ref) continue;
    const season = e.season === void 0 || e.season === null ? 1 : wholeNumber(e.season);
    if (season === null || season < 0) continue;
    const row = { season, number, ref: e.ref };
    if (typeof e.title === "string" && e.title) row.title = e.title;
    out.push(row);
  }
  return out.length > CATALOG_EPISODES_MAX ? out.slice(-CATALOG_EPISODES_MAX) : out;
}
function catalogEpisodesDoor(episodes2) {
  return async (arg) => {
    const ref = arg && typeof arg.ref === "string" ? arg.ref.trim() : "";
    if (!ref) return [];
    return catalogEpisodes(await episodes2(ref));
  };
}

// src/plugin.js
var getKino2 = () => globalThis.kino;
var notFound = (kino2, detail) => kino2.error("not_found", detail, { userMessage: t("notFound", kino2) });
var TMDB_FAILURES = /* @__PURE__ */ new Set(["timeout", "network", "unavailable", "rate_limited"]);
var tmdbFailure = (kino2, e) => e && TMDB_FAILURES.has(e.code) ? kino2.error("unavailable", "tmdb: " + e.code, { userMessage: t("tmdbDown", kino2) }) : e;
var RESOLVE_RESERVE_MS = 1e4;
async function search2(query) {
  const kino2 = getKino2();
  if (!isSupporter()) return [];
  const q = typeof query === "string" ? query : query && query.q || "";
  if (query && typeof query === "object" && query.within) {
    const dl2 = callDeadline(kino2, "scopedSearch");
    return searchWithin(kino2, readSettings(kino2), query.within, q, query.cursor, { untilMs: dl2.end });
  }
  const dl = callDeadline(kino2, "search");
  let fallback = null;
  const startFallback = () => {
    fallback = fallback || searchSites(kino2, readSettings(kino2), q, { untilMs: dl.end - 500 });
  };
  let items;
  try {
    items = await searchTitles(kino2, q, { untilMs: dl.end, onFirstFailure: startFallback });
  } catch (e) {
    kino2.log("[latino]", "search tmdb", e && e.code || "error");
    startFallback();
    const found = await fallback;
    if (!found.length) throw tmdbFailure(kino2, e);
    items = found;
  }
  const lean = query && (query.type === "movie" || query.type === "series") ? query.type : null;
  const sorted = lean ? [...items.filter((i) => i.kind === lean), ...items.filter((i) => i.kind !== lean)] : items;
  return sorted.slice(0, 100);
}
var HOME_KEY = "home1";
var HOME_STALE_MS = 12 * 3600 * 1e3;
var HOME_CACHE_MAX = 60 * 1024;
var HOME_GUARD_MS = 12e3;
function saveHome(kino2, rows3) {
  try {
    for (let per = 20; per >= 4; per -= 4) {
      const text5 = JSON.stringify({ at: Date.now(), rows: rows3.map((r) => ({ ...r, items: r.items.slice(0, per) })) });
      if (text5.length <= HOME_CACHE_MAX) {
        kino2.storage.set(HOME_KEY, text5, { ttlMs: HOME_STALE_MS });
        return;
      }
    }
  } catch (_) {
  }
}
function savedHome(kino2) {
  try {
    const s = JSON.parse(kino2.storage.get(HOME_KEY) || "null");
    return s && Array.isArray(s.rows) && s.rows.length && Date.now() - s.at < HOME_STALE_MS ? s.rows : null;
  } catch (_) {
    return null;
  }
}
async function guardAfter(kino2, ms) {
  for (let left = ms; left > 0; left -= 4500) await kino2.sleep(Math.min(left, 4500));
  return null;
}
async function home() {
  const kino2 = getKino2();
  if (!isSupporter()) return [];
  const settings = readSettings(kino2);
  if (!settings.homeRows) return [];
  const saved = savedHome(kino2);
  const fresh = buildRows(kino2, settings, HOME_ROWS, { untilMs: callDeadline(kino2, "home").end }).then((rows4) => {
    if (rows4.length) saveHome(kino2, rows4);
    return rows4;
  });
  let rows3;
  try {
    rows3 = saved ? await Promise.race([fresh, guardAfter(kino2, HOME_GUARD_MS)]) : await fresh;
  } catch (e) {
    if (saved) return saved;
    throw e;
  }
  fresh.catch(() => {
  });
  return rows3 && rows3.length ? rows3 : saved || rows3 || [];
}
async function browse(ref, cursor) {
  const kino2 = getKino2();
  return browsePage(kino2, readSettings(kino2), ref, cursor, { untilMs: callDeadline(kino2, "browse").end });
}
async function section(arg) {
  const kino2 = getKino2();
  return sectionPage(kino2, readSettings(kino2), arg && arg.tab, { untilMs: callDeadline(kino2, "section").end });
}
async function categories() {
  return categoryTiles(getKino2());
}
var tmdbRef = (ref, prefix) => {
  const m = new RegExp(`^${prefix}:(\\d{1,10})$`).exec(ref);
  return m ? Number(m[1]) : null;
};
async function episodes(ref) {
  const kino2 = getKino2();
  const untilMs = callDeadline(kino2, "episodes").end;
  let id12 = tmdbRef(String(ref || ""), "s");
  if (id12 == null) {
    const site = parseSiteRef(ref);
    if (!site || site.kind !== "tv") throw notFound(kino2, "not a series ref");
    id12 = await tmdbIdFor(kino2, site, { untilMs });
    if (id12 == null) throw notFound(kino2, "series not on TMDB");
  }
  let out;
  try {
    out = await episodeList(kino2, id12, { untilMs });
  } catch (e) {
    kino2.log("[latino]", "episodes tmdb", e && e.code || "error");
    throw tmdbFailure(kino2, e);
  }
  out = await markUnavailable(kino2, id12, out, untilMs);
  return { ...out, series: { ...out.series, ids: { tmdb: id12 } } };
}
async function markUnavailable(kino2, tmdbId, out, untilMs) {
  try {
    const seasons = [...new Set(out.episodes.map((e) => e.season))];
    if (!seasons.length) return out;
    const title = await titleContext(kino2, { kind: "tv", tmdbId }, { untilMs: untilMs - 3e3 });
    const { enabled } = readSettings(kino2);
    return markEpisodes(kino2, out, await missingSeasons(kino2, title, seasons, { enabled, untilMs }));
  } catch (e) {
    kino2.log("[latino]", "availability", e && e.code || "error");
    return out;
  }
}
var DETAIL_FIELDS = ["title", "overview", "poster", "backdrop", "year", "genres", "rating", "runtimeMinutes"];
async function details(ref) {
  const kino2 = getKino2();
  const site = parseSiteRef(ref);
  if (!site) return null;
  const untilMs = callDeadline(kino2, "details").end;
  const { post: post3, failed } = await sitePostResult(kino2, site, { untilMs });
  const info = {};
  if (post3) {
    const item3 = dress(kino2, post3);
    for (const k of DETAIL_FIELDS) if (item3[k] !== void 0 && item3[k] !== "") info[k] = item3[k];
  }
  const tmdb2 = await tmdbIdFor(kino2, site, { post: post3, postFailed: failed, untilMs });
  if (tmdb2) info.ids = { tmdb: tmdb2 };
  return Object.keys(info).length ? info : null;
}
async function contextFor(kino2, ref, untilMs) {
  const tmdbTitle = async (args) => {
    try {
      return await titleContext(kino2, args, { untilMs });
    } catch (e) {
      kino2.log("[latino]", "tmdb context", e && e.code || "error");
      throw tmdbFailure(kino2, e);
    }
  };
  let m = /^m:(\d{1,10})$/.exec(ref);
  if (m) return tmdbTitle({ kind: "movie", tmdbId: Number(m[1]) });
  m = /^e:(\d{1,10}):(\d{1,3}):(\d{1,5})$/.exec(ref);
  if (m) return tmdbTitle({ kind: "tv", tmdbId: Number(m[1]), season: Number(m[2]), episode: Number(m[3]) });
  const site = parseSiteRef(ref);
  if (!site || site.kind !== "movie") return null;
  const id12 = await tmdbIdFor(kino2, site, { untilMs });
  if (id12 != null) {
    try {
      return await titleContext(kino2, { kind: "movie", tmdbId: id12 }, { untilMs });
    } catch (e) {
      kino2.log("[latino]", "tmdb context", e && e.code || "error");
    }
  }
  return siteContext(site, await sitePost(kino2, site, { untilMs }));
}
async function resolve(ref) {
  const kino2 = getKino2();
  const r = String(ref || "");
  if (r.startsWith("x|")) return resolveLazy(kino2, r);
  const dl = callDeadline(kino2, "resolve");
  const title = await contextFor(kino2, r, dl.end - RESOLVE_RESERVE_MS);
  if (!title) throw notFound(kino2, "not a playable ref");
  const out = await resolveTitle(kino2, title, readSettings(kino2), { callMs: dl.left(), ref: r });
  try {
    standard().notePlayed(r);
  } catch (_) {
  }
  return out;
}
var std = null;
var standard = () => std ?? (std = makeStandardScreen({
  pluginId: "latino",
  snapshot: "xuper-plugin/kino-plugin-latino",
  kino: getKino2(),
  name: "Latino",
  logo: LOGO,
  logoAspect: LOGO_ASPECT,
  needsResolver: true,
  hasSettings: true,
  tabs: [
    { id: "inicio", label: "Inicio", labelEn: "Home" },
    { id: "peliculas", label: "Pel\xEDculas", labelEn: "Movies" },
    { id: "series", label: "Series", labelEn: "Series" }
  ],
  loadTab: (tab) => {
    const kino2 = getKino2();
    return sectionPage(kino2, readSettings(kino2), tab, { untilMs: callDeadline(kino2, "section").end });
  }
}));
async function screen(ctx) {
  await null;
  const c = ctx && typeof ctx === "object" ? ctx : {};
  if (c.route && c.route.name === "settings" || !(c.installed && c.installed[RESOLVER_REPO])) return standard().screen(c);
  if (!isSupporter()) return paywallView(c);
  const section2 = isSection((c.state || {}).section) ? c.state.section : "home";
  if (section2 === "menu") return menuView(c);
  const data = readHome();
  const st = c.state || {};
  const stale = data && !st.homeLoad && !st.homeFailed && homeStale();
  const tree = sectionTree(stale ? { ...c, state: { ...st, homeLoad: true } } : c, data, section2);
  return section2 === "home" ? tgDecorate(tree, c) : tree;
}
function navigate(ev, section2) {
  const state = ev && ev.state || {};
  const settings = ev && ev.route && ev.route.name === "settings";
  const out = { state: { section: section2, homeLoad: homeStale(), homeFailed: false, ...section2 === "menu" ? { from: fromOf({ from: state.section === "menu" ? state.from : state.section }) } : {} } };
  return settings ? { ...out, route: { pop: true } } : out;
}
var welcomeShows = (e) => !(e.route && e.route.name === "settings") && !(e.installed && !e.installed[RESOLVER_REPO]);
async function screenEvent(ev) {
  await null;
  const e = ev && typeof ev === "object" ? ev : {};
  const raw = e.name != null ? e.name : e.event;
  const name12 = isHomeTick(raw) ? HOME_TICK : raw;
  const state = e.state || {};
  try {
    switch (name12) {
      case "pwKofi":
      case "pwCafecito":
        return { go: { url: { href: name12 === "pwKofi" ? KOFI : CAFECITO, title: "Latino" } } };
      case "pwEnter":
        if (!isSupporter()) enter();
        return screenEvent({ ...e, name: "open", tgAfterPaywall: true });
      case "open":
        if (!isSupporter()) return { state: {}, ...welcomeShows(e) ? { focus: "pwEnter" } : {} };
        return tgOpen({ state: { homeLoad: homeStale(), homeFailed: false } }, e, { id: "latino", kino: getKino2(), allowWelcome: !e.tgAfterPaywall && tgPlainHome(e) });
      case HOME_TICK:
        try {
          await loadHome({ force: state.homeForce === true });
          return { state: { homeLoad: false, homeFailed: false, homeForce: false } };
        } catch (err) {
          try {
            getKino2().log("[latino]", "home failed", err && (err.code || err.message) || "error");
          } catch {
          }
          return { state: { homeLoad: false, homeFailed: true, homeForce: false } };
        }
      case HOME_RETRY:
        return { state: { homeLoad: true, homeFailed: false, homeForce: true, homeGen: nextHomeGen(state) } };
      case "refreshHome":
        return {
          state: { homeLoad: true, homeFailed: false, homeForce: true, homeGen: nextHomeGen(state) },
          toast: { text: "Actualizando\u2026", textEn: "Updating\u2026", role: "info" }
        };
      case "close_screen":
        return { close: true };
      default:
        if (name12 === "nav" && typeof e.value === "string") return screenEvent({ ...e, name: "nav." + e.value });
        if (navSection(name12)) return navigate(e, navSection(name12));
        return await standard().screenEvent(e) || {};
    }
  } catch (err) {
    try {
      getKino2().log("[latino]", "screenEvent", name12, err && (err.code || err.message) || "error");
    } catch {
    }
    return { state: { homeLoad: false } };
  }
}
var SPORTS_LIST = "https://raw.githubusercontent.com/linhpy89/linh/refs/heads/linh/full.m3u";
var SPORTS_REFRESH_HOURS = 3;
async function liveCategories() {
  const kino2 = getKino2();
  if (!isSupporter()) return [];
  const on = readSettings(kino2).liveSports;
  if (!on) return [];
  return [{ playlist: { url: SPORTS_LIST, format: "m3u", genre: "deportes", refreshHours: SPORTS_REFRESH_HOURS } }];
}
async function liveChannels() {
  return { items: [] };
}
var PREFERENCE_KEYS = kino_plugin_default.settings.filter((s) => !["section", "status", "action"].includes(s.type)).map((s) => s.key);
var PROBE_TMDB_ID = 550;
var fill2 = (text5, vars) => text5.replace(/\{(\w+)\}/g, (_, k) => String(vars[k]));
async function settingsStatus() {
  const kino2 = getKino2();
  return { health: healthLine(kino2, readHealth(kino2)) };
}
async function probe(kino2) {
  const dl = callDeadline(kino2, "action");
  const settings = readSettings(kino2);
  const asked = SOURCES.filter((s) => sourceOn(settings, s.id) && (!s.kinds || s.kinds.includes("movie")));
  if (!asked.length) return { message: t("probeNone", kino2) };
  let title;
  try {
    title = await titleContext(kino2, { kind: "movie", tmdbId: PROBE_TMDB_ID }, { untilMs: dl.end - 1e4 });
  } catch (e) {
    kino2.log("[latino]", "probe tmdb", e && e.code || "error");
    return { message: t("probeNoTmdb", kino2) };
  }
  await listEmbeds(kino2, title, { enabled: normalizeSettings({ enabled: settings.enabled }).enabled, fresh: true });
  const health = readHealth(kino2);
  const fail = asked.filter((s) => health[s.id] && !health[s.id].ok).length;
  return { message: fill2(t("probeDone", kino2), { ok: asked.length - fail, fail }) };
}
function clearCache(kino2) {
  let n = 0;
  for (const key of kino2.storage.keys()) {
    if (["emb:", "embn:", "tmdb:", "avail:", "pp:last:", "pp:latest", "pa2:"].some((p) => key.startsWith(p))) {
      kino2.storage.remove(key);
      n++;
    }
  }
  return { message: n === 1 ? t("cacheClearedOne", kino2) : fill2(t("cacheCleared", kino2), { n }) };
}
async function action(key) {
  const kino2 = getKino2();
  if (key === "probe") return probe(kino2);
  if (key === "clearCache") return clearCache(kino2);
  if (key === "resetPrefs") {
    clearPrefs(kino2);
    return { message: t("prefsReset", kino2), clearSettings: PREFERENCE_KEYS };
  }
  return null;
}
async function validateSettings(values) {
  const kino2 = getKino2();
  const enabled = {};
  for (const s of SOURCES) {
    const v = values && values["src_" + s.id];
    if (typeof v === "boolean") enabled[s.id] = v;
  }
  const on = normalizeSettings({ enabled }).enabled;
  return SOURCES.some((s) => on[s.id] !== false) ? null : t("keepOneSource", kino2);
}
globalThis.__kinoDropPendingFetches = true;
var proto_catalog_search = catalogDoor(search2);
var proto_catalog_episodes = catalogEpisodesDoor(episodes);
export {
  SPORTS_LIST,
  action,
  browse,
  categories,
  details,
  episodes,
  home,
  liveCategories,
  liveChannels,
  panel,
  panelAction,
  playerEvent,
  proto_catalog_episodes,
  proto_catalog_search,
  resolve,
  screen,
  screenEvent,
  search2 as search,
  section,
  settingsStatus,
  trailer,
  validateSettings
};
