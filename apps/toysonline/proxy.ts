import { localeProxy } from '@ecomshop/storefront/locale-proxy';

// Sends a path without a language (/, /products/…) to the visitor's one.
export const proxy = localeProxy;

export const config = {
  // Everything but Next's own files and files with an extension (favicon…).
  matcher: ['/((?!_next|.*\\..*).*)'],
};
