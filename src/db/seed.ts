import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  hotelSettings,
  hotels,
  items,
  laundries,
  laundryPrices,
  restaurantMenuItems,
  users,
} from './schema.ts';

export const OWNER_ADMIN_EMAIL = 'fakheryanbu@gmail.com';

const INITIAL_LAUNDRIES = [
  {
    key: 'wasayef',
    name: 'مغسلة وصايف',
    address: 'ينبع - طريق الشاحنات',
    phone: null as string | null,
  },
  {
    key: 'alahlam',
    name: 'مغسلة الأحلام (محمد النزاوي)',
    address: 'ينبع البحر',
    phone: null as string | null,
  },
  {
    key: 'itqan',
    name: 'إتقان الرياض',
    address: 'الفرع الرئيسي',
    phone: null as string | null,
  },
] as const;

const INITIAL_HOTELS: Array<{
  name: string;
  phone: string | null;
  defaultLaundryKey: 'wasayef' | 'alahlam' | 'itqan';
  sortOrder: number;
}> = [
  { name: 'فخر 1', phone: '0531114507', defaultLaundryKey: 'wasayef', sortOrder: 1 },
  { name: 'فخر 2', phone: null, defaultLaundryKey: 'wasayef', sortOrder: 2 },
  { name: 'فخر 3', phone: '053114580', defaultLaundryKey: 'alahlam', sortOrder: 3 },
  { name: 'فخر 5', phone: '0538880395', defaultLaundryKey: 'alahlam', sortOrder: 4 },
  { name: 'تيم', phone: '0599410597', defaultLaundryKey: 'itqan', sortOrder: 5 },
];

const INITIAL_ITEMS: Array<{
  nameAr: string;
  nameEn: string;
  sortOrder: number;
  prices: { wasayef: string | null; alahlam: string | null; itqan: string | null };
}> = [
  { nameAr: 'مخدة', nameEn: 'Pillow', sortOrder: 1, prices: { wasayef: '1.00', alahlam: '2.00', itqan: '1.50' } },
  { nameAr: 'واقي مخدة', nameEn: 'Waterproof Pillow', sortOrder: 2, prices: { wasayef: '2.00', alahlam: '3.00', itqan: '2.50' } },
  { nameAr: 'كيس مخدة', nameEn: 'Pillowslip', sortOrder: 3, prices: { wasayef: '0.25', alahlam: '0.50', itqan: '0.65' } },
  { nameAr: 'واقي سرير', nameEn: 'Bed Protector', sortOrder: 4, prices: { wasayef: '3.00', alahlam: '3.00', itqan: '3.00' } },
  { nameAr: 'كيس لحاف كبير', nameEn: 'Big Duvet Cover', sortOrder: 5, prices: { wasayef: '1.50', alahlam: '4.00', itqan: '3.50' } },
  { nameAr: 'كيس لحاف صغير', nameEn: 'Small Duvet Cover', sortOrder: 6, prices: { wasayef: '1.50', alahlam: '4.00', itqan: '3.00' } },
  { nameAr: 'شرشف كبير', nameEn: 'Big Bed Sheet', sortOrder: 7, prices: { wasayef: '1.00', alahlam: '2.00', itqan: '1.90' } },
  { nameAr: 'شرشف صغير', nameEn: 'Small Bed Sheet', sortOrder: 8, prices: { wasayef: '1.00', alahlam: '2.00', itqan: '1.70' } },
  { nameAr: 'منشفة كبيرة', nameEn: 'Big Towel', sortOrder: 9, prices: { wasayef: '1.00', alahlam: '1.00', itqan: '1.50' } },
  { nameAr: 'منشفة وسط', nameEn: 'Mid Towel', sortOrder: 10, prices: { wasayef: '1.00', alahlam: '1.00', itqan: '1.20' } },
  { nameAr: 'منشفة صغيرة', nameEn: 'Small Towel', sortOrder: 11, prices: { wasayef: '0.75', alahlam: '0.75', itqan: '1.00' } },
  { nameAr: 'لحاف', nameEn: 'Duvet', sortOrder: 12, prices: { wasayef: '4.00', alahlam: '4.00', itqan: '4.00' } },
  { nameAr: 'بطانية', nameEn: 'Blanket', sortOrder: 13, prices: { wasayef: '6.00', alahlam: '4.00', itqan: '2.00' } },
  { nameAr: 'ستارة', nameEn: 'Curtains', sortOrder: 14, prices: { wasayef: '3.00', alahlam: '5.00', itqan: null } },
  { nameAr: 'مفرش سفرة كبير', nameEn: 'Big Dinner Table', sortOrder: 15, prices: { wasayef: '3.00', alahlam: '3.00', itqan: null } },
];

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

async function runSeed(): Promise<void> {
  const [{ value: settingsCount }] = await db.select({ value: count() }).from(hotelSettings);
  if (settingsCount === 0) {
    await db.insert(hotelSettings).values({
      hotelName: 'فندق فخر ينبع',
      city: 'ينبع',
      phone: null,
      notes: 'نظام تسليم واستلام المفارش للمغسلة',
    });
  }

  const existingOwner = await db
    .select()
    .from(users)
    .where(eq(users.email, OWNER_ADMIN_EMAIL))
    .limit(1);
  if (existingOwner.length === 0) {
    await db
      .insert(users)
      .values({
        email: OWNER_ADMIN_EMAIL,
        name: 'مدير فندق فخر ينبع',
        role: 'admin',
        status: 'approved',
        isActive: true,
        approvedAt: new Date(),
      })
      .onConflictDoNothing();
  } else {
    const owner = existingOwner[0];
    if (owner.role !== 'admin' || owner.status !== 'approved' || !owner.isActive) {
      await db
        .update(users)
        .set({ role: 'admin', status: 'approved', isActive: true })
        .where(eq(users.id, owner.id));
    }
  }

  const laundryIdByKey: Record<string, number> = {};
  const existingLaundries = await db.select().from(laundries);
  for (const l of INITIAL_LAUNDRIES) {
    const found = existingLaundries.find((row) => row.name === l.name);
    if (found) {
      laundryIdByKey[l.key] = found.id;
    } else if (existingLaundries.length === 0) {
      const [inserted] = await db
        .insert(laundries)
        .values({
          name: l.name,
          address: l.address,
          phone: l.phone,
          isActive: true,
        })
        .onConflictDoNothing()
        .returning();
      if (inserted) laundryIdByKey[l.key] = inserted.id;
    }
  }

  const [{ value: itemCount }] = await db.select({ value: count() }).from(items);
  if (itemCount === 0) {
    for (const it of INITIAL_ITEMS) {
      const [insertedItem] = await db
        .insert(items)
        .values({
          nameAr: it.nameAr,
          nameEn: it.nameEn,
          sortOrder: it.sortOrder,
          isActive: true,
        })
        .returning();

      if (!insertedItem) continue;

      const priceRows = (['wasayef', 'alahlam', 'itqan'] as const)
        .filter((key) => laundryIdByKey[key] !== undefined)
        .map((key) => ({
          laundryId: laundryIdByKey[key],
          itemId: insertedItem.id,
          price: it.prices[key],
        }));

      if (priceRows.length > 0) {
        await db.insert(laundryPrices).values(priceRows).onConflictDoNothing();
      }
    }
  }

  // Seed the 5 hotels (فخر 1، فخر 2، فخر 3، فخر 5، تيم) if hotels table is empty
  const [{ value: hotelCount }] = await db.select({ value: count() }).from(hotels);
  if (hotelCount === 0) {
    const fallbackLaundry = existingLaundries[0]?.id ?? laundryIdByKey['wasayef'] ?? null;
    for (const h of INITIAL_HOTELS) {
      await db
        .insert(hotels)
        .values({
          name: h.name,
          phone: h.phone,
          laundryId: laundryIdByKey[h.defaultLaundryKey] ?? fallbackLaundry,
          sortOrder: h.sortOrder,
          isActive: true,
        })
        .onConflictDoNothing();
    }
  }

  // Seed initial Guest Menu dishes ONLY if menu table is empty (available stock comes from photographed invoices)
  const [{ value: restMenuCount }] = await db
    .select({ value: count() })
    .from(restaurantMenuItems);

  if (restMenuCount === 0) {
    const starterDishes: Array<{
      nameAr: string;
      nameEn: string;
      descriptionAr: string;
      descriptionEn: string;
      category: string;
      price: string;
      imageUrl: string | null;
      sortOrder: number;
      ingredients: Array<{ key: string; qty: string }>;
    }> = [
      // ── الإفطار ──
      {
        nameAr: 'فول مدمس',
        nameEn: 'Foul Medames',
        descriptionAr: 'فول مدمس ساخن بزيت الزيتون والبهارات مع خبز طازج',
        descriptionEn: 'Slow-cooked fava beans with olive oil, spices and warm bread',
        category: 'breakfast',
        price: '13.00',
        imageUrl: '/assets/restaurant/vec_foul_medames.svg',
        sortOrder: 1,
        ingredients: [{ key: 'foul', qty: '1.000' }],
      },
      {
        nameAr: 'بيض شكشوكة',
        nameEn: 'Shakshuka Eggs',
        descriptionAr: 'بيض شكشوكة طازج بصلصة الطماطم والبهارات',
        descriptionEn: 'Fresh eggs poached in spiced tomato sauce',
        category: 'breakfast',
        price: '13.00',
        imageUrl: '/assets/restaurant/vec_shakshuka.svg',
        sortOrder: 2,
        ingredients: [
          { key: 'eggs', qty: '2.000' },
          { key: 'veggies', qty: '0.150' },
        ],
      },
      {
        nameAr: 'ساندوش بيض مع خبز التوست',
        nameEn: 'Egg Toast Sandwich',
        descriptionAr: 'ساندوش بيض طازج محضّر بخبز التوست المحمّص',
        descriptionEn: 'Fresh egg sandwich served on toasted bread',
        category: 'breakfast',
        price: '12.00',
        imageUrl: '/assets/restaurant/vec_egg_toast.svg',
        sortOrder: 3,
        ingredients: [
          { key: 'eggs', qty: '2.000' },
          { key: 'toast', qty: '2.000' },
        ],
      },
      {
        nameAr: 'ساندوش صامولي بيض',
        nameEn: 'Egg Samoli Sandwich',
        descriptionAr: 'ساندوش خبز صامولي طازج محشو بالبيض',
        descriptionEn: 'Fresh samoli bread roll filled with eggs',
        category: 'breakfast',
        price: '7.00',
        imageUrl: '/assets/restaurant/vec_samoli_egg.svg',
        sortOrder: 4,
        ingredients: [
          { key: 'eggs', qty: '1.000' },
          { key: 'samoli', qty: '1.000' },
        ],
      },
      {
        nameAr: 'ساندوش صامولي جبنة',
        nameEn: 'Cheese Samoli Sandwich',
        descriptionAr: 'ساندوش خبز صامولي طازج بالجبنة',
        descriptionEn: 'Fresh samoli bread roll with cheese',
        category: 'breakfast',
        price: '5.00',
        imageUrl: '/assets/restaurant/vec_samoli_cheese.svg',
        sortOrder: 5,
        ingredients: [
          { key: 'cheese', qty: '1.000' },
          { key: 'samoli', qty: '1.000' },
        ],
      },

      // ── وجبات الفطور ──
      {
        nameAr: 'فطور سعودي',
        nameEn: 'Saudi Breakfast',
        descriptionAr: 'طبق بيض أومليت مع الخضار والأجبان وكوب شاي',
        descriptionEn: 'Omelette plate with vegetables, cheeses and a cup of tea',
        category: 'breakfast_meals',
        price: '20.00',
        imageUrl: '/assets/restaurant/vec_saudi_breakfast.svg',
        sortOrder: 6,
        ingredients: [
          { key: 'eggs', qty: '2.000' },
          { key: 'veggies', qty: '0.150' },
          { key: 'cheese', qty: '1.000' },
          { key: 'tea', qty: '1.000' },
        ],
      },
      {
        nameAr: 'فطور شرقي',
        nameEn: 'Oriental Breakfast',
        descriptionAr: 'بيض أومليت، فول، جبنة، عسل، 2 شاي',
        descriptionEn: 'Omelette, foul medames, cheese, honey, 2 teas',
        category: 'breakfast_meals',
        price: '35.00',
        imageUrl: '/assets/restaurant/vec_oriental_breakfast.svg',
        sortOrder: 7,
        ingredients: [
          { key: 'eggs', qty: '2.000' },
          { key: 'foul', qty: '1.000' },
          { key: 'cheese', qty: '1.000' },
          { key: 'honey', qty: '1.000' },
          { key: 'tea', qty: '2.000' },
        ],
      },
      {
        nameAr: 'فطور ملكي',
        nameEn: 'Royal Breakfast',
        descriptionAr: 'بيض أومليت، فول، شكشوكة، عسل، 3 شاي',
        descriptionEn: 'Omelette, foul medames, shakshuka, honey, 3 teas',
        category: 'breakfast_meals',
        price: '50.00',
        imageUrl: '/assets/restaurant/vec_royal_breakfast.svg',
        sortOrder: 8,
        ingredients: [
          { key: 'eggs', qty: '4.000' },
          { key: 'foul', qty: '1.000' },
          { key: 'veggies', qty: '0.200' },
          { key: 'honey', qty: '1.000' },
          { key: 'tea', qty: '3.000' },
        ],
      },

      // ── المشروبات ──
      {
        nameAr: 'دلة قهوة عربي مع تمر',
        nameEn: 'Arabic Coffee Dallah & Dates',
        descriptionAr: 'دلة قهوة عربية أصيلة بالهيل تُقدّم مع التمر',
        descriptionEn: 'Traditional Arabic coffee dallah served with dates',
        category: 'drinks',
        price: '25.00',
        imageUrl: '/assets/restaurant/vec_arabic_coffee.svg',
        sortOrder: 9,
        ingredients: [
          { key: 'arabic_coffee', qty: '40.000' },
          { key: 'dates', qty: '0.150' },
        ],
      },
      {
        nameAr: 'قهوة تركي',
        nameEn: 'Turkish Coffee',
        descriptionAr: 'فنجان قهوة تركية محضّرة طازجة',
        descriptionEn: 'Freshly brewed traditional Turkish coffee',
        category: 'drinks',
        price: '10.00',
        imageUrl: '/assets/restaurant/vec_turkish_coffee.svg',
        sortOrder: 10,
        ingredients: [{ key: 'turkish_coffee', qty: '12.000' }],
      },
      {
        nameAr: 'قهوة أمريكي',
        nameEn: 'Americano Coffee',
        descriptionAr: 'كوب قهوة أمريكي طازج',
        descriptionEn: 'Freshly brewed Americano black coffee',
        category: 'drinks',
        price: '8.00',
        imageUrl: '/assets/restaurant/vec_americano.svg',
        sortOrder: 11,
        ingredients: [{ key: 'espresso', qty: '14.000' }],
      },
      {
        nameAr: 'كابتشينو',
        nameEn: 'Cappuccino',
        descriptionAr: 'كابتشينو كريمي برغوة الحليب الطازج',
        descriptionEn: 'Creamy espresso cappuccino with steamed milk foam',
        category: 'drinks',
        price: '10.00',
        imageUrl: '/assets/restaurant/vec_cappuccino.svg',
        sortOrder: 12,
        ingredients: [
          { key: 'espresso', qty: '14.000' },
          { key: 'milk', qty: '0.180' },
        ],
      },
      {
        nameAr: 'شاي',
        nameEn: 'Tea',
        descriptionAr: 'كوب شاي ساخن',
        descriptionEn: 'Hot classic tea',
        category: 'drinks',
        price: '3.00',
        imageUrl: '/assets/restaurant/vec_tea.svg',
        sortOrder: 13,
        ingredients: [{ key: 'tea', qty: '1.000' }],
      },
      {
        nameAr: 'شاي بالحليب',
        nameEn: 'Milk Tea',
        descriptionAr: 'كوب شاي ساخن بالحليب',
        descriptionEn: 'Hot tea brewed with milk',
        category: 'drinks',
        price: '4.00',
        imageUrl: '/assets/restaurant/vec_milk_tea.svg',
        sortOrder: 14,
        ingredients: [
          { key: 'tea', qty: '1.000' },
          { key: 'milk', qty: '0.120' },
        ],
      },
    ];

    for (const d of starterDishes) {
      await db
        .insert(restaurantMenuItems)
        .values({
          nameAr: d.nameAr,
          nameEn: d.nameEn,
          descriptionAr: d.descriptionAr,
          descriptionEn: d.descriptionEn,
          category: d.category,
          price: d.price,
          imageUrl: d.imageUrl,
          isAvailable: true,
          sortOrder: d.sortOrder,
        })
        .onConflictDoNothing();
    }
  }
}
