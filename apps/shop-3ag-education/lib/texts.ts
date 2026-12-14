import {
  DEFAULT_LANGUAGE,
  isLanguage,
  type Language,
} from '@ecomshop/storefront/lib/i18n';

// What only this shop's storefront says, beside the texts every shop
// shares (texts() in @ecomshop/storefront). The longer marketing texts of
// the start page are in content/home.ts.

const de = {
  home: 'Start',
  callUs: 'Rufen Sie uns an',
  whereWeAre: 'Adresse',
  contactUs: 'Kontakt',
  newInShop: 'Neu im Sortiment',
  inStockNow: 'Sofort lieferbar',
  aboutUs: 'Über uns',
  moreAboutUs: 'Mehr über uns',
  questionsTitle: 'Fragen? Wir beraten Sie gerne.',
  questionsText:
    'Unser Team hilft bei der Auswahl, bei Mengen für Ihre Einrichtung und bei allem rund um Ihre Bestellung.',
  call: 'Anrufen',
  writeEmail: 'E-Mail schreiben',
  inquiryHint:
    'Online bezahlen ist bald möglich. Bis dahin nehmen wir Ihre Bestellung gerne telefonisch entgegen.',
  checkoutSoon:
    'Online bezahlen ist bald möglich. Bis dahin nehmen wir Ihre Bestellung gerne telefonisch entgegen.',
  guarantee: 'Bis zu 5 Jahre Garantie',
  pedagogical: 'Pädagogisch wertvoll',
  advice: 'Persönliche Beratung',
  shopLinks: 'Shop',
  strip:
    'Pädagogisch wertvoll · Bis zu 5 Jahre Garantie · Persönliche Beratung',
  /** The same on a phone's width. */
  stripShort: 'Pädagogisch wertvoll · Bis zu 5 Jahre Garantie',
  discoverCategories: 'Entdecken nach Thema',
  allCategories: 'Alle Kategorien',
  ourStory: 'Unsere Geschichte',
  readMore: 'Weiterlesen',
  readLess: 'Weniger anzeigen',
  madeWithLove: 'Mit Herz für Kinder, Krippe, Kindergarten und Schule.',
  copyright: '© 3ag Education',
};

export type ShopTexts = typeof de;

const TEXTS: Record<Language, ShopTexts> = { de };

export function shopTexts(language: string): ShopTexts {
  return TEXTS[isLanguage(language) ? language : DEFAULT_LANGUAGE];
}
