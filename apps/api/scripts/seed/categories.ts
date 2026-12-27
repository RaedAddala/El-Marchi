export interface Names {
  readonly ar: string;
  readonly fr: string;
  readonly en: string;
}

interface Department {
  readonly slug: string;
  readonly names: Names;
  readonly within: Readonly<Record<string, Names>>;
}

export const DEPARTMENTS: readonly Department[] = [
  {
    slug: 'home',
    names: { ar: 'المنزل', fr: 'Maison', en: 'House' },
    within: {
      furniture: { ar: 'الأثاث', fr: 'Meubles', en: 'Furniture' },
      'home-decoration': { ar: 'الديكور', fr: 'Décoration', en: 'Decoration' },
      'kitchen-accessories': { ar: 'أدوات المطبخ', fr: 'Cuisine', en: 'Kitchen' },
    },
  },
  {
    slug: 'women',
    names: { ar: 'النساء', fr: 'Femme', en: 'Women' },
    within: {
      'womens-dresses': { ar: 'الفساتين', fr: 'Robes', en: 'Dresses' },
      tops: { ar: 'القمصان', fr: 'Hauts', en: 'Tops' },
      'womens-shoes': { ar: 'أحذية نسائية', fr: 'Chaussures femme', en: 'Women’s shoes' },
      'womens-bags': { ar: 'الحقائب', fr: 'Sacs', en: 'Bags' },
      'womens-jewellery': { ar: 'المجوهرات', fr: 'Bijoux', en: 'Jewellery' },
      'womens-watches': { ar: 'ساعات نسائية', fr: 'Montres femme', en: 'Women’s watches' },
    },
  },
  {
    slug: 'men',
    names: { ar: 'الرجال', fr: 'Homme', en: 'Men' },
    within: {
      'mens-shirts': { ar: 'قمصان رجالية', fr: 'Chemises', en: 'Shirts' },
      'mens-shoes': { ar: 'أحذية رجالية', fr: 'Chaussures homme', en: 'Men’s shoes' },
      'mens-watches': { ar: 'ساعات رجالية', fr: 'Montres homme', en: 'Men’s watches' },
      sunglasses: { ar: 'النظارات الشمسية', fr: 'Lunettes de soleil', en: 'Sunglasses' },
    },
  },
  {
    slug: 'care',
    names: { ar: 'الجمال', fr: 'Beauté', en: 'Beauty' },
    within: {
      beauty: { ar: 'مستحضرات التجميل', fr: 'Maquillage', en: 'Make-up' },
      fragrances: { ar: 'العطور', fr: 'Parfums', en: 'Fragrances' },
      'skin-care': { ar: 'العناية بالبشرة', fr: 'Soins de la peau', en: 'Skin care' },
    },
  },
  {
    slug: 'electronics',
    names: { ar: 'الإلكترونيات', fr: 'Électronique', en: 'Electronics' },
    within: {
      smartphones: { ar: 'الهواتف الذكية', fr: 'Smartphones', en: 'Smartphones' },
      laptops: { ar: 'الحواسيب المحمولة', fr: 'Ordinateurs portables', en: 'Laptops' },
      tablets: { ar: 'الأجهزة اللوحية', fr: 'Tablettes', en: 'Tablets' },
      'mobile-accessories': { ar: 'ملحقات الهاتف', fr: 'Accessoires', en: 'Phone accessories' },
    },
  },
  {
    slug: 'food',
    names: { ar: 'المؤونة', fr: 'Épicerie', en: 'Pantry' },
    within: { groceries: { ar: 'البقالة', fr: 'Alimentation', en: 'Groceries' } },
  },
  {
    slug: 'outdoors',
    names: { ar: 'الهواء الطلق', fr: 'Plein air', en: 'Outdoors' },
    within: {
      'sports-accessories': { ar: 'الرياضة', fr: 'Sport', en: 'Sports' },
      motorcycle: { ar: 'الدراجات النارية', fr: 'Motos', en: 'Motorcycles' },
      vehicle: { ar: 'السيارات', fr: 'Voitures', en: 'Cars' },
    },
  },
];
