import LoginButtons from "./LoginButtons.js";

export const dynamic = "force-dynamic";
const ERR = { Configuration: "Login belum dikonfigurasi (cek NEXTAUTH_SECRET)." };

export default function Login({ searchParams }) {
  const err = searchParams?.error;
  return (
    <div className="login">
      <div className="card">
        <h2 style={{ margin: "0 0 4px" }}>Bus Sekolah Hub</h2>
        <p className="muted" style={{ margin: "0 0 16px" }}>Masuk untuk mengelola jadwal, libur, dan pengumuman.</p>
        {err && <div className="flash err" role="alert">{ERR[err] ?? "Gagal masuk. Coba lagi."}</div>}
        <LoginButtons />
      </div>
    </div>
  );
}
