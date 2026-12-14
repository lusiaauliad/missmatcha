// Public-safe runtime configuration (never exposes secrets)
const db = require("./_lib/db");

module.exports = function handler(req, res) {
  res.setHeader("Cache-Control", "s-maxage=30, stale-while-revalidate");
  const storage = db.getStorageInfo();
  res.status(200).json({
    googleMapsBrowserKey: process.env.GOOGLE_MAPS_BROWSER_KEY || "",
    hasRoutesServerKey: Boolean(process.env.GOOGLE_ROUTES_SERVER_KEY),
    paymentGatewayConfigured: Boolean(process.env.PAYMENT_GATEWAY_SERVER_KEY),
    paymentProvider: process.env.PAYMENT_GATEWAY_PROVIDER || "Static QRIS (Manual Verification)",
    databaseConfigured: storage.mode === "supabase",
    storageMode: storage.mode
  });
};
