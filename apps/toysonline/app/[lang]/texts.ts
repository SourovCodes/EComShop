import type { Locale } from '@ecomshop/storefront/i18n';

/** Toysonline's own texts; the shared components bring theirs. */
export const TEXTS: Record<
  Locale,
  { tagline: string; heroTitle: string; heroText: string; footer: string }
> = {
  de: {
    tagline: 'Spielwaren online',
    heroTitle: 'Spielen, entdecken, staunen',
    heroText:
      'Spielwaren, Spiele und Lernmaterial für jedes Alter – ausgewählt und versandt aus der Schweiz.',
    footer: 'Spielwaren aus der Schweiz',
  },
  fr: {
    tagline: 'Jouets en ligne',
    heroTitle: 'Jouer, découvrir, s’émerveiller',
    heroText:
      'Jouets, jeux et matériel d’apprentissage pour tous les âges – sélectionnés et expédiés depuis la Suisse.',
    footer: 'Jouets de Suisse',
  },
  it: {
    tagline: 'Giocattoli online',
    heroTitle: 'Giocare, scoprire, stupirsi',
    heroText:
      'Giocattoli, giochi e materiale didattico per tutte le età – scelti e spediti dalla Svizzera.',
    footer: 'Giocattoli dalla Svizzera',
  },
  en: {
    tagline: 'Toys online',
    heroTitle: 'Play, discover, wonder',
    heroText:
      'Toys, games and learning materials for every age – picked and shipped from Switzerland.',
    footer: 'Toys from Switzerland',
  },
};
