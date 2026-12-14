// Protected Admin Management API (Dashboard, Products, Inventory, Customers, Reports, Settings)
const db = require("./_lib/db");
const { requireAdmin } = require("./_lib/auth");

function buildSalesAnalytics(orders, products) {
  const activeOrders = orders.filter(o => o.order_status !== "Cancelled" && o.payment_status !== "Refunded");
  const paidOrders = activeOrders.filter(o => o.payment_status === "Paid");
  const revenueOrders = paidOrders.length > 0 ? paidOrders : activeOrders;
  const productsById = new Map(products.map(product => [product.id, product]));
  const getNetSalesRevenue = order => Number(order.subtotal ?? Math.max(
    0,
    Number(order.total || 0) - Number(order.shipping_fee || 0)
  ));
  const getOrderCogs = order => (order.items || []).reduce((total, item) => {
    const product = productsById.get(item.product_id);
    const unitCost = item.unit_cost ?? (product && product.cost_price) ?? 0;
    return total + (Number(unitCost) || 0) * (Number(item.quantity) || 0);
  }, 0);

  const grossRevenue = activeOrders.reduce((sum, order) => sum + Number(order.total || 0), 0);
  const netSalesRevenue = activeOrders.reduce((sum, order) => sum + getNetSalesRevenue(order), 0);
  const totalCogs = activeOrders.reduce((sum, order) => sum + getOrderCogs(order), 0);
  const netProfit = netSalesRevenue - totalCogs;
  const totalRevenue = grossRevenue;
  const verifiedRevenue = paidOrders.reduce((s, o) => s + (o.total || 0), 0);
  const totalOrders = orders.length;
  const pendingOrders = orders.filter(o => o.order_status === "Pending").length;

  let productsSold = 0;
  const productUnits = {};
  const productRevenue = {};

  activeOrders.forEach(order => {
    (order.items || []).forEach(item => {
      const q = item.quantity || 0;
      productsSold += q;
      productUnits[item.product_id] = (productUnits[item.product_id] || 0) + q;
      productRevenue[item.product_id] = (productRevenue[item.product_id] || 0) + (item.subtotal || 0);
    });
  });

  // Last 7 days series
  const dailyMap = {};
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const key = d.toISOString().slice(0, 10);
    dailyMap[key] = {
      label: key.slice(5), date: key, revenue: 0, grossRevenue: 0,
      netSalesRevenue: 0, netProfit: 0, orders: 0
    };
  }

  // Last 4 weeks series
  const weeklyMap = {};
  // Monthly series (YYYY-MM)
  const monthlyMap = {};

  activeOrders.forEach(o => {
    const dt = new Date(o.created_at || Date.now());
    const dayKey = dt.toISOString().slice(0, 10);
    const orderGrossRevenue = Number(o.total || 0);
    const orderNetSalesRevenue = getNetSalesRevenue(o);
    const orderNetProfit = orderNetSalesRevenue - getOrderCogs(o);
    if (dailyMap[dayKey]) {
      dailyMap[dayKey].revenue += orderGrossRevenue;
      dailyMap[dayKey].grossRevenue += orderGrossRevenue;
      dailyMap[dayKey].netSalesRevenue += orderNetSalesRevenue;
      dailyMap[dayKey].netProfit += orderNetProfit;
      dailyMap[dayKey].orders += 1;
    }

    // Week bucket (Monday-start ISO-like label)
    const weekDate = new Date(dt);
    const day = weekDate.getDay() || 7;
    weekDate.setDate(weekDate.getDate() - day + 1);
    const weekKey = weekDate.toISOString().slice(0, 10);
    if (!weeklyMap[weekKey]) {
      weeklyMap[weekKey] = {
        label: `Wk ${weekKey.slice(5)}`, date: weekKey, revenue: 0,
        grossRevenue: 0, netSalesRevenue: 0, netProfit: 0, orders: 0
      };
    }
    weeklyMap[weekKey].revenue += orderGrossRevenue;
    weeklyMap[weekKey].grossRevenue += orderGrossRevenue;
    weeklyMap[weekKey].netSalesRevenue += orderNetSalesRevenue;
    weeklyMap[weekKey].netProfit += orderNetProfit;
    weeklyMap[weekKey].orders += 1;

    const monthKey = dayKey.slice(0, 7);
    if (!monthlyMap[monthKey]) {
      monthlyMap[monthKey] = {
        label: monthKey, date: monthKey, revenue: 0,
        grossRevenue: 0, netSalesRevenue: 0, netProfit: 0, orders: 0
      };
    }
    monthlyMap[monthKey].revenue += orderGrossRevenue;
    monthlyMap[monthKey].grossRevenue += orderGrossRevenue;
    monthlyMap[monthKey].netSalesRevenue += orderNetSalesRevenue;
    monthlyMap[monthKey].netProfit += orderNetProfit;
    monthlyMap[monthKey].orders += 1;
  });

  const bestSellers = products
    .map(p => ({
      id: p.id,
      name: p.name,
      size: p.size || "250 ml",
      price: p.price,
      units_sold: productUnits[p.id] || 0,
      revenue: productRevenue[p.id] || 0,
      stock_qty: p.stock_qty
    }))
    .sort((a, b) => b.units_sold - a.units_sold || b.revenue - a.revenue);

  return {
    summary: {
      grossRevenue,
      netSalesRevenue,
      totalCogs,
      netProfit,
      totalRevenue,
      verifiedRevenue,
      totalOrders,
      activeOrdersCount: activeOrders.length,
      productsSold,
      pendingOrders,
      revenueBasisCount: revenueOrders.length
    },
    charts: {
      daily: Object.values(dailyMap),
      weekly: Object.values(weeklyMap).sort((a, b) => a.date.localeCompare(b.date)).slice(-8),
      monthly: Object.values(monthlyMap).sort((a, b) => a.date.localeCompare(b.date)).slice(-12)
    },
    bestSellers
  };
}

module.exports = async function handler(req, res) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  try {
    const urlObj = new URL(req.url, "http://localhost");
    const resource = (req.query && req.query.resource) || urlObj.searchParams.get("resource") || "overview";

    if (req.method === "GET") {
      if (resource === "overview") {
        const [orders, products] = await Promise.all([db.listOrders(), db.listProducts()]);
        const analytics = buildSalesAnalytics(orders, products);
        const lowStockAlerts = products.filter(p => p.stock_qty <= (p.low_stock_threshold ?? 5));
        return res.status(200).json({
          ...analytics,
          recentOrders: orders.slice(0, 6),
          lowStockAlerts,
          storage: db.getStorageInfo()
        });
      }

      if (resource === "products") {
        const products = await db.listProducts();
        return res.status(200).json({ products });
      }

      if (resource === "inventory") {
        const [products, logs] = await Promise.all([db.listProducts(), db.listInventoryLogs(60)]);
        return res.status(200).json({ products, logs });
      }

      if (resource === "customers") {
        const [customers, orders] = await Promise.all([db.listCustomers(), db.listOrders()]);
        const enriched = customers.map(c => {
          const history = orders.filter(o => o.customer_id === c.id || db.normalizePhone(o.customer_phone) === c.phone);
          return {
            ...c,
            orders: history,
            total_orders: history.length,
            total_spent: history.filter(h => h.order_status !== "Cancelled").reduce((s, h) => s + (h.total || 0), 0)
          };
        });
        return res.status(200).json({ customers: enriched });
      }

      if (resource === "reports") {
        const [orders, products] = await Promise.all([db.listOrders(), db.listProducts()]);
        const analytics = buildSalesAnalytics(orders, products);
        return res.status(200).json({
          ...analytics,
          orders
        });
      }

      if (resource === "settings") {
        const settings = await db.getStoreSettings();
        return res.status(200).json({
          settings,
          admin,
          storage: db.getStorageInfo(),
          integrations: {
            supabase: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
            envAdmin: Boolean(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD_HASH),
            sessionSecretConfigured: Boolean(process.env.ADMIN_SESSION_SECRET),
            googleMapsBrowserKey: Boolean(process.env.GOOGLE_MAPS_BROWSER_KEY),
            googleRoutesServerKey: Boolean(process.env.GOOGLE_ROUTES_SERVER_KEY),
            paymentGatewayConfigured: Boolean(process.env.PAYMENT_GATEWAY_SERVER_KEY)
          }
        });
      }

      return res.status(400).json({ error: "Unknown admin resource." });
    }

    const body = req.body || {};

    if (resource === "products") {
      if (req.method === "POST") {
        const product = await db.saveProduct(body, true);
        return res.status(201).json({ product });
      }
      if (req.method === "PUT") {
        const product = await db.saveProduct(body, false);
        return res.status(200).json({ product });
      }
      if (req.method === "PATCH") {
        const id = body.id || urlObj.searchParams.get("id");
        if (!id) return res.status(400).json({ error: "Product ID is required." });
        const product = await db.patchProduct(id, body);
        return res.status(200).json({ product });
      }
      if (req.method === "DELETE") {
        const id = body.id || (req.query && req.query.id) || urlObj.searchParams.get("id");
        if (!id) return res.status(400).json({ error: "Product ID is required." });
        const result = await db.deleteProduct(id);
        return res.status(200).json(result);
      }
    }

    if (resource === "inventory" && req.method === "POST") {
      const result = await db.adjustInventory({
        product_id: body.product_id,
        change_type: body.change_type || "stock_in",
        quantity: body.quantity,
        note: body.note || "",
        created_by: admin.email || "admin"
      });
      return res.status(200).json(result);
    }

    if (resource === "settings" && (req.method === "PUT" || req.method === "PATCH")) {
      const settings = await db.updateStoreSettings(body);
      return res.status(200).json({ settings });
    }

    return res.status(405).json({ error: "Method not allowed for resource." });
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message || "Admin request failed" });
  }
};
