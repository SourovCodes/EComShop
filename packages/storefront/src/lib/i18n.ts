// The storefronts' own texts in their four languages, shared by every
// shop's app (an app adds what only it says). Product and category
// names and descriptions come from the API, in the page's language where
// the catalog has a translation (see lib/api.ts).

import {
  CATALOG_LANGUAGE,
  STOREFRONT_LANGUAGES,
  type StorefrontLanguage,
} from '@ecomshop/shared/constants';

/** The same list the API takes as ?lang=. */
export const LANGUAGES = STOREFRONT_LANGUAGES;
export type Language = StorefrontLanguage;

/**
 * Shown when the browser asks for none of ours: the catalog's own, so
 * nothing on the page needs a translation.
 */
export const DEFAULT_LANGUAGE: Language = CATALOG_LANGUAGE;

/** Remembers the visitor's language for addresses without one. */
export const LANGUAGE_COOKIE = 'lang';

export const LANGUAGE_NAMES: Record<Language, string> = {
  de: 'Deutsch',
  fr: 'Français',
  it: 'Italiano',
  en: 'English',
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
  moreFrom: (brand: string) => `Mehr von ${brand}`,
  seeAll: 'Alle ansehen',
  allIn: 'Alle',
  moreCategories: 'Weitere Kategorien',
  details: 'Produktdetails',
  shop: 'Shop',
  brands: 'Marken',
  noBrands: 'Noch keine Marken.',
  noProductsOfBrand: 'Von dieser Marke gibt es noch keine Produkte.',
  contact: 'Kontakt',
  menu: 'Menü',
  showImage: (number: number) => `Bild ${number} zeigen`,
};

export type Texts = typeof de;

const fr: Texts = {
  search: 'Rechercher des produits',
  searchButton: 'Rechercher',
  categories: 'Catégories',
  allProducts: 'Tous les produits',
  products: 'Produits',
  start: 'Accueil',
  breadcrumbs: 'Chemin',
  language: 'Langue',
  pricesNote: (includeVat) =>
    `Tous les prix en CHF, ${includeVat ? 'TVA incl.' : 'hors TVA'}`,
  vat: (included) => (included ? 'TVA incl.' : 'hors TVA'),
  priceOnRequest: 'Prix sur demande',
  inStock: 'En stock',
  onlyInStock: 'En stock uniquement',
  outOfStock: 'Pas en stock',
  productCount: (count) => (count === 1 ? '1 produit' : `${count} produits`),
  allNProducts: (count) => `Les ${count} produits`,
  sortBy: 'Trier',
  sortName: 'Nom',
  sortPriceAsc: 'Prix croissant',
  sortPriceDesc: 'Prix décroissant',
  pages: 'Pages',
  previous: 'Précédent',
  next: 'Suivant',
  pageOf: (page, pages) => `Page ${page} sur ${pages}`,
  noProductsInShop: 'Cette boutique n’a pas encore de produits.',
  noProductsInCategory: 'Cette catégorie n’a pas encore de produits.',
  noResults: 'Aucun produit trouvé.',
  searchTitle: 'Recherche',
  searchFor: (query) => `Recherche de «${query}»`,
  enterSearch: 'Saisissez un terme de recherche ci-dessus.',
  notFoundTitle: 'Page introuvable',
  notFoundText: 'Cette page n’existe pas (ou plus).',
  toStart: 'Vers l’accueil',
  noShopTitle: 'Aucune boutique à cette adresse',
  noShopText: 'Veuillez vérifier l’adresse.',
  sku: 'Numéro d’article',
  manufacturer: 'Fabricant',
  mpn: 'Référence fabricant',
  ean: 'EAN',
  minQuantity: 'Quantité minimale',
  quantityStep: 'Commandable par paliers de',
  description: 'Description',
  moreFrom: (brand) => `Plus de ${brand}`,
  seeAll: 'Tout voir',
  allIn: 'Tous',
  moreCategories: 'Autres catégories',
  details: 'Détails du produit',
  shop: 'Boutique',
  brands: 'Marques',
  noBrands: 'Pas encore de marques.',
  noProductsOfBrand: 'Cette marque n’a pas encore de produits.',
  contact: 'Contact',
  menu: 'Menu',
  showImage: (number) => `Afficher l’image ${number}`,
};

const it: Texts = {
  search: 'Cerca prodotti',
  searchButton: 'Cerca',
  categories: 'Categorie',
  allProducts: 'Tutti i prodotti',
  products: 'Prodotti',
  start: 'Home',
  breadcrumbs: 'Percorso',
  language: 'Lingua',
  pricesNote: (includeVat) =>
    `Tutti i prezzi in CHF, ${includeVat ? 'IVA incl.' : 'IVA escl.'}`,
  vat: (included) => (included ? 'IVA incl.' : 'IVA escl.'),
  priceOnRequest: 'Prezzo su richiesta',
  inStock: 'Disponibile',
  onlyInStock: 'Solo disponibili',
  outOfStock: 'Non disponibile',
  productCount: (count) => (count === 1 ? '1 prodotto' : `${count} prodotti`),
  allNProducts: (count) => `Tutti i ${count} prodotti`,
  sortBy: 'Ordina',
  sortName: 'Nome',
  sortPriceAsc: 'Prezzo crescente',
  sortPriceDesc: 'Prezzo decrescente',
  pages: 'Pagine',
  previous: 'Indietro',
  next: 'Avanti',
  pageOf: (page, pages) => `Pagina ${page} di ${pages}`,
  noProductsInShop: 'Questo negozio non ha ancora prodotti.',
  noProductsInCategory: 'Questa categoria non ha ancora prodotti.',
  noResults: 'Nessun prodotto trovato.',
  searchTitle: 'Ricerca',
  searchFor: (query) => `Ricerca di «${query}»`,
  enterSearch: 'Inserisca un termine di ricerca qui sopra.',
  notFoundTitle: 'Pagina non trovata',
  notFoundText: 'Questa pagina non esiste (più).',
  toStart: 'Alla pagina iniziale',
  noShopTitle: 'Nessun negozio a questo indirizzo',
  noShopText: 'Controlli l’indirizzo.',
  sku: 'Numero articolo',
  manufacturer: 'Produttore',
  mpn: 'Codice produttore',
  ean: 'EAN',
  minQuantity: 'Quantità minima',
  quantityStep: 'Ordinabile a multipli di',
  description: 'Descrizione',
  moreFrom: (brand) => `Altro di ${brand}`,
  seeAll: 'Vedi tutti',
  allIn: 'Tutti',
  moreCategories: 'Altre categorie',
  details: 'Dettagli del prodotto',
  shop: 'Negozio',
  brands: 'Marche',
  noBrands: 'Ancora nessuna marca.',
  noProductsOfBrand: 'Questa marca non ha ancora prodotti.',
  contact: 'Contatto',
  menu: 'Menu',
  showImage: (number) => `Mostra immagine ${number}`,
};

const en: Texts = {
  search: 'Search products',
  searchButton: 'Search',
  categories: 'Categories',
  allProducts: 'All products',
  products: 'Products',
  start: 'Home',
  breadcrumbs: 'Path',
  language: 'Language',
  pricesNote: (includeVat) =>
    `All prices in CHF, ${includeVat ? 'incl. VAT' : 'excl. VAT'}`,
  vat: (included) => (included ? 'incl. VAT' : 'excl. VAT'),
  priceOnRequest: 'Price on request',
  inStock: 'In stock',
  onlyInStock: 'In stock only',
  outOfStock: 'Out of stock',
  productCount: (count) => (count === 1 ? '1 product' : `${count} products`),
  allNProducts: (count) => `All ${count} products`,
  sortBy: 'Sort by',
  sortName: 'Name',
  sortPriceAsc: 'Price, low to high',
  sortPriceDesc: 'Price, high to low',
  pages: 'Pages',
  previous: 'Previous',
  next: 'Next',
  pageOf: (page, pages) => `Page ${page} of ${pages}`,
  noProductsInShop: 'This shop has no products yet.',
  noProductsInCategory: 'This category has no products yet.',
  noResults: 'No products found.',
  searchTitle: 'Search',
  searchFor: (query) => `Search for “${query}”`,
  enterSearch: 'Enter a search term above.',
  notFoundTitle: 'Page not found',
  notFoundText: 'This page doesn’t exist (any more).',
  toStart: 'To the start page',
  noShopTitle: 'No shop at this address',
  noShopText: 'Please check the address.',
  sku: 'Article number',
  manufacturer: 'Manufacturer',
  mpn: 'Manufacturer part number',
  ean: 'EAN',
  minQuantity: 'Minimum order quantity',
  quantityStep: 'Can be ordered in steps of',
  description: 'Description',
  moreFrom: (brand) => `More from ${brand}`,
  seeAll: 'See all',
  allIn: 'All',
  moreCategories: 'More categories',
  details: 'Product details',
  shop: 'Shop',
  brands: 'Brands',
  noBrands: 'No brands yet.',
  noProductsOfBrand: 'This brand has no products yet.',
  contact: 'Contact',
  menu: 'Menu',
  showImage: (number) => `Show image ${number}`,
};

const TEXTS: Record<Language, Texts> = { de, fr, it, en };

/** A language's texts; the default language's for anything else. */
export function texts(language: string): Texts {
  return TEXTS[isLanguage(language) ? language : DEFAULT_LANGUAGE];
}
