// Shows the shop only to visitors whose IP is in Israel.
// Everyone else gets the English "Coming soon" page.
// The admin panel (/admin) stays reachable from anywhere, so the studio can manage the site while abroad.
//
// Private visit statistics (no Google, no third parties): one small record per visit is kept in
// Netlify Blobs, in the site's own account. A record holds only the date, country, where the visitor
// came from (the referring site, never a full address), whether the browser has visited before
// (a first-party cookie with a random id, also used to count unique visitors), whether they saw the shop or "Coming soon", and the campaign name of a campaign link.
// No IP address and no personal details are stored. Read them in /admin/stats.html.
import { getStore } from "@netlify/blobs";

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|curl|wget|python|headless|lighthouse|monitor|uptime|scan/i;

function source(request, url) {
  const ua = request.headers.get("user-agent") || "";
  const utm = url.searchParams.get("utm_source") || url.searchParams.get("ref") || url.searchParams.get("src");
  if (utm) return utm.toLowerCase().slice(0, 40);
  if (/Instagram/i.test(ua)) return "instagram";
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return "facebook";
  if (/TikTok|musical_ly|BytedanceWebview/i.test(ua)) return "tiktok";
  if (/LinkedInApp/i.test(ua)) return "linkedin";
  const ref = request.headers.get("referer");
  if (!ref) return "direct";
  try {
    const h = new URL(ref).hostname.replace(/^www\.|^m\.|^l\.|^lm\./, "");
    if (h === url.hostname.replace(/^www\./, "")) return "";          // moving inside the site, not a new visit
    return h.slice(0, 60);
  } catch (e) { return "other"; }
}

async function logVisit(request, context, url, gated) {
  try {
    if (request.method !== "GET") return;
    if (!(request.headers.get("accept") || "").includes("text/html")) return;   // pages only, not pictures
    if (BOT.test(request.headers.get("user-agent") || "")) return;
    if (url.searchParams.has("preview")) return;
    if (context.cookies.get("ym_admin")) return;                                // the studio itself
    const src = source(request, url);
    if (!src) return;
    if (context.cookies.get("ym_s")) return;                                    // same visit, already counted
    const vid0 = context.cookies.get("ym_v") || "";
    const returning = !!vid0;
    const vid = (vid0 || crypto.randomUUID().replace(/-/g, "")).replace(/[^a-z0-9]/gi, "").slice(0, 12);
    context.cookies.set({ name: "ym_s", value: returning ? "r" : "n", path: "/", httpOnly: true, secure: true, sameSite: "Lax" });
    context.cookies.set({ name: "ym_v", value: vid, path: "/", httpOnly: true, secure: true, sameSite: "Lax", maxAge: 60 * 60 * 24 * 365 });
    const now = new Date();
    const day = now.toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });          // YYYY-MM-DD, Israel time
    const hour = now.toLocaleString("en-GB", { timeZone: "Asia/Jerusalem", hour: "2-digit", hour12: false }).slice(0, 2);
    const cc = context.geo?.country?.code || "XX";
    const camp = (url.searchParams.get("utm_campaign") || "").toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 40);
    const key = ["v", day, `${hour}${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}~${cc}~${encodeURIComponent(src)}~${returning ? 1 : 0}~${gated ? 1 : 0}~${camp}~${vid.slice(0, 8)}`].join("/");
    await getStore("visits").set(key, "");
  } catch (e) { /* statistics must never break the site */ }
}

export default async (request, context) => {
  const url = new URL(request.url);
  const country = context.geo?.country?.code;
  const gated = country !== "IL";
  const log = logVisit(request, context, url, gated);
  if (context.waitUntil) context.waitUntil(log); else await log;
  if (gated) {
    return context.rewrite("/coming-soon.html");
  }
  return context.next();
};

export const config = {
  path: "/*",
  excludedPath: ["/coming-soon.html", "/admin", "/admin/*", "/api/*", "/images/*", "/robots.txt", "/sitemap.xml"]
};
