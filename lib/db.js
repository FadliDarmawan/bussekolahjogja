/**
 * Lapisan database tunggal.
 *  - Produksi / Vercel : DATABASE_URL (Neon) lewat @neondatabase/serverless (HTTP).
 *  - Lokal tanpa DATABASE_URL : PGlite (Postgres WASM) di .data/pglite; skema + data awal dibuat otomatis.
 *
 *   const rows = await sql`select * from routes where id = ${id}`;
 *   await tx([sql`delete ...`, sql`insert ...`]);          // satu transaksi atomik
 */
import { readFileSync } from "node:fs";

/** Query "lazy": baru dijalankan saat di-await, supaya bisa dikumpulkan ke dalam tx([...]). */
class Query {
  constructor(exec, strings, values) {
    this.exec = exec;
    this.strings = strings;
    this.values = values;
    this.text = strings.reduce((t, s, i) => t + (i ? `$${i}` : "") + s, "");
  }
  then(res, rej) { return this.exec(this).then(res, rej); }
}

async function createNeon() {
  const { neon } = await import("@neondatabase/serverless");
  const raw = neon(process.env.DATABASE_URL);
  return {
    kind: "neon",
    run: (q) => raw(q.strings, ...q.values),
    tx: (qs) => raw.transaction(qs.map((q) => raw(q.strings, ...q.values))),
  };
}

async function createPglite() {
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = process.env.PGLITE_DIR ?? ".data/pglite";
  const db = new PGlite(dir === "memory" ? undefined : dir);
  await db.waitReady;
  await db.exec(readFileSync("db/schema.sql", "utf8"));
  const impl = {
    kind: "pglite",
    run: async (q) => (await db.query(q.text, q.values)).rows,
    tx: (qs) => db.transaction(async (t) => {
      const out = [];
      for (const q of qs) out.push((await t.query(q.text, q.values)).rows);
      return out;
    }),
  };
  const [{ n }] = (await db.query("select count(*)::int as n from routes")).rows;
  if (n === 0) {
    const { seed } = await import("../db/seed-lib.mjs");
    const tag = (strings, ...values) => new Query((q) => impl.run(q), strings, values);
    await seed({ sql: tag, tx: (qs) => impl.tx(qs) }, { quiet: true });
    if (process.env.SEED_DEMO === "1") await (await import("../db/seed-demo.mjs")).seedDemo(db);
  }
  return impl;
}

const g = globalThis;
const impl = () => (g.__bsh_db ??= process.env.DATABASE_URL ? createNeon() : createPglite());

export const sql = (strings, ...values) => new Query(async (q) => (await impl()).run(q), strings, values);
export const tx = async (queries) => (await impl()).tx(queries);
export const dbKind = async () => (await impl()).kind;
