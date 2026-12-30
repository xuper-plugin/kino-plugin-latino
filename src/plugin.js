// Latino: films and series in Latin American Spanish, Spain Spanish or subtitled, from several Spanish-language sites.
//
// Exports Kino calls: search (with scopedSearch), home, browse, section, categories, episodes, details and resolve,
// liveCategories and liveChannels (the live sports list), plus the settings form's settingsStatus, action and validateSettings.
// Refs:
//   m:<tmdb>  s:<tmdb>  e:<tmdb>:<season>:<episode>        TMDB titles (search) and episodes
//   lm:<post>:<movie|tv>:<slug>[:<year>]  hs:...            LaMovie / HackStore listings, matched to TMDB on demand
//   x|<source>|...                                          a lazy copy (the resolver's)
//   latest:<site>:<kind>  genre:<slug>:<kind>[:<site>]       browse pages
//
// `kino` is the global Kino installs; it is read at call time through getKino() so tests can put their own in place.

import { titleContext, searchTitles, episodeList } from "./tmdb.js";
import { resolveTitle, resolveLazy, listEmbeds, normalizeSettings } from "./resolver.js";
import { RESOLVER_REPO } from "./resolve-door.js";
import { readSettings, sourceOn } from "./settings.js";
import { SOURCES } from "./sources/index.js";
import { healthLine, readHealth } from "./health.js";
import { HOME_ROWS, buildRows, browsePage, searchWithin, searchSites, sectionPage, categoryTiles, dress } from "./catalog.js";
import { parseSiteRef, tmdbIdFor, sitePost, sitePostResult, siteContext } from "./match.js";
import { t, langOf } from "./i18n.js";
import { missingSeasons, markEpisodes } from "./availability.js";
import { callDeadline } from "./util/time.js";
import { clearPrefs } from "./panel/state.js";
import { makeStandardScreen } from "./std/index.js";
import { tgOpen, tgPlainHome, tgDecorate } from "./std/telegram.js";
import { LOGO, LOGO_ASPECT } from "./logo.js";
import { isSection, navSection } from "./ui/shell.js";
import { menuView, fromOf } from "./ui/menu.js";
import { sectionTree, clearTreeCache } from "./ui/section.js";
import { isHomeTick, HOME_TICK, HOME_RETRY, PIN_YES, PIN_NO, nextHomeGen } from "./ui/home.js";
import { videoclubStale, ensureVideoclub } from "./data/videoclub.js";
import { videoclubDesign } from "./ui/videoclubRows.js";
import { videoclubFailed } from "./ui/videoclubHome.js";
import { shelvesOf } from "./ui/videoclub.js";
import { readHome, homeStale, loadHome, limits } from "./data/home.js";
import { isSupporter, enter, paywallView, KOFI, CAFECITO } from "./paywall.js";
import manifest from "../kino-plugin.json" with { type: "json" };

const getKino = () => globalThis.kino;

const notFound = (kino, detail) => kino.error("not_found", detail, { userMessage: t("notFound", kino) });

// Every export takes its deadline when it starts (Kino's limit for it minus a margin, util/time.js) and hands what is
// left to each kino.tmdb (6 s at most) and site fetch, so a hanging TMDB or site never runs the call past its limit.
const TMDB_FAILURES = new Set(["timeout", "network", "unavailable", "rate_limited"]);

/** A TMDB failure Kino's person should read about, as `unavailable` with the sentence; anything else as it is. */
const tmdbFailure = (kino, e) => (e && TMDB_FAILURES.has(e.code)
  ? kino.error("unavailable", "tmdb: " + e.code, { userMessage: t("tmdbDown", kino) })
  : e);

// A resolve keeps this much of its time for the sources and one copy; the title's TMDB lookups get the rest.
const RESOLVE_RESERVE_MS = 10000;

/** `search(query)`: TMDB's movies and series; inside a "Ver más" page (scopedSearch), that page's titles. */
export async function search(query) {
  const kino = getKino();
  if (!isSupporter()) return [];
  const q = typeof query === "string" ? query : (query && query.q) || "";
  if (query && typeof query === "object" && query.within) {
    const dl = callDeadline(kino, "scopedSearch");
    return searchWithin(kino, readSettings(kino), query.within, q, query.cursor, { untilMs: dl.end });
  }
  const dl = callDeadline(kino, "search");
  // The sites' own search starts as soon as TMDB's first try has failed and runs beside its retry, so a TMDB that
  // never answers still leaves LaMovie's matches; it is read only when TMDB ends in failure, so nobody sees both.
  let fallback = null;
  const startFallback = () => { fallback = fallback || searchSites(kino, readSettings(kino), q, { untilMs: dl.end - 500 }); };
  let items;
  try {
    items = await searchTitles(kino, q, { untilMs: dl.end, onFirstFailure: startFallback });
  } catch (e) {
    kino.log("[latino]", "search tmdb", (e && e.code) || "error");
    startFallback();
    const found = await fallback;
    if (!found.length) throw tmdbFailure(kino, e);
    items = found;
  }
  const lean = query && (query.type === "movie" || query.type === "series") ? query.type : null;
  // `type` is a hint: every match stays, the kind Kino leans to goes first.
  const sorted = lean ? [...items.filter((i) => i.kind === lean), ...items.filter((i) => i.kind !== lean)] : items;
  return sorted.slice(0, 100);
}

/** `home()`: the newest titles of LaMovie (films, series) and HackStore, unless the person turned the rows off. */
// The last good Home, kept so a Home whose sources are all down (or that is still out at HOME_GUARD_MS) shows something instead of
// nothing. Only the rows are kept, trimmed until they fit HOME_CACHE_MAX: the 256 KB of storage are shared with the TMDB, match and
// health caches. A fresh Home always asks the sources again; the copy is only the fallback.
const HOME_KEY = "home1";
const HOME_STALE_MS = 12 * 3600 * 1000;
const HOME_CACHE_MAX = 60 * 1024;
const HOME_GUARD_MS = 12000;

function saveHome(kino, rows) {
  try {
    for (let per = 20; per >= 4; per -= 4) {
      const text = JSON.stringify({ at: Date.now(), rows: rows.map((r) => ({ ...r, items: r.items.slice(0, per) })) });
      if (text.length <= HOME_CACHE_MAX) {
        kino.storage.set(HOME_KEY, text, { ttlMs: HOME_STALE_MS });
        return;
      }
    }
  } catch (_) { /* full storage: no copy */ }
}

function savedHome(kino) {
  try {
    const s = JSON.parse(kino.storage.get(HOME_KEY) || "null");
    return s && Array.isArray(s.rows) && s.rows.length && Date.now() - s.at < HOME_STALE_MS ? s.rows : null;
  } catch (_) { return null; }
}

/** Resolves to null after `ms`; kino.sleep takes at most 5000 ms per call. */
async function guardAfter(kino, ms) {
  for (let left = ms; left > 0; left -= 4500) await kino.sleep(Math.min(left, 4500));
  return null;
}

export async function home() {
  const kino = getKino();
  if (!isSupporter()) return [];
  const settings = readSettings(kino);
  if (!settings.homeRows) return [];
  const saved = savedHome(kino);
  const fresh = buildRows(kino, settings, HOME_ROWS, { untilMs: callDeadline(kino, "home").end }).then((rows) => {
    if (rows.length) saveHome(kino, rows);
    return rows;
  });
  let rows;
  try {
    rows = saved ? await Promise.race([fresh, guardAfter(kino, HOME_GUARD_MS)]) : await fresh;
  } catch (e) {
    if (saved) return saved;
    throw e;
  }
  fresh.catch(() => {});
  return rows && rows.length ? rows : saved || rows || [];
}

/** `browse(ref, cursor)`: a "Ver más" page of a home row, a section row or a category tile. */
export async function browse(ref, cursor) {
  const kino = getKino();
  return browsePage(kino, readSettings(kino), ref, cursor, { untilMs: callDeadline(kino, "browse").end });
}

/** `section({ tab })`: the plugin's own section -- Inicio, Películas, Series. */
export async function section(arg) {
  const kino = getKino();
  return sectionPage(kino, readSettings(kino), arg && arg.tab, { untilMs: callDeadline(kino, "section").end });
}

/** `categories()`: genre tiles, each opening its genre's "Ver más". */
export async function categories() {
  return categoryTiles(getKino());
}

/** A TMDB id from an "s:"/"m:" ref, or null. */
const tmdbRef = (ref, prefix) => {
  const m = new RegExp(`^${prefix}:(\\d{1,10})$`).exec(ref);
  return m ? Number(m[1]) : null;
};

/**
 * `episodes(ref)`: a series' episodes, flat, from TMDB; a site series is matched to TMDB first. Episodes of a season
 * no source has carry "no disponible en español" after their title (availability.js); when that check is unsure or
 * fails, the list goes out unmarked.
 */
export async function episodes(ref) {
  const kino = getKino();
  const untilMs = callDeadline(kino, "episodes").end;
  let id = tmdbRef(String(ref || ""), "s");
  if (id == null) {
    const site = parseSiteRef(ref);
    if (!site || site.kind !== "tv") throw notFound(kino, "not a series ref");
    id = await tmdbIdFor(kino, site, { untilMs });
    if (id == null) throw notFound(kino, "series not on TMDB");
  }
  let out;
  try {
    out = await episodeList(kino, id, { untilMs });
  } catch (e) {
    kino.log("[latino]", "episodes tmdb", (e && e.code) || "error");
    throw tmdbFailure(kino, e);
  }
  out = await markUnavailable(kino, id, out, untilMs);
  return { ...out, series: { ...out.series, ids: { tmdb: id } } };
}

/** The episodes answer with the seasons no source has marked; unchanged when anything about it fails. */
async function markUnavailable(kino, tmdbId, out, untilMs) {
  try {
    const seasons = [...new Set(out.episodes.map((e) => e.season))];
    if (!seasons.length) return out;
    const title = await titleContext(kino, { kind: "tv", tmdbId }, { untilMs: untilMs - 3000 });
    const { enabled } = readSettings(kino);
    return markEpisodes(kino, out, await missingSeasons(kino, title, seasons, { enabled, untilMs }));
  } catch (e) {
    kino.log("[latino]", "availability", (e && e.code) || "error");
    return out;
  }
}

const DETAIL_FIELDS = ["title", "overview", "poster", "backdrop", "year", "genres", "rating", "runtimeMinutes"];

/** `details(ref)` (apiVersion 8): a site movie's own page -- the site's Spanish synopsis, art, genres, rating, runtime. */
export async function details(ref) {
  const kino = getKino();
  const site = parseSiteRef(ref);
  if (!site) return null; // a TMDB title: Kino's TMDB page already has all of it
  const untilMs = callDeadline(kino, "details").end;
  const { post, failed } = await sitePostResult(kino, site, { untilMs });
  const info = {};
  if (post) {
    const item = dress(kino, post);
    for (const k of DETAIL_FIELDS) if (item[k] !== undefined && item[k] !== "") info[k] = item[k];
  }
  // The TMDB id pins the title on Kino's page when the listing item had none.
  const tmdb = await tmdbIdFor(kino, site, { post, postFailed: failed, untilMs });
  if (tmdb) info.ids = { tmdb };
  return Object.keys(info).length ? info : null;
}

/** The title context for a playable ref, or null when the ref is not one; every lookup ends by `untilMs`. */
async function contextFor(kino, ref, untilMs) {
  const tmdbTitle = async (args) => {
    try {
      return await titleContext(kino, args, { untilMs });
    } catch (e) {
      kino.log("[latino]", "tmdb context", (e && e.code) || "error");
      throw tmdbFailure(kino, e);
    }
  };
  let m = /^m:(\d{1,10})$/.exec(ref);
  if (m) return tmdbTitle({ kind: "movie", tmdbId: Number(m[1]) });
  m = /^e:(\d{1,10}):(\d{1,3}):(\d{1,5})$/.exec(ref);
  if (m) return tmdbTitle({ kind: "tv", tmdbId: Number(m[1]), season: Number(m[2]), episode: Number(m[3]) });
  const site = parseSiteRef(ref);
  if (!site || site.kind !== "movie") return null; // a site series' episodes are TMDB "e:" refs
  const id = await tmdbIdFor(kino, site, { untilMs });
  if (id != null) {
    try {
      return await titleContext(kino, { kind: "movie", tmdbId: id }, { untilMs });
    } catch (e) {
      kino.log("[latino]", "tmdb context", (e && e.code) || "error");
    }
  }
  // TMDB does not know it, is down or slow: the site's own names still find it on most sources.
  return siteContext(site, await sitePost(kino, site, { untilMs }));
}

/** `resolve(ref)`: one Stream in the person's language with its other copies as lazy alternatives. */
export async function resolve(ref) {
  const kino = getKino();
  // No welcome gate here: Latino needs no catalog download, so a title opened from Kino's own pages plays right away.
  const r = String(ref || "");
  if (r.startsWith("x|")) return resolveLazy(kino, r);
  const dl = callDeadline(kino, "resolve");
  const title = await contextFor(kino, r, dl.end - RESOLVE_RESERVE_MS);
  if (!title) throw notFound(kino, "not a playable ref");
  const out = await resolveTitle(kino, title, readSettings(kino), { callMs: dl.left(), ref: r });
  // The browse screen's "Continuar viendo": a play that found a copy is remembered (its ref, or its TMDB id).
  try { standard().notePlayed(r); } catch (_) { /* never fails a play */ }
  return out;
}

// ---- the screen: the standard xuper-plugin screen (src/std) ----

// Latino delegates every hoster to kino-resolver (src/resolver.js refuses with needResolver while it is missing), so the screen is the install gate until it is installed.
let std = null;
const standard = () => (std ??= makeStandardScreen({ pluginId: "latino", snapshot: "xuper-plugin/kino-plugin-latino",
  kino: getKino(), name: "Latino", logo: LOGO, logoAspect: LOGO_ASPECT, needsResolver: true, hasSettings: true,
  tabs: [
    { id: "inicio", label: "Inicio", labelEn: "Home" },
    { id: "peliculas", label: "Películas", labelEn: "Movies" },
    { id: "series", label: "Series", labelEn: "Series" },
  ],
  loadTab: (tab) => { const kino = getKino(); return sectionPage(kino, readSettings(kino), tab, { untilMs: callDeadline(kino, "section").end }); },
}));

/**
 * The screen: std's own page for the resolver's install gate and Settings; every catalog screen is a Cine section
 * (src/ui/section.js: Inicio, Películas, Series, Seguir viendo; src/ui/menu.js: the menu), a pure view of the home data
 * that the homeTick event loads (src/data/home.js).
 */
export async function screen(ctx) {
  await null;
  const c = ctx && typeof ctx === "object" ? ctx : {};
  if ((c.route && c.route.name === "settings") || !(c.installed && c.installed[RESOLVER_REPO])) return standard().screen(c);
  // Ajustes and the resolver's install gate (above) stay open to everyone; the welcome blocks the catalog until "Ingresar".
  if (!isSupporter()) return paywallView(c);
  // a section name that is none (a stale state) is the first section, never a loading screen with no end
  const section = isSection((c.state || {}).section) ? c.state.section : "home";
  if (section === "menu") return menuView(c);
  const data = readHome();
  // what the data was read from changed meanwhile (a play wrote the history, the copy aged): the screen asks for it again, once
  // (not after a failed read: its Retry banner is there)
  const st = c.state || {};
  const stale = data && !st.homeLoad && !st.homeFailed && homeStale();
  const draw = () => sectionTree(stale ? { ...c, state: { ...st, homeLoad: true } } : c, data, section);
  if (section !== "home") return draw();
  try { return tgDecorate(draw(), c); } catch (err) { // the Telegram button and welcome: the home section only
    try { getKino().log("[latino]", "home view failed", (err && (err.code || err.message)) || "error"); } catch { /* no log */ }
    return videoclubFailed(c); // the videoclub with Retry, never an empty or a plain page
  }
}

/** A "nav.<section>" event picks a section; from a pushed Ajustes page it also pops it. */
function navigate(ev, section) {
  const state = (ev && ev.state) || {};
  const settings = ev && ev.route && ev.route.name === "settings";
  // the menu remembers where it was opened (Back returns there)
  const out = { state: { section, homeLoad: homeStale(), homeFailed: false, ...(section === "menu" ? { from: fromOf({ from: state.section === "menu" ? state.from : state.section }) } : {}) } };
  return settings ? { ...out, route: { pop: true } } : out;
}

/** Whether the welcome is what screen() draws: not over Ajustes nor the resolver gate (an event without `installed` is not over the gate). */
const welcomeShows = (e) => !(e.route && e.route.name === "settings") && !(e.installed && !e.installed[RESOLVER_REPO]);

export async function screenEvent(ev) {
  await null;
  const e = ev && typeof ev === "object" ? ev : {};
  const raw = e.name != null ? e.name : e.event;
  const name = isHomeTick(raw) ? HOME_TICK : raw;
  const state = e.state || {};
  try {
    switch (name) {
      case "pwKofi":
      case "pwCafecito": // voluntary support: the site opens through Kino's link sheet
        return { go: { url: { href: name === "pwKofi" ? KOFI : CAFECITO, title: "Latino" } } };
      case "pwEnter": // no payment required: the welcome is only an invitation
        if (!isSupporter()) enter();
        return screenEvent({ ...e, name: "open", tgAfterPaywall: true }); // the welcome picture waits for a later opening
      case "open":
        // the welcome: the TV opens on Ingresar, not on the Close (only when the welcome is what draws: not over the resolver gate)
        if (!isSupporter()) return { state: {}, ...(welcomeShows(e) ? { focus: "pwEnter" } : {}) };
        return tgOpen({ state: { homeLoad: homeStale(), homeFailed: false, vcTried: false } }, e, { id: "latino", kino: getKino(), allowWelcome: !e.tgAfterPaywall && tgPlainHome(e) });
      case HOME_TICK: {
        // videoclub.json comes in beside the home, never before it; a tick that was only for it ends here
        let extra = null;
        const w = {};
        if (state.homeForce === true || (!state.vcTried && videoclubStale())) {
          extra = ensureVideoclub(limits.loadMs);
          w.vcTried = true;
          if (!state.homeLoad && readHome() && !homeStale()) { await extra; return { state: w }; }
        }
        try { await loadHome({ force: state.homeForce === true }); await extra; return { state: { ...w, homeLoad: false, homeFailed: false, homeForce: false } }; } catch (err) {
          try { getKino().log("[latino]", "home failed", (err && (err.code || err.message)) || "error"); } catch { /* no log */ }
          await extra;
          return { state: { ...w, homeLoad: false, homeFailed: true, homeForce: false } };
        }
      }
      case "dice": { // "¿No sabes qué ver?": any title of the shelves, never the same one twice in a row
        const data = readHome();
        const vc = videoclubDesign(data);
        const shelves = !vc ? [] : vc.shelves.length ? vc.shelves : shelvesOf(vc, data);
        const pool = [...new Map(shelves.flatMap((s) => s.items).map((c) => [c.id, c])).values()].filter((c) => c.id !== state.dice);
        if (!pool.length) return { toast: { text: "Aún estamos acomodando los estantes", textEn: "Still stocking the shelves", role: "info" } };
        const c = pool[Math.floor(Math.random() * pool.length)];
        return { state: { dice: c.id }, go: { title: { ref: c.ref, kind: c.kind, id: c.id, title: c.title } } };
      }
      case PIN_YES:
      case PIN_NO: { // the "put it on your home screen" row: asked once; Add pins Kino's launcher shortcut
        try { getKino().storage.set("pin1", "1"); } catch { /* no storage: the row stays */ }
        clearTreeCache();
        return name === PIN_YES ? { state: { pinDone: 1 }, go: { addShortcut: true } } : { state: { pinDone: 1 } }; // a changed state redraws without the row
      }
      case HOME_RETRY:
        return { state: { homeLoad: true, homeFailed: false, homeForce: true, homeGen: nextHomeGen(state) } };
      case "refreshHome": // the Reload button: the snapshot is read again now
        // from the menu it goes back to the section it was opened from, which has the load timer
        return { state: { homeLoad: true, homeFailed: false, homeForce: true, homeGen: nextHomeGen(state), ...(state.section === "menu" ? { section: fromOf(state) } : {}) },
          toast: { text: "Actualizando…", textEn: "Updating…", role: "info" } };
      case "close_screen":
        return { close: true };
      default:
        if (name === "nav" && typeof e.value === "string") return screenEvent({ ...e, name: "nav." + e.value }); // the TV's tabs
        if (navSection(name)) return navigate(e, navSection(name));
        return (await standard().screenEvent(e)) || {};
    }
  } catch (err) {
    try { getKino().log("[latino]", "screenEvent", name, (err && (err.code || err.message)) || "error"); } catch { /* no log */ }
    return { state: { homeLoad: false } };
  }
}

// ---------- live: sports events ----------

// A public M3U of sports events and channels, refreshed daily upstream. Kino downloads it itself (the host is declared in
// the manifest), so the plugin only names it; its streams are on many hosts, hence `liveStreamHosts: "any"`.
export const SPORTS_LIST = "https://raw.githubusercontent.com/linhpy89/linh/refs/heads/linh/full.m3u";
const SPORTS_REFRESH_HOURS = 3;

/** `liveCategories()`: the sports list as a playlist, unless the person turned it off. */
export async function liveCategories() {
  const kino = getKino();
  if (!isSupporter()) return []; // the playlist plays without resolve(), so the welcome has to block it here
  const on = readSettings(kino).liveSports;
  if (!on) return [];
  return [{ playlist: { url: SPORTS_LIST, format: "m3u", genre: "deportes", refreshHours: SPORTS_REFRESH_HOURS } }];
}

/** `liveChannels()`: required with the channels capability; every channel comes from the playlist, none from a category. */
export async function liveChannels() {
  return { items: [] };
}

// ---------- settings form ----------

/** The person's preferences: every value setting of the form (none is required, so clearSettings may name them all). */
const PREFERENCE_KEYS = manifest.settings.filter((s) => !["section", "status", "action"].includes(s.type)).map((s) => s.key);
const PROBE_TMDB_ID = 550; // Fight Club: on every source
const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => String(vars[k]));

/** `settingsStatus()`: the "health" line, one entry per source. */
export async function settingsStatus() {
  const kino = getKino();
  return { health: healthLine(kino, readHealth(kino)) };
}

/** Phase 1 for a fixed title, past the cache, on the sources that are on; the results land in the health line. */
async function probe(kino) {
  const dl = callDeadline(kino, "action");
  const settings = readSettings(kino);
  const asked = SOURCES.filter((s) => sourceOn(settings, s.id) && (!s.kinds || s.kinds.includes("movie")));
  if (!asked.length) return { message: t("probeNone", kino) };
  let title;
  try {
    title = await titleContext(kino, { kind: "movie", tmdbId: PROBE_TMDB_ID }, { untilMs: dl.end - 10000 });
  } catch (e) {
    kino.log("[latino]", "probe tmdb", (e && e.code) || "error");
    return { message: t("probeNoTmdb", kino) };
  }
  await listEmbeds(kino, title, { enabled: normalizeSettings({ enabled: settings.enabled }).enabled, fresh: true });
  const health = readHealth(kino);
  const fail = asked.filter((s) => health[s.id] && !health[s.id].ok).length;
  return { message: fill(t("probeDone", kino), { ok: asked.length - fail, fail }) };
}

/** Removes only what can be fetched again: the embed lists (emb:*, embn:*), the site-to-TMDB matches (tmdb:*), season availability (avail:*) and the panel's per-copy records (pp:last:*). */
function clearCache(kino) {
  let n = 0;
  for (const key of kino.storage.keys()) {
    if (["emb:", "embn:", "tmdb:", "avail:", "pp:last:", "pp:latest", "pa2:"].some((p) => key.startsWith(p))) { kino.storage.remove(key); n++; }
  }
  return { message: n === 1 ? t("cacheClearedOne", kino) : fill(t("cacheCleared", kino), { n }) };
}

/** `action(key)`: the form's buttons -- probe, clearCache, resetPrefs. */
export async function action(key) {
  const kino = getKino();
  if (key === "probe") return probe(kino);
  if (key === "clearCache") return clearCache(kino);
  if (key === "resetPrefs") { clearPrefs(kino); return { message: t("prefsReset", kino), clearSettings: PREFERENCE_KEYS }; }
  return null;
}

/** `validateSettings(values)`: at least one source must stay on (sources not sent keep their defaults). */
export async function validateSettings(values) {
  const kino = getKino();
  const enabled = {};
  for (const s of SOURCES) {
    const v = values && values["src_" + s.id];
    if (typeof v === "boolean") enabled[s.id] = v;
  }
  const on = normalizeSettings({ enabled }).enabled;
  return SOURCES.some((s) => on[s.id] !== false) ? null : t("keepOneSource", kino);
}
export { panel, panelAction, playerEvent } from "./panel/index.js";
export { trailer } from "./trailer.js";

// Kino waits for every request a call left running before it delivers the call's answer (quickjs-kt joins the pending async work), so a Home that
// gave up on a slow row at its own budget was still held until that row's request ended, or retried: measured on users' devices Home ran 21-34 s
// with rows logged as "skipped: its source did not answer in time", and Kino threw the whole answer away at 20 s. Asking Kino to drop what a call
// leaves running (the prelude reads this flag after every call; Kino 0.9.55 and later, an older one ignores it) lets the answer leave at the budget.
globalThis.__kinoDropPendingFetches = true;

// std 1.7.0: the catalog door -- the author's other plugins (Da-Video) find titles here through Kino, and Kino opens and
// plays what they find in this plugin, with its own resolve.
import { catalogDoor, catalogEpisodesDoor } from "./std/catalog.js";
export const proto_catalog_search = catalogDoor(search);
export const proto_catalog_episodes = catalogEpisodesDoor(episodes);
