// /api/stats: the visit records for /admin/stats.html.
// Only someone signed in to the admin may read them: the request carries the admin's GitHub sign-in,
// and it must have write access to the site's repository.
import { getStore } from "@netlify/blobs";

const REPO = "yafitmor/yafitmor-site";
const ok = new Map();   // sign-ins checked in the last few minutes

async function allowed(auth) {
  const tok = (auth || "").replace(/^(token|bearer)\s+/i, "").trim();
  if (!tok || tok.length > 400) return false;
  const hit = ok.get(tok);
  if (hit && hit > Date.now()) return true;
  const r = await fetch(`https://api.github.com/repos/${REPO}`, { headers: { Authorization: "token " + tok, Accept: "application/vnd.github+json", "User-Agent": "yafitmor-stats" } });
  if (!r.ok) return false;
  const j = await r.json();
  if (!(j.permissions && (j.permissions.push || j.permissions.admin))) return false;
  if (ok.size > 50) ok.clear();
  ok.set(tok, Date.now() + 10 * 60 * 1000);
  return true;
}

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export default async (request) => {
  if (!(await allowed(request.headers.get("authorization")))) return json({ error: "login" }, 401);
  const url = new URL(request.url);
  const from = url.searchParams.get("from"), to = url.searchParams.get("to");
  if (!DAY.test(from || "") || !DAY.test(to || "") || from > to) return json({ error: "dates" }, 400);
  const days = [];
  for (let d = new Date(from + "T12:00:00Z"); d.toISOString().slice(0, 10) <= to && days.length < 400; d.setUTCDate(d.getUTCDate() + 1)) days.push(d.toISOString().slice(0, 10));
  const store = getStore("visits");
  const rows = [];
  const lists = await Promise.all(days.map(day => store.list({ prefix: `v/${day}/` }).catch(() => ({ blobs: [] }))));
  lists.forEach((l, i) => {
    for (const b of l.blobs) {
      const last = b.key.split("/").pop();
      const [id, cc, src, ret, gated, camp] = last.split("~");
      let s = "direct"; try { s = decodeURIComponent(src || "direct"); } catch (e) {}
      rows.push([days[i], id.slice(0, 2), cc, s, ret === "1" ? 1 : 0, gated === "1" ? 1 : 0, camp || ""]);
    }
  });
  // visit summaries sent by the site (pieces seen, buttons used, device, city)
  const sess = [];
  const sl = await Promise.all(days.map(day => store.list({ prefix: `s/${day}/` }).catch(() => ({ blobs: [] }))));
  const keys = sl.flatMap((l, i) => l.blobs.map(b => [days[i], b.key])).slice(-5000);
  for (let i = 0; i < keys.length; i += 50) {
    const part = await Promise.all(keys.slice(i, i + 50).map(([day, k]) => store.get(k, { type: "json" }).then(v => v && { ...v, day }).catch(() => null)));
    part.forEach(v => v && sess.push(v));
  }
  return json({ from, to, rows, sess });
};

export const config = { path: "/api/stats" };
