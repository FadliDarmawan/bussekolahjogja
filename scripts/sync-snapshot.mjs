// Salin snapshot statis hasil builder KMZ ke public/ (cadangan bila API/DB tidak tersedia).
import { cpSync, mkdirSync } from "node:fs";
mkdirSync("public/data", { recursive: true });
cpSync("data/routes.json", "public/data/routes.json");
console.log("snapshot disalin: data/routes.json -> public/data/routes.json");
