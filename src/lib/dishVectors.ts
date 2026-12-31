import type { AppLang } from './i18n';
import type { RestaurantCategory } from '../types';

export interface DishVectorOption {
  id: string;
  url: string;
  category: RestaurantCategory;
  labelAr: string;
  labelEn: string;
  labelHi: string;
}

export const DISH_VECTOR_OPTIONS: DishVectorOption[] = [
  {
    id: 'foul_medames',
    url: '/assets/restaurant/vec_foul_medames.svg',
    category: 'breakfast',
    labelAr: 'فول مدمس',
    labelEn: 'Foul Medames',
    labelHi: 'फूल मेदामेस',
  },
  {
    id: 'shakshuka',
    url: '/assets/restaurant/vec_shakshuka.svg',
    category: 'breakfast',
    labelAr: 'بيض شكشوكة',
    labelEn: 'Shakshuka Eggs',
    labelHi: 'शकशूका अंडे',
  },
  {
    id: 'egg_toast',
    url: '/assets/restaurant/vec_egg_toast.svg',
    category: 'breakfast',
    labelAr: 'ساندوش توست بيض',
    labelEn: 'Egg Toast',
    labelHi: 'एग टोस्ट सैंडविच',
  },
  {
    id: 'samoli_egg',
    url: '/assets/restaurant/vec_samoli_egg.svg',
    category: 'breakfast',
    labelAr: 'صامولي بيض',
    labelEn: 'Egg Samoli',
    labelHi: 'अंडा समोली',
  },
  {
    id: 'samoli_cheese',
    url: '/assets/restaurant/vec_samoli_cheese.svg',
    category: 'breakfast',
    labelAr: 'صامولي جبنة',
    labelEn: 'Cheese Samoli',
    labelHi: 'चीज़ समोली',
  },
  {
    id: 'saudi_breakfast',
    url: '/assets/restaurant/vec_saudi_breakfast.svg',
    category: 'breakfast_meals',
    labelAr: 'فطور سعودي',
    labelEn: 'Saudi Breakfast',
    labelHi: 'सऊदी नाश्ता',
  },
  {
    id: 'oriental_breakfast',
    url: '/assets/restaurant/vec_oriental_breakfast.svg',
    category: 'breakfast_meals',
    labelAr: 'فطور شرقي',
    labelEn: 'Oriental Breakfast',
    labelHi: 'ओरिएंटल नाश्ता',
  },
  {
    id: 'royal_breakfast',
    url: '/assets/restaurant/vec_royal_breakfast.svg',
    category: 'breakfast_meals',
    labelAr: 'فطور ملكي',
    labelEn: 'Royal Breakfast',
    labelHi: 'रॉयल नाश्ता',
  },
  {
    id: 'arabic_coffee',
    url: '/assets/restaurant/vec_arabic_coffee.svg',
    category: 'drinks',
    labelAr: 'قهوة سعودي مع تمر',
    labelEn: 'Saudi Coffee & Dates',
    labelHi: 'सऊदी कॉफ़ी और खजूर',
  },
  {
    id: 'turkish_coffee',
    url: '/assets/restaurant/vec_turkish_coffee.svg',
    category: 'drinks',
    labelAr: 'قهوة تركي',
    labelEn: 'Turkish Coffee',
    labelHi: 'तुर्की कॉफ़ी',
  },
  {
    id: 'americano',
    url: '/assets/restaurant/vec_americano.svg',
    category: 'drinks',
    labelAr: 'قهوة أمريكي',
    labelEn: 'Americano',
    labelHi: 'अमेरिकानो',
  },
  {
    id: 'cappuccino',
    url: '/assets/restaurant/vec_cappuccino.svg',
    category: 'drinks',
    labelAr: 'كابتشينو',
    labelEn: 'Cappuccino',
    labelHi: 'कैपुचिनो',
  },
  {
    id: 'tea',
    url: '/assets/restaurant/vec_tea.svg',
    category: 'drinks',
    labelAr: 'شاي',
    labelEn: 'Tea',
    labelHi: 'चाय',
  },
  {
    id: 'milk_tea',
    url: '/assets/restaurant/vec_milk_tea.svg',
    category: 'drinks',
    labelAr: 'شاي بالحليب',
    labelEn: 'Milk Tea',
    labelHi: 'दूध वाली चाय',
  },
  {
    id: 'juice',
    url: '/assets/restaurant/vec_juice.svg',
    category: 'drinks',
    labelAr: 'عصير طازج',
    labelEn: 'Fresh Juice',
    labelHi: 'ताज़ा जूस',
  },
  {
    id: 'salad',
    url: '/assets/restaurant/vec_salad.svg',
    category: 'appetizers',
    labelAr: 'سلطة ومقبلات',
    labelEn: 'Salad & Appetizers',
    labelHi: 'सलाद और स्टार्टर',
  },
  {
    id: 'main_dish',
    url: '/assets/restaurant/vec_main_dish.svg',
    category: 'main',
    labelAr: 'طبق رئيسي',
    labelEn: 'Main Dish',
    labelHi: 'मुख्य व्यंजन',
  },
  {
    id: 'dessert',
    url: '/assets/restaurant/vec_dessert.svg',
    category: 'desserts',
    labelAr: 'حلويات',
    labelEn: 'Dessert',
    labelHi: 'मिठाई',
  },
];

export function localizeVectorLabel(opt: DishVectorOption, lang: AppLang): string {
  if (lang === 'en') return opt.labelEn;
  if (lang === 'hi') return opt.labelHi;
  return opt.labelAr;
}

export function isDishVectorUrl(url: string | null | undefined): boolean {
  return typeof url === 'string' && /^\/assets\/restaurant\/vec_[a-z0-9_]+\.svg$/.test(url.trim());
}

/**
 * Picks the most appropriate vector illustration URL for any dish by matching its Arabic/English name or category.
 */
export function getDefaultVectorForDish(
  nameAr?: string | null,
  nameEn?: string | null,
  category?: RestaurantCategory | string | null,
): string {
  const text = `${nameAr ?? ''} ${nameEn ?? ''}`.toLowerCase();

  if (text.includes('فول') || text.includes('foul') || text.includes('fava')) {
    return '/assets/restaurant/vec_foul_medames.svg';
  }
  if (text.includes('شكشوك') || text.includes('shakshuka')) {
    return '/assets/restaurant/vec_shakshuka.svg';
  }
  if (text.includes('توست') || text.includes('toast')) {
    return '/assets/restaurant/vec_egg_toast.svg';
  }
  if (text.includes('صامولي') || text.includes('samoli')) {
    if (text.includes('جبن') || text.includes('cheese')) {
      return '/assets/restaurant/vec_samoli_cheese.svg';
    }
    return '/assets/restaurant/vec_samoli_egg.svg';
  }
  if (text.includes('ملكي') || text.includes('royal')) {
    return '/assets/restaurant/vec_royal_breakfast.svg';
  }
  if (text.includes('شرقي') || text.includes('oriental')) {
    return '/assets/restaurant/vec_oriental_breakfast.svg';
  }
  if (
    text.includes('دلة') ||
    text.includes('عربي') ||
    text.includes('dallah') ||
    text.includes('arabic coffee') ||
    ((text.includes('قهوة') || text.includes('قهوه') || text.includes('coffee')) &&
      (text.includes('سعود') || text.includes('saudi')))
  ) {
    return '/assets/restaurant/vec_arabic_coffee.svg';
  }
  if (text.includes('سعودي') || text.includes('saudi')) {
    return '/assets/restaurant/vec_saudi_breakfast.svg';
  }
  if (text.includes('تركي') || text.includes('turkish')) {
    return '/assets/restaurant/vec_turkish_coffee.svg';
  }
  if (text.includes('كابتشينو') || text.includes('لاتيه') || text.includes('cappuccino') || text.includes('latte')) {
    return '/assets/restaurant/vec_cappuccino.svg';
  }
  if (text.includes('أمريكي') || text.includes('امريكي') || text.includes('americano') || text.includes('espresso')) {
    return '/assets/restaurant/vec_americano.svg';
  }
  if ((text.includes('شاي') || text.includes('tea')) && (text.includes('حليب') || text.includes('كرك') || text.includes('milk') || text.includes('karak'))) {
    return '/assets/restaurant/vec_milk_tea.svg';
  }
  if (text.includes('شاي') || text.includes('tea')) {
    return '/assets/restaurant/vec_tea.svg';
  }
  if (text.includes('عصير') || text.includes('juice')) {
    return '/assets/restaurant/vec_juice.svg';
  }
  if (text.includes('سلط') || text.includes('salad') || text.includes('حمص')) {
    return '/assets/restaurant/vec_salad.svg';
  }
  if (text.includes('حلى') || text.includes('كناف') || text.includes('حلويات') || text.includes('dessert') || text.includes('cake')) {
    return '/assets/restaurant/vec_dessert.svg';
  }

  switch (category) {
    case 'breakfast_meals':
      return '/assets/restaurant/vec_saudi_breakfast.svg';
    case 'drinks':
      return '/assets/restaurant/vec_americano.svg';
    case 'appetizers':
      return '/assets/restaurant/vec_salad.svg';
    case 'main':
      return '/assets/restaurant/vec_main_dish.svg';
    case 'desserts':
      return '/assets/restaurant/vec_dessert.svg';
    case 'breakfast':
    default:
      return '/assets/restaurant/vec_egg_toast.svg';
  }
}
