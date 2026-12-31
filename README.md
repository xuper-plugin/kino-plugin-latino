# Kino plugin: Latino

Películas y series en español latino, castellano o subtituladas, reunidas de varias fuentes en una sola
pantalla de Kino (Inicio, Películas, Series y mosaicos por género). **Sin torrents**: solo enlaces de
reproducción directa.

## Instalar

En Kino: **Plugins ▸ Agregar plugins ▸ +** (en la TV, **Ajustes ▸ Plugins ▸ +**), y escribe:

```
xuper-plugin/kino-plugin-latino
```

Necesita el plugin **Kino Resolver** (`xuper-plugin/kino-plugin-kino-resolver`), que abre los servidores de video: mientras falte,
la pantalla muestra el botón para instalarlo y no reproduce nada.

## Fuentes

LaMovie, HackStore, CineCalidad, SeriesMetro, Seriesflix, Embed69, Zoowomaniacos, DeepFlix, PelisPlusHD,
PelisPanda y TioPlus. Cada título se busca en
TMDB y se pide a todas las fuentes encendidas; Kino recibe una copia en tu idioma y las demás como alternativas
en el menú Servidor. Cuando ya hay copias de sobra, no se espera a las fuentes lentas.

## Ajustes

- **Idioma preferido**: Latino, Castellano o Subtitulado; si no hay, se abre Latino, luego Castellano, y las
  subtituladas solo cuando no existe otra opción.
- **Calidad máxima**: Automática, hasta 1080p, 720p o 480p (ahorra datos). Las copias más grandes pasan al
  final de la lista, no se descartan.
- **Fuentes**: un interruptor para cada una de las siete primeras (Kino admite 12 ajustes por plugin);
  DeepFlix, PelisPlusHD, PelisPanda y TioPlus están siempre encendidas. Siempre debe quedar una encendida.
- **Eventos deportivos en vivo**: muestra o esconde los partidos y canales deportivos de la pestaña En vivo.
- **Filas en Inicio**: muestra o esconde los estrenos de Latino en el Inicio de Kino.
- **Estado**: cada fuente dice si respondió en su última consulta. "Probar fuentes ahora" las consulta con
  un título de prueba, "Borrar caché" olvida las listas guardadas y "Restablecer preferencias" vuelve a los
  valores de fábrica.

Los ajustes se sincronizan entre tus aparatos. El plugin comparte con Kino registros de errores
(`telemetry`) y avisa cuando una fuente falla tres veces seguidas.

## Panel del reproductor

Desde 1.1.0, mientras ves un título, el botón Latino del reproductor abre un panel con cinco pestañas:

- **Esta copia**: idioma, calidad y servidor de lo que estás viendo, con datos de la reproducción.
- **Resumen**: sinopsis, reparto y datos del título (TMDB).
- **Disponibilidad**: en qué fuentes está el título y en qué idioma.
- **Preferencias**: idioma preferido y calidad máxima. Lo que cambies aquí manda sobre los ajustes del
  plugin hasta que lo restablezcas.
- **Si falla**: pistas cuando la copia no carga y un aviso para reportar una copia mala.

**Requiere Kino 0.9.93 o más reciente** (apiVersion 31). En Preferencias también hay interruptores "Evitar <servidor>":
pasan ese servidor al final de la lista, sin borrarlo.

### Player panel (English)

Since 1.1.0 the player's Latino button opens a panel with five tabs: This copy, Summary, Availability,
Preferences and If it fails. Preferences changed in the panel are stored by the plugin and win over the
plugin settings until reset. **It needs Kino 0.9.93 or newer** (apiVersion 31).
Preferences also has "Avoid <server>" toggles that move a server to the end of the list.

## Desarrollo

```
npm test            # pruebas
npm run validate    # compila plugin.js y valida el manifiesto con el kit
```

Licencia Apache-2.0 (ver `LICENSE` y `NOTICE`).
