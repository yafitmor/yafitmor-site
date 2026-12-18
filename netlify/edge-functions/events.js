// /api/e: receives the small anonymous summary the site sends when a visitor leaves or switches app
// (collections and pieces seen, buttons used, device, language). It is cleaned, checked and kept in
// Netlify Blobs with the visitor's country and city from Netlify. No IP address is stored.
// Read in /admin/stats.html.
import { getStore } from "@netlify/blobs";

const WORD = /^[a-z0-9-]{1,40}$/;
const EV = new Set(["wa", "mail", "igprofile", "video", "lang", "sent", "sentpieces"]);
const clean = (o, test, max = 120) => {
  const out = {};
  if (!o || typeof o !== "object") return out;
  let n = 0;
  for (const [k, v] of Object.entries(o)) {
    if (n >= max) break;
    const key = String(k).toLowerCase();
    const num = Math.min(50, Math.max(0, Math.floor(+v || 0)));
    if (num && test(key)) { out[key] = num; n++; }
  }
  return out;
};
const txt = (v, len = 40) => String(v || "").toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, len);

export default async (request, context) => {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const body = await request.text().catch(() => "");
  if (!body || body.length > 12000) return new Response(null, { status: 204 });
  if (/bot|crawl|spider|headless/i.test(request.headers.get("user-agent") || "")) return new Response(null, { status: 204 });
  if (context.cookies.get("ym_admin")) return new Response(null, { status: 204 });
  let d;
  try { d = JSON.parse(body); } catch (e) { return new Response(null, { status: 204 }); }
  const rec = {
    sid: txt(d.sid, 12),
    lang: d.lang === "he" ? "he" : "en",
    dev: ["m", "t", "d"].includes(d.dev) ? d.dev : "d",
    ref: txt(d.ref, 60), src: txt(d.src), camp: txt(d.camp), med: txt(d.med),
    pages: Math.min(200, Math.max(0, Math.floor(+d.pages || 0))),
    secs: Math.min(4 * 3600, Math.max(0, Math.floor(+d.secs || 0))),
    ev: clean(d.ev, k => EV.has(k) || /^p_[a-z-]{1,20}$/.test(k)),
    cats: clean(d.cats, k => WORD.test(k), 20),
    seen: clean(d.seen, k => /^\d{3,8}$/.test(k), 200),
    zoom: clean(d.zoom, k => /^(\d{3,8}|x)$/.test(k)),
    ig: clean(d.ig, k => /^(\d{3,8}|x)$/.test(k)),
    add: clean(d.add, k => /^(\d{3,8}|x)$/.test(k)),
    proj: clean(d.proj, k => /^[a-z0-9֐-׿-]{1,40}$/.test(k), 20),
    cc: context.geo?.country?.code || "XX",
    city: String(context.geo?.city || "").slice(0, 40),
  };
  if (!rec.sid) return new Response(null, { status: 204 });
  try {
    const now = new Date();
    const day = now.toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });
    const hour = now.toLocaleString("en-GB", { timeZone: "Asia/Jerusalem", hour: "2-digit", hour12: false }).slice(0, 2);
    rec.h = hour;
    await getStore("visits").setJSON(`s/${day}/${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`, rec);
  } catch (e) { /* never bother the visitor */ }
  return new Response(null, { status: 204 });
};

export const config = { path: "/api/e" };
