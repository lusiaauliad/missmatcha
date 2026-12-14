// Vercel Serverless Function: Exposes only public-safe runtime configuration.
// Secret server keys (Routes, Payment Gateway, DB) are NEVER exposed here.

export default function handler(req, res) {
  res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate");
  res.status(200).json({
    googleMapsBrowserKey: process.env.GOOGLE_MAPS_BROWSER_KEY || "",
    hasRoutesServerKey: Boolean(process.env.GOOGLE_ROUTES_SERVER_KEY),
    paymentGatewayConfigured: Boolean(process.env.PAYMENT_GATEWAY_SERVER_KEY),
    paymentProvider: process.env.PAYMENT_GATEWAY_PROVIDER || "Static QRIS (Manual Verification)",
    databaseConfigured: Boolean(process.env.DATABASE_URL)
  });
}
