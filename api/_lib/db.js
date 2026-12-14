// Unified E-Commerce Database Layer
// Priority: Supabase PostgreSQL (via SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY)
// Fallback: Persistent server-side local store (.data/db.json) for local development.

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ORDER_STATUSES = [
  "Pending",
  "Processing",
  "Out for Delivery",
  "Ready for Pickup",
  "Shipped",
  "Completed",
  "Cancelled"
];

const PAYMENT_STATUSES = ["Unpaid", "Paid", "Refunded"];

const DEFAULT_SETTINGS = {
  id: 1,
  store_name: "Miss Matcha",
  tagline: "Authentic Pure Matcha Can in Semarang",
  whatsapp_number: "62895358350088",
  pickup_address: "Kos Ning House, Galangsewu, Tembalang, Semarang.",
  pickup_maps_url: "https://maps.app.goo.gl/Ft563yjXVgDTLiBj9?g_st=iw",
  operational_lat: -7.0526,
  operational_lng: 110.4350,
  shipping_config: {
    tier1_max: 3, tier1_fee: 8000,
    tier2_max: 6, tier2_fee: 12000,
    tier3_max: 9, tier3_fee: 16000,
    tier4_max: 12, tier4_fee: 20000,
    tier5_max: 15, tier5_fee: 25000,
    max_km: 15
  },
  payment_methods: {
    qris_static: true,
    qris_image: "images/qris.png",
    whatsapp_manual_verification: true,
    bank_transfer: false,
    bank_details: ""
  }
};

const DEFAULT_PRODUCTS = [
  {
    id: "original",
    name: "Miss Matcha Original",
    category: "drink",
    size: "250 ml",
    price: 22000,
    cost_price: 0,
    currency: "IDR",
    description: "Signature ceremonial grade pure matcha drink in a 250 ml ready-to-drink can.",
    image_url: "images/pure-matcha.jpg",
    stock_qty: 30,
    low_stock_threshold: 5,
    is_active: true,
    sort_order: 1
  },
  {
    id: "latte",
    name: "Matcha Latte",
    category: "drink",
    size: "250 ml",
    price: 22000,
    cost_price: 0,
    currency: "IDR",
    description: "Our signature creamy matcha latte for your everyday matcha moment.",
    image_url: "images/matcha-latte.jpg",
    stock_qty: 30,
    low_stock_threshold: 5,
    is_active: true,
    sort_order: 2
  },
  {
    id: "strawberry",
    name: "Matcha Strawberry",
    category: "drink",
    size: "250 ml",
    price: 25000,
    cost_price: 0,
    currency: "IDR",
    description: "A lovely combination of sweet strawberry and authentic matcha.",
    image_url: "images/matcha-strawberry.jpg",
    stock_qty: 25,
    low_stock_threshold: 5,
    is_active: true,
    sort_order: 3
  },
  {
    id: "choco",
    name: "Matcha Choco",
    category: "drink",
    size: "250 ml",
    price: 24000,
    cost_price: 0,
    currency: "IDR",
    description: "Rich chocolate blended harmoniously with authentic pure matcha.",
    image_url: "images/matcha-choco.jpg",
    stock_qty: 25,
    low_stock_threshold: 5,
    is_active: true,
    sort_order: 4
  },
  {
    id: "ube",
    name: "Matcha Ube",
    category: "drink",
    size: "250 ml",
    price: 25000,
    cost_price: 0,
    currency: "IDR",
    description: "A delightful fusion of sweet creamy ube and authentic matcha.",
    image_url: "images/matcha-ube.jpg",
    stock_qty: 25,
    low_stock_threshold: 5,
    is_active: true,
    sort_order: 5
  }
];

function createSeedState() {
  const now = new Date().toISOString();
  return {
    admin_users: [],
    products: DEFAULT_PRODUCTS.map(p => ({ ...p, created_at: now, updated_at: now })),
    customers: [],
    orders: [],
    order_items: [],
    payments: [],
    inventory_logs: [],
    store_settings: { ...DEFAULT_SETTINGS, updated_at: now }
  };
}

let memoryStore = null;
const LOCAL_DB_PATH = path.join(process.cwd(), ".data", "db.json");

function isSupabaseConfigured() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function getStorageInfo() {
  if (isSupabaseConfigured()) {
    return { mode: "supabase", persistent: true, label: "Supabase PostgreSQL (Cloud Shared DB)" };
  }
  if (process.env.VERCEL) {
    return {
      mode: "memory-ephemeral",
      persistent: false,
      label: "Ephemeral Server Memory (Set SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY in Vercel for persistent DB)"
    };
  }
  return {
    mode: "local-json",
    persistent: true,
    label: "Local Server Shared Store (.data/db.json) — ready for Supabase swap via env vars"
  };
}

function readLocalState() {
  if (process.env.VERCEL && !isSupabaseConfigured()) {
    if (!memoryStore) memoryStore = createSeedState();
    return memoryStore;
  }
  try {
    if (!fs.existsSync(LOCAL_DB_PATH)) {
      const seed = createSeedState();
      fs.mkdirSync(path.dirname(LOCAL_DB_PATH), { recursive: true });
      fs.writeFileSync(LOCAL_DB_PATH, JSON.stringify(seed, null, 2), "utf8");
      return seed;
    }
    const raw = fs.readFileSync(LOCAL_DB_PATH, "utf8");
    const parsed = JSON.parse(raw);
    const seed = createSeedState();
    return {
      ...seed,
      ...parsed,
      store_settings: { ...seed.store_settings, ...(parsed.store_settings || {}) }
    };
  } catch (e) {
    if (!memoryStore) memoryStore = createSeedState();
    return memoryStore;
  }
}

function writeLocalState(state) {
  if (process.env.VERCEL && !isSupabaseConfigured()) {
    memoryStore = state;
    return;
  }
  try {
    fs.mkdirSync(path.dirname(LOCAL_DB_PATH), { recursive: true });
    fs.writeFileSync(LOCAL_DB_PATH, JSON.stringify(state, null, 2), "utf8");
  } catch (e) {
    memoryStore = state;
  }
}

async function sbFetch(tablePath, options = {}) {
  const baseUrl = process.env.SUPABASE_URL.replace(/\/+$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = `${baseUrl}/rest/v1/${tablePath}`;
  const resp = await fetch(url, {
    method: options.method || "GET",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      Prefer: options.prefer || "return=representation",
      ...(options.headers || {})
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Supabase ${tablePath} (${resp.status}): ${errText}`);
  }
  if (resp.status === 204) return [];
  const text = await resp.text();
  return text ? JSON.parse(text) : [];
}

function normalizePhone(phone) {
  let digits = String(phone || "").replace(/\D/g, "");
  if (digits.startsWith("0")) digits = "62" + digits.slice(1);
  return digits;
}

function calculateTierShippingFee(distanceKm, shippingConfig, method) {
  if (method !== "Delivery") return 0;
  const cfg = { ...DEFAULT_SETTINGS.shipping_config, ...(shippingConfig || {}) };
  const d = Number(distanceKm) || 0;
  if (d > cfg.max_km) {
    throw new Error(`Jarak pengantaran (${d} km) melebihi batas maksimal ${cfg.max_km} km.`);
  }
  if (d <= cfg.tier1_max) return Number(cfg.tier1_fee);
  if (d <= cfg.tier2_max) return Number(cfg.tier2_fee);
  if (d <= cfg.tier3_max) return Number(cfg.tier3_fee);
  if (d <= cfg.tier4_max) return Number(cfg.tier4_fee);
  return Number(cfg.tier5_fee);
}

/* ---------------- ADMIN USERS ---------------- */

async function listAdminUsers() {
  if (isSupabaseConfigured()) {
    return await sbFetch("admin_users?select=id,email,name,role,created_at&order=created_at.asc");
  }
  return readLocalState().admin_users.map(({ id, email, name, role, created_at }) => ({
    id, email, name, role, created_at
  }));
}

async function findAdminByEmail(email) {
  const target = String(email || "").trim().toLowerCase();
  if (!target) return null;
  if (isSupabaseConfigured()) {
    const rows = await sbFetch(`admin_users?email=eq.${encodeURIComponent(target)}&limit=1`);
    return rows[0] || null;
  }
  const state = readLocalState();
  return state.admin_users.find(a => a.email.toLowerCase() === target) || null;
}

async function countAdmins() {
  if (isSupabaseConfigured()) {
    const rows = await sbFetch("admin_users?select=id");
    return rows.length;
  }
  return readLocalState().admin_users.length;
}

async function createAdminUser({ email, name, password_hash, role = "admin" }) {
  const now = new Date().toISOString();
  const cleanEmail = String(email).trim().toLowerCase();
  if (isSupabaseConfigured()) {
    const rows = await sbFetch("admin_users", {
      method: "POST",
      body: { email: cleanEmail, name: name || "Miss Matcha Admin", password_hash, role, created_at: now, updated_at: now }
    });
    return rows[0];
  }
  const state = readLocalState();
  if (state.admin_users.some(a => a.email.toLowerCase() === cleanEmail)) {
    throw new Error("Admin email already exists");
  }
  const admin = {
    id: crypto.randomUUID(),
    email: cleanEmail,
    name: name || "Miss Matcha Admin",
    password_hash,
    role,
    created_at: now,
    updated_at: now
  };
  state.admin_users.push(admin);
  writeLocalState(state);
  return admin;
}

async function updateAdminAccount(id, { name, email, password_hash }) {
  const now = new Date().toISOString();
  const patch = { updated_at: now };
  if (name) patch.name = String(name).trim();
  if (email) patch.email = String(email).trim().toLowerCase();
  if (password_hash) patch.password_hash = password_hash;

  if (isSupabaseConfigured()) {
    const rows = await sbFetch(`admin_users?id=eq.${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: patch
    });
    return rows[0];
  }
  const state = readLocalState();
  const idx = state.admin_users.findIndex(a => a.id === id);
  if (idx === -1) throw new Error("Admin user not found");
  state.admin_users[idx] = { ...state.admin_users[idx], ...patch };
  writeLocalState(state);
  return state.admin_users[idx];
}

/* ---------------- STORE SETTINGS ---------------- */

async function getStoreSettings() {
  if (isSupabaseConfigured()) {
    const rows = await sbFetch("store_settings?id=eq.1&limit=1");
    if (rows[0]) return rows[0];
    const inserted = await sbFetch("store_settings", { method: "POST", body: DEFAULT_SETTINGS });
    return inserted[0] || { ...DEFAULT_SETTINGS };
  }
  return readLocalState().store_settings;
}

async function updateStoreSettings(patch) {
  const now = new Date().toISOString();
  const current = await getStoreSettings();
  const next = {
    ...current,
    store_name: patch.store_name !== undefined ? String(patch.store_name).trim() || current.store_name : current.store_name,
    tagline: patch.tagline !== undefined ? String(patch.tagline).trim() || current.tagline : current.tagline,
    whatsapp_number: patch.whatsapp_number !== undefined ? normalizePhone(patch.whatsapp_number) : current.whatsapp_number,
    pickup_address: patch.pickup_address !== undefined ? String(patch.pickup_address).trim() : current.pickup_address,
    pickup_maps_url: patch.pickup_maps_url !== undefined ? String(patch.pickup_maps_url).trim() : current.pickup_maps_url,
    operational_lat: patch.operational_lat !== undefined ? Number(patch.operational_lat) : current.operational_lat,
    operational_lng: patch.operational_lng !== undefined ? Number(patch.operational_lng) : current.operational_lng,
    shipping_config: patch.shipping_config ? { ...current.shipping_config, ...patch.shipping_config } : current.shipping_config,
    payment_methods: patch.payment_methods ? { ...current.payment_methods, ...patch.payment_methods } : current.payment_methods,
    updated_at: now
  };

  if (isSupabaseConfigured()) {
    const rows = await sbFetch("store_settings?id=eq.1", {
      method: "PATCH",
      body: next
    });
    return rows[0] || next;
  }
  const state = readLocalState();
  state.store_settings = next;
  writeLocalState(state);
  return next;
}

/* ---------------- PRODUCTS & INVENTORY ---------------- */

async function listProducts({ activeOnly = false } = {}) {
  if (isSupabaseConfigured()) {
    const filter = activeOnly ? "is_active=eq.true&" : "";
    return await sbFetch(`products?${filter}order=sort_order.asc,created_at.asc`);
  }
  const products = readLocalState().products || [];
  const filtered = activeOnly ? products.filter(p => p.is_active) : products;
  return [...filtered].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
}

async function saveProduct(input, isNew = false) {
  const now = new Date().toISOString();
  const cleanName = String(input.name || "").trim();
  if (!cleanName) throw new Error("Product name is required.");

  const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const productId = isNew
    ? (input.id ? String(input.id).trim().toLowerCase() : `${slug || "product"}-${Date.now().toString(36)}`)
    : String(input.id || "").trim();

  if (!productId) throw new Error("Product ID is required.");

  const record = {
    id: productId,
    name: cleanName,
    category: String(input.category || "drink").trim() || "drink",
    size: String(input.size || "250 ml").trim() || "250 ml",
    price: Math.max(0, Math.round(Number(input.price) || 0)),
    cost_price: Math.max(0, Math.round(Number(input.cost_price) || 0)),
    currency: String(input.currency || "IDR").trim() || "IDR",
    description: String(input.description || "").trim(),
    image_url: String(input.image_url || input.image || "").trim(),
    stock_qty: Math.max(0, Math.round(Number(input.stock_qty ?? 0))),
    low_stock_threshold: Math.max(0, Math.round(Number(input.low_stock_threshold ?? 5))),
    is_active: input.is_active !== undefined ? Boolean(input.is_active) : true,
    sort_order: Number(input.sort_order ?? 99),
    updated_at: now
  };

  if (isSupabaseConfigured()) {
    if (isNew) {
      record.created_at = now;
      const rows = await sbFetch("products", { method: "POST", body: record });
      return rows[0];
    }
    const { id, ...patch } = record;
    const rows = await sbFetch(`products?id=eq.${encodeURIComponent(productId)}`, {
      method: "PATCH",
      body: patch
    });
    return rows[0];
  }

  const state = readLocalState();
  const idx = state.products.findIndex(p => p.id === productId);
  if (isNew) {
    if (idx !== -1) throw new Error("Product ID already exists.");
    const created = { ...record, created_at: now };
    state.products.push(created);
    writeLocalState(state);
    return created;
  }
  if (idx === -1) throw new Error("Product not found.");
  state.products[idx] = { ...state.products[idx], ...record };
  writeLocalState(state);
  return state.products[idx];
}

async function patchProduct(productId, patch) {
  const now = new Date().toISOString();
  const allowed = {};
  if (patch.is_active !== undefined) allowed.is_active = Boolean(patch.is_active);
  if (patch.price !== undefined) allowed.price = Math.max(0, Math.round(Number(patch.price)));
  if (patch.cost_price !== undefined) allowed.cost_price = Math.max(0, Math.round(Number(patch.cost_price) || 0));
  if (patch.stock_qty !== undefined) allowed.stock_qty = Math.max(0, Math.round(Number(patch.stock_qty)));
  if (patch.low_stock_threshold !== undefined) allowed.low_stock_threshold = Math.max(0, Math.round(Number(patch.low_stock_threshold)));
  if (patch.name !== undefined) allowed.name = String(patch.name).trim();
  if (patch.size !== undefined) allowed.size = String(patch.size).trim();
  if (patch.description !== undefined) allowed.description = String(patch.description).trim();
  if (patch.image_url !== undefined) allowed.image_url = String(patch.image_url).trim();
  allowed.updated_at = now;

  if (isSupabaseConfigured()) {
    const rows = await sbFetch(`products?id=eq.${encodeURIComponent(productId)}`, {
      method: "PATCH",
      body: allowed
    });
    return rows[0];
  }
  const state = readLocalState();
  const idx = state.products.findIndex(p => p.id === productId);
  if (idx === -1) throw new Error("Product not found.");
  state.products[idx] = { ...state.products[idx], ...allowed };
  writeLocalState(state);
  return state.products[idx];
}

async function deleteProduct(productId) {
  if (isSupabaseConfigured()) {
    const linked = await sbFetch(`order_items?product_id=eq.${encodeURIComponent(productId)}&limit=1`);
    if (linked.length > 0) {
      return await patchProduct(productId, { is_active: false });
    }
    await sbFetch(`products?id=eq.${encodeURIComponent(productId)}`, { method: "DELETE" });
    return { deleted: true, id: productId };
  }
  const state = readLocalState();
  const hasOrders = state.order_items.some(i => i.product_id === productId);
  if (hasOrders) {
    // Archive product if referenced in historical orders to preserve order integrity
    return await patchProduct(productId, { is_active: false });
  }
  state.products = state.products.filter(p => p.id !== productId);
  writeLocalState(state);
  return { deleted: true, id: productId };
}

async function listInventoryLogs(limit = 50) {
  if (isSupabaseConfigured()) {
    return await sbFetch(`inventory_logs?order=created_at.desc&limit=${limit}`);
  }
  const logs = readLocalState().inventory_logs || [];
  return [...logs].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, limit);
}

async function adjustInventory({ product_id, change_type, quantity, note = "", reference_order_id = null, created_by = "admin" }) {
  const qty = Math.round(Number(quantity));
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error("Quantity must be greater than zero.");
  }

  const products = await listProducts();
  const prod = products.find(p => p.id === product_id);
  if (!prod) throw new Error("Product not found.");

  let delta = qty;
  if (change_type === "stock_out" || change_type === "order_confirm") {
    delta = -qty;
  } else if (change_type === "adjustment") {
    // adjustment sets exact stock if note specifies or adds; keep explicit stock_in / stock_out
    delta = qty - prod.stock_qty;
  }

  const nextStock = prod.stock_qty + delta;
  if (nextStock < 0) {
    throw new Error(`Insufficient stock for ${prod.name}. Available: ${prod.stock_qty}.`);
  }

  const updated = await patchProduct(product_id, { stock_qty: nextStock });
  const now = new Date().toISOString();
  const logEntry = {
    id: crypto.randomUUID(),
    product_id: prod.id,
    product_name: prod.name,
    change_type,
    quantity_delta: delta,
    stock_after: nextStock,
    note: String(note || "").trim(),
    reference_order_id,
    created_by,
    created_at: now
  };

  if (isSupabaseConfigured()) {
    await sbFetch("inventory_logs", { method: "POST", body: logEntry });
  } else {
    const state = readLocalState();
    state.inventory_logs.unshift(logEntry);
    writeLocalState(state);
  }

  return { product: updated, log: logEntry };
}

/* ---------------- CUSTOMERS ---------------- */

async function listCustomers() {
  if (isSupabaseConfigured()) {
    return await sbFetch("customers?order=last_order_at.desc.nullslast");
  }
  const customers = readLocalState().customers || [];
  return [...customers].sort((a, b) => new Date(b.last_order_at || 0) - new Date(a.last_order_at || 0));
}

async function upsertCustomerFromOrder({ name, phone, orderTotal, createdAt }) {
  const cleanPhone = normalizePhone(phone);
  const custId = `cust-${cleanPhone}`;
  if (isSupabaseConfigured()) {
    const existing = await sbFetch(`customers?phone=eq.${encodeURIComponent(cleanPhone)}&limit=1`);
    if (existing[0]) {
      const c = existing[0];
      const rows = await sbFetch(`customers?id=eq.${encodeURIComponent(c.id)}`, {
        method: "PATCH",
        body: {
          name: String(name).trim() || c.name,
          total_orders: (c.total_orders || 0) + 1,
          total_spent: (c.total_spent || 0) + orderTotal,
          last_order_at: createdAt,
          updated_at: createdAt
        }
      });
      return rows[0];
    }
    const rows = await sbFetch("customers", {
      method: "POST",
      body: {
        id: custId,
        name: String(name).trim(),
        phone: cleanPhone,
        total_orders: 1,
        total_spent: orderTotal,
        last_order_at: createdAt,
        created_at: createdAt,
        updated_at: createdAt
      }
    });
    return rows[0];
  }

  const state = readLocalState();
  const idx = state.customers.findIndex(c => c.phone === cleanPhone);
  if (idx !== -1) {
    state.customers[idx].name = String(name).trim() || state.customers[idx].name;
    state.customers[idx].total_orders = (state.customers[idx].total_orders || 0) + 1;
    state.customers[idx].total_spent = (state.customers[idx].total_spent || 0) + orderTotal;
    state.customers[idx].last_order_at = createdAt;
    state.customers[idx].updated_at = createdAt;
    writeLocalState(state);
    return state.customers[idx];
  }
  const created = {
    id: custId,
    name: String(name).trim(),
    phone: cleanPhone,
    total_orders: 1,
    total_spent: orderTotal,
    last_order_at: createdAt,
    created_at: createdAt,
    updated_at: createdAt
  };
  state.customers.push(created);
  writeLocalState(state);
  return created;
}

/* ---------------- ORDERS & PAYMENTS ---------------- */

async function listOrders() {
  if (isSupabaseConfigured()) {
    const [orders, items, payments] = await Promise.all([
      sbFetch("orders?order=created_at.desc"),
      sbFetch("order_items"),
      sbFetch("payments?order=created_at.desc")
    ]);
    return orders.map(o => ({
      ...o,
      items: items.filter(i => i.order_id === o.id),
      payments: payments.filter(p => p.order_id === o.id)
    }));
  }

  const state = readLocalState();
  const orders = [...(state.orders || [])].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return orders.map(o => ({
    ...o,
    items: (state.order_items || []).filter(i => i.order_id === o.id),
    payments: (state.payments || []).filter(p => p.order_id === o.id)
  }));
}

async function createCustomerOrder(payload) {
  const settings = await getStoreSettings();
  const products = await listProducts();

  const buyerName = String(payload.name || payload.customer_name || "").trim();
  const buyerPhone = String(payload.phone || payload.customer_phone || "").trim();
  const method = payload.method === "Pickup" ? "Pickup" : "Delivery";
  const rawItems = Array.isArray(payload.items) ? payload.items : [];

  if (!buyerName || !buyerPhone) {
    const err = new Error("Nama dan nomor WhatsApp wajib diisi.");
    err.status = 400;
    throw err;
  }
  if (!rawItems.length) {
    const err = new Error("Keranjang belanja kosong.");
    err.status = 400;
    throw err;
  }

  // Validate items against authoritative DB catalog & stock to prevent overselling
  const requestedByProduct = {};
  const resolvedItems = [];
  let subtotal = 0;

  for (const raw of rawItems) {
    const prod = products.find(p => p.id === raw.id || p.id === raw.product_id);
    const qty = Math.max(1, Math.round(Number(raw.qty || raw.quantity || 1)));
    if (!prod || !prod.is_active) {
      const err = new Error(`Produk "${raw.id || raw.product_id}" sedang tidak tersedia.`);
      err.status = 400;
      throw err;
    }

    requestedByProduct[prod.id] = (requestedByProduct[prod.id] || 0) + qty;
    if (requestedByProduct[prod.id] > prod.stock_qty) {
      const err = new Error(`Stok "${prod.name}" hanya tersisa ${prod.stock_qty} kaleng.`);
      err.status = 409;
      throw err;
    }

    const lineSubtotal = prod.price * qty;
    subtotal += lineSubtotal;
    resolvedItems.push({
      id: crypto.randomUUID(),
      product_id: prod.id,
      product_name: prod.name,
      unit_price: prod.price,
      unit_cost: prod.cost_price || 0,
      quantity: qty,
      sugar_level: raw.options?.sugar || raw.sugar_level || "",
      ice_level: raw.options?.ice || raw.ice_level || "",
      subtotal: lineSubtotal
    });
  }

  let shippingFee = 0;
  if (method === "Delivery") {
    if (!payload.deliveryAddress && !payload.delivery_address) {
      const err = new Error("Alamat pengiriman wajib dikonfirmasi.");
      err.status = 400;
      throw err;
    }
    try {
      shippingFee = calculateTierShippingFee(payload.deliveryDistance ?? payload.delivery_distance, settings.shipping_config, "Delivery");
    } catch (e) {
      e.status = 400;
      throw e;
    }
  } else {
    if (!payload.pickupDate && !payload.pickup_date) {
      const err = new Error("Tanggal pengambilan wajib dipilih.");
      err.status = 400;
      throw err;
    }
    shippingFee = 0;
  }

  const now = new Date().toISOString();
  const orderId = payload.id || `MM-${Math.floor(100000 + Math.random() * 900000)}`;
  const total = subtotal + shippingFee;

  const customer = await upsertCustomerFromOrder({
    name: buyerName,
    phone: buyerPhone,
    orderTotal: total,
    createdAt: now
  });

  const orderRecord = {
    id: orderId,
    customer_id: customer.id,
    customer_name: buyerName,
    customer_phone: buyerPhone,
    method,
    delivery_address: method === "Delivery" ? String(payload.deliveryAddress || payload.delivery_address || "") : null,
    delivery_lat: method === "Delivery" ? Number(payload.deliveryLat ?? payload.delivery_lat ?? 0) : null,
    delivery_lng: method === "Delivery" ? Number(payload.deliveryLng ?? payload.delivery_lng ?? 0) : null,
    delivery_distance: method === "Delivery" ? Number(payload.deliveryDistance ?? payload.delivery_distance ?? 0) : null,
    maps_url: method === "Delivery" ? String(payload.mapsUrl || payload.maps_url || "") : null,
    pickup_location: method === "Pickup" ? (payload.pickupLocation || settings.pickup_address) : null,
    pickup_maps_url: method === "Pickup" ? (payload.pickupMapsUrl || settings.pickup_maps_url) : null,
    pickup_date: method === "Pickup" ? String(payload.pickupDate || payload.pickup_date || "") : null,
    pickup_time: method === "Pickup" ? String(payload.pickupTime || payload.pickup_time || "") : null,
    pickup_travel_distance: method === "Pickup" && payload.pickupTravelDistance ? Number(payload.pickupTravelDistance) : null,
    pickup_travel_duration: method === "Pickup" && payload.pickupTravelDuration ? Number(payload.pickupTravelDuration) : null,
    subtotal,
    shipping_fee: shippingFee,
    total,
    notes: String(payload.notes || "").trim(),
    payment_status: "Unpaid",
    order_status: "Pending",
    inventory_deducted: false,
    created_at: now,
    updated_at: now
  };

  const itemsWithOrder = resolvedItems.map(i => ({ ...i, order_id: orderId }));
  const paymentRecord = {
    id: crypto.randomUUID(),
    order_id: orderId,
    method: settings.payment_methods?.qris_static ? "QRIS Statis" : "WhatsApp Confirmation",
    amount: total,
    status: "Unpaid",
    proof_note: "",
    verified_by: null,
    verified_at: null,
    created_at: now
  };

  if (isSupabaseConfigured()) {
    await sbFetch("orders", { method: "POST", body: orderRecord });
    await sbFetch("order_items", { method: "POST", body: itemsWithOrder });
    await sbFetch("payments", { method: "POST", body: paymentRecord });
  } else {
    const state = readLocalState();
    state.orders.unshift(orderRecord);
    state.order_items.push(...itemsWithOrder);
    state.payments.unshift(paymentRecord);
    writeLocalState(state);
  }

  return {
    ...orderRecord,
    items: itemsWithOrder,
    payments: [paymentRecord]
  };
}

async function updateOrderStatusAndInventory(orderId, patch, adminUser) {
  const allOrders = await listOrders();
  const order = allOrders.find(o => o.id === orderId);
  if (!order) {
    const err = new Error("Order not found.");
    err.status = 404;
    throw err;
  }

  const nextPaymentStatus = patch.payment_status && PAYMENT_STATUSES.includes(patch.payment_status)
    ? patch.payment_status
    : order.payment_status;

  let nextOrderStatus = patch.order_status && ORDER_STATUSES.includes(patch.order_status)
    ? patch.order_status
    : order.order_status;

  // When manually verifying Unpaid -> Paid while order is still Pending, advance automatically to Processing
  if (nextPaymentStatus === "Paid" && order.payment_status === "Unpaid" && order.order_status === "Pending" && !patch.order_status) {
    nextOrderStatus = "Processing";
  }

  // Automatic Inventory Rules:
  // Confirmed/Paid active orders must hold deducted inventory. Cancelled/Refunded restores inventory.
  const isConfirmedActive =
    nextOrderStatus !== "Cancelled" &&
    nextPaymentStatus !== "Refunded" &&
    (nextPaymentStatus === "Paid" || ["Processing", "Out for Delivery", "Ready for Pickup", "Shipped", "Completed"].includes(nextOrderStatus));

  let inventoryDeducted = Boolean(order.inventory_deducted);
  const adminEmail = adminUser?.email || "admin";

  if (isConfirmedActive && !inventoryDeducted) {
    // Check stock sufficiency across all items first to prevent partial deductions / overselling
    const products = await listProducts();
    for (const item of order.items || []) {
      const prod = products.find(p => p.id === item.product_id);
      if (!prod || prod.stock_qty < item.quantity) {
        const err = new Error(`Stok "${item.product_name}" tidak cukup untuk mengonfirmasi pesanan (tersedia ${prod ? prod.stock_qty : 0}, dibutuhkan ${item.quantity}).`);
        err.status = 409;
        throw err;
      }
    }
    for (const item of order.items || []) {
      await adjustInventory({
        product_id: item.product_id,
        change_type: "order_confirm",
        quantity: item.quantity,
        note: `Order #${order.id} confirmed (${nextPaymentStatus} / ${nextOrderStatus})`,
        reference_order_id: order.id,
        created_by: adminEmail
      });
    }
    inventoryDeducted = true;
  } else if (!isConfirmedActive && inventoryDeducted) {
    for (const item of order.items || []) {
      await adjustInventory({
        product_id: item.product_id,
        change_type: "order_cancel",
        quantity: item.quantity,
        note: `Stock restored from Order #${order.id} (${nextOrderStatus} / ${nextPaymentStatus})`,
        reference_order_id: order.id,
        created_by: adminEmail
      });
    }
    inventoryDeducted = false;
  }

  const now = new Date().toISOString();
  const orderUpdate = {
    payment_status: nextPaymentStatus,
    order_status: nextOrderStatus,
    inventory_deducted: inventoryDeducted,
    updated_at: now
  };

  if (isSupabaseConfigured()) {
    await sbFetch(`orders?id=eq.${encodeURIComponent(orderId)}`, {
      method: "PATCH",
      body: orderUpdate
    });
    if (patch.payment_status) {
      await sbFetch(`payments?order_id=eq.${encodeURIComponent(orderId)}`, {
        method: "PATCH",
        body: {
          status: nextPaymentStatus,
          proof_note: patch.proof_note || "",
          verified_by: nextPaymentStatus === "Paid" ? adminEmail : null,
          verified_at: nextPaymentStatus === "Paid" ? now : null
        }
      });
    }
  } else {
    const state = readLocalState();
    const oIdx = state.orders.findIndex(o => o.id === orderId);
    if (oIdx !== -1) {
      state.orders[oIdx] = { ...state.orders[oIdx], ...orderUpdate };
    }
    if (patch.payment_status) {
      state.payments.forEach(p => {
        if (p.order_id === orderId) {
          p.status = nextPaymentStatus;
          if (patch.proof_note !== undefined) p.proof_note = patch.proof_note;
          if (nextPaymentStatus === "Paid") {
            p.verified_by = adminEmail;
            p.verified_at = now;
          }
        }
      });
    }
    writeLocalState(state);
  }

  const refreshed = await listOrders();
  return refreshed.find(o => o.id === orderId);
}

module.exports = {
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  DEFAULT_SETTINGS,
  getStorageInfo,
  normalizePhone,
  listAdminUsers,
  findAdminByEmail,
  countAdmins,
  createAdminUser,
  updateAdminAccount,
  getStoreSettings,
  updateStoreSettings,
  listProducts,
  saveProduct,
  patchProduct,
  deleteProduct,
  listInventoryLogs,
  adjustInventory,
  listCustomers,
  listOrders,
  createCustomerOrder,
  updateOrderStatusAndInventory
};
