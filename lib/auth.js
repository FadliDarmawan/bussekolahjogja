import CredentialsImport from "next-auth/providers/credentials";
import { getServerSession } from "next-auth";
import { timingSafeEqual } from "node:crypto";
import { sql } from "./db.js";
import { hashPassword, verifyPassword } from "./password.js";

// next-auth v4 adalah CommonJS: di proyek ESM, default import kadang berupa { default: fn }.
const unwrap = (m) => (typeof m === "function" ? m : m?.default ?? m);
const CredentialsProvider = unwrap(CredentialsImport);

const MAX_FAILS = 5, LOCK_MIN = 10;
const safeEq = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};


/** Admin aktif untuk username ini. Dicek ulang di setiap permintaan, jadi penonaktifan langsung berlaku. */
export async function findAdmin(username) {
  if (!username) return null;
  const [row] = await sql`select username, name, role, region_id, active from admin_users where username = ${String(username).toLowerCase()}`;
  return row?.active ? { username: row.username, name: row.name, role: row.role, regionId: row.region_id } : null;
}

/** Superadmin pertama: dibuat saat login dengan SUPERADMIN_USERNAME/SUPERADMIN_PASSWORD bila belum ada akun. */
async function bootstrapSuperadmin(username, password) {
  const u = (process.env.SUPERADMIN_USERNAME ?? "").trim().toLowerCase(), p = process.env.SUPERADMIN_PASSWORD ?? "";
  if (!u || p.length < 8 || username !== u || !safeEq(password, p)) return false;
  const [exists] = await sql`select 1 as x from admin_users where username = ${u}`;
  if (exists) return false;
  await sql`insert into admin_users (username, password_hash, role) values (${u}, ${hashPassword(p)}, 'superadmin')`;
  return true;
}

async function authorize(creds) {
  const username = String(creds?.username ?? "").trim().toLowerCase();
  const password = String(creds?.password ?? "");
  if (!username || !password || password.length > 128) return null;

  const [row] = await sql`select username, password_hash, active, failed_logins, locked_until from admin_users where username = ${username}`;
  if (row?.locked_until && new Date(row.locked_until) > new Date()) {
    verifyPassword(password, null);
    throw new Error("TERKUNCI");
  }
  const ok = verifyPassword(password, row?.password_hash) && row?.active;
  if (!ok) {
    if (!row && (await bootstrapSuperadmin(username, password))) return { id: username, name: username };
    if (row) {
      await sql`update admin_users set
        locked_until = case when failed_logins + 1 >= ${MAX_FAILS} then now() + make_interval(mins => ${LOCK_MIN}) else locked_until end,
        failed_logins = case when failed_logins + 1 >= ${MAX_FAILS} then 0 else failed_logins + 1 end
        where username = ${username}`;
    }
    return null;
  }
  await sql`update admin_users set failed_logins = 0, locked_until = null where username = ${username}`;
  return { id: username, name: username };
}

export const authOptions = {
  providers: [CredentialsProvider({ name: "Akun", credentials: { username: {}, password: {} }, authorize })],
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 },
  pages: { signIn: "/admin/login", error: "/admin/login" },
  secret: process.env.NEXTAUTH_SECRET ?? (process.env.NODE_ENV !== "production" ? "dev-only-secret" : undefined),
  callbacks: {
    async jwt({ token, user }) { if (user) token.username = user.id; return token; },
    async session({ session, token }) { session.user = { username: token.username }; return session; },
  },
};

/** Pengguna admin saat ini, atau null. Peran selalu dibaca ulang dari DB. */
export async function currentUser() {
  const s = await getServerSession(authOptions);
  return s?.user?.username ? findAdmin(s.user.username) : null;
}
