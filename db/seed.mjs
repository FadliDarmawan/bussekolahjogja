// Pemakaian: DATABASE_URL=... node db/seed.mjs [--force]
import { seed } from "./seed-lib.mjs";
import { sql, tx, dbKind } from "../lib/db.js";

import { readFileSync } from "node:fs";
import { neon } from "@neondatabase/serverless";

const force = process.argv.includes("--force");
console.log(`Database: ${await dbKind()}${force ? " (force)" : ""}`);
if ((await dbKind()) === "neon") {
  // Skema idempoten (create ... if not exists): aman dijalankan berulang. Driver HTTP menerima satu pernyataan per panggilan.
  const raw = neon(process.env.DATABASE_URL);
  const stmts = readFileSync(new URL("./schema.sql", import.meta.url), "utf8")
    .replace(/--[^\n]*/g, "").split(";").map((x) => x.trim()).filter(Boolean);
  for (const st of stmts) await raw(st, []);
  console.log(`Skema diterapkan (${stmts.length} pernyataan)`);
}
await seed({ sql, tx }, { force });

// Superadmin awal: SUPERADMIN_USERNAME + SUPERADMIN_PASSWORD (hanya dibuat bila belum ada; tidak menimpa kata sandi)
{
  const { hashPassword, validatePassword, USERNAME_RE } = await import("../lib/password.js");
  const u = (process.env.SUPERADMIN_USERNAME ?? "").trim().toLowerCase(), p = process.env.SUPERADMIN_PASSWORD ?? "";
  if (u) {
    if (!USERNAME_RE.test(u) || validatePassword(p)) { console.error("SUPERADMIN_USERNAME/PASSWORD tidak valid (password min. 8)"); process.exit(1); }
    await sql`insert into admin_users (username, password_hash, role) values (${u}, ${hashPassword(p)}, 'superadmin') on conflict (username) do nothing`;
    console.log("superadmin:", u);
  }
}
process.exit(0);
