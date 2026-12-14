// Miss Matcha Admin Portal Controller
const $ = sel => document.querySelector(sel);
const $$ = sel => document.querySelectorAll(sel);

const money = val => new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0
}).format(Number(val) || 0);

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtDate(iso) {
  if (!iso) return "-";
  return new Date(iso).toLocaleString("id-ID", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"
  });
}

function showToast(msg) {
  const el = $("#adminToast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove("show"), 2600);
}

async function apiFetch(url, options = {}) {
  const opts = {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options
  };
  if (opts.body && typeof opts.body !== "string") {
    opts.body = JSON.stringify(opts.body);
  }
  const resp = await fetch(url, opts);
  const contentType = resp.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await resp.json() : {};

  if (resp.status === 401 && !url.includes("/api/admin-auth")) {
    showAuthGate(false);
    throw new Error(data.error || "Session expired. Please sign in again.");
  }
  if (!resp.ok) {
    throw new Error(data.error || `Request failed (${resp.status})`);
  }
  return data;
}

const state = {
  admin: null,
  storage: null,
  currentView: "dashboard",
  orders: [],
  products: [],
  inventoryLogs: [],
  customers: [],
  reportsData: null,
  reportPeriod: "daily",
  settings: null
};

/* ---------------- AUTHENTICATION GATE ---------------- */

function showAuthGate(needsSetup = false) {
  $("#adminApp").style.display = "none";
  $("#authScreen").style.display = "grid";
  $("#authChecking").style.display = "none";
  $("#loginForm").style.display = needsSetup ? "none" : "block";
  $("#setupForm").style.display = needsSetup ? "block" : "none";
}

function showAdminShell(admin, storage) {
  state.admin = admin;
  state.storage = storage;
  $("#authScreen").style.display = "none";
  $("#adminApp").style.display = "flex";
  $("#adminDisplayName").textContent = admin.name || "Admin";
  $("#adminDisplayEmail").textContent = admin.email || "";
  $("#adminInitials").textContent = (admin.name || "A").slice(0, 1).toUpperCase();
  if ($("#storageModeBadge")) {
    $("#storageModeBadge").textContent = storage?.label || "Connected";
  }
  switchView(state.currentView || "dashboard");
}

async function checkSession() {
  try {
    const res = await apiFetch("/api/admin-auth");
    if (res.authenticated && res.admin) {
      showAdminShell(res.admin, res.storage);
    } else {
      showAuthGate(Boolean(res.needsSetup));
    }
  } catch (err) {
    $("#authChecking").textContent = "Backend API unavailable. Please run via dev-server.js or Vercel.";
  }
}

$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const errEl = $("#loginError");
  errEl.style.display = "none";
  try {
    const res = await apiFetch("/api/admin-auth", {
      method: "POST",
      body: {
        action: "login",
        email: $("#loginEmail").value.trim(),
        password: $("#loginPassword").value
      }
    });
    $("#loginPassword").value = "";
    const status = await apiFetch("/api/admin-auth");
    showAdminShell(res.admin, status.storage);
    showToast("Signed in to Miss Matcha Admin.");
  } catch (err) {
    errEl.textContent = err.message;
    errEl.style.display = "block";
  }
});

$("#setupForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const errEl = $("#setupError");
  errEl.style.display = "none";
  try {
    const res = await apiFetch("/api/admin-auth", {
      method: "POST",
      body: {
        action: "setup",
        name: $("#setupName").value.trim(),
        email: $("#setupEmail").value.trim(),
        password: $("#setupPassword").value
      }
    });
    $("#setupPassword").value = "";
    const status = await apiFetch("/api/admin-auth");
    showAdminShell(res.admin, status.storage);
    showToast("Admin account created successfully.");
  } catch (err) {
    errEl.textContent = err.message;
    errEl.style.display = "block";
  }
});

$("#logoutBtn").addEventListener("click", async () => {
  try {
    await apiFetch("/api/admin-auth", { method: "POST", body: { action: "logout" } });
  } catch {}
  state.admin = null;
  showAuthGate(false);
  showToast("Logged out.");
});

/* ---------------- NAVIGATION & MODALS ---------------- */

const VIEW_TITLES = {
  dashboard: "Dashboard",
  orders: "Order Management",
  products: "Product Catalog",
  inventory: "Inventory & Stock",
  customers: "Customers",
  reports: "Sales Reports",
  settings: "Store & Admin Settings"
};

function closeSidebarMobile() {
  $("#sidebar").classList.remove("open");
  $("#sidebarBackdrop").classList.remove("open");
}

$("#mobileSidebarToggle").addEventListener("click", () => {
  $("#sidebar").classList.toggle("open");
  $("#sidebarBackdrop").classList.toggle("open");
});
$("#sidebarBackdrop").addEventListener("click", closeSidebarMobile);

function switchView(view) {
  if (!VIEW_TITLES[view]) view = "dashboard";
  state.currentView = view;
  $$("#sidebarNav .nav-item").forEach(btn => btn.classList.toggle("active", btn.dataset.view === view));
  $$(".view").forEach(sec => sec.classList.toggle("active", sec.id === `view-${view}`));
  $("#pageTitle").textContent = VIEW_TITLES[view];
  closeSidebarMobile();
  loadCurrentView();
}

$$("#sidebarNav .nav-item[data-view]").forEach(btn => {
  btn.addEventListener("click", () => switchView(btn.dataset.view));
});
$$("[data-goto]").forEach(btn => {
  btn.addEventListener("click", () => switchView(btn.dataset.goto));
});
$("#refreshViewBtn").addEventListener("click", () => {
  loadCurrentView();
  showToast("Data refreshed.");
});

function openModal(id) { $("#" + id).classList.add("open"); }
function closeModal(id) { $("#" + id).classList.remove("open"); }

$$("[data-close-modal]").forEach(btn => {
  btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
});
$$(".modal-backdrop").forEach(bg => {
  bg.addEventListener("click", (e) => {
    if (e.target === bg) bg.classList.remove("open");
  });
});

async function loadCurrentView() {
  try {
    if (state.currentView === "dashboard") await loadDashboard();
    else if (state.currentView === "orders") await loadOrders();
    else if (state.currentView === "products") await loadProducts();
    else if (state.currentView === "inventory") await loadInventory();
    else if (state.currentView === "customers") await loadCustomers();
    else if (state.currentView === "reports") await loadReports();
    else if (state.currentView === "settings") await loadSettings();
  } catch (err) {
    showToast(err.message);
  }
}

/* ---------------- HELPERS: BADGES & CHARTS ---------------- */

function paymentBadge(status) {
  const cls = status === "Paid" ? "badge-paid" : status === "Refunded" ? "badge-refunded" : "badge-unpaid";
  return `<span class="badge ${cls}">${esc(status)}</span>`;
}

function orderBadge(status) {
  const map = {
    "Pending": "badge-pending",
    "Processing": "badge-processing",
    "Out for Delivery": "badge-shipped",
    "Ready for Pickup": "badge-ready",
    "Shipped": "badge-shipped",
    "Completed": "badge-completed",
    "Cancelled": "badge-cancelled"
  };
  return `<span class="badge ${map[status] || "badge-pending"}">${esc(status)}</span>`;
}

function renderBarChart(containerEl, series) {
  if (!containerEl) return;
  if (!series || !series.length) {
    containerEl.innerHTML = `<div class="empty-state">No sales records available yet for this period.</div>`;
    return;
  }
  const maxVal = Math.max(...series.map(d => d.grossRevenue ?? d.revenue ?? 0), 1);
  containerEl.innerHTML = `
    <div class="chart-bars">
      ${series.map(point => {
        const grossRevenue = point.grossRevenue ?? point.revenue ?? 0;
        const pct = Math.max(3, Math.round((grossRevenue / maxVal) * 100));
        const shortVal = grossRevenue >= 1000000
          ? `${(grossRevenue / 1000000).toFixed(1)}M`
          : grossRevenue >= 1000
            ? `${Math.round(grossRevenue / 1000)}k`
            : `${grossRevenue}`;
        return `
          <div class="chart-col" title="${esc(point.date)} · Gross: ${money(grossRevenue)} · Net Sales: ${money(point.netSalesRevenue || 0)} · Net Profit: ${money(point.netProfit || 0)} · ${point.orders} orders">
            <span class="chart-val">${grossRevenue > 0 ? shortVal : "0"}</span>
            <div class="chart-bar-wrap">
              <div class="chart-bar" style="height:${pct}%"></div>
            </div>
            <span class="chart-label">${esc(point.label)}</span>
          </div>
        `;
      }).join("")}
    </div>
  `;
}

/* ---------------- VIEW 1: DASHBOARD ---------------- */

async function loadDashboard() {
  const data = await apiFetch("/api/admin-manage?resource=overview");
  const { summary, charts, recentOrders, lowStockAlerts } = data;

  $("#kpiGrossRevenue").textContent = money(summary.grossRevenue ?? summary.totalRevenue);
  $("#kpiNetSales").textContent = money(summary.netSalesRevenue || 0);
  $("#kpiNetProfit").textContent = money(summary.netProfit || 0);
  $("#kpiVerifiedRevenue").textContent = `Termasuk ongkir · Paid: ${money(summary.verifiedRevenue)}`;
  $("#kpiOrders").textContent = summary.totalOrders;
  $("#kpiSold").textContent = summary.productsSold;
  $("#kpiPending").textContent = summary.pendingOrders;

  const pendingBadge = $("#navPendingBadge");
  if (summary.pendingOrders > 0) {
    pendingBadge.textContent = summary.pendingOrders;
    pendingBadge.style.display = "inline-block";
  } else {
    pendingBadge.style.display = "none";
  }

  const lowBadge = $("#navLowStockBadge");
  if (lowStockAlerts.length > 0) {
    lowBadge.textContent = lowStockAlerts.length;
    lowBadge.style.display = "inline-block";
  } else {
    lowBadge.style.display = "none";
  }

  renderBarChart($("#dashboardChart"), charts.daily);

  if (!lowStockAlerts.length) {
    $("#lowStockList").innerHTML = `<div class="empty-state">All product stocks are healthy.</div>`;
  } else {
    $("#lowStockList").innerHTML = lowStockAlerts.map(p => `
      <div class="alert-item ${p.stock_qty === 0 ? "out" : ""}">
        <div>
          <strong>${esc(p.name)}</strong>
          <div class="muted">${esc(p.size || "250 ml")}</div>
        </div>
        <span class="badge ${p.stock_qty === 0 ? "badge-out" : "badge-low"}">
          ${p.stock_qty === 0 ? "Out of Stock" : `${p.stock_qty} left`}
        </span>
      </div>
    `).join("");
  }

  if (!recentOrders.length) {
    $("#recentOrdersBody").innerHTML = `<tr><td colspan="7" class="empty-state">No customer orders recorded yet.</td></tr>`;
  } else {
    $("#recentOrdersBody").innerHTML = recentOrders.map(o => `
      <tr>
        <td><strong>#${esc(o.id)}</strong></td>
        <td>${esc(o.customer_name)}<br><small class="muted">${esc(o.customer_phone)}</small></td>
        <td>${esc(o.method)}</td>
        <td>${paymentBadge(o.payment_status)}</td>
        <td>${orderBadge(o.order_status)}</td>
        <td><strong>${money(o.total)}</strong></td>
        <td><small class="muted">${fmtDate(o.created_at)}</small></td>
      </tr>
    `).join("");
  }
}

/* ---------------- VIEW 2: ORDERS ---------------- */

async function loadOrders() {
  const data = await apiFetch("/api/orders");
  state.orders = data.orders || [];
  renderOrdersTable();
}

function renderOrdersTable() {
  const q = ($("#orderSearchInput").value || "").trim().toLowerCase();
  const osFilter = $("#orderStatusFilter").value;
  const psFilter = $("#paymentStatusFilter").value;

  const filtered = state.orders.filter(o => {
    if (osFilter !== "all" && o.order_status !== osFilter) return false;
    if (psFilter !== "all" && o.payment_status !== psFilter) return false;
    if (q) {
      const hay = `${o.id} ${o.customer_name} ${o.customer_phone}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (!filtered.length) {
    $("#ordersTableBody").innerHTML = `<tr><td colspan="8" class="empty-state">No matching orders found.</td></tr>`;
    return;
  }

  $("#ordersTableBody").innerHTML = filtered.map(o => {
    const itemsSummary = (o.items || []).map(i => `${esc(i.product_name)} ×${i.quantity}`).join(", ");
    const fulfillment = o.method === "Delivery"
      ? `Delivery (${o.delivery_distance ?? "-"} km)`
      : `Pickup (${esc(o.pickup_date || "")} ${esc(o.pickup_time || "")})`;
    return `
      <tr>
        <td><strong>#${esc(o.id)}</strong><br><small class="muted">${fmtDate(o.created_at)}</small></td>
        <td><strong>${esc(o.customer_name)}</strong><br><small class="muted">${esc(o.customer_phone)}</small></td>
        <td><small>${itemsSummary || "-"}</small></td>
        <td><small>${fulfillment}</small></td>
        <td>${paymentBadge(o.payment_status)}</td>
        <td>${orderBadge(o.order_status)}</td>
        <td><strong>${money(o.total)}</strong></td>
        <td>
          <div class="action-row">
            <button type="button" class="btn btn-outline btn-sm" data-view-order="${esc(o.id)}">Manage</button>
            ${o.payment_status === "Unpaid" && o.order_status !== "Cancelled"
              ? `<button type="button" class="btn btn-matcha btn-sm" data-verify-order="${esc(o.id)}">Verify Paid</button>`
              : ""}
            <button type="button" class="btn btn-outline btn-sm" data-print-order="${esc(o.id)}">🖨</button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

$("#orderSearchInput").addEventListener("input", renderOrdersTable);
$("#orderStatusFilter").addEventListener("change", renderOrdersTable);
$("#paymentStatusFilter").addEventListener("change", renderOrdersTable);

$("#ordersTableBody").addEventListener("click", async (e) => {
  const viewBtn = e.target.closest("[data-view-order]");
  const verifyBtn = e.target.closest("[data-verify-order]");
  const printBtn = e.target.closest("[data-print-order]");

  if (viewBtn) {
    openOrderDetailModal(viewBtn.dataset.viewOrder);
  } else if (verifyBtn) {
    await updateOrder(verifyBtn.dataset.verifyOrder, { payment_status: "Paid", proof_note: "Verified manually by Admin" });
  } else if (printBtn) {
    printOrderInvoice(printBtn.dataset.printOrder);
  }
});

function formatWaPhone(raw) {
  let digits = String(raw || "").replace(/\D/g, "");
  if (digits.startsWith("0")) digits = "62" + digits.slice(1);
  else if (digits.startsWith("8")) digits = "62" + digits;
  return digits;
}

function sendVerifiedWhatsApp(order) {
  if (!order || !order.customer_phone) return;
  const waPhone = formatWaPhone(order.customer_phone);
  if (!waPhone) return;

  const itemLines = (order.items || [])
    .map(i => `• ${i.product_name} (${i.quantity}x) - ${money(i.subtotal)}`)
    .join("\n");

  const deliveryInfo = order.method === "Delivery"
    ? `Pengiriman: Delivery ke ${order.delivery_address || "-"}`
    : `Pengambilan: Pickup di ${order.pickup_location || "-"} (${order.pickup_date || ""} ${order.pickup_time || ""} WIB)`;

  const message =
    `Halo *${order.customer_name}*! 🍵✨\n\n` +
    `Pembayaran untuk pesanan kamu di *Miss Matcha* telah *TERVERIFIKASI* ✅\n\n` +
    `*ID Pesanan:* #${order.id}\n` +
    `*Rincian Pesanan:*\n${itemLines}\n\n` +
    `*Total Dibayar:* ${money(order.total)}\n` +
    `*Metode:* ${deliveryInfo}\n\n` +
    `Pesanan kamu sedang kami proses. Terima kasih sudah memesan di Miss Matcha! 💚`;

  const waUrl = `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`;
  window.open(waUrl, "_blank", "noopener");
}

async function updateOrder(orderId, payload) {
  try {
    const existingOrder = (state.orders || []).find(x => x.id === orderId);
    const wasUnpaid = existingOrder && existingOrder.payment_status !== "Paid";
    const patch = { ...payload };
    if (payload.payment_status === "Paid" && existingOrder && existingOrder.order_status === "Pending") {
      patch.order_status = "Processing";
    }

    await apiFetch("/api/orders", {
      method: "PATCH",
      body: { orderId, ...patch }
    });

    showToast(`Order #${orderId} updated.`);
    await loadOrders();

    // Otomatis buka WhatsApp customer jika status pembayaran baru saja diubah menjadi Paid
    if (payload.payment_status === "Paid" && wasUnpaid) {
      const updatedOrder = (state.orders || []).find(x => x.id === orderId) || existingOrder;
      sendVerifiedWhatsApp(updatedOrder);
    }

    if ($("#orderDetailModal").classList.contains("open")) {
      openOrderDetailModal(orderId);
    }
  } catch (err) {
    showToast(err.message);
  }
}

function openOrderDetailModal(orderId) {
  const o = state.orders.find(x => x.id === orderId);
  if (!o) return;
  $("#modalOrderTitle").textContent = `Order #${o.id}`;

  const deliveryBlock = o.method === "Delivery"
    ? `<p><strong>Address:</strong> ${esc(o.delivery_address || "-")}</p>
       <p><strong>Distance:</strong> ${o.delivery_distance ?? "-"} km · Shipping: ${money(o.shipping_fee)}</p>
       ${o.maps_url ? `<p><a href="${esc(o.maps_url)}" target="_blank" rel="noopener" class="link-subtle">📍 Open Customer Pin on Google Maps ↗</a></p>` : ""}`
    : `<p><strong>Pickup Location:</strong> ${esc(o.pickup_location || "-")}</p>
       <p><strong>Pickup Schedule:</strong> ${esc(o.pickup_date || "-")} ${esc(o.pickup_time || "")} WIB</p>
       ${o.pickup_travel_distance ? `<p><strong>Est. Customer Travel:</strong> ${o.pickup_travel_distance} km (~${o.pickup_travel_duration} min)</p>` : ""}
       ${o.pickup_maps_url ? `<p><a href="${esc(o.pickup_maps_url)}" target="_blank" rel="noopener" class="link-subtle">📍 View Pickup Location ↗</a></p>` : ""}`;

  $("#orderDetailBody").innerHTML = `
    <div class="detail-grid">
      <div class="detail-box">
        <h4>Customer Information</h4>
        <p><strong>Name:</strong> ${esc(o.customer_name)}</p>
        <p><strong>WhatsApp:</strong> ${esc(o.customer_phone)}</p>
        <p><strong>Created:</strong> ${fmtDate(o.created_at)}</p>
        ${o.notes ? `<p><strong>Notes:</strong> "${esc(o.notes)}"</p>` : ""}
      </div>
      <div class="detail-box">
        <h4>${esc(o.method)} Details</h4>
        ${deliveryBlock}
      </div>
    </div>

    <div class="detail-box" style="margin-bottom:16px;">
      <h4>Ordered Items ${o.inventory_deducted ? '<span class="badge badge-ok" style="margin-left:8px;">Inventory Deducted</span>' : '<span class="badge badge-pending" style="margin-left:8px;">Stock Reserved Pending</span>'}</h4>
      <table class="data-table">
        <thead><tr><th>Product</th><th>Options</th><th>Qty</th><th>Unit Price</th><th>Subtotal</th></tr></thead>
        <tbody>
          ${(o.items || []).map(i => `
            <tr>
              <td>${esc(i.product_name)}</td>
              <td><small class="muted">${esc([i.sugar_level, i.ice_level].filter(Boolean).join(", ") || "-")}</small></td>
              <td>${i.quantity}</td>
              <td>${money(i.unit_price)}</td>
              <td><strong>${money(i.subtotal)}</strong></td>
            </tr>
          `).join("")}
        </tbody>
      </table>
      <div style="text-align:right;margin-top:10px;font-size:13px;">
        Subtotal: <strong>${money(o.subtotal)}</strong> · Shipping: <strong>${money(o.shipping_fee)}</strong> · Total: <strong style="color:var(--forest);font-size:16px;">${money(o.total)}</strong>
      </div>
    </div>

    <div class="detail-grid">
      <div class="detail-box">
        <h4>Order Status</h4>
        <select id="detailOrderStatus">
          ${["Pending", "Processing", "Out for Delivery", "Ready for Pickup", "Completed"].map(st =>
            `<option value="${st}" ${st === o.order_status ? "selected" : ""}>${st}</option>`
          ).join("")}
        </select>
        <div class="action-row" style="margin-top:10px;">
          <button type="button" class="btn btn-primary btn-sm" id="saveOrderStatusBtn">Update Status</button>
          ${o.order_status !== "Cancelled" ? `<button type="button" class="btn btn-danger btn-sm" id="cancelOrderBtn">Cancel Order</button>` : ""}
        </div>
      </div>

      <div class="detail-box">
        <h4>Payment Status (${esc(o.payment_status)})</h4>
        <select id="detailPaymentStatus">
          ${["Unpaid", "Paid", "Refunded"].map(st =>
            `<option value="${st}" ${st === o.payment_status ? "selected" : ""}>${st}</option>`
          ).join("")}
        </select>
        <div class="action-row" style="margin-top:10px;">
          <button type="button" class="btn btn-matcha btn-sm" id="savePaymentStatusBtn">Save Payment</button>
          <button type="button" class="btn btn-outline btn-sm" id="detailPrintInvoiceBtn">🖨 Print Invoice</button>
        </div>
      </div>
    </div>
  `;

  $("#saveOrderStatusBtn").onclick = () => updateOrder(o.id, { order_status: $("#detailOrderStatus").value });
  $("#savePaymentStatusBtn").onclick = () => updateOrder(o.id, { payment_status: $("#detailPaymentStatus").value });
  if ($("#cancelOrderBtn")) {
    $("#cancelOrderBtn").onclick = () => updateOrder(o.id, { order_status: "Cancelled" });
  }
  $("#detailPrintInvoiceBtn").onclick = () => printOrderInvoice(o.id);

  openModal("orderDetailModal");
}

function printOrderInvoice(orderId) {
  const o = state.orders.find(x => x.id === orderId);
  if (!o) return;
  $("#printableInvoice").innerHTML = `
    <div class="inv-header">
      <div>
        <h2 style="margin:0;">Miss Matcha</h2>
        <small>Authentic Pure Matcha Can in Semarang</small>
      </div>
      <div style="text-align:right;">
        <strong>INVOICE #${esc(o.id)}</strong><br>
        <small>${fmtDate(o.created_at)}</small>
      </div>
    </div>
    <p><strong>Customer:</strong> ${esc(o.customer_name)} (${esc(o.customer_phone)})<br>
       <strong>Fulfillment:</strong> ${esc(o.method)} — ${esc(o.method === "Delivery" ? o.delivery_address : o.pickup_location)}<br>
       <strong>Payment Status:</strong> ${esc(o.payment_status)} · <strong>Order Status:</strong> ${esc(o.order_status)}</p>
    <table class="inv-table">
      <thead><tr><th>Item</th><th>Options</th><th>Qty</th><th>Price</th><th>Subtotal</th></tr></thead>
      <tbody>
        ${(o.items || []).map(i => `
          <tr>
            <td>${esc(i.product_name)}</td>
            <td>${esc([i.sugar_level, i.ice_level].filter(Boolean).join(", ") || "-")}</td>
            <td>${i.quantity}</td>
            <td>${money(i.unit_price)}</td>
            <td>${money(i.subtotal)}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
    <div class="inv-totals">
      <p>Subtotal: ${money(o.subtotal)}</p>
      <p>Shipping Fee: ${money(o.shipping_fee)}</p>
      <h3>Total Paid/Due: ${money(o.total)}</h3>
    </div>
  `;
  window.print();
}

/* ---------------- VIEW 3: PRODUCTS ---------------- */

async function loadProducts() {
  const data = await apiFetch("/api/admin-manage?resource=products");
  state.products = data.products || [];
  renderProductsTable();
}

function renderProductsTable() {
  if (!state.products.length) {
    $("#productsTableBody").innerHTML = `<tr><td colspan="8" class="empty-state">No products found.</td></tr>`;
    return;
  }
  $("#productsTableBody").innerHTML = state.products.map(p => {
    const costPrice = Number(p.cost_price) || 0;
    const unitMargin = Number(p.price) - costPrice;
    const marginPercent = p.price ? (unitMargin / Number(p.price)) * 100 : 0;
    return `
    <tr>
      <td>
        <div class="prod-cell">
          <img class="prod-thumb" src="${esc(p.image_url || "images/pure-matcha.jpg")}" alt="${esc(p.name)}" onerror="this.style.visibility='hidden'">
          <div>
            <strong>${esc(p.name)}</strong>
            <div class="muted">${esc(p.category)}</div>
          </div>
        </div>
      </td>
      <td>${esc(p.size || "250 ml")}</td>
      <td><strong>${money(p.price)}</strong></td>
      <td>${money(costPrice)}</td>
      <td><strong>${money(unitMargin)}</strong><br><small class="muted">${marginPercent.toFixed(1)}% margin</small></td>
      <td>
        <span class="badge ${p.stock_qty <= (p.low_stock_threshold ?? 5) ? (p.stock_qty === 0 ? "badge-out" : "badge-low") : "badge-ok"}">
          ${p.stock_qty} cans
        </span>
      </td>
      <td>
        <span class="badge ${p.is_active ? "badge-active" : "badge-inactive"}">
          ${p.is_active ? "Active" : "Inactive"}
        </span>
      </td>
      <td>
        <div class="action-row">
          <button type="button" class="btn btn-outline btn-sm" data-edit-prod="${esc(p.id)}">Edit</button>
          <button type="button" class="btn btn-outline btn-sm" data-toggle-prod="${esc(p.id)}">${p.is_active ? "Deactivate" : "Activate"}</button>
          <button type="button" class="btn btn-danger btn-sm" data-del-prod="${esc(p.id)}">Delete</button>
        </div>
      </td>
    </tr>
  `;
  }).join("");
}

$("#openAddProductBtn").addEventListener("click", () => {
  $("#productModalTitle").textContent = "Add New Product";
  $("#prodIsNew").value = "true";
  $("#prodId").value = "";
  $("#prodName").value = "";
  $("#prodCategory").value = "drink";
  $("#prodSize").value = "250 ml";
  $("#prodPrice").value = "22000";
  $("#prodCostPrice").value = "0";
  $("#prodStock").value = "25";
  $("#prodThreshold").value = "5";
  $("#prodDesc").value = "";
  $("#prodImageUrl").value = "";
  $("#prodImageFile").value = "";
  $("#prodImagePreviewWrap").style.display = "none";
  $("#prodActive").checked = true;
  openModal("productModal");
});

$("#prodImageFile").addEventListener("change", (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 700;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      canvas.getContext("2d").drawImage(img, 0, 0, width, height);
      const compressed = canvas.toDataURL("image/jpeg", 0.82);
      $("#prodImageUrl").value = compressed;
      $("#prodImagePreview").src = compressed;
      $("#prodImagePreviewWrap").style.display = "block";
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
});

$("#prodImageUrl").addEventListener("input", () => {
  const val = $("#prodImageUrl").value.trim();
  if (val) {
    $("#prodImagePreview").src = val;
    $("#prodImagePreviewWrap").style.display = "block";
  } else {
    $("#prodImagePreviewWrap").style.display = "none";
  }
});

$("#productsTableBody").addEventListener("click", async (e) => {
  const editBtn = e.target.closest("[data-edit-prod]");
  const toggleBtn = e.target.closest("[data-toggle-prod]");
  const delBtn = e.target.closest("[data-del-prod]");

  if (editBtn) {
    const p = state.products.find(x => x.id === editBtn.dataset.editProd);
    if (!p) return;
    $("#productModalTitle").textContent = `Edit ${p.name}`;
    $("#prodIsNew").value = "false";
    $("#prodId").value = p.id;
    $("#prodName").value = p.name;
    $("#prodCategory").value = p.category || "drink";
    $("#prodSize").value = p.size || "250 ml";
    $("#prodPrice").value = p.price;
    $("#prodCostPrice").value = p.cost_price ?? 0;
    $("#prodStock").value = p.stock_qty;
    $("#prodThreshold").value = p.low_stock_threshold ?? 5;
    $("#prodDesc").value = p.description || "";
    $("#prodImageUrl").value = p.image_url || "";
    $("#prodImageFile").value = "";
    if (p.image_url) {
      $("#prodImagePreview").src = p.image_url;
      $("#prodImagePreviewWrap").style.display = "block";
    } else {
      $("#prodImagePreviewWrap").style.display = "none";
    }
    $("#prodActive").checked = Boolean(p.is_active);
    openModal("productModal");
  } else if (toggleBtn) {
    const p = state.products.find(x => x.id === toggleBtn.dataset.toggleProd);
    if (!p) return;
    try {
      await apiFetch("/api/admin-manage?resource=products", {
        method: "PATCH",
        body: { id: p.id, is_active: !p.is_active }
      });
      showToast(`${p.name} is now ${!p.is_active ? "Active" : "Inactive"}.`);
      await loadProducts();
    } catch (err) {
      showToast(err.message);
    }
  } else if (delBtn) {
    const id = delBtn.dataset.delProd;
    try {
      await apiFetch(`/api/admin-manage?resource=products&id=${encodeURIComponent(id)}`, {
        method: "DELETE"
      });
      showToast("Product removed / archived.");
      await loadProducts();
    } catch (err) {
      showToast(err.message);
    }
  }
});

$("#productForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const isNew = $("#prodIsNew").value === "true";
  const payload = {
    id: isNew ? undefined : $("#prodId").value,
    name: $("#prodName").value.trim(),
    category: $("#prodCategory").value,
    size: $("#prodSize").value.trim() || "250 ml",
    price: Number($("#prodPrice").value) || 0,
    cost_price: Number($("#prodCostPrice").value) || 0,
    currency: "IDR",
    stock_qty: Number($("#prodStock").value) || 0,
    low_stock_threshold: Number($("#prodThreshold").value) || 5,
    description: $("#prodDesc").value.trim(),
    image_url: $("#prodImageUrl").value.trim() || "images/pure-matcha.jpg",
    is_active: $("#prodActive").checked
  };
  try {
    await apiFetch("/api/admin-manage?resource=products", {
      method: isNew ? "POST" : "PUT",
      body: payload
    });
    closeModal("productModal");
    showToast(isNew ? "Product added & synced to storefront." : "Product updated.");
    await loadProducts();
  } catch (err) {
    showToast(err.message);
  }
});

/* ---------------- VIEW 4: INVENTORY ---------------- */

async function loadInventory() {
  const data = await apiFetch("/api/admin-manage?resource=inventory");
  state.products = data.products || [];
  state.inventoryLogs = data.logs || [];

  $("#invProductSelect").innerHTML = state.products.map(p =>
    `<option value="${esc(p.id)}">${esc(p.name)} (Current: ${p.stock_qty})</option>`
  ).join("");

  $("#inventoryTableBody").innerHTML = state.products.map(p => {
    const isLow = p.stock_qty <= (p.low_stock_threshold ?? 5);
    return `
      <tr>
        <td><strong>${esc(p.name)}</strong><br><small class="muted">${esc(p.size || "250 ml")}</small></td>
        <td><strong>${p.stock_qty}</strong></td>
        <td>${p.low_stock_threshold ?? 5}</td>
        <td>
          ${p.stock_qty === 0
            ? `<span class="badge badge-out">Out of Stock</span>`
            : isLow
              ? `<span class="badge badge-low">Low Stock</span>`
              : `<span class="badge badge-ok">Healthy</span>`}
        </td>
        <td>
          <div class="action-row">
            <button type="button" class="btn btn-outline btn-sm" data-quick-inv="${esc(p.id)}" data-type="stock_in" data-qty="5">+5</button>
            <button type="button" class="btn btn-outline btn-sm" data-quick-inv="${esc(p.id)}" data-type="stock_out" data-qty="1">-1</button>
          </div>
        </td>
      </tr>
    `;
  }).join("");

  if (!state.inventoryLogs.length) {
    $("#inventoryLogsBody").innerHTML = `<tr><td colspan="6" class="empty-state">No stock movements logged yet.</td></tr>`;
  } else {
    $("#inventoryLogsBody").innerHTML = state.inventoryLogs.map(log => `
      <tr>
        <td><small class="muted">${fmtDate(log.created_at)}</small></td>
        <td><strong>${esc(log.product_name)}</strong></td>
        <td><span class="badge ${log.quantity_delta >= 0 ? "badge-ok" : "badge-low"}">${esc(log.change_type)}</span></td>
        <td><strong>${log.quantity_delta >= 0 ? `+${log.quantity_delta}` : log.quantity_delta}</strong></td>
        <td>${log.stock_after}</td>
        <td><small>${esc(log.note || "-")}</small></td>
      </tr>
    `).join("");
  }
}

$("#inventoryTableBody").addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-quick-inv]");
  if (!btn) return;
  try {
    await apiFetch("/api/admin-manage?resource=inventory", {
      method: "POST",
      body: {
        product_id: btn.dataset.quickInv,
        change_type: btn.dataset.type,
        quantity: Number(btn.dataset.qty),
        note: "Quick adjustment from Inventory table"
      }
    });
    showToast("Stock updated.");
    await loadInventory();
  } catch (err) {
    showToast(err.message);
  }
});

$("#stockMovementForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await apiFetch("/api/admin-manage?resource=inventory", {
      method: "POST",
      body: {
        product_id: $("#invProductSelect").value,
        change_type: $("#invTypeSelect").value,
        quantity: Number($("#invQtyInput").value),
        note: $("#invNoteInput").value.trim()
      }
    });
    $("#invNoteInput").value = "";
    showToast("Stock movement recorded.");
    await loadInventory();
  } catch (err) {
    showToast(err.message);
  }
});

/* ---------------- VIEW 5: CUSTOMERS ---------------- */

async function loadCustomers() {
  const data = await apiFetch("/api/admin-manage?resource=customers");
  state.customers = data.customers || [];
  renderCustomersTable();
}

function renderCustomersTable() {
  const q = ($("#customerSearchInput").value || "").trim().toLowerCase();
  const list = state.customers.filter(c => {
    if (!q) return true;
    return `${c.name} ${c.phone}`.toLowerCase().includes(q);
  });

  if (!list.length) {
    $("#customersTableBody").innerHTML = `<tr><td colspan="6" class="empty-state">No customers recorded yet.</td></tr>`;
    return;
  }

  $("#customersTableBody").innerHTML = list.map(c => `
    <tr>
      <td><strong>${esc(c.name)}</strong></td>
      <td><a href="https://wa.me/${esc(c.phone)}" target="_blank" rel="noopener" class="link-subtle">${esc(c.phone)} ↗</a></td>
      <td>${c.total_orders || 0}</td>
      <td><strong>${money(c.total_spent || 0)}</strong></td>
      <td><small class="muted">${fmtDate(c.last_order_at)}</small></td>
      <td><button type="button" class="btn btn-outline btn-sm" data-cust-history="${esc(c.id)}">View History</button></td>
    </tr>
  `).join("");
}

$("#customerSearchInput").addEventListener("input", renderCustomersTable);

$("#customersTableBody").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-cust-history]");
  if (!btn) return;
  const cust = state.customers.find(c => c.id === btn.dataset.custHistory);
  if (!cust) return;
  $("#customerModalTitle").textContent = `${cust.name} (${cust.phone})`;
  $("#customerModalBody").innerHTML = !(cust.orders || []).length
    ? `<div class="empty-state">No orders recorded for this customer.</div>`
    : `<table class="data-table">
        <thead><tr><th>Order ID</th><th>Date</th><th>Items</th><th>Method</th><th>Status</th><th>Total</th></tr></thead>
        <tbody>
          ${cust.orders.map(o => `
            <tr>
              <td><strong>#${esc(o.id)}</strong></td>
              <td><small class="muted">${fmtDate(o.created_at)}</small></td>
              <td><small>${(o.items || []).map(i => `${esc(i.product_name)} ×${i.quantity}`).join(", ")}</small></td>
              <td>${esc(o.method)}</td>
              <td>${orderBadge(o.order_status)}</td>
              <td><strong>${money(o.total)}</strong></td>
            </tr>
          `).join("")}
        </tbody>
      </table>`;
  openModal("customerModal");
});

/* ---------------- VIEW 6: SALES REPORTS & CSV EXPORT ---------------- */

async function loadReports() {
  state.reportsData = await apiFetch("/api/admin-manage?resource=reports");
  renderReportsView();
}

function renderReportsView() {
  if (!state.reportsData) return;
  const { summary, charts, bestSellers } = state.reportsData;
  const series = charts[state.reportPeriod] || charts.daily || [];

  const periodGrossRevenue = series.reduce((sum, point) => sum + Number(point.grossRevenue ?? point.revenue ?? 0), 0);
  const periodNetSalesRevenue = series.reduce((sum, point) => sum + Number(point.netSalesRevenue || 0), 0);
  const periodNetProfit = series.reduce((sum, point) => sum + Number(point.netProfit || 0), 0);
  const periodOrd = series.reduce((s, d) => s + (d.orders || 0), 0);

  $("#repGrossRevenue").textContent = money(state.reportPeriod === "daily" ? summary.grossRevenue ?? summary.totalRevenue : periodGrossRevenue);
  $("#repNetSales").textContent = money(state.reportPeriod === "daily" ? summary.netSalesRevenue : periodNetSalesRevenue);
  $("#repNetProfit").textContent = money(state.reportPeriod === "daily" ? summary.netProfit : periodNetProfit);
  $("#repOrders").textContent = state.reportPeriod === "daily" ? summary.activeOrdersCount : periodOrd;
  $("#repUnits").textContent = summary.productsSold;

  renderBarChart($("#reportChart"), series);

  $("#bestSellersBody").innerHTML = !bestSellers.length
    ? `<tr><td colspan="6" class="empty-state">No product sales yet.</td></tr>`
    : bestSellers.map(b => `
      <tr>
        <td><strong>${esc(b.name)}</strong></td>
        <td>${esc(b.size)}</td>
        <td>${money(b.price)}</td>
        <td><strong>${b.units_sold}</strong></td>
        <td><strong>${money(b.revenue)}</strong></td>
        <td>${b.stock_qty} cans</td>
      </tr>
    `).join("");
}

$$("#reportPeriodTabs .seg-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    $$("#reportPeriodTabs .seg-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.reportPeriod = btn.dataset.period;
    renderReportsView();
  });
});

$("#exportCsvBtn").addEventListener("click", () => {
  const orders = (state.reportsData && state.reportsData.orders) || [];
  const header = ["Order ID", "Date", "Customer Name", "WhatsApp", "Method", "Items", "Subtotal", "Shipping Fee", "Total", "Payment Status", "Order Status"];
  const rows = orders.map(o => [
    o.id,
    o.created_at,
    o.customer_name,
    o.customer_phone,
    o.method,
    (o.items || []).map(i => `${i.product_name} x${i.quantity}`).join(" | "),
    o.subtotal,
    o.shipping_fee,
    o.total,
    o.payment_status,
    o.order_status
  ].map(cell => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","));

  const csvContent = [header.join(","), ...rows].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `missmatcha-sales-${state.reportPeriod}-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
  showToast("Sales report CSV downloaded.");
});

/* ---------------- VIEW 7: SETTINGS ---------------- */

async function loadSettings() {
  const data = await apiFetch("/api/admin-manage?resource=settings");
  const { settings, admin, storage, integrations } = data;
  state.settings = settings;

  $("#setStoreName").value = settings.store_name || "Miss Matcha";
  $("#setWhatsapp").value = settings.whatsapp_number || "";
  $("#setTagline").value = settings.tagline || "";
  $("#setPickupAddress").value = settings.pickup_address || "";
  $("#setPickupMapsUrl").value = settings.pickup_maps_url || "";

  const sc = settings.shipping_config || {};
  $("#setTier1").value = sc.tier1_fee ?? 8000;
  $("#setTier2").value = sc.tier2_fee ?? 12000;
  $("#setTier3").value = sc.tier3_fee ?? 16000;
  $("#setTier4").value = sc.tier4_fee ?? 20000;
  $("#setTier5").value = sc.tier5_fee ?? 25000;
  $("#setMaxKm").value = sc.max_km ?? 15;

  const pm = settings.payment_methods || {};
  $("#setPayQris").checked = pm.qris_static !== false;
  $("#setPayWaVerify").checked = pm.whatsapp_manual_verification !== false;
  $("#setPayBank").checked = Boolean(pm.bank_transfer);
  $("#setBankDetails").value = pm.bank_details || "";

  $("#setAdminName").value = admin?.name || "";
  $("#setAdminEmail").value = admin?.email || "";
  $("#setCurrentPassword").value = "";
  $("#setNewPassword").value = "";

  $("#envIntegrationChecklist").innerHTML = `
    <div class="env-row"><span>Shared Database</span><strong>${integrations.supabase ? "✅ Supabase Connected" : `⚠️ ${esc(storage.mode)}`}</strong></div>
    <div class="env-row"><span>Admin Env Auth</span><strong>${integrations.envAdmin ? "✅ ENV Hash Active" : "ℹ️ DB Admin Auth Active"}</strong></div>
    <div class="env-row"><span>Session Secret</span><strong>${integrations.sessionSecretConfigured ? "✅ ENV Secret Set" : "ℹ️ Local Generated Secret"}</strong></div>
    <div class="env-row"><span>Google Maps JS Key</span><strong>${integrations.googleMapsBrowserKey ? "✅ Configured" : "⚠️ OSM Fallback Active"}</strong></div>
    <div class="env-row"><span>Google Routes Key</span><strong>${integrations.googleRoutesServerKey ? "✅ Configured" : "⚠️ OSRM Fallback Active"}</strong></div>
    <div class="env-row"><span>Dynamic QRIS Gateway</span><strong>${integrations.paymentGatewayConfigured ? "✅ Configured" : "⚠️ Static QRIS + Manual Verify"}</strong></div>
  `;
}

$("#storeSettingsForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await apiFetch("/api/admin-manage?resource=settings", {
      method: "PUT",
      body: {
        store_name: $("#setStoreName").value.trim(),
        whatsapp_number: $("#setWhatsapp").value.trim(),
        tagline: $("#setTagline").value.trim(),
        pickup_address: $("#setPickupAddress").value.trim(),
        pickup_maps_url: $("#setPickupMapsUrl").value.trim(),
        shipping_config: {
          tier1_max: 3, tier1_fee: Number($("#setTier1").value) || 0,
          tier2_max: 6, tier2_fee: Number($("#setTier2").value) || 0,
          tier3_max: 9, tier3_fee: Number($("#setTier3").value) || 0,
          tier4_max: 12, tier4_fee: Number($("#setTier4").value) || 0,
          tier5_max: 15, tier5_fee: Number($("#setTier5").value) || 0,
          max_km: Number($("#setMaxKm").value) || 15
        },
        payment_methods: {
          qris_static: $("#setPayQris").checked,
          whatsapp_manual_verification: $("#setPayWaVerify").checked,
          bank_transfer: $("#setPayBank").checked,
          bank_details: $("#setBankDetails").value.trim()
        }
      }
    });
    showToast("Store settings saved & synced to website.");
  } catch (err) {
    showToast(err.message);
  }
});

$("#adminAccountForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const res = await apiFetch("/api/admin-auth", {
      method: "POST",
      body: {
        action: "update_account",
        name: $("#setAdminName").value.trim(),
        email: $("#setAdminEmail").value.trim(),
        current_password: $("#setCurrentPassword").value,
        new_password: $("#setNewPassword").value
      }
    });
    state.admin = res.admin;
    $("#adminDisplayName").textContent = res.admin.name;
    $("#adminDisplayEmail").textContent = res.admin.email;
    $("#setCurrentPassword").value = "";
    $("#setNewPassword").value = "";
    showToast("Admin account updated.");
  } catch (err) {
    showToast(err.message);
  }
});

/* ---------------- BOOT ---------------- */
checkSession();

// === CEK OTOMATIS STATUS VERIFIKASI PEMBAYARAN CUSTOMER ===
let activeCheckoutOrderId = null;
let paymentStatusInterval = null;

function startPaymentVerificationWatcher(orderId) {
  activeCheckoutOrderId = orderId;
  if (paymentStatusInterval) clearInterval(paymentStatusInterval);

  paymentStatusInterval = setInterval(async () => {
    if (!activeCheckoutOrderId) return;
    try {
      const res = await fetch(`/api/orders?orderId=${encodeURIComponent(activeCheckoutOrderId)}&_t=${Date.now()}`, {
        cache: "no-store"
      });
      if (!res.ok) return;
      const data = await res.json();
      const order = data.order || (Array.isArray(data.orders) ? data.orders.find(o => o.id === activeCheckoutOrderId) : data);

      if (order && order.payment_status === "Paid") {
        clearInterval(paymentStatusInterval);
        paymentStatusInterval = null;

        // Ubah tampilan modal QRIS menjadi Terverifikasi
        const qrisBox = document.getElementById("dynamicQrisBox");
        if (qrisBox) {
          qrisBox.innerHTML = `
            <div style="background:#e8f5e9;border:2px solid #2e7d32;border-radius:14px;padding:20px;text-align:center;width:100%;">
              <div style="font-size:38px;margin-bottom:6px;">✅</div>
              <h3 style="color:#1b5e20;margin:0 0 6px;">Pembayaran Terverifikasi!</h3>
              <p style="color:#2e7d32;font-size:13px;margin:0;">
                Pesanan <strong>#${order.id}</strong> telah dikonfirmasi admin dan sedang diproses.
              </p>
            </div>
          `;
        }

        // Ubah badge status jika ada di halaman
        document.querySelectorAll(".payment-status-badge, [data-order-status]").forEach(el => {
          el.textContent = "✅ Pembayaran Terverifikasi";
          el.style.background = "#e8f5e9";
          el.style.color = "#1b5e20";
        });
      }
    } catch (e) {}
  }, 4000); // Cek tiap 4 detik
}

// === NOTIFIKASI REAL-TIME PESANAN & VERIFIKASI PEMBAYARAN BARU ===
let knownOrderIds = null;
let originalAdminTitle = document.title;

function playOrderAlertSound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    const notes = [587.33, 880]; // Nada D5 -> A5 (ting-tong lembut)
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.18);
      gain.gain.setValueAtTime(0.18, ctx.currentTime + idx * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.18 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.18);
      osc.stop(ctx.currentTime + idx * 0.18 + 0.45);
    });
  } catch (e) {}
}

async function pollNewOrdersForVerification() {
  try {
    const data = await apiFetch("/api/orders?_t=" + Date.now());
    const orders = data.orders || data || [];
    if (!Array.isArray(orders)) return;

    const currentIds = new Set(orders.map(o => o.id));
    if (knownOrderIds === null) {
      knownOrderIds = currentIds;
      return;
    }

    const newlyArrived = orders.filter(o => !knownOrderIds.has(o.id));
    knownOrderIds = currentIds;

    if (newlyArrived.length > 0) {
      const latest = newlyArrived[0];
      playOrderAlertSound();
      document.title = `(${newlyArrived.length}) Verifikasi Pembayaran! - ${originalAdminTitle}`;
      showToast(`🔔 Pesanan Baru #${latest.id} (${latest.customer_name}) - Perlu Verifikasi Pembayaran!`);
      if (state.currentView === "orders" || state.currentView === "dashboard") {
        await loadCurrentView();
      }
    }
  } catch (e) {}
}

window.addEventListener("focus", () => {
  document.title = originalAdminTitle;
});

// Cek pesanan baru setiap 8 detik
setInterval(pollNewOrdersForVerification, 8000);