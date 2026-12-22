// Latino's welcome: an invitation to support the server (Ko-fi or Cafecito), voluntary since 2026-12-02 (owner's decision:
// no payment is required). The first visit shows it once; "Ingresar" stores kino.storage "supporter" = { at } and opens Latino.
// The key is new in 2.7.0 (2.6.x had none): every 2.6.x user sees the welcome once.
import { langOf } from "./i18n.js";
import { LOGO, LOGO_ASPECT } from "./logo.js";

const isEs = () => langOf() !== "en";

export const KOFI = "https://ko-fi.com/xuperplugins";
export const CAFECITO = "https://cafecito.app/xuperpluginx";

/** Whether the person already went past the welcome. */
let session = false; // "Ingresar" when storage fails: the person still gets in for this session
export const isSupporter = () => { if (session) return true; try { return !!kino.storage.get("supporter"); } catch { return false; } };
export const enter = () => { try { kino.storage.set("supporter", JSON.stringify({ at: Date.now() })); } catch { session = true; } };

const T = {
  es: {
    title: "Latino es especial",
    body: "A diferencia de otros plugins, Latino reúne películas y series en español latino de varios sitios y las mantiene al día para que siempre encuentres una copia que cargue. Mantenerlo cuesta dinero cada mes.",
    pitch: "Apoyar es voluntario: si Latino te sirve, con lo que quieras, desde 1 dólar, nos ayudas a mantenerlo vivo para ti y para todos.",
    support: "¿Quieres apoyar?",
    kofi: "☕ Apoyar en Ko-fi", cafecito: "☕ Apoyar en Cafecito", scan: "O escanea el código con tu celular:",
    enter: "Ingresar", enterHint: "Puedes entrar ahora, apoyes o no.",
  },
  en: {
    title: "Latino is special",
    body: "Unlike other plugins, Latino gathers Spanish-language movies and series from several sites and keeps them up to date so you can always find a copy that loads. Keeping it running costs money every month.",
    pitch: "Support is voluntary: if Latino is useful to you, any amount from 1 dollar helps keep it alive for you and everyone.",
    support: "Want to support?",
    kofi: "☕ Support on Ko-fi", cafecito: "☕ Support on Cafecito", scan: "Or scan the code with your phone:",
    enter: "Enter", enterHint: "You can come in now, whether you support or not.",
  },
};

/** The welcome screen (pure view): phone and TV, D-pad friendly (every action is a button; the page scrolls). */
export function paywallView(ctx) {
  const tv = ctx && ctx.device === "tv";
  const w = isEs() ? T.es : T.en;
  // TV: sin logo ni botones de Ko-fi/Cafecito (en la TV no se abren); el texto, "Ingresar" arriba (enfocado) y los QR para el celular
  const tvKids = [
      { type: "Text", key: "pwSupport", style: "h4", bold: true, textAlign: "center", text: T.es.support, textEn: T.en.support },
      { type: "Text", key: "pwPitch", style: "p", textAlign: "center", text: T.es.pitch, textEn: T.en.pitch },
      { type: "ElevatedButton", key: "pwEnter", autofocus: true, labelText: T.es.enter, labelTextEn: T.en.enter, onPressed: "pwEnter" },
        { type: "Text", key: "pwScan", style: "caption", color: "muted", textAlign: "center", text: w.scan },
        { type: "Row", key: "pwQrs", mainAxisAlignment: "center", gap: 24, children: [
          { type: "Column", key: "pwQrK", crossAxisAlignment: "center", gap: 4, children: [
            { type: "QrImage", key: "pwQr", value: KOFI, size: "medium" },
            { type: "Text", key: "pwUrl", style: "caption", color: "muted", text: "Ko-fi" }] },
          { type: "Column", key: "pwQrC", crossAxisAlignment: "center", gap: 4, children: [
            { type: "QrImage", key: "pwQr2", value: CAFECITO, size: "medium" },
            { type: "Text", key: "pwUrl2", style: "caption", color: "muted", text: "Cafecito" }] }] }
  ];
  const children = [
    { type: "Image", key: "pwMark", url: LOGO, aspect: LOGO_ASPECT, fit: "contain", h: 48, alt: "Latino", altEn: "Latino" },
    { type: "Text", key: "pwTitle", style: "h2", bold: true, textAlign: "center", text: T.es.title, textEn: T.en.title },
    { type: "Text", key: "pwBody", style: "p", textAlign: "center", text: T.es.body, textEn: T.en.body },
    { type: "Card", key: "pwSupportCard", variant: "outlined", children: [{ type: "Column", key: "pwSupportIn", padding: 16, gap: 12, crossAxisAlignment: "center", children: [
      { type: "Text", key: "pwSupport", style: "h4", bold: true, textAlign: "center", text: T.es.support, textEn: T.en.support },
      { type: "Text", key: "pwPitch", style: "p", textAlign: "center", text: T.es.pitch, textEn: T.en.pitch },
      { type: "ElevatedButton", key: "pwKofi", labelText: T.es.kofi, labelTextEn: T.en.kofi, onPressed: "pwKofi" },
      { type: "ElevatedButton", key: "pwCafecito", labelText: T.es.cafecito, labelTextEn: T.en.cafecito, onPressed: "pwCafecito" },
    ] }] },
    { type: "ElevatedButton", key: "pwEnter", labelText: T.es.enter, labelTextEn: T.en.enter, onPressed: "pwEnter" },
    { type: "Text", key: "pwEnterHint", style: "caption", color: "muted", textAlign: "center", text: T.es.enterHint, textEn: T.en.enterHint },
  ];
  return { type: "Scaffold",
    // TV: no app bar of the plugin's (Kino's own bar, with its close, is shown instead). Kino < 1.1.2 drops the D-pad focus
    // when the enter button turns busy and it lands on the screen's first stop: with the plugin's X there a second OK closed it.
    ...(tv ? {} : { appBar: { type: "AppBar", title: "Latino", mergeWithKinoBar: true, dense: true,
      leading: { type: "IconButton", icon: "close", onPressed: "close_screen", labelText: "Cerrar", labelTextEn: "Close" } } }),
    body: { type: "SingleChildScrollView", key: "paywall", children: [{ type: "Column", key: "pwCol", crossAxisAlignment: "center", padding: 24, gap: 16, children: tv ? tvKids : children }] } };
}
