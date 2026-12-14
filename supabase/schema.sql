-- ============================================================================
-- MISS MATCHA E-COMMERCE & ADMIN DASHBOARD — SUPABASE POSTGRESQL SCHEMA
-- ============================================================================
-- Run this script in Supabase SQL Editor before deploying to production.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. ADMIN USERS
CREATE TABLE IF NOT EXISTS admin_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL DEFAULT 'Miss Matcha Admin',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'superadmin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. PRODUCTS
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'drink',
  size TEXT NOT NULL DEFAULT '250 ml',
  price INTEGER NOT NULL CHECK (price >= 0),
  cost_price INTEGER NOT NULL DEFAULT 0 CHECK (cost_price >= 0),
  currency TEXT NOT NULL DEFAULT 'IDR',
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  stock_qty INTEGER NOT NULL DEFAULT 25 CHECK (stock_qty >= 0),
  low_stock_threshold INTEGER NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE products ADD COLUMN IF NOT EXISTS cost_price INTEGER NOT NULL DEFAULT 0 CHECK (cost_price >= 0);

-- 3. CUSTOMERS
CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT UNIQUE NOT NULL,
  total_orders INTEGER NOT NULL DEFAULT 0,
  total_spent INTEGER NOT NULL DEFAULT 0,
  last_order_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. ORDERS
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('Delivery', 'Pickup')),
  delivery_address TEXT,
  delivery_lat DOUBLE PRECISION,
  delivery_lng DOUBLE PRECISION,
  delivery_distance DOUBLE PRECISION,
  maps_url TEXT,
  pickup_location TEXT,
  pickup_maps_url TEXT,
  pickup_date TEXT,
  pickup_time TEXT,
  pickup_travel_distance DOUBLE PRECISION,
  pickup_travel_duration INTEGER,
  subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
  shipping_fee INTEGER NOT NULL DEFAULT 0 CHECK (shipping_fee >= 0),
  total INTEGER NOT NULL CHECK (total >= 0),
  notes TEXT DEFAULT '',
  payment_status TEXT NOT NULL DEFAULT 'Unpaid' CHECK (payment_status IN ('Unpaid', 'Paid', 'Refunded')),
  order_status TEXT NOT NULL DEFAULT 'Pending' CHECK (order_status IN ('Pending', 'Processing', 'Ready for Pickup', 'Shipped', 'Completed', 'Cancelled')),
  inventory_deducted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. ORDER ITEMS
CREATE TABLE IF NOT EXISTS order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_name TEXT NOT NULL,
  unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
  unit_cost INTEGER CHECK (unit_cost >= 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  sugar_level TEXT DEFAULT '',
  ice_level TEXT DEFAULT '',
  subtotal INTEGER NOT NULL CHECK (subtotal >= 0)
);
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS unit_cost INTEGER CHECK (unit_cost >= 0);

-- 6. PAYMENTS
CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  method TEXT NOT NULL DEFAULT 'QRIS Statis',
  amount INTEGER NOT NULL CHECK (amount >= 0),
  status TEXT NOT NULL DEFAULT 'Unpaid' CHECK (status IN ('Unpaid', 'Paid', 'Refunded')),
  proof_note TEXT DEFAULT '',
  verified_by TEXT,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. INVENTORY LOGS (Stock-In / Stock-Out / Order Adjustments)
CREATE TABLE IF NOT EXISTS inventory_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  product_name TEXT NOT NULL,
  change_type TEXT NOT NULL CHECK (change_type IN ('stock_in', 'stock_out', 'adjustment', 'order_confirm', 'order_cancel')),
  quantity_delta INTEGER NOT NULL,
  stock_after INTEGER NOT NULL CHECK (stock_after >= 0),
  note TEXT DEFAULT '',
  reference_order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  created_by TEXT DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. STORE SETTINGS (Singleton id = 1)
CREATE TABLE IF NOT EXISTS store_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  store_name TEXT NOT NULL DEFAULT 'Miss Matcha',
  tagline TEXT NOT NULL DEFAULT 'Authentic Pure Matcha Can in Semarang',
  whatsapp_number TEXT NOT NULL DEFAULT '62895358350088',
  pickup_address TEXT NOT NULL DEFAULT 'Kos Ning House, Galangsewu, Tembalang, Semarang.',
  pickup_maps_url TEXT NOT NULL DEFAULT 'https://maps.app.goo.gl/Ft563yjXVgDTLiBj9?g_st=iw',
  operational_lat DOUBLE PRECISION NOT NULL DEFAULT -7.0526,
  operational_lng DOUBLE PRECISION NOT NULL DEFAULT 110.4350,
  shipping_config JSONB NOT NULL DEFAULT '{"tier1_max":3,"tier1_fee":8000,"tier2_max":6,"tier2_fee":12000,"tier3_max":9,"tier3_fee":16000,"tier4_max":12,"tier4_fee":20000,"tier5_max":15,"tier5_fee":25000,"max_km":15}'::jsonb,
  payment_methods JSONB NOT NULL DEFAULT '{"qris_static":true,"qris_image":"images/qris.png","whatsapp_manual_verification":true,"bank_transfer":false,"bank_details":""}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ROW LEVEL SECURITY (RLS)
ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_settings ENABLE ROW LEVEL SECURITY;

-- Public read access ONLY for active products and non-sensitive store settings.
-- All admin & order mutations go through Vercel serverless API functions using SERVICE_ROLE_KEY.
DROP POLICY IF EXISTS "Public can read active products" ON products;
CREATE POLICY "Public can read active products"
  ON products FOR SELECT
  USING (is_active = TRUE);

DROP POLICY IF EXISTS "Public can read store settings" ON store_settings;
CREATE POLICY "Public can read store settings"
  ON store_settings FOR SELECT
  USING (TRUE);

-- INITIAL SEED DATA
INSERT INTO store_settings (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

INSERT INTO products (id, name, category, size, price, currency, description, image_url, stock_qty, low_stock_threshold, is_active, sort_order)
VALUES
  ('original', 'Miss Matcha Original', 'drink', '250 ml', 22000, 'IDR', 'Signature ceremonial grade pure matcha drink in a 250 ml ready-to-drink can.', 'images/pure-matcha.jpg', 30, 5, TRUE, 1),
  ('latte', 'Matcha Latte', 'drink', '250 ml', 22000, 'IDR', 'Our signature creamy matcha latte for your everyday matcha moment.', 'images/matcha-latte.jpg', 30, 5, TRUE, 2),
  ('strawberry', 'Matcha Strawberry', 'drink', '250 ml', 25000, 'IDR', 'A lovely combination of sweet strawberry and authentic matcha.', 'images/matcha-strawberry.jpg', 25, 5, TRUE, 3),
  ('choco', 'Matcha Choco', 'drink', '250 ml', 24000, 'IDR', 'Rich chocolate blended harmoniously with authentic pure matcha.', 'images/matcha-choco.jpg', 25, 5, TRUE, 4),
  ('ube', 'Matcha Ube', 'drink', '250 ml', 25000, 'IDR', 'A delightful fusion of sweet creamy ube and authentic matcha.', 'images/matcha-ube.jpg', 25, 5, TRUE, 5)
ON CONFLICT (id) DO NOTHING;
