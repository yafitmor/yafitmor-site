// /api/stats: the visit records for /admin/stats.html.
// Only someone signed in to the admin may read them: the request carries the admin's GitHub sign-in,
// and it must have write access to the site's repository.
// Days that are over (older than two days) are gathered once into one file per day, so long ranges load fast.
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

async function readDay(store, day) {
  const vl = await store.list({ prefix: `v/${day}/` }).catch(() => ({ blobs: [] }));
  const rows = vl.blobs.map(b => {
    const [id, cc, src, ret, gated, camp, vid] = b.key.split("/").pop().split("~");
    let s = "direct"; try { s = decodeURIComponent(src || "direct"); } catch (e) {}
    return [day, id.slice(0, 2), cc, s, ret === "1" ? 1 : 0, gated === "1" ? 1 : 0, camp || "", vid || ""];
  });
  const sl = await store.list({ prefix: `s/${day}/` }).catch(() => ({ blobs: [] }));
  const sess = [];
  const keys = sl.blobs.map(b => b.key);
  for (let i = 0; i < keys.length; i += 40) {
    const part = await Promise.all(keys.slice(i, i + 40).map(k => store.get(k, { type: "json" }).catch(() => null)));
    part.forEach(v => v && sess.push({ ...v, day }));
  }
  return { rows, sess };
}

export default async (request) => {
  if (!(await allowed(request.headers.get("authorization")))) return json({ error: "login" }, 401);
  const url = new URL(request.url);
  const from = url.searchParams.get("from"), to = url.searchParams.get("to");
  if (!DAY.test(from || "") || !DAY.test(to || "") || from > to) return json({ error: "dates" }, 400);
  const days = [];
  for (let d = new Date(from + "T12:00:00Z"); d.toISOString().slice(0, 10) <= to && days.length < 400; d.setUTCDate(d.getUTCDate() + 1)) days.push(d.toISOString().slice(0, 10));
  const store = getStore("visits");
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });
  const settled = new Date(new Date(today + "T12:00:00Z").getTime() - 2 * 86400000).toISOString().slice(0, 10);
  const rows = [], sess = [];
  const results = [];
  for (let i = 0; i < days.length; i += 8) {
    results.push(...await Promise.all(days.slice(i, i + 8).map(async day => {
      if (day <= settled) {
        const c = await store.get(`cache/${day}`, { type: "json" }).catch(() => null);
        if (c && c.v === 2) return c;
        const fresh = await readDay(store, day);
        store.setJSON(`cache/${day}`, { v: 2, ...fresh }).catch(() => {});
        return fresh;
      }
      return readDay(store, day);
    })));
  }
  results.forEach(r => { rows.push(...r.rows); sess.push(...r.sess); });
  return json({ from, to, rows, sess });
};

export const config = { path: "/api/stats" };
