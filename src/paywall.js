// Latino's welcome: an invitation to support the server (Ko-fi or Cafecito), voluntary since 2026-12-02 (owner's decision:
// no payment is required). The first visit shows it once; the red button stores kino.storage "supporter" = { at } and opens Latino.
// The key is new in 2.7.0 (2.6.x had none): every 2.6.x user sees the welcome once.
// The look is the videoclub's: a membership card on the counter. A pure view; phone sizes are the drawing's 404 dp, TV its 960 x 540.
import { langOf } from "./i18n.js";
import { caps } from "./ui/caps.js";
import { snap, sp } from "./ui/shell.js";
import { VC_CLEAR, VC_WALL, VC_GLOW, VC_WOOD16, VC_WOOD20, VC_NEON, VC_CARD, VC_COFFEE } from "./ui/art.js";
import { TV_WALL } from "./ui/artTv.js";

export const KOFI = "https://ko-fi.com/xuperplugins";
export const CAFECITO = "https://cafecito.app/xuperpluginx";

/** Whether the person already went past the welcome. */
let session = false; // "Ingresar" when storage fails: the person still gets in for this session
export const isSupporter = () => { if (session) return true; try { return !!kino.storage.get("supporter"); } catch { return false; } };
export const enter = () => { try { kino.storage.set("supporter", JSON.stringify({ at: Date.now() })); } catch { session = true; } };

const T = {
  es: {
    card: "Carné de socio número 0001. Nombre: tú. Entrada: gratis. Multas: ninguna. Vence: nunca. Aprobado.",
    title: "Ya eres de la casa",
    body: "Reunimos pelis y series en español latino y las mantenemos al día. Si te sirve, déjanos algo en el frasco del mostrador. Es voluntario, desde 1 dólar.",
    kofi: "Apoyar en Ko-fi", cafecito: "Apoyar en Cafecito", scan: "Para apoyar, escanea con tu celular:",
    enter: "Pasar al videoclub", enterHint: "Puedes entrar ahora, apoyes o no.",
  },
  en: {
    card: "Membership card number 0001. Name: you. Entry: free. Fines: none. Expires: never. Approved.",
    title: "You're one of us",
    body: "We gather movies and shows in Latin Spanish and keep them up to date. If you like it, leave something in the jar on the counter. It is voluntary, from 1 dollar.",
    kofi: "Support on Ko-fi", cafecito: "Support on Cafecito", scan: "To support, scan with your phone:",
    enter: "Step into the store", enterHint: "You can come in now, whether you support or not.",
  },
};

const FILL = { top: 0, left: 0, right: 0, bottom: 0 };
/** On a tablet, or a phone on its side, the page stays a phone wide, in the middle. */
const PHONE = { fill: true, alignSelf: "center", maxWidth: { medium: 480, expanded: 480 } };
const pct = (v, total) => `${Math.round((v / total) * 1e6) / 1e4}%`;
const at = (x, y, w, h) => ({ left: pct(x, 960), top: pct(y, 540), width: pct(w, 960), height: pct(h, 540) });
const img = (key, url, aspect, alt = "", extra) => ({ type: "Image", key, url, fit: "cover", ...(aspect ? { aspect } : {}), alt, altEn: alt, ...extra });
/** A picture whose words differ between the languages. */
const said = (node, id) => ({ ...node, alt: T.es[id], altEn: T.en[id] });
const text = (key, id, style, extra) => ({ type: "Text", key, style, ...extra, text: T.es[id], textEn: T.en[id] });

/** The big red button; its key is the event's name (screenEvent's "open" puts the TV's focus on it). */
const enterButton = (extra) => ({ type: "Row", key: "pwEnter", background: "primary", radius: "full", justify: "center", crossAxisAlignment: "center",
  onTap: "pwEnter", ...extra, children: [text("pwEnterT", "enter", "h4", { bold: true, maxLines: 1 })] });
const card = (lang, extra) => said(img("pwCard", VC_CARD[lang], "404:272", "", extra), "card");

/** Kino has no yellow role: each coffee button is its picture in a box that takes the press. */
const coffee = (key, i, id) => ({ type: "Stack", key, weight: 1, radius: "full", onTap: key,
  children: [said(img(key + "Pic", VC_COFFEE[i], "170:52"), id)] });

/** The phone: the page scrolls and the buttons stay at its foot, so the red one shows on any phone without looking for it. */
function phone(ctx, c, lang) {
  const low = ctx && ctx.size && ctx.size.heightClass === "compact";
  const words = (key, top, bottom, children) => ({ type: "Column", key, gap: 8, ...PHONE, crossAxisAlignment: "stretch",
    padding: { start: sp(24 + c.insets.left), end: sp(24 + c.insets.right), top, bottom }, children });
  return [
    img("pwWall", VC_WALL, "426:952", "", { positioned: FILL }),
    img("pwRed", VC_GLOW, "426:420", "", { positioned: { top: 0, left: 0, right: 0 } }),
    { type: "Column", key: "pwPage", positioned: FILL, crossAxisAlignment: "stretch", children: [
      { type: "SingleChildScrollView", key: "paywall", flex: 1, gap: 0, children: [{ type: "Column", key: "pwCol", fill: true, crossAxisAlignment: "center", children: [ // fill: without it the column is as wide as its child and centres nothing
        { type: "Spacer", key: "pwTop", h: snap(c.insets.top + 16) },
        // a phone on its side has no room for the scene over the buttons: the words alone
        ...(low ? [] : [{ type: "Column", key: "pwScene", ...PHONE, crossAxisAlignment: "center", children: [
          img("pwNeon", VC_NEON[lang], "426:105", "Latino"),
          { type: "Spacer", key: "pwGap", h: 16 },
          card(lang),
          img("pwWood", VC_WOOD20, null, "", { h: 64 }),
        ] }]),
        words("pwWords", 0, 16, [
          text("pwTitle", "title", "h2", { bold: true, textAlign: "center" }),
          text("pwBody", "body", "p", { textAlign: "center" }),
        ]),
      ] }] },
      { type: "Column", key: "pwFoot", crossAxisAlignment: "center", children: [words("pwButtons", 8, sp(16 + c.insets.bottom), [
        { type: "Row", key: "pwCoffee", gap: 12, children: [coffee("pwKofi", 0, "kofi"), coffee("pwCafecito", 1, "cafecito")] },
        enterButton({ padding: { x: 16, y: 16 } }),
        text("pwEnterHint", "enterHint", "caption", { color: "muted", textAlign: "center" }),
      ])] },
    ] },
  ];
}

/** A QR of 184 dp: placed by hand because Kino's own sizes stop at 30% of the TV's height (162 dp). Its white is its box. */
const qr = (key, value, name, x) => [
  { type: "QrImage", key, value, labelText: name, positioned: { left: pct(x, 960), top: pct(317, 540), width: 184, height: 184 } },
  { type: "Column", key: key + "Name", crossAxisAlignment: "center", positioned: { left: pct(x, 960), top: pct(505, 540), width: 184 },
    children: [{ type: "Text", key: key + "T", style: "label", bold: true, text: name }] },
];

/** The TV: the card on the left; on the right the words, the red button and the two codes (nothing to open with the remote). */
function tv(lang) {
  const column = (key, positioned, children, extra) => ({ type: "Column", key, positioned, crossAxisAlignment: "stretch", ...extra, children });
  const right = (y) => ({ left: pct(500, 960), width: pct(412, 960), top: pct(y, 540) });
  return [
    img("pwWall", TV_WALL, "16:9", "", { positioned: FILL }),
    { type: "SingleChildScrollView", key: "paywall", gap: 0, positioned: FILL, children: [{ type: "Stack", key: "pwTv", children: [
      img("pwTvBox", VC_CLEAR, "960:540"),
      img("pwRed", VC_GLOW, "426:420", "", { positioned: at(0, 0, 500, 493) }),
      img("pwNeon", VC_NEON[lang], "426:105", "Latino", { positioned: at(0, 18, 470, 116) }),
      card(lang, { positioned: at(10, 150, 456, 307) }),
      img("pwWood", VC_WOOD16, null, "", { h: 32, positioned: at(0, 456, 470, 32) }),
      // anchored by its foot: more lines grow upwards, never over the button
      column("pwWords", { left: pct(500, 960), width: pct(412, 960), bottom: pct(540 - 188, 540) }, [
        text("pwTitle", "title", "h2", { bold: true }),
        text("pwBody", "body", "p"),
      ], { gap: 4 }),
      enterButton({ autofocus: true, positioned: at(500, 196, 412, 58) }),
      column("pwHint", right(262), [text("pwEnterHint", "enterHint", "caption", { color: "muted", textAlign: "center" })]),
      column("pwScanBox", right(290), [text("pwScan", "scan", "label", { bold: true })]),
      ...qr("pwQr", KOFI, "Ko-fi", 500),
      ...qr("pwQr2", CAFECITO, "Cafecito", 714),
    ] }] },
  ];
}

/** The welcome screen: phone and TV. */
export function paywallView(ctx) {
  const onTv = !!ctx && ctx.device === "tv";
  const c = caps(ctx);
  const lang = langOf() === "en" ? 1 : 0;
  const bar = !onTv && !c.immersive;
  return { type: "Scaffold",
    ...(c.immersive ? { immersive: true } : {}),
    // TV: no app bar of the plugin's (Kino's own bar, with its close, is shown instead). Kino < 1.1.2 drops the D-pad focus
    // when the enter button turns busy and it lands on the screen's first stop: with the plugin's X there a second OK closed it.
    ...(bar ? { appBar: { type: "AppBar", title: "Latino", mergeWithKinoBar: true, dense: true,
      leading: { type: "IconButton", icon: "close", onPressed: "close_screen", labelText: "Cerrar", labelTextEn: "Close" } } } : {}),
    body: { type: "Stack", key: "pwRoot", ...(bar ? { flex: 1 } : {}), children: onTv ? tv(lang) : phone(ctx, c, lang) } };
}
