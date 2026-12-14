import { NextResponse, type NextRequest } from 'next/server';
import { isLocale, negotiateLocale } from './i18n';

/**
 * A storefront's proxy: every page lives under its language (/de/…). A path
 * without one is sent to the visitor's language (Accept-Language, else
 * German). Use it as the app's proxy (proxy.ts), with a matcher that skips _next and files.
 */
export function localeProxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const first = pathname.split('/')[1] ?? '';
  if (isLocale(first)) return;
  const url = request.nextUrl.clone();
  url.pathname = `/${negotiateLocale(request.headers.get('accept-language'))}${pathname === '/' ? '' : pathname}`;
  return NextResponse.redirect(url);
}
