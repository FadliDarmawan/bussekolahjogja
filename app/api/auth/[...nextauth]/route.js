import NextAuthImport from "next-auth";
import { authOptions } from "../../../../lib/auth.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const NextAuth = typeof NextAuthImport === "function" ? NextAuthImport : NextAuthImport.default; // interop CJS/ESM
const handler = NextAuth(authOptions);
export { handler as GET, handler as POST };
