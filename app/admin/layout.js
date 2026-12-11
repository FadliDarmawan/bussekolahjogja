import "./admin.css";
import Link from "next/link";
import { currentUser } from "../../lib/auth.js";
import { isSuper } from "../../lib/perm.js";
import { sql } from "../../lib/db.js";
import SignOut from "./SignOut.js";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin · Bus Sekolah Hub", robots: { index: false } };

export default async function AdminLayout({ children }) {
  const user = await currentUser();
  if (!user) return children; // halaman login
  const region = user.regionId ? (await sql`select name from regions where id = ${user.regionId}`)[0]?.name : null;
  const nav = [["/admin", "Ringkasan"], ["/admin/libur", "Libur"], ["/admin/jadwal", "Jadwal"], ["/admin/pengumuman", "Pengumuman"], ["/admin/rute", "Rute"],
    ...(isSuper(user) ? [["/admin/pengguna", "Pengguna"]] : []), ["/admin/log", "Riwayat"], ["/admin/akun", "Akun saya"]];
  return (
    <div className="shell">
      <aside className="side">
        <h1>Bus Sekolah Hub</h1>
        <small>Panel admin</small>
        <nav>{nav.map(([h, l]) => <Link key={h} href={h}>{l}</Link>)}<a href="/" target="_blank">Lihat situs ↗</a></nav>
        <div className="who"><b>{user.username}</b>{isSuper(user) ? "Superadmin · semua kabupaten" : `Admin Kab. ${region}`}<div style={{ marginTop: 8 }}><SignOut /></div></div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
