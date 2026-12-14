// Public Storefront Synchronization Endpoint
const db = require("./_lib/db");

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const [products, settings] = await Promise.all([
      db.listProducts({ activeOnly: true }),
      db.getStoreSettings()
    ]);

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    return res.status(200).json({
      products: products.map(p => ({
        id: p.id,
        name: p.name,
        category: p.category,
        size: p.size || "250 ml",
        price: p.price,
        currency: p.currency || "IDR",
        description: p.description,
        image: p.image_url,
        stock_qty: p.stock_qty,
        is_active: p.is_active
      })),
      settings: {
        store_name: settings.store_name,
        tagline: settings.tagline,
        whatsapp_number: settings.whatsapp_number,
        pickup_address: settings.pickup_address,
        pickup_maps_url: settings.pickup_maps_url,
        operational_lat: settings.operational_lat,
        operational_lng: settings.operational_lng,
        shipping_config: settings.shipping_config,
        payment_methods: settings.payment_methods
      }
    });
  } catch (err) {
    return res.status(500).json({ error: "Failed to load storefront data", detail: err.message });
  }
};
