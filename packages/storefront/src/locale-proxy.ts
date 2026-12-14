import { NextResponse, type NextRequest } from 'next/server';
import { isLocale, negotiateLocale } from './i18n';

/**
 * Where a storefront request should go instead, or null to serve it. Every
 * page lives under its language (/de/…):
 * - a path without one goes to the visitor's language (Accept-Language,
 *   else German); one in the wrong case (/DE/…) to the lower-case path;
 * - `?lang=fr` on any page goes to the same page in that language (the
 *   language switcher's links before the page knows its own address).
 * Takes and returns a path with its query ("/de/products/1?page=2").
 */
export function localeRedirect(
  pathname: string,
  search: string,
  acceptLanguage: string | null,
): string | null {
  const params = new URLSearchParams(search);
  const [, first = '', ...rest] = pathname.split('/');
  const lower = first.toLowerCase();
  const asked = params.get('lang');
  let segments: string[];
  if (asked !== null) {
    params.delete('lang');
    const page = isLocale(lower) ? rest : [first, ...rest];
    const locale = isLocale(asked)
      ? asked
      : isLocale(lower)
        ? lower
        : negotiateLocale(acceptLanguage);
    segments = [locale, ...page];
  } else if (isLocale(first)) {
    return null;
  } else if (isLocale(lower)) {
    segments = [lower, ...rest];
  } else {
    segments = [negotiateLocale(acceptLanguage), first, ...rest];
  }
  const path = `/${segments.filter(Boolean).join('/')}`;
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

/**
 * A storefront's proxy, applying localeRedirect. Use it as the app's proxy
 * (proxy.ts), with a matcher that skips _next and files.
 */
export function localeProxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const target = localeRedirect(
    pathname,
    search,
    request.headers.get('accept-language'),
  );
  if (target === null) return;
  return NextResponse.redirect(new URL(target, request.url));
}
