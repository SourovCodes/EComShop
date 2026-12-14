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
  /** Accounts: plain texts only, handed whole to the forms in the browser. */
  account: {
    account: 'Konto',
    signIn: 'Anmelden',
    signInTitle: 'Anmelden',
    signInIntro: 'Melden Sie sich mit Ihrer E-Mail-Adresse an.',
    signOut: 'Abmelden',
    register: 'Registrieren',
    registerTitle: 'Organisation registrieren',
    registerIntro:
      'Registrieren Sie Ihre Schule, Kita oder Firma. Nach unserer Freigabe können Sie und Ihr Team bestellen.',
    noAccount: 'Noch kein Konto?',
    registerLink: 'Organisation registrieren',
    haveAccount: 'Schon registriert?',
    forgotLink: 'Passwort vergessen?',
    forgotTitle: 'Passwort vergessen',
    forgotIntro:
      'Geben Sie Ihre E-Mail-Adresse ein. Wir senden Ihnen einen Link, über den Sie ein neues Passwort setzen.',
    forgotSend: 'Link senden',
    forgotSent:
      'Wenn es zu dieser Adresse ein Konto gibt, ist eine E-Mail mit dem Link unterwegs.',
    resetTitle: 'Neues Passwort setzen',
    resetSave: 'Passwort speichern',
    resetDone: 'Ihr Passwort ist geändert. Sie können sich jetzt anmelden.',
    invitationTitle: 'Einladung annehmen',
    /** `{organization}` is replaced by its name. */
    invitationIntro:
      'Sie wurden eingeladen, für {organization} zu bestellen. Legen Sie Ihr Konto an.',
    invitationAccept: 'Konto anlegen',
    invitationInvalid:
      'Diese Einladung ist nicht mehr gültig. Bitten Sie um eine neue Einladung.',
    linkMissing:
      'Dieser Link ist unvollständig. Öffnen Sie ihn bitte direkt aus der E-Mail.',
    loading: 'Wird geladen …',

    organizationSection: 'Organisation',
    organizationName: 'Name der Organisation',
    taxId: 'UID / MwSt-Nummer',
    optional: 'optional',
    billingSection: 'Rechnungsadresse',
    billingEmail: 'E-Mail für Rechnungen',
    personSection: 'Ihre Angaben',
    firstName: 'Vorname',
    lastName: 'Nachname',
    contactFirstName: 'Vorname Kontaktperson',
    contactLastName: 'Nachname Kontaktperson',
    company: 'Firma / Zusatz',
    street: 'Strasse und Nummer',
    street2: 'Adresszusatz',
    postcode: 'PLZ',
    city: 'Ort',
    country: 'Land',
    countryCH: 'Schweiz',
    countryLI: 'Liechtenstein',
    phone: 'Telefon',
    email: 'E-Mail',
    password: 'Passwort',
    passwordAgain: 'Passwort wiederholen',
    passwordHint: 'Mindestens 10 Zeichen.',
    currentPassword: 'Aktuelles Passwort',
    newPassword: 'Neues Passwort',

    save: 'Speichern',
    saved: 'Gespeichert.',
    edit: 'Bearbeiten',
    delete: 'Löschen',
    cancel: 'Abbrechen',
    confirmDelete: 'Wirklich löschen?',

    statusPending:
      'Ihre Organisation wartet auf unsere Freigabe. Wir melden uns per E-Mail; danach können Sie bestellen.',
    statusSuspended:
      'Ihre Organisation ist zurzeit gesperrt. Bitte melden Sie sich bei uns.',
    statusRejected:
      'Die Registrierung Ihrer Organisation wurde nicht freigegeben. Bitte melden Sie sich bei uns.',
    statusInactive:
      'Ihr Zugang ist zurzeit deaktiviert. Bitte wenden Sie sich an die Verwaltung Ihrer Organisation.',
    statusNoOrders: 'Sie können mit diesem Konto nicht bestellen.',

    profileSection: 'Mein Profil',
    passwordSection: 'Passwort ändern',
    passwordChanged: 'Passwort geändert. Andere Geräte wurden abgemeldet.',
    roleAdmin: 'Verwaltung',
    roleMember: 'Mitglied',

    locationsSection: 'Lieferadressen',
    locationsEmpty: 'Es gibt noch keine Lieferadresse.',
    locationName: 'Bezeichnung (z. B. Schulhaus Nord)',
    locationDefault: 'Standardadresse',
    locationAdd: 'Lieferadresse hinzufügen',

    membersSection: 'Mitglieder',
    memberActive: 'Aktiv (kann sich anmelden und bestellen)',
    memberInactive: 'Deaktiviert',
    memberRole: 'Rolle',
    manageOrganization: 'Organisation bearbeiten',
    manageBilling: 'Rechnungsadresse bearbeiten',
    manageLocations: 'Lieferadressen verwalten',
    manageMembers: 'Mitglieder verwalten',
    inviteMembers: 'Mitglieder einladen',
    viewOrganizationOrders: 'Alle Bestellungen sehen',
    placeOrders: 'Bestellen',
    memberLocations: 'Lieferadressen',
    memberAllLocations: 'Alle Lieferadressen',
    memberRemove: 'Mitglied entfernen',
    memberRemoveConfirm:
      'Dieses Mitglied wirklich entfernen? Sein Konto wird gelöscht.',
    you: 'Sie',

    invitationsSection: 'Einladungen',
    inviteEmail: 'E-Mail der Person',
    inviteSend: 'Einladen',
    inviteSent: 'Einladung gesendet.',
    inviteOpen: 'Offene Einladungen',
    inviteExpired: 'abgelaufen',
    /** `{date}` is replaced. */
    inviteUntil: 'gültig bis {date}',
    inviteResend: 'Erneut senden',
    inviteRevoke: 'Zurückziehen',

    navOverview: 'Übersicht',
    navTeam: 'Team',
    /** `{name}` is replaced. */
    hello: 'Hallo {name}',
    recentOrders: 'Letzte Bestellungen',
    allOrders: 'Alle Bestellungen',
    memberMay: 'Darf',
    memberAdminHint:
      'Verwaltung: darf alles, auch Mitglieder, Adressen und die Organisation verwalten.',
    checkoutStepCheck: 'Prüfen',
    checkoutStepPay: 'Bezahlen',
    checkout: 'Zur Kasse',
    checkoutTitle: 'Bestellung abschliessen',
    checkoutSignIn: 'Zum Bestellen melden Sie sich bitte an.',
    checkoutEmpty: 'Ihr Warenkorb ist leer.',
    checkoutToCart: 'Zum Warenkorb',
    checkoutNoLocation:
      'Für Ihr Konto ist keine Lieferadresse freigegeben. Bitte wenden Sie sich an die Verwaltung Ihrer Organisation.',
    checkoutDelivery: 'Lieferadresse',
    checkoutBilling: 'Rechnung an',
    checkoutReference: 'Ihre Referenz',
    checkoutReferenceHint:
      'Zum Beispiel Klasse, Kostenstelle oder Bestellnummer.',
    checkoutSummary: 'Ihre Bestellung',
    checkoutPay: 'Zahlungspflichtig bestellen',
    checkoutPayHint:
      'Sie bezahlen im nächsten Schritt sicher über Stripe und kommen danach hierher zurück.',
    checkoutChanged:
      'Ihr Warenkorb hat sich geändert (Preis oder Verfügbarkeit). Bitte prüfen Sie ihn und bestellen Sie erneut.',
    checkoutUnavailable:
      'Online bezahlen ist im Moment nicht möglich. Bitte versuchen Sie es später noch einmal oder rufen Sie uns an.',
    quantityShort: 'Stk.',
    subtotal: 'Zwischensumme',
    shipping: 'Versand',
    shippingFree: 'kostenlos',
    total: 'Total',
    vatIncluded: 'inkl. MwSt.',
    vatExcluded: 'exkl. MwSt.',

    ordersSection: 'Bestellungen',
    ordersEmpty: 'Sie haben noch nichts bestellt.',
    /** `{number}` is replaced. */
    orderTitle: 'Bestellung {number}',
    orderThanks:
      'Vielen Dank! Ihre Zahlung ist eingegangen. Eine Bestätigung ist per E-Mail unterwegs.',
    orderPending:
      'Die Zahlung für diese Bestellung ist noch nicht eingegangen. Falls Sie gerade bezahlt haben, laden Sie die Seite in einem Moment neu.',
    orderNotFound: 'Diese Bestellung gibt es nicht (mehr).',
    orderedBy: 'Bestellt von',
    statusOrderPending: 'Wartet auf Zahlung',
    statusOrderPaid: 'Bezahlt, in Bearbeitung',
    statusOrderShipped: 'Versendet',
    statusOrderCancelled: 'Storniert',

    cartSignIn: 'Zum Bestellen bitte anmelden.',

    errorInput: 'Bitte prüfen Sie Ihre Eingaben.',
    errorSignIn: 'E-Mail oder Passwort ist falsch.',
    errorEmailTaken:
      'Zu dieser E-Mail-Adresse gibt es bereits ein Konto oder eine Einladung.',
    errorLink:
      'Dieser Link ist nicht mehr gültig. Fordern Sie bitte einen neuen an.',
    errorNotAllowed: 'Dazu haben Sie keine Berechtigung.',
    errorPassword: 'Die Passwörter stimmen nicht überein.',
    errorLastManager:
      'Das geht nicht: Mindestens eine aktive Person muss die Mitglieder verwalten können.',
    errorTooMany:
      'Zu viele auf einmal. Bitte versuchen Sie es später noch einmal.',
    errorSession: 'Bitte melden Sie sich erneut an.',
    errorGeneral: 'Das hat nicht geklappt. Bitte versuchen Sie es noch einmal.',
  },
};

export type Texts = typeof de;
export type AccountTexts = Texts['account'];

const TEXTS: Record<Language, Texts> = { de };

/** A language's texts; the default language's for anything else. */
export function texts(language: string): Texts {
  return TEXTS[isLanguage(language) ? language : DEFAULT_LANGUAGE];
}
