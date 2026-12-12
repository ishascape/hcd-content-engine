// Deletes the local demo data folder. The next request re-seeds the catalogue.
import { rmSync } from "node:fs";
import path from "node:path";
const dir = path.resolve(process.env.DATA_DIR ?? ".data");
rmSync(dir, { recursive: true, force: true });
console.log(`Removed ${dir}. Start the app to re-seed the demo catalogue.`);
