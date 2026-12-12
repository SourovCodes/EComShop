import {
  DEFAULT_LANGUAGE,
  isLanguage,
  type Language,
} from '@ecomshop/storefront/lib/i18n';

// What only this shop's storefront says, beside the texts every shop
// shares (texts() in @ecomshop/storefront). The longer marketing texts of
// the start page are in content/home.ts, in German only.

const de = {
  home: 'Start',
  callUs: 'Rufen Sie uns an',
  whereWeAre: 'Adresse',
  contactUs: 'Kontakt',
  newInShop: 'Neu im Sortiment',
  inStockNow: 'Sofort lieferbar',
  topBrands: 'Top-Marken',
  allBrands: 'Alle Marken',
  announcements: 'Aktuelles',
  aboutUs: 'Über uns',
  moreAboutUs: 'Mehr über uns',
  questionsTitle: 'Fragen? Wir beraten Sie gerne.',
  questionsText:
    'Unser Team hilft bei der Auswahl, bei Mengen für Ihre Einrichtung und bei allem rund um Ihre Bestellung.',
  call: 'Anrufen',
  writeEmail: 'E-Mail schreiben',
  inquiry: 'Per E-Mail anfragen',
  inquirySubject: (name: string, sku: string) => `Anfrage: ${name} (${sku})`,
  inquiryHint:
    'Online bestellen ist bald möglich. Bis dahin beantworten wir Ihre Anfrage persönlich.',
  guarantee: 'Bis zu 5 Jahre Garantie',
  pedagogical: 'Pädagogisch wertvoll',
  advice: 'Persönliche Beratung',
  shopLinks: 'Shop',
  copyright: '© 3ag Education',
};

export type ShopTexts = typeof de;

const fr: ShopTexts = {
  home: 'Accueil',
  callUs: 'Appelez-nous',
  whereWeAre: 'Adresse',
  contactUs: 'Contact',
  newInShop: 'Nouveautés',
  inStockNow: 'Livrable immédiatement',
  topBrands: 'Marques phares',
  allBrands: 'Toutes les marques',
  announcements: 'Actualités',
  aboutUs: 'À propos',
  moreAboutUs: 'En savoir plus',
  questionsTitle: 'Des questions ? Nous vous conseillons volontiers.',
  questionsText:
    'Notre équipe vous aide à choisir, à définir les quantités pour votre établissement et pour tout ce qui concerne votre commande.',
  call: 'Appeler',
  writeEmail: 'Écrire un e-mail',
  inquiry: 'Demander par e-mail',
  inquirySubject: (name, sku) => `Demande : ${name} (${sku})`,
  inquiryHint:
    'La commande en ligne arrive bientôt. D’ici là, nous répondons personnellement à votre demande.',
  guarantee: 'Jusqu’à 5 ans de garantie',
  pedagogical: 'Valeur pédagogique',
  advice: 'Conseil personnalisé',
  shopLinks: 'Boutique',
  copyright: '© 3ag Education',
};

const it: ShopTexts = {
  home: 'Home',
  callUs: 'Chiamateci',
  whereWeAre: 'Indirizzo',
  contactUs: 'Contatto',
  newInShop: 'Novità',
  inStockNow: 'Subito disponibile',
  topBrands: 'Marchi principali',
  allBrands: 'Tutti i marchi',
  announcements: 'Novità',
  aboutUs: 'Chi siamo',
  moreAboutUs: 'Scopri di più',
  questionsTitle: 'Domande? Vi consigliamo volentieri.',
  questionsText:
    'Il nostro team vi aiuta nella scelta, con le quantità per la vostra struttura e per tutto ciò che riguarda il vostro ordine.',
  call: 'Chiamare',
  writeEmail: 'Scrivere un’e-mail',
  inquiry: 'Richiedere per e-mail',
  inquirySubject: (name, sku) => `Richiesta: ${name} (${sku})`,
  inquiryHint:
    'Presto si potrà ordinare online. Fino ad allora rispondiamo personalmente alla vostra richiesta.',
  guarantee: 'Fino a 5 anni di garanzia',
  pedagogical: 'Valore pedagogico',
  advice: 'Consulenza personale',
  shopLinks: 'Negozio',
  copyright: '© 3ag Education',
};

const en: ShopTexts = {
  home: 'Home',
  callUs: 'Call us',
  whereWeAre: 'Address',
  contactUs: 'Contact',
  newInShop: 'New in',
  inStockNow: 'Ready to ship',
  topBrands: 'Top brands',
  allBrands: 'All brands',
  announcements: 'News',
  aboutUs: 'About us',
  moreAboutUs: 'More about us',
  questionsTitle: 'Questions? We’re happy to help.',
  questionsText:
    'Our team helps you choose, plan quantities for your institution and with anything about your order.',
  call: 'Call',
  writeEmail: 'Send an email',
  inquiry: 'Ask by email',
  inquirySubject: (name, sku) => `Inquiry: ${name} (${sku})`,
  inquiryHint:
    'Ordering online is coming soon. Until then, we answer your inquiry personally.',
  guarantee: 'Up to 5 years warranty',
  pedagogical: 'Educational value',
  advice: 'Personal advice',
  shopLinks: 'Shop',
  copyright: '© 3ag Education',
};

const TEXTS: Record<Language, ShopTexts> = { de, fr, it, en };

export function shopTexts(language: string): ShopTexts {
  return TEXTS[isLanguage(language) ? language : DEFAULT_LANGUAGE];
}
