// The title's trailer, from API KIMDb (door "imdb"): the snapshot's IMDb id first, else the TMDB id -> fromTmdb. Any failure is null.
import { localIds } from "./data/home.js";
import { parseSiteRef, tmdbIdFor } from "./match.js";

const TT = /^tt\d{5,10}$/;
const MATCH_MS = 4000; // a site title's TMDB match gets this long; Kino ends the whole call at 10 s

async function lookup(ref) {
  const kino = globalThis.kino;
  const r = String(ref || "");
  const t = /^([ms]):(\d{1,10})$/.exec(r);
  const site = t ? null : parseSiteRef(r);
  if (!t && !site) return null; // episodes, lazy copies, browse pages and live refs have no trailer
  const ids = localIds(r) || {};
  let id = TT.test(String(ids.imdb || "")) ? ids.imdb : null;
  if (!id) {
    const tmdb = t ? Number(ids.tmdb || t[2]) : Number(ids.tmdb) || await tmdbIdFor(kino, site, { untilMs: Date.now() + MATCH_MS });
    if (!(tmdb > 0)) return null;
    const kind = (t ? t[1] === "s" : site.kind === "tv") ? "series" : "movie";
    const f = await kino.plugins.call("imdb", "fromTmdb", { tmdb, kind });
    id = f && f.id;
  }
  if (!id) return null;
  const a = await kino.plugins.call("imdb", "trailer", { id });
  if (!a) return null;
  const sources = Array.isArray(a.sources) && a.sources.length ? a.sources : a.url ? [{ url: a.url, ...(a.mime ? { mime: a.mime } : {}) }] : [];
  if (!sources.length) return null;
  return {
    sources,
    ...(Number(a.expiresInSeconds) > 0 ? { expiresInSeconds: Number(a.expiresInSeconds) } : {}),
    ...(a.thumbnail ? { thumbnail: a.thumbnail } : {}),
    ...(a.name ? { title: a.name } : {}),
  };
}

// No own time cap: Kino's sandbox has no setTimeout, and Kino ends the call at 10 s (a timeout is just no trailer).
export async function trailer(ref) {
  try { return await lookup(ref); } catch { return null; }
}
