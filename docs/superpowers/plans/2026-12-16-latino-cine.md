# Latino Cine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Latino 2.7.0 con la interfaz Cine de MegaVideo (teléfono y TV), la bienvenida de apoyo que bloquea todo hasta «Ingresar», y el tráiler de IMDb.

**Architecture:** Se porta `src/ui/*` + `src/paywall.js` de MegaVideo (`C:\dev\kino-plugin-megavideo`, commit `2cdc865`) y se escribe un adaptador `src/data/home.js` que convierte el snapshot de Latino (`home/{inicio,peliculas,series}.json`) al `HomeData` de MegaVideo. El kit std queda solo para el gate del resolver y Ajustes. El snapshot (Action cada 6 h) gana `ids.imdb`, `logo` y una fila `top10`.

**Tech Stack:** JavaScript ESM, esbuild → `plugin.js`, `node --test test/*.test.mjs`, SDK de Kino (`sdk/`, `contract.json`, `kino.d.ts`).

**Spec:** `docs/superpowers/specs/2026-12-16-latino-cine-design.md`

## Global Constraints

- apiVersion sigue **31**; tráiler por `enhancements: {"40": {"capabilities": ["trailer"]}}`.
- Sin `setTimeout`/`clearTimeout` en `src/` (el sandbox de Kino no los tiene).
- No modificar `src/std/*` (copia maestra en `C:\dev\xuper-plugin\_standard\src\std`).
- Árboles de pantalla ≤ 600 nodos y ≤ 24 animados; medidas con `snap`/`sp` de `src/ui/shell.js`.
- Arte de «Ver más»: `https://raw.githubusercontent.com/xuper-plugin/kino-plugin-latino/main/assets/more-{poster,backdrop}.png`.
- Links de apoyo: `https://ko-fi.com/xuperplugins`, `https://cafecito.app/xuperpluginx`; clave de storage `supporter`.
- Puerta de tráiler: `consumes.imdb = { repo: "kinotvapp/kino-plugin-imdb-api", door: "imdb", calls: ["fromTmdb","trailer"] }`.
- Firma: `node sdk/seal.mjs --sign --repo xuper-plugin/kino-plugin-latino --manifest kino-plugin.json --key C:/dev/xuper-plugin-author-key.pem`; `signature.authorKey` = `6693946bd5c56196960959c4b9665fad5094374bcb85ddb282f8bf762c835263`. Nunca leer el .pem.
- Versión final **2.7.0**. Sin commit a `main` ni push hasta que el dueño lo pida; commits locales en la rama de integración `feat/cine`.

## Review Focus

1. **Primer arranque sin snapshot ni red** (home/*.json no llega): la Cine muestra esqueleto + reintento, nunca un árbol inválido ni excepción. → test en Task 3.
2. **Muchas filas** (snapshot con 20+ filas por pestaña): TV y teléfono quedan < 600 nodos. → test en Task 3.
3. **Tarjeta sin `ids`, sin `backdrop` o sin `logo`** (p.ej. filas `g-kids-tv`): se dibuja; sin `focusData.logo`; `trailer` da `null`. → tests en Task 3 y Task 5.
4. **Sin marca `supporter`**: `home()`/`search()` → `[]`, `resolve()` lanza `permission_denied` con el mensaje de bloqueo; Ajustes y el gate del resolver siguen alcanzables. → test en Task 4.
5. **Kino sin caps** (`ctx.caps` ausente, teléfono y TV): shell degradado de MegaVideo, ningún nodo con `focusData`. → test en Task 3.

---

## Olas

- **Ola 1 (paralelo, worktrees):** Task 1 (SDK) ‖ Task 2 (snapshot).
- **Ola 2:** Task 3 (Cine + adaptador), sobre Task 1 y la interfaz de Task 2.
- **Ola 3 (secuencial, mismo implementador):** Task 4 (bienvenida) → Task 5 (tráiler) → Task 6 (release).

---

### Task 1: SDK a la API 40

**Files:**
- Modify: `sdk/*`, `contract.json`, `kino.d.ts` (copias de `C:\dev\kino-plugin-megavideo`)
- Modify (solo si el shim nuevo rompe algo): tests existentes / `test/preload.mjs` si existe

**Interfaces:**
- Produces: `sdk/screen.mjs` con `checkScreenTree(tree, lang, _, {apiVersion})` que conoce `focusData`/`focusSlot`/`titleCard`; `sdk/kino-shim.mjs` `createKino(manifest, opts)`; `contract.json` con `maxApiVersion` 40.

- [ ] **Step 1:** Copiar los tres desde MegaVideo (no copiar archivos que Latino no tenga salvo que el sdk nuevo los importe).
- [ ] **Step 2:** `npm test` → si falla, corregir en tests (no en `src/`), como hizo MegaVideo con `importFile` (`test/preload.mjs`). Expected: 0 fail.
- [ ] **Step 3:** `npm run validate` → `✓ Kino would accept this plugin`.
- [ ] **Step 4:** Commit `chore(sdk): SDK de Kino a la API 40 (como MegaVideo)`.

### Task 2: Snapshot con imdb, logo y Top 10

**Files:**
- Modify: `scripts/home-snapshot.mjs`
- Test: `test/home-snapshot.test.mjs` (crear si no existe; TMDB mockeado, sin red)

**Interfaces:**
- Produces (forma del snapshot que consumen Task 3 y Task 5): cada item puede traer `ids: { tmdb?: number, imdb?: string /*^tt\d{5,10}$*/ }` y `logo?: string` (https `image.tmdb.org/t/p/w500/...png`); cada `home/<tab>.json` puede traer una fila `{ id: "top10", title: "Top 10", items: [...10] }` como **primera** fila, con items copiados de las otras filas del mismo tab (sin duplicar por `ref`), ordenados por `popularity` de TMDB desc; `inicio` mezcla, `peliculas` solo `kind:"movie"`, `series` solo `kind:"series"`. Campos existentes intactos.

- [ ] **Step 1: Tests que fallan:** `adds imdb from external_ids`, `adds logo (es, luego en, luego null)`, `top10 first, ≤10, sorted by popularity, only titles already in the tab`, `items without tmdb untouched`, `no key → files as today (no imdb/logo/top10)`.
- [ ] **Step 2:** Correrlos → FAIL.
- [ ] **Step 3:** Implementar con las llamadas TMDB que el script ya hace (añadir `append_to_response=external_ids,images` con `include_image_language=es,en,null`), cacheando por tmdb id dentro de la corrida.
- [ ] **Step 4:** Tests → PASS; `npm test` completo verde.
- [ ] **Step 5:** Commit `feat(snapshot): imdb, logo y Top 10 por pestaña`.

### Task 3: Interfaz Cine + adaptador de datos

**Files:**
- Create: `src/ui/{shell,home,tv,section,rows,hero,menu,caps,art,brand}.js` (portados de MegaVideo), `src/data/home.js` (adaptador propio), `assets/more-poster.png`, `assets/more-backdrop.png` (+ wordmark LATINO si brand lo usa)
- Modify: `src/plugin.js` (solo `screen`/`screenEvent` y su enrutado; std sigue para gate del resolver y Ajustes), `kino-plugin.json` (`hosts` + `image.tmdb.org` y `raw.githubusercontent.com` si faltan)
- Test: `test/ui-home-tv.test.mjs`, `test/ui-shell.test.mjs`, `test/ui-sections.test.mjs` (portados/adaptados de MegaVideo)

**Interfaces:**
- Consumes: Task 1 (`checkScreenTree`, `createKino`); forma del snapshot de Task 2.
- Produces:
  - `src/data/home.js`: `readHome(): HomeData|null` (síncrono), `homeStale(): boolean`, `loadHome(): Promise<HomeData>`, `resetHome(): void`, y **`localIds(ref: string): {imdb?: string, tmdb?: number} | null`** (síncrono, sin red, desde los datos cargados/guardados) para Task 5. `HomeData` con la misma forma que MegaVideo (`{at, seenAt, hidden, rows: HomeRow[], fresh, genre, logo?, ...}`), `HomeRow = {id, title, titleEn?, ref?, items}`; filas del snapshot por pestaña, `top10` → lo que MegaVideo usa para Top 10, «Ver más» de cada fila → `go.browse` con su `ref` (`latest:`/`genre:`).
  - Secciones del nav: solo Inicio / Películas / Series (+ En vivo si la pantalla std de Latino lo muestra hoy) + Buscar + menú/Ajustes.

- [ ] **Step 1: Tests que fallan** (adaptar los de MegaVideo): árbol válido con `checkScreenTree(...,{apiVersion:35})` en teléfono y TV, con y sin caps (`immersive`,`focusDetails`,`focusLogo`); TV con `focusDetails` → cada tarjeta es `titleCard` con `focusData {backdrop,title,subtitle,ref,kind,id,logo?}`; «Ver más» última tarjeta con arte https y `go.browse`; Top 10 presente si hay fila `top10`, ausente si no; `localIds("m:603")` lee el snapshot; **Review Focus 1, 2, 3, 5**.
- [ ] **Step 2:** Correr → FAIL.
- [ ] **Step 3:** Portar `src/ui/*` y escribir `src/data/home.js` (carga los tres `home/*.json` como hoy lo hace std, en vivo como respaldo; guarda copia en `kino.storage`); recortar filas para quedar < 560 nodos; cablear `screen`/`screenEvent`. «Seguir viendo»: portar el historial local de MegaVideo (`seenList`/`seenSpec` en su `src/data/rows.js`) solo si se alimenta desde `resolve` sin catálogo local; si no, omitir la fila y anotarlo en el reporte.
- [ ] **Step 4:** Tests → PASS; `npm test` completo verde; `node sdk/run.mjs --device tv . screen` y sin `--device` dibujan sin error.
- [ ] **Step 5:** Commit `feat(ui): interfaz Cine de MegaVideo en teléfono y TV`.

### Task 4: Bienvenida de apoyo (bloquea todo)

**Files:**
- Create: `src/paywall.js` (de MegaVideo, marca Latino; `BLOCKED = { es: "Abre Latino desde el menú de Kino para empezar.", en: "Open Latino from Kino's menu to start." }`), `test/paywall.test.mjs`
- Modify: `src/plugin.js` (`home`, `search`, `resolve`, `screen`, `screenEvent` como MegaVideo `src/plugin.js:136,239,481,625`), `test/preload.mjs` (marca `supporter` salvo `globalThis.__realSupporter`, como MegaVideo; crearlo y registrarlo en el script de test si no existe)

**Interfaces:**
- Produces: `isSupporter(): boolean`, `enter(): void`, `paywallView(ctx)`, eventos `pwEnter`/`pwKofi`/`pwCafecito`; `open` → `focus: "pwEnter"`.

- [ ] **Step 1: Tests que fallan:** los de MegaVideo `test/paywall.test.mjs` adaptados + **Review Focus 4** (Ajustes y gate del resolver alcanzables sin `supporter`).
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS + `npm test` verde.
- [ ] **Step 5:** Commit `feat: bienvenida de apoyo como MegaVideo`.

### Task 5: Tráiler

**Files:**
- Create: `src/trailer.js`, `test/trailer.test.mjs`
- Modify: `src/plugin.js` (`export { trailer } from "./trailer.js"` o wrapper con la convención del archivo), `kino-plugin.json` (`consumes.imdb`, `bundles` += `kinotvapp/kino-plugin-imdb-api` junto a kino-resolver, `enhancements["40"]`, `hosts` += `imdb-video.media-imdb.com`)

**Interfaces:**
- Consumes: `localIds(ref)` de Task 3; `kino.storage` `tmdb:<site>:<post>` (`src/match.js:97`).
- Produces: `trailer(ref: string): Promise<KinoTrailer|null>`.

- [ ] **Step 1: Tests que fallan:** `m:<tmdb>` con imdb en snapshot → solo `trailer({id})`; sin imdb → `fromTmdb({tmdb, kind:"movie"})`; `s:` → `kind:"series"`; `lm:`/`hs:` con match guardado → tmdb del match; `e:`, `x|`, `latest:`, `genre:`, live → `null`; puerta lanza `provider_missing` / devuelve null / throw → `null`; sin `setTimeout` en `globalThis` funciona; **Review Focus 3**.
- [ ] **Step 2:** FAIL. **Step 3:** implementar (normalizar como `C:\dev\kino-plugin-megavideo\src\trailer.js`). **Step 4:** PASS + `npm test` verde.
- [ ] **Step 5:** Commit `feat: tráiler de IMDb en la ficha`.

### Task 6: Release 2.7.0

**Files:** `kino-plugin.json` (version), `package.json` (si tiene version), `CHANGELOG.md` (2.6.14 y 2.7.0), `plugin.js` (build)

- [ ] **Step 1:** Versión 2.7.0; CHANGELOG.
- [ ] **Step 2:** `npm run build`; firmar (Global Constraints); `authorKey` igual.
- [ ] **Step 3:** `npm test` → 0 fail; `npm run validate` → `✓ Kino would accept this plugin` y menciona `enhancements 40 … trailer`.
- [ ] **Step 4:** Commit `Latino 2.7.0: interfaz Cine, bienvenida de apoyo y tráiler`.
