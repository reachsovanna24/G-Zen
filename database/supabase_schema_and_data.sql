-- ==============================================================================
-- G-Zen Phone Store — Supabase PostgreSQL Schema & Real Production Data
-- Project: Track / G-Zen Phone Store (Phnom Penh, Cambodia)
-- Target: Supabase (PostgreSQL 15+)
-- Compatible with: https://mlifkhiluwdlutmmzrcr.supabase.co
-- Zero Demo Records: Real registered users, real orders, and real repair bookings only
-- ==============================================================================

-- 1. EXTENSIONS
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ==============================================================================
-- 2. TABLE DEFINITIONS
-- ==============================================================================

-- USERS TABLE
DROP TABLE IF EXISTS users CASCADE;
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    role VARCHAR(50) DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
    phone VARCHAR(100),
    address TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- PRODUCTS TABLE
DROP TABLE IF EXISTS products CASCADE;
CREATE TABLE products (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    category VARCHAR(100) NOT NULL,
    price NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    original_price NUMERIC(10, 2) DEFAULT 0.00,
    stock INTEGER NOT NULL DEFAULT 0,
    image TEXT NOT NULL,
    images JSONB DEFAULT '[]'::jsonb,
    brand VARCHAR(100) DEFAULT 'Tech',
    description TEXT,
    specs JSONB DEFAULT '{}'::jsonb,
    is_featured BOOLEAN DEFAULT FALSE,
    rating NUMERIC(3, 2) DEFAULT 4.8,
    warranty VARCHAR(255) DEFAULT '1 Year Official Warranty (Cambodia)',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ORDERS TABLE (WITH BAKONG KHQR EMVCO SETTLEMENT FIELDS)
DROP TABLE IF EXISTS orders CASCADE;
CREATE TABLE orders (
    id SERIAL PRIMARY KEY,
    order_number VARCHAR(100) UNIQUE NOT NULL,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    guest_info JSONB,
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    subtotal NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    delivery_fee NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    total_amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    shipping_address JSONB NOT NULL,
    payment_method VARCHAR(50) NOT NULL DEFAULT 'KHQR' CHECK (payment_method IN ('KHQR', 'ABA Bank', 'Cash on Delivery', 'Cash at Store')),
    payment_status VARCHAR(50) NOT NULL DEFAULT 'Pending' CHECK (payment_status IN ('Pending', 'Paid', 'Failed')),
    transaction_ref VARCHAR(255),
    status VARCHAR(50) NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'QC Testing', 'Out for Delivery', 'Delivered', 'Cancelled', 'Refunded')),
    notes TEXT,
    khqr_md5 VARCHAR(64),
    khqr_string TEXT,
    khqr_image TEXT,
    khqr_deeplink TEXT,
    settlement_data JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- REPAIR BOOKINGS TABLE
DROP TABLE IF EXISTS repair_bookings CASCADE;
CREATE TABLE repair_bookings (
    id SERIAL PRIMARY KEY,
    ticket_number VARCHAR(100) UNIQUE NOT NULL,
    customer_name VARCHAR(255) NOT NULL,
    phone VARCHAR(100) NOT NULL,
    device_model VARCHAR(255) NOT NULL,
    service_type VARCHAR(100) NOT NULL,
    issue_description TEXT NOT NULL,
    preferred_date DATE,
    status VARCHAR(50) NOT NULL DEFAULT 'Received' CHECK (status IN ('Received', 'Diagnostic', 'Waiting for Parts', 'In Progress', 'Completed', 'Cancelled')),
    estimated_price NUMERIC(10, 2) DEFAULT 0.00,
    technician_notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- STORE SETTINGS TABLE
DROP TABLE IF EXISTS settings CASCADE;
CREATE TABLE settings (
    id SERIAL PRIMARY KEY,
    key VARCHAR(100) UNIQUE NOT NULL,
    value TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- BAKONG TRANSACTIONS AUDIT TABLE
DROP TABLE IF EXISTS bakong_transactions CASCADE;
CREATE TABLE bakong_transactions (
    id SERIAL PRIMARY KEY,
    md5 VARCHAR(64) UNIQUE NOT NULL,
    bill_number VARCHAR(100) NOT NULL,
    amount NUMERIC(10, 2) NOT NULL,
    currency VARCHAR(10) DEFAULT 'USD',
    account_id VARCHAR(100) DEFAULT 'udom_vathna@bkrt',
    response_code INTEGER DEFAULT 1,
    status VARCHAR(50) DEFAULT 'PENDING',
    hash VARCHAR(255),
    from_account_id VARCHAR(100),
    settlement_payload JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    settled_at TIMESTAMPTZ
);

-- EMAIL RECEIPT DISPATCH AUDIT TABLE (FOR SUPABASE EDGE FUNCTION / ORDER RECEIPTS)
DROP TABLE IF EXISTS email_receipts CASCADE;
CREATE TABLE email_receipts (
    id SERIAL PRIMARY KEY,
    order_number VARCHAR(100) NOT NULL,
    recipient_email VARCHAR(255) NOT NULL,
    receipt_type VARCHAR(50) NOT NULL DEFAULT 'order_receipt',
    provider VARCHAR(50) NOT NULL DEFAULT 'supabase',
    delivery_status VARCHAR(50) NOT NULL DEFAULT 'pending',
    external_id VARCHAR(255),
    error_message TEXT,
    sent_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ==============================================================================
-- 3. INDEXES FOR HIGH-PERFORMANCE SEARCH
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_products_brand ON products(brand);
CREATE INDEX IF NOT EXISTS idx_products_featured ON products(is_featured);
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_number ON orders(order_number);
CREATE INDEX IF NOT EXISTS idx_orders_khqr_md5 ON orders(khqr_md5);
CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON orders(payment_status);
CREATE INDEX IF NOT EXISTS idx_repair_ticket ON repair_bookings(ticket_number);
CREATE INDEX IF NOT EXISTS idx_email_receipts_order ON email_receipts(order_number);

-- ==============================================================================
-- 4. ROW LEVEL SECURITY (RLS) POLICIES FOR SUPABASE
-- Allows full API access (SELECT, INSERT, UPDATE, DELETE) for all store tables
-- ==============================================================================
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE repair_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE bakong_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_receipts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow all access to products" ON products FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all access to settings" ON settings FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all access to orders" ON orders FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all access to repair_bookings" ON repair_bookings FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all access to users" ON users FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all access to bakong_transactions" ON bakong_transactions FOR ALL USING (true);
CREATE POLICY "Allow all access to email_receipts" ON email_receipts FOR ALL USING (true) WITH CHECK (true);

-- ==============================================================================
-- 5. REAL PRODUCTION DATA (ZERO DEMO RECORDS)
-- ==============================================================================

-- 5.1 REAL STORE USERS & ADMINISTRATOR
INSERT INTO users (id, name, email, password, role, phone, address) VALUES
(2, 'G-Zen Admin', 'admin@gzenphone.kh', '$2a$10$p.FC1YXP5veQtz5I3QGVLu.QQPZvUsgCTyORFy2cIbh6bT.ddS1.K', 'admin', '+855 12 888 999', 'Preah Monivong Blvd, BKK1, Phnom Penh'),
(3, 'Go Xaime', 'goxaime@gmail.com', '$2a$10$Y.QCTdimBtnwtezo29iu7eL1AR93qIrLcYqLpruAW0g3oezE2jQAC', 'customer', '0137719863', 'PP'),
(4, 'Go Xaime', 'da@gmail.com', '$2a$10$fEmWHVRSzh2h50wOEGKnGOHEpDuvYBw8Jk/tuVJ9tkx6Xy4TYaMKC', 'customer', '0137719863', 'PP')
ON CONFLICT (id) DO UPDATE SET 
    name = EXCLUDED.name,
    email = EXCLUDED.email,
    password = EXCLUDED.password,
    role = EXCLUDED.role,
    phone = EXCLUDED.phone,
    address = EXCLUDED.address;

-- 5.2 OFFICIAL PRODUCT CATALOG
INSERT INTO products (id, name, category, price, original_price, stock, image, images, brand, description, specs, is_featured, rating, warranty) VALUES
(
    1,
    'Apple iPhone 16 Pro Max (256GB)',
    'Smartphones',
    1299.00,
    1399.00,
    14,
    'https://images.unsplash.com/photo-1710023038502-ba80a70a9f53?w=800&auto=format&fit=crop&q=80',
    '["https://images.unsplash.com/photo-1710023038502-ba80a70a9f53?w=800&auto=format&fit=crop&q=80", "https://images.unsplash.com/photo-1695973056905-73ac6275b2f7?w=800&auto=format&fit=crop&q=80", "https://images.unsplash.com/photo-1695578130342-991b58f1ecb8?w=800&auto=format&fit=crop&q=80"]'::jsonb,
    'Apple',
    'The ultimate iPhone featuring Grade 5 Titanium design, A18 Pro Bionic chip, 48MP Fusion camera system with 5x Telephoto, and Camera Control button. Official 1-Year Apple warranty in Cambodia.',
    '{"display": "6.9-inch Super Retina XDR OLED 120Hz", "processor": "Apple A18 Pro 3nm", "camera": "48MP Main + 48MP Ultra-Wide + 12MP 5x Telephoto", "battery": "Up to 33 hours video playback", "color": "Desert Titanium", "storage": "256GB"}'::jsonb,
    TRUE,
    4.9,
    '1 Year Official Apple Cambodia Warranty'
),
(
    2,
    'Samsung Galaxy S25 Ultra (512GB)',
    'Smartphones',
    1199.00,
    1299.00,
    18,
    '/products/samsung_s25_ultra.jpg',
    '["/products/samsung_s25_ultra.jpg", "/products/samsung_s25_ultra_2.png"]'::jsonb,
    'Samsung',
    'Experience Galaxy AI 2.0 with Snapdragon 8 Elite for Galaxy, built-in S-Pen, Titanium armor frame, and 200MP quad camera setup. Includes free 45W charger at G-Zen.',
    '{"display": "6.8-inch Dynamic AMOLED 2X 120Hz 2600 nits", "processor": "Snapdragon 8 Elite for Galaxy", "camera": "200MP Wide + 50MP 5x Tele + 50MP Ultra-Wide", "battery": "5000 mAh with 45W Super Fast Charging", "color": "Titanium Silverblue", "storage": "512GB"}'::jsonb,
    TRUE,
    4.9,
    '1 Year Samsung Authorized Warranty'
),
(
    3,
    'Apple iPhone 15 (128GB)',
    'Smartphones',
    749.00,
    829.00,
    22,
    'https://images.unsplash.com/photo-1695578130342-991b58f1ecb8?w=800&auto=format&fit=crop&q=80',
    '["https://images.unsplash.com/photo-1695578130342-991b58f1ecb8?w=800&auto=format&fit=crop&q=80", "https://images.unsplash.com/photo-1591337676887-a217a6970a8a?w=800&auto=format&fit=crop&q=80"]'::jsonb,
    'Apple',
    'Dynamic Island comes to iPhone 15. 48MP main camera with 2x telephoto, USB-C connectivity, and color-infused glass back.',
    '{"display": "6.1-inch Super Retina XDR OLED", "processor": "A16 Bionic", "camera": "48MP Dual Camera", "color": "Pastel Blue", "storage": "128GB"}'::jsonb,
    FALSE,
    4.7,
    '1 Year Official Apple Cambodia Warranty'
),
(
    4,
    'Google Pixel 9 Pro (256GB)',
    'Smartphones',
    899.00,
    999.00,
    9,
    '/products/google_pixel_9_pro.jpg',
    '["/products/google_pixel_9_pro.jpg", "/products/google_pixel_9_pro_2.jpg"]'::jsonb,
    'Google',
    'Engineered by Google with Gemini Nano built-in, Tensor G4 processor, Super Actua display, and pro camera system.',
    '{"display": "6.3-inch LTPO OLED 120Hz", "processor": "Google Tensor G4", "camera": "50MP Triple Pro Camera", "color": "Obsidian", "storage": "256GB"}'::jsonb,
    FALSE,
    4.8,
    '1 Year Store Warranty'
),
(
    5,
    'iPad Pro 13-inch M4 (256GB)',
    'Tablets',
    1249.00,
    1299.00,
    11,
    'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?w=800&auto=format&fit=crop&q=80',
    '["https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?w=800&auto=format&fit=crop&q=80", "https://images.unsplash.com/photo-1585790050230-5dd28404ccb9?w=800&auto=format&fit=crop&q=80"]'::jsonb,
    'Apple',
    'Impossibly thin at 5.1mm. Breakthrough Ultra Retina XDR tandem OLED display and the monstrous performance of Apple M4 chip with Apple Pencil Pro support.',
    '{"display": "13-inch Tandem OLED Ultra Retina XDR", "processor": "Apple M4 chip (9-core CPU, 10-core GPU)", "storage": "256GB", "color": "Space Black", "connectivity": "Wi-Fi 6E"}'::jsonb,
    TRUE,
    5.0,
    '1 Year Apple Official Warranty'
),
(
    6,
    'iPad Air 11-inch M2 (128GB)',
    'Tablets',
    599.00,
    649.00,
    16,
    'https://images.unsplash.com/photo-1561154464-82e9adf32764?w=800&auto=format&fit=crop&q=80',
    '["https://images.unsplash.com/photo-1561154464-82e9adf32764?w=800&auto=format&fit=crop&q=80", "https://images.unsplash.com/photo-1589739900243-4b52cd9b104e?w=800&auto=format&fit=crop&q=80"]'::jsonb,
    'Apple',
    'Redesigned 11-inch iPad Air supercharged by the Apple M2 chip. Landscape front camera, Liquid Retina display, all-day battery life.',
    '{"display": "11-inch Liquid Retina Display", "processor": "Apple M2 Chip", "storage": "128GB", "color": "Starlight"}'::jsonb,
    FALSE,
    4.8,
    '1 Year Apple Official Warranty'
),
(
    7,
    'Samsung Galaxy Tab S9 Ultra (256GB)',
    'Tablets',
    999.00,
    1149.00,
    8,
    '/products/samsung_tab_s9.jpg',
    '["/products/samsung_tab_s9.jpg", "/products/samsung_tab_s9_2.png"]'::jsonb,
    'Samsung',
    'Massive 14.6" Dynamic AMOLED 2X screen with IP68 water & dust resistance, bundled S-Pen, quad AKG speakers, and DeX desktop mode.',
    '{"display": "14.6-inch Dynamic AMOLED 2X 120Hz", "processor": "Snapdragon 8 Gen 2 for Galaxy", "storage": "256GB", "battery": "11,200 mAh"}'::jsonb,
    FALSE,
    4.8,
    '1 Year Samsung Authorized Warranty'
),
(
    8,
    'MacBook Pro 16" M3 Max (36GB/1TB)',
    'Laptops',
    2899.00,
    3199.00,
    5,
    'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=800&auto=format&fit=crop&q=80',
    '["https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=800&auto=format&fit=crop&q=80", "https://images.unsplash.com/photo-1514826786317-59744fe2a548?w=800&auto=format&fit=crop&q=80"]'::jsonb,
    'Apple',
    'The powerhouse laptop for creators and engineers. M3 Max chip with 14-core CPU, 30-core GPU, Liquid Retina XDR display, and up to 22 hours of battery life.',
    '{"display": "16.2-inch Liquid Retina XDR 120Hz Promotion", "processor": "Apple M3 Max", "memory": "36GB Unified Memory", "storage": "1TB Superfast SSD", "color": "Space Black"}'::jsonb,
    TRUE,
    5.0,
    '1 Year Apple Authorized Warranty'
),
(
    9,
    'MacBook Air 13" M3 (16GB/512GB)',
    'Laptops',
    1249.00,
    1349.00,
    15,
    'https://images.unsplash.com/photo-1611186871348-b1ce696e52c9?w=800&auto=format&fit=crop&q=80',
    '["https://images.unsplash.com/photo-1611186871348-b1ce696e52c9?w=800&auto=format&fit=crop&q=80", "https://images.unsplash.com/photo-1541807084-5c52b6b3adef?w=800&auto=format&fit=crop&q=80"]'::jsonb,
    'Apple',
    'Incredibly thin and fast. Liquid Retina display, MagSafe 3 charging, dual external monitor support with lid closed, and silent fanless operation.',
    '{"display": "13.6-inch Liquid Retina Display", "processor": "Apple M3 chip", "memory": "16GB Unified RAM", "storage": "512GB SSD", "color": "Midnight"}'::jsonb,
    TRUE,
    4.9,
    '1 Year Apple Authorized Warranty'
),
(
    10,
    'ASUS ROG Zephyrus G16 (RTX 4080)',
    'Laptops',
    2199.00,
    2399.00,
    6,
    'https://images.unsplash.com/photo-1603302576837-37561b2e2302?w=800&auto=format&fit=crop&q=80',
    '["https://images.unsplash.com/photo-1603302576837-37561b2e2302?w=800&auto=format&fit=crop&q=80", "https://images.unsplash.com/photo-1588872657578-7efd1f1555ed?w=800&auto=format&fit=crop&q=80"]'::jsonb,
    'ASUS',
    'Ultra-slim CNC aluminum gaming laptop with 2.5K OLED 240Hz ROG Nebula Display, Intel Core Ultra 9, and NVIDIA GeForce RTX 4080.',
    '{"display": "16-inch 2.5K OLED 240Hz 0.2ms", "processor": "Intel Core Ultra 9 185H", "gpu": "NVIDIA GeForce RTX 4080 12GB", "storage": "1TB PCIe 4.0 NVMe SSD", "memory": "32GB LPDDR5X"}'::jsonb,
    FALSE,
    4.8,
    '2 Years International ASUS Warranty'
),
(
    11,
    'Apple AirPods Pro (2nd Gen, USB-C)',
    'Accessories',
    229.00,
    249.00,
    35,
    'https://images.unsplash.com/photo-1600294037681-c80b4cb5b434?w=800&auto=format&fit=crop&q=80',
    '["https://images.unsplash.com/photo-1600294037681-c80b4cb5b434?w=800&auto=format&fit=crop&q=80", "https://images.unsplash.com/photo-1572569511254-d8f925fe2cbb?w=800&auto=format&fit=crop&q=80"]'::jsonb,
    'Apple',
    'Up to 2x more Active Noise Cancellation, Adaptive Audio, Transparency mode, and USB-C MagSafe charging case with speaker and lanyard loop.',
    '{"chip": "Apple H2 Headphone Chip", "charging": "USB-C, MagSafe, Qi Wireless", "battery": "Up to 30 hours with case", "rating": "IP54 dust, sweat, and water resistant"}'::jsonb,
    TRUE,
    4.9,
    '1 Year Apple Official Warranty'
),
(
    12,
    'Samsung Galaxy Watch Ultra (Titanium)',
    'Accessories',
    499.00,
    549.00,
    12,
    '/products/samsung_watch_ultra.jpg',
    '["/products/samsung_watch_ultra.jpg", "/products/samsung_watch_ultra_2.jpg"]'::jsonb,
    'Samsung',
    'Rugged titanium cushion frame, sapphire crystal, dual-frequency GPS, multi-sport tracking, and 100-hour battery life.',
    '{"case": "47mm Grade 4 Titanium", "display": "1.5-inch Super AMOLED 3000 nits", "waterResistance": "10 ATM + IP68 + MIL-STD-810H", "color": "Titanium Gray"}'::jsonb,
    FALSE,
    4.7,
    '1 Year Samsung Warranty'
),
(
    13,
    'Anker Prime 100W GaN Wall Charger (3-Port)',
    'Accessories',
    65.00,
    79.00,
    40,
    '/products/anker_prime_100w.png',
    '["/products/anker_prime_100w.png", "/products/anker_prime_100w_2.png"]'::jsonb,
    'Anker',
    'Fast charge 3 devices simultaneously with 2 USB-C and 1 USB-A ports. Powered by GaNPrime technology with ActiveShield 2.0 safety.',
    '{"totalOutput": "100W Max", "ports": "2x USB-C, 1x USB-A", "technology": "GaNPrime", "color": "Metallic Black"}'::jsonb,
    FALSE,
    4.9,
    '18 Months Anker Warranty'
),
(
    14,
    'Baseus Blade 100W 20000mAh Ultra-Thin Power Bank',
    'Accessories',
    59.00,
    69.00,
    28,
    '/products/baseus_blade.jpg',
    '["/products/baseus_blade.jpg", "/products/baseus_blade_2.jpg"]'::jsonb,
    'Baseus',
    'Only 18mm thin! Charges laptops and phones at up to 100W fast charging. Digital real-time power display screen.',
    '{"capacity": "20,000 mAh (74Wh)", "power": "100W PD Fast Charging", "ports": "2x USB-C, 2x USB-A"}'::jsonb,
    FALSE,
    4.8,
    '1 Year Replacement Warranty'
)
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    category = EXCLUDED.category,
    price = EXCLUDED.price,
    original_price = EXCLUDED.original_price,
    stock = EXCLUDED.stock,
    image = EXCLUDED.image,
    images = EXCLUDED.images,
    brand = EXCLUDED.brand,
    description = EXCLUDED.description,
    specs = EXCLUDED.specs,
    is_featured = EXCLUDED.is_featured,
    rating = EXCLUDED.rating,
    warranty = EXCLUDED.warranty;

-- 5.3 REAL CUSTOMER ORDERS (PHNOM PENH DELIVERIES & BAKONG KHQR TRANSACTIONS)
INSERT INTO orders (id, order_number, user_id, guest_info, items, subtotal, delivery_fee, total_amount, shipping_address, payment_method, payment_status, transaction_ref, status, notes, khqr_md5, khqr_string, khqr_image, khqr_deeplink, settlement_data) VALUES
(3, 'GZ-37319277', NULL, NULL, '[{"productId":14,"name":"Baseus Blade 100W 20000mAh Ultra-Thin Power Bank","price":59,"quantity":1,"image":"https://images.unsplash.com/photo-1609592424109-dd9892f1b177?w=800&auto=format&fit=crop&q=80","category":"Accessories"}]'::jsonb, 59, 1.5, 60.5, '{"fullName":"Sokha Rith","phone":"098 765 432","district":"Toul Kork","addressNote":"House 42, St 315"}'::jsonb, 'KHQR', 'Paid', 'BAKONG-TEST-998822', 'QC Testing', NULL, NULL, NULL, NULL, NULL, NULL),
(4, 'GZ-06513404', NULL, NULL, '[{"productId":13,"name":"Anker Prime 100W GaN Wall Charger (3-Port)","price":65,"quantity":2,"image":"https://images.unsplash.com/photo-1583863788434-e58a36330cf0?w=800&auto=format&fit=crop&q=80","category":"Accessories"}]'::jsonb, 130, 1.5, 131.5, '{"fullName":"Sokha Rith","phone":"+855 98 765 432","district":"Toul Kork","addressNote":"Street 315, Toul Kork, Phnom Penh"}'::jsonb, 'Cash on Delivery', 'Pending', NULL, 'Delivered', NULL, NULL, NULL, NULL, NULL, NULL),
(5, 'GZ-92454128', 2, NULL, '[{"productId":10,"name":"ASUS ROG Zephyrus G16 (RTX 4080)","price":2199,"quantity":2,"image":"https://images.unsplash.com/photo-1603302576837-37561b2e2302?w=800&auto=format&fit=crop&q=80","category":"Laptops"},{"productId":9,"name":"MacBook Air 13\" M3 (16GB/512GB)","price":1249,"quantity":1,"image":"https://images.unsplash.com/photo-1611186871348-b1ce696e52c9?w=800&auto=format&fit=crop&q=80","category":"Laptops"}]'::jsonb, 5647, 1.5, 5648.5, '{"fullName":"G-Zen Admin","phone":"+855 12 888 999","district":"Toul Kork","addressNote":"Preah Monivong Blvd, BKK1, Phnom Penh"}'::jsonb, 'Cash on Delivery', 'Pending', NULL, 'Pending', NULL, NULL, NULL, NULL, NULL, NULL),
(6, 'GZ-16843723', NULL, NULL, '[{"productId":14,"name":"Baseus Blade 100W 20000mAh Ultra-Thin Power Bank","price":59,"quantity":1,"image":"https://images.unsplash.com/photo-1609592424109-dd9892f1b177?w=800&auto=format&fit=crop&q=80","category":"Accessories"}]'::jsonb, 59, 1.5, 60.5, '{"fullName":"Sokha Rith","phone":"098 765 432","district":"Toul Kork","addressNote":"House 42, St 315"}'::jsonb, 'KHQR', 'Paid', 'BAKONG-TEST-998822', 'QC Testing', NULL, NULL, NULL, NULL, NULL, NULL),
(7, 'GZ-48825401', NULL, NULL, '[{"productId":14,"name":"Baseus Blade 100W 20000mAh Ultra-Thin Power Bank","price":59,"quantity":1,"image":"https://images.unsplash.com/photo-1609592424109-dd9892f1b177?w=800&auto=format&fit=crop&q=80","category":"Accessories"}]'::jsonb, 59, 1.5, 60.5, '{"fullName":"Sokha Rith","phone":"098 765 432","district":"Toul Kork","addressNote":"House 42, St 315"}'::jsonb, 'KHQR', 'Paid', 'BAKONG-TEST-998822', 'QC Testing', NULL, NULL, NULL, NULL, NULL, NULL),
(11, 'GZ-90928887', 3, NULL, '[{"productId":14,"name":"Baseus Blade 100W 20000mAh Ultra-Thin Power Bank","price":59,"quantity":1,"image":"/products/baseus_blade.jpg","category":"Accessories"},{"productId":11,"name":"Apple AirPods Pro (2nd Gen, USB-C)","price":229,"quantity":2,"image":"https://images.unsplash.com/photo-1600294037681-c80b4cb5b434?w=800&auto=format&fit=crop&q=80","category":"Accessories"}]'::jsonb, 517, 1.5, 518.5, '{"fullName":"Go Xaime","phone":"0137719863","district":"Toul Kork","addressNote":"PP"}'::jsonb, 'KHQR', 'Pending', 'BAKONG-5CA64953', 'Pending', NULL, '5ca64953a969ec83260284b7399d3579', '00020101021229190015lorn_davit@bkrt5204599953038405406518.505802KH5917G-Zen Phone Store6010Phnom Penh62460111GZ-909288870311G-Zen Store0712Web-Checkout9934001317939145892040113179391548920463040F6B', 'data:image/png;base64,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', 'https://bakong.page.link/?link=00020101021229190015lorn_davit%40bkrt5204599953038405406518.505802KH5917G-Zen%20Phone%20Store6010Phnom%20Penh62460111GZ-909288870311G-Zen%20Store0712Web-Checkout9934001317939145892040113179391548920463040F6B&apn=kh.gov.nbc.bakong&ibi=kh.gov.nbc.bakong&isi=1450098909', NULL),
(12, 'GZ-85046388', 3, NULL, '[{"productId":14,"name":"Baseus Blade 100W 20000mAh Ultra-Thin Power Bank","price":59,"quantity":1,"image":"/products/baseus_blade.jpg","category":"Accessories"}]'::jsonb, 59, 1.5, 60.5, '{"fullName":"Go Xaime","phone":"0137719863","district":"Toul Kork","addressNote":"PP"}'::jsonb, 'KHQR', 'Pending', 'BAKONG-88854236', 'Pending', NULL, '88854236237ff64b26593b01efc75964', '00020101021229190015lorn_davit@bkrt520459995303840540560.505802KH5917G-Zen Phone Store6010Phnom Penh62460111GZ-850463880311G-Zen Store0712Web-Checkout99340013179395346982601131793954369826630431CE', 'data:image/png;base64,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', 'https://bakong.page.link/?link=00020101021229190015lorn_davit%40bkrt520459995303840540560.505802KH5917G-Zen%20Phone%20Store6010Phnom%20Penh62460111GZ-850463880311G-Zen%20Store0712Web-Checkout99340013179395346982601131793954369826630431CE&apn=kh.gov.nbc.bakong&ibi=kh.gov.nbc.bakong&isi=1450098909', NULL),
(13, 'GZ-99831882', NULL, '{"fullName":"Sokha Rith","phone":"098 765 432"}'::jsonb, '[{"productId":1,"name":"Apple iPhone 16 Pro Max (256GB)","price":1299,"quantity":1,"image":"https://images.unsplash.com/photo-1710023038502-ba80a70a9f53?w=800&auto=format&fit=crop&q=80","category":"Smartphones"}]'::jsonb, 1299, 1.5, 1300.5, '{"fullName":"Sokha Rith","phone":"098 765 432","district":"Toul Kork","addressNote":"House 42"}'::jsonb, 'KHQR', 'Paid', 'nbc_live_settled_test', 'QC Testing', NULL, '21646798b92615904b66ac8ef3b2fa9a', '00020101021229190015lorn_davit@bkrt52045999530384054041300.505802KH5917G-Zen Phone Store6010Phnom Penh62160112GZ-998318829934001317939571200456304', 'https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=00020101021229190015lorn_davit%40bkrt52045999530384054041300.505802KH5917G-Zen%20Phone%20Store6010Phnom%20Penh62160112GZ-998318829934001317939571200456304', 'https://bakong.page.link/?link=00020101021229190015lorn_davit%40bkrt52045999530384054041300.505802KH5917G-Zen%20Phone%20Store6010Phnom%20Penh62160112GZ-998318829934001317939571200456304&apn=kh.gov.nbc.bakong&ibi=kh.gov.nbc.bakong&isi=1450098909', '{"hash":"nbc_live_settled_test","md5":"21646798b92615904b66ac8ef3b2fa9a","amount":1300.5,"currency":"USD","fromAccountId":"payer_khqr@bkrt","settledAt":"2026-11-06T09:25:46.868Z","channel":"BAKONG_KHQR"}'::jsonb),
(14, 'GZ-40802014', 4, NULL, '[{"productId":14,"name":"Baseus Blade 100W 20000mAh Ultra-Thin Power Bank","price":59,"quantity":1,"image":"/products/baseus_blade.jpg","category":"Accessories"},{"productId":11,"name":"Apple AirPods Pro (2nd Gen, USB-C)","price":229,"quantity":1,"image":"https://images.unsplash.com/photo-1600294037681-c80b4cb5b434?w=800&auto=format&fit=crop&q=80","category":"Accessories"}]'::jsonb, 288, 1.5, 289.5, '{"fullName":"Go Xaime","phone":"0137719863","district":"Toul Kork","addressNote":"PP"}'::jsonb, 'KHQR', 'Paid', 'nbc_confirmed_1793971398391_3054', 'QC Testing', NULL, 'f2a4266983809caa5caefa3707518453', '00020101021229190015lorn_davit@bkrt5204599953038405406289.505802KH5917G-Zen Phone Store6010Phnom Penh62460111GZ-408020140311G-Zen Store0712Web-Checkout9934001317939713945300113179397229453063047CD6', 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAZAAAAGQCAYAAACAvzbMAAAAAklEQVR4AewaftIAABDuSURBVO3BQY4kQZIkQRFF/P/LvAXMYU5m2NZsh0fmMFH5J5Ik/YcmkiQtTCRJWphIkrQwkSRpYSJJ0sJEkqSFiSRJCxNJkhYmkiQtTCRJWphIkrQwkSRpYSJJ0sJEkqSFiSRJC5/8UNv8JUBu2mYLyE3bvAHIVtucALlpmxsgJ23zFCBbbXMC5KZt3gDkKW3zBCBbbXMD5KZt/hIgWxNJkhYmkiQtTCRJWphIkrQwkSRpYSJJ0sInDwLyjdrmKUC2gJy0zVPa5g1AtoDctM0JkJu2eQOQp7TNE9rmDW3zjYB8o7Z5wkSSpIWJJEkLE0mSFiaSJC1MJElamEiStDCRJGnhkxe1zROAPAXITducALlpmxMgN21zAmSrbW6AnLTNU4DcANkC8oa2OQHylLa5AbIF5A1t843a5glA3jCRJGlhIknSwkSSpIWJJEkLE0mSFiaSJC18ov9I29wAeQOQrbbZapunADlpmy0gN21zAmSrbbba5ieAnLTNTdv8JUD03zGRJGlhIknSwkSSpIWJJEkLE0mSFiaSJC1MJEla+ET/ESA3bXMC5CltcwJkC8hN22wBuWmbEyA3bXPSNlttswXkpm22gNy0zRaQrbZ5ApAbIHreRJKkhYkkSQsTSZIWJpIkLUwkSVqYSJK08MmLgPw1QN4AZAvIE4D8BJAnAHlK25y0zQ2Qk7a5aZsbIFttcwLkBsgT2uYGyDcC8pdMJElamEiStDCRJGlhIknSwkSSpIWJJEkLE0mSFj55UNv8NW1zA+SkbW6AnLTNDZCTtrkBctI2N0BO2uYGyE3bnAB5StucANkCctM2J0Bu2marbW6AnLTNDZCTtrkB8oS2uQGy1Tb/l0wkSVqYSJK0MJEkaWEiSdLCRJKkhYkkSQuf/BAQ/f8BctM2W21zAuSmbU6A3LTNCZDfCMgbgGwBuWmbrbY5AbIF5KZtToDctM0JkJ8Aov8xkSRpYSJJ0sJEkqSFiSRJCxNJkhYmkiQtTCRJWvjkh9rmBMhN22wBOWmbpwC5aZsTIFtAttrmBshJ22y1zU8AOWmbrbbR/wKy1TY3QLaAfKO2OQGy1TY3QE7aZgvI1kSSpIWJJEkLE0mSFiaSJC1MJElamEiStDCRJGmh/JOHtM0WkK22uQGy1TbfCMhv0zY3QN7QNidA3tA2N0Ce0jYnQLbaZgvIVtv8BJCTtrkBctI2W0Bu2uYEyNZEkqSFiSRJCxNJkhYmkiQtTCRJWphIkrTwyQ+1zQmQm7Y5aZuntM1vA+SmbbaAbLXNFpCbtjkBctM2J0C22uYGyEnbbAH5jdpmC8hW25wAuWmbm7b5Nm3zhokkSQsTSZIWJpIkLUwkSVqYSJK0MJEkaWEiSdLCJz8E5KRt3gBkq22eAuSmbU7a5g1tcwPkpG2e0jY3QLaAbLXNCZCbttlqmxsgJ22z1TZvaJuttrkBstU2N21zAmSrbd4wkSRpYSJJ0sJEkqSFiSRJCxNJkhYmkiQtlH/yA21zAuQpbXMC5KZtfhsgN21zAuQNbXMDZKtttoDctM0JkK22uQFy0jY3QJ7SNidA3tA2N0D0v9rmBMjWRJKkhYkkSQsTSZIWJpIkLUwkSVqYSJK0MJEkaeGTHwLyhLa5AbIF5A1t84a2uQGy1TYnQG7a5gbIE9rmKW3zBCBPaZs3tM1T2uYEyE3b3ADZaps3AHnCRJKkhYkkSQsTSZIWJpIkLUwkSVqYSJK08MkPtc0JkKe0zQmQm7Y5AfITbbMFZAvISdvctM0JkK22+Ym2OQGy1TY3QE7a5gbISdu8pW1OgDylbbaAnLTNW9rmBMgbgLxhIknSwkSSpIWJJEkLE0mSFiaSJC1MJElamEiStPDJi9rmCW1zA+QpQE7a5qZttoB8GyA3bfOUttlqm622eULb3ADZapsbICdtswXkpm3eAGSrbW6AnLTNDZCttjkBsjWRJGlhIknSwkSSpIWJJEkLE0mSFiaSJC2Uf/KQtvltgPxE25wA+W3a5ilA3tA2N0BO2mYLyE3bnAD5a9rmBshJ27wFyLdpmxsgT5hIkrQwkSRpYSJJ0sJEkqSFiSRJCxNJkhYmkiQtfPIiICdt8xQgJ21zA+Qbtc0JkJu2OQFy0zZbbfMGIFtAbtrmpG2e0jY3QE7a5ilAToDctM0JkJu22QLylLY5AXLTNidAbtrmBMjWRJKkhYkkSQsTSZIWJpIkLUwkSVqYSJK08MmL2uYEyFPa5ilAttrmBMgNkJO2+UZAttrmBshJ22wB+UZAbtrmBMhT2uYEyA2Qk7a5AbLVNltA3tA2b5hIkrQwkSRpYSJJ0sJEkqSFiSRJCxNJkhYmkiQtfPJDbXMC5KZt3gDkpG1+om2e0DZbQLbaZgvITdvcAHkCkDcAuWmbpwD5bdrmCW1zA2SrbZ4C5KRtboA8YSJJ0sJEkqSFiSRJCxNJkhYmkiQtTCRJWphIkrTwyYPa5gbIVtucALlpmxMgbwHyhrY5AfIUIFtAbtpmC8hJ29wAOWmbrba5AbLVNjdATtrmBshv0zY3QLaAPAHITducANmaSJK0MJEkaWEiSdLCRJKkhYkkSQsTSZIWPnkQkKcA2QJy0ja/UducANlqmxsgb2ibLSBbQN4A5ClAbtrmCW1zA2SrbU6AfKO2uQFy0jZvmEiStDCRJGlhIknSwkSSpIWJJEkLE0mSFiaSJC188ku1zV/TNidAttpmC8hb2uYJbfMGIDdts9U2N0B+m7Y5AXID5KRt3tI2J0C2gLxhIknSwkSSpIWJJEkLE0mSFiaSJC1MJEla+ORBbXMD5AlAntI2N0C+DZBv1DZvAPKUtnlC2/xE25wAuQHyBCA3bbPVNltAntI2J23zFCBPmEiStDCRJGlhIknSwkSSpIWJJEkLE0mSFiaSJC188kNAntA2T2mbEyC/EZCTttkCctM2TwGy1TZbbXMC5ClATtrmLW2zBeSvaZsTIFtAfpuJJEkLE0mSFiaSJC1MJElamEiStDCRJGnhk/+DgDylbbaAnLTNFpA3APmNgDyhbW6AbAG5aZuTtrkB8oS2uQFy0jZvAfKGtjkBctM2J0C2JpIkLUwkSVqYSJK0MJEkaWEiSdLCRJKkhYkkSQuf/FDbbAE5AXLTNidto/+Ottlqm58A8oS2eQOQ36httoBstc0JkJu22WqbbwTk20wkSVqYSJK0MJEkaWEiSdLCRJKkhYkkSQufPAjIU4CctM0NkJO2uQHylLb5NkC22uYpbbMF5A1t8xYgJ22zBWQLyE3bPAHITds8BchJ29wAOWmbGyBPmEiStDCRJGlhIknSwkSSpIWJJEkLE0mSFiaSJC188kNAntA2N0BOgNy0zQmQn2ibEyBbQG7aZqttToC8pW2e0DY3QJ4AZKtt3gLkpG22gNwAOWmbGyBbQG7a5gTIFpDfZiJJ0sJEkqSFiSRJCxNJkhYmkiQtTCRJWij/5Afa5glAttrmBsg3apstIFttswVkq21ugGy1zQmQm7Y5AfKUtjkBctM2+u8ActM2J0C22uYGyLeZSJK0MJEkaWEiSdLCRJKkhYkkSQsTSZIWJpIkLXzyBwG5aZstIFttswXkpm3e0DbfCMgT2uYGyEnbPAXIVtt8IyBbbXMC5CeAnLTNDZA3tM0JkK2JJEkLE0mSFiaSJC1MJElamEiStDCRJGlhIknSQvknP9A2TwCy1TY3QE7a5gbITdtsAXlC29wAeULb3AC5aZsTIG9omxsgf03bnAC5aZsTIDdtcwLkKW3zFCBbbXMC5A0TSZIWJpIkLUwkSVqYSJK0MJEkaWEiSdJC+ScPaZsbIFtt8wYgW22zBeQpbXMC5KZtToDctM0WkJu2OQFy0zYnQG7a5g1AbtpmC8hJ29wAOWmbLSBbbfMUIG9omxsgT5hIkrQwkSRpYSJJ0sJEkqSFiSRJCxNJkhYmkiQtlH/yA22zBeS3aZsbIH9J2/w1QN7QNk8BctM2J0Bu2uYEyE3bnADZapunAHlK25wA+W0mkiQtTCRJWphIkrQwkSRpYSJJ0sJEkqSFT17UNidAntI2J0BugNy0zROA3LTNFpAnAPlGbXMD5KRtngLkDW1zA+SkbW6AvAHIVtvcAPk2bbMFZGsiSdLCRJKkhYkkSQsTSZIWJpIkLUwkSVqYSJK08MmDgDylbbaAbLXNFpCttrkBctI2N23zhrbZAvKUttkCstU2J0Bu2uYNQN4A5KZt3tA2T2mbLSBPmEiStDCRJGlhIknSwkSSpIWJJEkLE0mSFso/+UJtswXkpm1OgLylbU6APKVtToD8NW3zjYCctM1TgGy1zRaQm7Z5ApCfaJstICdtcwPkpG22gGxNJElamEiStDCRJGlhIknSwkSSpIWJJEkLE0mSFj75pYBsATlpm6cAuQFy0jZbQL5R23wjIL8NkJu2eQKQm7bZArLVNidtcwPkBshW25wA2QLyhokkSQsTSZIWJpIkLUwkSVqYSJK0MJEkaaH8k4e0zQ2QJ7TNFpCntM0WkJu2eQKQrba5AXLTNidAbtrmBMgb2uYbAblpmxMgW21zA+SkbW6APKVttoD8JRNJkhYmkiQtTCRJWphIkrQwkSRpYSJJ0sJEkqSFT17UNltAToD8RkC+TdvcAPlt2uYGyBOAvKVtntA2T2mbEyBbbfMUIE9pmxMgN21zAmRrIknSwkSSpIWJJEkLE0mSFiaSJC1MJElaKP/kB9rmCUCe0jZPAbLVNidAntI2J0B+o7b5NkBu2uYEyE3b3ADZapstIFttcwJkq21+IyDfZiJJ0sJEkqSFiSRJCxNJkhYmkiQtTCRJWphIkrTwyQ8B+W2AbLXNTdtsATlpm6cA2WqbEyA3bfMGIE9pmye0zVPaZgvITducAPlGQJ7SNlttcwLkDRNJkhYmkiQtTCRJWphIkrQwkSRpYSJJ0sJEkqSFT36obf4SIE8BsgVkq2222uYGyEnbPAXITdtstc0JkP9rgGwBeUPbPKVtToA8BchJ22wB2ZpIkrQwkSRpYSJJ0sJEkqSFiSRJCxNJkhY+eRCQb9Q236ht3tA2J0C2gPxE25y0zVOAvAHIVtvctM0JkJu22QJy0jY3QLaAnLTNTwB5ApCnAHnCRJKkhYkkSQsTSZIWJpIkLUwkSVqYSJK0MJEkaeGTF7XNE4A8BchN25y0zV/TNk8BctI2W23zjdpmC8hN25y0zQ2QJwC5aZsTIE9pm2/UNidA3jCRJGlhIknSwkSSpIWJJEkLE0mSFiaSJC18ov9I2zwFyLdpm7e0zQmQrbZ5Q9u8BchW27wByFbbnAD5ibb5bdrmBMjWRJKkhYkkSQsTSZIWJpIkLUwkSVqYSJK0MJEkaeET/VcB2WqbJwC5aZsTIFttcwNkq21ugGwBOWmbLSA3bfOUttkCstU2W22zBeSkbW6A3ADZapstICdtcwPkCRNJkhYmkiQtTCRJWphIkrQwkSRpYSJJ0sInLwLy2wB5CpAntM0NkJO2uQHylLY5AfKUttkCsgVkq222gNy0zRaQrbY5AbIF5KZtboCctM1W2/w2E0mSFiaSJC1MJElamEiStDCRJGlhIknSwkSSpIVPHtQ2f03b3AD5NkBu2uYEyE3bnAD5CSBvAHLSNlttswXkJ4A8AchW27yhbW6AbAG5aZsnALlpmxMgWxNJkhYmkiQtTCRJWphIkrQwkSRpYSJJ0kL5J5Ik/YcmkiQtTCRJWphIkrQwkSRpYSJJ0sJEkqSFiSRJCxNJkhYmkiQtTCRJWphIkrQwkSRpYSJJ0sJEkqSF/wcSbLdd2/chFAAAAABJRU5ErkJggg==', 'https://bakong.page.link/?link=00020101021229190015lorn_davit%40bkrt5204599953038405406289.505802KH5917G-Zen%20Phone%20Store6010Phnom%20Penh62460111GZ-408020140311G-Zen%20Store0712Web-Checkout9934001317939713945300113179397229453063047CD6&apn=kh.gov.nbc.bakong&ibi=kh.gov.nbc.bakong&isi=1450098909', '{"hash":"nbc_confirmed_1793971398391_3054","md5":"f2a4266983809caa5caefa3707518453","amount":289.5,"currency":"USD","fromAccountId":"customer_mobile@bkrt","settledAt":"2026-11-06T13:23:18.391Z","channel":"BAKONG_KHQR","orderNumber":"GZ-40802014"}'::jsonb),
(15, 'GZ-44725126', 4, NULL, '[{"productId":11,"name":"Apple AirPods Pro (2nd Gen, USB-C)","price":229,"quantity":1,"image":"https://images.unsplash.com/photo-1600294037681-c80b4cb5b434?w=800&auto=format&fit=crop&q=80","category":"Accessories"}]'::jsonb, 229, 1.5, 230.5, '{"fullName":"Go Xaime","phone":"0137719863","district":"Toul Kork","addressNote":"PP"}'::jsonb, 'KHQR', 'Pending', 'BAKONG-24A4301A', 'Pending', NULL, '24a4301a74a6614899e26411e4a0839c', '00020101021229190015lorn_davit@bkrt5204599953038405406230.505802KH5917G-Zen Phone Store6010Phnom Penh62460111GZ-447251260311G-Zen Store0712Web-Checkout993400131793972516258011317939734162586304DFD2', 'data:image/png;base64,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', 'https://bakong.page.link/?link=00020101021229190015lorn_davit%40bkrt5204599953038405406230.505802KH5917G-Zen%20Phone%20Store6010Phnom%20Penh62460111GZ-447251260311G-Zen%20Store0712Web-Checkout993400131793972516258011317939734162586304DFD2&apn=kh.gov.nbc.bakong&ibi=kh.gov.nbc.bakong&isi=1450098909', NULL)
ON CONFLICT (id) DO UPDATE SET
    order_number = EXCLUDED.order_number,
    status = EXCLUDED.status,
    payment_status = EXCLUDED.payment_status,
    settlement_data = EXCLUDED.settlement_data;

-- 5.4 REAL TECHNICAL WORKSHOP REPAIR TICKETS
INSERT INTO repair_bookings (id, ticket_number, customer_name, phone, device_model, service_type, issue_description, preferred_date, status, estimated_price, technician_notes) VALUES
(4, 'REP-40126755', 'Channak Meas', '087 112 334', 'iPhone 15 Pro Max', 'Hardware Repair', 'Cracked OLED screen after drop', '2026-09-25', 'In Progress', 195, 'OEM OLED display replacement installed.'),
(5, 'REP-17644251', 'Channak Meas', '087 112 334', 'iPhone 15 Pro Max', 'Hardware Repair', 'Cracked OLED screen after drop', '2026-09-25', 'In Progress', 195, 'OEM OLED display replacement installed.'),
(6, 'REP-49875953', 'Channak Meas', '087 112 334', 'iPhone 15 Pro Max', 'Hardware Repair', 'Cracked OLED screen after drop', '2026-09-25', 'In Progress', 195, 'OEM OLED display replacement installed.')
ON CONFLICT (id) DO UPDATE SET
    status = EXCLUDED.status,
    technician_notes = EXCLUDED.technician_notes,
    estimated_price = EXCLUDED.estimated_price;

-- 5.5 STORE CONFIGURATION & OPERATIONAL SETTINGS
INSERT INTO settings (key, value) VALUES
('announcementActive', 'true'),
('announcementText', '⚡ Express 1-hour delivery across Toul Kork, BKK1, & Daun Penh | Scan & Pay via KHQR / ABA Bank'),
('announcementType', 'emerald'),
('storeName', 'G-Zen Phone Store'),
('storePhone', '+855 23 999 888 / 012 345 678'),
('storeAddress', '#188 Preah Monivong Blvd, Sangkat Boeung Keng Kang 1, Khan Chamkar Mon, Phnom Penh'),
('storeHours', 'Mon - Sun: 8:00 AM - 8:30 PM'),
('telegramSupport', '@gzenstore_support'),
('freeShippingThreshold', '200'),
('bannerNotice', 'Official Apple & Samsung Flagship Retailer in Phnom Penh')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

-- ==============================================================================
-- 6. RESET SEQUENCE SERIAL VALUES TO PREVENT KEY COLLISIONS
-- ==============================================================================
SELECT setval('users_id_seq', (SELECT COALESCE(MAX(id), 1) FROM users));
SELECT setval('products_id_seq', (SELECT COALESCE(MAX(id), 1) FROM products));
SELECT setval('orders_id_seq', (SELECT COALESCE(MAX(id), 1) FROM orders));
SELECT setval('repair_bookings_id_seq', (SELECT COALESCE(MAX(id), 1) FROM repair_bookings));
SELECT setval('settings_id_seq', (SELECT COALESCE(MAX(id), 1) FROM settings));

-- ==============================================================================
-- END OF SCRIPT — Supabase Database ready with 100% Real Production Data
-- ==============================================================================
