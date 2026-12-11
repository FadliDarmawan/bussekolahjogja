"use client";
import { signOut } from "next-auth/react";
export default function SignOut() {
  return <button type="button" className="ghost" onClick={() => signOut({ callbackUrl: "/admin/login" })}>Keluar</button>;
}
