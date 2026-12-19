// /api/e: receives the anonymous record of one visit, sent by the site while the visitor browses
// (pages and collections, pieces seen and for how long, buttons used, device, language).
// Each send carries the whole visit so far, so it simply replaces the earlier copy of that visit.
// Netlify adds the country, region and city. No IP address is stored. Read in /admin/stats.html.
import { getStore } from "@netlify/blobs";

const PIECE = /^(\d{3,8}|x)$/;
const ROUTE = /^[a-z0-9\u0590-\u05ff/-]{1,40}$/;
const EV = new Set(["wa", "mail", "igprofile", "video", "lang", "sent", "remove", "galleryclick"]);
const counts = (o, test, max = 150, cap = 600) => {
  const out = {};
  if (!o || typeof o !== "object" || Array.isArray(o)) return out;
  let n = 0;
  for (const [k, v] of Object.entries(o)) {
    if (n >= max) break;
    const key = String(k).toLowerCase();
    const num = Math.min(cap, Math.max(0, Math.floor(+v || 0)));
    if (num && test(key)) { out[key] = num; n++; }
  }
  return out;
};
const txt = (v, len = 40) => String(v || "").toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, len);
const pick = (v, list, def) => list.includes(v) ? v : def;

export default async (request, context) => {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const body = await request.text().catch(() => "");
  if (!body || body.length > 20000) return new Response(null, { status: 204 });
  if (/bot|crawl|spider|headless/i.test(request.headers.get("user-agent") || "")) return new Response(null, { status: 204 });
  if (context.cookies.get("ym_admin")) return new Response(null, { status: 204 });
  let d;
  try { d = JSON.parse(body); } catch (e) { return new Response(null, { status: 204 }); }
  const sid = txt(d.sid, 12);
  const now = Date.now();
  const start = Math.floor(+d.start || 0);
  if (!sid || !(start > now - 2 * 86400000 && start <= now + 60000)) return new Response(null, { status: 204 });
  const ym = context.cookies.get("ym_s") || "";
  const rec = {
    sid, start,
    lang: d.lang === "he" ? "he" : "en",
    dev: pick(d.dev, ["m", "t", "d"], "d"),
    os: pick(d.os, ["ios", "android", "windows", "mac", "linux", "other"], "other"),
    br: pick(d.br, ["instagram-app", "facebook-app", "tiktok-app", "whatsapp-app", "edge", "samsung", "opera", "firefox", "chrome", "safari", "other"], "other"),
    sw: Math.min(10000, Math.max(0, Math.floor(+d.sw || 0))),
    bl: txt(d.bl, 5),
    ref: txt(d.ref, 60), src: txt(d.src), camp: txt(d.camp), med: txt(d.med),
    land: ROUTE.test(String(d.land || "")) ? String(d.land) : "",
    path: (Array.isArray(d.path) ? d.path : []).slice(0, 60)
      .filter(p => Array.isArray(p) && ROUTE.test(String(p[0])))
      .map(p => [String(p[0]), Math.min(86400, Math.max(0, Math.floor(+p[1] || 0)))]),
    pages: Math.min(500, Math.max(0, Math.floor(+d.pages || 0))),
    secs: Math.min(6 * 3600, Math.max(0, Math.floor(+d.secs || 0))),
    ev: counts(d.ev, k => EV.has(k)),
    cats: counts(d.cats, k => /^[a-z0-9-]{1,40}$/.test(k), 20),
    seen: counts(d.seen, k => PIECE.test(k), 250),
    dwell: counts(d.dwell, k => PIECE.test(k), 250, 3600),
    zoom: counts(d.zoom, k => PIECE.test(k)),
    pic2: counts(d.pic2, k => PIECE.test(k)),
    ig: counts(d.ig, k => PIECE.test(k)),
    add: counts(d.add, k => PIECE.test(k)),
    sentp: (Array.isArray(d.sentp) ? d.sentp : []).map(String).filter(s => /^\d{3,8}$/.test(s)).slice(0, 60),
    proj: counts(d.proj, k => /^[a-z0-9\u0590-\u05ff-]{1,40}$/.test(k), 30),
    ret: ym === "r" ? 1 : ym === "n" ? 0 : null,
    cc: context.geo?.country?.code || "XX",
    region: String(context.geo?.subdivision?.name || context.geo?.subdivision?.code || "").slice(0, 40),
    city: String(context.geo?.city || "").slice(0, 40),
  };
  try {
    const day = new Date(start).toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });
    await getStore("visits").setJSON(`s/${day}/${sid}`, rec);
  } catch (e) { /* never bother the visitor */ }
  return new Response(null, { status: 204 });
};

export const config = { path: "/api/e" };
