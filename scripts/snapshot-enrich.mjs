// TMDB enrichment of the home snapshot: imdb id, title logo and the "Top 10" row. Pure of the network: `fetchFn` is injected.
const IMG = "https://image.tmdb.org/t/p/w500";

/** Logo path from TMDB images.logos: es, then en, then no language; png only. */
export function pickLogo(logos) {
  const l = (Array.isArray(logos) ? logos : []).filter((x) => x && typeof x.file_path === "string" && /\.png$/i.test(x.file_path));
  for (const lang of ["es", "en", null]) {
    const f = l.find((x) => (x.iso_639_1 || null) === lang);
    if (f) return IMG + f.file_path;
  }
  return null;
}

/** details(tmdbId, "movie"|"series") -> { imdb?, logo?, popularity } | null, cached per run. */
export function makeDetails({ key, fetchFn = fetch, log = () => {} }) {
  const cache = new Map();
  return async (id, type) => {
    const k = type + ":" + id;
    if (cache.has(k)) return cache.get(k);
    let out = null;
    try {
      const q = new URLSearchParams({ api_key: key, language: "es-MX", append_to_response: "external_ids,images", include_image_language: "es,en,null" });
      const r = await fetchFn(`https://api.themoviedb.org/3/${type === "series" ? "tv" : "movie"}/${id}?${q}`, { signal: AbortSignal.timeout(10000) });
      if (r.ok) {
        const j = await r.json();
        const imdb = (j.external_ids && j.external_ids.imdb_id) || j.imdb_id;
        const logo = pickLogo(j.images && j.images.logos);
        out = { popularity: Number(j.popularity) || 0, ...(/^tt\d{5,10}$/.test(imdb || "") ? { imdb } : {}), ...(logo ? { logo } : {}) };
      }
    } catch (e) { log("TMDB: " + String((e && e.message) || e).split(key).join("***").slice(0, 120)); }
    cache.set(k, out);
    return out;
  };
}

/** Adds ids.imdb and logo to every card with a tmdb id, and a Top 10 row first (cards of this tab only, by popularity). */
export async function enrichRows(rows, { details, tabId, typeOf }) {
  const cards = new Map(); // tmdb id + type -> details
  const todo = new Map();
  for (const r of rows) for (const c of r.items) if (c.ids && c.ids.tmdb) todo.set(typeOf(c) + ":" + c.ids.tmdb, [c.ids.tmdb, typeOf(c)]);
  const list = [...todo.entries()];
  for (let i = 0; i < list.length; i += 8) await Promise.all(list.slice(i, i + 8).map(async ([k, [id, t]]) => cards.set(k, await details(id, t))));
  const dress = (c) => {
    const d = c.ids && c.ids.tmdb && cards.get(typeOf(c) + ":" + c.ids.tmdb);
    return d ? { ...c, ids: { ...c.ids, ...(d.imdb ? { imdb: d.imdb } : {}) }, ...(d.logo ? { logo: d.logo } : {}) } : c;
  };
  const out = rows.map((r) => ({ ...r, items: r.items.map(dress) }));
  const kind = tabId === "peliculas" ? "movie" : tabId === "series" ? "series" : null;
  const seen = new Set();
  const pool = [];
  for (const r of out) {
    if (r.hidden) continue;
    for (const c of r.items) {
      const d = c.ids && c.ids.tmdb && cards.get(typeOf(c) + ":" + c.ids.tmdb);
      if (!d || c.adult === true || (kind && typeOf(c) !== kind) || seen.has(typeOf(c) + ":" + c.ids.tmdb)) continue; // one film listed under two refs (lm:/hs:) counts once
      seen.add(typeOf(c) + ":" + c.ids.tmdb);
      pool.push([d.popularity, c]);
    }
  }
  const top = pool.sort((a, b) => b[0] - a[0]).slice(0, 10).map((p) => p[1]);
  return top.length ? [{ id: "top10", title: "Top 10", items: top }, ...out] : out;
}
