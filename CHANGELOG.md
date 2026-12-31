# Changelog

## 2.9.2

- On the TV, back from a title opened in Películas, Series or any other row page returns to the card that opened it, not to the first one; the same for "Ver más", the top 10 and the moods

## 2.9.1

- The Home is always "El videoclub del barrio": it loads with its own shelves in grey, and with no `home/videoclub.json` (first run, a failed download) it is built from the Home's rows. With nothing to show, the same page with one sentence and "Reintentar". The plain Home is gone
- The kept copy no longer expires and an empty file never replaces a good one; a copy too big to keep is asked for again instead of leaving the Home without it for 3 hours
- "Ver más" on every shelf that comes from a row

## 2.9.0

- New Home, "El videoclub del barrio", on the phone and on the TV: the neon sign, the counter with the most watched, wooden shelves (Las más vistas, Doblajes que no se olvidan, horror, kids, anime, the 90s, Korea...) and a dice that picks one for you. Its titles come from home/videoclub.json, written every 6 hours; without it, the Home as before
- On the TV the focus opens on "Ver en latino", keeps the column going up and down and comes back to the title that was opened; no floating Telegram button there
- The welcome is a membership card with "Ingresar ahora"; on the TV with bigger QR codes, and the Telegram picture in the middle. Coming in is free, as always
- One line to pin Latino to the phone's home screen; on a Kino that knows it, the Home stays upright on a phone

## 2.8.0

- Telegram (std 1.12.0), behind the owner's remote switch: a welcome picture once per device (TV: QR; phone: tap or Join) and a Telegram floating button on the home

## 2.7.1

- Fetches from any public https host ("fetchHosts": "any"): a source that moves domain no longer asks for each new host
- Seriesflix moved to seriesflixhd.homes and PelisPlusHD to ww6.pelisplushd.to
- Playing no longer needs the welcome first: a title opened from Kino's own pages (Continuar viendo, other plugins) plays right away; home, search and live sports still wait for "Ingresar"

## 2.7.0

- Cine interface on phone and TV, like MegaVideo: Top 10, «¿Qué te provoca?», title logos and "Ver más" cards (SDK to API 40)
- Welcome/support screen (Ko-fi / Cafecito) that blocks home, search, play and live sports until "Ingresar"
- IMDb trailer on the title page
- The Home snapshot now carries imdb ids, logos and the Top 10

## 2.6.14

- Installs Kino Resolver together with the plugin (bundles) (apiVersion 31)

## 2.6.13

- The catalog door also lists a series' episodes, for the author's other plugins (std 1.10.1)

## 2.6.12

- Home: a row of the site's kids series, filed under Infantil (the Películas and Series rows were already typed; LaMovie has no anime listing to add)

## 2.6.11

- Netu/Waaw no longer appears among the servers (std 1.9.3)

## 2.6.10

- Servers ordered by how well each hoster plays (kino-resolver's ranking) (std 1.9.2)

## 2.6.9

- A rich Home that opens at once: a ready slider (TMDB backdrops and synopses) and at least 4 rows, from a snapshot in this repository refreshed every 6 hours (the site only as a fallback) (std 1.8.1)

## 2.6.8

- Back arrow instead of the X: leaving goes back to where you came from (std 1.7.1)

## 2.6.7

- Catalog door: Da-Video finds titles here (std 1.7.0)

## 2.6.6

- Kino's own settings form shows again in Ajustes (settingsIn both); Retry keeps the queued work (std 1.6.2)

## 2.6.5

- Back closes the search box (the screen declares onBack while searching) instead of the whole screen (std 1.6.1)

## 2.6.4

- Tabs load again: the previous version used a timer Kino does not have, so every tab failed; a tab Kino cut short now offers Retry (std 1.6.0)

## 2.6.3

- Back closes the search box instead of the screen; a tab that takes too long offers Retry instead of skeletons; fewer TMDB lookups per tick (std 1.6.0)

## 2.6.2

- The standard screen catches up: a hero from TMDB backdrops when the site has none, TMDB lookups three at a time, one card shape per rail, a row's English title (std 1.5.1)

## 2.6.1

- Cards get their TMDB id again and slides their title logo (std 1.3.0): std 1.1.0 had stopped every TMDB lookup.

## 2.6.0

- The standard xuper-plugin screen (src/std 1.1.0): one bar with the logo and the name, Buscar (the words go to Kino's own search) and Ajustes (Kino's own form of the settings, and the donation); a hero of slides; cards and slides open Kino's own title page. The plugin's own title and search pages are gone. apiVersion 30 (Kino 0.9.91).

## 2.4.7

- Home (and every call) leaves at its own budget: Kino waits for every request a call left running before it delivers the answer, so a Home that skipped a slow row was still held until that request ended or retried (measured on users' devices: Home ran 21-34 s with rows logged as skipped, and Kino threw the answer away at 20 s). The plugin now asks Kino to drop what a call leaves running (`globalThis.__kinoDropPendingFetches = true`, read by Kino 0.9.55 and later; an older Kino ignores it), with a test (`test/dropFetches.test.mjs`).

## 2.4.6

- Seriesflix works again: the site moved from seriesflixhd.pw to seriesflixhd.boats (every old name redirects there and Kino checks every hop, so the new origin is declared and asked directly).

## 2.4.5

- Faster opening: the Inicio tab is drawn at once from the rows Home already kept, and a tab's kept copy is shown for up to 7 days (refreshed behind) instead of falling back to skeletons after 12 hours.

## 2.4.4

- The title page's banner is a slider of the title's pictures (TMDB backdrops) when there is more than one.
- The cast circles show the actors' photos (Kino's answer carries only their names; the photos come from TMDB's credits).
- The episodes' pictures have rounded corners.
- Inicio's slider also goes edge to edge, right under the bar.

## 2.4.3

- The title page's banner goes edge to edge (to the sides and right under the bar) instead of sitting inside the page's margin.

## 2.4.2

- Fix: a card of the list opens the new title page on every Kino that reads screens. The rows and the search grid are now drawn card by card, each with its own tap, instead of Kino's row component (whose items cannot open a page of the plugin's own); each row keeps its "Ver más".

## 2.4.1

- Fix: the title page opens for the catalog's own titles too (their refs are not TMDB ones): it asks Kino for the title by its TMDB id when the card has one, else by its name and year, and a title Kino cannot match shows a retry and "Ver en Kino".

## 2.4.0

- The browse screen has its own title page: a card, a slide or a result opens a banner with the title's logo, its facts, synopsis, cast, the seasons with every episode and its still, and similar titles. Back returns to the list. Kino's own page stays one press away ("Más opciones" on a movie, "Ver episodios" on a series, and an episode), where the player's sources, favourites, lists and downloads live. A title that is not a TMDB one keeps opening Kino's page.

## 2.3.1

- Fix: the browse screen's featured slider no longer closes the app on Kino 0.9.81. Its pager keeps the number of slides of its first drawing, and the screen went from the kept copy (4 slides) to the fresh page (up to 6). The slider's key now carries its slide count, so a different count is a new pager, and the kept copy keeps every slide.

## 2.3.0

- On a Kino that reads screens (the manifest's `enhancements."14"` and `"19"`), the Latino entry in the menu opens the plugin's own browse screen: one bar with its logo, tabs Inicio / Películas / Series, a featured slider (up to 6 titles with picture and synopsis, turning every 6 s), Kino's rails with «Ver más», and «Continuar viendo» (the titles played through Latino, by ref or TMDB id).
- It paints at once from the copy it keeps of each tab (12 h) and shows skeletons while a tab is not in; a timer then loads one tab per tick, the one in view first (on a TV only the one in view), so a slow source never holds the others back.
- The floating search button opens a search page of the plugin (skeletons, then a grid; the empty page paints what earlier searches found). An older Kino keeps the section it always had.

## 2.2.0

- New: a live sports list in the Live tab. Latino now names a public M3U of sports events and sports channels that is
  updated every day; Kino downloads it, groups it and refreshes it every 3 hours. A new setting, "Live sports events"
  (on by default), hides it. It adds the `channels` capability, `liveStreamHosts: "any"` (the list's streams are on many
  hosts) and the host raw.githubusercontent.com, so the update asks for approval.
  / Nuevo: una lista de deportes en vivo en la pestaña En vivo. Latino nombra un M3U público de eventos y canales
  deportivos que se actualiza a diario; Kino lo descarga, lo agrupa y lo refresca cada 3 horas. Un ajuste nuevo,
  "Eventos deportivos en vivo" (activo por defecto), lo oculta. Añade la capacidad `channels`, `liveStreamHosts: "any"`
  (los streams de la lista están en muchos hosts) y el host raw.githubusercontent.com, así que la actualización pide aprobación.

## 2.1.7

- Fix: a series is not offered as a film. TMDB lists a series' cinema or premiere screenings as films of their own ("Dragon Ball
  Daima", 1 h 14 min; "Dragon Ball Z Kai", episodes 1-4 shown in cinemas) and the search showed them first, as "Movie", beside
  the series (or instead of it, when a person typed the name). A film is now left out when a series has exactly its title and
  it is that series' screening: it came the same year, has no synopsis, or its synopsis speaks of episodes or a season. A real film that shares a
  series' name stays. The extra series search added in 2.1.6 is gone: the series were already in the answer.
  / Arreglo: una serie ya no se ofrece como película. TMDB lista como películas las proyecciones de cine de una serie ("Dragon
  Ball Daima", "Dragon Ball Z Kai") y la búsqueda las mostraba primero, como "Película". Ahora se descarta la película cuando
  hay una serie con exactamente su título y es su proyección (del mismo año, sin sinopsis, o con una sinopsis que habla de
  episodios o de una temporada); una película real con el nombre de una serie se queda. Se quitó la búsqueda extra de series de la 2.1.6: las series ya venían.

## 2.1.6

- Fix: a search finds the series of a franchise again. TMDB's mixed search answers one page of 20 and a franchise's films crowd
  the series out of it: "dragon ball" listed Daima and Z Kai only as their cinema screenings ("Movie", 1 h 14 min), never as the
  series with its episodes. The series search now runs beside it and the series it finds that the mixed page left out are added
  after; if it fails, the mixed page answers alone as before.
  / Arreglo: la búsqueda vuelve a traer las series de una franquicia. La búsqueda mixta de TMDB responde una página de 20 y las
  películas de una franquicia desplazan a las series: "dragon ball" mostraba Daima y Z Kai solo como sus proyecciones de cine
  ("Película", 1 h 14 min), nunca como la serie con sus episodios. Ahora la búsqueda de series corre a la par y se agregan, al
  final, las series que la página mixta dejó fuera; si falla, responde la mixta sola como antes.

## 2.1.5

- Fix: TioPlus finds series and movies with a title of several words again ("Stranger Things", "Breaking Bad", "The Last of Us").
  Its search page returns no results for them unless the query ends in a space; one-word titles worked either way, so only
  those were opening. The search now always ends in a space.
  / Arreglo: TioPlus vuelve a encontrar títulos de varias palabras. Su buscador no devuelve nada si la consulta no termina en un
  espacio; los de una palabra funcionaban, por eso solo esos abrían.

## 2.1.4

- Removed: the CNCVerse fallback source. CNCVerse is now its own plugin, so Latino no longer asks the bridge, declares
  its host, keeps its sealed code or shows its setting. The sealed secret goes with it: from this version Latino installs
  from a branch or a manifest URL again.
  / Eliminado: la fuente de respaldo CNCVerse. CNCVerse es ahora un plugin aparte; Latino ya no consulta el puente ni
  declara su host, ni guarda su código sellado ni muestra su ajuste.

## 2.1.3

- Fix: Zoowomaniacos works again. The site moved from proyectox.yoyatengoabuela.com to zoowomaniacos.org (the old name
  redirects there, and the new host was not declared, so Kino refused the hop). It now asks zoowomaniacos.org directly;
  its search and player pages answer as before.
  / Arreglo: Zoowomaniacos vuelve a funcionar. El sitio se mudó a zoowomaniacos.org y el nombre anterior redirige allí;
  el host nuevo no estaba declarado y Kino rechazaba el salto.
- Fix: VidHide copies from PelisPlus play again. They redirect to vidhidefast.com, which was not declared in `hosts`
  (`host_not_allowed`); it is now declared and handled by the VidHide extractor.
  / Arreglo: las copias de VidHide que llegan por PelisPlus vuelven a abrirse; redirigen a vidhidefast.com, que no estaba
  declarado en `hosts`.
- Removed: FuegoCine. Google took the site down on a copyright claim (its owner said so on 2026-10-20); the blog answers
  "Blog not found" and no new address exists. The source, its host and its tests are deleted.
  / Eliminado: FuegoCine. Google retiró el sitio por una reclamación de derechos de autor; ya no existe y no hay dirección nueva.

## 2.1.2

- Fix: Seriesflix works again. The site moved to seriesflixhd.pw and seriesflixhd.casa and .best now redirect there; Kino
  checks every hop of a redirect against the manifest's `hosts`, and the new address was not declared, so that source found
  nothing in the app. It now asks seriesflixhd.pw directly and declares it (the two old names stay: they redirect to it).
  / Arreglo: Seriesflix vuelve a funcionar. El sitio se mudó a seriesflixhd.pw y los dos nombres anteriores redirigen allí;
  Kino revisa cada salto de la redirección contra los `hosts` del manifest y la dirección nueva no estaba declarada.

## 2.0.5

- Fix: one dead source no longer holds the Home for its whole clock. Kino runs the calls of a plugin one after another,
  so a Home that waited 10 s for a single hung row left the next call (a refresh, the section) little of its 20 s, and
  Kino timed it out. Once two thirds of the rows are in, the rest are waited for as long again as it took to get there
  (3 s at least) and are then skipped for that load; their request keeps going, so if it answers, the next load has it.
  / Arreglo: una fuente caída ya no retiene el Home durante todo su reloj; con casi todas las filas listas, las que faltan
  se saltan tras una breve espera y la siguiente carga las trae si llegaron.
- Fix: a request that already took 3 s or more (a timeout, a slow 5xx) is not sent a second time. The retry is for a quick
  hiccup; after a long wait it only held one of Kino's six fetch slots and the rest of the call's time.
  / Arreglo: un pedido que ya tardó 3 s o más no se repite.
- The "source down" report is not sent by a run where three or more sources were asked and none answered: that is the
  device being offline, and Kino lets only one report an hour through, which always named the first source (LaMovie).
  A streak is still reported once, as soon as a run shows the device does reach other sources.
  / El aviso "fuente caída" ya no sale de una ejecución en la que ninguna fuente respondió (el aparato sin red).
- The Categorías tiles now carry a picture (a TMDB backdrop per genre, fixed paths, no request); they were empty grey tiles.
  / Los mosaicos de Categorías ahora llevan una imagen; antes salían como cuadros grises vacíos.

## 2.0.4

- Fix (2.0.3): the Home failed on every load ("[host] takes 0 to 5000 ms"): the row clock asked Kino to sleep up to 10.6 s
  and Kino only accepts 0 to 5000 ms. The wait is now made of sleeps of at most 4.5 s.
  / Arreglo: el Home de Latino fallaba en cada carga; el reloj de cada fila pedía dormir más de lo que Kino permite.

## 2.0.3

- Fix: a source that never answers no longer holds the whole Home. Each row now has its own clock, independent of the
  request queue (a request waiting behind a dead site used to spend none of its 8 s), so Kino stopped switching the plugin off
  as "No responde" when a single site was down. A row that is late is skipped for that load only, never remembered.
  / Arreglo: una fuente que no responde ya no deja colgado todo el Home; solo se salta esa fila en esa carga.

## 2.0.2

- Fix (2.0.1): the early end of the copy search counted copies in any language, so six Subtitulado copies could cut
  short the source holding the Latino one; it now counts only copies in the preferred language.
  / Arreglo: la búsqueda podía dejar de esperar a la fuente con la copia en tu idioma.
- Fix (2.0.1): replaying a title from the cache waited 2.5 s and asked the sources cut short again every time; they now
  count as asked for that cache entry, and stop sending requests as soon as the wait ends.
  / Arreglo: repetir un título ya no espera de nuevo.
- The player panel's two lookups (its tab and the "Siguiente" strip) share one call's request limit.
- PelisPlusHD checks a series' year on its page, so two series sharing a title are told apart.
- Zoowomaniacos searches once (by the original title): its server takes about 4 s per search.
- A "direct-<profile>" copy counts as playable only when its source defines that profile.

## 2.0.1

- Sources that gave no playable copy are gone: XuPalace (now redirects to Embed69, which is already a source),
  Cuevana UBD and PlayHubMax (their domains no longer resolve), VidEasy (its API never answers), CinemaCity (behind a
  Cloudflare challenge) and PelisGo (only servers no extractor can open).
  / Se retiran las fuentes que no daban ninguna copia reproducible.
- PelisPanda, PelisPlusHD and FuegoCine find the right title: only an exact TMDB id (PelisPanda) or an exact title
  with its year (PelisPlusHD, FuegoCine), never the first search result. FuegoCine hands its files over as direct
  copies and reads them from the feed itself (one request); PelisPlusHD follows its relative links and reads episodes.
  / PelisPanda, PelisPlusHD y FuegoCine encuentran el título correcto y ya dan copias.
- A resolve stays inside Kino's 60 requests per call: finding copies may spend 36, so opening one always has room;
  one source has at most 2 requests in flight, so a slow site no longer holds Kino's 6.
  / La búsqueda de copias ya no se come el cupo de peticiones que necesita la reproducción.
- A resolve stops waiting for slow sources once it has 6 playable copies (after 2.5 s): playback starts in about
  3 s instead of 9. / La reproducción arranca en unos 3 s en vez de 9.
- Direct copies may carry their own headers ("direct-<profile>").
- New source TioPlus (movies and series; its Earnvids player is VidHide on vidhideplus.com, which now redirects to
  callistanise.com). Updating asks to approve three new hosts: tioplus.app, vidhideplus.com and callistanise.com.
  / Nueva fuente TioPlus. Al actualizar, Kino pide aprobar tres hosts nuevos.
- PelisSeriesHoy is gone: its site now answers only real browsers (obfuscated per-request tokens), so it never gave a copy.
  It was the only source off by default. / Se retira PelisSeriesHoy, que ya no daba copias.
- Every setting, option and the section have their English text (Kino 0.9.55 shows them when the app is in English).
  / Todos los ajustes tienen su texto en inglés.

## 2.0.0

Player panel (1.1.0) together with the sources added in 1.1.0–1.9.0 (DeepFlix and nine more). Kino allows 12
valued settings per plugin, so only the first eight sources keep their on/off toggle.
/ El panel del reproductor junto con las fuentes nuevas; solo las ocho primeras conservan su interruptor.

## 1.1.0

**Requires Kino 0.9.55 or newer** (apiVersion 9). Fresh installs of 1.1.0 on Kino 0.9.54 or older are refused; only existing installs stay on 1.0.3.
**Requiere Kino 0.9.55 o más reciente.** Las instalaciones nuevas de la 1.1.0 en Kino 0.9.54 o anterior son rechazadas; solo quien ya la tiene instalada se queda en la 1.0.3.

- Player panel with five tabs: This copy, Summary, Availability, Preferences, If it fails (es + en, phone and TV).
  / Panel del reproductor con cinco pestañas: Esta copia, Resumen, Disponibilidad, Preferencias, Si falla.
- Preferences changed in the panel (preferred language, maximum quality) are stored in the plugin and take
  precedence over the plugin settings until reset.
  / Las preferencias cambiadas en el panel se guardan en el plugin y mandan sobre los ajustes hasta restablecer.
- Panel icon (`panel-icon.png`), generated by `scripts/make-panel-icon.mjs`.
- Kit refresh; manifest declares `apiVersion` 9 and `panel` (no `fetchHosts`: 1.0.3 never held that grant, so updating asks for nothing new).
- "Avoid <server>" toggles in Preferences move a server to the end of the list (never removed).
  / Interruptores "Evitar <servidor>" en Preferencias: pasan el servidor al final de la lista, sin borrarlo.

## 1.0.3

Earlier releases: see the repository history. / Versiones anteriores: ver el historial del repositorio.
