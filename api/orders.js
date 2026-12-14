// Orders API:
// - POST (public customer checkout creation with server validation & stock check)
// - GET / PATCH (admin-only order management & automatic inventory deduction)
const db = require("./_lib/db");
const { requireAdmin } = require("./_lib/auth");

function omitUnitCosts(order) {
  return {
    ...order,
    items: (order.items || []).map(item => {
      const publicItem = { ...item };
      delete publicItem.unit_cost;
      return publicItem;
    })
  };
}

module.exports = async function handler(req, res) {
  try {
    if (req.method === "POST") {
      const order = await db.createCustomerOrder(req.body || {});
      return res.status(201).json({ order: omitUnitCosts(order) });
    }

    if (req.method === "GET") {
      const orderId = req.query && req.query.orderId;
      if (orderId) {
        res.setHeader("Cache-Control", "no-store, max-age=0");
        const order = (await db.listOrders()).find(item => item.id === String(orderId));
        if (!order) return res.status(404).json({ error: "Order not found." });
        return res.status(200).json({ order: omitUnitCosts(order) });
      }

      // Listing all orders remains restricted to verified admins.
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const orders = await db.listOrders();
      return res.status(200).json({ orders });
    }

    if (req.method === "PATCH") {
      const admin = requireAdmin(req, res);
      if (!admin) return;

      const body = req.body || {};
      const orderId = body.orderId || body.id || (req.query && req.query.id);
      if (!orderId) {
        return res.status(400).json({ error: "Order ID is required." });
      }
      if (body.payment_status !== undefined && !db.PAYMENT_STATUSES.includes(body.payment_status)) {
        return res.status(400).json({ error: "Invalid payment status." });
      }
      if (body.order_status !== undefined && !db.ORDER_STATUSES.includes(body.order_status)) {
        return res.status(400).json({ error: "Invalid order status." });
      }
      const updated = await db.updateOrderStatusAndInventory(orderId, body, admin);
      return res.status(200).json({ order: updated });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    const status = err.status || 400;
    return res.status(status).json({ error: err.message || "Order operation failed" });
  }
};
