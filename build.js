// Netlify runs this on every publish.
// 1. Gathers every piece from content/pieces/ into content/items.json, which the site reads.
//    Order inside each collection: a piece with "order" N is shown in place N of its collection
//    (1 = first). All other pieces fill the remaining places by price (lowest first; no price last),
//    then newest. Two pieces with the same N: the cheaper one first, the other right after it.
// 2. Makes the pictures light for the website (the originals stay untouched in GitHub):
//    every picture in images/ is turned upright and reduced to at most 1800 px,
//    and a small copy (images/w600/) is made for the collection grids.
const fs = require("fs");
const path = require("path");
const dir = "content/pieces";
const num = v => (v === "" || v == null || !Number.isFinite(+v)) ? null : +v;
// dates were saved as 2026-12-05T12:00:00.000Z or as 13.12.2026: compare them as YYYY-MM-DD
const day = v => {
  const s = String(v || "");
  const m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : s.slice(0, 10);
};
const byPrice = (a, b) => {
  const pa = num(a.price) ?? 1e9, pb = num(b.price) ?? 1e9;
  return pa - pb || day(b.date).localeCompare(day(a.date)) || String(a.serial || "").localeCompare(String(b.serial || ""));
};
function place(list) {
  const fixed = list.filter(x => num(x.order) != null && num(x.order) >= 1)
    .sort((a, b) => num(a.order) - num(b.order) || byPrice(a, b));
  const rest = list.filter(x => !fixed.includes(x)).sort(byPrice);
  const out = [];
  while (fixed.length || rest.length) {
    if (fixed.length && (num(fixed[0].order) <= out.length + 1 || !rest.length)) out.push(fixed.shift());
    else out.push(rest.shift());
  }
  return out;
}
const all = fs.readdirSync(dir)
  .filter(f => f.endsWith(".json"))
  .map(f => JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8")));
const cats = [...new Set(all.map(x => x.category || ""))];
// hidden pieces do not take a place on the site
// hidden pieces stay out of the public file
const items = cats.flatMap(c => place(all.filter(x => (x.category || "") === c && !x.hidden)));
const seen = {};
for (const it of all) {
  if (!it.serial) console.warn(`WARNING: "${it.name}" has no serial number`);
  else if (seen[it.serial]) console.warn(`WARNING: serial ${it.serial} is used twice: "${seen[it.serial]}" and "${it.name}"`);
  else seen[it.serial] = it.name;
}
fs.writeFileSync("content/items.json", JSON.stringify({ items }, null, 2));
// every serial ever given (also hidden and deleted pieces), so the admin never gives one twice
const archived = fs.existsSync("content/archive") ? fs.readdirSync("content/archive").filter(f => f.endsWith(".json"))
  .map(f => { try { return JSON.parse(fs.readFileSync(`content/archive/${f}`, "utf8")).serial; } catch (e) { return null; } }) : [];
fs.writeFileSync("content/serials.json", JSON.stringify({ serials: [...new Set(all.map(x => x.serial).concat(archived).filter(Boolean).map(String))].sort() }));
console.log(`content/items.json: ${items.length} pieces on the site, ${all.length - items.length} hidden`);

// gallery: every work is its own file in content/gallery (made in the admin, newest first by file name),
// plus any still left in the old list in content/projects.json. The site reads content/projects.json.
{
  const gdir = "content/gallery";
  const files = fs.existsSync(gdir) ? fs.readdirSync(gdir).filter(f => f.endsWith(".json")).sort().reverse() : [];
  const gal = files.map(f => { try { return JSON.parse(fs.readFileSync(`${gdir}/${f}`, "utf8")); } catch (e) { console.warn(`WARNING: ${gdir}/${f} is not valid`); return null; } }).filter(Boolean);
  let old = [];
  try { const j = JSON.parse(fs.readFileSync("content/projects.json", "utf8")); if (!j.built) old = j.projects || []; } catch (e) {}
  fs.writeFileSync("content/projects.json", JSON.stringify({ built: true, projects: gal.concat(old) }, null, 2));
  console.log(`content/projects.json: ${gal.length} works from content/gallery, ${old.length} from the old list`);
}

// leftover copies from an early upload sit in the main folder; keep them off the website
for (const f of ["README.md", "config.yml", "config (2).yml", "index (1).html", "index (2).html", "index (3).html", "settings.json", "legal.json", "items.json"]
  .concat(fs.readdirSync(".").filter(f => f.endsWith(".json") && !/^package(-lock)?\.json$/.test(f)))) {
  try { if (fs.statSync(f).isFile()) { fs.unlinkSync(f); console.log(`not published: ${f}`); } } catch (e) {}
}

// ---------- pictures ----------
(async () => {
  let sharp;
  try { sharp = require("sharp"); } catch (e) { console.log("sharp not installed: pictures left as they are"); return; }
  sharp.concurrency(2);
  const src = "images", small = "images/w600";
  fs.mkdirSync(small, { recursive: true });
  const files = fs.readdirSync(src).filter(f => /\.(jpe?g|png|webp)$/i.test(f));
  let done = 0, saved = 0;
  const work = async f => {
    const p = path.join(src, f);
    try {
      const before = fs.statSync(p).size;
      const input = fs.readFileSync(p);
      const meta = await sharp(input).metadata();
      const png = /\.png$/i.test(f), webp = /\.webp$/i.test(f);
      const enc = img => png ? img.png({ compressionLevel: 9, palette: false }) : webp ? img.webp({ quality: 82 }) : img.jpeg({ quality: 82, mozjpeg: true });
      const big = Math.max(meta.width || 0, meta.height || 0) > 1800 || before > 700000 || (meta.orientation && meta.orientation > 1);
      if (big) {
        const out = await enc(sharp(input).rotate().resize({ width: 1800, height: 1800, fit: "inside", withoutEnlargement: true })).toBuffer();
        if (out.length < before || (meta.orientation && meta.orientation > 1)) { fs.writeFileSync(p, out); saved += before - out.length; }
      }
      await enc(sharp(input).rotate().resize({ width: 600, withoutEnlargement: true })).toFile(path.join(small, f));
      done++;
    } catch (e) { console.warn(`WARNING: could not process ${f}: ${e.message}`); }
  };
  const queue = [...files];
  await Promise.all([0, 1, 2].map(async () => { while (queue.length) await work(queue.shift()); }));
  console.log(`pictures: ${done} processed, ${(saved / 1e6).toFixed(1)} MB lighter`);
})().catch(e => console.warn("pictures step skipped:", e.message));
