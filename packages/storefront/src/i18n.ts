// The languages every storefront offers, and the texts the shared
// components show. A shop's own texts (its tagline, pages) live in its app.
// Product texts come from the API in the page's language, in German where
// a text has no translation (entered in the admin).

import { CONTENT_LOCALES, SOURCE_LOCALE } from '@ecomshop/shared/constants';

// The same list the API takes as `?lang=`, so a language is offered here
// exactly when the API can answer in it (constants only: no Zod in pages).
export const LOCALES = CONTENT_LOCALES;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = SOURCE_LOCALE;

export function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}

/** Each language's name in itself, for the language switcher. */
export const LOCALE_NAMES: Record<Locale, string> = {
  de: 'Deutsch',
  fr: 'Français',
  it: 'Italiano',
  en: 'English',
};

/** Swiss formatting for each language (numbers, prices). */
export const LOCALE_TAGS: Record<Locale, string> = {
  de: 'de-CH',
  fr: 'fr-CH',
  it: 'it-CH',
  en: 'en-CH',
};

export type Messages = {
  language: string;
  allProducts: string;
  productCount: (count: number) => string;
  inStock: string;
  outOfStock: string;
  priceNotSet: string;
  inclVat: string;
  exclVat: string;
  sku: string;
  manufacturer: string;
  description: string;
  backToProducts: string;
  previous: string;
  next: string;
  pageOf: (page: number, pages: number) => string;
  noProducts: string;
  notFoundTitle: string;
  notFoundText: string;
  toHome: string;
  loading: string;
  noImage: string;
};

const de: Messages = {
  language: 'Sprache',
  allProducts: 'Alle Produkte',
  productCount: (count) => `${count} ${count === 1 ? 'Produkt' : 'Produkte'}`,
  inStock: 'An Lager',
  outOfStock: 'Nicht an Lager',
  priceNotSet: 'Preis auf Anfrage',
  inclVat: 'inkl. MwSt.',
  exclVat: 'exkl. MwSt.',
  sku: 'Artikelnummer',
  manufacturer: 'Hersteller',
  description: 'Beschreibung',
  backToProducts: 'Zurück zu den Produkten',
  previous: 'Zurück',
  next: 'Weiter',
  pageOf: (page, pages) => `Seite ${page} von ${pages}`,
  noProducts: 'Hier gibt es noch keine Produkte.',
  notFoundTitle: 'Seite nicht gefunden',
  notFoundText: 'Diese Seite gibt es nicht (mehr).',
  toHome: 'Zur Startseite',
  loading: 'Wird geladen …',
  noImage: 'Kein Bild',
};

const fr: Messages = {
  language: 'Langue',
  allProducts: 'Tous les produits',
  productCount: (count) => `${count} ${count === 1 ? 'produit' : 'produits'}`,
  inStock: 'En stock',
  outOfStock: 'En rupture de stock',
  priceNotSet: 'Prix sur demande',
  inclVat: 'TVA incl.',
  exclVat: 'hors TVA',
  sku: 'Numéro d’article',
  manufacturer: 'Fabricant',
  description: 'Description',
  backToProducts: 'Retour aux produits',
  previous: 'Précédent',
  next: 'Suivant',
  pageOf: (page, pages) => `Page ${page} sur ${pages}`,
  noProducts: 'Il n’y a pas encore de produits.',
  notFoundTitle: 'Page introuvable',
  notFoundText: 'Cette page n’existe pas (ou plus).',
  toHome: 'Vers l’accueil',
  loading: 'Chargement …',
  noImage: 'Pas d’image',
};

const it: Messages = {
  language: 'Lingua',
  allProducts: 'Tutti i prodotti',
  productCount: (count) => `${count} ${count === 1 ? 'prodotto' : 'prodotti'}`,
  inStock: 'Disponibile',
  outOfStock: 'Non disponibile',
  priceNotSet: 'Prezzo su richiesta',
  inclVat: 'IVA incl.',
  exclVat: 'IVA escl.',
  sku: 'Numero articolo',
  manufacturer: 'Produttore',
  description: 'Descrizione',
  backToProducts: 'Torna ai prodotti',
  previous: 'Indietro',
  next: 'Avanti',
  pageOf: (page, pages) => `Pagina ${page} di ${pages}`,
  noProducts: 'Non ci sono ancora prodotti.',
  notFoundTitle: 'Pagina non trovata',
  notFoundText: 'Questa pagina non esiste (più).',
  toHome: 'Alla pagina iniziale',
  loading: 'Caricamento …',
  noImage: 'Nessuna immagine',
};

const en: Messages = {
  language: 'Language',
  allProducts: 'All products',
  productCount: (count) => `${count} ${count === 1 ? 'product' : 'products'}`,
  inStock: 'In stock',
  outOfStock: 'Out of stock',
  priceNotSet: 'Price on request',
  inclVat: 'incl. VAT',
  exclVat: 'excl. VAT',
  sku: 'Item number',
  manufacturer: 'Manufacturer',
  description: 'Description',
  backToProducts: 'Back to products',
  previous: 'Previous',
  next: 'Next',
  pageOf: (page, pages) => `Page ${page} of ${pages}`,
  noProducts: 'There are no products yet.',
  notFoundTitle: 'Page not found',
  notFoundText: 'This page doesn’t exist (any more).',
  toHome: 'To the home page',
  loading: 'Loading …',
  noImage: 'No image',
};

export const MESSAGES: Record<Locale, Messages> = { de, fr, it, en };

/**
 * The best language for an Accept-Language header ("fr-CH,fr;q=0.9,en;q=0.8"):
 * the first one asked for (by weight) that we offer, else German.
 */
export function negotiateLocale(acceptLanguage: string | null): Locale {
  if (!acceptLanguage) return DEFAULT_LOCALE;
  const asked = acceptLanguage
    .split(',')
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(';');
      const q = params
        .map((param) => param.trim())
        .find((param) => param.startsWith('q='));
      const weight = q ? Number(q.slice(2)) : 1;
      return {
        language: tag.trim().toLowerCase().split('-')[0],
        weight: Number.isFinite(weight) ? weight : 0,
        index,
      };
    })
    .filter((entry) => entry.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.index - b.index);
  return (
    (asked.find((entry) => isLocale(entry.language))?.language as
      Locale | undefined) ?? DEFAULT_LOCALE
  );
}
