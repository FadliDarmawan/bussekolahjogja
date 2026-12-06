// Fungsi Vercel: membaca Environment Variables saat RUNTIME (tidak perlu rebuild bila variabel diubah).
export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({
    protomapsApiKey: (process.env.PROTOMAPS_API_KEY || "").trim(),
    pmtilesUrl: (process.env.PMTILES_URL || "").trim(),
  });
}
