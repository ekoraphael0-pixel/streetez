// Copie dans docs/ambiance/ les photos d'ambiance citées dans docs/index.html (StockSnap, CC0).
// Ne télécharge que celles qui manquent : après la première fois, il n'y a plus rien à faire.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DOCS = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), "docs"), OUT = path.join(DOCS, "ambiance");
fs.mkdirSync(OUT, { recursive: true });
const ids = [...new Set(fs.readFileSync(path.join(DOCS, "index.html"), "utf8").match(/\b[a-z-]+_[A-Z0-9]{10}\b/g) || [])];
let got = 0, bad = 0;
for (const id of ids) for (const [size, end] of [["960w", ""], ["280h", "-s"]]) {
  const file = path.join(OUT, id.split("_")[1] + end + ".jpg"); if (fs.existsSync(file)) continue;
  try {
    const r = await fetch(`https://cdn.stocksnap.io/img-thumbs/${size}/${id}.jpg`, { signal: AbortSignal.timeout(30000), headers: { "user-agent": "StreetEZ/1.0 (+https://github.com/street-ez/street-ez.github.io)" } });
    const b = Buffer.from(await r.arrayBuffer());
    if (!r.ok || b.length < 3000 || b[0] !== 0xff || b[1] !== 0xd8) throw new Error(r.ok ? "ce n'est pas une photo" : "HTTP " + r.status);
    fs.writeFileSync(file, b); got++;
  } catch (e) { bad++; console.log(`! ${id} ${size} : ${e.message}`); }
  await new Promise(z => setTimeout(z, 400));
}
console.log(`Ambiance : ${ids.length} photos, ${got} fichiers téléchargés, ${bad} en échec`);
