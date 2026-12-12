import type { NextRequest } from 'next/server';
import { languageProxy } from '@ecomshop/storefront/lib/language-proxy';

/** Every address starts with its language; see languageProxy. */
export function proxy(request: NextRequest) {
  return languageProxy(request);
}

export const config = {
  // Everything but Next's own files.
  matcher: ['/((?!_next/|favicon.ico).*)'],
};
