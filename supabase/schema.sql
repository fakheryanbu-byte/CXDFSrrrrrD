-- ============================================================================
-- نظام تسليم واستلام المفارش للمغسلة - فندق فخر ينبع
-- PostgreSQL / Supabase Complete Schema, RLS Policies & Seed Data
-- ============================================================================

-- 1. إعدادات الفندق
CREATE TABLE IF NOT EXISTS public.hotel_settings (
  id SERIAL PRIMARY KEY,
  hotel_name TEXT NOT NULL DEFAULT 'فندق فخر ينبع',
  city TEXT NOT NULL DEFAULT 'ينبع',
  phone TEXT,
  notes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. المستخدمون والصلاحيات (admin | worker)
CREATE TABLE IF NOT EXISTS public.users (
  id SERIAL PRIMARY KEY,
  uid TEXT UNIQUE,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'worker' CHECK (role IN ('admin', 'worker')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. المغاسل
CREATE TABLE IF NOT EXISTS public.laundries (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  address TEXT NOT NULL DEFAULT '',
  phone TEXT,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3b. الفنادق (مع إسناد مغسلة لكل فندق)
CREATE TABLE IF NOT EXISTS public.hotels (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  laundry_id INTEGER REFERENCES public.laundries(id) ON DELETE SET NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. الأصناف (بالعربي والإنجليزي)
CREATE TABLE IF NOT EXISTS public.items (
  id SERIAL PRIMARY KEY,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. أسعار الأصناف لكل مغسلة (NULL = غير مسعّر، وليس 0)
CREATE TABLE IF NOT EXISTS public.laundry_prices (
  id SERIAL PRIMARY KEY,
  laundry_id INTEGER NOT NULL REFERENCES public.laundries(id) ON DELETE CASCADE,
  item_id INTEGER NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
  price NUMERIC(10, 2) CHECK (price IS NULL OR price >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT laundry_prices_laundry_item_unique UNIQUE (laundry_id, item_id)
);

-- 6. دفعات التسليم والاستلام (تبدأ أرقام الدفعات تلقائيًا من 101)
CREATE SEQUENCE IF NOT EXISTS public.batch_number_seq START WITH 101 INCREMENT BY 1;

CREATE TABLE IF NOT EXISTS public.batches (
  id SERIAL PRIMARY KEY,
  batch_number INTEGER NOT NULL UNIQUE DEFAULT nextval('public.batch_number_seq'),
  hotel_id INTEGER REFERENCES public.hotels(id) ON DELETE SET NULL,
  hotel_name TEXT NOT NULL DEFAULT 'فندق فخر ينبع',
  laundry_id INTEGER NOT NULL REFERENCES public.laundries(id) ON DELETE RESTRICT,
  delivery_date TEXT NOT NULL,
  expected_return_date TEXT NOT NULL,
  actual_return_date TEXT,
  rooms_count INTEGER CHECK (rooms_count IS NULL OR rooms_count >= 0),
  worker_name TEXT NOT NULL,
  notes TEXT,
  receive_notes TEXT,
  status TEXT NOT NULL DEFAULT 'in_laundry'
    CHECK (status IN ('in_laundry', 'partially_received', 'fully_received')),
  total_pieces INTEGER NOT NULL DEFAULT 0 CHECK (total_pieces >= 0),
  total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (total_amount >= 0),
  created_by_user_id INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. بنود الدفعة (تحفظ لقطة السعر وقت التسليم فلا تتغير الدفعات القديمة)
CREATE TABLE IF NOT EXISTS public.batch_items (
  id SERIAL PRIMARY KEY,
  batch_id INTEGER NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  item_id INTEGER NOT NULL REFERENCES public.items(id) ON DELETE RESTRICT,
  item_name_ar TEXT NOT NULL,
  item_name_en TEXT NOT NULL,
  unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0),
  delivered_qty INTEGER NOT NULL CHECK (delivered_qty > 0),
  received_qty INTEGER NOT NULL DEFAULT 0 CHECK (received_qty >= 0),
  damaged_qty INTEGER NOT NULL DEFAULT 0 CHECK (damaged_qty >= 0),
  line_total NUMERIC(12, 2) NOT NULL CHECK (line_total >= 0),
  CONSTRAINT batch_items_received_plus_damaged_lte_delivered
    CHECK (received_qty + damaged_qty <= delivered_qty)
);

-- فهارس لتحسين سرعة البحث والتقارير
CREATE INDEX IF NOT EXISTS idx_batches_laundry_date ON public.batches (laundry_id, delivery_date DESC);
CREATE INDEX IF NOT EXISTS idx_batches_status ON public.batches (status);
CREATE INDEX IF NOT EXISTS idx_batch_items_batch_id ON public.batch_items (batch_id);

-- ============================================================================
-- سياسات الصلاحيات على مستوى الصفوف (Row Level Security - Supabase RLS)
-- ملاحظة: لتفعيل RLS على Supabase، تأكد من وجود auth.uid() مرتبط بـ users.uid
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE uid = auth.uid()::text AND is_active = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin_user()
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE uid = auth.uid()::text AND role = 'admin' AND is_active = TRUE
  );
$$;

ALTER TABLE public.hotel_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.laundries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.laundry_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.batch_items ENABLE ROW LEVEL SECURITY;

-- القراءة للمستخدمين النشطين (المدير والعامل)
CREATE POLICY "read_hotel_settings" ON public.hotel_settings FOR SELECT USING (public.is_active_user());
CREATE POLICY "admin_manage_hotel_settings" ON public.hotel_settings FOR ALL USING (public.is_admin_user()) WITH CHECK (public.is_admin_user());

CREATE POLICY "read_own_or_admin_users" ON public.users FOR SELECT USING (uid = auth.uid()::text OR public.is_admin_user());
CREATE POLICY "admin_manage_users" ON public.users FOR ALL USING (public.is_admin_user()) WITH CHECK (public.is_admin_user());

CREATE POLICY "read_laundries" ON public.laundries FOR SELECT USING (public.is_active_user());
CREATE POLICY "admin_manage_laundries" ON public.laundries FOR ALL USING (public.is_admin_user()) WITH CHECK (public.is_admin_user());

CREATE POLICY "read_items" ON public.items FOR SELECT USING (public.is_active_user());
CREATE POLICY "admin_manage_items" ON public.items FOR ALL USING (public.is_admin_user()) WITH CHECK (public.is_admin_user());

CREATE POLICY "read_prices" ON public.laundry_prices FOR SELECT USING (public.is_active_user());
CREATE POLICY "admin_manage_prices" ON public.laundry_prices FOR ALL USING (public.is_admin_user()) WITH CHECK (public.is_admin_user());

-- الدفعات: العامل والمدير يقرؤون ويضيفون دفعة تسليم ويحدّثون الاستلام، والحذف للمدير فقط
CREATE POLICY "read_batches" ON public.batches FOR SELECT USING (public.is_active_user());
CREATE POLICY "insert_batches" ON public.batches FOR INSERT WITH CHECK (public.is_active_user());
CREATE POLICY "update_batches" ON public.batches FOR UPDATE USING (public.is_active_user()) WITH CHECK (public.is_active_user());
CREATE POLICY "admin_delete_batches" ON public.batches FOR DELETE USING (public.is_admin_user());

CREATE POLICY "read_batch_items" ON public.batch_items FOR SELECT USING (public.is_active_user());
CREATE POLICY "insert_batch_items" ON public.batch_items FOR INSERT WITH CHECK (public.is_active_user());
CREATE POLICY "update_batch_items" ON public.batch_items FOR UPDATE USING (public.is_active_user()) WITH CHECK (public.is_active_user());
CREATE POLICY "admin_delete_batch_items" ON public.batch_items FOR DELETE USING (public.is_admin_user());

-- ============================================================================
-- البيانات الأولية (فندق فخر ينبع، المغاسل الثلاث، الأصناف الـ 15، والأسعار)
-- ============================================================================

INSERT INTO public.hotel_settings (hotel_name, city, notes)
SELECT 'فندق فخر ينبع', 'ينبع', 'نظام تسليم واستلام المفارش للمغسلة'
WHERE NOT EXISTS (SELECT 1 FROM public.hotel_settings);

INSERT INTO public.laundries (name, address) VALUES
  ('مغسلة وصايف', 'ينبع - طريق الشاحنات'),
  ('مغسلة الأحلام (محمد النزاوي)', 'ينبع البحر'),
  ('إتقان الرياض', 'الفرع الرئيسي')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.hotels (name, laundry_id, sort_order)
SELECT v.name, l.id, v.sort_order
FROM (VALUES
  ('فخر 1', 'مغسلة وصايف', 1),
  ('فخر 2', 'مغسلة وصايف', 2),
  ('فخر 3', 'مغسلة الأحلام (محمد النزاوي)', 3),
  ('فخر 5', 'مغسلة الأحلام (محمد النزاوي)', 4),
  ('تيم',   'إتقان الرياض', 5)
) AS v(name, laundry_name, sort_order)
LEFT JOIN public.laundries l ON l.name = v.laundry_name
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.items (name_ar, name_en, sort_order) VALUES
  ('مخدة', 'Pillow', 1),
  ('واقي مخدة', 'Waterproof Pillow', 2),
  ('كيس مخدة', 'Pillowslip', 3),
  ('واقي سرير', 'Bed Protector', 4),
  ('كيس لحاف كبير', 'Big Duvet Cover', 5),
  ('كيس لحاف صغير', 'Small Duvet Cover', 6),
  ('شرشف كبير', 'Big Bed Sheet', 7),
  ('شرشف صغير', 'Small Bed Sheet', 8),
  ('منشفة كبيرة', 'Big Towel', 9),
  ('منشفة وسط', 'Mid Towel', 10),
  ('منشفة صغيرة', 'Small Towel', 11),
  ('لحاف', 'Duvet', 12),
  ('بطانية', 'Blanket', 13),
  ('ستارة', 'Curtains', 14),
  ('مفرش سفرة كبير', 'Big Dinner Table', 15)
ON CONFLICT DO NOTHING;

-- ربط الأسعار بالريال السعودي (NULL = غير مسعّر)
WITH price_data(item_en, laundry_name, unit_price) AS (
  VALUES
    ('Pillow',            'مغسلة وصايف',                 1.00::numeric),
    ('Pillow',            'مغسلة الأحلام (محمد النزاوي)', 2.00::numeric),
    ('Pillow',            'إتقان الرياض',                1.50::numeric),

    ('Waterproof Pillow', 'مغسلة وصايف',                 2.00::numeric),
    ('Waterproof Pillow', 'مغسلة الأحلام (محمد النزاوي)', 3.00::numeric),
    ('Waterproof Pillow', 'إتقان الرياض',                2.50::numeric),

    ('Pillowslip',        'مغسلة وصايف',                 0.25::numeric),
    ('Pillowslip',        'مغسلة الأحلام (محمد النزاوي)', 0.50::numeric),
    ('Pillowslip',        'إتقان الرياض',                0.65::numeric),

    ('Bed Protector',     'مغسلة وصايف',                 3.00::numeric),
    ('Bed Protector',     'مغسلة الأحلام (محمد النزاوي)', 3.00::numeric),
    ('Bed Protector',     'إتقان الرياض',                3.00::numeric),

    ('Big Duvet Cover',   'مغسلة وصايف',                 1.50::numeric),
    ('Big Duvet Cover',   'مغسلة الأحلام (محمد النزاوي)', 4.00::numeric),
    ('Big Duvet Cover',   'إتقان الرياض',                3.50::numeric),

    ('Small Duvet Cover', 'مغسلة وصايف',                 1.50::numeric),
    ('Small Duvet Cover', 'مغسلة الأحلام (محمد النزاوي)', 4.00::numeric),
    ('Small Duvet Cover', 'إتقان الرياض',                3.00::numeric),

    ('Big Bed Sheet',     'مغسلة وصايف',                 1.00::numeric),
    ('Big Bed Sheet',     'مغسلة الأحلام (محمد النزاوي)', 2.00::numeric),
    ('Big Bed Sheet',     'إتقان الرياض',                1.90::numeric),

    ('Small Bed Sheet',   'مغسلة وصايف',                 1.00::numeric),
    ('Small Bed Sheet',   'مغسلة الأحلام (محمد النزاوي)', 2.00::numeric),
    ('Small Bed Sheet',   'إتقان الرياض',                1.70::numeric),

    ('Big Towel',         'مغسلة وصايف',                 1.00::numeric),
    ('Big Towel',         'مغسلة الأحلام (محمد النزاوي)', 1.00::numeric),
    ('Big Towel',         'إتقان الرياض',                1.50::numeric),

    ('Mid Towel',         'مغسلة وصايف',                 1.00::numeric),
    ('Mid Towel',         'مغسلة الأحلام (محمد النزاوي)', 1.00::numeric),
    ('Mid Towel',         'إتقان الرياض',                1.20::numeric),

    ('Small Towel',       'مغسلة وصايف',                 0.75::numeric),
    ('Small Towel',       'مغسلة الأحلام (محمد النزاوي)', 0.75::numeric),
    ('Small Towel',       'إتقان الرياض',                1.00::numeric),

    ('Duvet',             'مغسلة وصايف',                 4.00::numeric),
    ('Duvet',             'مغسلة الأحلام (محمد النزاوي)', 4.00::numeric),
    ('Duvet',             'إتقان الرياض',                4.00::numeric),

    ('Blanket',           'مغسلة وصايف',                 6.00::numeric),
    ('Blanket',           'مغسلة الأحلام (محمد النزاوي)', 4.00::numeric),
    ('Blanket',           'إتقان الرياض',                2.00::numeric),

    ('Curtains',          'مغسلة وصايف',                 3.00::numeric),
    ('Curtains',          'مغسلة الأحلام (محمد النزاوي)', 5.00::numeric),
    ('Curtains',          'إتقان الرياض',                NULL::numeric),

    ('Big Dinner Table',  'مغسلة وصايف',                 3.00::numeric),
    ('Big Dinner Table',  'مغسلة الأحلام (محمد النزاوي)', 3.00::numeric),
    ('Big Dinner Table',  'إتقان الرياض',                NULL::numeric)
)
INSERT INTO public.laundry_prices (laundry_id, item_id, price)
SELECT l.id, i.id, pd.unit_price
FROM price_data pd
JOIN public.laundries l ON l.name = pd.laundry_name
JOIN public.items i ON i.name_en = pd.item_en
ON CONFLICT (laundry_id, item_id) DO NOTHING;
