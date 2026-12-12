// Fungsi serverless Vercel: meneruskan kunci Protomaps dari Environment Variables ke peta (kunci ini memang publik di sisi klien).
// Batasi kunci ke domain Anda di dashboard Protomaps.
module.exports = (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({
    protomapsApiKey: process.env.PROTOMAPS_API_KEY || "",
    pmtilesUrl: process.env.PMTILES_URL || "",
  });
};
