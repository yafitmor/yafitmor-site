// Netlify runs this on every publish: it gathers every piece from content/pieces/
// into content/items.json, which the site reads.
// Order: pieces with a fixed "order" first, then by price (lowest first; no price last), then newest.
// Pieces are never deleted (only hidden), so their serial numbers stay unique forever.
const fs = require("fs");
const dir = "content/pieces";
const num = v => (v === "" || v == null || !Number.isFinite(+v)) ? null : +v;
const items = fs.readdirSync(dir)
  .filter(f => f.endsWith(".json"))
  .map(f => JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8")))
  .sort((a, b) => {
    const oa = num(a.order) ?? 9999, ob = num(b.order) ?? 9999;
    const pa = num(a.price) ?? 1e9, pb = num(b.price) ?? 1e9;
    return oa - ob || pa - pb || String(b.date || "").localeCompare(String(a.date || ""));
  });
const seen = {};
for (const it of items) {
  if (!it.serial) console.warn(`WARNING: "${it.name}" has no serial number`);
  else if (seen[it.serial]) console.warn(`WARNING: serial ${it.serial} is used twice: "${seen[it.serial]}" and "${it.name}"`);
  else seen[it.serial] = it.name;
}
fs.writeFileSync("content/items.json", JSON.stringify({ items }, null, 2));
console.log(`content/items.json: ${items.length} pieces`);
