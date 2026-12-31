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
function plainTitle(text6) {
  return String(text6 || "").normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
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
  const list13 = translations && translations.translations || [];
  const hit = list13.find((t2) => t2.iso_3166_1 === country && t2.iso_639_1 === (country === "US" ? "en" : "es") && t2.data && (t2.data.title || t2.data.name));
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
  for (const [id12, list13] of Object.entries(HOSTS)) {
    if (list13.some((h) => host2 === h || host2.endsWith("." + h))) return id12;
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
function normLang(text6) {
  const s = String(text6 || "").toLowerCase();
  if (/\b(sub|subs|vose|subtitulado|subtitulada)\b/.test(s)) return "sub";
  if (/\b(lat|latino|latam|mx|mex|col|es-mx)\b/.test(s)) return "lat";
  if (/\b(cast|castellano|esp|español|espanol|es-es|spain)\b/.test(s)) return "esp";
  if (/(?:^|[^a-z0-9ñ])(españa|espana)(?:$|[^a-z0-9ñ])/.test(s)) return "esp";
  return null;
}

// src/util/quality.js
function qualityOf(text6) {
  const s = String(text6 || "").toLowerCase();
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
var yearIn = (text6) => {
  const m = /\((\d{4})\)/.exec(String(text6 || ""));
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
    const label4 = String(row.server || "").trim().toLowerCase();
    const server = known || (label4 && label4 !== "online" ? label4 : hostLabel(embedUrl));
    out.push({ source, lang, server, embedUrl, quality: qualityOf(row.quality) });
  }
  return out;
}
var tvKind = (kind) => kind === "tv" || kind === "series";
var postTypeOf = (kind) => tvKind(kind) ? "tvshows" : "movies";
var PLACEHOLDER = /a[uú]n no hemos a[ñn]adido/i;
var ENTITIES = { amp: "&", quot: '"', "#039": "'", apos: "'", lt: "<", gt: ">", nbsp: " " };
function cleanText(s) {
  const text6 = String(s || "").replace(/<[^>]*>/g, " ").replace(/&(amp|quot|#039|apos|lt|gt|nbsp);/g, (_, e) => ENTITIES[e]).replace(/\s+/g, " ").trim();
  return PLACEHOLDER.test(text6) ? "" : text6;
}
function siteRef(prefix, postId, kind, slug2, year2) {
  const clean = String(slug2 || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 200);
  return `${prefix}:${postId}:${kind}:${clean}` + (/^\d{4}$/.test(year2 || "") ? ":" + year2 : "");
}
var LANG_ORDER = ["lat", "esp", "sub"];
var qualityRank = (q) => Number(/^(\d+)p$/.exec(q || "")?.[1] || 0);
var namesQuality = (name12) => /\d|4k|uhd|full\s?hd|fhd/i.test(name12 || "") ? qualityOf(name12) : null;
function toItem(post3, { prefix, base, tables = {} }) {
  const tv2 = post3.type === "tvshows" || post3.type === "animes";
  const kind = tv2 ? "tv" : "movie";
  const y = /^\d{4}/.test(post3.release_date || "") ? post3.release_date.slice(0, 4) : "";
  const title = cleanText(post3.title).replace(/\s*\(\d{4}\)\s*$/, "");
  const item3 = {
    id: `${prefix}-${post3._id}`,
    ref: siteRef(prefix, post3._id, kind, post3.slug, y),
    title,
    kind: tv2 ? "series" : "movie",
    year: y,
    overview: cleanText(post3.overview)
  };
  const img5 = (p) => p ? /^https?:/.test(p) ? p : base + p : null;
  const poster = img5(post3.images && post3.images.poster);
  const backdrop = img5(post3.images && post3.images.backdrop);
  if (poster) item3.poster = poster;
  if (backdrop) item3.backdrop = backdrop;
  const original = cleanText(post3.original_title);
  if (original && original !== title) item3.originalTitle = original;
  const rating = Number(post3.rating);
  if (rating > 0 && rating <= 10) item3.rating = Math.round(rating * 10) / 10;
  const minutes = Math.round(Number(post3.runtime));
  if (!tv2 && minutes >= 1 && minutes <= 1e3) item3.runtimeMinutes = minutes;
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
  const tv2 = title.kind === "tv";
  const slugs = titleSlugs(title.titles, title.year);
  const probes = [];
  for (const f of tv2 ? ["series", "animes"] : ["peliculas"]) {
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
  }, tv2 ? 8 : 6);
}
var seasonNumbers = (list13) => Array.isArray(list13) ? [...new Set(list13.map(Number).filter((n) => Number.isInteger(n) && n >= 1))] : null;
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
async function listing(kind, page5, extraFilter, { req }) {
  const type = postTypeOf(kind);
  const filter = encodeURIComponent(JSON.stringify(extraFilter));
  const url = `${API}/listing/${type}?filter=${filter}&page=${page5 || 1}&orderBy=latest&order=desc&postType=${type}&postsPerPage=24`;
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
var latest = (kind, page5, ctx) => listing(kind, page5, {}, ctx);
async function byGenre(genre, kind, page5, ctx) {
  const gid = genreId(genre, GENRES);
  return gid == null ? [] : listing(kind, page5, { genres: [gid] }, ctx);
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
  const tv2 = title.kind === "tv";
  if (tv2 && (title.season == null || title.episode == null)) return null;
  const slugs = tv2 ? titleSlugs(title.titles, null).map((s) => `${s}-temporada-${title.season}-episodio-${title.episode}`) : titleSlugs(title.titles, title.year, { plain: !title.year });
  return firstHit(slugs, async (slug2) => {
    const j = await getJson(req, `${API2}/single?post_name=${slug2}&post_type=${tv2 ? "episodes" : "movies"}`);
    const d = j && !j.error && j.data;
    if (!d) return null;
    if (tv2) return yearMatches(yearOf(d.serie && d.serie.release_date), title.year) && d.episode ? d.episode._id : null;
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
async function listing2(kind, page5, genre, { req }) {
  let url = `${API2}/listing?post_type=${postTypeOf(kind)}&page=${page5 || 1}&order=latest`;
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
var latest2 = (kind, page5, ctx) => listing2(kind, page5, null, ctx);
async function byGenre2(genre, kind, page5, ctx) {
  const gid = genreId(genre, GENRES2);
  return gid == null ? [] : listing2(kind, page5, gid, ctx);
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
var splitLabel = (label4) => {
  const i = label4.lastIndexOf("-");
  return i < 0 ? { server: "", lang: label4 } : { server: label4.slice(0, i).trim(), lang: label4.slice(i + 1).trim() };
};
async function embedRows(page5, req) {
  const opts = options2(page5).slice(0, MAX_OPTIONS);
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
    const list13 = await req(`${SITE4}/wp-admin/admin-ajax.php`, {
      method: "POST",
      headers: { Referer: `${SITE4}/serie/${slug2}/` },
      body: { form: { action: "action_select_season", season: String(title.season), post: post3[1] } }
    });
    if (!list13.ok) return null;
    const wantS = Number(title.season), wantE = Number(title.episode);
    let href = null;
    let seasonSeen = false;
    for (const m of list13.text().matchAll(/href="([^"]+\/capitulo\/[^"]+)"/g)) {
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
  const tv2 = title.kind === "tv";
  if (tv2 && (title.season == null || title.episode == null)) return [];
  let missing = null;
  const page5 = await (tv2 ? episodeHit(title, req, (seasonFound) => {
    if (!missing || seasonFound) missing = { seasonFound };
  }) : movieHit(title, req));
  if (!page5) return missing ? episodeMissing(missing.seasonFound) : [];
  return orEmpty(async () => toEmbeds(id4, await embedRows(page5, req)));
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
  const page5 = r.text();
  const y = /<span class="Date">(\d{4})<\/span>/.exec(page5);
  if (!y && title.year) return null;
  return !title.year || episodeYearOk(Number(y[1]), title) ? page5 : null;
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
  const tv2 = title.kind === "tv";
  if (tv2 && (title.season == null || title.episode == null)) return [];
  const path = tv2 ? `${title.imdbId}-${Number(title.season)}x${String(title.episode).padStart(2, "0")}` : title.imdbId;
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
function matches(list13, title) {
  const wanted = new Set(Object.values(title.titles || {}).map(slugify).filter(Boolean));
  return list13.filter((r) => wanted.has(slugify(r.title)) && yearMatches(r.year, title.kind === "tv" ? null : title.year));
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
  const tv2 = title.kind === "tv";
  if (tv2 && (title.season == null || title.episode == null)) return [];
  const terms = [...new Set([title.titles && title.titles.esMX, title.titles && title.titles.original].filter(Boolean))].slice(0, MAX_SEARCHES2);
  return orEmpty(async () => {
    for (const term of terms) {
      const html = await page(`${SITE9}/search?s=${encodeURIComponent(term)}`, req);
      const found = html ? matches(results(html, title.kind), title).slice(0, MAX_PAGES) : [];
      for (const hit of found) {
        const own = await page(hit.url, req);
        if (!own || !yearMatches(pageYear2(own), title.year)) continue;
        const body = tv2 ? await page(`${hit.url}/temporada/${Number(title.season)}/capitulo/${Number(title.episode)}`, req) : own;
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
  const tv2 = title.kind === "tv";
  if (!title.tmdbId || tv2 && (title.season == null || title.episode == null)) return [];
  return orEmpty(async () => {
    let match = null;
    for (const q of queries(title.titles)) {
      const j = await getJson(req, `${API4}/search?query=${encodeURIComponent(q)}`);
      match = pick2(j && j.results, title);
      if (match) break;
    }
    if (!match) return [];
    const data = await getJson(req, `${API4}/${tv2 ? "serie" : "movie"}/${encodeURIComponent(match.slug)}/related`);
    let embeds = data && Array.isArray(data.embeds) ? data.embeds : [];
    if (tv2) embeds = embeds.filter((e) => e && Number(e.season) === Number(title.season) && Number(e.episode) === Number(title.episode));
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
function matches2(list13, title) {
  const wanted = new Set(Object.values(title.titles || {}).map(slugify).filter(Boolean));
  return list13.filter((r) => wanted.has(slugify(r.title)) && yearMatches(r.year, title.year));
}
function players(html) {
  const out = [];
  for (const tab of html.split(/<button\b[^>]*class='[^']*\bbutton\b[^']*'/).slice(1)) {
    const lang = (/>([^<]{3,40})<svg/.exec(tab) || [])[1] || "";
    for (const m of tab.matchAll(/<li\b[^>]*\bdata-server="([^"]+)"[^>]*>([\s\S]*?)<\/li>/g)) {
      const label4 = m[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      out.push({ value: m[1], name: label4.split(/\s+-\s+/)[0].trim(), lang: lang.trim() });
    }
  }
  return out;
}
async function page2(url, req, referer) {
  const r = await req(url, { headers: referer ? { ...HEADERS4, Referer: referer } : HEADERS4 });
  return r.ok ? r.text() : null;
}
async function list11(title, { req }) {
  const tv2 = title.kind === "tv";
  if (tv2 && (title.season == null || title.episode == null)) return [];
  const t2 = title.titles || {};
  const terms = [...new Set([t2.esMX, t2.original].map(searchTerm).filter(Boolean))];
  return orEmpty(async () => {
    let body = null, at4 = null;
    for (const q of terms) {
      const html = await page2(`${SITE11}/search/${encodeURIComponent(q + " ")}`, req);
      const hit = html && matches2(results2(html, title.kind), title)[0];
      if (!hit) continue;
      at4 = tv2 ? `${hit.url}/season/${Number(title.season)}/episode/${Number(title.episode)}` : hit.url;
      body = await page2(at4, req);
      if (!body) continue;
      const y = yearIn((/<title>([^<]*)<\/title>/i.exec(body) || [])[1]);
      if (tv2 ? episodeYearOk(y, title) : yearMatches(y, title.year)) break;
      body = null;
    }
    if (!body) return [];
    const wanted = players(body).filter((p) => normLang(p.lang) && !SKIP.test(p.name)).slice(0, MAX_PLAYERS);
    const rows3 = [];
    for (const p of wanted) {
      try {
        const html = await page2(`${SITE11}/player/${btoa(p.value)}`, req, at4);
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
var kino_plugin_default = { id: "latino", name: "Latino", version: "2.9.2", apiVersion: 31, recommends: ["xuper-plugin/kino-plugin-kino-resolver"], consumes: { resolver: { repo: "xuper-plugin/kino-plugin-kino-resolver", door: "resolver", calls: ["resolve", "normalizeHost", "rank"] }, imdb: { repo: "kinotvapp/kino-plugin-imdb-api", door: "imdb", calls: ["fromTmdb", "trailer"] } }, panel: { label: "Latino", labelEn: "Latino", iconFile: "panel-icon.png" }, entry: "plugin.js", icon: "icon.png", description: "Pel\xEDculas y series en espa\xF1ol latino, castellano o subtituladas desde varias fuentes, y una lista de canales de eventos deportivos en vivo", author: "xuper-plugin", homepage: "https://github.com/xuper-plugin/kino-plugin-latino", hosts: ["lamovie.org", "hackstore2.com", "www.cinecalidad.vg", "cinecalidad.vg", "www3.seriesmetro.net", "seriesmetro.net", "seriesflixhd.homes", "seriesflixhd.boats", "seriesflixhd.pw", "seriesflixhd.casa", "seriesflixhd.best", "embed69.org", "mg.homelabx.qzz.io", "image.tmdb.org", "zoowomaniacos.org", "goodstream.one", "*.goodstream.one", "vimeos.net", "*.vimeos.net", "vimeos.zip", "*.vimeos.zip", "hlswish.com", "*.hlswish.com", "streamwish.com", "*.streamwish.com", "streamwish.to", "*.streamwish.to", "strwish.com", "*.strwish.com", "wishembed.com", "*.wishembed.com", "filelions.com", "*.filelions.com", "hglink.to", "*.hglink.to", "vibuxer.com", "*.vibuxer.com", "vidhide.com", "*.vidhide.com", "vidhidepro.com", "*.vidhidepro.com", "dintezuvio.com", "*.dintezuvio.com", "minochinos.com", "*.minochinos.com", "filelions.to", "*.filelions.to", "morencius.com", "*.morencius.com", "fastream.to", "*.fastream.to", "voe.sx", "*.voe.sx", "ok.ru", "*.ok.ru", "archive.org", "*.archive.org", "nupload.me", "*.nupload.me", "nupload.my", "*.nupload.my", "ww6.pelisplushd.to", "www.pelisplushd.la", "pelisplushd.la", "pelispanda.org", "tioplus.app", "vidhidefast.com", "*.vidhidefast.com", "vidhideplus.com", "*.vidhideplus.com", "callistanise.com", "*.callistanise.com", "raw.githubusercontent.com", "imdb-video.media-imdb.com"], capabilities: ["search", "home", "browse", "episodes", "resolve", "scopedSearch", "download", "channels", "screen"], fetchHosts: "any", streamHosts: "any", categories: ["movies", "series"], color: "#C62828", section: { label: "Latino", labelEn: "Latino" }, theme: { accent: "#BA2D2A", onAccent: "#FFFFFF", background: "#0B0707", surface: "#1A1212", highlight: "#F4C7C3" }, browser: true, telemetry: true, settings: [{ key: "langSection", type: "section", label: "Idioma y calidad", labelEn: "Language and quality", hint: "Qu\xE9 copia se abre primero cuando un t\xEDtulo tiene varias.", hintEn: "Which copy opens first when a title has several." }, { key: "preferred", type: "select", label: "Idioma preferido", labelEn: "Preferred language", default: "lat", options: [{ value: "lat", label: "Latino", labelEn: "Latin Spanish" }, { value: "esp", label: "Castellano", labelEn: "Spain Spanish" }, { value: "sub", label: "Subtitulado", labelEn: "Subtitled" }], hint: "Lo que cambies en el panel manda hasta que uses Restablecer all\xED.", hintEn: "Set in the player panel, it wins until you use Reset there." }, { key: "maxQuality", type: "select", label: "Calidad m\xE1xima", labelEn: "Maximum quality", default: "auto", options: [{ value: "auto", label: "Autom\xE1tica", labelEn: "Automatic" }, { value: "1080p", label: "Hasta 1080p", labelEn: "Up to 1080p" }, { value: "720p", label: "Hasta 720p", labelEn: "Up to 720p" }, { value: "480p", label: "Hasta 480p (ahorra datos)", labelEn: "Up to 480p (saves data)" }], hint: "Lo que cambies en el panel manda hasta que uses Restablecer all\xED.", hintEn: "Set in the player panel, it wins until you use Reset there." }, { key: "srcSection", type: "section", label: "Fuentes", labelEn: "Sources", hint: "Apaga una fuente si te da problemas.", hintEn: "Turn a source off if it gives you trouble." }, { key: "src_lamovie", type: "toggle", label: "LaMovie", labelEn: "LaMovie", default: true }, { key: "src_hackstore", type: "toggle", label: "HackStore", labelEn: "HackStore", default: true }, { key: "src_cinecalidad", type: "toggle", label: "CineCalidad", labelEn: "CineCalidad", default: true }, { key: "src_seriesmetro", type: "toggle", label: "SeriesMetro", labelEn: "SeriesMetro", default: true }, { key: "src_seriesflix", type: "toggle", label: "Seriesflix", labelEn: "Seriesflix", default: true }, { key: "src_embed69", type: "toggle", label: "Embed69", labelEn: "Embed69", default: true }, { key: "src_zoowomaniacos", type: "toggle", label: "Zoowomaniacos", labelEn: "Zoowomaniacos", default: true }, { key: "liveSection", type: "section", label: "En vivo", labelEn: "Live" }, { key: "liveSports", type: "toggle", label: "Eventos deportivos en vivo", labelEn: "Live sports events", default: true, hint: "Partidos y canales deportivos, al d\xEDa. Salen en En vivo.", hintEn: "Matches and sports channels, updated daily. Shown in Live." }, { key: "homeSection", type: "section", label: "Inicio", labelEn: "Home" }, { key: "homeRows", type: "toggle", label: "Filas en Inicio", labelEn: "Rows on Home", default: true, hint: "Muestra los estrenos de Latino en el Inicio de Kino.", hintEn: "Shows Latino's new releases on Kino's Home." }, { key: "toolsSection", type: "section", label: "Estado", labelEn: "Status", hint: "Cada fuente dice si respondi\xF3 en su \xFAltima consulta.", hintEn: "Each source says whether it answered its last request." }, { key: "health", type: "status", label: "Fuentes", labelEn: "Sources" }, { key: "probe", type: "action", label: "Probar fuentes ahora", labelEn: "Test the sources now" }, { key: "clearCache", type: "action", label: "Borrar cach\xE9", labelEn: "Clear cache" }, { key: "resetPrefs", type: "action", label: "Restablecer preferencias", labelEn: "Reset preferences", confirm: "\xBFVolver a los valores de f\xE1brica de Latino?", confirmEn: "Go back to Latino's default settings?" }], liveStreamHosts: "any", screen: { orientation: "portrait", label: "Latino", labelEn: "Latino", icon: "movie", menuOpens: "screen", opensFrom: ["menu", "settings"], settingsButton: { label: "Abrir Latino", labelEn: "Open Latino" }, settingsIn: "both" }, provides: { catalog: { summary: "Titles this plugin finds, for the author's other plugins", calls: { search: { in: { q: "string", type: "string?", tmdb: "number?" }, out: "Item[]" }, episodes: { in: { ref: "string" }, out: "Episode[]" } }, types: { Item: { id: "string", ref: "string", title: "string", kind: "string", poster: "string?", backdrop: "string?", year: "string?", overview: "string?", tmdb: "number?" }, Episode: { season: "number", number: "number", ref: "string", title: "string?" } } } }, bundles: ["xuper-plugin/kino-plugin-kino-resolver", "kinotvapp/kino-plugin-imdb-api"], enhancements: { "40": { capabilities: ["trailer"] } } };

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
    const at4 = Date.now();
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
      h[id12] = { ok: !!ok, fails, at: at4, ...reported ? { reported: true } : {} };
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
    const cut4 = (s) => early && !answers.has(s.id);
    recordRun(kino2, toAsk.filter((s) => !cut4(s)).map((s) => ({ id: s.id, ok: !!answers.get(s.id) && !answers.get(s.id).failed })));
    for (const s of toAsk) {
      const r = answers.get(s.id);
      if (cut4(s)) {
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
function b64url(text6) {
  const bytes = new TextEncoder().encode(text6);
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
async function listing3(kino2, { site, kind, genre = null, page: page5 = 1, deadlineMs = PAGE_MS }) {
  const key = `${site}:${kind}:${genre || ""}:${page5}`;
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < LIST_TTL_MS) return hit.items;
  const source = SITES[site];
  const req = makeRequester(kino2, { budget: 3, deadline: Date.now() + deadlineMs });
  const items = genre ? await source.byGenre(genre, kind, page5, { req }) : await source.latest(kind, page5, { req });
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
  const page5 = pageOf(cursor);
  let raw;
  try {
    raw = await listing3(kino2, { ...b, site, page: page5, deadlineMs: upTo(PAGE_MS, untilMs) });
  } catch (e) {
    kino2.log("[latino]", "browse", site, e && e.code || "error");
    throw kino2.error("unavailable", `listing failed: ${site} page ${page5}`, { userMessage: t("sourcesDown", kino2) });
  }
  const items = dedup(raw.map((i) => dress(kino2, i)));
  return items.length && page5 < MAX_PAGE ? { items, next: String(page5 + 1) } : { items };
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
  const got = await Promise.all(pages.map((page5) => listing3(kino2, { ...b, site, page: page5, deadlineMs }).catch(() => null)));
  if (got.every((l) => l === null)) return null;
  const lists = got.map((l) => l || []);
  const hits = lists.flat().filter((i) => {
    const text6 = fold(i.title + " " + (i.originalTitle || ""));
    return words.every((w) => text6.includes(w));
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
  const tv2 = SERIES_TILES.map((g) => ({ id: `${g}-tv`, title: seriesTitle(kino2, g), ref: `genre:${g}:tv`, art: tileArt(SERIES_ART, g) }));
  return [...movie, ...tv2].slice(0, 24);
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
  const list13 = (results3 || []).filter((r) => r && Number.isInteger(r.id) && near(r));
  const exact = [...new Set(list13.filter((r) => namesOf(r).some((n) => wanted.has(n))).map((r) => r.id))];
  if (exact.length > 1 && !year2) return null;
  if (exact.length) return exact[0];
  const close = (n, w) => {
    const [short, long] = n.length <= w.length ? [n, w] : [w, n];
    return short.length >= 4 && short.length >= 0.6 * long.length && long.startsWith(short);
  };
  const prefix = list13.find((r) => namesOf(r).some((n) => [...wanted].some((w) => close(n, w))));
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
  const tv2 = site.kind === "tv";
  return {
    kind: tv2 ? "tv" : "movie",
    tmdbId: `${site.prefix}${site.postId}`,
    imdbId: null,
    year: post3 && Number(post3.year) || guess.year || null,
    lastYear: null,
    titles: { esMX: title, esES: title, en: original, original },
    season: tv2 ? season : null,
    episode: tv2 ? episode : null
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
    const said2 = answers.map((a) => a ? a[n] : null);
    if (said2.some((x) => x === true)) continue;
    if (said2.every((x) => x === false)) missing.push(n);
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
  const text6 = typeof overview === "string" ? overview.trim() : "";
  if (text6 === "") return [item3.year, item3.rating ? "\u2605 " + item3.rating : null].filter(Boolean).join(" \xB7 ");
  return text6.length <= MAX_SLIDE_TEXT ? text6 : `${text6.slice(0, MAX_SLIDE_TEXT - 1).trimEnd()}\u2026`;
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
function tabOf(page5) {
  const rows3 = page5 && Array.isArray(page5.rows) ? page5.rows : [];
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
      for (const card3 of rail2.items) {
        const ks = [card3.ref];
        if (card3.ids && card3.ids.tmdb) ks.push(`t:${card3.ids.tmdb}`);
        for (const k of ks) if (!byKey.has(k)) byKey.set(k, card3);
      }
    }
  }
  const out = [];
  const used = /* @__PURE__ */ new Set();
  for (const key of keys) {
    const card3 = byKey.get(key);
    if (card3 && !used.has(card3.id)) {
      used.add(card3.id);
      out.push(card3);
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
  const tv2 = device === "tv";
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
  const banner2 = body.length > 0 && isBanner(body[0]) ? body.shift() : null;
  const tabsInBar = tv2 && withTabs;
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
      ...withTabs && !tv2 ? [{ type: "Column", key: "tabsRow", padding: { compact: 0, expanded: 24 }, children: [tabBar(tabs2, active)] }] : [],
      { type: "SingleChildScrollView", key: "browse-" + active, flex: 1, children: ownBlocks ? ownBlocks.filter((b) => b && Array.isArray(b.nodes) && b.nodes.length).flatMap((b, i) => b.edge ? b.nodes : [{ type: "Column", key: "block-" + i, padding: { compact: 12, expanded: 24 }, gap: 16, crossAxisAlignment: "stretch", children: b.nodes }]) : [...banner2 ? [banner2] : [], { type: "Column", padding: { compact: 12, expanded: 24 }, gap: 16, children: [...Array.isArray(ownTop) ? ownTop : [], ...body] }] },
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
    const str2 = (v, max) => typeof v === "string" ? v.slice(0, max) : "";
    const worker = async () => {
      while (!stop && next < todo.length && clock.now() < end) {
        const c = todo[next++];
        const year2 = c.year !== void 0 ? { year: c.year } : {};
        try {
          const a = await kino2.meta({ type: typeOf(c), title: titleOf2(c), ...year2 });
          b[c.id] = {
            t: a && a.ids && Number.isInteger(a.ids.tmdb) ? a.ids.tmdb : 0,
            l: str2(a && a.logo, 2048),
            p: str2(a && a.poster, 2048),
            b: str2(a && a.backdrop, 2048),
            o: str2(a && a.overview, OVERVIEW_MAX)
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
      const tv2 = !!ev && ev.device === "tv";
      tg = { fab: cfg.button, welcome, url: cfg.url, img: tv2 ? cfg.imageTv : cfg.imagePhone };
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
  const tv2 = !!ctx && ctx.device === "tv";
  const t2 = tgOf(ctx);
  const image = {
    type: "Image",
    key: "tgWelcomeImage",
    url: t2 ? t2.img : tv2 ? IMG_TV : IMG_PHONE,
    aspect: tv2 ? "16:9" : "3:4",
    fit: "contain",
    alt: "\xDAnete a Kino en Telegram",
    altEn: "Join Kino on Telegram"
  };
  const picture = tv2 ? { ...image, maxWidth: 560 } : { type: "Card", key: "tgWelcomeCard", flush: true, maxWidth: 400, onTap: JOIN, children: [image] };
  const close = {
    type: tv2 ? "ElevatedButton" : "Button",
    ...tv2 ? {} : { variant: "secondary" },
    key: "tgClose",
    icon: "arrow_forward",
    labelText: "Continuar",
    labelTextEn: "Continue",
    onPressed: CLOSE,
    ...tv2 ? { autofocus: true } : {}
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
  const buttons = tv2 ? [close] : [{ type: "ElevatedButton", key: "tgJoinButton", icon: "send", labelText: "Unirme", labelTextEn: "Join", onPressed: JOIN }, close];
  return { type: "SingleChildScrollView", key: "tgWelcome", flex: 1, children: [{
    type: "Column",
    key: "tgWelcomeColumn",
    fill: true,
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
  if (!t2.welcome && ctx && ctx.device === "tv") return tree;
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
function snapshotRows(text6, tab, now = Date.now()) {
  let o;
  try {
    o = JSON.parse(String(text6));
  } catch (_) {
    return null;
  }
  if (!o || o.v !== SNAPSHOT_VERSION || o.tab !== tab || !Array.isArray(o.rows) || o.rows.length === 0) return null;
  const at4 = Number(o.at);
  if (!Number.isFinite(at4) || now - at4 > SNAPSHOT_MAX_AGE_MS || at4 - now > 60 * 60 * 1e3) return null;
  return o.rows;
}
var lastSource = null;
function makeStandardScreen({ kino: kino2, name: name12, nameEn, nameStyle = null, logo = null, logoAspect = "1:1", needsResolver, hasSettings, tabs: tabs2, loadTab, homeKey = null, titleOf: titleOf2, typeOf, tmdbPictures = false, imageHeaders = null, searchHere = null, page: page5 = null, extras = null, barSearch = true, backArrow = true, snapshot = null, pluginId = null }) {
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
      const text6 = JSON.stringify({ at: Date.now(), data: slim2 });
      if (text6.length <= snapMax) {
        set(SNAP_PREFIX + tab, text6, { ttlMs: SNAP_TTL_MS });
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
    if (page5) {
      const tree = browseView(cfg, {
        tab: TAB_IDS[0],
        data: null,
        recent: [],
        pending: false,
        failed: false,
        searching,
        device,
        own: page5.view({ ...c, state: st }) || [],
        ownActions: page5.actions ? page5.actions({ ...c, state: st }) || [] : []
      });
      const every = page5.every ? page5.every({ ...c, state: st }) : null;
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
    let page6;
    try {
      page6 = await fromSnapshot2(tab) || await loadTab(tab);
    } finally {
      try {
        kino2.storage.remove(INFLIGHT_KEY);
      } catch (_) {
      }
    }
    const data = tabOf(page6);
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
      if (page5) {
        let patch = {};
        try {
          patch = (page5.open ? await page5.open(ev) : {}) || {};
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
    const ownEvents = page5 && page5.events ? page5.events : extras && extras.events ? extras.events : null;
    const own = ownEvents && typeof name13 === "string" && Object.hasOwn(ownEvents, name13) && !Object.hasOwn(events, name13) ? ownEvents[name13] : null;
    if (own) return await own({ ...e, state: e.state || {} }) ?? null;
    const handler = typeof name13 === "string" && name13 !== "openTabs" && name13 !== "openHome" && Object.hasOwn(events, name13) ? events[name13] : null;
    return handler ? await handler({ ...e, state: e.state || {} }) ?? null : null;
  }
  return { screen: screen2, screenEvent: screenEvent2, notePlayed };
}

// src/logo.js
var LOGO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAgAAAAIACAIAAAB7GkOtAAAIrklEQVR42u3d0Y3iMBSGUc9ViolLoH+JlJB29p0npP0TcpNzCrAxMPcbZq3l772uA4DnKU8BgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAAAAgAgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAAAAgAAL+3ZJd77fsRj3Kb00sF9HL9eVjXP+2hKwP0mlrBlavLjNYAwPTPrl+NprMGAKZ/cJfqNZc1ADD9U3u5BQQwXAMFQAAAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAEAQAAAEIDvbHOe9nDP3Avg3vOwGp3Z9Ac0ILhLdTmz6Q9oQHb9anFm0x/QgPjKf+919VIBDP8IDIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAAAAgAAP9v8RTc3mvfhy9XAoZvBDP3lQAYY/gTkOnvXOATAEakjwLgEwCmv5OCAGAmOi8Mt4B++DPp8z7gd5T4PKwWv5H5Xc9T5NR4c8ZXri4/in7UPTnOjrdldv1q9EPoRx0w/YO7VK+5rAGA6Z/ayy0gbzjPAAzXQAEQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABABAAAAQAAAE4DvbnKc93DP3Arj3PKxGZzb9AQ0I7lJdzmz6AxqQXb9anNn0BzQgvvJiUgM88zdXt4AAhltAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAB8WLLLvfb9iEe5zemlAnq5/jys65/20JUBek2t4MrVZUZrAGD6Z9evRtNZAwDTP7hL9ZrLGgCY/qm93AICGK6BAiAAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAAIAIAAACAAAAjAd7Y5T3u4Z+4FcO95WI3ObPoDGhDcpbqc2fQHNCC7frU4s+kPaEB85cWkBnjmb65uAQEMt4AAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQBAAAAQAAAEAAABAEAAAPiwZJd77fsRj3Kb00sF9HL9eVjXP+2hKwP0mlrBlavLjNYAwPTPrl+NprMGAKZ/cJfqNZc1ADD9U3u5BQQwXAMFQAAAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAEAQAAAEIDvbHOe9nDP3Avg3vOwGp3Z9Ac0ILhLdTmz6Q9oQHb9anFm0x/QgPjKi0kN8MzfXN0CAhhuAQEgAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAAAAgAAAIAgAAA8GHJLvfa9yMe5Tanlwro5frzsK5/2kNXBug1tYIrV5cZrQGA6Z9dvxpNZw0ATP/gLtVrLmsAYPqn9nILCGC4BgqAAAAgAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAAAAgAAAIAgAAAIAAAAgCAAAAgAN/Z5jzt4Z65F8C952E1OrPpD2hAcJfqcmbTH9CA7PrV4symP6AB8ZUXkxrgmb+5ugUEMNwCAkAAABAAAAQAAAEAQAAAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQDgw5Jd7rXvRzzKbU4vFdDL9edhXf+0h64M0GtqBVeuLjNaAwDTP7t+NZrOGgCY/sFdqtdc1gDA9E/t5RYQwHANFAABAEAAABAAAAQAAAEAYPi/gGDc/fI1w3/PJQCA4irB8CcgwGcvBAB4XANkQAAAHwUQAEADEAAABADwIQABADQAAQBAAAAQAGD4KxACAIAAACAAAAgAAAIAgAAAIAAAHBGAM78SyNcPAcOXZYb2qkZnNv0BDQjuUl3ObPoDGpBdv1qc2fQHNCC+8mJSAzzzN1e3gACGW0AACAAAAgCAAAAgAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAAAHxYssu99v2IR7nN6aUCern+PKzrn/bQlQF6Ta3gytVlRmsAYPpn169G01kDANM/uEv1mssaAJj+qb3cAgIYroECIAAACAAAAgCAAAAgAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAAAAgAgAAAIAA0s83pScB7kt8E4MwX2xsLEL/UXtXozKY/oAHBXarLmU1/Tw7ejZ6E7PrV4szeUp4ivA89FfGVFy8/wDNz6BaQdxt4Bw63gPATCN57D/L3XlfPwv289t2TgNGPTwB+JsE7DZ8AfBoAcx8BABj+BASAAAAgAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAAIAABZy+jw5VO+fggYvowvPQ+rxVcP+lJDwPSPr1xdZrQGAKZ/dv1qNJ01ADD9g7tUr7msAYDpn9rLLSCA4RooAAIAgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAACAAAAgAAAIAgAAAIAAACAAAAgCAAAAgAAAIAAACAIAAAAgAAAIAgAB8Z5vztId75l4A956H1ejMpj+gAcFdqsuZTX9AA7LrV4szm/6ABsRX/nuvq5cKYPhHYAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQBAAAAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQAQAAAEAAABAEAAABAAAAQAAAEAQAAAEAAABAAAAQDgt/4BwTcSTXOgCE0AAAAASUVORK5CYII=";
var LOGO_ASPECT = "1:1";

// src/ui/caps.js
var dp = (v) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, 400) : 0;
};
function caps(ctx) {
  const c = ctx && typeof ctx === "object" ? ctx : {};
  const list13 = Array.isArray(c.caps) ? c.caps : [];
  const i = c.insets && typeof c.insets === "object" ? c.insets : {};
  return {
    immersive: list13.includes("immersive"),
    focusDetails: list13.includes("focusDetails"),
    searchHere: list13.includes("searchHere"),
    focusLogo: list13.includes("focusLogo"),
    steadyTimers: list13.includes("steadyTimers"),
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
  ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHoAAADGBAMAAADvf4nZAAAAG1BMVEUAAABuZpBuZpBuZpBuZpBVT3A9OFAkITALChApzJBKAAAACXRSTlMAQIC///////8trPVxAAAFrUlEQVR42rVa7XnqOgyGwACUZgB6yAD3thmggIEOECgDpJQBaJsBSpKx75MYktiSJTnc458t72NZUvTxSoPBPScY/J0znM5flFIvf54m/ti5as+TJ3gaq+5ZTfperM+/cnCs4FlK0dENsd4dd763X8Hrz6ysTvGdeMCjK7Zsz5cY/lj/cJ+V3VOk9V9nrO/VP3sv7ZOKDBfh4Ct8QYNH1W82ZemCz1hL4+CySDirh5W2s9IBry7/h7i6+v+pdJ3KcCv66k3pPgl1eX11RqBz6vLQYSxT7y61x0qtSXCtuKXb1gcaXZ6VUhOXmzFX68sXLg/fcuj65S6dZSw6dxgtpm3dsfkSF/wkQF9Q0ccCnd30NsM0/iZBV3pbYF56EqEviLeOhILjokcSYzdaf4X2OgjRZ2CzochVWocBz96UpVz0iW3tNzE6tZ01ktqrOr+2xSP5s+uHL22VYz/brfcZbnEDjfqKTp0nXm0YOr+m/ROrNgRdXJM+Yspfy9sQ9LmpOQ6IVAsaXWctFaOXF5bSIfqis30QYy+3PlJoseQaudFQm5gmA75WNFUOFuZT02ShrZtLkzSwcHk2A8TYFq8TvZCI92saPLDE64afMdT6xTS4HRS7UTtADbKwlL41BV92/5fR7mJmMTNbRcDdbHcxzZoaaXrMogddn/oyS4QRUDpAV5XDWsO/raowgN5m5xPdEHxmZfGhrNJoCE0GstGj0UjMzG+IRQ9iZxcCDZ6AJB44OygJuoXbVbwIrUOBUku7IpOhB4Pp/OUZ9o1SNH4w9ErcG0osRvVJ96G3/dGCr4TudQ790bA08EErNjLRSlvTMZV59paO59RBCsGzGD1CCsFU0Iu7e4bE1RlhXMBb2e8Te5ij3aXEUacvOtRs2XIPOQ3hk5VMEqTA71iF/iphTvCGnDXY8AbGClXFGUwzPrvjD97XrHjSZpM5e6ol92W4Ww1OaUOKOWGVNqI6w4JTWkS1SBdOaWRvd2Y8LSB7u4QJDWRvl3PPDqne7sxZm+ztEu4TiYlns4I7ertG8JVvtpcwTQI0SXO5qjvz3cveaP5ykv/IOV6VZk9SRuuUxfTlM9rXMpq1WHgVKj4OM6aJH0b0gCGdUlJ0jvlhYlNMi17QoodUQMbYHi929Jf29Zim+nL64Z3eDj10gNEJ+DPr9/Am+e+OmYjmcvV2xtRG+PBub/cuoLkI+AH9zujoFrSNaYZ9Z1ydq+eKIpqLnBCeehR8xPQnl3YmQwnN5fnNyPtYAc3FXM7QXIzbvvVvi3iaixO9P1pAc/nVQT5oSHP5oO9r4CF5UKP/v62BeazU6qkfaXKbuKOjYg7djusxOIeOyRE/gw7pBQOHzo3wu95/aLp/gtibQNet32czqFggvga9ZYEMn2s+lK+iOp467uabMzK0JL8SYwJcIENLlO55bQU/YLy9iO6xhoIFEB2ne17xf6aQjiXontjSycWqx2i6B8Q8y11JumcIdGIaLcQKgMYpoBPnXRo7wPJ/yz3AoFW3LisNnzJ0DwyY18na89PDdT2IoHsQtN4JIaqmNo1h6GYyx9I9GLqZCjrYj5afQ9EtfE0PNUd4q6+HFyjR1KV7Rq5Svvg+OsrkDt0T+AygQaE5FE/tUbpH+cyQQUsVycf2CN0T+j7coHsCT9Et1kT5iW41wZGf6BbdM1Kek3t7eu4hOuCpfLQOw32g5CsLMNVI93Icuzmhz34LSLGBkl6eYLVF5LEVtEBL8E3fq6WXfzk4qkAxVEWzxzBxUeac7KmTHgsUK/uXchMOESd7Tm08BoqWvc5O7m3LRxKuU9uMmTVQu5Lklqku0tFpgwYvBVQForrcUTyjLM0eTYh83zqHHM0NK1mtvU2X1vvjT1YWP8cPr63gR4Uf4T41Dp+J+0a4DP3ss4ltb3HfsQXuja0d7+FPtUPwMPhb574O+j8JUgBZPIQ0vwAAAABJRU5ErkJggg==", "122:198"],
  ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHoAAADGBAMAAADvf4nZAAAAG1BMVEUAAABuZpBuZpBuZpBuZpBVT3A9OFAkITALChApzJBKAAAACXRSTlMAQIC///////8trPVxAAAD50lEQVR42u2aW1bbQAyGkzgLSNssIBQvgIsXQIgCLMBcFhAoCzA0CyjOLLvHNo4vkUa/xvSlJ/PUh35n5h/9UoRHo9GQNRn98zU+TYhWJ4HnS6hc17MBMNHKjo/3MNG1mZ5Ta51Zz11S64fnNOTscQH9cs65t+JfS5vqAnl1rsZXZtWP7nNlVuUJ0U0Nu11qu/ZJc+56cwM9JVo3sNsR0cJ047ct2m2IrnC6e3DnPizCC9lt2OWWmE3bN14uy7XFRE9dekM0Mxht26Uz/NKjbryM9LwXL+fcH9yryYFsA83INtCMbAPNyDbQSc+mJvrApib60KYWOia6C6eJkQ3TEyZeOD3nZMM0Y1Oc5myK0xErG6U5m+I0LxukBdkgHbHxQmnWpjDN2hSl2eyE6akgG6Ml2RgtyYZoPjtRWrApSAs2xWjJphgdibIRWpaN0LJsgPbIBmgpOzFatClEizZFaDE7IXrqka3TsRwvnR77ZKu0x6YA7bEpQCc+2Rrts6lO+2VrtF+2Rie+eGm016Yq7bWpSvuyU6fJL9tPa7L9tCbbT3uzU6MVmyq0YlOFVmyq0Ikm20frsn20LttH67J9tJKdfpq16StKszaFaS47c5jmsjNDabbF26A09wfYjlCas+kHSrM2zVCatWmK0pxNd4TSvGyQZmVvUJpt8VKUZm1KKE385xGMZrNzg9JsdhJKS7Ixms1OlJ7wNgVpwaYgLdgUo4XsBGkhOymBaEn2HKIF2St274tvWHbyuvuPNpFkU4HuPnyINpXoDi5lp0y3vsGL2emhm2/RaovXC+VzZ3O1xeuv99bmY9Jbht56azYHeh32VmZor+O4eJ6BLR6/+RJs8Zj18flwMgmQXWXgrIr2rZ0ujr6oLu0pgM6q96Y4RHYpfFldeQBcxGxZJtg6hN5VbgukXRUyW4J16aHv30NPPuTWAiPW0NvweMfmylKXx6vK53dhWXKmfMnzrLTKsUlQdcjrh9GgypTVRTUOOHpRWq7qimy+9bf9z0FRFtdb89ar1tu+6ezFC/6+ASlHGm62Nrh5TC5nGuj+hVu9G8lfXu7L/33eHWoQlvD73X5D/2GmOw/Rp0b6vFthTk30wZjN90uYvgDf7qdKpzmsph7pI32kj/SR/j9o9bfkKXgSi6ENU2BFO3UXPL9WdDS3Bw0mTI/7rf/ONLDY72Fz07Bk/6NCZpoS7f9ln5rGPKPu0XMyXFrVyT124mUaUI3bm+fW4dio1QGX/enCZPVinvihgjf2meJyoPjmt3PvKZm37gwzB4wzR216YU7yuIHPA2pEPATeN9CBA+ij8c/Ly5PZV9e9YTX1L3BFm7pGbht/AAAAAElFTkSuQmCC", "122:198"],
  ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHoAAADGBAMAAADvf4nZAAAAG1BMVEUAAABuZpBuZpBuZpBuZpBVT3A9OFAkITALChApzJBKAAAACXRSTlMAQIC///////8trPVxAAAFHElEQVR42uVa7XniMAwmpQPAlQEozQBcywCFCNoB0pYBAscAlGaAkmTsezBfiSTbkuHufpz/wvtIcmzp1Su3Wpesm/8UjVfUdS8n9gE8K7m3hzEC/5p0LJYlYIAJj5aBAcYcuAfS1Wf8Nj+8Ld0rtfhuTP+qfOuTNW5Mr6pKBCfG2wDwUUlWBgD4q8UAUxG4KgBgSB2fy9A748j1GwAQgo3xJvoW4EWKrlK867HcceP6EJ/SXIze4tMq3vFD4BO05TM5ugRI0JbLN62qLkOnzU/WBnj9a+jsyrbn4ejbv4lGX0yHxmdNh8bnvCfLaYe1BngOR+P7rUIXOC2q0Guc12JFcigBha1CZ8CktVz+uXBClqM3QItBTLL5F7s2C0M/aOFnorOt4SXoScuLTu20qUPRUymagpliYEM/MoSLRQ/oumfJGodOxPSUokGOZsqYCH0Nhs3anoSjSwWallAZ+t/3JdTzwkLDLejXcHQ7EH2NuKntLc7ZbvQ8HH0biL5G3KztYTj6W4GmBViGvkbcrO1+OHoN0O8OHp4sOdhTgNe1AvB0fwna3rHL0AD3KnQmFQxY6kDLd2L9Bmzxf1t+VdXXZvFmL7029KLWx5cLN5yim9tQpG61w9cJLhxwQR9ZGPjPQPQB3g9E79WOSSh6Dx9KyreVHSfB6DLlNk7cfZud64SizdUbewuwq6vAxhW9O2NcgTYb1wlFm7ZkGIze0d9J4J4fjHfC1Ra4SOlZ4+OqUpkKfFFjbQONm/dXletYMFEEXiLXI1C5niHXRyqVaosOzE7IzVWud5CkOVPteh+r3yrl4RkLwbPgwI1xLPeUm10ZtQROVOgpk7+nv6R6bEPELo8E4F0QuNn2+lc7s4cPQeDmm8+abh/WnLtniUO9L+qUZcqmCJTW787w4jCY6Q5GvO8ZLcbmn+/5kaiYihXFwJ3iNa2mbVYYibnIv5nOI+ZUlYiLfMv0a7VJUY1e9Zg7UHA04jSlqjPDiLn9Jass7DcJsdIe4zr9ZGZ1B0+DLh1o5PSkd4S9w4jueiZvPXo08LW85WIytqJhi+gkR9Pm0kKnQdNCp5EWemTTNejbS2UNKgZpJBVOSrruDPqPiGAC8e/Hk7Xf9aKPeYVtOH3oc1LiWj6Gizbijp0Dbo/4d+dSuDkhqkRZdze/frP47pbQesd6sy8jY9UtiWqz70+u6aI3tHa/G+PrjNf27dmhMb4uCfu3ZKYhO75ek8alTQ/LOSuilFkS15mMfEbjHzOGjs1pPu+fflzhxsVXibJTdPhH7DpXBU9jyYj8iFwHVwWmV2DbYP93zurPXoHzefMwD2YInNUOu431DK3DUMPXHs8Xn2NcffsoNfOwvTN14NBypsmOcessd+V6N8CPzqUMu802Yyd2/+Fm9zeWhkbWWUTWLtTV1XRq51jeCJLGItbN7U3Y4/oNnKnQjYaqrXhYQx/XaB71MP1UrHskkjWZns71y5SDb8zs44uUJo3oQd9SKZ9SJbTEzuR7NmbawJX0Y3OyptB4ytGiWGh8y7IiqeKS8uNlmfFPy4tDkXFOjXVUHCbRTmz835ehCqvpvfGZb8v40cHR+ItHEkxcPZtr3z9tY4c6R8+1U4eG79PcDnZ37IamT1e6aQtuET74JzXeHurQnrw3vd+kIvAhdIDpMhdPuBpd2YlvLPOq/NosFyAHW98VJ0KBhH1ZLAW3Wi36JPpR0/P+GHmf47jxD6Ng7ElxGnS7Qdg//0rkN3gCwtjrUSyOAAAAAElFTkSuQmCC", "122:198"],
  ["data:image/png;base64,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", "122:198"],
  ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHoAAADGBAMAAADvf4nZAAAAG1BMVEUAAABuZpBuZpBuZpBuZpBVT3A9OFAkITALChApzJBKAAAACXRSTlMAQIC///////8trPVxAAACLElEQVR42u2aXVLCMBRGg7AAZFgAYBeAyAKEfhUXwCgLQGEBjHYBYLNsJ00rqfQn93bUB+/33DNJTm6SPlyl2uTqn9JOrn1Twg7m8E04/sZ2AlAyK9I0GLh14SGomTriQU+/OO/o1TMva/P5ojD0s/ZOsnUHD2iw1np7HrwD4IEE62QNhJbuAtjTaH0CMMonThxaa73Op84YWusjsMyMR2RYJwCyZdMnnk59ZKt0w6APtloDzrJT6/dKqTkQM+gPK30OMGCjbZluWPT7tLa1ytuwMx39Cd3eGnPHsv3m19qidZ33gBWD3tozxjvf5oT2s0txz1Ee5vfaiqM8vZnMwuln9JTfildglPrh6yE0b8mGpzx7DrBjKVe2WIGn3XtNqpTng9fmoUq514/Hqkp5+ow2/TBtKpX74PtK5Ra/qaXjauUZP5hU5PIYucqbfmUblNen26C8PsMm5bUJGpXXZe6hvDIdUS7KRbkoF+WiXJSLclEuykW5KBflolyUi3JRLspFuSgX5aJclItyUS7KRbkoP6fXSvmwlfIS2l+52e6YrbyEJigvoQnKS2iC8hJrBOUlR4yg3FTLI1v5ZaVSlF+26RwJytMWwPibtKk/HRS1JSAoT6VHxVrxl2bbdPYlTY3+F1tUaKicUuih0zBqVg0K7Darmk5Q2sSzPpunWCdv62IHrf/gXyEOXWwQDvtU2u0RGpFhp8lnrBjJmnzCkeLlenI3G6sfTrvu9U+nZ59JxlcgsQAAAABJRU5ErkJggg==", "122:198"],
  ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHoAAADGBAMAAADvf4nZAAAAG1BMVEUAAABuZpBuZpBuZpBuZpBVT3A9OFAkITALChApzJBKAAAACXRSTlMAQIC///////8trPVxAAAFSUlEQVR42uVa63niOhDlVQCwFACJCyCBAi5Yhi3ASSgACAVwEwoAW2Xfzw/A9pyRRmizf65+hhzmKc2ZYVotn9P5n6LNZzAYPIp8mqnszJ76ztj2XN3PqyN+qGonnLgIDlTzvD6m9fUs+67gt/1+/3aDy9Cl2u8nXZzvXfGHFzk4Ouj7+Yql8F+FYF07aSF+bM3c/N8+dfP8mwfO5rncYx9aY/jCDO5yYK23dt0z0SsI1mlsC1vmsuikGbhFeJ4nB82di1n4SCm11vzJTJ+yojPVTgZ0kkXN5HCT6EL4mHd4dDKiEz7mWZpttLYK73M+iyzgXPiUU3xtQ2fCl5ziByv6wqgeCBQvEu4fHOyNHZ2pHuJgnwToBKo+Yi9X48TI63OZ4lofQcK0hYrnqocgXpEInHu9T81ey9CZ16c02hshGhguNjtPt/BRs5HhPbnZecTHTadtxOhj020BvF9fcb0a3g1fNDPthIsP+NakeceR0y5l2T8At4WNPF0h5+SHfqKUagRsjfWGwuN6yLpK/UaiwxkUvq2HDAQsKYpWXtpO5pCBgB3LjEKv/Ln+tgX0++NrUAOqelIP+FwpNpm7NJoEHdFgL9nrl9bThX79+f719Opb0ZWg9Gg468lGHVNJiC5NpRoaJGolGTvoUxs6rHwaUc1MaV7zC4/+Ax2VRTbNpe1fk23xGvS5Hzo0fBpb4h3LswXnuTRTAbry+Izc71jlhs7Js9VA03y484u29XWg6OySTYbPs9fJyPoygVdxW+lg1+YyOKIv8rmCPphf5B59s9M7OLIUcBDSiuroo379mqwQIS3OSZvSHD4+Wu/2nyedfu0+QAUOm4RLTFua4WaYh4GpLgSshznnZnswAuVfTlS7Um4PiEdxFRzMVrQ1kBp+oS1ZIDf8SHsqB8Nj2ge7dRakIiip4RfUiQZShr5FrWRPqHoK2/+OUPUL10mK0VPkNXEfukQtsNjnRPVAnC0pnXtIe/cyU8PHevfrHRs3r5jT/V48Euw78X8k0XC6BS5taJ7qi0cuGLpmHSfFmz10z03xxvMSuPTP5GlzNLtuuKvZ9bet55JoxPDApYgRw3Ed2b1/ZvcGlv+K4biG5e13VMz9N5pv/xFpqVIm6NOb2xBhqpE9NBO/0SbQKVYIE0ObjlenA6LYEA0sv7EPQFIzq8P28HmmZk+TAbL8RlUBQb7U7v8vkMnXiQ1ievWJbRtMea8hAwFLG9UGTZjLkIGAJXSYg6YafRywIxhibXDIADcndA7MLM/F/4BwkzrXhU0TRqekUIGLdCnShSZLQkeelEOz6AvlNZRDJze0beqIuslSQTgXGFNq8VuO7kunA3NzZ29Bq59Hs7MF21zAhPadt/hq7uO1uSfaL1t8MtXvlnjfUI/Xwe9l8nsV/V5kv2rgV4n8qqBfBfar/izzqAabZx4c61lWli941sMyrpf7tgrPuHi2F04GT3ML2/NjmgaWy3G96kXCDHtrYKnV1gKz+/T6+9i7md1znUVB0T8tnQXb1aTf+2/7xMaro/Ls5vw6Sb8u1q+D9uze/SYHflMLv4mJ57TGb1LkN6XynJD5Tec8J4MdmfD8xenjjbuNKFMWzCZVJHE4XmiSCD+yy1QdJdrEYnapcuErq8teTBtoH+Z7zW+g5TE3wPP3fWrZ0DyYwEvbwiHjucS+Lhmw8ESyqhkwm5Y70ZZpuZy6qotPYuGKaqesuxXx5YaofcmzAldv5a9r1+3YULRbO1TwhGNZf9fx2epttVrPBOyykNwUv3Rdph7ObtjZ5JH+dpD/itxv/dTx67//A4PQhxCh1koOAAAAAElFTkSuQmCC", "122:198"],
  ["data:image/png;base64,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", "122:198"],
  ["data:image/png;base64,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", "240:198"]
];
var VC_CLEAR = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABAQMAAAAl21bKAAAAA1BMVEUAAACnej3aAAAAAXRSTlMAQObYZgAAAApJREFUeNpjYAAAAAIAAeUn3vwAAAAASUVORK5CYII=";
var VC_WALL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAaoAAAO4AQMAAAC5wCAMAAAABlBMVEUbDQoXCgi2BroPAAAAAnRSTlP//8i138cAAAC7SURBVHja7cuxDQAwCASxF9l/ZyQ2IBWFr7nKyfSWq3yFYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYRiGYTdYA4wjB4TfPbkVAAAAAElFTkSuQmCC";
var VC_GLOW = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAI4AAACMCAMAAACd62ExAAAAQlBMVEX/KiD/KiD/KiD/KiD/KiD/KiD/KiD/KiD/KiD/KiD/KiD/KiD/KiD/KiD/KiD/KiD/KiD/KiD/KiD/KiD/KiAAAAAhxaAuAAAAFnRSTlMQFBgcICQoLDA0ODxAREhMUFQMCAQAL6VbXQAABSVJREFUeNrt2+GSokoMBWCUQQf16ji47/+qt0CBpHNOOo1zt6bqdv4tNPDVSRiBqm2aptmNtd/v923bth9jdV3XHQ6Hw3Gsz7H6vu9PY52nukz1D6znvue66ZDx2Okk0+nG847nny40XnG88kRonjVrFk5nOL3mJJrrVMizcHrD6SRnn+McZg4IR2GuohSIxHOQ8XicNuXYcIzmmhT04HhmTutwzOi44VxBheKBw7NqdnR0FIdpbrfbzfNATodnOT86qldGc1sKeky3MsNDOWp0ToRzU0U4J3d4MAdOMu4V06Qev1t4lrOTjHsFNcLjd4vPcnaSTa+WcJ6Cr1etHhWP6Rad5Tc4azhfX8qj4vkhzgFxzikn0QgPHR56a23jXMo4l5/jHBlHjc7EuN/v98UDhyd7p7/HuUrO/T576PAEOfvmV9Uv4/zI7Nhm/e3Z+fuj/Mtu9PyfwSviXP+DP4O/6Dcr/4uePl+kGjw6G3/R/ecd/YCBn3f46BRyih+/rkzz9uPXtofTq6PZ/HC6iz+6r/Gkz+7qVYu/aNEba9fEbi0WD3/PIuEEbqzMLB/dd+KsJtOrHCfTrZP5YMDfiS/4m8Eh+lIc7VbyAYN8Mci9E7ufDHbvfFDhH3iiH1Tk9x0+PDoe47lwDNLYXqHRIcPjxsM9F/jxywmHcwrimT1atGw8l4VjOU63sGcFTSb5rzPVOL3aNSXdEhzkYRrE8Xr1HegW85wdDNc4vfpeOSQe7FlAZ2x5YajGhiM5sXiwZyHJLUYTCmfklMYzexRI10lqSsLhHMeTAWkM1Xgc3S0UD/RY0brHaFg4olcjJxiPnB8JWklym8RADQxn4YB4YLsWjwKl1SuN3yoZzsTJx4Py4aC+Z9nkwlk5fjzK44N6FA3XqHCeHB1PiUeb1OYCzRKO4NB4kEeDQH0yjRvOdzPk41GeBfSZt7wwOc0aziA4xZ7PDKZEs3BoPNQjQClJ7jm6GhiO4sB4lAeCcGmM1DjhjJxNnmMMU6iZOAPgUM8KOmYtM4ZoEs4gOTAe5QEgS5L7NEZqWDhPTqlHgVgdNmgwh3rioBRDNIbziHlMQJ5ILFKYrObRPB60XdAjQYikdndUA1v1ABzrSUFaRKuDGKNJORs8XQGmRDNx4h4B6mKWGRPTCA4eZw+ESWoBxOAxXjkinrxHg1YW2PwR06zhPJo/jkc3bAUhEbfMGNkoovnz4vgeAPqIWhKMqxk5Ih7pgQ1TIEZSS9qWNkpqXuGMnJCHgDTK7EoxOc3E8T0WZEWwWoJxNE9O0CNAbdyyYAIayeEeCOIktSjFMI3kUE8GlKLMToJhmplT4AEiUuKQoGbhAI8D2hdZMAZpVk7Ao0AeSa/bxTWC43hWUCKypnT/LsW4GslRnjjIqwzGaBTH9QhQjCTXN0GN5kAPBu3iFoPhmoTz8lCQFkFUuqLxMVqTcojHAfllMa7GcJKGIVCUJI9IMQPEIE4SEAY1JRaGsRrEST0ExFBmkcFwDeTMHhsQEGVKHJpgkAZzLGibCFhcDOVYjwRFSGr5ENRQThbkmNJ1YYzHQSAjytdQgPE5i0eCho2WBeNpfI4AKdFQSlktD/96GQ4FuaZ0ZRQT4EiQEWkX3vuIY0IcBSIiVo8iTJCjQVGSPiZ2nSDHiHxTujZ8kTgHiAwLLii5QhGHiZwqPH0pp4S04dRbOAHT1rNu5hDVm6d7l/PDVf+fROVUTuVUTuVUTuVUTuVUTuVUTuVUTuVUTuVUzv+T8y+DuSm12MoHIQAAAABJRU5ErkJggg==";
var VC_WOOD16 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAACAAAAABACAMAAAC5zmcJAAAAsVBMVEW3dTm0cjaxbzaubDOrbDOoaTClZjCfYy2cYCqZXSqWWieTWieQVySNVCSKUSGHTh6ESx6BSBt7SBt4RRh1QhhvPxVpPBVmORVgNhJaMxJXMA9RLQ9OKg9IJwxCJAw/IQwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSthprAAAAO3RSTlP//////////////////////////////////////////5SQjIiEgHx4dHBsaGRgXFhUUExIREA8ODQwLCBu+hEAAAEvSURBVHja7d2FcRgAAAMxN2VImZmZKWn3HyyDvDSGzz5vAEDPKQAgZwcAQM5OAwA5OwMA5OwsAJCzcwBAzs4DADm7AADk7CIAkLNLAEDOLgMAObsCAOTsEADI2VUAIGfXAICcXQcAcnYDAMjZTQAgZ7cAgJzdBgBydgcAyNldACBn9wCAnN0HAHL2AADI2UMAIGePAICcPQYAcvYEAMjZUwAgZ88AgJw9BwBy9gIAyNlLACDnYABAzysAIEcCAABFrwGAnL0BAHL2FgDI0QEAgKJ3AEDO3gMAOfsAAOTsIwCQs08AQM4+AwA5ZoAAUPQFAMjZVwAgZ98AgJx9BwBy9gMAyNlPACBnvwCAnP0GAHL2BwDI2V8AIGdHAECOLwAAKDoGAHL2DwDI2X8AIOcEVDR7JiheOjgAAAAASUVORK5CYII=";
var VC_WOOD20 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAACAAAAACACAMAAACoJnm9AAAA9lBMVEXGhELDgT/Afj+9ezy6eDy3dTm0cjmxbzaubzOrbDOlaTCiZjCfYy2cYCqZXSqWWieTWieQVySNVCSKUSGHTh6BSx5+SBt7RRt4RRh1QhhvPxhsPBVpORVmORVgNhJdMxJaMBJULQ9RLQ9OKg9LJwxFJAxCJAw/IQkAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACtXFl0AAAAUnRSTlP/////////////////////////////////////////////////////pKCcmJSQjIiEgHx4dHBsaGRgXFhUUExIREA8ODQwLCgkIBwYFBAMCAQAT0wvjQAAAkNJREFUeNrt2unaCAQUhdFNpSSkENKgNJiLVDQZIk2G+7+Z7qIf37vWVbzPPmcDAHoOAQA5OwwA5Ow1ACBnrwMAOXsDAMjZEQAgZ28CADl7CwDI2VEAIGdvAwA5OwYA5OwdACBnxwGAnJ0AAHJ2EgDI2bsAQM5OAQA5ew8AyNn7AEDOTgMAOTsDAOTsLACQsw8AgJydAwBydh4AyNkFACBnHwIAObsIAOTsIwAgZx8DADn7BADI2acAQM4uAQA5+wwAyNnnAEDOLgMAOfsCAMjZlwBAzr4CAHL2NQCQsysAQM7hAQA5AgAAiq4CADkWAAAougYA5FgAAKDoOgCQsxsAQI4TAAAU3QQAciwAAFB0CwDI2TcAQI4TAAAUfQsA5Ow2AJDjBAAARXcAgJx9BwDk7C4AkOMHAACKvgcAcvYDAJCzHwGAHD8AAFB0DwDI2X0AIGc/AQA5+xkAyPEECABFvwAAOfsVAMjZbwBAjh8AACh6AADk7CEAkLNHAECOHwAAKHoMAOTsdwAgxwkAAIqeAAA5ewoA5DgBAEDRHwBAjgUAAIqeAQA5FgAAKPoTAMixAABA0V8AQI4FAACK/gYAciwAAFD0DwCQYwEAgCABAABF/wIAORYAAHACAAAEAABwMD0HAHIsAADgBAAACAAA4GB6AQDkWAAAwAkAABAAAIAAAAAOiJcAQI4FAACcAAAAAQAACAAAQAAAAAIAABAAAIAAAAAEAAAgAACA/9UrACDHAgAATgAAgAAAAAQAAHAw/AdoNM5mzFdA8wAAAABJRU5ErkJggg==";
var VC_SPINE = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAOAAAAE4CAMAAAB16Q8lAAAAnFBMVEUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAQEAgICAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACgoKCAgIBgYGAAAAAAAAAAAADg4ODAwMAAAAAAAADg4OAAAAAAAADAwMAAAAAAAACgoKAAAACAgIAAAABgYGAAAAAAAABAQEAAAAAAAAAgICAAAABXjYG+AAAANHRSTlMMEBQYHCAoLDA0PEBEAGRgXFhUTEhEQCQ4PDxsaFA0OHRwPHx4SIA4WIRoiHSMkISUmJCceCKReQAAAzxJREFUeNrt1u9SozAcheFAEqBVoNA/qKErCFIRi9W9/3vbSag7+3U/NvP+7uCZc84kQgRBKJWO4mS1vrtPb/Iye3meb4qy3O72h/UqiSOtZBgEQgjnq+Lk4fHpVoFpmhpj6jrL8k153O6csHLCH1/06/m2gWnaNK0xdbYpykUYXYUWWEUvtw9Mu75vWmNDdMI4qhzQDfDVB2A6DF3fmHoRnlbLDEUodfXmBzAdx6FvWifcr0+2pDIUUul3X4DpNA6dFRbHpaRaSSHVhz/A9DwNXWOypaSJXaFQ2ifgfJ6G3gldhJVWQn36BEzn8zj0bZ3bFbqO+ga8zNNoS2pX6DoqtF/Ar4uN0K3wcLLfGfHtFzD9mqd/Ouol8Dx2TZ0X1xH6B7xYoLFPoZ/A3wsw+wGGwvMDCBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgwP++78+P97fXl1/PD49Pd/fpzd/X5Tx2jcmL4269iiPtH3C2wDovtntfgdPQt3VeOmClhfYLaBs69CbblNvDKbFA5RfwMk92gllx3B1OSVQp34CzDfBvQyOthNI+AefzNPSNbeju4CaohFQ+Ac/T0Dnf9tpQKaTS/gCnceiatraP4GFpqBSh1JUvwHEceuvb2AXaALUMRSiVjvwADkPXN8b5dofTEmAoglCqKvIB2PV905ps8dmCVkqGgQPqKrp9YNO0xtTZplh8tqAOeBXGyW0DjTF1ndn4josv/vGJwAmjOFmtbxWY2cvzfFOU5Xa3dz43wCAQfwDp2YZvi2mH0QAAAABJRU5ErkJggg==";
var VC_BOX_GLOW = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIgAAACsCAMAAACXWRRAAAAAYFBMVEUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD6T+iNAAAAIHRSTlMABAgMEBQYHCAkKCwwNDhARDxMVEhQWGBcZGxweGh8dOXvMJcAAAK2SURBVHja7dzJcoMwEARQbHYEYl+95P//MjWSEAj7qkkO3dcc/KpHLufUQeDmxpbge8xf74z5AjoQYRhGUeA9URSG4YFxHEoRRXEcBwyJ45gwO+VwWEaSBixJE4fiOoiRZTyQLFOUk8TcZXfkBQ+kyA+Jvs7VIXgg4ioJzGGiSDvKigdSlVoSReY4gS3EOCQPRFqJqcRAVCF5ISpZ80BqWYki3yvRkKMQUcq64YE0tSzFuZLAFkKHkW3T8UC6ppV0HFuJgVAhhajaput5IH3XtJUodCUasl+GCqmHceKBTONQUyX2NjuEXogqZOaBzLqSPEvPEH0ZVciy8kDWRVdib2Mh9JWhQjYeyEaV0BfHQswTUZehQh48kAdVom5jHkmwPxG6DBXy5IE8qRJ9mwNin0g3rXyQderOj+Qe/JMAAggggAACCCCAAAIIIIAAAggggAACCCCAAAIIIIAAAggggAACCCCAAAIIIIAAAggggAACCCCAAAIIIIAAAggggAACCCCAAAIIIIAAAggggAACCCCA/AMJDUzZaRjOjRo7DaNGplzIn4zlHBC92iNkPfTL6/HmcLwfr6Ufaimc1R67Y9SM07z9MEjeP9s8jY2zY2SXndTEVL+s2+PpPY9tVYXsq1vu1pUe3Vrm1+Y9r3m57pC5M2QkmZZ5Xr1mnpepN8tspxkyWwnNbrXNMPb95Dl9Pw7k2LfqjoW4/TilbOtm6LxnaGpyFNfNvGNFsKxkWzOklVV5WhG8O7uKemiyrCRDFCNLE3dX0ZEUQpTeI0RxcdwuY6RplucFQ/I8S7/Nke7zrAlRWJKqOpyBVnevNiGL/yRJ8rlZe0j0dC5hPCc207lftnOPKWFK7DX6M85zwvuPobNqvGN8Rn3M56rxWWIs3nOeej7/g3D7u8Hp6wT2jdfyscT9C79Hd93euCvQAAAAAElFTkSuQmCC";
var VC_NEON = ["data:image/png;base64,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", "data:image/png;base64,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"];
var VC_SIGNS = { "alquiladas": ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAoAAAABgBAMAAAB/ON67AAAAJFBMVEXXuYIAAADOrnVqVkc6IxkqEgrlzZ/JpGawoIrQr3T/89bu3LT3veZpAAAADHRSTlMdAP////+X8//P/1oiyP1fAAAEPUlEQVR42u3dP2vbQBQA8CRDC53iJUunSiYRN8oyhIx2Bd6lBx7bbu3HcGwwmtospd2qQBDXpcnQQj5d+96d/rg9mYYQuDu9NzhxLifiH3f33p0T5WD0bxz/DKQ1UZ7+GNkcBwa/D9KueOMY4J1lfrK8dQrwmbQubg5dAry3D1DeOgT40kI/+d0hwBMbAW8cAnxhI6A8dAfw3krAW3cAv1oJ+MkdQGEl4Ct3AK30k9+sBTw64HhUMCADMiADMiAHAzIgAzIgBwMyIAMOLp7iNKbcbldDOY15EsAQYNbbWKVzMSjAKcDygQNwClm/0XSfLgNiXAPE/brpg683OMA/A1DuBdxpjiaCAXcXOYBC/u8IjJJ9032gI3B/bHbWwA0w4ANjNwsz4OPH43AAoyTN1egJX0N+rr44BshFmOaFrJIck295mejG8jKF+ap2ygXWh7BS16O2GBdEwOfGTr4BjunF4ngJ6080YISZNZgCZY8pfRsuc+v6E81Mj4G6HrUtG0BjJz8B4QIL5V1Aej7Bh4VuRK4KWotrwsX5WtL1qnQH0NzJU8CZfpEtYCeyGhAK3TKrSxu4QMClAhyDCfCvTt4BZiucYBkOp1yUExNgLsrpQqBHTFwyipvqL8ZLxQoQx6KMzltAUyffAENBIykTIUDelMoIGFc0IilTlLH64owsRHcHjEQXLaBos3BPJ9+ycBlNUsq5ONTiDmChthcqU2BGTTUSzIu2XMEJm4sGELJVp4wxdvIMsFnp1RoYd8oYBJxpwLDOrDS566E6BljS8O2sgdimAc2dPANct8ucTpkmQL2sYabVH+s0nFVU8XWycNZMYXMnvwApD0Sq1khVPWMCDHFujttaTzvj6KNzVgWoSslcaMCeTn4BIgE+4Iurkt0SuQM4xsmtLNTELOo0nF9ikwaUUdqUhlRhmzp5A0jTLcTXRxVMKIjBDLhpipGtKv+K5jJrfKIAsS3VgDk9Gjv5BpiJNQFmumjrAVyopLxZiKqdjRuAKT7RWXghFCAljWVfJ98AdRIJ621DD6DOA5vuhkVJZVK2ZUxzvkCAxk5eAQa4Ns1bwEz0JRGApLWYtW+UqGOYDuBCzVdY9nXyCpA2GtsWsKcOpPc8xo1FMxkrDdMBpHJvU++JTZ38AiyTPKb1aefIzlBIZwVZtMeHdRWElY8CjJJUbzjKBHc1PZ2G+sY6/50IB/9yEQMyIANyMCADMiADcjAgA7r0W/p80wneC/MUZsAhr4GBjUtg6dCNd66sBHTo1k9XNqbhwCHAdxbO4TJ46w7gXWDfEAwCh25/9zywTjAIzhy6AeNJENhFiD/P6cgdwOOrwL746BDg6MhCQKfuI31in5/FM9h0K/hftvmduXUrePtWQYtXQCPg6Pj9Z4uG3xer/5mDEZCDD1T5PJABGZCDARmQARmQgwEZkAEZkIMBGZAB/YzfREr9wJYL2MwAAAAASUVORK5CYII=", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAoAAAABgBAMAAAB/ON67AAAAJFBMVEXo0qUAAADJpmlpVUY7JBoqEgrlzaDIpWbQr3Svnon/89bs3sP+XZusAAAADHRSTlM5AP////+W887///5P5NPYAAAEpElEQVR42u3dMW/bRhQAYDtDEKSLtAQZC1YJEnlzyMHiJvcGgVt4b+CWdCr6CzoWGVqga6wh9FJQQFHeLYHFRdSfK967O4mUnBhJhtzR700MRRq4L+/eO55k+WR8HKOHW+VNbN+cjn2Ok1v8flNexb+ngQH+oDyLj2EBPlTexZugAB/7B/hPSIAj5WGcBgT4xEfAtwEBPvYR0OM5/OCE49viUPRvHzPwv4CmcOsjoA4IUHkZXAMHGwzIgAzIgAzIwYAMyIAMyMGADMiADMjxZfGdtrNqAEhvfaUBkNNwtrPuBkwAAF4rpZZ4UDDgVwEW3QMG/HLAXCn9WcDNq7vfC3i5uL+AslVafBqwjiG/C3AjujffO8ApDflTgEu4ExAT+B4DQsmA3wCYAMzUCmTCgF8HGANkqoHcGuj3Ai7NGPEoNdXR8FSA2A22nZp6z08xyAtl8xfN6O6SAGshS1tCL+mgiuXFEAFfAczVxAFqVxWVuiK4LiAeZ5iRsl3hKVo8wnwPaO7OCDAxiVvj/UhJr8XDBESKwgBOwHnV4ggQLzeA0zUemQoqpztAczcBXpriaq8paPbC7j9nSIAXOBkTmBOg5cKhmwH3AZeYb0hSNuhlcGDmAO21mf03Gtc7tWSogOcC5FbQlCvUaj/0Zwi7uegBTpzorEHjZNHixHRgqb17D/iaCuYW+1QlhgqYCpBnDhDTrsSxFvvm2+nCDUBRUdJNAKbqgz3lujDO4HNVpTWlbmJ/CrYoyBB3gecGBzhLAD4AXLvx5oaMOkRe9gFXAHkNEiBb4vOL0u9j0QF0V5plzBLPJbZvF2tXF4YHuMQ6KLcO0NR72VINxPbZAcTFyxpyAfMlQtdueltAtxrcA+5qakE/U62HCNhgJ86PAI1O3gOsBMgGCoE9u7CLFgZcA/wMue4ATtxgabgdQJ2AvIIswVXjHCe0vF4z4Ap6NT9vbSXELRasW91HuQQf+VICTKk39JrIcQ3sAQ61BtKiI9P7LlxTY3hpahwBmocy01ASrJpSwAwTNaOVDQEaeDhXN2m/iSxa239gPswuTFmS6sN14HLRGsBJZ6OGOks5MUvtyS5xzSo5XXfWgRbQPO1B3u7WhgMExNHP9OGTiBm6q4UWcE0CjXnBPZwV9i2VtBJHgCsHqAe7kJ7R6Et9+CxsABd2r6XYb1TRTgIWScKhR2mDnJr9hx6g7dR5a18bKqCc6t5uTGkBabTLPiDtZdG1gpaF7hBSZVKwC2hTMG+poMqrQQLSCkMf7gduYmE38nQM0u6PauovNW1iYZuWpQF0u35VDPJy2gVUGzx1jdNfyHRwXZh/T+SzwR/t4M/GMCADMiAHAzIgAzIgBwMyYPgfMucvneBn4e+bgVMfM7DiDLw/GXjmYwbeBLShGvkI+CIgwHceFsEqJMBfPEzB6HlQgN6lYBX9GBDggyjybC2to6AAn0ZRdOYRob6JoiikrwAdRR5GSF9Ci3PYt/B4Bt8C+MQ/wLdBAY4f+eb3xzgswNE7v/xehPbHCMajX//yh+/3P4P7cxgcvJ3F74kwIANyMCADMiADcjAgAzIgA3IwIAMy4EDjf0Q4fauAbEVkAAAAAElFTkSuQmCC"], "doblajes": ["data:image/png;base64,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", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAoAAAABgBAMAAAB/ON67AAAAJFBMVEXVtn4AAADKp2ltWUo8JRsqEgrlzqDPrnKomIP/89bs3sPx4LrF8WB2AAAADHRSTlMiAP////+V0////1rsFz+1AAAFVElEQVR42u3dvW/bRhQAcDtDi27Wkg5dCtZtynSLRUDSaPkAQWN5B3BsuhRFlyJDg66RBJSaChJoecwWeiDVKRkKpH9de/fujqRMy7aE+Hjue4PFryPNn+/j8STbR4OrcfL3hjsam5+OB/cbRx1+P3KH449j64D/cKfjL9uAH3HH4zvLgO9dB3xtF/Az7ny8tQr42H3A51YBP3Ef8HergO/dB3xtFfBX9wH/tApYuQ+YWwXkDyDuE/DREcZBgYAIiIAIiIAYCIiACIiAGAiIgAiIgBh3i/2ns/IFYeeHzTtljLExLBaMsfiGYzrXLU9n3QiYE8YizhPC2Ly9Z8XkHgTcEzBlCHgQ4OpugPliDC8TBIQI7gIo+ssxvCBgY3u1uVtbFS8ICNExqvwvATEP/NB5YKsGXjJG/YJMfbHEoDolQ0ZHFYwqYT6MOC8JXYsVDjvXnJ/Kg+kSCsW8PCNs6qvaVBI6qWvggsDZ4OJLNivFMbm5fNUow3l5wejIoSYs7uBrOXYYwIyI17ACwCWL5BYaSMA8gIO2AFNYrSTgM3F4rAHlITN9cbE27QBUZWQheW2XAIUJ9Q1gAAtzCUgJiyC/YRIQxMJqC7DQZQTGUCyeK8BU11HT3cnYBlRl4OfjGKC6Iw2o75FWCi5KiAHUi3E3YFQLhQpQ4asnxNPrAFWZjDkLONeA5h71zUdpfYOpuOHlf0dvA9K1AGtg0EoCiotNCug+dap5LSCt5PnzhWOAstLNdRoTiPZcyi0CcJa/gmOIUDgVRVNd1eo0pvTleakv1iNBDLUyzqQIEfVZXTqUe7cB6zI0dioPlKOw2HKuNoheKFJfRR/oQ1dYcTmIrMQhqW5szTywPLtQYGwsOz4AlJVPnD/WXSD0k1dG4boMnfQdMNgJaOqhBAxVNqO+Bq3eqgbMh6otZ7LtZwbwsu4QTMrcBajKZDqVcgAQbv06wFUbMNoGrNqAuuO8BWC8CxBGYVHtewwoe7lKNpnxbWvgDYDivkcbYgDTPQBT2CeH+XG/AcXYMJE/6/jaPpAw9m27CQc7ABPCwionpg8sdjbhVAOeN/tAlXcnQ9bxSN4vwMs6bbgKCKNwoUdhAfilbJtEDSIqScsgucvkY0amSSXgLF+ZNEbkJet6vsKMtxIw3AQaUJUpK/kT7DlgI3HtAGzngWETPNSL1IeTUB8y699E9nFajwJ1Iq3XJyYBUHmgqcytRLoIfQE46TeguY15F2D7SSRsg2cGUJ6E+tDrv2LNQYQ1H+WCJqB5KGRjs9gAhDJds2A9+5B5XY86APPWs3DYBA+1gMoOxavcsBZlQtIE1JMJRQuwqAEvrwLqo3v+KGeMJrwLcGs2Rt+2mo2BnQKwaDRl2XwnGvAM3hkAwMa19JXPIBsk8CgIgI0yvc8D1Rsa0zXvBuRlcz5QHr8g0xiSGZ4NmSr6BWHTivNCvORDNqpH4SXsgLYornVhJgSzIR2pAbwgdF2PwlAmMd9YvwH3ieDgtzwd+T2RDwC4Vg17joB7Vr5nPAlufucHAXe0XpXYIOAhgDOOgIcAds50IuCtAbvmORHwdiESw67sDAHx94Xxox34GWkEfPAfLsI/OoF9oN0a6LtfAxOsgS7XwKfu18A3VhNpz33AJ1YBXzjfCSZ2Ab93vgp6X1kGdLwKJt43VgEfeZ7TuXTueZ9bBfzU87ynzhLmbzzPs/snQE885+PYKuDgnet+99oFdgA+dh3wuWXAwcdu+/08sA148sJlvyf2/xnB4OSHl67yvfylB/8OAwOns/A9EQREQAwEREAEREAMBERABERADAREQAR8oPEvH13kj2Pfd7AAAAAASUVORK5CYII="], "llegadas": ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAoAAAABgBAMAAAB/ON67AAAAJFBMVEXiyJkAAADJpmluWks8JRwqEgrjypvPrnT/89bq1aurmoXu4MTGJDvQAAAADHRSTlMhAP////+Y1v9c//+SdcW1AAAGRklEQVR42u3dMW/bRhQAYDtD0dFa0rWg5JSNN1cChHCTxEXeonsLpyZL27VD026FDKQMuWVoA3S0CBDWZmpg7T9X3Ht3R4qiZFsmTdp3NxgyRT2RH4/v3ZGyfNDZbEd/3/jPv938ctipoB2U+P3s69E+HtYD+K+vS/uvFsCvfH3aj3UAftEI8FMNgEe+Tu2wesCXWgG+qx7wa60A/6we8ItWgJ+qB/xdK8CP1QOmWgH+VT2gVn5+aAAf2B4M+OLAtAc1A2gADaABNICmGUADaAANoGkG0AA+vVbVxYTXl5epjhcTHggY9lmMDwKA6cazKwBmBwAwvEuscwCI7wsQAcw2lwbuOG0N4AB4Gy9L338ltz8CZrcHcABw1jLALVs0AGApHvKy55sCDN1S1oYBS3oYAfLlC3JsAWB4MfTnrQQs7YIR9cDABcdvA2B44cIQe6DXPkCvnGjHlj4+oHizqGU50POTLYCqCrcLsG1V2LtPWm4DYKvGgWuA8z4wGtBc94FNcftT3hGBOb4f8nXDvhoRrgF2XZhit0hcFmNQzFiTJfVkmCYE2O0DeyPz2USl1qCPQykezQlc5qwBykA9KncnGB63bQHUF5NJLlYDgHM6hbkjYL1IcEtTAgwHtBgBF1knyAOu+Cocm//OKChGw14X8aEmPqaUO8LKnssbAV+XxQQ4yMYECKgCbQAmItZqWxl8LMAevT3uE2egTZaAYrtTDjhzs93OAQa0j05WlDzEoJXPZaGSgMwWr/DWShm9ZpLDQEAVqAjIkD2V716Srx+zCsfySEMsjqgADMXiYSjXnaVFwF5BLfeQpdgB1wBhKN7Cy3IbyGj5J/KALC0CwlrPLJttPiIgdRSWLvjRH+QB+WK7BzBSgGwDkE+uAhdYmuQA2WnK+0Yc5g7SYIod+cw/5jTXp9mU8WYAMFSAszygDFQOOCxuVyOAvFP1+HadA3i8KzLb7xLgSiyehQOBCnYBkL8Ae1d8DADLawScLyn8EDMsPzIQ+5f0ureyPimnM774jEfzMFXkc6AMJKpwqADjBET8KXbDuDlAR+4GlwpkEsK9POb7G4g+4uG5FxcAAzz6fB+pbFIV9q8uJlhVcbfFMCa86ONEgkuLio8ieFK/pXfOcMUwRgQqArIUi845ZLiNAfIErFKcGrLhnshzhd2oQXcRUFWJIdFF+FOkJofCBfTTFSf4Kpf2ZZYFD0E2AGWgIuAsA4xxJOE0VIXFaEABJnsDOjlAuTAPKKk8ITm7C6AKtBvQbQ5QjKMrBowAxifROiAvSMsE10mya0C3AKpAOwEbPIUpIdvrgM7egDOxhwNRWESOwt1ciWrBM+S1KyPdAqgCbQHMcmxjgCt8c7Xdc+wboajCPV4/ZK4vBwxU/uGpHWsj1lI8ZXEHpyFWzR4HxGr/mqYfsdwImgeWAWaBfKoxRUCqwovmqjClqzMxtuV0xXEgDeK2A8ouNFJjWgJ0sC+rDoaAHl3Oi6ZpBngsx1LbACkQDanzc2Fcv/FxIE0asqmDrSZvuJFqgrIdUI5qR9mszVMZwcnNdlbq2Si/y+e7AHOB8FBsADY+E1FXY6L1iaqcCy9uBwwkYJbOMBrD1LVSgCjVzwCn2UBwO2AWiB5uADY9F/bkzQ/hZouRlwSUV0N2AArkEV0Ymam8MIpUx/lBDmNmiQJUN2KSXYBZIFxvE1B0wVFzV2NoXoRX5cQdzq4Lk1O5J/M+/rYL0L9wgb3h1w4XMLYpKL9YR/sdTNgpDTb41UIEvO67MM66DL/+OF765QPpLBDfrvHNBqDfnfANbN+N9X3/PMO9802LZ/7JhD3slmowYgD3Auw7/pW7z+0PA5ivp6U34g3gPQBH5tNZDwJsSQd8soCsHSXkSQ5juhNgY9t8wPKZNPPnruZD5gbQfEpf4y+dqOE7E/QCnFcPaBtAU4UbzYEnWvXAq+pPYUsrwO+qB/xVpyQ4rwHwvU5d0HpVPeBnS58uOK8D8IVl6TIUDC3r2+oBv7Es60QHwvDKsqwavgL0yNKp1fAltJ3PGvl936kB8KVGgO/qAOz8o43fH51aAI/ea+L3qqZ/RtA5+umDBnwffqvr32GYZi5nmXsiBtAAmmYADaABNICmGUADaAANoGkG0AAawGfa/gdB4uMTRapAvgAAAABJRU5ErkJggg==", "data:image/png;base64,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"], "terror": ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAoAAAABgBAMAAAB/ON67AAAAJFBMVEUlAgIAAAB+KSVJDw46CAgtBQUcAwMoBAT8aV0uBQUsBQW5Rz881Y5tAAAADHRSTlMjAP//////ov9g5f/6scToAAAEIElEQVR42u3dvU8bMRQAcOhA12Ri791wUrbEw0m33R1UNGuToVOHcKhsLKCul+VJXjogKjF1qJDKmGQ4qf9c5a/7ilEotNKz896SBBIj//LsZ5t8HAy3Y/D9Mccbj18Ph4jiwOJ3neOOi0PcgPc59viFGvDtAj3g6TfMgLc5/jhDDDhYOAB4eogX8Dh3Ia7wAh45AfgZL+CtE4BneAF/OgH4ngBfFx/wAi6cADzFC5i7EWgA3xxQvCoIkAAJkAAJkIIACZAACZCCAAmQAPcuXncaE0HJMgAo8wqA2+8zBYCNt6cxuwErkLFilm6kwoYAnwUIpaUbMQAsCfB5gBD+U8CsWu4boKXDyUsBs8jant+ApX0ODF8CmMJeAXKRMFafl1bhfQOUHQZm7wsBPgMwk4DZSCSicJTXVsqmAzgWl0EDVQFPFKDIYs6a4qPKkvhloJEjCERTY0GbmXZE7k8q7gdgJLstFOQ1vg2Ydgt2ZibQjfQDKFkXMNGXoqEVKMAKlurvSVrxsAi4D0OYKzaAtXayAOp7mExLoAZMzGPbgJkpT1MNZup9045+0nwoIqXpVqk1tgHT3poxqgFNLpYdQAMc9gDTBt4LwDoveCDnJgnAxr+3AOPumjGDGkKQrBOTmwZQTIsT8eseYNIsnTwCDPMRk6NSQQWmwLYARW/X4zrR5MCfVEYoTOvcVFVYPBtyuC4lYJBIwHKyrttRTfLJOx/2wkwUX3mLxXo66wNWMsXqFc1UMskqLHM26wOaQVpOFXqmV0uRvIhM4Qq92ImEeT7WV1mix6kFsDTdr1eAUwPYmh0VYD3VlYpaAnJTuBpA5gGgWJPVixKWtub+HYBhD3DzJODGrMkNYOwNIG+2D6tEdkil4Ob/Aka+AcZm5cL0aF5a58CsMweuZSL9JaBSqzwELNW4SpgisFbhpK7C06YKix+uWWcvrI8hJq39chuwVYU9AgTJwWIeyIXdjnVg2l0Htg4V1c1QT6q8D9hbB/oECM0yxlJEejuRuuqoO7UA1c0wfgKwtxPxqYgAbwA56wMaMbMXbrZyRn/Zru1h+gRgby/sC6DkGTWA652nMa1M0rbL1j8DINSs24Bp5zTGF0BReuW0x8Spn20nsnUemACU5jywaqVmno+a80AebAE27bgPSG9zoLc50GtjCJAAKQiQAAmQACkIkACxv0b6oxM7uRPaytEQpiBAAsRYRM6dKCJzvAeq5y6U4ZNPeAEfnAC8xAt47cIYnl/gBbwrZuj9ZsUXvIBHBfpZ8GReIP4AxuOiOJ9hTsLZbF4UiD8CdFC4EIg/hHZ454AfninQAnjsAOAVZsDhPXq/H0PUgINr5H7Yv4xgOLh5QMx3eYP96zAo6ESazgMJkAApCJAACZAAKQiQAAmQACkIkAAJ0NP4A6yJm0StN7LVAAAAAElFTkSuQmCC", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAoAAAABgBAMAAAB/ON67AAAAJFBMVEUoAgIAAABxIh9EDAw6CAgcAwMnBAT8aV0rBQW0RD0wBQUoBAQGNj8pAAAADHRSTlMpAP////+w/2//9tZGWVjdAAADdUlEQVR42u3dv2vbQBQHcLtQKJnsJXSuBcKrLQhadTLE7tKhF0I7dQiUjvLw0NZC2j/ACmjN4ECha7v0ryv3S75zXAxN6OV03zc41kU+8Men9+7OiT0Y34/Rt9+lp/jxcTgOKwYH/D6VHuP7MHjAk9Jr3IYO+GLrF3D1OXDA69JznIcNONr6BlwNgwY8Lb3Hh6ABT/wD3gYNeO0f8DxowJ/+AV8HDbj1D7gKCfDZAPGw2Bctn0BgBEYUAAQgAAEIQAQAAQhAACIACEAARhf/azeGtbTpDgoiqvqxG3McsCWqjz/no3FGRBkA/z1SIrrpISByIIrIUy8ij3QJ58iBDwNkLTWowo81p4kZcCaOJ7q9oGopqmtKSVlOiWiTqTPXU11ymWitE1WFE3Ul15npTBxN4gIUPxSFaE8V4EY0pPIXVabONHMW1VpnGjBXj9ad5aavvgOaqLqjOtP3JKAxEdEYYxuQGgXIWhuQ6b5iAjRMlOwDaimqDwJWCrAgGzDv+ooH8MzcXe8BTrrTEhewnjCZBCSgOLmZtRowJapn9gIlAsBUCsiBJtqr+UYCTvJXom0u12sSsJkplmkmU50NaBIqk69DKm7iAWxN+lOASVkuVW5cSg15Wzh5jU1lB1kH2NWZQg6+9MCEpueAKrFlrVpaKDn542YH0w2qmX5oZuVAPY0prNoUzTSmlU/XAIp2Jfc3QNY6gPqwiRqwPgK4tgHlLDHvAPWArKIGpIyZHLgHaOXA9W4btZatGlAuZGIGlFU4twajASzcKmwBqrmPLiKNvKirrgrX88jWwu480AJk5MwDLUCat1YVbnaA3aomJkB3JWIBlu5KxAakvWmMvsq7VyMqQOashW1Ady1sF5H7gInzatQR78ZYgLt9l3vTmOkeYGU6SyMEdPcDbUDm7AdaO/mbXRUuWnWO6WxKem3XZ0D8mwPe1sTbmgAEIAKAAAQgABEABOBT//O2t/5Xcgss5XAJIwAIwECLCPdfRHjQG6p33svw4n3QgL8A+DDAK+/XML8IGvAr9yzI+WXQgM8593oRLzh/EzTgKRfhb/hxzsP+CNDRHfcc78L+EFqRBP1GUCnwAOBL34BfAgccn/j1C/6j4MejK59+F+F/GYH4OgxffL34OgwEdqSxHwhAACIACEAAAhABQAACEIAIAAIQgD2NPwHud6tudWTNAAAAAElFTkSuQmCC"], "ninos": ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAoAAAABgBAMAAAB/ON67AAAAJFBMVEXUpyAAAADhtjRzVBs9Iw4qEgrGlxm8jRTjtSq3iRTsvzD/0jxecpMfAAAADHRSTlMnAP////+O3l7/qf9av62ZAAAE/klEQVR42u3dvY/jRBQA8D06RJM0h0QFnqQI03njAqVL4iJt7FekgwrRAc3pOpYGHVeRS0CWG0RHeWMJKcw/h97M+Cue20Ra5ex3vFesnHg9iX87nvdmkvPdjbsx+jXQ9EJ9+dO4h7jz+P2laYb6cxiAP2uqoR6GAPhc041/hgD4mjCgfugfcETZT3/eP+BnpAH/7R/wE9KA+lnvgK9pAz70DihpA/7AgE+LL9434Ed3HE+Lc1HaHVC/5R5ILBiQARmQARmQgwEZkAEZkIMBGZAXE24S4l7q426QiwlPBJzARqsYYKmPAIn/dwoAyM8+wI0Atte2r/EVkiCiChgBxjr0fpIdA+Q3BDTtIyPGkjQggE9Q4HndEFBYtw8DMJW9AR6TIPK+PilAXxcsbgxYOMCdVvehpg649I5R6Y3HwDQf9pL+VYA7Mwol3mtsedMsLK4b+YYPiEjJI6nyVoDD/1DpWsAIIJF6Nod0YwZzscbK5gQAixagmsfpqh7u1Rw2wgKqN7E7tgYMqvbUPIZVXu/EA3WjfTVPTV9Uhxhs++pN7Cmuhg1oy4lEusIi6QLidiNh42GwtoAH3LNpAZ7isj3ziy5NmZ0H87BuP3J/hahq37yFLa1LeGqzSe6cPICWuHQyZYg7RJQbNaCKquwkoA2Y4Avs6vZX0KwI0dzikwEU5nym5QkX4Ae0sHUXnNSAx2Yqt4CnusI8ngE6pqp993rVZu6a3tIqY6arQB1cUk5lcN8BFO2SpzpfO98LRZloLGDFu8DHSyXOANMzwFQWdfsTBJ6FtGYiQpqcmlhArTuA+PweH+8qwCTA4Swv8Ags62QNGOFzdjITNcpMZZ4/tABxKgKpGYTDajhJJKlC2iyLiHlcZpM07AJGpotFZUcrzGVpyhjsfAgINaA9Dn9uTadbNVK0rTxlo33zNzsaNfMTh5N0TwgQu467mBJ3KYU+wJ2uO4etAPGX8sZo2Aa0xxwbI6ftnuJdgNpumga7gkMFNLVdOTjZrtS6xGrArbbDUwkorwIUnQzzLsCdA1RVCUQiC1cz03Bm3rUwb39xRQ+Uth9eAFQHgHaGudQDbQpKSQEWuFVYnRn2xvCKMXBhKLyAVYW5xNE1hlaG8QJOy5rHvIW4O0ccNqBwtUcihTQnHnqzMJ6Yrc9w9yaIyiy8P5sLN7JwaFq/CFhl4Z2eyXK9mhSgKScSOVkF+O4XHsBH6sCz2VqrDgylKC/8RwAbdeB0I09lUicE6JLIBPxJ5HwmEtWAURewqCpMt3d3aQxszESmQG8MNFOvVXNVoTMXPrTnwpPOXDj0zoXdVngJsDEXnrZeiEgWxkFrVgOGl1dj8OG9XX/oGtWrMXZncrEOLFdjcm0Bu5+TDBpQn+IU80YicfVuvdeX1wNn6zR0C6q4krf+SrbWA6v1RTGHdNVaLPQD2nXDwBzqNmh/sM7/zIG/G8NfLmJABmRADgZkQAZkQA4GZED639Lnm07wXJgvYQb8P4+Be9JDoPqt9wXVH2kD9n/rp5ek0/Csf8DvKF/DKvumd8BXGeEuOMv6v/3dx9merGCQZf3fgPHTLNsHJAmDIMt+H/cOOHqZEY7v+wccv6IMOIDbII+fE/Z7/1ew71bwv5D1++PZIABHf1MFHMh/RjAeffuCYvd78fV4IIAcvKDK64EMyIAcDMiADMiAHAzIgAzIgBwMyIAM+GHGf/pwXuAH+pSpAAAAAElFTkSuQmCC", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAoAAAABgBAMAAAB/ON67AAAAJFBMVEXMnxoAAAD+0TxtTxk5IA0qEgrHmBq4ihHKnBz/0Ty3iRPsvi9t++lfAAAADHRSTlMcAP////9z8rqP/1OsVFx/AAADTElEQVR42u3cv2/UMBQH8Gs3mC4LqsSEEyQaNjdZOqaX5cY7v6UTMKFOwNgJJlAnxH9ArgcoE7DAn4f8K3ZyR++gkqU63zddW3voR89+9muaSbIZ098sQBx/T2KIyRa/TyxMfIwU8CcLFT+iBLwXzI8dH8QIGC4Bo0jBDcCHAf3Y0wgBj0ICPokQ8DAkIDuID/BFUMDn8QEG9WPvAHi7eHTnAQ8niFsFAAEIQAACEAFAAAIQgAgAAhCAAEQAMGj8Uz/wWnDzKSMSfx1Wiqb7nBJRzP3A3YAl0bkCoyp1ajcBZmoGAHuAJRFxqch3A5ZESwAOAGsJtj+gAGAfUDKcM2TgfwNqunzvPXAOwD6gWZV7V2EGwD5g7a/KnYB+AFACSoXKYRSCG8C8IHHaWc1IZehaa6czmvFuzqp2A8cHaKqHwZBHmkIB5jW5TJTfVs4aUA6mpZ1zLb+ajxbQbIEaIyMdQlENAYUFrH3AVE9pRgq4rPXdQmOUDrDeBCSuATWZBVyTTc9RAtrfXWPUHWCukmplB87V4EoDZioNT9wcng4L0UgzUBeU0gLybiDXxdkBCubNUfkqxgro74GpSrvMAgonyFZFTbToANXP7By9K6IKk0mt1O2Btramem0v/D2Qd3O2V5ExngN9wLWvYvbGhV+FBQD9m8gGoFaq7JVj2WQOUCckB2B3F258QFsjCpVz5nLHmQfI8hKAvW5MtVmFG7WKNeBjcwS0eyDrDi+6Cjej7weaQ3FO7hwoGqlVWcCKeVX4zAO0+yMfeUd620G6Y7HL1DvGuDnl6AHdfqb7Ah6gcH0r2WPoAQ7uwhx/lSPdghGFA7QXXFmpswFg43dwRg2oNkGDkda2H7hSLb/uIN07xpzUdNYwrx9Is9NRFhH8o82NgUc78GwMAAEIQAQAAQhAACIACEAAAhABQADepRj2t5qg/cDP8TVU3wQFfB0f4GVIvzzCd2ddhVzDbYSAF23ABGwjfP3d/TZcCrZthC9gPGqDCbbttyQ+wOllGy5eRQiYXAQEjPE1yMmDcH5fkhgBk1+h/L7G+Sr4ZHoVCPBtEidgMn35PkD6fXiWxAqIwMNF6AcCEIAIAAIQgABEABCAAAQgAoAABGCc8QfuQNMiag9CPgAAAABJRU5ErkJggg=="], "anime": ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAoAAAABgBAMAAAB/ON67AAAAJFBMVEUSJl8AAAB8kchLY6cfOooYLW0QHUUWKGAZL3EYLWvN3v6muuQ4PaeUAAAADHRSTlMjAP//////omDl//9IQRaqAAAEFklEQVR42u3dvW/TQBQA8JahrMnUHXtytuApnrDdosoTEukMUmtgg6WsVEJFjEioFauzPW+xp/DPoXu+Dzu5ykbp8M55b2hj1b7Iv97de3dt3aPpbkx+/EkJx8XDtymdOLL43aTE4/wzacCfKfm4uCUM+PyKPmD68Zgu4PfUhbglCzi5cgLwHVnAUyf80tdkAU/cADw/pgroxhRIZxLcAfztCOAXBtwvflEFvHIE8D1VQEf80ldEAJ8dcewVDMiADMiADMjBgAzIgAzIwYAMyIAHF/vtxgRQhAkAFOkGoLSfkwFAPaCtGKBybzemH3ADGOvQfs9QPxVgAFCG4wWEwnIXCwBYPRWgeCN/xIC2m2PA/wFcMeB+gIV9DvR5DuwFLJMA7D6chYcBYleDR7rHUwG6+UOlgYAJAiYzkMMMXxWNTQdwLj57pldtoIwawKQ9RJuW/GYW9WcAHg5hCPE4En1xDlDgW23kixEABjgXCgV8Ve4Cxt2EnagJtJYvlaBuSYDJb4sGFMfwQnyoVBPFGIZwKW8bKulkAZRnKKcINGCkrm0BQoWA8gwNaKJI1Qn+KJJIoG4regQw3qoZA82j+mLR+UJhAFc2QAi3rnO8DgxKL0EonKnmf3cAF92aMdEQtaBdLXQmCsDDOdFcUdgBxXVVYElQTq5EZiGOyua2PZVgW4DCoJrrkgcH/kvRQC3O9GPdN0VLmQIroi4gHoOHhfVCKYbur4VDkTzxqOkn613ADU5/uqLJsC+Kk2uESMzgbrckWzBZONbHArCZGXznAf1UVBbNwIrkqLMBynrEVICZApTJQvVNDehvAyZ6evSDx1birgGK2k4XJaGqViyAxRagbwM0LR0GYGlWvusIdZouWA/ogVZAbGl+cIALVbmEcjSvLIBN5WHmwMrMgQYwE3NldoiAzW2FkY+daGXNwpEu2zKThcVlVdhaHjepvBcQ833o/lpY7/4hR7goPSzQeurAuFsHmi9kqkzpBcw6uWcEgGbqtyWRrZVIq5BOdgCHJZFkTIDZFmAzjbUBVXbt7hnolW63a5ZDANV1owBEnpkBrHp3Y2LY2o1RazxxsB4EGI8IUKTeNeZOsesnNlZ69wMjuTCrJZrqmmKzLx4EKLYUbRuC7gDynznwnznw78YwIANyMCADMiADcjAgA1L/Hem3jizl3vBSjocwBwMyIL0kcu1GDjkj+9yYazfS8JLsk4vu3QC8JAt448QYPsvJPnzsLl864HeZk3383UnuwCy4zHOyD2A8zfPrJelOeLZc5vmHKVXASe5E0H0I7fTOCUC6j0EWY5h+kBnB1kfB0/f7dEwZcHJDHpD2PyOYTr7ek+Z7IORnBeTgHWneD2RABuRgQAZkQAbkYEAGZEAG5GBABmTAccY/S4uAG7EugtsAAAAASUVORK5CYII=", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAoAAAABgBAMAAAB/ON67AAAAJFBMVEURJ2cAAABuhL5EXaIfOooQHUYSIU4YLGrN3v4fOYqbr90VKWPpbhOJAAAADHRSTlMUAP/////Pcv/u/0Fg0DFNAAADtklEQVR42u3cMU/bQBQHcOhSdSMLHdhqDxZj5MHyaDtCZOpQt3MHYOjSShSpq7M8ZeqAVKFuxMOJjaGV+u3ae+c7O4khCag63fn/hig2jlF+uvfe3SWwN1qPg6ubwkbcXOyPnIu9Hr9vha34se8D4J/CXvz0APDltUXA08/uA14WNuPEecCja6uAp/euAx4WduOj64CvLAN+dx3w0jLgieuA15YBTx0DfLGHeFYA8LmxOiQL24EURgojAAhAAAIQAUAAAhCACAACEIBex1N3YzKixdY7LLmgW3MwJaKZN7sx2wDmRETzlZNi/dTDkRBROFzATAJSvI4abwsY/QOshws4ZcBwHTDcFlAMGzBhwBoj8KmAEQPO1k5uXwPTrvbwAAUDVmuFMdilCy+G24Vltu7UczfE4ABlE45UDspqWB/zDJBJ5emQj1OiSiZpJohudbbmx3L+E6siEOpDDXhMNA+GACjfcKp6rgS8UygGUKrQG/mw0DOeajX3FaBqRhowov5G7h9gQjTPVBtVBPzcALZRaRXNIvQRA+bUBcyor7J6CRg1gLMO4KwPkOJGRXcMoS9mwOkSYPPSeew/oCCqcjVYknaw9QGGMtODyIwrMQ8yvpgBeT03Fgowl3cd9+Wwd4B5O+AYsEqXAfmYAjnaQp4cpqZj38XNfNEALnQX5pogFWvvAVX5izjbuAvnvLXQduGMzFM5rBioSczxHdESoOzQDDjlwSd6JjTeAU7bDH0YsDKA1Nl5SJs6162BVQvYt8DxENDUPaq3BwzbXRxzXdOFw2XAynvAtlEsdgSUA/C2rYHNgJwNDVB05nm7AUbNSzRgMea7DAwwpx0A5UPQHbtVpwunId+sMl24ioewFs6aUcJgmwATUy31DHzc7cI8K1QpnJv66DugXvrL7Iw3AWargLQ6jSGql1ci3gMmjYcxeAwwF13ApBewWcqlQwGMOoD1JkA9c6nbD6OiFcBFsbQb4z+gaHqqfPuzjYDFWFC7IZgSLdourH5kioLaHQyGsKWPP3N4JPDVDnw3BoAABCACgAAEIAARAHToO9L/Kyaur4XfARBrYdRAAA64iZSWa2DpehM5swz43nlAu2144j6g3RwunQf8WtoULMsPrgP+Kkt7STwpy7euAx6WpS3CifzVzv8L0KOz0ma833cdUBZBi+FaCewBfG0V8Iv7gKPfFv0+jTwAPDhDBXwW4Ojo6twK3/nF/cgLQAQ2VLEfCEAAIgAIQAACEAFAAAIQgAgAAhCAfsZfxLgGMXcvA1UAAAAASUVORK5CYII="], "noventas": ["data:image/png;base64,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", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAoAAAABgBAMAAAB/ON67AAAAJFBMVEXexJEAAADOrXRtWUo8JhwqEgrhyJjJpWbbv4uqmoX/89bo0qYdTML7AAAADHRSTlMeAP////+K9MD//1g6E46xAAAEP0lEQVR42u3dMW8TMRQA4JaBgSlZUEd0Pmhz3S7J0IyX3JCVOw/ZKBMqWyckJjqAxJg0Q29CjlRxx0QXEL8O2c/2uU3T0oCwbL83hOvhUOWr7ff8SNud7np0fibN/w/2drfrYOzc4nfS2InLXT8ArxpbcegF4OPGXrzyAfCXRcBvHgB2Gpvx3X3APauAH9wHfGIV8Iv7gCdWAS/dB/xsFfCr+4CJVUDmPmBjN5wDfLSD8VeBgAiIgAiIgBgIiIAIiIAYCIiACIiAGA+Lf9fOIpTS6s6/n3rYzvoTwEVepnDVG9BxtSVgnd/t6y/gOaWUpsqAlsl2gCv1r4QGyF+4ZBuKy2w7QHLHU70GXFLFVsNVkeAMfAAgy4Ft1jQxXG1SugeQ5bQMcQ/k0y4lYg0vKZ3xD0fbZuEsxCy84nacrWJDSjPxsB2gn/8rdy8g4ZseX8cj8cATycumYYucjudqTG9Ay3EiAcmAlkey/KETvuuRCb+j5i4fPIW7kzQoQBBYiu3w3EzHBKobAFzqTH0ut04CmUcCEpnT4W4YgLCE01oBzWQ+zsw0owCHquoRRSOdNWxoAqrB8GcRxh4okgjNNGAh87EEjOk6IB3J2wpbAarBUF0WgWRh4Fq1gGIa9lKzUNSA0wQSzXM+sHcEWYj1JaCaoDF/iPoB1YE0vQloDCjnDZGAFzAnZ2JgIveASn4lRCLiGyAABnUSMfZAAai7CrVazDILs8Ugl4C0qGAP4M0IAVir4whfyuU8CEC1hkdGEhE7mTxX6NIaACF3GGPg+SmMW6lacUXprUc7H7sxBEiqtSw804CVBmRDdfKrZZ6FO5DJW0CVjYPoBzYcoUyYygKZzLzw8q/PQJ4y5qSt/3Q9M7oOKL8sVSCAdS6r6Uw8qNdfre+BMf8ghtnZk2PYQFVB7R7YNPXwtmO1h4CLSKzCmWgHymbChbFyRWKtVBZuAXuyCU0S8fwWsEgYSfjd/JZN0N8snOor3peZ8i1N7mBDsw7kduDNxwjAQhSGKZQxug4cw/kwGECOtaLq+LA0O6vxDUCZRMz6WuWg9iQSb2gteguYtTV1at67eRYWyP0WcAq5RB/l6twELIIppGGy6Q7K8loNQgxArlkQDajaLqoO1Pk73tDb9hBQ9O8SXRKOE3EvL8eJWSmWR7KQJnlZCcDeIBenFd46nMzbcoeILiHrmw1F78sY/D6RjYFv7cD3xiAgAiIgBgIiIAIiIAYCIqD7bzLHHzqBZ2FcwggY8h4YWd0DI/cbqqdWAffdBzyzmYbZgfuAr22u4eiFD4D2piCLDt0HfBRZE2RR9Mx9wL0oskPI+Cc+dh+wcxrZi/1d9wG7VxYBHfxJ3OuATy0CHvsA2P1hze991wvAzpklvwNPfhlBt/PmkwW+dx99+XUYGNhQxX4gAiIgBgIiIAIiIAYCIiACIiAGAiIgAnoavwHfrEivmrDBmgAAAABJRU5ErkJggg=="], "palomitas": ["data:image/png;base64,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", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAoAAAABgBAMAAAB/ON67AAAAJFBMVEXVtn4AAADPr3doVEY7JBoqEgrhyJjJpWbPrnSunYj/89bx4LmAC+JcAAAADHRSTlMiAP////+Z+Nf//1pIQmYKAAAEMElEQVR42u3dP2/TQBQA8JYBIaZmqZCYsK2K3GjVQzM63ND57g3eoBNiQv0GMFWMbT3gDUeqlGOhHRj66eh7d7ZD6jQJLHfOe0NyzdlS8/O7v0ndvdHjOPgdGT+iPvo18jz2evw+GY/ifXiAdz75mfo2NMDnxq+42Q8M8N4zQHMbFuBr3/zMz7AAD70DvAkL8KV3gGY/KMB7/wBvgwL85h/gl6AAhX+Ab4IC9M/P/PAZ8Nkex38FAzIgAzIgA3IwIAMyIANyMCADMiADcmwX/7CdFcNp+6ltBlDs9HbWWsASACr7NDEGveaSXmHArQAzAEjJK59RkQE3BEwIEKEgN7UESGMqGlNfTRhwPWBMbRfloKCnic3A+koCA24AaLnm0AJWtQRd0SsMuAHgnBosMoLCH7QwMZwYBtwUEJMup54QtJg/KIoOlgE3ASSiBLQELWYuDWFCoqAjrK2PddqN2So6hikpj49Bnwh3DcZSn9Ah43dApXlTa6dGeYJXKJZTMTBAmvqZElQGUMVYfgR4DdgptoA4YONMG+eLVELAU+kmP9e2M3C1SljADAhwDH0JHThgie8pA1VatvwRoJJuXuNmjVThZj52wJbuVWVbPhVcbU7HKbCAGXTXYjCAyUOrrCUUJUCaNCPyIiBAlzcNIKR23KEkawG1cAcoB4kvOeg8aU6dDAwwBlBjgAKzD7OwH1AtARZdsWoBYeKKyiRd7TJgOjDAme2bcuz/SlyV2PG3G4W1KCm5GsAUuzds9aAETsNTVNO2OLcp+d3Qedjl5QSY1pdJU58PDBDnfrFdgBQlQi0DFpikHaAWZGenP/RYy2bswatAGxH2PHqkPlBQV6GFPWt4gNcA1ZwGWLUWUNlHWjY7os4ycUc6qAawMAMGxPeU2feGgGYrQPM0YLkLgGiQ2dFSS3yrnIFbApaLM7d8PaBYTjtbxBPSpT5Q7g5g4Z7TRcC8DxAu+0ZhJXCUpa2wbhSOm1F42ICJy7zEzXI7QLeUWwJ0k7meeaAWK+aBwwaMFwGrdh9GPglY9a1ElFmxEhk24Mxl3swuxhwgUawEVKZvLZy7qwGqrc3N8AHnC5mnOsB4BaDK3HLM7cYIApxKt5XYvxszaEC7EnOA7VaqMbGEaR/gOHPbg3/tB8ZyStss+FnK9HKxdvCA20TZbVkvb2rz34lw8HdjGJABGZCDARkw9C9Y8t8L8zyQmzADDrYP5JtOcB/ITZgBd7kPjLzrAuuwbrxz7h9gWLd++urdMByFBXjmWxuuow+BAXqWglEU1u3vnkV+CUZRFNYNGF9FkUeE+MscjYICPDiPPIvPYQGO7nwDDOw2yKNDz/z8bsF9t4J/4ZXf2/3gAA/OfAIM8J8RjA4+XviSfhe++/UCcvCGKu8HMiADcjAgAzIgA3IwIAMyIANyMCADMuAw4w+B7YJwvui/dAAAAABJRU5ErkJggg=="], "corea": ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAoAAAABgBAMAAAB/ON67AAAAJFBMVEXiyZoAAADJpmlvW0w7JRsqEgrfxZTPrXKmlYH/89bn0aXu4MRtzdRiAAAADHRSTlMgAP////+e4v//Xf67IHlFAAAEw0lEQVR42u3dvW/bRhQAcDtDgW7Skq4FbSRwvdkiEIEbJQICPPIeoLHJEKAdswTtWEmACS0FBbS8cMvQIOhmatDV/1zx7o5fElm3ytBH6r1JMSka/OXdvXdHWz4bHsbgj0dJNR5/PB+SirMGvx8k5fjtnDrgn5J2/EUc8CtJPb6nDfiZPOAH0oADST/OKQM+7wDga8qAX3cA8FfKgJ87APiBMuBPHQD8nTKg6gBgShlQdiEIAT474/iiYEAGZEAGZEAOBmRABmRADgZkQAZkQI7/Fl+2nXUBM5kGAL5cAYTN52wAIOrtdtbTgC5gTNZNN5IEANGRgOkigOkrdSqAAF6LjXccYGyuG50OoLg6vJEMAO6OAkztZU8IsCkFj8/ALZwe4PzwRuIAxFFzYJ6AJwI4lxfQ7JOBf1QVTuDEABEpbHvIeATgJU6qa5kuTgbQBQiV3I1AzHTncTGF6SudSOMaYLoMxKTsTdIRzDIDmC4CUXQtbnVOXQSmS9InLoWS8iIA/W10q7PuD+BlMRfivUJ4CGjmtrAQXGELaQCXeGRWJq3IT1rmJQovusCvZ/YicdAyzLs6hFf5vJUGLYAGI3fSo9e+ZVOd81BmXj/HurkgVBJY0qStenUPMNP3YQHv7E0fAtqUARGVCWjd7Eu/qCG+rJ9zZxIPhE10mOeAQvWlD1xNrjHH5tjFherh9gAwg0Kj1qyY9Z6X5YUmKU4pzIt3i0cXwE8CTEVxo9Mx6sdKJJL3So+4EAH1wmQfcIWnJcX4xMNzhcM6SjCRsG1Ue4CYzH6Kb1SZnvl2D3qB7eKb1ub7j3sBiPNaej/CyVBtTRfSBBjKsqNJdN7qNkYnX5pnU2UImxqd2XOwlmhr67ZbTJvWQF0ExMpqh1uoNpVZvgqo50v9UpUdIJ4UbWudc1KWhq3mypHxcFF5xvKyZRHZPUDT/RWWpgoL1Qx4+SRgXLYxBjBpAvQ20BPAebH+Er/stE6mBaP2DJT/CKj/A7ynMtBbAcyuV/0B3OCrjUmvnV5LNM+BbhVwbOa3OqDuXcxSzqhtGwGxkODV+gKY2Y4wVJnSSeT9iyo8wwoL0cZUnf3dLH0AfKy5pgpHeemxXZAuxz0CDB/1mm47uUK2cWsf6NV7PDPYK9NZuRtTnDOX+aLZfkWzehn0agjbIrKtsFQBk72VSKWRduv1oNwPdGsrkahcm/jtTxO6W0T01kAO+PRauDLzZXWLZP+AXQtH5THfzJQ9GsL4UtyXgOtDQDMgi8cn+p+3Zv/BrSdTVtSU2m5MVO7P+DrlZz2qwjIJBNaNUMW3ZgvvcD8wHgViUj5+2k3FzabYD6w9xtyNACY3dtOv3A/Mdwj13uESJqrzgPx7Ivx7IvyzMQzIgBwMyIAMyIAcDMiADNjzHzLnD53gtfD/m4FXHcjAmDOwxxl43YEMfKC8ofquA4AvSQPSnwRj0oBvHPKAzgvKgB8d6ikYO99RBnzmOLR76dRxvqUM+I3jONd0CdMHx3FIfwTo4J1DPV6S/hDa4UfygJSmwAbA5+QBX9MGHH4i7vfzkDjg4A1pvxfk/xjBcPD2PVm+92/p/zkMDt7O4mciDMiAHAzIgAzIgBwMyIAMyIAcDMiADNjT+Bv6PQkU+ezVzwAAAABJRU5ErkJggg==", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAoAAAABgBAMAAAB/ON67AAAAJFBMVEXVtn4AAAD/89Z+a1tBKiAqEgrOrHHJpWbQr3TIpmrx4Lr/89Z3A7G8AAAADHRSTlMiAP////+N9s7/WqDMPNNdAAADsklEQVR42u3dv2/TQBQH8LYTiCVZEIIFnT1wYTPO0DXNDZ3tN7DRDVYm2BADqBtyY6jZ6IaYYOSvq+6nz6kLUiL1fPb3LU372kr+9Pzeu0vaHsxvxuwXCxh/D+cxxUGP3x8WNJ4fRg54xQLHIm7AByx4vIoa8Co84CJmwMdsAPEjYsAnQwD8HTHg0RAAn0YMeDUEwEXEgB+HAPgsYkA2iIgH8OgAsVcAEIAABCAAEQAEIAABiAAgAAEIQAQA7zTu8DwwpdP2nSVRMYbzwP8D6itNifzL3yW4IKomC7gkomw/wISIVpMFFEQlA+DOgPLiCwDuDph2Ln7HEFROtgbKElihC+8OKPa/g3tL61QA2/KVCzqRb2t5/bkk2IjyWE0pMlUxxmW/5qJ0PdsmEtPIc1GeVBaQ57Suxg+Y2iFG3sqqkknAjSTISeNKHtWpFaDXtF3CAApSbzWgnA39yjhWwKXxSBWGvPKaqBSmPSsC/YBWCnBNbdNxCQ2ov0XmjZd99/LYAAXRS91HyVx/ba586fOoj3DzOforWJtILFwLaHLl2AHtekqszcoCylswS5VFWcnVVbaAZl25hAYUSjtz05H6GWQTWYGpJSgU4ClrEkNWssRMegrQb9su4QF609FKftfVRGpgbcufBqyYXkKKhzH+Qpa+itsV6iqbSThA1ceXbvGl7m4fL2CtG6g7mClVE2m7inyc60cKMPMBbcKrgUU7XvrlcvRzYBew8ACpso9uALqE34VXXcBi7IDcWzW3AC5lTRQ9gC5h5sDcte8JAZq9sL5vbQ3sAqo62AfoEnYncjFFwJpMv5S7tC6g3kdwOwJuA7YJDZgxN7wUenVO6DywOwcWmkcPxnKUUXWwB9AkNOA68wBrmshORO1Zy62dSOHtTTI3PvcAdpqIMG3X34lMANA8J7Lx98KF12M1TNFfA03CB8zaZwomArjRz8oJ/zTG2+np8SQTt4wx2Rag6+jJZAATs+c3Z3seUC5ofazm5f4xxiU04MWaypP2QDWR7477OAu/aPPPwEs78NoYAAIQgAgAAhCAAEQAEIAABCACgACMKbbPt6ohHAfyiA9U3+JPP+0HeD4EwMuIAd8M4B7mX2MGbMIDNt8jBrzfBF+CvPkSMeCjJrQgb5qziAFn75vg8e0wYsD5z/CAEZXAHsCH4QHPogac3wvt92EeN+DsPKzfZez/jGA+e/05HN+7T9H/OwwEXlyE80AAAhABQAACEIAIAAIQgABEABCAABxpXAMr8G2S0tUsxAAAAABJRU5ErkJggg=="], "risa": ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAoAAAABgBAMAAAB/ON67AAAAJFBMVEXiuCgAAAD+0TxzVBs9Iw4qEgrFlxm8jRTtwDC3iRTsvzC5ihA8ViCRAAAADHRSTlMTAP////+M3lr/qTiKOsGtAAAEGElEQVR42u3dvXPTMBQA8LYDc7MARxdOco+K0Y0H1iYastZ6gzc6cawM9HpMdIPRTSiGCSYYmTj+O05fsRPLbbmE3pPuvSVN4jinX6X3ntWm3Rn1Y/8jwxw/dkeIYifg953hjue7uAEvGfY4Qg34gOGPl5gBLyMAPEIM+JjFEO/xAj6JAvAbXsC9KACf4gW8jALwCC9gFH7sGQFuGGgA93YoNgoCJEACJEACpCBAAiRAAqQgQAIkQAKkIMB7jc32AzOYMSYBTtgCoAwfwwGgXnusADgdOCWXk5j2A28HLEDHNA+OQ2qb7QIW+mzpAQLkAzYnWwaUAFWSgOqeACFVwNAUpBn4L4AnwdGq/5AD89QAK5ZB2Idr1u0CigSrcGWQSja86LYIGNmPNe8KWBgfMQY1sypT3dkIkxpXAMdSdWfQGGYe8Eq617aAYwmTuuPM5sqejbG5tK3TlYRpnQpgZnJh6UYLZQBQrhZsnUCnFnCun5l1AflKddf3rsADzl3WlQP1K84lfGirSe3GFQC0xEsn7gtQ7b+se4C+OOl7hQcU/hl7SBU9IDejOPQj5jAAKFd7xqwFXKxodQHLLrYDzFYBVSJtzOHErC1TlBVjxz1AvtbyyBZQAuR8qWUBlZmYKgC40O8icsZUzoTsF6FIr0S4HWfpAFkPUD9ed1phs/B1OqstlPRaFtAd0gKWjK/V9HygM4wQ0OQ1Ppa+mqi8D2hrdeFHz83T3AGWHS1XhcXxdJkXuSsW/mzgirk5JAFA1S5Jv1TzEGDFdKosOx2gPqjuZMMWcN59yHc7bQ5U9TKLRg9oe7timfVdtxIAPDWDbgHZMGAG64DLtly44sshCcCqvfJ1hYAbwfwOM9BNrRBgofNCEQR0U1DfTBLIgdUyzVfMVVJRDAAO5MAQoLR1JQhov0WWNyXAU7s+uR1oHqzCuu2wF7oC3ByzVbheuxa+AbCxL9bH2XdKBdBNsmwyCHhDH9hJZh7QzMwA4GJmO8TCdo/pALoikkG4iKxfiRQtYBECHCwiC/dGRVJFxJTGSXdXoQc4X70WznrXwl1ArVPKGwDtrUomB+ovlWgB89t3Y/TdYzvJih6gPkteDAMq9zODRTKAQqrcAOqNPL1Ld+t+oJiaxscY6R2+Fyv7gePBNkb408xhwiIHpA/a0Adt6HdjCJAAKQiQAAmQACkIkAAJkAApCJAACTCZWN/fqqPYDhR4N1Tf0J9+2gzwIgrAa7yAr2NYw+ITYsAmAsDmM17APw3+KSiar3gBHzXoBUXTnOEFPLho8Mf1Ll7A0YcIAPGkwADgwwgAzzADjn6j93s3Qg24/xO53xfk/4xgdPDqHDHf+dtfI+SAFPTLRbQfSIAESEGABEiABEhBgARIgARIQYAESIBpxl9NVnxl3Fx86gAAAABJRU5ErkJggg==", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAoAAAABgBAMAAAB/ON67AAAAJFBMVEXHmhgAAAD+0TxwURo8Ig0qEgq/kRW4ihG9jhTtwDC3iRP/0juo8q0KAAAADHRSTlMiAP////+O+NNa/6BbKEf3AAAEFklEQVR42u3cvW/TQBQA8LYTgiVeEIgJ+4LEdXNzC2OSW7r63uIJNsSEGJlgqzrRjjDhJgh5QvyF9D59TlLU1gHdnd8boiS2I/mnd+8+7Pgg247JtzyAOP6SxRAHO/x+52HEr0gBL/NQ4iJKwEfB+OUvDmMEDCcBo0jBLcCnAfnlLyMEfBYS4HGEgEchAeaH8QFeBgV4ER9gUH75ZwQcFs+DBzw6wBgUCIiACIiACIiBgAiIgAiIgYAIiIAIiIGA/zX+yXpgAQDNzVv5ovswBahiXg+8HeCMw/LV3gAZwHxUgAUHABB7A+QA9agAld8eAWFkgGsAzMABgJTvG5ABlCMCJLBvQDquXpiBPsWrvQH2In1Afp18DuOKw8KdthrPUS50e5yBe3OqAJnK2qLL3ZPrgxv9i3PzW6UDdIenBkj9PpPZtixPu1CpyQ2QqpSl2WchAddqC7EZVrhCoAFX8uPcAjJ7eHKABXTDXlMOKwUoJJmYaQazqbJOEpCodjy1h5sNcwNIwQckN5TZRADL3oDQsHhRu02N63Og0UeyDcDKAJIeoDm8TBCQdOflkmu+AVjpSreSW5gD1FBuzFKIxhRE9f1aulNTA9X3xJ/hJQmo33J5xhKw1EWQyRciOQr5ojavFKBKPm4bZmFyuAOsXHdEjGKVNqA+57UBFGpOZtrgWr6TAlTtXtjWXOeeCj1Zdpkp5zcLCzg1VbFKuxNZ23ovTOVSWFOThroxazqqXgv92aqsek1b1UDROP/dvUgigLUDrG8DmBtACiAKx0/6tZGa7id5QApuIH3bDLSAsv6tXAFgAKfyxQCaFEwfUI0w9FRu2quBNwPaGii/ZW5Ox00HbAH1MuMIAJk7OdcL11uAtk9VuacSTboRH2UDsNX7er1w+qsx/XFgD5C4DOLdOFAfUHWAZnKie+FTVSPdOFBFmguqfAun2QKkbh9vIK2/rbemMW4Y0xUDnjJgl129uXAP0Lh1++jSx72JtFoW4xuANpdXKQOasxNuNabZAUi5t9YCJwaQefNbVUFZH1C49UCeMmBeLEGolTx5fbNbD/QB5YKeXN7Lc7oUpV1QJX7HOusNY+iMi4W3oCqvnJapAt47yN2uBOQIuH1Br0LAe9/f4RbvEfDeN8jsWqZHwLsADiuBCDiwBSPgwAQcNyCd6cvACIh/uP5L4C2+eI80AiIgAmIgIAKm8kebJqhx4Pf4BtIf8NFPwwDPQ/KjEQK+C6kNt28iBGwDSsA2wsffPWzDScG2jfABjE/aYATb9kcWH+DkYxtOvI8QMPsaEGCMj0HOHofjF0EL3vUo+Aeh+P08jBNwch4I4KcsTsBs8vYsgPQ7e53FCoiBF5VwPRABERADAREQAREQAwEREAEREAMBERAB04w/yLnok9IcUP0AAAAASUVORK5CYII="], "maraton": ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAoAAAABgBAMAAAB/ON67AAAAJFBMVEXiyZoAAADJpmlsWEk6IxoqEgrfxZSmlYDPrXL/89bn0aXu4MV00KIrAAAADHRSTlMgAP////+e/+L/Xf6BI6U0AAAEbklEQVR42u3dvW/TUBAA8JYBiS1ZECNyIyB0axuhKhuNlaGj3ykrMHSADVohqxsTMKFkCA9vDIiKra6ITP85dPe+nNQViFbonXs3oOhqx3o/nt/dc9t0rXsxOt/OdeRx/nK9G0esNfi90gzi53q0gD80i/gVK+BtzSSeRQp4wgXwS5yAHc0m1qMEvMsH8HmUgHf4AH6KEvCED+CXKAE/8AH8HCVgxQewiBJQM4oYAG+tSVwpBFAABVAABVBCAAVQAAVQQgAFUAAFUEIA/2v88XngADD2juV54D8+UDWAAEMBvBqg6l/r4KeH+Q0DvNYpWBwC3DjAyTUClnCjACd6AwAyAfx3wCIVwKsBDgCySi92QD2ptD4DUJuHtQTFESK/SfcqvUgVrpin2yn1P3NcQcs094kjWhOySuMbjPBQPGTXnoZJapuKjdXrMQfsubUQB7RRT3hAnFrjeQqgKkKh6o0vtlLIfcIDlq482UPwNI2ng8qd89NwPe63sBkQ5DSgAWSVT3hAGvuOUZmBBUCdEUDuEw6QqAgLD7Gn2bI1cS9U31+PL2BJI7Je+zggAvAJB1iLpw4ws1PRA2YesGePHbtDHLdxsw3Arr8e9z7waG8TG7hJAHSJBsCJnqljlFeVB3QJC3jum/RqHk47s1/Z1YNxhWvHfjsAVV8/rDROq4wGlFWLyiccoMrxS2Nzx89zTfc+rX3qeJ77hK3CU5p8h2APGU/dQkFk+/qtpuVv4q/HGnCMZfHtDo6xOqMbq5bwayBNpaEpyFovtkdOx8xSm7CAVHrNv+YlnoZzbmjcdPEG394A7jLfiSDSNLUvcUC4NfaJ0MYECdqvgQMc2g0c1ABnnnFYA0z9zbxIw10NfdaAptnzlmf22UINtwGwhBVAn1gCxP+FRsBiUFsWVZ91I00xB1CvFzXAkGgEHACMsRp4QJ/4uxk4w5WzbBHgjEprDTAkmgCLFBRVUQcYEktr4OziGmgAqZC0CbC0HaEHDIkmwCl6TdMAGBIEOFytwrWJS2/YQ8BeuwCpQasD2sQlgJCXsARoE6bHDn2gKd4W8AhCm03rYJsAl4tISFxyCy8XkZAwu43Vnchy7TG1vm1FBGBvuYjYxGVFBLKVImIS9HDiwl7YdT8DC0jTdLtFgPhSPVxpY0yiERBn0LAO6BPa7i10zz1vqZ1mp2BW0X6mTUVEz1OF/UYA9InmRnpnpY3xCdxjpOqJ1npjBKMtvQxITxnxgWCZtqGNkd8Tkd8TkR/tEEABlBBAARRAAZQQQAFk9yO+8pkJ8qETshfmdAv3+czAqczANs7ATT4z8DTKIvKOD+CjOAHZLILTOAFfJFwAkwdRAn5NmKyCp8njKAFvJQmLXrpIkvtRAt5LkmQzesLiNEmSOD8CtPMuYRKP4vwQ2u5XLoBRLIENgHe5AD6PFLD7nYffx26sgJ0XHPwexPvHCLqdg/ex870/iPjPYUjI4yz5ppIACqCEAAqgAAqghAAKoAAKoIQACqAAtjR+A74or3AzTWpRAAAAAElFTkSuQmCC", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAoAAAABgBAMAAAB/ON67AAAAJFBMVEXVtn4AAADKp2lnU0U7JBoqEgrhyJjPrnSqmYT/89bu4MTx4LnTDMFnAAAADHRSTlMiAP////+Z1////lp3TmhPAAAEn0lEQVR42u3dvW/TUBAA8LYDiK1ZysCCTCgNbFBLbUanlqqMsU/ySFkQYkEMIPZmcCYUS+Dnbk2GuEwwIJW/Du6eE3/EERQs8d7z3VCixI6UH+d398792Oqsx+73K6FGXL3e7igeWzV+r4Q68WlbP8AfQqX4oh3gLaFWPNcN8FoxwAvNAO8J1eKrXoB7ygGe6QV4RznAj3oBXisHeKEX4AflAD/rBZgqB5joBSjUC6UBd7Y4/ikYkAEZkAEZkIMBGZABGZCDARmQARmQ42Zxo3HWud9veFQ1B/B7Oo+zfg9oA8bJUSpE9OvTpgz4V4AAXoqfFkIG/EtA6IsuABw3h3dw2i7AoNkMXLgQtAvQS+MG18DEhvYABpguaNdgFW4ZIH71Gi3AbQQUM1wDY6wnsStzceb6oTxAxIcwmJTPwkNDlAqFWByCj61Q4gI4sXuUFSYCfOAOUjzDT2s7JSMuYQAYFgBtmTj42JOAsQsA/qrEjBE8wqqduEhCL8NpBmhDEfAAABw8w+9hRnqGFhG/lwMOgEBXrwXLh0Ghv5MZ25+64NEFK1shBBxACdCmCiVL/LjwHmYB+hORA2ZY6w9X69kMTbBvHMb4crSq5AmlYhFQBr3vMQIO2wIoMyxvEb0rO++zqeMZA8Aozq7PzGkTIF7qMEzsmlbdlEs4zAGDhIrKQwCYLAiQMmeep88UsxFPDWJ8koo4XdEE2E8meRWGPi2reMwIF8yeuTuRvIhQkUipUlCVkZkzx4NIjZa6iQ0ueNEyu2T9wC9epY3B5+gtUXu9WzKhCidUdquA0gA/eHZh5oD4z8T1bfBmAOGUhMgMjxzVAuKyGdfUEDP6QKqRNwEcAzwFfwx+F/xUAooloFMLiMvmTL5oKODxTQC7WCi8Lvjn4KV5Bo42A+LX87pxj9GAXn5hlgHnAM8gmKOJXBEdIevsRkA8064b95gAiCm0fgnj5iFcLNlOS6t/BHACQYQmI1GpwktAOaNdAXap2KfGjrPWi0g3L9Dj1dg6bwRlF02tTbkPdFbv2y8CRrK7NHceuNbGRDlgVAWknKUOD1e18k7EyXbLFcC4tBk0caRfBSysfNlmNwekJ6gBxFWtvBd2ss1eBZAOHpp8U6kKSKtWNo2ZVQDpvDDJxjbLaUyaA8otSRGQkvLYUECa5a0BJucw6GXzQBz4FQaC2XhqNYgtzQPlKnkIg7AEuOGei+aAfzJadpq7x5m2CTCZZOW2oTsl49oaYjLg4VOxsBu617noxW5tDTEZ0K42L/8QsgqFrQRsZAmcbdiHtADwt/cl/xzQES0E9CeiKcD6/wqD25gD7P16zZRgagtFywD554X554X5e6QZ0LBvMudfOsFr4P/NwJ5yGTjlDGxVBj5WLgMv9WqkLeUAH+kF+Fa1RXCqGeAL1VLQ2tcNUK0UnFpP9ALcsSyVeunEsu7rBXjXsqzHqhAml5ZlafYrQHct1WJbL8DON8X81F4CawD3FAM80w2wc1spvzcd7QB3Xyjkt6/hHyPo7L58rwjf+3c6/jkMDh5n8T0RBmRADgZkQAZkQA4GZEAGZEAOBmRABjQ0fgLxflYn46IHMQAAAABJRU5ErkJggg=="], "seen": ["data:image/png;base64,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", "data:image/png;base64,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"] };
var VC_STICKERS = { "LLEG\xD3 HOY": "data:image/png;base64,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", "ARRIVED TODAY": "data:image/png;base64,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", "LLEG\xD3 AYER": "data:image/png;base64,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", "ARRIVED YESTERDAY": "data:image/png;base64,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", "RECI\xC9N LLEGADA": "data:image/png;base64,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", "JUST ARRIVED": "data:image/png;base64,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", "LA M\xC1S VISTA": "data:image/png;base64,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", "MOST WATCHED": "data:image/png;base64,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", "LLEG\xD3 EL LUNES": "data:image/png;base64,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", "ARRIVED MONDAY": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAeAAAACsBAMAAABRF2IFAAAAGFBMVEX/0zoAAAD90Tw+JA7/0jsqEgp9XR3/0jyhoOKBAAAACHRSTlMpAP7/dv//ls6mlJcAAAgDSURBVHja7Z3dbqM8EIZptdJ3mlS9gNYEeg4yx9kq0p7HMhfgiJzvau9fn2yPfwhuIWATYD0HVX+VPhn7nXfGbprs/7F4Tv6xiMAROAKvPFYotMkPhNBx7A+vjvaEZBz/BeDkFzLxtHHgXfKJWvG2ZeDdjxva0SlOVkH7B7nibZPAQpLdcdgesJZkdzxtC7glyVsH7kiyM35vBHgYLULofQvAX0myL5leFnByB+36gb8pQBsE7ilA/gpxsgiR+oXGxRqBB0vyJoAn0a4OeHefJHuyWo8CTqbTrgj4/gL0RfxcA/CoAuTPTCczi9Qv5DPeFw08VZLXBewcSk2Ot4UC77xI8lqAvUmyHzOdrEeSlw/sWZL9eMtkPZK8YOCZaEd5y2QlBQjiUi0MOAlVgESklNZLAg5ZgPKyFsDF1O4hWUcBwpQShLIO8PuDgEMWoJy/aSiljL9ljwcOKslXLBlTypPb8DQ/FjioJCOEKIVVjLle4Q7w26zAu6CSLJYzB65hTROEb0V6TuCQktwGJuo9hul5splOlkfL9y1hqvDCJuZruuqINPqYAzhoT8BpdVo5cAOUGaWkI9IjzHSyIEnOmaw/VO/cjBLlrsTqpmhW4LA9QS7INLBIZkNJrrKNdd4nectkKQWIlyBiAxcSGKlNnNGOkw4HHLQnyLHcpco9EiayWYusEqQ2ce4E/hkAOHQBamBvCluRKlKxfHnh1S0Spp2qFAA4YE+QX0qmgM8SSAM3LWC5dTMX8LtX4KAFKFUbNQOJEq0B4KUy64IeBMzRDXsFDj2mSbU0pVCFBDCIsjBWQrjzUtlpJ/CbH+CgkpxfVZWRhSaFKmQDIwVsFeXUVZZ8AAftCXjCiEkwrGLBJNt7UDDrK5adDgC8CyzJyj7oentWeWRygANltw0sPuUEPkwE/i+kSy7USpZAtUAlAoR/aAPLPSzkjFSYqkJNp0+m28CvAc2FLrBqdzJVgikl/J2LKDtYC5nQ70quBrGJyyvyDLwL39iafat2MvdV3DHTUml1oepwo+sW8Xb20AJ+DgvMc0oJBuAaPl0oA0kNcGq9z58WZ27HmekW8J/AwFyEiaDIYJViCUzhG8BMl/DNuNvxewXe+S9AzGqFpCJL4MYGbqAKK2BdibCj459qpm3gF88ipeoJdAZYKDIRljjrAOctGyJTW7H+R3qfAOxrC19vBxcSuBHAdQomg2jgTOkUdA/U2QgGAPZiJy9YL1A7xViklingtAucU8tOVmgOYA8dAQbIrDW4kLMLbiwsYOMvUjXeAOAhK3kBwNeSmBYobQ0uJE0u3FSdg7uitfIXqWx0ZY1C7L6HfRiw4LCBrcGFNA8M8yxLYPFcFNJawvgOoYZc73/cRwBfSgUspbZCN328fI81lKb0fDOsKwzwqPg5O3CqW3bRDcjS2+rj4buKlPvls+wBckvU8ntEyqfxGCXJCipV7Q/6EjjnfrkAO4Gt8sMmbKX9rGUJvD/0N2czf2r18fAMFHLjWg3gd03BwJg0ALjHeOTqhIuBTTTd7AWftSvUbjjnzweGY23xudwH7/03pkcBX8TcggFWqixhoRZqbQMztRiEvzLAfuJpBmBsXKNIYK6K6Q1wYS9pNWL2DDztQHxg89CYfqYxXVymRxjWV9KWt1SDmzHl1h0TL5e+9C9kYp9oiu17BjgncGO2KQa7wZC/+Jj4Vy2v/XNz6FhrdqFAeYaK1AhZzqTvgHMR+/xL3MC5+MQ9jLq9MHQAkJm0ZmaTSgcpim6jrFWtvl8PLgC48giL/o69nNILnJeFnWFNiduWmd0Ap/YI3XecJtw96gG+wMmeqD2V/CilejumeqpeaGCC0LVqDS78xnHa1bLWT399UIB0j1PrNoFoB8ldVqPHkFi3EVOaArdKHSffHBwATA1wA1JEoM4ay0ywBqYGuPJL+7SfHj1jWqyWpXQXjTIa1Bzy6RHdGalBuwQu/UqyD9pb4E9Hd1BSTcKgjlKTPX3bhlIbmE7rgILR9p485OL6mxq3sVSPi6k5KmL2ab78WsWWUIBGAjOsVq0eQmKdRmWZcwNMqqUUoAHALw5/xcDrY6O6WFQh5R11YtnCCtBYYJgpNmYdN9DGm+MuGLEunrYXODMbtzEzKHU6pOoUf2a8bls/BWgA8KsLGJSYm+OLTHEGfss6BfQpyQFpew/ERQukZ1Y1zJn1vI5jE6/m0WcBmgJcA2VKzWm2dJBouQVoyB0Ph9EqzTEmgdOQFLavVyt1mulv1XuBlVTp7oG47w8tUpLvBrbOAHX3QFHu11wcZ32lifaDfbpuZkD5VbPJym9un/bzRhv4uQtMKjiu9++lPo4PeJ2Yb4Hbt6n8LuTD7LkdBmxuU62r3A4EfnECo/Lqt9w+jLYPOIBxPD36Jdq+vVzq2Vug4wJegW+m27QPkuRe4FDXaR8lyY8BPiSLoe3eiPdO+3dRtKGBTwt8beObX+nPtiS5H/hzW5LcD/y8LUmeAfiQLJm2C/yyLUkOCnxaxz8F8QR8XM3/fLn5RV+3Jcn9wLttSbJv4EOyMtpJwH9XSOv4++FtSbIn4ONqaR3An5uS5AHAz5uS5AHAr5uS5AHAu01J8gBg15o+JfvtRIdltyVJHgJsp/jj+LTfWjjy97wdSR4GvP+xGUkeCLzpiP9hOgJH4AgcgSNwBI7AETgCR+AIHIEjcASOwBE4AkfgCByBI3AEjsAROAJH4AgcgSNwBI7AETgCR+BHx//HmhVy4OKRVgAAAABJRU5ErkJggg==", "LLEG\xD3 EL MARTES": "data:image/png;base64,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", "ARRIVED TUESDAY": "data:image/png;base64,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", "LLEG\xD3 EL MI\xC9RCOLES": "data:image/png;base64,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", "ARRIVED WEDNESDAY": "data:image/png;base64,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", "LLEG\xD3 EL JUEVES": "data:image/png;base64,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", "ARRIVED THURSDAY": "data:image/png;base64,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", "LLEG\xD3 EL VIERNES": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAeAAAACsBAMAAABRF2IFAAAAGFBMVEX/0zoAAAD90Tw+JA7/0jsqEgp7Wxz/0jxABZNZAAAACHRSTlMqAP7/dv//lkApk3QAAAdpSURBVHja7Z3LbuM4EEWZIB9gBw3MNiNF9N4CvXYHAWZvgvoACta+G/l/DPimHrFlqWhTCrlw1EbcwFGRt24VaQVtf9h4Rj9sJOAEnIAT8LLGklLK5uVjd5z5fywHGL1kcrw9/QRg9JnZ8bZ6YPRf1hpPawbeoI+sO95WC7x56dPODXG8wOjlb/bN+L0+YCPJw+NtZcBdkeqN9xUBD4lUf6wF+DuRWifwBZGClGm0BJFaG7DvG8eN38sFHidSawHeXE1A34x/lwg8LbZLBR6dgMCtFnoI7d9s3lgS8I0JaOHAtycgcDN9R+CpkgzrLVH8krw8YGjauIHnSzKsmUaBJTkEbazAIAkI3EyHAoZKQN+MP1EBbyATELSZRguQ5IiBZ9YE9/CWKPYEFCtwSEnGhLE9lJlG8UtyzVhUwEElmWdZLnjZCcpboogluSaCk0jgKgLg4LSSE4sfJamgvCWKUZIxzzKmAytmNAc002iaJIdMQLmUKDWTqfhXlT0UOGQCMsB26R6yQlADVg8oogRUE5l9sIzpWdAqfHUB5C3RLSIVuCYgKpgWeG+AB5CDA4eVZNxoYAFpgWXuxWwwLYUFDlsTqATEJaMMsXwtBHBdmsXctVpv4YAD1wRnZkN41mBEAKupzOxFdR/goJLcEMYtMNPAVMbUclpvSYHMNHqgJEuewgCby70A94F1+dD++A4cOLAk52ZlijzLa3lpQnkWnNhfugN2CxQ4uEvmDlg5KaIvqXjPAtODd3uCAQem3Qu4HvDZXIpcXMjA+rM4703pyd6yCxxckjWwCOCBqzyrdEq+Vwm00gDLoOa0aUjfX8IAb8IFF1tg+YINgrqQL9JxEGaTkwBuzFw4AZnpNvBzKFwVNCVH59aMFaEWb1XacdgGBxFlMGPcl2to4E1Im1x5wCcdwGZvCl+qfotqZ1VZR8LxkNGa7i3RXQJsijxpKQrW6twQVx04i+WA93iQFwZ4RiO1GpTkrswaD1X1gOUEIOaXBLgBznDDATvTPvCvGTOWD05j927bJdsAOjBdPWgrqaoHo+RZIODJMxp3rX1NaAeYtIBpG/ignJYG1nVx7nxHKOCP6St033XJ1DC6RVyJOFcmERUmflLDiGHndv7jMAd5EMQSJrRf77mehVnEtAtcmVtxkh+Sl/ITpOTBjnlAAOPWQjPppA2sjJNJt1a6Mn2RG5u5D32uBSTC3QwkpjTX6cdfxFi9Y8y0B5zpHjRdCHDN3CTMTZVTtNoUAh+rCBrjTBuigkttAy/8ySWQKd3yfp3Qefeh6gArmcZak8es20iASasHk5vLzp4BYxSr22KqBx/49vEA4KY8uEVr9UYB1LxLQhhrPGDnoemBT+Dd3T0P187yMz/EtjfTAS5koauBrZku733oYbLTIjrbKidYeqvYA2a9LpZTM3LBNwY8xzMBGHtNOG4KodzNaVuwd/oydhaoxd3wWdnv6U7AuJaUuOX4dXI9+bGvOmbaVkES+DA73UM08V6v0pat5njZlHtrmc9Wk4npN3aACzZRj0HPLd0EbFuNEop7njHz9nGtpZS3oiZegh7c277rjG4B/3Nl3XrAXhOC2RKnC3zubIMRenh4gMc1AHQ60SuXcr8xjoeAT/LE0ZkNt6Pmj3eY89KbCynIAFPuualGbNn3gEXWkSeOikDAs57WchG4JqcuMHPlPFE0GskB20byNx3lmcFFgE9q6WtU1V6VLeCzotH5qAesily4ZQtBezOwCDWuTx6w/EFbackeUshhab9gzoVeBqa+DDlPIXNQYa/FhCd+9cAYhLfwxxHs2O/2++rBun9byhM3WWlWlLXZGxGlvK/bNFLaKzsPuFfZnt3xOG0wqfHOnos6wEry0xZyXNxqMRrVA8b2gJHXSQ+RbxEsbRf49UL+dXa4UbeCmjSF2dCpkyhpbwbOW4u5bB2zgQ3wV7AvVF0B3g8D58wdvpHND8oBaT9Dfl9ue8FM9wyHAsaNrYcHzzLHI8m3boi3DIcJdenv3gLzQkvyrcCFZzi8csnsbQNP5PfwtCOAK7eYcc19QcblgccuyVcPtVww01TvhrH+McB4JXkOsMo8aiI32UIk+SrwgJmWG16FAwamfdreeVwDVku2CFHKh05AEw6mWeAcfCbvjg96CtDlk3gOuFxeAhoD/Dq4gVSCTuS7JaCJwAcOm4AeStsD7rbiG77gBDQG+FcWbBxjeb7i9g7HaXfHiB6fGRz4kZJ8FXgLTouiog0M/BUdbUjgz1ifXL29ZKaXLsnXgZ/XJcnhgSOT5MDA7yh22j7w67okORjw54L+5Mt2tpk+Luov+swE3i2Ltg+8WZckQwK/owXSDnx/OL7O+eOBP5dLOwD8sSpJHgH8vCpJHgH8a1WSPAJ4sypJHgE8MKe/0HZFowezWZMkjwH2Q3xcG+3wk1qe1yPJo4DF01rWIskjgVc90t8fTsAJOAEn4AScgBNwAk7ACTgBJ+AEnIATcAJOwAk4ASfgBJyAE3ACTsAJOAEn4AScgBNwAk7ACTgB33n8DxtOq7hbhJdEAAAAAElFTkSuQmCC", "ARRIVED FRIDAY": "data:image/png;base64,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", "LLEG\xD3 EL S\xC1BADO": "data:image/png;base64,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", "ARRIVED SATURDAY": "data:image/png;base64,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", "LLEG\xD3 EL DOMINGO": "data:image/png;base64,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", "ARRIVED SUNDAY": "data:image/png;base64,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" };
var VC_NUMBERS = ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABABAMAAABYR2ztAAAAJFBMVEX/1TgAAAD/0jz/0jv/0jtXOhQqEgr/0jv/0Tu4kiv/0jz3yjnVoaJJAAAADHRSTlMTANF7nv//Wrb///owpM1bAAABfUlEQVR42pWVsU7DMBCGz2XI0CUGpDDCVJQuZc2GVAmUHRZmMjcIqVI6gZjY4QHcSEHOUlVCoPByKCFp7IvtK/+U5L6cncv5fuCKvPnzdHs+X6jPoL/0HyrZqJwwExCEcieRDgE1rhId4GtxhWgBP5ZIOdOAkRzoVAWCagiUaQ8MF+gXAcsCu0UaIDYDeQccSYsuWmBlA77+AL+yASVrgENp1VkDZHagqAH8F7Q/wjjwQDqUcrBVqasVuLZQbwJ46AIEB186xSBwAymcoOK9JXfq/ROM9fhnogMbyND7CCggUuO3CQbWELuBfASUQi3D/TvKIHTg5mcIoHbCQPm/PRgyCDpD7M6wRx0id4YCMgoYu4ENHLuBS9xyGEhx02KA4bZHgODAI1dTr/c5euThJY8/OUDoEUQOMXIM0oOUHMX0MDfbwUdvB/zABMxUS1qZP0ExtdBQZc0WPVStcoaN1dONdWGw5tc+/p0azf2xTSKujOZeI8vr6fZlydRnv3tG08LXhkXxAAAAAElFTkSuQmCC", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABABAMAAABYR2ztAAAAJFBMVEX/2DQAAAD/0jwuFQv/0jv/0jv/0TybeCSCYR54WBxxUhr/0jussUm9AAAADHRSTlMKAP7/n2a0/////zNL/KezAAABcklEQVR42o2VTW6EMAyFzUjsSVVWbKjnTxW7ZtHZFtH9BM3coCdoj9Aj9Ag9AZywIjMUO3ES3gqRT/KzE9ugiPIOEbE703+wfBY93rXPJKBEIuMD7JwQM1Cho4EDResCu4wBI3pqKFCiILMAfoAlCAQC/AexQCsDuxkoMSBzB8YQ0NyACoMaLPAQBp4s0IeB/QQUGFGmIJzDLQ9QmxhQK4hZmEyAwqgUFHFggDIOGOBl+tb6hZcKWBJ6EiNqoEk8W0Cz+5KAT5ontD5AY+w4cLI2OEADHhFx67gEN/Ek8MtNesDRSdMDtNavMWDrlAGRpWkD8LvgdcAvrU9Od7FSo+twKvUYqYG9rI1j0XFRwyO34AJv7Mn9+ICBKg5k7NkLwJrGSbZesnmT7R8eUXZIrRlBySEWTrRZO0iTozhUqzqxDg7LOlC5BJzpSurFKUuASqwBXYu5HIAs1lw+D6zmgxGX+2U+fxeX+2T12iF+XAf67w9iLgv+S7ujoAAAAABJRU5ErkJggg==", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABABAMAAABYR2ztAAAAJFBMVEX/2DQAAAD/0jwqEgr/0jv/0juIZx//0jzmuzb/0jumgSZEKhCqn+1rAAAADHRSTlMKAM3/n2b///kz//+Cq9pEAAABrUlEQVR42pWVsU7DMBCGL0gRjDEiQ7ZSgVJmSwx0QirqmiCq8gYMLChqccqEWtEgOoWlj0D3SgiJl0NOm8bni+NyU2J/0Z3/nO8HpoTba3em7V6krkH16N2KbZw7dYAfil0kMQXUfZUogQDtC5HkGPD6QouRg4BPQeJCBfyMAmlcATRBlQQMCXZJCqBfD4xKwBeGiLfA0gRMNkCQmYA0L4BjYYzTAhiagbEEvNAMJA4D8xk25wB20AS0GDSVIIsAFjYBCQNPNEYOfjMQgypTOl/z7gpLBYfK2zOX8aUCTzAkwBX6XzVAV/15Y+gTgKvACLRueiGAplO6xikSHZhz3kVSAtpeyBJ+0BJkOnCJVlKcQgLfmTDXsCBCJfiYCyIU0eF9zfkDAvSGmuFjjGFJhELABI7w1zLUFK9wQgG1yGvUcjPaDzEEBEAd5aC2/3jk/Heltb394livnvXyWq+/eUQVQ2qfEWQdYuaDTvYdpNZRbNKqZbGDpLID5tYBkWpJ93T/DXlWQPQuba+0RVdTK410Y3WxsUb/t2bGvLttmvSm1txlqYNeZ3o2yNW1PwSO8uruY54cAAAAAElFTkSuQmCC", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABABAMAAABYR2ztAAAAJFBMVEX/1TkAAAD/0jz/0jtUOBMqEgr/0jt1Vhv/0jv/0jz0xzmadyTRsdJhAAAADHRSTlMTAMyP//+u/17/+f9/QQTaAAABh0lEQVR42pXVO27CQBAG4NnQWFR20lAG0mAqCE04AA01VoqcgAO4x0kDKW0JeTYNQkiJj5DbRSZg78y+YCpkf8Lr37M7ECkVTAejw2C6Vq9B+zN8x3MNhQkEMTaVr3XQqVApOeYgIPcR5ZqCMEZWuSCgi1rtVdBDQ2UtCGcmUIgG3KGxHhuwMoPiAh7QUpMz2NpA+Q/CygakOIF7tFb/BLZ2UNZAT5nkDeYU2zTBltIlK3AtoV4ERLEL5BGE6CwBPTfIgMUkk2SpJtsH1kvfDOyBvcSRgRJoM8k5AwUDX4kGVvwJFOyA5pRykFMgk+Wcg4o+4S2lQBIg58lCAzF9h9/UtYZj8lppYEafgKkjqDqlUy1uAKX6scyg6wZ74DuXLXKitRwDmda0DAit7SnII4hmrqYurtl63s3r3f7eA8R/BHkPMe8x6D9IbVntrj/Mw5UlhGagdExgrI6kT/3+z21DTR+LYz5YA/If7ehtR3NPEYfMONw/ziR/MQ73mmyeR4enjVCv/QHxuriFhW/bQQAAAABJRU5ErkJggg==", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABABAMAAABYR2ztAAAAJFBMVEX/2DQAAAD/0jwtFQv/0juBYB7/0jv/0Tv/0Tz/0ju4kiufeyWMUKu9AAAADHRSTlMKAP7/m/9ktLgz//+EX27qAAABZElEQVR42o2VwW6DMAyGDQfOZJrQuDGXUbFj0U47DVXbvX2BJpr6BHuBPgI8cQUtw07ipP8Jko/YCfFvUETZHhFxf6JjsD7mBu9qEh9QIJF2ATZPiAUo0dLAgby3gTphwIiOWgoU6JFeATfAGgSEAP9BZqD3A/UCFChI34FRAtobUKKoYQaeZOB1BowMNBOQY0CJAnkPt32ASkNApSCUwpQEKAxKQR4GBijCgIYX+nrsJtGRC7BNdA5QgQkDLfRhoE4hJmuFnX2rAMMAxkOgneQnX4EBb/MmdjGgiwIHBthFY8WoHWBjAyYMNDC6IQ7sZ6X8azvJCp5dgC74xa7cxj0oDaUD8NJi1/792HUf9rWX7GUtnGjpRYs3Wv6yRc0m9YgFRU1Mdoj2USONWrF0VlWkHWzXdqAyH3CiLcl4XZYApfcMaFvM/AFIY83880Jr3mpvc/9d5r+9zX1K9fyD+Hce6NgV0fgAY1M+DYkAAAAASUVORK5CYII=", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABABAMAAABYR2ztAAAAJFBMVEX/2DQAAAD/0jwtFAv/0jv/0juScCJhRBb/0jv/0jzjuDX/0jvgt6+QAAAADHRSTlMKAM3/a57//67/+jQRtQMIAAABsklEQVR42pWVsU7DMBCGL1UWmGIUpiy0giEwntShU4LaoSMSA50zlZWNN+iGrBbqdEFUqtQxbH07lDRJ7+w4KTdF9qfc3W/7fhAk3MkglIPniK7B6dN7VGXcOk2AH6o6ZGwCdJ8SFRCwfaVkxgFvprRYOgz4VUY8UMDfm0AanwAzwSkJWBLUSQpg0QysKsBXlohL4GADNkcg2NuANCuAK2WNfgFM7cAyB7zQDkhHgL2HYx8gem3AjYC2EvIiQIRtgBTgqdbIwG8HYtBk2iEiVbYPF2x/i4g4JwsfwJpIUQc2HNgawBLobUvfDGAFCy3DKy96DVSnL8ShrhQDtojvCY44oNWYaDUooKokRY3sFylLUQJDaw0lQLWWTIcEcZRyYMWUTBDnuVh7quSUd2ECBw7oKTZwSYBPs4tvuDZOm+nwxK9conepYgiUnoOdhaNd+512nvKch9P59Dofb+fzt4+oYkidM4I6h1jnGOwepGLWvL+uZ3XPplJtBwuLCLWhuE1ARC1p2jhlCRAYele2V9miq6mVRrqxutxYo/9bsxDepETkc6O556WOX+5/7sYZXfsD9qioFnPXE4wAAAAASUVORK5CYII=", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABABAMAAABYR2ztAAAAJFBMVEX/1TkAAAD/0jwwFwv/0jv/0Tz/0jukgCaRbyKEYx7/0jzxxThW63iSAAAADHRSTlMWAM3/m7Nh//////diYZfYAAABiklEQVR42o2Vv07DQAzGHYYMmRKGzLQDQzreABILSIUhMw+QINQhjN14DTamKoSAfAsKEkOeDqVpmrPvX7+pyv1U29+dbUgUhevlqluuC/UbzD/jJzzoMjABaYZH1aUOqOcqMQExOUesAwrEOTI1AQHOUNOFCqS9DshyBvQAcxCwBDgG2QO5GWgmIEWLygMQ2YB2BOLeBshgD5yjVYs9UNmBdgD4LbAbAXsNYx1gc2nyClwpDElAkrmAOoEYnQogdQMlqDZtxSjF2gVEbmAHlRtoIXcDjQm4QRsw6JcD3KctiYA1B6QQglgJ7A++aQRE6J0poOQh3oR4RUcOkrowADlP4Zo2DwN4CthAxV2gQMsAIcQ7AyKeIykCf8iD0YvAO/rkvjSgpI/2g93E8GiTnlZ5RY07pXG8redtXm/7eweIfwR5h5g9xu7UQeodxf5hbl4Hn/M6SEITcKuupBf9/I8utczgMlmLIXNLFnyxhnSxFu7V3JXG5f58CCMfjMt9QDb3q+5xE6jf/gHKTBDPl060cAAAAABJRU5ErkJggg==", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABABAMAAABYR2ztAAAAJFBMVEX/2DUAAAD/0jwuFgv/0jv/0juWcyNqTBn/0jzmuzX/0jv/0juhpiPLAAAADHRSTlMKAM3/XKX////7N4DyObZJAAABs0lEQVR42pWVMU/DMBCFL4gB1CVGYQlLWzEEGC0VdWsGpEpMSAyVGLvQuRMbsmix2wWBRLOWqWOpQOrPQ03T5M6O4/KmxP7i873Yd8CQDn+bkWg+dPAYFI/+SmY698qAIJK5RGwCeF5KMdeBkMwjIgP8tdQ09QjwJQ1dYiBITEDFBWAGKIKAJUAeJAV65cBoB5xJi74zYGEDJlsgTGyAmqfAibSqkQJdO/CyAfzIDgiPAQtkhWIG7KAKqDNg6ypgyoBFVYBg4MtKeRBUAzFQm2act4ixDTjCrx+cc97CI8+AfVQ81SP+X7DWF+C8jfOEHgWePmmMkQ4kSgciE8AhBAFetyEoIM0siBGQGD60yTckRAlA9zA2Qwg9zYG2yRFxcrj5ekh8mGJAcX6dUQhY0CwTDZjAMQUG43SZXG9wit765t+8I0duZp6HGEKpL9Gih5Yce9XXzqTY5+I4r57z8jqvv71EpUVqnxLkLGLOMugupM5SbPOqXrSDnsWEvKHUyoAlbknd8hQKIDT83rW9XVusaW6ppd5Ya7Sxdv7fmhnzbzJE3Jc2981Wb1cX71c/czz2B7KQToyxW6OdAAAAAElFTkSuQmCC", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABABAMAAABYR2ztAAAAJFBMVEX/0zoAAAD/0TwtFQv/0jv/0juVciL/0Tt2VhtjRhf/0jzrwDcPx0xRAAAADHRSTlMbAMn/aZn/qf////ezmQ7xAAABnUlEQVR42pWVO0/DMBCAL6gTLDaKxAoVXcp4UlSJJUHtAhvq1LVbmVhZ2Vj5A1EUWsleEJUY8utQkqa58yMuN1n2J9/7DiSR0WJc6fEypXfQH8WDOsht5ALiqTpKkdkAfadEBwj2rlQRcUCslCFfEQPOlCXXFIgrG9BZD9gKeiXgUXBU0gBvbmDXAbHySHYAzn1A3gKi8gE6aoBL5ZWbBnj0A2UNmFkwMgJ+H1o/wBelLlYwZEJtBMjpEFBIEGpQIoiHgQxYmPQa8YWHClgi9oiIG5YOoE5s63dM/EDzASJNXgm02tYt8EHrDkgYdG3AHvGeBsIEqu0JQMIAZauYUTegso2kgKYqOjdnPhsaHWjawJrm1wJ2YNaL5m6WFrA1AaOt9CdPZw4Xw8n6hisLYOl+ZSXXAhtecsIEEqNoadnrd8SkMso+3DjB1gs2b7D9/SOqGVKnjKDgEPM7mp86SOUqMIrDw9wdiqJfB3LkAlK6kp6cU5YutalbQb8WR0a0dGouVk4U6f9Xs5RicfhEL53LvUbmz3c/k3lE7/4A7bQApYj1F0EAAAAASUVORK5CYII=", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABABAMAAABYR2ztAAAAJFBMVEX/1zUAAADovDYrEwr/0jtkRhf/0judeiSHZR//0jv/0jv/0jzXQYx+AAAADHRSTlMKAOb/Yf+q//+IOv+jCeOWAAAByElEQVR42pWVPU/DMBCGL1WXiiVGFRKdSgpC4I1TxNqyITY6MDAxZ2TsRv9AQV2qTmVDXZDVD1r/OeTUcWwntuGGJLKf6D58vheIZs1ZQlky6+trUH7Gd1zaeVQHtClXxgZVoKPtc84WNmDua4QE4jm3bBcZwCev2LUOtGkVkIFCvYPSCTgcKCc5kNUDmwI45Q57l8DSBewPQIe6AFEtIOSYO+0sBx7cwEoAMXUDLCJA2txjAwKk4QO6BHwhiCCAUB/ACMTcaxG0/cAAtDJtMRWvV8S3slRwVPrDHOghIo6KxW9QSVxiDjCxjzfqvKBopvzHVL4Ri9x2FWB8AEYKyExAeBgNEZ+LrgKqgCcJpLRXBsEUcPGYZ7EVDwPgZpprxFvxUGkA9QOsAQELApD5XWxgbgI/VhY7G2AWsIJlBUCqVXIPDQsYmofVhROrHw6nmRaLL1rLHYC12Q8DrWllRw11DzzS2l4CbIwp1dqezH1NvfvL1Qte3uD1d4+ofEj9ZQQFh1hwDIYHaXAUu2rVLeUgcxRBCUqrDpjokrSsT6EEqrUoZK+QxZYtixNbWJumsPb/L82ExF8SYdNacReh3n8kydV0oa/9Aly3DbYLMgVTAAAAAElFTkSuQmCC"];
var VC_FRAME = "data:image/png;base64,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";
var VC_CARD = ["data:image/png;base64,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", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAygAAAIgCAMAAABZDr0aAAAAYFBMVEUBAQEAAADScmYyGhDl3MH/89ZzXkxXU0nRx69kSzWqmoUAAADav47XzbX/wi7ESkPDU0eclYO9NjHwwVO6LSqCb1/HvqeRf20AAAD16c3fpn7y58vfyamwfyG+YlfDtJ2yKLA2AAAAIHRSTlMwAP//LP//nan/9Ff/Zv///63////8TP6Esf97/f//+MEsutsAAC0MSURBVHja7Z1pe9sqEIVdydaNqBwvqaLEIeb//8v7WCsgkNAKSOd8aBN5bc3rmTMwcPgDQVCvggMEQb0CKBAEUCAIoEAQQIEggAJBAAWCAAoEARQIggAKBAEUCAIoEARQIAigQBBAgaDdCJ0GkD86HI/Hz/P55+fn7fv7m54KfX//nJceyAAFcpiKz88XFAIVWn3/ABRo81A0VHybUKHWzwGgQBuj4lxRwU4zajFUAAq0pq2YlQqlzgAF8iFUrEqF0qscAArkLhX05IyOAAUCFXZIAShQj9l2nYp1SAEooMK+rZhfB4ACzVeEOm1XB4ACjTQWyWlH+gYo0EaNxbz6BCjQHxfmK/aVfAEUJFAb1Q9A2UcC9YYEyqGQAlCQQCGkABRnEyhQsYIAihcJ1CcSqA3NzwOUGW0FQoVbegMoSKCgde08QEEChdwLoCCB2rXOAGWuyiyoQIEYoGASb+f6Bihw2xBAGUkFQgW02JTjwccE6hUqQAUEUJBAQY5NpBycChVIoCCAglABra2jF6DAa0MARa3jJ0IFBFC6IXnDBwO5pU/nQDn84FOBnNPZMVAOCCYQQEE0gTzVj0ugHFHOggBKr874OCBX9eYOKEi7IIDS//BvfBiQu/p2BRRwAgGUfqEqDDkt5gYon/gkIKdFnQDliA8CclwugHLAAQQQQEFhGAIoc4BywKcAWVKSBIk3oGBGHlqHCvlCcP/379/D7MEH+6BghRe0OBXJ5QXFv0vCX3pdMQXlaB0UlIahxakI/lUKREyaC86Dgjl5aBIkxYjvpKK5Ul573lv36dGndVDwUUMTdK0G/F1LxenBXfl3T8T7+AIKJhuhCboYUFHe6RIUYeQ5CpSzbVAwiQJVoeByudxNB247evy7UzUVSXGlYuh1t9fj7nevQIFF2Xs4uIijfggotKTh2Yx5DRXFjfeqzhXcL8mw1/uxDQqGy+79RTVUH4NBCaqoEdTIKai41peuCot/MXupG0CBrOVaok0YDko98JN75UgUVDTzJcF4UN4sg4L1KwDl3/0xEpQCgaT+SU3FXbp08REUFL0ASlWcSmRQHsH1EnTNnN9rUK4dVDSXHuNB+QYokHVQ/t1PvA/PldRzglfdIqfiAf8Sdfh46EC5C57obvZeCUDZvEgoirgHSo6HAMq1ua0MOONAuXNp2RRQGEDZjrI0anCIax5YGLqJijyHfm9AESZIdKS0QLkoqZAvXYSHG4JCYeY9VVqMef5cDJkHpgMljJ34J/CT6C9Df68HrsiJ1kjc+0G58LUuFSj/Vm5IASgLRgp56HNURB2glHdXgOIGKcW4fV6qqNGAUl+qUrCkAxShxBXoQLm0ysNegYJ5lD4l6pypHv1doBQ30uLnlDDWIJe68E8rxm1p2+/FOuB7Y+SDZvI96CgPB21QBCrKFIu2QLkDFD9EGcvSNJUshS6avPSUM68wzJr7Fg6FsMa/swYUItwpDKkzoJwexYgtukheA7pZflKFlKvyCZ5tUFRUVKw105JyQAIoDjHBuK/9TAGBEBxO0rBuJVqqR0Xc71wEEkE5PZ0JKYmYHP2rUyG+HtU129Hc1kw9KqgQHc/zNAqUA0BZKFRkcoGWNiM4UtZtQ6Zx7PnAjnlQ8oQslh7Eg/LkaJAYS7VY2gJFGMoNKEkfKHWK9tDVAXIq6F1dQRsEytEyKJs4zZQ1X/y0CRVUAoX1ghJqZkAq5hIiZGQkEgngX5ZxYUR2/c7kXk09+CKAkjQlY86HvPoS74Ei9+JLzEoqHs01/gkuHfbHOVC8WmbPGCPpS4KhYK2gQKSRyDpBqWyKaDi4/ErxTvLrCRNfh39Z0gFKpA5flkC5c9/u1Tf8vc69goYBxbhOBCpOWirq+wkzMkEQJEli+IXxCVD0rqKy2lRRU5Jzfv5yLyih5nKoCiiqN1feILqNVobH+5VYLhAQp0BphnxT7f13v9wbBhLVlEqgyKmUVCTPy/0STNiTFKCoJCVFKlCqr2gS6kBhEiikCxSqgEI/jU7KN5AKD+JeNuIfKj81cQWUiyoQPOT8qbymBOUULEKFQmfLoFg48KFIoIh2mLfn6JSgCAM/TNnpREl5kUmg0C5QiNY46E13VD6QKt51XC9kSU9egELF4BBI+VOdbmksRXC9z06Fg6D8rEFFopqYUBFRDSemqEbV5aeIvy+TRiHtAyWSZwIJbxxoy/soy7j1fYVXl951pqqGuQdKPeN34ang3EcdK57/ZDO/on62BEpptqNqfIVd6zzUoIQ9oPC2hNWD7im9D2kkUm7I60BpRxTSnXmFrSSPqadcWqCkroDyFEA5iZPwj9yg3J+OnHVw8xiUymyzUzs1ioRL1BwUbo4uO+kSoUgCJVN5bSI9NlKDkuk8ih6UVD1HQjWTkzIoxe0ODMBABCUpylBuFnfeLINyNg4Wr1ghLuYT5+m6QEkVNl0eq4R7IFWM0Zgbbk3diKhGXRcomXryUTFdrgdFncnVi7oiaeGjaPlb2aLFGUdnsfAWFKKYvCa9oMTtmbxIBQqRq7GqiBK1QGHcmsW0DUqYRoqv+HYNlzTzKIp/c6b40ihuKJNMOSplLeykarU7qyJ90rdlUAz36GaK1DsVy09xe1RG7cUh+RhRg0LlL/hICwo3rJuV60yR37XtTxsU3RIWpngT4j9crkHIsZSoQImdCSheiXgGCmc3pDptu2xUXBLWeeTPo8l+qHr+XAEKv5CKqepMvaCogqA8V57oRrTiqeV3zcLWLH0ivF2CoT/QEPux9zBr2w2mBKX91SssvCrWSKlBSbnEvrxclNEycYQT0QIwxVjvAIXpQEk1QLRyr0Tx1JHyHyO8ZJY1KZ4qTkFOg2LY4kjbCwflJqRUk+VnETcMi7lBJSjC47WhQLWAUTsLaQxKlNGTNsViOr8WhlG9ToyeVOtWin8203AFDZF3oLCW24hUlrW+VHLRPA3Tfqk33+qKmXmi35+BRvo5Fznase4gqAqjDSmEtJ88a965Ys6UqUDJMOy9A8W0ISWsuYi4K8QAlOgkLcI6dYBC9aCwziYrsezcAQo1B6UpRuTvlaXF49Sr5lsv2yRfFOFkZ6Aw2aHSFiis9BWsHttR+Z1bjbyo7drbBER9oLRXqTPuzjIBnE8aAkr73WWK6ZVmAaT4fLWV4kGJGIb89kFJInEpSHTSTrI/m0vS0iiiGKstUpr2cwkEVpsjqhnWTLu6ispTNFlfBxVVmItInuFsJhDFl2WFiaH50h4M9Kk6eAQKZeL8BdGDEvGgVHyxYly2QWFN0ZefgVEUm0hHn0hkAsqpO1vsISVSrSmur7wWRYOJjYLChkSUxm6w4veoE5Sqv6kCJi3v3L0EhKq/6zm8Im6wJypQBvUCd7fYiTtQJOW/5YmBu7aOHoHCimETVeNH4ZKVoFRkVImbrqgsr3XUgcJPfEe1W+ECzaBe4L7/AZY2LS+QNX1aBoUMAqW2G+VQb4EimNUalKL8RathqftSf3aBwuNFRN8eZ4xEPKEjeoEhgDJHL3BUDqnSblRj/qnp7uDHdv0DEX5TgCJHlHoIU+lRVQ1AUQ2gp0G9wHGaUgxCH3S2DMrbAFBIbTcIHyraLlksAfDrCCMlKIlUPmrN0bWev56gfOq3+1W3OKIEBVBWAKXMwdJyzJqCQoUZdWX2U23OFRmBUk98E9VcHkLF9vRjGZSb2dt8CrXZSKzU9oMibrkbdbU40k5Q6rpsPfFNU8zl7UE3y6AY9gKTdttionLJdVtfwpcAmpF/6gOFKecvNCBC+9GbZVDOQ0FJ25ugaLs7WrdqNnho5U60WZ1LYCq2qlcr8iN4depvERTKr/RNukGJmlsz7p6pGpQY3Uwbp+K1fUUQPC8XaYM9k02Qvi2DMqTFMeZLs62zPyINKEQqFefUVe1YJ8bguTccKxRUKGQCCvEIlFCu4naBQiRQQMRWRetYEVwu934sxoHCLINi2AucKPdQUCzbem0OnzFQASo2BsqgFsdTYzfKOJFhvSyoWAWUkx+gvEJHihbWnVBxXZIKhS4egIJzgfdLxcMKFQAFcr8IdTUpQq2h++Vyzd/Rw/TULYACzU5FYl6aXZ2KsdsdHwAKNNlVOETFvztPxXzVT9ugoGblGxXPi31XUUOxEBUKHQEK1BErXKQiWJwKhT4tg4IFVg5RcQUVzoLyjZEKKu73y8UpKhQ6WwblDYMXVPgggAIqQIWBfiyDcsMQH0vFw0UqnpugQqGbZVB+MOqHUeEIE8Icnkenlo7Wm2VQzgDB+Vgxy8w2QAEo26JivTk8r/RtGZRPUAEqfBABKIvIxRWzoGKCmGVQjptAwj0q/oGKbYFy8JAKx5bLIlasIoDiKxUBqNgRKH9ABagAKK6CAioggAIqoAV02BYoA3fTXI+KC6gAKFNASTZJxRNUbE1Hy6Awn6mokQAVm9enZVBMeoEDt6hIdrw2EKDYAuXbTVBABSTqbBmUNwdAARXQJkB5gArItn4sg2LSC5xMp+IBKqBJulkG5Wc+UEAFtJzeLINyHgkK+lMhgCKDAiog2/q2DMonPgLIBxGAAkH9YpZBOeIjgAAKQIG2IsugHPAJQADFo15gCFoclOAAQVC/EFGgreuAiAJB7kcUdAVCXuho2czjXGDIC31aBgXnAkMAZaZeYAiyrrNlUHDcKQRQAAq0Ff1YBgXnAkNe6AZQIKhfb5ZBwbnAEEABKNBW9G0ZFLQ4Ql6IABQI6hcDKH2ipRJBWKQGUNYE5egoFRIWKgGVXckyKAcXqEhGCqgAlO2BQqdiAVIAij1Q/vhDhUoYPwDFH1DWogIhZc86+AaKPSpACkCxB8qQkeYIHABljzpaBoX5jAlcyn70aRkU4jcnAAWguAVK4qiG5V6MWcjVWIqdCfwHxbDFkXoKSpamUVz9QsIwjBZFIgrDMCyxCENWvWyEcT5ZZz9ASTwF5TVww5QDJZ4RizpQRAUcYSUZlBDjfLJ+vACFeg1K9R3P6kE8pNSXhmHEKiD44FCTcCqeNQzDpOAiLn4lAGU+3SyDcvObEzNQQjoIlDQMM+kJ8mcgHHQ5NhGfW0VVtKLFnSKOT4zzyXqzDMp526BEfDIkgMKytAoIJE3TpMAgPp0yji1aZ1Ov3yVQaAVgjgRtAkxaggNQAIpvoKT1sK9iRq6ojhpZec84441GXNwnLe8qRaSodD/5RS7BKsiobgUos+jbMihGnVuJw+oHJUeA8aBEdZyIBRNeXcz/TLgQVP0tVpdLAlgOEVfbKkJNWl2gAGUGEYCyJCivWJCRcpzzoMSE1QDFJTJFnGElIKS4QKqnYSoHRPIbiVQELhO1SErRoCk1RoCyJCjF1ElUxo7alRfuIStzsogPHPUPRAo1RPXsUV3z4lIvClC2B8pxD6DkI/7ZgFLqWfITVW5F/qEPlDx0FJkX70SKH+sLBKDMIGoZlMMuQGFFTtWAQlPOs/eDEuV1sbayMC0zL27epHQndRlMnbZBA+UDKNRbUCo7/sz/rkwJHyr4GfusAqUsc714yXrmaWqrnhbzjflrspI2Vr4WQPEelD/7AKUo9FZjNickY4wDpfIZzQ8x9zv3bEQqFtTTjq+XSE+nJKruU03CMIACULwBpQ4irBj/KVf1VYMSVg9ipxPN8sEftqf2eXQi2c2kxQsxcDKDDgBlQVCoOC3fVH0ZRxHTgkKaFO2pBiUSLmRRmIKKbYJCdwJKNRtPmrJwtTSlBqX9Q0NKVv5GVBViaHkdLYPC9gJKs5KY8VXfblDKpV9xhUfrfysK0ZW1jj4tg0I8B8Vg+TDloKnXbL2CRHlj0uKDpsTQWGB5CkDZGihFHhXVwYW8+h9zU88YG9l8nyHz2gsob9sHpamBzW20GSbdV9PZA1BO/oKypHQLWyCAAlBEUFALXk03y6DcAArkg94sg3IGKNA+QAkOEAT1axJmG+/cgrYiYjn1AiiQF2JIvSDI/dTriIgC+SBqOfU6ABTIC/kACgUo0M5BsdG59Xg8HgAFAig6QD4+Pj7ea71++3gAFMhIh12A8uAJETWRFYwggLIKKGv0AuspqWLLA6BA3TpaBmXxXuBHDyUVKwAF6tLnpkExo2RKDoZVkQBlFVCW7AV+vA/TGFQACkBZBZTvxUAZEk3GowJQdqKzZVCWanEcg0mOCkCBdgTKSExeengBCktTMLqmbpZBWaQX+DGBk4FBxdJoxc4Sa+vNMihL9AI/3ifq4ToorzMdKCIKQJkEysf7+3qkWBmtCXaI3B0o87c4zsDJkPTLxodGAMr6/+cbA+UxCycDCsWugvI6/i7D+AYoC9mTwelXb3GKP69R+QnEg9M3Jp7EVaxuyA/krg1+rD8jFRpVZrQMyry9wDNyYkpK73d/2AnKa3QPjkpZGD5fG3y/jsZm5T7gkfAqcb6NZIrNJGcTtQzKvL3A7++rk9L73d8NitlhpFlxmF3DVvmwMCRhGEVJzUR5bmpa/PU6ZRVDfCb5AApd08cPJMUMlDhNMyNQWByfKCNp2txMm4O1iyiVvk40ZeW5qamYjFW8JPyvkP+gzNm5NTcnRrUvA1D0HoRlzdmOOTIvQ5NnU4W7KA8ZkgMSbbAIqyhTupE0P9+0vncMlwJQFufEiJSedy6CQtI0TcrzHLkjrvN48forLe5eHzlEiuMbxYhSeJMSlDryUK4gRsKwLiKg8jWTDlsB5fH+boMUA1CYkGhlnO2WQSnPdazPB66sfiqN9wYU8VD58nn5EkKKIb4NUObqBV6EEwObMhiUkDtzPsyhiSq/EXIpVX20vNrZMC0oaQ4KrMncOloGZa4Wx/eFNHHCUax6xWXIeNbf9U1WxRuRMqQwXUSoQIgaUJh2ngWaRZ/bAOVjKVA+pi32EkGJ+JwqbIMS8Q8rUjBmAopU3aKIKNsDZZ5e4Mf7YnrMDErEhYx8/qPEQ3DsWR5LIv3sCykfk1ZVr0icxoyrKSiM8I2AMk8v8PuCmgGUKE1TxsNQnylfEyOVtvKQovXiFShp9QhWxxBWeZYEOdisOlsGZZYWx48lQfmYCgo3VxiWU+e9oLwiTVZnXomUS1UpF6kfkYbha4K+svGMK6dBAGWNgNKTfA0GJdSAkorDml/3wuT5+yh8SqDUC1s4cjCJMqdulkGZoxf4Y1lQPiaAEqlBqSciGwaIWAtOuWFP5IXAUXNDczELwxTz8IvpzTIoP9NBeby/2wspBqDEfN1WAoW2Zxm5GZiSjlZEYSBid6DM0Av8sTQoH9NAaabc26CcdKA0FeTco0QoXwGUiaBMDSi/URjG17EhpQeUpxqUZtUw5W/jrTeBFXdK35ZBmd7iOC2g/Nb1oZEhpfudE2HNStIGJe+CJJpYhATLHRHvQenCIM9f4l8DTsIwHDeXYgZKWjSkMMYMc6iko3sYsiBmGZTJvcAPEwq0qPCrFONRIWWRD6VI0lDddUjUMiiTe4E/pkSLWFjP++sKKN3bUUBW5Dso+jAgQGBwl/A6xs4vBwq2ggQo83Vu6TMvg2jxK4ISjsm9lgIFeRdAmROUD7OAojYgroICOaiD36AYORQdBFdjUN4BCkDxGZTHJFDMI4repGAE7URHy6BMa3H8mASKSXrWl3thBO1En3sGJTIsD3eAgtoUQFkFlGm9wO+G1WHdChXTgKI3KQAFoKwCyqRe4K4FkVcj+2HKidakAJSd6GwZlEktjp0rh2OjrCoyWBTZlXsBFIDiPijdK4eN5tzf33/j+Po7uikFoOxEP5ZBuS0HSh0t+jF4ByhQt26WQflZEJT3999r9DsHJgBl93qzDMp5UVCW7wcGKAAFoBjUhwHKTvRtGZRPz0HB1PxORHwG5R2gQCuJWQblCFAgH0Qtg3IAKJAXmjbOgwMEQf2aGlEmNaS82y8PI6IgoqySek0C5QOgQAAFoEAO6QBQ1gMlWm27LpJy+7hkOFRouo6WQWGbBoWmaRqLJ8AvsaMwiZtj7F6npxTLQStUmm3CIYBiC5Tu0ZcI29nPBwqLuSNTouaM+eIcrjRMGalfKi6OaImw9+QkfVoGZUov8GM9UB7jQKECKK/BapwBsYwUKNBM+D96HXEqnENXEpGWpJAqvYvr4++q+2F7fI9BmdQL7A0ocZqmJr6iihKkgYsIp3blESN+RZO0HPhpBUJ5NjDhTuoS+MhgU6bobBmUSS2Oc6LwG13H7IBncNypNrtMuRurJK0a/DUosr0g3PmoxSswzp3wh2YXD6sfnCH32i0oM5qUqLMX8mMeUEiapkl5lRDRWYQNKfmpDxEhaZmuCSO8OiP7dS8qHCZf/MiDwsTkD6BM0I9lUG5ugBJ379bymAIKaf2Wg8AXo/LhnLKsGM3iWdpxGPK1NR6E/Gz5mMvzqBaUKE1ThuE+XjfLoEzqBX50D/1oKCfaTYuS+UF5jd26iludREfy39OuYq4EAnfYfJFlJS1QUBaeQ2+WQZl23GnfHiyGnPRtAPYxCZSIMVKcTReXPERVRlYVr/jzguMi9WpmRnpACUVQKHc7QbELoHTnXvGQHVh6t8GbBkpjEKKSi9p3lLkWKw96jMo7xh2mgoqgcB6liCVNCIlKKFHsmkPflkGZdtzpo3fsx+YnA+u5eow+7jTWghLVHv5UhZDmjqmelHbEqKxHWf+VQGH1FH2KhWkTRLwGJTHYevjXbPevrrsmo0GJlKBkFShMAUphzlkaqkvL7YgR1jcwCZR6BvLJSNRRp4YMJoAtgzLxXOAPgz26I8NwouXkYyIowhxI3AQSERSqKwSQlIqXBVBOYT3RmJ6EiZW0TLoIP0UDjVRiGZSJx50+DEKKHpXf2OggocecoIQ8KNV58tI4ZvwcjBxYOFCiE79MJj2JoLC6HsyyDNFkqvwGRRtSfvvPfRAxiUdMy/eDQrpBoWUoSWtSnmFxNa3yNSavka9BqNekMH2NDNoKKGudCxzGv9KKFePztj5mA6XMtOq/a1DE6hjlF1JSmYK4ji+IEgDFGJTE0H8UcSW6/v7+XqO4fcv7yIAyDZRTBQoTVhkLuRRDtAAoM4DyYXzsVodGHUtnAgozAIWV1jvEAfMu6+A5KIlp7VevaNSOXiNAqbw7barADAtMAMriLY797Vu/8bRw0htQBoFyYoxh1s9THX0HpWcNcR8q15FbRGI/+53p0zIoZDIojwFrVIZFk745FIACUFYD5XsyKAZtKVe1Nxl/diNA2Z3OlkGZ1OJo3hL8Gw0OJiaJF0ABKB6BYrody+/vawolNj/Y8QFQoFI/lkG5zQDKUjt89SdeAGU3ulkG5WcOUBYiJQEoUKU3y6CcZwFlkb3wHgAF2hgoS5BixAlA2Yu+LYPyOQ8o8ydfH4mZMIT2IbIRUOYmxZQTgLITMcugHOcCZV5SjDkBKDsRtQzKYTZQ5iTFnBOAshdtB5T5SBnACUABKKuAMr0hZX5ShnACUACKf6DMUyV+JAAF2jYoc5AyjBOAshcdNgXK5PTrYyAnAGUvOloGhc0MyrSg8pEkAAXaBSgTgsrgcII1LPvRp2VQyPygJI+PtTABKABlJVC+FwBlVP41ChOA4q3owLz5bBmUOVocZ8i/PpIEoOxGSRBcCgXJ3kFJko+PZZOu7YGS7GE/PvqoIBmGyo9lUG6LgWLqVaZgMjso0arbqrKUcIdIROHmz7FLREgKPY0+w5tlUH4WBCVnpROWj2mUzA4KUZ+zNbPKM1ai5gDv1/HC6esgyU1Dcr1oFBg8/M0yKOdlQemAZTok84OSzg1KUp+21ZyLWh4lHOdn1pV7vr7+TrYMSXDpUgBQaloejw9OjzkgMQCFVIf9mp0N1+zfPY6ztGQt4yNUeYREfTXKf0hLcOL8RrLds+to0g1Jrv4viW/LoHyuBMpi6vUclcy8h8E23iSuni6TTg4OQxZLh6uQ+q+sum91eBGt7lP8SbcZSi5m6v9fBygrgTLGKJOCLpYfKMyqgS2cW5cKoBQwpOWwr8IEKY+KZA0ZpH4/8oH1ezAll8vlGgjpWG/yxSyDctwHKFGaGqU2CWOsGvK1gYi5BIqG3aBUP4i2pDwqMiooyooyF2MkzTPDDYLSbUquVU04uRonX4llUA7bBiUNQ+UQfA1SdqLpix/GWZjKzOfJlXhUXQFF/YSkJIgKoKTVy0b5n2ltfVj+Z5N58Zsxk9z078WUiBMngXFIAShLgiKe4hiGXJEpLP/K+DMbeVDK4m3KHbJd/PlsxgST6r6ketm4DUPh4kskojBMSRm+TjVEWzclQbv4Epi6FMugzN6Q4jIopHLhJQ9E2GCftUBhvPEg+XCPug7L5kAJOVDSNM1qd5IVVYVM9Ex0C2a+25QEmjl409wLoKwHShEdaH41qqu3z9f58uWV6su/mQpkVR2g+IEJZwZLiitQCsuRygWEF3r1DGOomoTcqCl5dixUCQxzL4CyJChMTH5OBRAVPawuG/P5Fanvx0+FVA4+5QNQq3QggCLD8Cp10cbvP7cCyiBTog8pPa9yACgrglIUqoTfmvslDSiRFpQTjZqfW6BkPCi0RdPLETXZWXHnKD41teMdmJKWnma5l21Q2F5AKZKljB/lDSi0jBFReUcZlJfNaA4VLlihClAiwZtHFU2szNQy7mGpMMHjJShJ8BxhSkbmXkeAsuAaFlpPo2SUq3yVX+tUCUokgMKUwaO4Ow3FBIpIoLzuFhHGTeDzz1VAHHsbScaaktYzmYHyaRkUsn1QmDzEBTzyJ0jK1KsCJG2m8rl1Yq9CWT5B/yyeQg4sPCiUf7W4mb/Z3UxJv8xMim1QvvcFCuGHLq0hyEp4Mr4exqVIMWEkqmfjq6AUt0BpIkd9LSWbgGNGU6LLvbr5OlsG5W3ToJxkUPIhLhTBXiOdhRIgfFlZ8PI1KM8yeUrFCf/TptWdbwXBuE4BM5PiAygnv0Eh4kRKWgSJRGSguKACpV7rVSdlYVw95cbBWMaU6EzKs/NeP5ZBuW0fFCke0GYtSygtMqkBkSx8FodRtiMoBudb057dyKTcLIPysydQhAwrLeNNys0fFsskoQErU2ZoMjUyKW+WQTnvCJSmJZ6kuccuIwljwGHJmZJZCsQAZQ1QYnWkMG0R3ikkS5mSUbnXt2VQNt7i2K0oXHV7IpiSHlC6vvUIQLELSgQqVjclY0wKswzKEaBAa5uSMSbFNiiHPYOSAhT+U34YNbovIROTAlDsgUIAih1TIstkqb1lUDbekAI5aUp0JiUAKADFxyJwEKzz/2uyigWgLDmPAtk3JSWLnU9nYFIOAAWgbNaUiK8STCkQ2wYl8RsUjPj5TcmDLvUq2rNQHv0m5WgZFL97gRFQHDUlmlcJekzKVf+Mn5ZB8boXGJwMEl1vpuQ58CiUfpNiG5RvgAJTMuNMSRIEvOkwPQql36ScLYPic4sjOHHKlJQstkAR0rBnd+4VABRwsmlT0qwSuwqmI5HDWTIy9/qxDIq3vcDAxCRnXseUiCwmXEi5yrmVLmZc+5ba3yyD8mP2H+4cJuDEEVNSBw/RsLdMx7O7sFXd/6F7mTfLoJxPXoQUWgkAuDRTkkNxVYHSMh1Jd+7Va1L8AIWCCpgSFYqJXOGq8jnaGvg9Kx/7TMq3ZVA+T7ZJARX+mZI6AIig8M/fyr16QOlbak/8AGUmUhArNmBKZFDUWdNQUPqW2jPLoBxPy5ECKlaE5LmGKXmoQKmCwbXbdPSQ0LfU3htQ+lBBsNiDKUlUoIjBo5ybrzz+0zRk9JkUy6AcBv1vUQoq9mhKEnmUC6A0wYObm2/lXn2rVPputwzKHww2mJJ+BVJxl/LZVmsmhSoiCO3bvauvQAxQoAVMycydOok8sX7lbUmgWvkoDfzevnjak3sBFGhovvVYwZQkQcA/kxxSOkEJTi2PH/QfKN8DygGgQHPlW3OZkobEZ/WET7EqdeV/kXOvp2w6AoN24D6TYhsU+PHN5FuzrXEUn5aqkq+rIhGTYE1Ub5L2p3calo6WQcGZB5soAs9oSgJ1s1UgrGoUQQlUsFLzvi0h99Ism/y0DArOPfA935r1CIYTDXTDW7DjalCCbuKu3W/02mlSbIPyjWHoOiTXNbcEDrSd7sL630A5rdKsFdZ7/P6XVt96tgzKG4ait/nWArs1de2ewscNERRxGv4V/4KWSQmMXxugQK4VgfNeI4WhflHIh7JEyI2SFih1xapKEgPB45tlh9314R/LoNwwJPdaBG6qaEGiNhuBOvkKtKA077G5avxuu0PPzTIoPxiVPpmS2fItKmZ1DyGFusr+WgInkUFJlAWAYNC77dku8s0yKGeMTG9CSbDMnsDaZSetCfWmb1ECpb3jXTD4TV27S8gABWoG8HONIvBV69fbk+OakFKGo0RbBBj+boOeJSzflkH5xPB0RsE69S31y1AlKPIMSaABJZnqofr2MxrfCwxQ9sHJbBs5ql4nkE3FRQNAoDQjzf3oNKb7d8gb3+IIULbPyXPW03zK1sNm8FN5DVd7hl3vWqRBHYyGRGw+03ob26AcMUId5WQJ5y506eqmETtBEd4nD0pAx705yTHp72oZlAOGqBs+fpEjRpOg17Ordh66doCSmK5xNHhzzyGrJgEKJBmHuU7zeWrW7waKPR2F/R3bEySB6p1eJ0CiXnfwODkLCjq3HAsowVxPSbXLthJFeCngfOosCc/uc+pb1U4WdX5DABTIqFV2pipaIk7AB11rVtRnxiVFgXgsJNp1Bz3PeAAo0Gm+eNK4m4Cb0W+Gp2Da5Y1ME7GxUTO5MXaFQOdi6N7ntA0KeoEdyryu054luGrWMEpZlX4eXTOSpw+SvgMk+1/haBkU9AI7lHkFEyB5thrdtdgk+rznOiIpGm9KhhQvPi2Dgl5gh0AZ+/Cgf+kWVd3ShiGZm5O+s1qMszjboKAX2AFdJ4CSaJ1xoJ1m1Df81qvd5+Cku0Nz4LqDs2VQ0OLoOSjqbOkqmxTlL8KRvdU2Q9chO0LoTcnczWcABZqWevWWgZ/8naiUh9FnaxojmBxOltgW+QegQMGwWZREGGoBP/4CZe7V2qoxUCyu59ep5MZi3JrMnm36Rq87uFkGBU3zDuhh/v1djOFAYVL0ixzbASJQHJk1wyzOkme1vFkGBS2ODigxHKmBcgrwqTqEIdAebX3SrGKZuC6ALnwMBUCB+s+bahe4tAeLdlS3klYFQNxPe3xI6dsRY4Zp7W/LoKBzyx+TonHZ+uoW/4DrQ/uCyaQv/XXOxhvdCwxQ9pd7BerpjaS32aTNQCAZm+fYHt7VtkVmAAXqPW9KVQhubQFxpc0+LsHpJE/Hj3JFaxeB3QUFvcD+mJRAKPYGGoB4igLtqsbn1J6SxU2J/F1iGRS0OPpjUkRQ+jZq7H7afDeIsY3u62yLLAmgQIapULU/o7zzqbyKpVl2on/aZOSeKY9VtkV2EBR0bvmTewXChqbaTbJ5KoQy8GSaVzUlAAVS6GmQewXiZvLK1VnScA1mmEo0MSWP5RsADwAFMuvdqg+EkzsiE/kQ30FP66opcQwU9AJ7Y1Ku2q3qtBnW5DIwTayZEklHy6CgF9gXk5IoVnElfRnWc8p4tmtKJH1aBgW9wL4UiBPFBHzQl2EF41emPFc6sBugQLOaFD6i6E+Nm6e8td6B3d6Ags4tt0zKsxcU8ate2OPxOv19uGNKHDPzAMUXk6LeRuI5ZxnYKVMi6S9AgYzGetCxFekMuZcbRWB3QUEvsGO5VzAQlJwsOg0UJ02JKGIbFLQ4OqLepfaBOHgfrd3uligCX12A5KUbQIFEk0J7QSkGr7jjykxHXjlkSkT9ZxsUdG75YlLkPhR6mZpvPZ02JaK+AApkZlKUDVsjDypJHs6bEsmiABRIzr1MQTltYWWKaeZlHRT0Ajuja3fudZ1j9n39Ht55Kh1f1kFBi6NzJiVYCBTXZ0o6AwpAgWSTol7FQqvliOO+kn0zJZKV//r6sgwKOrc8MSnJRpbLj9ENoECK3Es9csdC4qUpEcS+AApkblL2ZEpaidfX18EyKOgFds6kzLBa3t3l8qOcvAugoBfYE5OyJ1PCi3wBFGiISTGF5Gl5Y6FlOPlrGxT0AruXe43fEngbpkTBiX1QcIC2O6JTcq/tmBJO2ZczoKDF0UGTQgdDct2OKeF0+wIoUIdJeQyCxLGNhWavdxVe3jYo6AX22KR40MM7Szh5BRTboKDF0cXca7empO3iAQrU1tWwQLxVU1JRcvv6cg0UdG65aFKC8abEd0pom5KcE4ACtU2Kru7VvTLFZ0gYI4S83f77UgqgQGqTEgw1JT7lW/QFRfp2u93+++8/DRotTmyDgl5gJ3MvmRR/l8uXoaKAwoQKR0FBi6ObuRdHij+mJA8VZECoGMAJQIGUIeUVJxKXNxbKQ0U6LVSY6eACKOjcctSl9GpNSKiQQH2tq78ABeoMKZZMSVKFChtUzMvJnKCgIcUzUmbNt6yGiiGc2AcFDSkekTJtZcrgsqxDnNgHBasi3St9XWcwJc6HimGc2AflPwxMD4JKdxE4DxWZ91TMz8mcoGBq3vWo0oJk+gyeJ5g0nDgAyl8MSkdRSR5B8HxuI4WaFk5GczIrKHDz7kiYxPvatXhM3AAFJgVUuJx0TeFkVlC+MGRBhVOQSJQ4AsrhC/tLLDa3DSrMyGh0UOmPG6Ag95qPCmAxhAoNF/NxMi8oX5hzHDi5DSqWo2JWTmYGBS4FVLhChdugIPkCFY5QMS8nc4PyRUAF5AIV82IyPyhf26fiDVQ4T8XsnMwJyp+vTZHi41JyV6g4OKc/LoHyN/8v+w9UgIrNcbIAKI6TInXigYrtUbEAJouA4hApdL8rZndLxSKYLAOKpdrXQntB7YWLwyY1X6nqz9xlr3WCymZb8XZShPKJkflB+ct9LimsNnIoj8FYDZTRC79ABaiwTcXSoBykD/DGQAWo8JCKxUH52/pY/0sZlnuACs+osAAKBCo8xGJpUEAKqNgCFcuDcgABoMJ/KlYABSEFVGxSs/4Td0jKHqnYARYrgLJlUkDFfgVQQAWosAKKl6RgvgJaHRS3SfnbEqiAVgalJuWvm1Qgf4KcAsVOUAEVkC+grEcKqIA2AcqsqIAKaGOg8KSMRAVUQDsDxcTVgwpol6D8kQfFa/yDCgig9ICyL2FAARSQAioACkgBFdDKoPwBFRBA2R4pGASQJVD+gAkIoPhCCj5cyHlQVkcFnyTkJyh/QAUEUFZEBZ8RtHFQRqCCDwTaIyjdrOB/HwIoELQlBQcIgnoFUCAIoEAQQIEggAJBAAWCAAoEARQIAigQBAEUCAIoEARQIAigQBBAgSCAAkEABYIggAJBAAWCAAoEARQIAigQBFAgCKBAEECBIAigQBBAgSCAAkEABYIACgQBFAgCKBAEARQIAigQBFAgCKBAEECBIIACQQAFgiCAAkEABYIACgQBFAgCKBDko/4HkNB8hzd2rwEAAAAASUVORK5CYII="];
var VC_COFFEE = ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAVQAAABoBAMAAABccxXkAAAAMFBMVEX/2TUAAAD/0jyIXUY+JA7/0jv3zk2qnL0qEgq+s8+Peoi/sbr/0jt0TkDcwHv/0zolC/CvAAAAEHRSTlMMAP///3b///////+p//86cuXcWgAABEFJREFUeNrd3LFLG1EYAPB3BbdCYyFbIfqSuBgTaISmBRd1uKWgAWchQ0tbcOjQxxnaxQxv6dLBcA1mcQi94uLQkATE+CfERSy3uEidmoB7ubtncnd5UbkXc9/rGxyEwI/vfe+79969d2ia155snODQWmrjLxeFOP+7DtHJtJv3ooYPtbFrd1OvMZC2eQc10sNgWka5jRrJY0AteRsVlBTjzGjqFAbW1kZRoxhcW+dTYxhg63KpPYjUDI8axSDb+jA1kodJTSpD1McYaDv2UyMYbFN81B5casZLBRzUflgZ9RFk6oybCjqoOKW4qFHQVFZbEfRBNZgNIvj9fzOwEPhB1R9YCOCMekQGIBn638kAi/oMPrXNqD341IxDlaD/7QxAQBcqnIULkqBUsXKFpEhVO1mRHKmKsUWNyUHtTiPos6rB7ArJMaqscYXkGFXWuELTJ3JQU9NIkgKAsYJislC7SKgAbLUqR4VJlQAkMgPcahqGUZ2QtY0EatVcs0bItnF0/1/EVdqJq51g1UqE+qFGtg3D+Hnh+a9KlzGOU7rD+YVK6XKOfg1I7QkElRimaRrG7jA1QSkndglK6fIZLQUrrCj4EjBtHJhWM36/GaLyPWeUrnaCRjUpQH1n2FLz3NArBS81Ti0vp/+t3AiYq0kUPFWvPjtU86Cs73o9CUqfc37BzYp7P64EqM0DRj2vXuoFDzXHz0chKhahmqZ5ml0yzfPdtHbooarc/g+NOrdnnmattmRWcO2bm9rv/0Va6njGP6U4xy1jD0pN7znSbNYsFy533dSb/j+zbMvhU9/vMWl2qfzxrZu6wvrfsZXCp141T/vUT56orjKeSumqOghrfJHSlWwY1Jp2Q31V/vLDPaxKLFVtpeqS2cMqBCrR9hn1ZZ1oFy7qayeSC7Y44apboVHJd0Zt1EnF8whQbV6i/zfOUjY8quZIX1Tq+i/srQCDeC6Mj3oSnMrC2mg1Kt4H/QJ1ZldjpaaCT1cIIVpzP2tolRYp+uYkdgYkXGkwhlwVmFnVCSG61YotzRdVbGfAmIdVMvjU2qISTS9rxZZW9VGdDBhvscoEX7D8IU7TinX90D8ptTPA9wgQpAqsreb7VDJMzVkq34NVkDobfHGdLjMq8aRqf221Y4fVsxwQorYFtiwaLKxErw5RnQzwTgIFqesCG0HzOpPqF5PZsxLYXmvojrQ6kd0VoU3LtF1WPcvVB920FNkKnm9MTGpvBUu0wS7RawuJXgZJssOuWC8u8zJIM7K9Do7KMaokO7ogQ7Im2dmVp/Cps4wqQWXtynckTKaDdjEZ+p8dCs1L0P+MCvyoXVuaA8xYkfNYuEyH7SEftpmR92II3GydGb7EBD2orqthUzCla3JfuIOZAgr/cugU5O73XbkFd+nuePRF5h7YRIV+PVy59fsAPagxlflTBtbqBUQSJLv/12c3wH7M5B9rshWLiNbbjgAAAABJRU5ErkJggg==", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAVQAAABoBAMAAABccxXkAAAAMFBMVEX/1DkAAAD/0jyNaSo7Ig3/0jvzzFQqEgqlmLO7rs68rr7/0juDWF7Zv4ltSzL/0TtFgzPkAAAAEHRSTlMgAP///2b//////6z///+RvN8vIQAABO9JREFUeNrdnM9rG0cUx0eCnHqItpBTD1VmJRlsZIFW0IvxwRHszdj5Bwo+lDTQi7UwNx16CLPC5Bh2hZ2DDsEWyaH+K5wicsihJIdeZIPaYpak0HuZX9pZaVN73Mial3ewrdk1fPY77715Mzsj5OQZ+v4UL83W/kH5UDltd5bIKWl3roW6fFBmjZ2rUe9iS+zDVahFbI2V/xvVItI5VmQv6SwrstJPc/1VR72DrbOdfNQSttAKuahFG1HLeah3sZX2YR61hC21whxq0VbU8iyqtaKmsiLbRU1lRdaLOpUVWS/qVFZkv6h4raChfms1Kv6ooRbtRq2mqHb3vwosBEBUGVgc9aHtqFWFan3/Cw9gqN/Yj/qLRC3aj1oWqAD6n3tAEcExEP3PPQCUqiBcFWMWVkBQCw6yvapKqysEI6pYXIEKq1MYqjYcBCSqMC5AcoB7pk/300n/t70lqLqLTCvAx4ej0dmrZdSByDBX1V9SSunZi6vvXPdJc67R37p5tjJFfUe5/TrnAi2fbOtoLiHzqBUS3BpqPaJvkuTy7GAwKxchhHS0hu/yUXOUvjaq2RTwx7M3CbODox8y7Qwsi+qToP0pVTdvNBVEf5v1/wEnTf54HeuhtU5mUV1Cxjn/z3zV9W/kBQ1kdv9LIWqShL14kBE1aOJWFvWT8XYzh10zQ61FkjQZ/R4eZXp7judzo2JD1MMk8TzP20wuB4/CPS1atmxDrT899zZGo5G3mTyrhW9zcpB7wVwBrzDXZY0t/lH8MeY38ktdkXgfLA710VNvxM3bjHA4SF010LIp+6BQK4QIVp/z6agVhbwY1HfPNwTqaCPa601VnUxjX6SCLYXqyo+KS0f11bWFoNboc0k6+uv45xTVJ/sKNTjHE9LFbouQc4+hNVtMXZ+QoC1Q3RYJ+CUStI1kNUKt00OF+id9koZViupyJwhUWE2Yaj5h6j5gFyviUsAvBYYDrSFqeClRQ0r7eB4VZ1F5xTIhTYWkofrsKVyTgdYIdZX2DiRqn9JnGmpHywCEUQpUMYiRcUV2dAZ1PP25EFQaCdLXQxqnxdVk6nKuCBaJ6irUFfksGqrQ0wj11Aw1FLL2hyev9HE1SEfYbW8xqGtG5coqpTRmrHF/2HuSqe22lCuMGUWKKlxx5TM4QMOoCKxTSnsxs+EwHGRG0UDEv09kpaJ8dZwZzv5PWFWNSutaxGYAHPVYL6x42my6Fx3erZUUVcXbOpd9mqxEXujy0XZRs4BjDfXtXGVNOtgn3U0/ReWue7HPn6UthwAmZbCthoDOolDfT1HDvt4uA7+DJ2w8TVHFOLsvn0WiMu6uCrnrJ4D7ZpPr1Uii0vhodtLEUdnvNANIxP1MucIbVblyfVHxR7Mli1osUKMwnpkHum0SsJKuFYy1sOLeKCq9Nmk3VXhd8Opv3Q9MisBdwzWr9xGlYURp3L/9NStD1NpJLBLW4PZX2JFjNmV9zNPqjKfe0qKl6ao1Z13CmlUZ0gI7qNcWYF4GwXrH+hCGqzqAXgcjx7kHAXUX1NYF5IBw1qrcu/K1/aj34W1eMqxYlmANiBvtAG1ftD0HVGFutS0B6H9428IhbbYHdIQB0sEQQMdtIB1iAnQ0DNKBO0jHGAEdDnWcr+x1VMAHmZ2SVdVgtfCFHLqH9FUGjlOyYlLYKHxZX7th7ZeZ/AuxofJN2IIagQAAAABJRU5ErkJggg=="];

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
function shell(ctx, { section: section2 = "home", body, root = {}, inset = true, back = [], leading, bare = false } = {}) {
  const c = caps(ctx);
  const SEARCH = searchGo(c);
  const tv2 = ctx && ctx.device === "tv";
  const nodes = Array.isArray(body) ? body : [body];
  const { insets } = c;
  const top = insets.top + PILL_TOP;
  const fill3 = { top: 0, left: 0, right: 0, bottom: 0 };
  if (c.immersive || tv2 && !inset) {
    const head = tv2 ? PILL_TOP + 56 : top + PILL_H + PILL_TOP;
    const content = inset ? [{ type: "Column", key: "cineBody", positioned: fill3, children: [
      { type: "Spacer", key: "cineTop", h: snap(head) },
      { type: "Column", key: "cineContent", flex: 1, padding: { start: sp(insets.left), end: sp(insets.right), bottom: sp(insets.bottom) }, children: nodes }
    ] }] : nodes;
    const floating = bare ? [] : tv2 ? [{ ...tvNav(section2, SEARCH), positioned: { top: PILL_TOP + insets.top, left: 48 + insets.left, right: TV_RIGHT + insets.right } }] : [pill(top, insets.left + 12), refreshHolder(top, insets.right + SEARCH_RIGHT + PILL_H + 8), searchHolder(top, insets.right + SEARCH_RIGHT, SEARCH)];
    const topScrim = tv2 ? [{ type: "Image", key: "tvScrimTop", url: scrimTop(), fit: "cover", alt: "", altEn: "", h: snap(140 + insets.top), positioned: { top: 0, left: 0, right: 0, height: snap(140 + insets.top) } }] : [];
    return { type: "Scaffold", ...c.immersive ? { immersive: true } : {}, ...root, body: { type: "Stack", key: "cine", children: [...back, ...topScrim, ...content, ...floating] } };
  }
  if (tv2) {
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
    // the videoclub's Inicio has no Reload button of its own
    tile("menu-refresh", "refresh", "Recargar", "Reload", "refreshHome"),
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
  let list13 = withPic(trendingOf(data));
  let curated = list13.length > 0;
  if (!curated) list13 = withPic((data && Array.isArray(data.fresh) ? data.fresh : []).filter((c) => !want || c.kind === want));
  return list13.slice(0, MAX_HERO).map((c, i) => {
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
var tap = (key, go) => ({ ui: [{ focus: key }], go });
var heading = (key, es, en) => ({ type: "Text", key, style: "h5", bold: true, ...twin5(es, en) });
function top10(data) {
  const items = trendingOf(data);
  return items.length >= TOP_MIN ? items.slice(0, TOP_N) : [];
}
var moodTiles = () => MOODS.map(([slug2, label4, labelEn]) => ({ label: label4, labelEn, ref: `genre:${slug2}:movie` }));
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
    onTap: tap(key + "-more", { browse: { ref: row.ref, title: row.title, titleEn } }),
    item: { id: key + "-more", ref: key + "-more", title: "Ver m\xE1s", kind: "movie", poster: ART + "more-poster.png", backdrop: ART + "more-backdrop.png" }
  }] : [];
  return { type: "Column", key, gap: 8, children: [
    { type: "Text", key: key + "-title", style: "h5", bold: true, ...twin5(row.title, titleEn) },
    { type: "SingleChildScrollView", key: key + "-row", direction: "horizontal", gap: 12, children: [
      ...items.map((it, i) => ({ type: "titleCard", key: `${key}-${it.id}`, item: it, size: wide ? "large" : "medium", focusData: focus(row.items[i]), onTap: tap(`${key}-${it.id}`, { title: titleGo2(it) }) })),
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
    return { type: "Stack", key: "top-" + c.id, w: snap(numW - lap + posterW), h, onTap: focus ? tap("top-" + c.id, { title: titleGo2(c) }) : { go: { title: titleGo2(c) } }, ...focus ? { focusData: focus(c) } : {}, children: [...poster, num] };
  };
  return { type: "Column", key: "top10", gap: 8, children: [
    heading("top10Title", "Top 10 de la semana", "This week's Top 10"),
    { type: "SingleChildScrollView", key: "top10Row", direction: "horizontal", gap: 16, children: items.map(cell) }
  ] };
}
function moodsNode({ row = false, back = false } = {}) {
  const tile = (m, i) => {
    const key = "mood-" + slug(m.ref), go = { browse: { ref: m.ref, title: m.label, titleEn: m.labelEn } };
    return {
      type: "Column",
      key,
      ...row ? { w: 160 } : { fill: true },
      h: 80,
      radius: "medium",
      background: MOOD_ROLES[i % MOOD_ROLES.length],
      align: "center",
      justify: "center",
      onTap: back ? tap(key, go) : { go },
      children: [{ type: "Text", key: "moodLabel-" + slug(m.ref), style: "h5", bold: true, textAlign: "center", ...twin5(m.label, m.labelEn) }]
    };
  };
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
  if (!(data && data.noMoods)) out.push(moodsNode({ row: moodsRow, back: !!focus }));
  for (const r of rest.slice(1)) out.push(railNode(r, { focus }));
  return out;
}

// src/data/videoclub.js
var REPO = "xuper-plugin/kino-plugin-latino";
var KEY4 = "vc1";
var AT_KEY = "vc1At";
var STALE_MS = 3 * 60 * 60 * 1e3;
var MAX_HERO2 = 6;
var MAX_SHELF = 16;
var MAX_SHELVES = 12;
var MAX_COPY = 64e3;
var mem = null;
var getKino = () => globalThis.kino;
var str = (v) => typeof v === "string" && v ? v : "";
var list12 = (v) => Array.isArray(v) ? v : [];
function card(c) {
  if (!c || !str(c.id) || !str(c.ref) || !str(c.title) || !/^https:\/\//.test(str(c.poster)) || c.kind !== "movie" && c.kind !== "series") return null;
  const year2 = /^\d{4}$/.test(String(c.year)) ? String(c.year) : "";
  return { id: c.id, ref: c.ref, title: c.title, kind: c.kind, poster: c.poster, ...year2 ? { year: year2 } : {}, ...str(c.genre) ? { genre: c.genre } : {} };
}
function cleanVideoclub(d) {
  if (!d || d.v !== 1 || !Array.isArray(d.hero) || !Array.isArray(d.shelves)) return null;
  const hero2 = d.hero.map((h) => {
    const c = card(h && h.card);
    return c && { card: c, sticker: str(h.sticker), stickerEn: str(h.stickerEn) || str(h.sticker) };
  }).filter(Boolean).slice(0, MAX_HERO2);
  const shelves = d.shelves.map((s) => s && /^[A-Za-z0-9_-]{1,40}$/.test(s.id) && str(s.title) ? {
    id: s.id,
    title: s.title,
    titleEn: str(s.titleEn) || s.title,
    ...str(s.tone) ? { tone: s.tone } : {},
    ...s.numbered === true ? { numbered: true } : {},
    items: list12(s.items).map(card).filter(Boolean).slice(0, MAX_SHELF)
  } : null).filter((s) => s && s.items.length).slice(0, MAX_SHELVES);
  if (!hero2.length && !shelves.length) return null;
  return { v: 1, at: Number(d.at) || 0, hero: hero2, shelves };
}
function readVideoclub() {
  if (mem) return mem;
  try {
    const t2 = getKino().storage.get(KEY4);
    if (t2) mem = cleanVideoclub(JSON.parse(t2));
  } catch {
  }
  return mem;
}
function videoclubStale(now = Date.now()) {
  try {
    if (!readVideoclub()) return true;
    const at4 = Number(getKino().storage.get(AT_KEY)) || 0;
    return now - at4 > STALE_MS || at4 > now;
  } catch {
    return false;
  }
}
function copyOf(d) {
  const cuts = [MAX_SHELF, 12, 8, 6, 4, 2, 1].map((n) => [n, d.shelves.length]);
  for (let k = d.shelves.length - 1; k >= 0; k--) cuts.push([1, k]);
  for (const [n, k] of cuts) {
    const text6 = JSON.stringify({ ...d, shelves: d.shelves.slice(0, k).map((s) => ({ ...s, items: s.items.slice(0, n) })) });
    if (text6.length <= MAX_COPY) return text6;
  }
  return "";
}
async function ensureVideoclub(budgetMs = SNAPSHOT_TIMEOUT_MS) {
  const kino2 = getKino();
  try {
    const ms = Math.min(SNAPSHOT_TIMEOUT_MS, budgetMs);
    const run = async () => {
      const r = await kino2.fetch(snapshotUrl(REPO, "videoclub"), { timeoutMs: ms });
      return r && r.ok ? cleanVideoclub(JSON.parse(await r.text())) : null;
    };
    const o = await within(kino2, run(), ms, null);
    if (o.e) throw o.e;
    const d = o.late ? null : o.v;
    if (d && (d.shelves.length || !(readVideoclub() || d).shelves.length)) {
      mem = d;
      const text6 = copyOf(d);
      if (text6) {
        kino2.storage.set(KEY4, text6);
        kino2.storage.set(AT_KEY, String(Date.now()));
      }
    }
  } catch (e) {
    try {
      kino2.log("[latino]", "videoclub failed", e && (e.code || e.message) || "error");
    } catch {
    }
  }
  return readVideoclub();
}

// src/ui/videoclub.js
var W = 426;
var HERO_H2 = 392;
var NEON_H = 105;
var BOX_W = 104;
var BOX_H = 156;
var GAP = 9;
var SHELF_MAX = 16;
var BOXES = 118;
var TOP = 10;
var SAME = {
  "top10": "alquiladas",
  "lm-movies": "llegadas",
  "lm-series": "llegadas",
  "hs-latest": "llegadas",
  "g-accion-movie": "palomitas",
  "g-comedia-movie": "risa",
  "g-animacion-movie": "ninos",
  "g-kids-tv": "ninos",
  "g-drama-tv": "maraton",
  "g-crimen-tv": "maraton"
};
var PHONE = { fill: true, alignSelf: "center", maxWidth: { medium: 480, expanded: 480 } };
var FILL2 = { top: 0, left: 0, right: 0, bottom: 0 };
var twin6 = (es, en, k = "text") => ({ [k]: es, [k + "En"]: en });
var titleGo3 = (c) => ({ go: { title: { ref: c.ref, kind: c.kind, id: c.id, title: c.title } } });
var img2 = (key, url, alt, aspect, extra) => ({ type: "Image", key, url, fit: "cover", ...aspect ? { aspect } : {}, alt, altEn: alt, ...extra });
var pct = (v, total) => `${Math.min(100, Math.round(v / total * 1e6) / 1e4)}%`;
var at = (left, top, width, height) => ({ left: pct(left, W), top: pct(top, HERO_H2), width: pct(width, W), height: pct(height, HERO_H2) });
var cut = (s, n = 24) => s.length > n ? s.slice(0, n - 1).trimEnd() + "\u2026" : s;
function neon(c, lang) {
  const { top, right } = c.insets;
  const drop = c.immersive ? 26 : 0;
  const h = top + drop + NEON_H;
  const button = (key, icon, es, en, onPressed) => ({ type: "IconButton", key, icon, ...twin6(es, en, "labelText"), ...twin6(es, en, "tooltip"), onPressed });
  return { type: "Stack", key: "vcNeon", ...PHONE, children: [
    img2("vcNeonBox", VC_CLEAR, "", `${W}:${h}`),
    img2("vcNeonSign", VC_NEON[lang], "Latino", `${W}:${NEON_H}`, { positioned: { left: 0, top: pct(top + drop, h), width: "100%", height: pct(NEON_H, h) } }),
    ...c.immersive ? [{ type: "Row", key: "vcBar", positioned: { top, right: right + 56 }, children: [
      button("searchButton", "search", "Buscar", "Search", searchGo(c)),
      button("menuButton", "more_vert", "Men\xFA", "Menu", "nav.menu")
    ] }] : []
  ] };
}
var pressed = (key, c, aspect, positioned) => ({ type: "Stack", key, radius: "medium", onTap: titleGo3(c), positioned, children: [
  img2(key + "-i", c.poster, c.title, aspect, { radius: "medium", positioned: { top: 0, left: 0, right: 0, bottom: 0 } })
] });
var counterBox = (key, c, left, w, h) => [
  pressed(key, c, `${w}:${h}`, at(left, 310 - h, w, h)),
  img2(key + "-s", VC_SPINE, "", `${Math.round(w * 112e3 / 104) / 1e3}:${h}`, { positioned: at(left, 310 - h, w * 112 / 104, h) })
];
function sticker(k, h, en) {
  const art = VC_STICKERS[en ? h.stickerEn : h.sticker];
  if (art) return img2("vcSticker-" + k, art, en ? h.stickerEn : h.sticker, "240:86", { positioned: at(74, 0, 240, 86) });
  return {
    type: "Row",
    key: "vcSticker-" + k,
    background: "secondary",
    radius: "medium",
    padding: { x: 12, y: 8 },
    positioned: { left: pct(86, W), top: pct(14, HERO_H2) },
    children: [{ type: "Text", key: "vcStickerT-" + k, style: "h5", bold: true, ...twin6(h.sticker, h.stickerEn) }]
  };
}
function page3(hero2, i, en) {
  const h = hero2[i], c = h.card, n = hero2.length, k = c.id;
  return { type: "Stack", key: "vcSlide-" + k, fill: true, children: [
    img2("vcPage-" + k, VC_CLEAR, "", `${W}:${HERO_H2}`),
    // the two behind are only seen: each opens from its own page
    ...[["vcPrev-", hero2[(i + n - 1) % n].card, 16], ["vcNext-", hero2[(i + 1) % n].card, W - 16 - 118]].map(([key, c2, left]) => img2(key + k, c2.poster, c2.title, "118:177", { radius: "medium", positioned: at(left, 310 - 177, 118, 177) })),
    img2("vcGlow-" + k, VC_BOX_GLOW, "", "272:344", { positioned: at(77, 0, 272, 344) }),
    ...counterBox("vcBox-" + k, c, 111, 204, 306),
    ...h.sticker ? [sticker(k, h, en)] : [],
    { type: "Column", key: "vcWatchBox-" + k, crossAxisAlignment: "center", positioned: { left: 0, right: 0, bottom: 0 }, children: [
      { type: "Row", key: "vcWatch-" + k, background: "primary", radius: "full", padding: { x: 24, y: 12 }, onTap: watchAction(c), children: [
        { type: "Text", key: "vcWatchT-" + k, style: "h5", bold: true, maxLines: 1, ...c.latin === false ? twin6(`\u25B6 Ver ${cut(c.title)}`, `\u25B6 Watch ${cut(c.title)}`) : twin6(`\u25B6 Ver ${cut(c.title)} en latino`, `\u25B6 Watch ${cut(c.title)} in Latin Spanish`) }
      ] }
    ] }
  ] };
}
var counter = (hero2, en) => ({ type: "Stack", key: "vcHero", ...PHONE, children: [
  img2("vcHeroBox", VC_CLEAR, "", `${W}:${HERO_H2}`),
  img2("vcHeroWood", VC_WOOD20, "", null, { h: 64, positioned: { left: 0, right: 0, top: pct(310, HERO_H2) } }),
  { type: "PageView", key: "vcPages" + hero2.length, autoPlayMs: 6e3, positioned: FILL2, children: hero2.map((h, i) => page3(hero2, i, en)) }
] });
var dice = () => ({ type: "Stack", key: "vcDice", fill: true, onTap: "dice", children: [
  img2("vcDiceFrame", VC_FRAME, "", "394:80"),
  { type: "Column", key: "vcDiceText", positioned: { left: pct(73, 394), right: 8, top: pct(19, 80) }, children: [
    { type: "Text", key: "vcDiceT", style: "h4", bold: true, maxLines: 1, ...twin6("\xBFNo sabes qu\xE9 ver?", "Not sure what to watch?") },
    { type: "Text", key: "vcDiceS", style: "p", color: "muted", maxLines: 1, ...twin6("Que el del videoclub te escoja una", "Let the video store guy pick one") }
  ] }
] });
var pinRow = () => ({ type: "Row", key: "home-pin", background: "surface", radius: "large", padding: { top: 8, bottom: 8, start: 12, end: 4 }, gap: 8, crossAxisAlignment: "center", children: [
  { type: "Image", key: "home-pin-av", url: LOGO, aspect: LOGO_ASPECT, fit: "contain", h: 32, radius: "medium", alt: "", altEn: "" },
  { type: "Text", key: "home-pin-h", style: "p", bold: true, flex: 1, maxLines: 2, ...twin6("Ponla en tu pantalla de inicio", "Put it on your home screen") },
  { type: "TextButton", key: "home-pin-yes", ...twin6("Agregar", "Add", "labelText"), onPressed: { event: "pinYes" } },
  { type: "IconButton", key: "home-pin-no", icon: "close", ...twin6("Ahora no", "Not now", "labelText"), onPressed: { event: "pinNo" } }
] });
function strip(c, key, items, numbered) {
  const top = numbered ? 8 : 4;
  const start = 16 + c.insets.left, total = start + items.length * (BOX_W + GAP) - GAP + 16 + c.insets.right;
  const nodes = items.flatMap((it, i) => {
    const x = start + i * (BOX_W + GAP), id12 = `${key}-${it.id}`;
    const place = (dx, y, width, height) => ({ top: y, height, left: pct(x + dx, total), width: pct(width, total) });
    return [
      pressed(id12, it, `${BOX_W}:${BOX_H}`, place(0, top, BOX_W, BOX_H)),
      img2(id12 + "-s", VC_SPINE, "", `112:${BOX_H}`, { positioned: place(0, top, 112, BOX_H) }),
      ...numbered && VC_NUMBERS[i] ? [img2(id12 + "-n", VC_NUMBERS[i], String(i + 1), "1:1", { positioned: place(BOX_W + 6 - 32, 0, 32, 32) })] : []
    ];
  });
  const parts2 = Math.ceil(total / 800);
  return { type: "SingleChildScrollView", key: key + "-row", direction: "horizontal", children: [{ type: "Stack", key: key + "-strip", children: [
    { type: "Row", key: key + "-size", gap: 0, ...numbered ? { padding: { top: 4 } } : {}, children: Array.from({ length: parts2 }, (_, i) => img2(`${key}-box${i}`, VC_CLEAR, "", `${total}:${160 * parts2}`, { h: 160 })) },
    ...nodes
  ] }] };
}
function shelf(c, s, lang) {
  const art = VC_SIGNS[s.id];
  const sign = art ? img2("vcSign-" + s.id, art[lang], lang ? s.titleEn : s.title, null, { w: 320, h: 48, fit: "contain", alignSelf: "start" }) : { type: "Text", key: "vcSign-" + s.id, style: "h4", bold: true, padding: { top: 8, bottom: 8, start: sp(16 + c.insets.left), end: 16 }, ...twin6(s.title, s.titleEn) };
  return { type: "Column", key: "vcShelf-" + s.id, crossAxisAlignment: "stretch", children: [
    sign,
    // a shelf made of one of the home's rows opens the whole row
    ...s.ref ? [{ type: "TextButton", key: "vcMore-" + s.id, alignSelf: "end", ...twin6("Ver m\xE1s", "See more", "labelText"), onPressed: { go: { browse: { ref: s.ref, title: s.title, titleEn: s.titleEn } } } }] : [],
    strip(c, "vc-" + s.id, s.items, s.numbered),
    img2("vcWood-" + s.id, VC_WOOD16, "", null, { h: 32 })
  ] };
}
function shelvesOf(vc, data, { max = SHELF_MAX, boxes = BOXES } = {}) {
  const rows3 = data ? data.rows : [];
  const have = new Set(vc.shelves.map((s) => s.id));
  const own = (r) => ({ id: r.id, title: r.title, titleEn: r.titleEn || r.title, ...r.ref ? { ref: r.ref } : {}, items: r.items.filter((x) => x.poster && !x.adult) });
  const seen = rows3.filter((r) => r.id === "seen").map(own);
  const left = rows3.filter((r) => r.id !== "seen" && !have.has(r.id) && !have.has(SAME[r.id])).map(own);
  const all = [...seen, ...vc.shelves, ...left].filter((s) => s.items.length);
  const per = Math.min(max, Math.floor(boxes / all.length));
  const tops = all.filter((s) => s.numbered);
  const rest = Math.floor((boxes - tops.reduce((n, s) => n + Math.min(TOP, s.items.length), 0)) / Math.max(1, all.length - tops.length));
  return all.map((s) => ({ ...s, items: s.items.slice(0, s.numbered ? Math.max(per, TOP) : Math.min(per, rest)) }));
}
function videoclubBody(ctx, vc, data, { pin = false, tail = [], blank } = {}) {
  const c = caps(ctx);
  const lang = ctx && ctx.lang === "en" ? 1 : 0;
  const padded = (key, children) => ({
    type: "Column",
    key,
    gap: 16,
    crossAxisAlignment: "stretch",
    padding: { top: 16, bottom: 16, start: sp(16 + c.insets.left), end: sp(16 + c.insets.right) },
    children
  });
  const wide = c.immersive && ctx.size && ctx.size.widthClass !== "compact";
  const centred = ({ alignSelf, ...node }) => wide ? { type: "Column", key: node.key + "Row", fill: true, children: [{ alignSelf, ...node }] } : node;
  return [
    img2("vcWall", VC_WALL, "", "426:952", { positioned: FILL2 }),
    img2("vcRed", VC_GLOW, "", "426:420", { positioned: { top: 0, left: 0, right: 0 } }),
    // a list: Kino draws only what shows. It loads four pictures at a time, first come first served: with every shelf drawn at once
    // the counter waited behind a hundred posters.
    { type: "ListView", key: "home-scroll", positioned: FILL2, gap: 4, items: [
      centred(neon(c, lang)),
      ...blank ? blank({ centred, padded, dice }) : [
        centred(counter(vc.hero, lang === 1)),
        ...pin || tail.length ? [padded("vcNotes", [...pin ? [pinRow()] : [], ...tail])] : [],
        padded("vcDiceBox", [dice()]),
        ...shelvesOf(vc, data).map((s) => shelf(c, s, lang)),
        ...data ? [padded("homeRows", [moodsNode()])] : []
      ],
      { type: "Spacer", key: "homeEnd", h: snap(c.insets.bottom + 16) }
    ] }
  ];
}

// src/ui/artTv.js
var TV_WALL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAA8AAAAIcAQMAAAADk1U4AAAABlBMVEUdDwsXCgiiI20XAAAAAnRSTlP//8i138cAAAD/SURBVHja7c2xDQAwCASxF9l/Zyo2QKHxVdc5md7fqxwFBoPBYDAYDAaDwWAwGAwGg8FgMBgMBoPBYDAYDAaDwWAwGAwGg8FgMBgMBoPBYDAYDAaDwWAwGAwGg8FgMBgMBoPBYDAYDAaDwWAwGAwGg8FgMBgMBoPBYDAYDAaDwWAwGAwGg8FgMBgMBoPBYDAYDAaDwWAwGAwGg8FgMBgMBoPBYDAYDAaDwWAwGAwGg8FgMBgMBoPBYDAYDAaDwWAwGAwGg8FgMBgMBoPBYDAYDAaDwWAwGAwGg8FgMBgMBoPBYDAYDAaDwWAwGAwGg8FgMBgMBoPBYDAYDAaDwfs1X34EW6yvFJ4AAAAASUVORK5CYII=";
var TV_LAMPS = "data:image/png;base64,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";
var TV_NEON = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAeAAAADACAMAAADr0UAlAAAAkFBMVEX/DAcAAAD/Jx3/OC7/SD7/sKv/HBH/fHX/2tb/LiT/OzD/NSr/bWT/Oi//iYH/lY7/xsH/PDL/MSb/Ewv/IRf/c2v/Niv/S0L/o53/MSb/gHj/n5n/XFL/PjT/S0L/dG3/X1b/PTL/ZFv/Nyz/SD7/c2v/6eb/saz/LyT/nZb/Rz3/Niz/Cgb/KyD/Y1r/savc/mKaAAAAMHRSTlMGAHOisN9DvvqR3MPk1tTn882fKl3Vtr7wqObQyt+3yr7Vt63WpP/ntdni0BaCsvGpHd6iAAAYA0lEQVR42u2dC3+iOBDAraw24gNEZdXWbV16lYqe3//b3S8JCQEyIUBA9Ji9R7elgPlnHpk8ZvAiyuBe0oV30H/FR5LBS0fattt0HxfxoPuq0xM2ArjHZwhyx/rEoOdbk3THjcCgx/vc1n7Q831uzIOe73NTHvR4nxty37ZPDrlv1ydn3DfqkzPuW/TJEfft+eSM+8Z8csR9Uz454r4hnxxx34xPjrhvxCdH3DfhkyPuG/DJCfft9+SE++Z7csR94z054b7tnpxw33RPjrhvuCcn3LfbkxPum+3JCT9lQ1yEry5Z+Z8RfgqeKWyc40Up/xfCDw5WIFpVnpzwA2vsxZg8M+FHA3sxCfYhET8r4Evz0gPWbPpE2Uxp7aVNeS7CjasWuaLLegsgvjwJ4bYsp06DJUHxXfF2Xp/bAly9qZKvuUHnZC/dlMx7Pw7htk1nkogQlLshWZH/SKQW6C5odcOAL52WGN+qQB7aTzcKuONsY3wrLTFgugUD3knCT4IXs1pVkgcNyJoC3EmsFdE2A7klzs0A7pCTXZmWRxtgNQFYpUr59lo1prbNyIMRbgBwhfZ+ELZNEW4Us3HAFVvcnGFeNS8Pxdgs4Dr61HXVbR5x9wHXbfMaAVVd1R2vxl3A3GnARlSqfdUdC7Iaj8u+bNfHT+YAG2p2PZh1zTGFqZSSrx2/+apzjE0BNqZWlzxkY75zHFtjTalgtqXvf1/GZgAbjngugjIbgzuuJveKxboNeNUdqUzWCGQOesXzpm0jNgFYF6+xNqsWRN2PcUX17ihg7WbuFNl1Sgx55NqguwG4gG+bilFNadcyabFHNoq4PmA13zZt39gUXBBxY5CbI1wbsJKvtDUbarKyZPGftAxjuQ/jVUOIjQIG21ylHq2hVWgrh5tlLB8ht6vIdwWsw7fQBNZIXdQmy+leBREQtxk+gIybJWyMr8IANmaP18XC6E6YaCJmb20YtnHCdQCrHHC6hYdMS1KUyyE2Fz9l+MZ0LSoxY+lbthIttk24Pt+MARQaT6+JxkajYwne62Ti/Xpz0TcW5L5ZGHGRK4ZR1wZulrAhwCq+VEW4ghDEOiH12Ny4VhYkM+s8mUz+db8FQSNLfMmShOlwbUWzI2NTiLsFWGhq0obM/DErmLSeXAWq55CLI2QCGT899hqTycR7Q99pcV8zhMtCVs1Rael3e4Tr8r2+fcsE/TM01myw4g6H2RA5BZqqrzeSvJ6EMB47m5YSiO8KWMH3OpICdmNr2SDd/Pgny5i6X2kPdK1JDrDJ/lgM2ZgOmwY8TgOeuFLAI4WRrpOPyg1/hAFQPAbiiCnfVyR9wbdspNUk5EYJVwSsqcCTf4D2Y/phVGfzuku5ekTIYOgfxjgOn73Tt9zEeBDgZkg3R9gw4JQCX68TuYKg12s1FdYc/CTJC8/zaGi3s/7FQyGXqXHsgP/KO+A3+jspJLyO7UhbiNsErGugLSjGmkBjpXoj2zzeXYDldRSPc0eThDD++eIbAPyaSXgUSn3SzRA2CjjFgwyQgBjL0ge8LidJeDwhdP0/ixNK+VZGmFzxAwD+fvViFR6WfAGjiA0QrgRYW4EtIMYSg1SzcJPhj7cLPn9clFFMjxGml4xADeaASyOm6kw+GdPrNf0s4/iH6xYJmwScV2AoRk2PQozgFQY/BB63ymnXSoMtFnzBgP96zEZXhVxN3dWEzatwLQWeWAtAPXC+N9Vo1cmSzFQ2ewENf9xgJxD2vAAy0a7l8ZklMQfWAuR2CVdXYGKh5QqCfuUAE7u1XmvAHSqF2155dDfyRcKet/sAoui3nTeREG5InfUJtwD4oqvAsAt2gzxgNdQCrGJKMna/8q71QwB7nO/OB97wLwdMR81Fz17XpK4g3KwXrqDAgoX+BcRYMeBhKecqSz0O8T+pb8d85eDQxvfDXQqwVIXRYrfzJsKICshmV9Bt+Fo9wi0AvuiGWJ4FGMC3wNMEzLlKkspSYXzf5QmW5dT3dzuPyS70/YUkFFsEAQU8AR4zvGY7XDHk4i7REOFygC+6CowtNJDm+LDiMYj2sOeazytPJABivQx9fyOPsaZTrMKM8A5fOc0RRgs/2InBGPQ4WL9BstLLSxE2rMLlAa8TCw04QtfXApxxrHoSq+XUkT55u5xO/ZAR3lHA080thff0Tu24Bz7kKu1yEhueopvuihnKOcRtqbD+VqSchZ5YARhjFQPOThiwKYOMAHynN+mTnSVR4XAXS0iunS6/tnzFjvOOLyGhmJd/cFH/gvw0aIEm/Be0CTcMWFeBsYX+RFCM5alT+dLpIDxhYAUB/jfY7SzyD294L74qVsqlPMaaHSORcBiGmO90efz6OhwOh6+v43E5TZtxpus74TsTeZ/LEMtH94pfGeZXqpkj3AhgrMBAjLUoApxay0oa2CJTBn5a8Ld2gdj0zOhGgAs+HOcx4ViIAkfL45ECPh6XRMdTfnoXhEEsYbBLk8c/j39mMauenXRO91M6t0V/g4iXXcgpJdwWYNBCZ0IsCvgHiLESwEOd2b4E7TQRkTM3uRgv5jvfywGf7eMyogQFvlHM93A48h+TbkNuGYT5XhVLutdhYp5scCXAzfbSGHMasXHClQErLbRnBScgxlIAzuDFTeL7/u/NyHVRAg0h5LruabFhpNMaOT9u5THW+XAgCLESsx4TLefH4+FwPhwO9lf8U+6lw1Dar0IB7eIWvxdyF0GQRzwR5i19//diJHwQhNzR5lfAEGcJdxnwZOJZQJbo5AceMFWTTidjvL6fmxHK2AP3tPjNNeJDdWnaTxByLpDvCgniMJQOA9CCPW66Sd8AvWUJM7qko/K+kLnf6A9BnF9tChC+A+CxzAUDU0kO0+BrKsmXnQ0ik7m/f1wdWozy9EeXL3rH+gikQzbcRwP5sFidF/kfu5882Z2EVfiT+B83RedzX2PEacItqHBlCz2xggUC+n9Kg/PjCa69v0/aChkjO+le7VJC8jf8Hdt8H0p4RlEUZbU3T5jnQwPf3xR1VIxYSbhrgD0rcAAQDPBVxbck3hiZq3v1iQB2gDtRr+5DCc/Ncbn8ukF3prnQFN4PjfdCC5HwWEm4dcDpiVzmgqEYyw+8iRww5xsE/k8pvBTZRvt3HMw3ugF3IoCxi5UDPhyPMwSDolkSjw7wsHV29F5rZAmTbEZV2CxgZqHhGMuSA+Yr4axAq89nkEVR5Gjb8000jaJI/pBFHGWDGn4+qJDdWCIsVt9P7Y8ysqysCrcLuJwL/gBjLOlkemoyaIHK8kWzZRRtte059qLRDIExFB0cATbovFUHAz7Nh9BxeZmuqk24ZcBjmQv2geU6GwHwVWaed4E/+i4t6CtazrXb8kYAO7Azp4Nf+f1u28IRWMjTLptSXfUtMdJdBLxO0lgeRIn0by+Xl7+K4dWpPN9vN5rPS7hgAngLwGdZDcCEF3UjJ8684EzIezlXg1ergSpc3UYbBqx0we5UBrg23+/tPIr2SNueY76Awjsc8AZVeRMSpIUh8eLLsqEEMdLGVdg8YM8KfiPo04uAJYsxnEqt6kSlXfAZAfCZAu+rAXZZRrPEuFyiwu0DLoqx1ikXDHR/BwJMho2V4iuKZQ4FxaALlvNDXxxwta5GnDjlW6GHqFT4XoDlo2AHirFonkM25wIugtNo1HkUfZV0wQ6k3TFffYsgy5JNp9Mvt0JP/UtUuLuAqQv2IE+Klr4fSgDH69CB5CBbbTE7n2dbEHBJFwykObYJYLca4BsDXCmYSALpLgNWxVj+Tg6YOGBwtgA5eML2fAbGoFgntdsTLZUxFgP8hSoCjurEaKesjZY64XsATrng4B2MsWSAmQMGRxW3s23bNkYsz//v50Qp53PbPgDLdQ4H244EmUExVhQr8Ew1/bM/z1zQAdAbgBbedc7nvQtumtGx0c0DLoqxFmCMJQHMDbQDqa8dywEMfWOx7RmwXMe2j/QSQi+K9mCAHQOGYyy0x7bkDDDakxtEkAJTW3Q4A+nOOI426oTrAZa7YCjGmvLdQbnlzLACb23bxspp2wdgMc48ASy/4mbb84jBI4S3SsCqUZc7o97C+YZtANg/MF9qjLbQrNJDAD6BQ8RkRlxXgW+xbcWIt4pxD70GcNKEL196A840bBPAoBGdUXdx3kNJUyJQZz0wYwS4gIX5KMs0YHBvEImxwixgrsDQL53tRD9deNxDqMztGzBOnhNy4TSk/OQhFNpzwGfIxM4YIUeRRYE8uHvGxmgOBwvfP9l8dAcBW9Bw9hQvKhcBT7gCQ7kRge9ZiYVcI4+xzrQL4ByxKoRiMVYEj7qSeGALJk3BmB45LBKY24cbANh6AMBAjLUXNXiS3VAEzc5xBxsBDhbjiy3vHIixCF+21Ap2kW4ShQH+wsVsaTxwU2RRgEGYyyP5+dF+UMAFMZYAOFmZRiw0MDvnCIMb2ykKfeeOwrVyvlN4Kolr8A0IoG3CCCN2waQpaOC39jyJFroGeFAMWCPGSgNOlqZBFhqdRcCF2af5Fhi6JHypBsPOPLb1oArO1eOxuSrRPbOjRwWcDqJdKIkn3blHtmIDWn9L+nwUnYuyT4BpJK41FAFv4PE0BTxDimic8FHFWIAhcYUPM7ehIMvrOGAPXq4DAw59aEegmH7aq7NPYHDsih44hKcCyRBHlQehwRpV4S3oDEBDcisGjBZ3i6L1AQMpZbRPdu5lAUMuWDRqUJu6Qv5Crni3KKvBDjhnEQMGHpW8DaCANGk6vxW54GgOjAg+HgEwsFzni23ezG7CxBZanr12xQQyELmIgB3Yhqc0+KZQP0UUvLULXoYs/gM9uCPEWEC8jz7vB3igA1g1lUT37oVsD2ayqVJx6oIAGPB6SYwFBcdIN8baFwF2itwFS5oC9xc1GDAiwd1SlfqA/8g17Xaku29zu2x3wGkoQg5ZYRTj7L5iDpeOkzVjrKK5JiaOMmmKCgDPoRjr9AiAoZTUkW7d9MMgvWUeW+gpFERzFbah+ZcNARzCc7juMQu4MMh1ilxwBJ0SoQCMB9E8zzGDjnnUWbMzuBfgq2rn9/44X7I9tgHbg8v35cOASWIhsqHpucQFQ8HxzaaXJC54W5BnUsw1MXEVSVNYg20+cb0FZws7DtiDTtdB5y9yRALfnp9szQ9AwC6bfIEmktgKCl+xTo4ErynAwDj9YM/nyhircL3AJlIt93FsPtUATUYEcIx1f8AsiIZmhQ5fX8tlJB7BEBLIAQwYnRlhcIGFE/G9JtFNCZisRyfXAUGCfZhjwnNgCCMEYfB6AdWa+Rv5MEc4kU3zWFdxA9qqaxpsBcDpOtvz+fyFlZiqMTt9IT4NAQD87ZzJBDnMF+1pbO7D7bo9JCpMOsIGmssjF86/ZntFjKUaJ29ZxgXIZOOlAmQyGTBHSgt9X8BjfnxSUHZp85sKsDs74/Mz4P18eHQ9pds9wc0mB5uEWdP3BQUMTQW6+4M9c1zkKvMgiuUAfFsE/GnwcSBnaHdx3kK3CnhQbKLhGAte4fRBlolD3QJtz2dHsYLVjRLbuwHBHecb54bw7mQVYK6IN+VcEwiYn+4APgFtZ+fZFrRGC8vTsdB3BlxyPbD7hx5oUmOVahHgZJRJARftWdgXTmoAMdY7CwfeK30aXQVuFfAqB7jkgvETjbeqAj7x6Am2AgkiLcDIQXBCTJUSTXatTKusmifHtF6NW+hKgKUqTAF/liQ1irdqVdxI4MR8sQoXAcY7ZzQAu3tVRkWxXuDEhwfTKhubRnkF7iLgsjFWfOxUtZ0edIpKG/A71a+C625Fs1ZQNOfQRB1+RgUb7X7mj2FpdQO4FmCoUIMyxiIDpWqb+egyoPjYoyIz7059HX+/dRUZFbqvDCnfpVJ/JefsNHLMTk3Aq4wGlzS1Lj0A0q+4sRC9s6MHw9AvUpvTVMcdoD2onyyjsgAPHKdn5AWlN/fTHIdCgR8W8Mknp8YGftHWfhdBShnyo0jd4hir2B1AMdYmCaHgE7YC/i4/VRwwrMCrFs7JKgK8xoBfSyoiroRikXy02jO6MxAwOxo2LDi+hRTlIC5S+SgXOsKNrleADxwf+bQYQDwBWspIn35JTrpr+yA05ZoOBnhR1ofiChjk3GWl/qEZADg53XkXFjhh9BtbUPiQwoIYa8qPwANM/ILxpUdk/XZL8fUmDZ1G+lIX8CpVUbZsjPWJT2ilh8IpvDDaA/vOTuLp3aHaRrvJAUeqngDEWCd20DQULqAPtqKQfh59N4x+UmUOxuO2zkFT1WyAnHDZGCvmS87cdWC+x6Mc8MhnFVJIoypVeOTzg6AVMTvggrEDJ4eBhwFwBpgr1FWjhDV1GH3wE6PvfJywBuCyMdbI8jgfMMvpbpbLpRzJT6ZRf5SzGrzgisJdgzEWn8AGJrxHmcqIu8D/o2HP0OhX8XHRdwAM2OiyMdabWEsQWCtwe4cnaH6yjQo3KXrdJaeE7sAzQqEY61cQsO7hAqttUsuBPa1TN9HpM5DzvceJ7xoq/FbSBb+mDle2gjeUTwCozjR5yzTqTnIH7g3S5/wCbX8C9t0ki8gCoHC9sG1SOAt84aq0928AHOhvTIErA5arcMkYy032GcYt8id9TjRy2In9IwCweAN6h5EEgDt6zSzGtgJfcqC86wCOc8TX6wO1a9G/Xn5bu4cP838/AWf5f5BKHsUlOdorq6OuqhMH0jhfaeVLjOSq4ghFZYQmsYJfC16navTOSp1ICuvka2Bwtfk4sdIXuH7HaPEZCEftc/WyAv/T4fkTUiIDfFlxO4bHi2woK64kBRtwNY5TphrHB6254gElV+4FuFiF6QY0ypjXCMoKLRkkaxJWJimpYmPxxZesSFH8fcuDapzQC4VKOOzSzK5zz8rXuQl4KST+pKQoUqomFv9smc+S1NJkjgcqqONl8LauwCUBJ4R5RQryKay04G+kGjx9IunES34jW4cK/2i3wz/geyOSO1wz1bT4TTzP8yZAuRtvl/RBK71Ymzxpl9poky9iRj6KsKNdVvEsXRCLl8Ty4LJnJmsX1igvu5ISXmvXlMyW+stWs5OWC0x/O32Hq+wOaTpx2eEU43S5Of4f6NcLqhCWK2onLVxotL5snfrBK5mRForTQQ0CF1yGyshq14IEAEj7UomyplC14lTh0fJlKa/S0qP3rB9cpMLjbNFcrWq7w1xBWVqDtbBg7xWu9V54qazzpZ6dfb7yGfmKz5IHXTOWRI7XcI13UyXeM4ThmteqouhA82XquOcaXPJIrcrsV20ZVvgwivfJ130D+TaqwKUAZ84VLlXdfF2yW6huonWxHLTu8/Q/jebHH2vybQVwMeHxuqZokR3q3wG4dqjfm9ZDk58o+9O78S0JeCW85/qBhIBeD+P/MRpr+qdxGY8b5FsJsILwKvWy617K0S3gexfASsI95Fp4DfA1ALiIsIL0mHzE9dN1g3EVuHm8Wb7tAVYTBhHrSGVNoN0E/68t5WMdE/wo8R/SjQXs4Gdvgq8RwDnCtRBrgta7Q67Nx2vW3hXUctykNKK/VQG3QLhNUWl+01wBuqb4VgVcYKQfj/F9RYNvMwqsC7hH3DTehhQYBqxFuGdcia5BvjUAaxLuGZeFa9A+1wOcIwwi7lmXgWtSfwv5KgFXIMxA4z/Jp8R/WT0FMvFv5DtpoGquDfCtCThPWBuxGn+RrpMOQf4kpkFmL1bp9m5TD8dVP/2lVb4FgBsinNf3IqNW7b7jlOdYgQzJv6tW5GKUb33AEsKXVS8m8dbhawCwjHCPuCN4Nfi+aNzl0jNuDG89voYAywn3jGvDrYvXGGCIcM+4Ht7afI0BViDuId8Prw7fF+2bXXrG5tgawWsYsJJwz7kMW0N4TQPWQZzGHUOv1wnYryS/2aGOdCkL1iReLb4vJe95MScFtC7FjZXpQqv4W8K3k79eMlQuyRcXHYrx/U3IoE2+L6VvezEtMY/kP6tLW9Lek4zTbQ5wE4z/NzIYPATgnnEXAL80CrhHfF/tbQFwj/iedLX5vtR/Uk+vbbYtA+4Jd5nvi7En9ihbxHsPwD3idsiW5Pti/NE92xb43hPw/5vzoB15uT/gwYVzlsEeyP6S9IsBa6vMpYPsdcJvsC8HA/BBaRSK70G/BX+UQZvy0gXActzCXzgS3hFSX+R+Of+11GwIV6ZuneGY+4XM81MaKSJMfZL7yEsHAffSA+6lCb494Cfn+zLsW6yXXh5XgV/+AwRbw8Dqq47hAAAAAElFTkSuQmCC";
var TV_NEON_LINE = ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAApQAAACEBAMAAADcqKa9AAAAGFBMVEX/3aUAAAD/2KD/2aD/2qH/2KD/2aD/26DvQEpDAAAACHRSTlMSANh+Tqn9L5ZXT1MAAAVYSURBVHja7dnPb+I4FAdwCFPNNSaJuNKFute2h5wXNOJcOpL3buDdYTT//8r2848E4tJoDrvS952YUJznT/zjOTMRiD8UxQTxhwKUoAQlKBGgBOX/MiRthGhpbyojZT4L0RCRXrtiyXx2X4ryjWg95SKqlkT2Tyo68CWpz+FfioieprkqTNHRfVhIIlpN3UdtL13MTV/Np51JxSY1N9foFDPptFZukysFPaff7Uz+O9eeEDPJDbokV9PwVyff1hvRakRdOVHmHmyYUBKnk1DaDi75dqb/hzxlt0O9KKVP3VLS+zClazKl3IZf+KjMFRYSbYbSDAE6TWOSy/BoNauau+sxlDt6FKV0zXQo3aVI6brM97vQHZSnzH3r0JRr95ih1OcupeXwHgllfMzDlPYp8GNIkzRjYxNHyShKMxtqbjBQHs2E2fNn4ae6fpnx1VLR6Txb5Sg3lyxlQ5JTX0hdbt3PIuVjZJhJVqh8KgXpvx/Iz1j33Xq69V83NExZSlpPVJqk9o9W8+SrSb98+xhD2dAhJBkpDdayS7kzixHPnTqsN8OUVZbyQh+cuvFr+qMyoRSqT2mTUGFq9hPZZigrM8QbCpOw9pQN/cUN5vPOUZoROedWEkpRuMQjpd2aCpdvE2+XGZXrzH1b2vJNzah8c59vUpZ++AZKa1uExMI4P/IE1cOUZuAI32JKeaGf/Pua6GUcpVknLzxAUsrGo/lly84zvpr0Y3itDAP3Vkg94zYWcSNI10q7QBqGB7+oVtFqY9bOQ3+cL5n0Z5+SQicK+3x5yVC02fpWWvohT36t1KMsJ6bBlp97SlldU27C6L/EZO+lVJ1ps5Anv0BbSgd3i5JClVMFe/Nd06Nc+CW11b+GKV3iylPGQkDqCe+9ZoHIjoJhyh29Kj29Z1R+kbKz5rj+Jwvb0ZcNbgdfD1P6H+Yptzyya3movkC58mXEyffeJnQaRVnQkod2h3LuKf1U7k7w9RBl2MBmlOL1KOf07O9m/HgjvbVWhqKpN8F7lDO/whW0r4bXSpd4Shl7seNlzliOGZYT0dAqrueRkgdepFRu2zk6icM1pbKbY6wFVKdc6U5wWzn6elV76FuU78rPwbDtSLftPHcPT+t0DD4OUM7dtuMeq6Ifks1c1bqMR7nXMZSmolpeUZbSpXNVDC25prguhgxdkdQCuXzaeKD6hHJf+BvkiqEqjN08Zb8Y4v5w5W5vVL+L3ii4m9IUD/s+ZfnGWJGyIP3iC+OFpKdpv0Tf0eq74k7YCU6bzLExpM4TfDpEWfuFolOi/+62XgTYPKUp0b+rOHX8c2rjWarSL99GjkqzZGx6lHHTaJLRkxzX2uTg6I99BcVtWyWHzJvHRj01IyS2e7g6OO5jib7vUvLB8WprOYQh+tnBMdR+tZvhttLkqVER0ci1UuxCn1NK/dqj7LxEqG5QLmTszievM2yJH2b17dcZgfLChIHyxuuM9l7K7uuMDa8T9tHyilSlTX2RsggPOH3J9i76lJ1XWw+S/yRS2mtncc9LNrd7udSHXrIFSr8ORsryg/Q/YhSlSfLpHLvrZrg7vbV2XTDdfDqPo0Tg/8HxHxKgRIASlKAEJQKUoAQlApSgBCUoEaAEJSgRoAQlKEGJACUoQYkAJShBCUoEKEEJSgQoQQlKUCJACUpQIkAJSlCCEgFKUIISAUpQghKUCFCCEpSgRIASlKBEgBKUoAQlApSgBCUClKAEJSgRoAQlKBGgBCUoQYkAJShBiQAlKEEJSgQoQQlKBChBCUpQIkAJSlAiQAlKUIISAUpQghIBSlCCEpQIUIISlKBEgPI/Ff8CQXJQUIfaYAsAAAAASUVORK5CYII=", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAApQAAACEBAMAAADcqKa9AAAAGFBMVEX/3KEAAAD/2aD/2aD/2qH/2aD/2KD/2J/Dta8EAAAACHRSTlMfAMp9Tf2q4m3D394AAAUDSURBVHja7dlNj5tIEAZggyNzpW3E2dYE7XU8EtrrEMmaO6bgOlaEcrW0w+7fXzX9Vd0Yj5fksJHeusSxcdP10B/VnpVA/KKIV4hfFKAEJShBiQAlKH/LKKgSoqSLrIx6+VqInIi6r6pYkq/VhyJ9IfoaeaVUVhCNFybyMjqrN/+g7l19Lt+uq7Chm8Faz+T934NvJdQKsdO30PGlMK0LkRYd71smL8/M5emfup9CbOkq8z3aRJ+DVBbHqpetakNGSbQPBWL3rul+b/wY5fhmV1lKmdMDlKx1Salb4JRdFVKWRNTo1zu6Q/kmm3m/SUl15KeynPJEB/tEPUp1C5dLOrh3bfdvUG7Glx+OkqoHKHnrI6XM2Kek/S1K06H4DmU2Nt5GNylV8y6V5ZQxXdV9OWWTftO3yO1jz6l7XvsaW6qj9ZP5+Grya1ffdIYJHb4MptvNvX7w1jNq01Jd7r6VyEwDypfXbCA9w/s7lDF1rxtS/fApm7SgQ5jKUsp87GETUMoBf/VzOcmRVhowTdkwi6tes+gix9hRU4r+IUreumTIlYJH2UW7ycDRKHLgzVOO7fZq+QgoxclQNj97Bl/Je241A6MUSTgsxq0p9nLZsvluKLMxpdLMykcpeeuyS7sp5T90mVLqLouY7mw7Yxd0QrOUdfSzlGlRR4metpzSDgvSM6OQ/+ReLjuzADHK3bhY6A4mdFjr0eIauhm8dW9Umm8l9ETNhDIdtEDflgEl2wgLuYdt1X8CyqxQL3kqSymlX6kfLafcTSkrA8V3cNMBR3keKa922zmLm5SJlzpvXa2VHyHlvqjXIaWZJTu63qEc5Ef5LUq7G/FUFlOe6NjrXnwyKieUYj2QWTxnKXldefSm5mWW0m6snPJwou8BZTboEueNjgspTV3JUllMKR93KyaU23CxujHBxw60dye4rVYma2VIySc4q8XcWnnI6W//9mlJZzWmilaUs2tlOkwnuDuLHCepLKbM6S/TX3/b+fBz6dXGEIBszMbptp2abzv73tb6wTf9Cc5bl5T1q5hQpkPnU+bmKKDGYD237RRq2/mw/XSJvukKmKeymDKj2oxsXgzpeutuMZRXevLwYmhQxVCl89/Y085/KoYsFqOUJXlQou/FI5S8GJIj3xxJcrmR6eHPUllMKZ/1JaRMX+zJrbErfPe88Ze7bRtNRuVYor+5Ej0bwoZmzo2u9VnK2Kd0x+5PKBOqZYle6WLteaMvVSX6MUxlMaXoyZ0Y2MGRHZ2v7mjn7XJbd52j3Lhjnx5Ke7+hOwfHNppQmm/JprLBo1SA5tmWnx4czRHCnmvlg9IznKeynPJknwan1MsxE2C/CXDKfUA59rWu2FA6P0DJW5+lFH1Y1j5G6XU9cV+SlLmaQNvJbzVLKBPbc/4j23uYC/+lygylH0RPQV05/lxlKoxxKKkn9Rkla32eMl5Imf6wCY2d3rvlQ59xeSrLKRH4Ozj+IAFKBChBCUpQIkAJSlAiQAlKUIISAUpQghIBSlCCEpQIUIISlAhQghKUoESAEpSgRIASlKAEJQKUoAQlApSgBCUoEaAEJSgRoAQlKEGJACUoQQlKBChBCUoEKEEJSlAiQAlKUCJACUpQghIBSlCCEgFKUIISlAhQghKUCFCCEpSgRIASlKBEgBKUoAQlApSgBCUClKAEJSgRoAQlKBGgBCUoQYkAJShBCUoEKP9X8S8vsPSmH8Hh0gAAAABJRU5ErkJggg=="];
var TV_FRAME = "data:image/png;base64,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";
var TV_SPINE = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAANYAAAFBBAMAAAD52UxSAAAALVBMVEUAAAASEhI3NzdbW1uAgICkpKTIyMjt7e3t7e3IyMikpKSAgIBbW1s3NzcSEhK3pJNjAAAAD3RSTlMAkoN1ZldJOjQ3OTw+QENlEuwGAAAAoElEQVR42u3NUREAEBAFwDciyCKLLLLIIossWtz42C2w6WOufW4KtNRxuVwul8vlcrlcLpfL5XK5XC6Xy+VyuVwul8vlcrlcLpfL5XK5XC6Xy+VyuVwul8vlcrlcLpfL5XK5XC6Xy+VyuVwul8vlcrlcLpfL5XK5XC6Xy+VyuVwul8vlcrlcLpfL5XK5XC6Xy+VyuVwul8vlcrlcLtc/1wM77gXJtCyQHQAAAABJRU5ErkJggg==";

// src/ui/videoclubTv.js
var W2 = 960;
var SIDE = 48;
var H = 372;
var SHELF_MAX2 = 10;
var BOXES2 = 128;
var FILL3 = { top: 0, left: 0, right: 0, bottom: 0 };
var twin7 = (es, en, k = "text") => ({ [k]: es, [k + "En"]: en });
var pct2 = (v, total) => `${Math.min(100, Math.round(v / total * 1e6) / 1e4)}%`;
var at2 = (x, y, w, h) => ({ left: pct2(x, W2), top: pct2(y, H), width: pct2(w, W2), height: pct2(h, H) });
var img3 = (key, url, alt, aspect, extra) => ({ type: "Image", key, url, fit: "cover", ...aspect ? { aspect } : {}, alt, altEn: alt, ...extra });
var label2 = (key, es, en, extra) => ({ type: "Text", key, style: "label", bold: true, maxLines: 1, ...twin7(es, en), ...extra });
var cut2 = (s) => s.length > 80 ? s.slice(0, 79) + "\u2026" : s;
var open = (key, go) => ({ ui: [{ focus: key }], go });
var titleGo4 = (c) => ({ title: { ref: c.ref, kind: c.kind, id: c.id, title: c.title } });
function about(data, c, latin = c.latin !== false) {
  const l = lineOf(data, c);
  const [kind, kindEn] = c.kind === "series" ? ["Serie", "Series"] : ["Pel\xEDcula", "Movie"];
  const join = (...x) => x.filter(Boolean).join(" \xB7 ");
  return {
    focusData: { title: c.title, titleEn: c.title, subtitle: join(kind, c.genre || l.g, latin ? "Audio latino" : l.langs), subtitleEn: join(kindEn, c.genre || l.g, latin ? "Latin Spanish audio" : l.langsEn) },
    tooltip: cut2(join(c.title, kind, c.year)),
    tooltipEn: cut2(join(c.title, kindEn, c.year))
  };
}
function box(key, c, info, size) {
  const h = size.h ? { h: size.h } : {};
  return { type: "Stack", key, radius: "medium", ...size.weight ? { weight: size.weight } : {}, onTap: open(key, titleGo4(c)), ...info, children: [
    img3(key + "-i", c.poster, c.title, "2:3", { radius: "medium", ...h }),
    img3(key + "-s", TV_SPINE, "", "2:3", h)
  ] };
}
function bar2(c, anime) {
  const items = [
    ["search", "Buscar", "Search", open("tvVcNav-search", searchGo(c).go)],
    ["home", "Inicio", "Home", "nav.home"],
    ["movies", "Pel\xEDculas", "Movies", "nav.kind.m"],
    ["series", "Series", "Series", "nav.kind.s"],
    ...anime ? [["anime", "Anime", "Anime", { ui: [{ focus: anime }] }]] : [],
    ["menu", "Men\xFA", "Menu", "nav.menu"]
  ];
  return { type: "Row", key: "tvVcNav", gap: 4, positioned: { top: 18, right: SIDE - 8 }, children: items.map(([id12, es, en, onTap]) => ({ type: "Stack", key: "tvVcNav-" + id12, radius: "medium", onTap, children: [
    { type: "Row", key: `tvVcNav-${id12}-b`, padding: { x: 8, y: 8 }, children: [label2(`tvVcNav-${id12}-t`, es, en, id12 === "home" ? {} : { opacity: 0.7 })] },
    ...id12 === "home" ? [{ type: "Row", key: "tvVcNavLine", background: "primary", positioned: { left: 8, right: 8, bottom: 2, height: 3 } }] : []
  ] })) };
}
function sticker2(h, en) {
  const art = VC_STICKERS[en ? h.stickerEn : h.sticker];
  if (art) return img3("tvVcSticker", art, en ? h.stickerEn : h.sticker, "240:86", { positioned: at2(482, 46, 240, 86) });
  return {
    type: "Row",
    key: "tvVcSticker",
    background: "secondary",
    radius: "medium",
    padding: { x: 12, y: 8 },
    positioned: { left: pct2(494, W2), top: pct2(58, H) },
    children: [label2("tvVcStickerT", h.sticker, h.stickerEn)]
  };
}
var tvDice = (more) => ({ type: "Stack", key: "tvVcDice", radius: "large", positioned: at2(SIDE, 274, 290, 66), onTap: { ui: [{ focus: "tvVcDice" }], event: "dice" }, ...more, children: [
  img3("tvVcDiceFrame", TV_FRAME, "", "290:66"),
  { type: "Column", key: "tvVcDiceText", positioned: { left: pct2(62, 290), right: 8, top: pct2(12, 66) }, children: [
    label2("tvVcDiceT", "\xBFNo sabes qu\xE9 ver?", "Not sure what to watch?"),
    { type: "Text", key: "tvVcDiceS", style: "p", color: "muted", maxLines: 1, ...twin7("Te escogemos una al azar", "We pick one at random") }
  ] }
] });
function entry(c, data, hero2, en, anime) {
  const [first, ...rest] = hero2;
  const lead = about(data, first.card);
  const shown = [rest[0], first, ...rest.slice(1, 3)];
  return { type: "Stack", key: "tvVcEntry", children: [
    img3("tvVcEntryBox", VC_CLEAR, "", `${W2}:${H}`),
    img3("tvVcNeon", TV_NEON, "Latino", "240:96", { positioned: at2(24, 0, 240, 96) }),
    img3("tvVcNeonLine", TV_NEON_LINE[en ? 1 : 0], en ? "Video store, open 24 hours" : "Videoclub, abierto 24 horas", "330:66", { positioned: at2(50, 84, 330, 66) }),
    // anchored by its foot: a title of two lines grows upwards
    { type: "Column", key: "tvVcWords", gap: 4, positioned: { left: pct2(SIDE, W2), width: pct2(312, W2), bottom: pct2(H - 206, H) }, children: [
      { type: "Text", key: "tvVcTitle", style: first.card.title.length > 28 ? "h3" : "h2", bold: true, maxLines: 2, focusSlot: "title", ...twin7(first.card.title, first.card.title) },
      { type: "Text", key: "tvVcSub", style: "h5", color: "muted", maxLines: 1, focusSlot: "subtitle", ...twin7(lead.focusData.subtitle, lead.focusData.subtitleEn) }
    ] },
    {
      type: "Row",
      key: "tvVcWatch",
      radius: "full",
      background: "primary",
      justify: "center",
      crossAxisAlignment: "center",
      positioned: at2(SIDE, 212, 200, 40),
      autofocus: true,
      onTap: open("tvVcWatch", watchAction(first.card).go),
      focusData: lead.focusData,
      children: [first.card.latin === false ? label2("tvVcWatchT", "\u25B6\uFE0E Ver ahora", "\u25B6\uFE0E Watch now") : label2("tvVcWatchT", "\u25B6\uFE0E Ver en latino", "\u25B6\uFE0E Watch in Spanish")]
    },
    tvDice({ focusData: lead.focusData }),
    img3("tvVcWood", VC_WOOD16, "", null, { h: 32, positioned: at2(372, 340, W2 - 372, 32) }),
    img3("tvVcGlow", VC_BOX_GLOW, "", "272:344", { positioned: at2(486, 57, 248, 314) }),
    // a real Row (in a Stack placed by hand they count as one stop); weights 4 and 7 give the drawing's 108 and 186 dp
    {
      type: "Row",
      key: "tvVcBoxes",
      gap: 12,
      crossAxisAlignment: "end",
      positioned: { left: pct2(396, W2), width: pct2(549, W2), bottom: pct2(H - 340, H) },
      children: shown.filter(Boolean).map((h) => box("tvVcHero-" + h.card.id, h.card, about(data, h.card), { weight: h === first ? 7 : 4 }))
    },
    ...first.sticker ? [sticker2(first, en)] : [],
    bar2(c, anime)
  ] };
}
var strip2 = (key, gap, cells, padding) => ({ type: "SingleChildScrollView", key: key + "-row", direction: "horizontal", children: [
  { type: "Row", key: key + "-strip", gap, padding: { start: SIDE, ...padding }, children: cells }
] });
function shelf2(data, s, lang, latin) {
  const art = VC_SIGNS[s.id], key = "tvVc-" + s.id;
  const sign = art ? { type: "Row", key: key + "-sign", padding: { start: SIDE - 16 }, children: [img3(key + "-signArt", art[lang], lang ? s.titleEn : s.title, null, { w: 320, h: 48, fit: "contain" })] } : { type: "Text", key: key + "-sign", style: "h4", bold: true, padding: { top: 8, bottom: 8, start: SIDE }, ...twin7(s.title, s.titleEn) };
  const cells = s.items.map((it, i) => {
    const b = box(`${key}-${it.id}`, it, about(data, it, latin && it.latin !== false), { h: 160 });
    if (!s.numbered || !VC_NUMBERS[i]) return b;
    return { type: "Stack", key: b.key + "-c", children: [
      { type: "Column", key: b.key + "-p", padding: { top: 8, end: 8 }, children: [b] },
      img3(b.key + "-n", VC_NUMBERS[i], String(i + 1), "1:1", { positioned: { top: 0, right: 0, width: 32, height: 32 } })
    ] };
  });
  if (s.ref) cells.push({
    type: "Row",
    key: key + "-more",
    w: 120,
    h: 160,
    radius: "medium",
    background: "surfaceVariant",
    justify: "center",
    crossAxisAlignment: "center",
    onTap: open(key + "-more", { browse: { ref: s.ref, title: s.title, titleEn: s.titleEn } }),
    children: [label2(key + "-moreT", "Ver m\xE1s", "See more")]
  });
  return [sign, strip2(key, s.numbered ? 0 : 8, cells, { end: SIDE }), img3(key + "-wood", VC_WOOD16, "", null, { h: 32 })];
}
var moods = () => [
  { type: "Text", key: "tvVcMoodsT", style: "h4", bold: true, padding: { top: 8, bottom: 8, start: SIDE }, ...twin7("\xBFQu\xE9 te provoca?", "What are you in the mood for?") },
  strip2("tvVcMood", 8, moodTiles().map((m) => {
    const key = "tvVcMood-" + m.ref.split(":")[1];
    return {
      type: "Row",
      key,
      w: 160,
      h: 80,
      radius: "medium",
      background: "surfaceVariant",
      justify: "center",
      crossAxisAlignment: "center",
      onTap: open(key, { browse: { ref: m.ref, title: m.label, titleEn: m.labelEn } }),
      children: [label2(key + "-t", m.label, m.labelEn)]
    };
  }), { end: SIDE })
];
function videoclubTvView(ctx, vc, data, { ask = false, blank, root } = {}) {
  const c = caps(ctx);
  const state = ctx && ctx.state || {};
  const lang = ctx && ctx.lang === "en" ? 1 : 0;
  const mine = new Set(vc ? vc.shelves.map((s) => s.id) : []);
  const shelves = vc ? shelvesOf(vc, data, { max: SHELF_MAX2, boxes: BOXES2 }) : [];
  const anime = shelves.find((s) => s.id === "anime");
  const failed = !data && state.homeFailed === true;
  const view = { type: "SingleChildScrollView", key: "tvVcHome", gap: 0, positioned: FILL3, children: blank ? blank(bar2(c)) : [
    entry(c, data, vc.hero, lang === 1, anime ? `tvVc-anime-${anime.items[0].id}` : null),
    ...shelves.flatMap((s) => shelf2(data, s, lang, mine.has(s.id))),
    ...data ? moods() : [],
    ...failed ? [{
      type: "MaterialBanner",
      key: "loadFailed",
      role: "error",
      text: "No pudimos cargar el cat\xE1logo.",
      textEn: "We could not load the catalog.",
      action: { label: "Reintentar", labelEn: "Retry", onTap: "homeRetry" }
    }] : [],
    { type: "Spacer", key: "tvVcEnd", h: 24 }
  ] };
  return { type: "Scaffold", ...c.immersive ? { immersive: true } : {}, ...blank ? root : sectionRoot(state, "home", !data && !failed || ask), body: { type: "Stack", key: "cine", children: [
    img3("tvVcWall", TV_WALL, "", "16:9", { positioned: FILL3 }),
    img3("tvVcLamps", TV_LAMPS, "", "16:9", { positioned: FILL3 }),
    view
  ] } };
}

// src/ui/videoclubRows.js
var MIN_HERO = 4;
var MAX_HERO3 = 6;
var page4 = (card3) => ({ card: card3, sticker: "", stickerEn: "" });
function boxOf(data, c) {
  const poster = c && (c.poster || c.backdrop);
  if (!poster || c.adult) return null;
  const genre = data.genre && data.genre[c.id];
  const lang = data.lang && data.lang[c.id];
  return {
    id: c.id,
    ref: c.ref,
    title: c.title,
    kind: c.kind,
    poster,
    ...c.year ? { year: String(c.year) } : {},
    ...genre ? { genre } : {},
    ...String(lang || "").includes("L") ? {} : { latin: false }
  };
}
function videoclubFromRows(data) {
  if (!data || !Array.isArray(data.rows)) return null;
  const taken = /* @__PURE__ */ new Set();
  const shelves = data.rows.filter((r) => r.id !== "seen").map((r) => {
    const id12 = SAME[r.id] && !taken.has(SAME[r.id]) ? SAME[r.id] : r.id;
    taken.add(id12);
    const top = id12 === "alquiladas";
    return {
      id: id12,
      title: top ? "Las m\xE1s vistas" : r.title,
      titleEn: top ? "Most watched" : r.titleEn || r.title,
      ...top ? { numbered: true } : {},
      ...r.ref ? { ref: r.ref } : {},
      items: r.items.map((c) => boxOf(data, c)).filter(Boolean)
    };
  }).filter((s) => s.items.length);
  const byId = new Map([...data.fresh || [], ...data.rows.flatMap((r) => r.items)].map((c) => [c.id, c]));
  let hero2 = heroSlides(data).map((s) => boxOf(data, byId.get(s.id))).filter(Boolean);
  for (const c of trendingOf(data)) {
    const b = hero2.length < MIN_HERO && !hero2.some((h) => h.id === c.id) && boxOf(data, c);
    if (b) hero2.push(b);
  }
  if (!hero2.length) hero2 = [...shelves[0] ? shelves[0].items : [], ...data.rows.flatMap((r) => r.items.map((c) => boxOf(data, c)).filter(Boolean))].slice(0, 1);
  return hero2.length ? { v: 1, at: data.at, hero: hero2.slice(0, MAX_HERO3).map(page4), shelves } : null;
}
function videoclubDesign(data) {
  const file = readVideoclub();
  if (file && file.hero.length >= MIN_HERO) return file;
  const rows3 = videoclubFromRows(data);
  if (!file) return rows3;
  const hero2 = new Map(file.hero.map((h) => [h.card.id, h]));
  for (const h of [...rows3 ? rows3.hero : [], ...file.shelves.flatMap((s) => s.items).map(page4)]) if (hero2.size < MIN_HERO && !hero2.has(h.card.id)) hero2.set(h.card.id, h);
  return hero2.size ? { ...file, hero: [...hero2.values()] } : rows3;
}

// src/ui/videoclubHome.js
var RETRY_MS = 3 * 60 * 1e3;
var SHELVES = [1, 2, 3];
var SORRY = ["No pudimos cargar el cat\xE1logo.", "We could not load the catalog."];
var pinned = () => {
  try {
    return !!globalThis.kino.storage.get("pin1");
  } catch {
    return true;
  }
};
var banner = () => ({ type: "MaterialBanner", key: "loadFailed", role: "error", text: SORRY[0], textEn: SORRY[1], action: { label: "Reintentar", labelEn: "Retry", onTap: HOME_RETRY } });
var grey = (key, w, h, extra) => ({ type: "Skeleton", key, shape: "block", w, h, ...extra });
var line = (key, w) => ({ type: "Skeleton", key, shape: "line", w });
var failedRoot = (state) => state.homeLoad ? loadRoot(state) : { every: { ms: RETRY_MS, event: HOME_RETRY } };
var phoneBlank = (c, loading) => ({ centred, padded, dice: dice2 }) => {
  const counter2 = centred({ type: "Stack", key: "vcHero", fill: true, alignSelf: "center", maxWidth: { medium: 480, expanded: 480 }, children: [
    img3("vcHeroBox", VC_CLEAR, "", "426:392"),
    img3("vcHeroWood", VC_WOOD20, "", null, { h: 64, positioned: { left: 0, right: 0, top: "79%" } }),
    ...loading ? [grey("vcHeroSkel", 200, 320, { positioned: { left: "26%", top: "1%", width: "48%", height: "78%" } })] : []
  ] });
  if (!loading) return [padded("vcNotes", [banner()]), counter2];
  return [counter2, padded("vcDiceBox", [dice2()]), ...SHELVES.map((i) => ({ type: "Column", key: "vcSkel-" + i, gap: 8, crossAxisAlignment: "stretch", children: [
    { type: "Row", key: `vcSkel-${i}-sign`, padding: { start: sp(16 + c.insets.left) }, children: [line(`vcSkel-${i}-t`, 160)] },
    { type: "Row", key: `vcSkel-${i}-row`, gap: 8, padding: { start: sp(16 + c.insets.left), end: 16 }, children: [1, 2, 3].map((n) => grey(`vcSkel-${i}-${n}`, 96, 160)) },
    img3(`vcSkel-${i}-wood`, VC_WOOD16, "", null, { h: 32 })
  ] }))];
};
var tvBlank = (en, loading) => (bar3) => [
  { type: "Stack", key: "tvVcEntry", children: [
    img3("tvVcEntryBox", VC_CLEAR, "", `${W2}:${H}`),
    img3("tvVcNeon", TV_NEON, "Latino", "240:96", { positioned: at2(24, 0, 240, 96) }),
    img3("tvVcNeonLine", TV_NEON_LINE[en ? 1 : 0], en ? "Video store, open 24 hours" : "Videoclub, abierto 24 horas", "330:66", { positioned: at2(50, 84, 330, 66) }),
    ...loading ? [tvDice({ autofocus: true }), ...[0, 1, 2, 3].map((n) => grey("tvVcHeroSkel-" + n, 120, 200, { positioned: at2(410 + n * 134, 130, 120, 210) }))] : [{ type: "Column", key: "loadFailed", gap: 12, positioned: { left: `${SIDE * 100 / W2}%`, top: "50%" }, children: [
      { type: "Text", key: "tvVcSorry", style: "h4", bold: true, text: SORRY[0], textEn: SORRY[1] },
      {
        type: "Row",
        key: "tvVcRetry",
        alignSelf: "start",
        radius: "full",
        background: "primary",
        padding: { x: 24, y: 12 },
        autofocus: true,
        onTap: HOME_RETRY,
        children: [{ type: "Text", key: "tvVcRetryT", style: "label", bold: true, text: "Reintentar", textEn: "Retry" }]
      }
    ] }],
    img3("tvVcWood", VC_WOOD16, "", null, { h: 32, positioned: at2(372, 340, W2 - 372, 32) }),
    bar3
  ] },
  ...loading ? SHELVES.flatMap((i) => [
    { type: "Row", key: `tvVcSkel-${i}-sign`, padding: { start: SIDE }, children: [line(`tvVcSkel-${i}-t`, 240)] },
    { type: "Row", key: "tvVcSkel-" + i, gap: 8, padding: { start: SIDE, end: SIDE }, children: [1, 2, 3, 4, 5, 6].map((n) => grey(`tvVcSkel-${i}-${n}`, 120, 160)) },
    img3(`tvVcSkel-${i}-wood`, VC_WOOD16, "", null, { h: 32 })
  ]) : []
];
var phonePage = (ctx, c, root, scene) => shell(ctx, { section: "home", body: c.immersive ? scene : { type: "Stack", key: "vcScene", flex: 1, children: scene }, root, inset: false, bare: true });
function blankPage(ctx, loading, root) {
  const c = caps(ctx);
  if (ctx && ctx.device === "tv") return videoclubTvView(ctx, null, null, { blank: tvBlank(ctx.lang === "en", loading), root });
  return phonePage(ctx, c, root, videoclubBody(ctx, null, null, { blank: phoneBlank(c, loading) }));
}
function videoclubHome(ctx, data) {
  const c = caps(ctx);
  const state = ctx && ctx.state || {};
  const failed = !data && state.homeFailed === true;
  const ask = askVideoclub(ctx);
  const vc = videoclubDesign(data);
  if (!vc) {
    const loading = !!state.homeLoad || ask || !data && !failed;
    return blankPage(ctx, loading, loading ? sectionRoot(state, "home", true) : failedRoot(state));
  }
  if (ctx && ctx.device === "tv") return videoclubTvView(ctx, vc, data, { ask });
  const scene = videoclubBody(ctx, vc, data, { pin: !ask && !state.homeLoad && !pinned(), tail: failed ? [banner()] : [] });
  return phonePage(ctx, c, sectionRoot(state, "home", !data && !failed || ask), scene);
}
var videoclubFailed = (ctx) => blankPage(ctx, false, failedRoot(ctx && ctx.state || {}));

// src/ui/home.js
var HOME_TICK = "homeTick";
var HOME_RETRY = "homeRetry";
var PIN_YES = "pinYes";
var PIN_NO = "pinNo";
var askVideoclub = (ctx) => {
  const s = ctx && ctx.state || {};
  return !s.vcTried && !s.homeFailed && videoclubStale();
};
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
  if (section2 === "home") return videoclubHome(ctx, data);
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
var FILL4 = { top: 0, left: 0, right: 0, bottom: 0 };
function focusDataOf(data, card3, withLogo = false) {
  const l = lineOf(data, card3);
  return {
    ...card3.backdrop ? { backdrop: card3.backdrop } : {},
    title: card3.title,
    titleEn: card3.title,
    subtitle: [l.sub, l.langs].filter(Boolean).join(" \xB7 "),
    subtitleEn: [l.subEn, l.langsEn].filter(Boolean).join(" \xB7 "),
    ref: card3.ref,
    kind: card3.kind,
    id: card3.id,
    ...withLogo && data && data.logo && data.logo[card3.id] ? { logo: data.logo[card3.id] } : {}
    // the title's logo (caps focusLogo)
  };
}
function tvHomeView(ctx, data, { section: section2 = "home", kind } = {}) {
  if (section2 === "home") return videoclubHome(ctx, data);
  if (!data) return homeView(ctx, data, { section: section2, kind });
  const c = caps(ctx);
  const fd = c.focusDetails;
  const side = sp(48 + c.insets.left);
  const slides = heroSlides(data, kind);
  let first = null;
  let firstBackdrop = "";
  const fl = fd && c.focusLogo;
  let firstLogo = "";
  const focus = (card3) => {
    const f = focusDataOf(data, card3, fl);
    if (!first) first = { card: card3, f };
    if (!firstBackdrop && f.backdrop) firstBackdrop = f.backdrop;
    if (!firstLogo && f.logo) firstLogo = f.logo;
    return f;
  };
  const rows3 = homeRows(data, kind, { topH: POSTER_H, moodsRow: true, keepSeen: true, ...fd ? { focus } : {} });
  const lead = fd && first ? { title: first.f.title, sub: first.f.subtitle, subEn: first.f.subtitleEn, backdrop: first.f.backdrop, slide: first.card } : slides[0] ? { title: slides[0].title, sub: [slides[0].sub, slides[0].langs].filter(Boolean).join(" \xB7 "), subEn: [slides[0].subEn, slides[0].langsEn].filter(Boolean).join(" \xB7 "), backdrop: slides[0].backdrop, slide: slides[0] } : null;
  const slot = (name12) => fd ? { focusSlot: name12 } : {};
  const backdrop = lead && (lead.backdrop || (fd ? firstBackdrop || (slides.find((s) => s.backdrop) || {}).backdrop : "")) || "";
  const back = [
    ...lead && backdrop ? [{ type: "Image", key: "tvBackdrop", url: backdrop, fit: "cover", alt: lead.title, altEn: lead.title, positioned: FILL4, ...slot("backdrop") }] : [],
    { type: "Image", key: "tvScrimRight", url: scrimRight(), fit: "cover", alt: "", altEn: "", positioned: FILL4 },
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
  const list13 = {
    type: "SingleChildScrollView",
    key: "tvRows",
    gap: 24,
    padding: { top: 0, bottom: 24, start: side, end: sp(16 + c.insets.right) },
    positioned: { top: INFO_H, left: 0, right: 0, bottom: 0 },
    children: rows3
  };
  return shell(ctx, { section: section2, body: [info, list13], back, root: sectionRoot(ctx && ctx.state, section2), inset: false });
}

// src/ui/section.js
var KIND = { "kind.m": ["m", "movie"], "kind.s": ["s", "series"] };
var twin8 = (es, en, k = "text") => ({ [k]: es, [k + "En"]: en });
function sectionData(data, key) {
  if (!data || !Array.isArray(data.rows)) return null;
  if (key === "home") return data;
  const k = KIND[key];
  if (!k || !data[k[0]]) return null;
  const seen = data.rows.filter((r) => r.id === "seen").map((r) => ({ ...r, items: r.items.filter((c) => c.kind === k[1]) })).filter((r) => r.items.length);
  return { ...data, rows: [...seen, ...data[k[0]].rows], fresh: data[k[0]].fresh, ...k[0] === "s" ? { noMoods: true } : {} };
}
var emptyView = (ctx, section2) => shell(ctx, { section: section2, root: sectionRoot(ctx && ctx.state, section2), body: { type: "Column", key: "sectionEmpty", flex: 1, mainAxisAlignment: "center", crossAxisAlignment: "center", padding: 24, gap: 8, children: [
  { type: "Text", key: "sectionEmptyText", style: "h5", textAlign: "center", ...twin8("Todav\xEDa no hay t\xEDtulos aqu\xED.", "No titles here yet.") },
  { type: "Text", key: "sectionEmptyHint", style: "caption", color: "muted", textAlign: "center", ...twin8("Vuelve en un rato o toca Recargar.", "Come back later or tap Reload.") }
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
  const tv2 = ctx && ctx.device === "tv";
  const heading2 = { type: "Text", key: "seenTitle", style: "h4", bold: true, ...twin8("Seguir viendo", "Continue watching") };
  const side = { top: 0, bottom: 0, start: sp(16 + c.insets.left), end: sp(16 + c.insets.right) };
  const content = !data ? [{ type: "Skeleton", key: "seenSkeleton", shape: "block", height: 160 }] : !items.length ? [{ type: "Text", key: "seenEmpty", color: "muted", ...twin8("A\xFAn no has visto nada. Lo que reproduzcas aparece aqu\xED.", "You have not watched anything yet. What you play shows up here.") }] : [{ type: "titleGrid", key: "seenGrid", items, columns: tv2 ? 6 : 3, flex: 1, done: true }];
  const body = { type: "Column", key: "seenPage", flex: 1, gap: 12, padding: side, children: [heading2, ...content] };
  return shell(ctx, { section: "seen", body, root: sectionRoot(state, "seen", !data && state.homeFailed !== true) });
}
var CACHE_MAX = 24;
var cache = /* @__PURE__ */ new Map();
var dataVersion = (data) => data ? JSON.stringify([data.at, data.seenAt]) : "none";
var cacheKey2 = (ctx, section2, data) => JSON.stringify([
  section2,
  ctx && ctx.device || "phone",
  caps(ctx),
  dataVersion(data),
  ...section2 === "home" ? [ctx && ctx.lang || "", (readVideoclub() || {}).at, askVideoclub(ctx)] : []
]);
var clearTreeCache = () => cache.clear();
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
var getKino2 = () => globalThis.kino;
var REPO2 = "xuper-plugin/kino-plugin-latino";
var KEY5 = "ui1:home";
var SEEN_KEY = "recent1";
var MAX_AGE_MS = 3 * 60 * 60 * 1e3;
var TABS2 = [["inicio", "home"], ["peliculas", "m"], ["series", "s"]];
var ROWS_MAX = 10;
var ITEMS_MAX = 12;
var FRESH_MAX = 8;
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
    const a = JSON.parse(getKino2().storage.get(SEEN_KEY) || "[]");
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
  const items = recentOf(seenKeys(), [{ rails: [...rails, ...(readVideoclub() || {}).shelves || []] }]);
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
    const t2 = getKino2().storage.get(KEY5);
    const d = t2 ? unpack(JSON.parse(t2)) : null;
    if (d) memo2 = d;
  } catch {
  }
  return memo2;
}
function pack(data, cut4 = 0) {
  const c = {};
  const rows3 = (l) => l.filter((r, i) => r.id !== "seen" && (!cut4 || r.id === "top10" || i < cut4)).map(({ items, ...rest }) => {
    for (const x of items) c[x.id] = x;
    return { ...rest, ids: items.map((x) => x.id) };
  });
  const home2 = rows3(data.rows), m = rows3(data.m.rows), s = rows3(data.s.rows);
  return { at: data.at, ...cut4 ? { partial: true } : {}, genre: data.genre, lang: data.lang, logo: data.logo, c, home: home2, m, s };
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
    const r = await kino2.fetch(snapshotUrl(REPO2, tab), { timeoutMs: ms });
    return r && r.ok ? snapshotRows(await r.text(), tab) : null;
  };
  const o = await within(kino2, run(), ms, null);
  return o.e || o.late ? null : o.v;
}
async function loadHome({ force = false } = {}) {
  const kino2 = getKino2();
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
      const page5 = o.e || o.late ? null : o.v;
      got[i] = page5 && page5.rows && page5.rows.length ? page5.rows : null;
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
  const kino2 = getKino2();
  try {
    let text6 = JSON.stringify(pack(data));
    for (const n of [6, 4]) {
      if (utf8(text6) <= limits.maxBytes) break;
      text6 = JSON.stringify(pack(data, n));
    }
    if (utf8(text6) <= limits.maxBytes) {
      for (const k of OLD_STD_KEYS) kino2.storage.remove(k);
      kino2.storage.set(KEY5, text6);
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
    card: "Carn\xE9 de socio n\xFAmero 0001. Nombre: t\xFA. Entrada: gratis. Multas: ninguna. Vence: nunca. Aprobado.",
    title: "Ya eres de la casa",
    body: "Reunimos pelis y series en espa\xF1ol latino y las mantenemos al d\xEDa. Si te sirve, d\xE9janos algo en el frasco del mostrador. Es voluntario, desde 1 d\xF3lar.",
    kofi: "Apoyar en Ko-fi",
    cafecito: "Apoyar en Cafecito",
    scan: "Para apoyar, escanea con tu celular:",
    enter: "Ingresar ahora",
    enterHint: "Puedes entrar ahora, apoyes o no."
  },
  en: {
    card: "Membership card number 0001. Name: you. Entry: free. Fines: none. Expires: never. Approved.",
    title: "You're one of us",
    body: "We gather movies and shows in Latin Spanish and keep them up to date. If you like it, leave something in the jar on the counter. It is voluntary, from 1 dollar.",
    kofi: "Support on Ko-fi",
    cafecito: "Support on Cafecito",
    scan: "To support, scan with your phone:",
    enter: "Enter now",
    enterHint: "You can come in now, whether you support or not."
  }
};
var FILL5 = { top: 0, left: 0, right: 0, bottom: 0 };
var PHONE2 = { fill: true, alignSelf: "center", maxWidth: { medium: 480, expanded: 480 } };
var pct3 = (v, total) => `${Math.round(v / total * 1e6) / 1e4}%`;
var at3 = (x, y, w, h) => ({ left: pct3(x, 960), top: pct3(y, 540), width: pct3(w, 960), height: pct3(h, 540) });
var img4 = (key, url, aspect, alt = "", extra) => ({ type: "Image", key, url, fit: "cover", ...aspect ? { aspect } : {}, alt, altEn: alt, ...extra });
var said = (node, id12) => ({ ...node, alt: T.es[id12], altEn: T.en[id12] });
var text = (key, id12, style, extra) => ({ type: "Text", key, style, ...extra, text: T.es[id12], textEn: T.en[id12] });
var enterButton = (extra) => ({
  type: "Row",
  key: "pwEnter",
  background: "primary",
  radius: "full",
  justify: "center",
  crossAxisAlignment: "center",
  onTap: "pwEnter",
  ...extra,
  children: [text("pwEnterT", "enter", "h4", { bold: true, maxLines: 1 })]
});
var card2 = (lang, extra) => said(img4("pwCard", VC_CARD[lang], "404:272", "", extra), "card");
var coffee = (key, i, id12) => ({
  type: "Stack",
  key,
  weight: 1,
  radius: "full",
  onTap: key,
  children: [said(img4(key + "Pic", VC_COFFEE[i], "170:52"), id12)]
});
function phone(ctx, c, lang) {
  const low = ctx && ctx.size && ctx.size.heightClass === "compact";
  const words = (key, top, bottom, children) => ({
    type: "Column",
    key,
    gap: 8,
    ...PHONE2,
    crossAxisAlignment: "stretch",
    padding: { start: sp(24 + c.insets.left), end: sp(24 + c.insets.right), top, bottom },
    children
  });
  return [
    img4("pwWall", VC_WALL, "426:952", "", { positioned: FILL5 }),
    img4("pwRed", VC_GLOW, "426:420", "", { positioned: { top: 0, left: 0, right: 0 } }),
    { type: "Column", key: "pwPage", positioned: FILL5, crossAxisAlignment: "stretch", children: [
      { type: "SingleChildScrollView", key: "paywall", flex: 1, gap: 0, children: [{ type: "Column", key: "pwCol", fill: true, crossAxisAlignment: "center", children: [
        // fill: without it the column is as wide as its child and centres nothing
        { type: "Spacer", key: "pwTop", h: snap(c.insets.top + 16) },
        // a phone on its side has no room for the scene over the buttons: the words alone
        ...low ? [] : [{ type: "Column", key: "pwScene", ...PHONE2, crossAxisAlignment: "center", children: [
          img4("pwNeon", VC_NEON[lang], "426:105", "Latino"),
          { type: "Spacer", key: "pwGap", h: 16 },
          card2(lang),
          img4("pwWood", VC_WOOD20, null, "", { h: 64 })
        ] }],
        words("pwWords", 0, 16, [
          text("pwTitle", "title", "h2", { bold: true, textAlign: "center" }),
          text("pwBody", "body", "p", { textAlign: "center" })
        ])
      ] }] },
      { type: "Column", key: "pwFoot", crossAxisAlignment: "center", children: [words("pwButtons", 8, sp(16 + c.insets.bottom), [
        { type: "Row", key: "pwCoffee", gap: 12, children: [coffee("pwKofi", 0, "kofi"), coffee("pwCafecito", 1, "cafecito")] },
        enterButton({ padding: { x: 16, y: 16 } }),
        text("pwEnterHint", "enterHint", "caption", { color: "muted", textAlign: "center" })
      ])] }
    ] }
  ];
}
var qr = (key, value, name12, x) => [
  { type: "QrImage", key, value, labelText: name12, positioned: { left: pct3(x, 960), top: pct3(317, 540), width: 184, height: 184 } },
  {
    type: "Column",
    key: key + "Name",
    crossAxisAlignment: "center",
    positioned: { left: pct3(x, 960), top: pct3(505, 540), width: 184 },
    children: [{ type: "Text", key: key + "T", style: "label", bold: true, text: name12 }]
  }
];
function tv(lang) {
  const column = (key, positioned, children, extra) => ({ type: "Column", key, positioned, crossAxisAlignment: "stretch", ...extra, children });
  const right = (y) => ({ left: pct3(500, 960), width: pct3(412, 960), top: pct3(y, 540) });
  return [
    img4("pwWall", TV_WALL, "16:9", "", { positioned: FILL5 }),
    { type: "SingleChildScrollView", key: "paywall", gap: 0, positioned: FILL5, children: [{ type: "Stack", key: "pwTv", children: [
      img4("pwTvBox", VC_CLEAR, "960:540"),
      img4("pwRed", VC_GLOW, "426:420", "", { positioned: at3(0, 0, 500, 493) }),
      img4("pwNeon", VC_NEON[lang], "426:105", "Latino", { positioned: at3(0, 18, 470, 116) }),
      card2(lang, { positioned: at3(10, 150, 456, 307) }),
      img4("pwWood", VC_WOOD16, null, "", { h: 32, positioned: at3(0, 456, 470, 32) }),
      // anchored by its foot: more lines grow upwards, never over the button
      column("pwWords", { left: pct3(500, 960), width: pct3(412, 960), bottom: pct3(540 - 188, 540) }, [
        text("pwTitle", "title", "h2", { bold: true }),
        text("pwBody", "body", "p")
      ], { gap: 4 }),
      enterButton({ autofocus: true, positioned: at3(500, 196, 412, 58) }),
      column("pwHint", right(262), [text("pwEnterHint", "enterHint", "caption", { color: "muted", textAlign: "center" })]),
      column("pwScanBox", right(290), [text("pwScan", "scan", "label", { bold: true })]),
      ...qr("pwQr", KOFI, "Ko-fi", 500),
      ...qr("pwQr2", CAFECITO, "Cafecito", 714)
    ] }] }
  ];
}
function paywallView(ctx) {
  const onTv = !!ctx && ctx.device === "tv";
  const c = caps(ctx);
  const lang = langOf() === "en" ? 1 : 0;
  const bar3 = !onTv && !c.immersive;
  return {
    type: "Scaffold",
    ...c.immersive ? { immersive: true } : {},
    // TV: no app bar of the plugin's (Kino's own bar, with its close, is shown instead). Kino < 1.1.2 drops the D-pad focus
    // when the enter button turns busy and it lands on the screen's first stop: with the plugin's X there a second OK closed it.
    ...bar3 ? { appBar: {
      type: "AppBar",
      title: "Latino",
      mergeWithKinoBar: true,
      dense: true,
      leading: { type: "IconButton", icon: "close", onPressed: "close_screen", labelText: "Cerrar", labelTextEn: "Close" }
    } } : {},
    body: { type: "Stack", key: "pwRoot", ...bar3 ? { flex: 1 } : {}, children: onTv ? tv(lang) : phone(ctx, c, lang) }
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
  const at4 = episodeOf(ctx);
  if (at4) return at4.id;
  return ctx.ids && ctx.ids.tmdb || null;
}

// src/panel/copy.js
var STALLS_HINT_AT = 3;
var NETWORK_KEY = { wifi: "netWifi", ethernet: "netEthernet", cellular: "netCellular", other: "netOther" };
var text2 = (p) => ({ type: "text", text: p.es, textEn: p.en });
var LABEL_MAX = 200;
var isNum = (n) => typeof n === "number" && Number.isFinite(n);
function fromLabel(label4) {
  const parts2 = typeof label4 === "string" ? label4.split(" \xB7 ") : [];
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
  if (LANGS.includes(rows3.lang)) lines.push(text2(both("copyLang", { v: (l) => t(rows3.lang, { lang: l }) })));
  if (rows3.site) lines.push(text2(both("copySite", { v: String(rows3.site).slice(0, LABEL_MAX) })));
  if (rows3.server) lines.push(text2(both("copyServer", { v: String(SERVER_LABEL[rows3.server] || rows3.server).slice(0, LABEL_MAX) })));
  if (rows3.quality) lines.push(text2(both("copyQuality", { v: String(rows3.quality).slice(0, LABEL_MAX) })));
  const last = (ctx && ctx.ref ? readLast(kino2, plainRef(ctx.ref)) : null) || readLatest(kino2);
  if (last && last.total > 0) {
    if (playing.label && last.chosen && last.chosen !== String(playing.label)) lines.push(text2(both("copyManual", { v: last.chosen.slice(0, 100) })));
    else lines.push(text2(last.total === 1 ? both("copyChosenOne") : both("copyChosen", { n: last.total })));
  }
  if (!lines.length) lines.push(text2(both("copyNoInfo")));
  const elements = [{ type: "card", title: t("nowPlaying", { lang: "es" }), titleEn: t("nowPlaying", { lang: "en" }), children: lines }];
  const statLines = [];
  if (isNum(stats.width) && isNum(stats.height)) statLines.push(text2(both("statResolution", { v: `${stats.width}x${stats.height}` })));
  if (stats.network) {
    const key = NETWORK_KEY[stats.network] || "netOther";
    statLines.push(text2(both("statNetwork", { v: (l) => t(key, { lang: l }) })));
  }
  if (isNum(stats.stallsThisSession)) statLines.push(text2(both("statStalls", { v: stats.stallsThisSession })));
  elements.push(...statLines);
  if (isNum(stats.stallsThisSession) && stats.stallsThisSession >= STALLS_HINT_AT) {
    const m = both("stallsHint", { n: stats.stallsThisSession });
    elements.push({ type: "status", text: m.es, textEn: m.en });
  }
  return { elements, refreshMs: 5e3 };
}

// src/panel/summary.js
var MAX_OVERVIEW = 150;
var cut3 = (s) => s.length <= MAX_OVERVIEW ? s : s.slice(0, MAX_OVERVIEW - 1).trimEnd() + "\u2026";
var text3 = (p) => ({ type: "text", text: p.es, textEn: p.en });
async function summaryTab(kino2, ctx, { untilMs } = {}) {
  const id12 = titleTmdbId(ctx);
  if (!ctx || ctx.kind === "live" || !id12 || typeof kino2.tmdb !== "function") return null;
  const s = await summaryOf(kino2, ctx.kind === "episode" ? "tv" : "movie", id12, { untilMs });
  if (!s) return null;
  const col = [];
  const head = [];
  if (s.rating != null) head.push(both("sumRating", { v: s.rating }));
  if (s.genres.length) head.push({ es: s.genres.join(", "), en: s.genres.join(", ") });
  if (head.length) col.push(text3({ es: head.map((h) => h.es).join(" \xB7 "), en: head.map((h) => h.en).join(" \xB7 ") }));
  if (s.overview) col.push({ type: "text", text: cut3(s.overview) });
  if (s.cast.length) col.push(text3(both("sumCast", { v: s.cast.join(", ") })));
  if (!col.length) return null;
  return { elements: col };
}

// src/panel/avail.js
var PANEL_EMB = "pa2:emb:";
var PANEL_AVAIL = "pa2:avail:";
var PANEL_TTL_MS = 6 * 3600 * 1e3;
var BUDGET_MS = 12e3;
var SETTLE_MS = 1500;
var text4 = (m) => ({ type: "text", text: m.es, textEn: m.en });
var status = (m) => ({ type: "status", text: m.es, textEn: m.en });
var pair = (f) => ({ es: f("es"), en: f("en") });
var siteLabel = (id12) => (sourceById(id12) || {}).name || id12;
async function availTab(kino2, ctx, { untilMs } = {}) {
  const tmdbId = titleTmdbId(ctx);
  if (!tmdbId) return { elements: [status(both("availNoTmdb"))] };
  const isMovie = ctx.kind === "movie";
  const at4 = episodeOf(ctx);
  const season = at4 ? at4.season : ctx.season ?? null;
  const episode = at4 ? at4.episode : ctx.episode ?? null;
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
      elements.push(text4(pair((l) => `${siteLabel(id12)}: ${ordered.map((x) => t(x, { lang: l })).join(", ")}`)));
    }
    for (const id12 of answered) {
      if (!bySite.has(id12)) elements.push(text4(pair((l) => `${siteLabel(id12)}: ${t(isMovie ? "availNoTitle" : "availNoEpisode", { lang: l })}`)));
    }
    if (!bySite.size && !partial) elements.push(text4(both("availNone")));
  }
  if (!isMovie) {
    try {
      const { episodes: episodes2 } = await episodeList(kino2, tmdbId, { untilMs: end });
      const seasons = [...new Set(episodes2.map((e) => e.season))];
      const gone = await missingSeasons(kino2, title, seasons, { enabled, untilMs: end, cachePrefix: PANEL_AVAIL });
      if (gone.length) elements.push(text4(both("availSeasons", { v: gone.join(", ") })));
      if (season != null && gone.includes(season)) elements.push(text4(both("availSeasonGone")));
    } catch (e) {
      partial = true;
      try {
        kino2.log("[latino]", "panel avail", e && e.code || "error");
      } catch (_) {
      }
    }
  }
  if (partial || Date.now() >= end) elements.push(status(both("availPartial")));
  if (!elements.length) elements.push(text4(both("availNone")));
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
var label3 = (m) => ({ label: m.es, labelEn: m.en });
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
      ...label3(both("prefPreferred")),
      value: LANGS.includes(panelValues.preferred) ? panelValues.preferred : current.preferred,
      options: LANGS.map((l) => ({ value: l, ...label3(both(LANG_KEY[l])) }))
    },
    {
      type: "select",
      key: "maxQuality",
      scope: "plugin",
      autoSave: true,
      ...label3(both("prefMaxQuality")),
      value: PANEL_QUALITIES.includes(panelValues.maxQuality) ? panelValues.maxQuality : current.maxQuality,
      options: PANEL_QUALITIES.map((q) => ({ value: q, ...label3(qualityLabel(q)) }))
    }
  ];
  const hint = both("prefAvoidHint");
  for (const id12 of serverIds2()) {
    const key = AVOID + id12;
    const on = key in panelValues ? bool2(panelValues[key]) : current.avoid.includes(id12);
    elements.push({ type: "toggle", key, scope: "plugin", autoSave: true, value: on, ...label3(both("prefAvoid", { v: SERVER_LABEL[id12] })), hint: hint.es, hintEn: hint.en });
  }
  const confirm = both("prefResetConfirm");
  elements.push({ type: "button", key: "reset", ...label3(both("prefReset")), confirm: confirm.es, confirmEn: confirm.en });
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
var line2 = (m) => ({ type: "text", text: m.es, textEn: m.en });
async function seasonEpisodes(kino2, id12, season, untilMs) {
  const s = await tmdb(kino2, `/tv/${id12}/season/${season}`, { language: "es-MX" }, { untilMs });
  return s && Array.isArray(s.episodes) ? s.episodes : null;
}
var tailOf = (ep) => {
  const name12 = typeof ep.name === "string" && ep.name ? ` \xAB${ep.name.slice(0, TITLE_MAX)}\xBB` : "";
  const mins = Number.isFinite(ep.runtime) && ep.runtime > 0 ? ` \xB7 ${Math.round(ep.runtime)} min` : "";
  return name12 + mins;
};
async function nextEpisode(kino2, at4, untilMs) {
  const eps = await seasonEpisodes(kino2, at4.id, at4.season, untilMs);
  if (!eps) return null;
  const same = eps.find((e) => e.episode_number === at4.episode + 1);
  if (same) return { season: at4.season, ep: same, nextSeason: false };
  try {
    const more = await seasonEpisodes(kino2, at4.id, at4.season + 1, untilMs);
    const first = more && more.filter((e) => e.episode_number >= 1).sort((a, b) => a.episode_number - b.episode_number)[0];
    return first ? { season: at4.season + 1, ep: first, nextSeason: true } : { end: at4.season };
  } catch (e) {
    return e && e.code === "not_found" ? { end: at4.season } : null;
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
  if (spanish.length) return line2(both("nextSpanish", { v: spanish.map(siteLabel).join(", ") }));
  if (r.embeds.length) return line2(both("nextSubOnly"));
  return r.failed.length || !r.answered.length ? null : line2(both("nextNone"));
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
    const at4 = episodeOf(ctx);
    if (!at4) {
      why(kino2, "no_position");
      return [];
    }
    const next = await nextEpisode(kino2, at4, untilMs);
    if (!next) {
      why(kino2, "no_season_data");
      return [];
    }
    if (next.end) return [line2(both("nextEnd", { s: next.end }))];
    const num = next.ep.episode_number;
    const head = line2(both(next.nextSeason ? "nextSeason" : "nextEp", { s: next.season, e: num, tail: tailOf(next.ep) }));
    const r = await within(kino2, lookup(kino2, at4.id, next.season, num, untilMs), Math.max(0, Math.min(probeMs, untilMs - Date.now())), null);
    if (r.late) return [head, line2(both("nextChecking"))];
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
var text5 = (m) => ({ type: "text", text: m.es, textEn: m.en });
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
    elements.push(text5(both(KIND_KEY[last.kind] || "failGeneric")));
    const tried = [...new Set(events.filter((e) => e.label).map((e) => e.label))].slice(-MAX_TRIED);
    if (tried.length) elements.push(text5(both("failTried", { v: tried.join(", ") })));
  } else {
    elements.push(status2(both("failAllGood")));
  }
  elements.push(text5(both("failTips")));
  elements.push(text5(both("failHowTo")));
  const confirm = both("failReportConfirm");
  const label4 = both("failReport");
  elements.push({ type: "button", key: "report", label: label4.es, labelEn: label4.en, confirm: confirm.es, confirmEn: confirm.en });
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
  const strip3 = nextStrip(kino2, ctx, { untilMs: Math.min(dl.end, Date.now() + 6e3) }).catch(() => []);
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
    elements: [...await strip3, ...body.elements]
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
  const list13 = Array.isArray(found) ? found : found && Array.isArray(found.items) ? found.items : [];
  for (const it of list13) {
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
function catalogEpisodes(list13) {
  const rows3 = Array.isArray(list13) ? list13 : list13 && Array.isArray(list13.episodes) ? list13.episodes : [];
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
var getKino3 = () => globalThis.kino;
var notFound = (kino2, detail) => kino2.error("not_found", detail, { userMessage: t("notFound", kino2) });
var TMDB_FAILURES = /* @__PURE__ */ new Set(["timeout", "network", "unavailable", "rate_limited"]);
var tmdbFailure = (kino2, e) => e && TMDB_FAILURES.has(e.code) ? kino2.error("unavailable", "tmdb: " + e.code, { userMessage: t("tmdbDown", kino2) }) : e;
var RESOLVE_RESERVE_MS = 1e4;
async function search2(query) {
  const kino2 = getKino3();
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
      const text6 = JSON.stringify({ at: Date.now(), rows: rows3.map((r) => ({ ...r, items: r.items.slice(0, per) })) });
      if (text6.length <= HOME_CACHE_MAX) {
        kino2.storage.set(HOME_KEY, text6, { ttlMs: HOME_STALE_MS });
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
  const kino2 = getKino3();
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
  const kino2 = getKino3();
  return browsePage(kino2, readSettings(kino2), ref, cursor, { untilMs: callDeadline(kino2, "browse").end });
}
async function section(arg) {
  const kino2 = getKino3();
  return sectionPage(kino2, readSettings(kino2), arg && arg.tab, { untilMs: callDeadline(kino2, "section").end });
}
async function categories() {
  return categoryTiles(getKino3());
}
var tmdbRef = (ref, prefix) => {
  const m = new RegExp(`^${prefix}:(\\d{1,10})$`).exec(ref);
  return m ? Number(m[1]) : null;
};
async function episodes(ref) {
  const kino2 = getKino3();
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
  const kino2 = getKino3();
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
  const kino2 = getKino3();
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
  kino: getKino3(),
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
    const kino2 = getKino3();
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
  const draw = () => sectionTree(stale ? { ...c, state: { ...st, homeLoad: true } } : c, data, section2);
  if (section2 !== "home") return draw();
  try {
    return tgDecorate(draw(), c);
  } catch (err) {
    try {
      getKino3().log("[latino]", "home view failed", err && (err.code || err.message) || "error");
    } catch {
    }
    return videoclubFailed(c);
  }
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
        return tgOpen({ state: { homeLoad: homeStale(), homeFailed: false, vcTried: false } }, e, { id: "latino", kino: getKino3(), allowWelcome: !e.tgAfterPaywall && tgPlainHome(e) });
      case HOME_TICK: {
        let extra = null;
        const w = {};
        if (state.homeForce === true || !state.vcTried && videoclubStale()) {
          extra = ensureVideoclub(limits.loadMs);
          w.vcTried = true;
          if (!state.homeLoad && readHome() && !homeStale()) {
            await extra;
            return { state: w };
          }
        }
        try {
          await loadHome({ force: state.homeForce === true });
          await extra;
          return { state: { ...w, homeLoad: false, homeFailed: false, homeForce: false } };
        } catch (err) {
          try {
            getKino3().log("[latino]", "home failed", err && (err.code || err.message) || "error");
          } catch {
          }
          await extra;
          return { state: { ...w, homeLoad: false, homeFailed: true, homeForce: false } };
        }
      }
      case "dice": {
        const data = readHome();
        const vc = videoclubDesign(data);
        const shelves = !vc ? [] : vc.shelves.length ? vc.shelves : shelvesOf(vc, data);
        const pool = [...new Map(shelves.flatMap((s) => s.items).map((c2) => [c2.id, c2])).values()].filter((c2) => c2.id !== state.dice);
        if (!pool.length) return { toast: { text: "A\xFAn estamos acomodando los estantes", textEn: "Still stocking the shelves", role: "info" } };
        const c = pool[Math.floor(Math.random() * pool.length)];
        return { state: { dice: c.id }, go: { title: { ref: c.ref, kind: c.kind, id: c.id, title: c.title } } };
      }
      case PIN_YES:
      case PIN_NO: {
        try {
          getKino3().storage.set("pin1", "1");
        } catch {
        }
        clearTreeCache();
        return name12 === PIN_YES ? { state: { pinDone: 1 }, go: { addShortcut: true } } : { state: { pinDone: 1 } };
      }
      case HOME_RETRY:
        return { state: { homeLoad: true, homeFailed: false, homeForce: true, homeGen: nextHomeGen(state) } };
      case "refreshHome":
        return {
          state: { homeLoad: true, homeFailed: false, homeForce: true, homeGen: nextHomeGen(state), ...state.section === "menu" ? { section: fromOf(state) } : {} },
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
      getKino3().log("[latino]", "screenEvent", name12, err && (err.code || err.message) || "error");
    } catch {
    }
    return { state: { homeLoad: false } };
  }
}
var SPORTS_LIST = "https://raw.githubusercontent.com/linhpy89/linh/refs/heads/linh/full.m3u";
var SPORTS_REFRESH_HOURS = 3;
async function liveCategories() {
  const kino2 = getKino3();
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
var fill2 = (text6, vars) => text6.replace(/\{(\w+)\}/g, (_, k) => String(vars[k]));
async function settingsStatus() {
  const kino2 = getKino3();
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
  const kino2 = getKino3();
  if (key === "probe") return probe(kino2);
  if (key === "clearCache") return clearCache(kino2);
  if (key === "resetPrefs") {
    clearPrefs(kino2);
    return { message: t("prefsReset", kino2), clearSettings: PREFERENCE_KEYS };
  }
  return null;
}
async function validateSettings(values) {
  const kino2 = getKino3();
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
