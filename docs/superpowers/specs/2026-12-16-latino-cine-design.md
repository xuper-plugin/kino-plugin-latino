# Latino: interfaz Cine de MegaVideo, bienvenida de apoyo y tráiler — diseño

Fecha: 2026-12-16. Repo: `C:\dev\xuper-plugin\kino-plugin-latino` (xuper-plugin/kino-plugin-latino), hoy 2.6.14, apiVersion 31.

## Intención

El dueño quiere que Latino se vea y se comporte como sus otros plugins (MegaVideo, Oleada TV, Xuper): misma interfaz
"Cine" en teléfono y en TV, misma bienvenida de apoyo voluntario y el mismo tráiler de IMDb en la ficha. La referencia
es **MegaVideo en su versión actual** (`C:\dev\kino-plugin-megavideo`, 0.5.34, commit `2cdc865`), no una versión reducida.

## Decisiones del dueño

1. **Interfaz completa de MegaVideo, en teléfono Y en TV** (no la versión ligera de Xuper). Diseño actualizado de MegaVideo
   (0.5.33: «Ver más» como titleCard con arte propio en `assets/more-*.png`, pestañas de Kino con buscar y recargar,
   scrim superior, Top 10 con números PNG, «¿Qué te provoca?», focusData/focusLogo en TV, fallback sin caps).
2. **Bienvenida de apoyo como MegaVideo, bloqueando todo**: hasta que la persona toca «Ingresar» en la pantalla de Latino,
   `home` y `search` devuelven `[]` y `resolve` lanza `permission_denied` con el mensaje de bloqueo (MegaVideo
   `src/plugin.js:136,239,481`, `src/paywall.js`). Voluntario, sin servidor ni identidad; links Ko-fi
   `https://ko-fi.com/xuperplugins` y Cafecito `https://cafecito.app/xuperpluginx`; en TV QR en vez de botones e «Ingresar»
   con el foco primero (MegaVideo `e4ddaaa`).
3. **Tráiler igual que los otros cuatro**: export `trailer(ref)`, `enhancements["40"].capabilities = ["trailer"]`, orden
   **IMDb primero, si no TMDB → `fromTmdb`** (puerta `imdb` de `kinotvapp/kino-plugin-imdb-api`), todo fallo `null`, sin timers.

## Objetivos

- Latino dibuja sus pantallas con un `src/ui/` portado de MegaVideo (teléfono y TV, mismos datos), detectando las caps de
  Kino en tiempo de ejecución (`ctx.device`, `ctx.caps`, `ctx.insets`) y degradando igual que MegaVideo sin ellas.
- El kit std (`src/std`) queda solo para la pantalla de instalación del resolver (`gateView`) y Ajustes, como en MegaVideo.
  **No se modifica el kit** (su copia maestra está en `C:\dev\xuper-plugin\_standard\src\std`).
- Bienvenida de apoyo (`src/paywall.js`) portada de MegaVideo con textos/logo/marca «Latino».
- Tráiler con datos locales primero.

## No objetivos

- No subir el apiVersion (sigue 31; las caps de pantalla de la 35 son aditivas y el tráiler va por enhancements).
- No tocar scrapers, resolver ni el protocolo `provides.catalog`.
- No crear secciones que Latino no tiene (Anime, Doramas…): el menú/nav muestra solo las de Latino.
- No widget de pantalla de inicio (MegaVideo lo tiene; no pedido).

## Anti-objetivos (fallaría aunque "funcione")

- Que la TV o el teléfono pierdan algo que hoy funciona en Latino: canales en vivo (`channels`), descargas, búsqueda
  acotada (`scopedSearch`), ajustes, gate del resolver, recargar.
- Árboles de pantalla por encima de los límites de Kino (600 nodos, 24 animados) o con medidas fuera de la escala de Kino.
- Pedir red extra en cada foco o cada dibujo (logos e ids deben venir del snapshot).
- Firmar con una llave que no sea la de xuper-plugin (authorKey `6693946b…`, huella E04E-EA25-1A34-290E).

## Restricciones

- Sandbox de Kino sin `setTimeout`/`clearTimeout`.
- Arte de «Ver más» por https en `raw.githubusercontent.com/xuper-plugin/kino-plugin-latino/main/assets/` (Kino no muestra
  `data:` en pósters); ese host debe estar en `hosts`. Los PNG de scrim/números siguen el `scripts/render-ui-art.mjs` de MegaVideo.
- Los pósters/fondos de Latino vienen de los sitios (lamovie, etc.); `image.tmdb.org` hoy NO está en `hosts`: agregarlo si los
  logos/fondos TMDB lo requieren.
- El SDK de Latino llega a la API 34 y no conoce `focusDetails` ni `trailer`: se sincroniza `sdk/`, `contract.json` y
  `kino.d.ts` con los de MegaVideo (ya en API 40). Allí el shim nuevo trae `kino.catalog.importFile`; revisar tests.
- Tests: `node --test test/*.test.mjs`; build esbuild a `plugin.js`; firma Ed25519 del manifest sobre el `plugin.js` final
  (`node sdk/seal.mjs --sign --repo xuper-plugin/kino-plugin-latino --manifest kino-plugin.json --key C:/dev/xuper-plugin-author-key.pem`
  si el seal del SDK nuevo lo soporta; nunca leer el .pem).

## Enfoques considerados

- **A. Versión ligera de Xuper** (`tvView.js` + `tvArt.js`, ~100 líneas, solo TV, dentro del kit std): rápida y de bajo
  riesgo, pero sin Top 10, ánimos, nav propia ni rediseño del teléfono. **Descartada por el dueño.**
- **B. Interfaz Cine completa de MegaVideo para teléfono y TV** (`src/ui/*`, ~730 líneas + adaptador de datos): igual a
  MegaVideo, más trabajo. **Elegida por el dueño.**
- **C. Reescribir el kit std para que todos los plugins std ganen la interfaz Cine**: mayor alcance, toca otros plugins.
  No pedida.

## Cómo (lo decidido)

### 1. SDK
Copiar `sdk/`, `contract.json`, `kino.d.ts` de MegaVideo. Tests verdes.

### 2. Snapshot (`scripts/home-snapshot.mjs`, corre cada 6 h en GitHub Actions con `KINO_TMDB_KEY`)
Agregar por tarjeta, cuando TMDB lo da: `ids.imdb` (external_ids) y el logo del título (imagen de logo TMDB, la misma
regla que usa MegaVideo para sus logos). Lo que ya trae (`ids.tmdb`, slides) se mantiene. Regenerar `home/*.json` local
para los tests (no hace falta publicarlo: la Action lo hace).

### 3. Interfaz Cine (`src/ui/*` + adaptador)
- Portar `src/ui/{shell,home,tv,section,rows,hero,menu,caps,art,brand}.js` y `assets/` de MegaVideo, con marca «LATINO».
- Escribir el adaptador de datos de Latino → `HomeData` de MegaVideo (`src/data/home.js` de MegaVideo es la referencia):
  secciones Inicio / Películas / Series desde `home/{inicio,peliculas,series}.json` (y su carga en vivo si el snapshot
  falla), filas y slides del snapshot, «Seguir viendo» desde el historial de Kino si MegaVideo lo toma de ahí, Top 10 desde la
  fila que Latino tenga de populares/tendencias (si no hay, la sección se omite), «¿Qué te provoca?» desde los géneros de
  Latino (`genre:` refs), «Ver más» → `go.browse` con las refs `latest:`/`genre:` existentes, TV en vivo si Latino la
  muestra hoy en su pantalla.
- `src/plugin.js`: `screen`/`screenEvent` enrutan a `src/ui` salvo el gate del resolver y Ajustes, que siguen en std.
- Tests portados de MegaVideo (`ui-home-tv`, `ui-shell`, `ui-sections`, `ui-art`) adaptados, con `checkScreenTree` a
  apiVersion 35 y conteo de nodos.

### 4. Bienvenida de apoyo
Portar `src/paywall.js` + `test/paywall.test.mjs` + el `preload` que marca supporter en los demás tests; bloqueo de
`home`/`search`/`resolve` como MegaVideo; `open` → foco `pwEnter`.

### 5. Tráiler
`src/trailer.js`: refs `m:<tmdb>`/`s:<tmdb>` → buscar `ids.imdb` en el snapshot local por ref/tmdb; si no, `fromTmdb` con el
tmdb de la ref; refs `lm:`/`hs:` → tmdb del match guardado (`kino.storage` `tmdb:<site>:<post>`, `src/match.js:97`) y su
imdb del snapshot si está; `e:` y `x|`, `latest:`, `genre:`, live → `null`. Manifest: `consumes.imdb`, sumar
`kinotvapp/kino-plugin-imdb-api` a `bundles` (junto a kino-resolver), `enhancements["40"]`, host `imdb-video.media-imdb.com`.

### 6. Cierre
Versión **2.7.0** (manifest, package si aplica, CHANGELOG — que hoy se quedó en 2.6.13), build, firma, `npm test`,
`npm run validate` con el SDK nuevo. Commit/push solo cuando el dueño lo pida, como xuper-plugin.

## Respuestas a la revisión del constructor (decisiones del líder, revisables por el dueño)

1. **Secciones y «Ver más»**: las secciones Inicio/Películas/Series muestran las filas del snapshot (o su carga en vivo).
   «Ver más» es `go.browse` a la ref de la fila (`latest:`/`genre:`), que Latino ya pagina con su `browse` (Kino lo
   pinta como grilla). No se construye una capa de datos paginada nueva.
2. **Top 10** (decisión del líder): el script del snapshot ordena por popularidad de TMDB los títulos que Latino YA tiene
   en sus filas (con `ids.tmdb`) y guarda los 10 primeros como una fila `top10` por pestaña (Inicio mezcla, Películas solo
   películas, Series solo series). Así el Top 10 solo muestra títulos que Latino puede reproducir. Sin datos, se omite.
3. **Tarjetas sin `ids`**: se conservan (se reproducen igual); simplemente no tienen logo ni tráiler.
4. **Seguir viendo**: se porta el mecanismo de MegaVideo si guarda el historial localmente al reproducir (resolve). Si
   depende de algo que Latino no tiene (catálogo local), la fila se omite.
5. **TV en vivo**: la capacidad `channels` se mantiene (Kino la muestra en su sección nativa de TV en vivo). Si la pantalla
   std de Latino muestra hoy una entrada de en vivo, la Cine conserva una entrada equivalente en el menú/nav.
6. **Kino viejo / sin caps**: mismo comportamiento que MegaVideo: la Cine degrada a AppBar + fondo fijo sin insets; no se
   vuelve a std.
7. **`image.tmdb.org`**: se agrega a `hosts` (logos y fondos TMDB).
8. **Firma**: el `sdk/seal.mjs` de MegaVideo acepta `--sign --key` (se usó hoy en MegaVideo, Oleada TV y TeleLatino TV).

## A criterio del constructor

- Cómo partir el adaptador y qué nombres usar; qué piezas de MegaVideo se copian tal cual y cuáles se adaptan.
- Textos exactos de la bienvenida (sobre la base de MegaVideo, cambiando la marca).
- Si TV en vivo entra como sección del nav o como fila, según cómo la muestre Latino hoy.
- Cantidad de filas por sección para no pasar de los 600 nodos (MegaVideo/Oleada recortan para quedar < 560).
