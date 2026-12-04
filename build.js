// Netlify runs this on every publish: it gathers every piece from content/pieces/
// into content/items.json, which the site reads. Newest first, unless "order" is set.
const fs = require("fs");
const dir = "content/pieces";
const items = fs.readdirSync(dir)
  .filter(f => f.endsWith(".json"))
  .map(f => JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8")))
  .sort((a, b) => {
    const oa = Number.isFinite(+a.order) && a.order !== "" && a.order != null ? +a.order : 9999;
    const ob = Number.isFinite(+b.order) && b.order !== "" && b.order != null ? +b.order : 9999;
    return oa - ob || String(b.date || "").localeCompare(String(a.date || ""));
  });
fs.writeFileSync("content/items.json", JSON.stringify({ items }, null, 2));
console.log(`content/items.json: ${items.length} pieces`);
