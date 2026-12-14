// The storefronts' own texts, shared by every shop's app (an app adds what
// only it says). Every address starts with its language (/de/products), so
// a second language is a new entry here and in each app's texts, not new
// addresses. Product and category names and descriptions come from the
// API as the catalog stores them (German).

export const LANGUAGES = ['de'] as const;
export type Language = (typeof LANGUAGES)[number];

/** Shown when the browser asks for none of ours. */
export const DEFAULT_LANGUAGE: Language = 'de';

/** Remembers the visitor's language for addresses without one. */
export const LANGUAGE_COOKIE = 'lang';

export const LANGUAGE_NAMES: Record<Language, string> = {
  de: 'Deutsch',
};

export function isLanguage(value: string | undefined): value is Language {
  return (LANGUAGES as readonly string[]).includes(value ?? '');
}

/**
 * The language an Accept-Language header prefers among ours ("fr-CH,
 * fr;q=0.9, en;q=0.8" → fr); null when it names none of them.
 */
export function preferredLanguage(header: string | null): Language | null {
  const wanted = (header ?? '')
    .split(',')
    .map((part, index) => {
      const [tag = '', ...options] = part.trim().split(';');
      const q = options
        .map((option) => /^\s*q=([\d.]+)\s*$/.exec(option)?.[1])
        .find((value) => value !== undefined);
      const weight = q === undefined ? 1 : Number(q);
      return {
        language: tag.trim().toLowerCase().split('-')[0],
        weight: Number.isFinite(weight) ? weight : 0,
        index,
      };
    })
    .filter((entry) => entry.weight > 0)
    .toSorted((a, b) => b.weight - a.weight || a.index - b.index);
  for (const { language } of wanted) {
    if (isLanguage(language)) return language;
  }
  return null;
}

const de = {
  search: 'Produkte suchen',
  searchButton: 'Suchen',
  categories: 'Kategorien',
  allProducts: 'Alle Produkte',
  products: 'Produkte',
  start: 'Start',
  breadcrumbs: 'Pfad',
  language: 'Sprache',
  pricesNote: (includeVat: boolean) =>
    `Alle Preise in CHF, ${includeVat ? 'inkl. MwSt.' : 'exkl. MwSt.'}`,
  vat: (included: boolean): string =>
    included ? 'inkl. MwSt.' : 'exkl. MwSt.',
  priceOnRequest: 'Preis auf Anfrage',
  inStock: 'An Lager',
  onlyInStock: 'Nur an Lager',
  outOfStock: 'Nicht an Lager',
  productCount: (count: number) =>
    count === 1 ? '1 Produkt' : `${count} Produkte`,
  allNProducts: (count: number) => `Alle ${count} Produkte`,
  sortBy: 'Sortieren',
  sortName: 'Name',
  sortNewest: 'Neueste zuerst',
  sortPriceAsc: 'Preis aufsteigend',
  sortPriceDesc: 'Preis absteigend',
  pages: 'Seiten',
  previous: 'Zurück',
  next: 'Weiter',
  pageOf: (page: number, pages: number) => `Seite ${page} von ${pages}`,
  noProductsInShop: 'Dieser Shop hat noch keine Produkte.',
  noProductsInCategory: 'In dieser Kategorie gibt es noch keine Produkte.',
  noResults: 'Keine Produkte gefunden.',
  searchTitle: 'Suche',
  searchFor: (query: string) => `Suche nach «${query}»`,
  enterSearch: 'Geben Sie oben einen Suchbegriff ein.',
  notFoundTitle: 'Seite nicht gefunden',
  notFoundText: 'Diese Seite gibt es nicht (mehr).',
  toStart: 'Zur Startseite',
  noShopTitle: 'Kein Shop unter dieser Adresse',
  noShopText: 'Bitte prüfen Sie die Adresse.',
  sku: 'Artikelnummer',
  manufacturer: 'Hersteller',
  mpn: 'Herstellernummer',
  ean: 'EAN',
  minQuantity: 'Mindestbestellmenge',
  quantityStep: 'Bestellbar in Schritten von',
  description: 'Beschreibung',
  moreFrom: (maker: string) => `Mehr von ${maker}`,
  seeAll: 'Alle ansehen',
  allIn: 'Alle',
  moreCategories: 'Weitere Kategorien',
  details: 'Produktdetails',
  shop: 'Shop',
  contact: 'Kontakt',
  menu: 'Menü',
  showImage: (number: number) => `Bild ${number} zeigen`,
  cart: 'Warenkorb',
  addToCart: 'In den Warenkorb',
  addedToCart: 'Im Warenkorb',
  toCart: 'Zum Warenkorb',
  cartEmpty: 'Ihr Warenkorb ist leer.',
  cartLoading: 'Warenkorb wird geladen …',
  cartError: 'Der Warenkorb konnte nicht geladen werden.',
  retry: 'Nochmals versuchen',
  continueShopping: 'Weiter einkaufen',
  quantity: 'Menge',
  decrease: 'Weniger',
  increase: 'Mehr',
  remove: 'Entfernen',
  subtotal: 'Zwischensumme',
  shipping: 'Versand',
  shippingFree: 'Kostenlos',
  total: 'Total',
  /** `{amount}` is replaced by what is still missing. */
  freeShippingMissing: 'Noch {amount} bis zum kostenlosen Versand',
  freeShippingReached: 'Ihre Bestellung wird kostenlos versendet.',
  /** `{skus}` is replaced by the article numbers. */
  cartRemoved: 'Nicht mehr erhältlich und entfernt: {skus}',
  cartProblems:
    'Bitte entfernen Sie die Produkte, die nicht bestellt werden können.',
};

export type Texts = typeof de;

const TEXTS: Record<Language, Texts> = { de };

/** A language's texts; the default language's for anything else. */
export function texts(language: string): Texts {
  return TEXTS[isLanguage(language) ? language : DEFAULT_LANGUAGE];
}
