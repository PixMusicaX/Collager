/*
 * Rebuilds public/travel (the Travel page's offline map and place list).
 * Not part of the app build; the output is committed. To run it:
 *
 *   npm i --no-save world-atlas@2 all-the-cities@3
 *   node scripts/build-travel-data.mjs [folder that has node_modules]
 *
 * Coastlines and borders: Natural Earth (public domain), via world-atlas.
 * Places: GeoNames (CC BY 4.0), via all-the-cities.
 */
import { createRequire } from "node:module";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const from = createRequire(resolve(process.argv[2] ?? ".", "package.json"));
const out = resolve(import.meta.dirname, "../public/travel");
mkdirSync(out, { recursive: true });

for (const r of ["50m", "10m"]) copyFileSync(from.resolve(`world-atlas/countries-${r}.json`), `${out}/world-${r}.json`);

// One place per line, largest first: name, country, population in hundreds, lat and lng in 1/1000 degree.
const lines = from("all-the-cities")
  .filter((c) => c.population >= 1000 && c.featureCode !== "PPLX")
  .sort((a, b) => b.population - a.population)
  .map((c) => {
    const [lng, lat] = c.loc.coordinates;
    return [c.name, c.country, Math.round(c.population / 100), Math.round(lat * 1000), Math.round(lng * 1000)].join("\t");
  });
writeFileSync(`${out}/places.tsv`, lines.join("\n"));
console.log(`${lines.length} places`);
