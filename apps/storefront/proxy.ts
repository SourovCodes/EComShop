import { NextResponse, type NextRequest } from 'next/server';
import {
  DEFAULT_LANGUAGE,
  isLanguage,
  LANGUAGE_COOKIE,
  preferredLanguage,
} from './lib/i18n';
import { resolveShopId } from './lib/shop-resolver';

/** The route segment for an address that shows no shop. */
const NO_SHOP = 'none';

/**
 * One app serves every shop, in four languages.
 *
 * Every address starts with its language (/fr/products). One without is
 * sent to the visitor's language: the one they last used here (a cookie),
 * else the first of ours their browser prefers, else the default.
 *
 * The request's domain picks the shop, and the request is passed on to
 * app/[lang]/[shop]/… with that shop's id after the language. Visitors
 * never see the id.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const [, first = '', ...rest] = pathname.split('/');
  const remembered = request.cookies.get(LANGUAGE_COOKIE)?.value;

  if (!isLanguage(first)) {
    // A file (/robots.txt, /sitemap.xml): no page of ours has a dot in its
    // last part. Served if it exists, a 404 if not; never sent to a
    // language, where it would be answered as a page.
    if (/\.[a-z0-9]+$/i.test(pathname)) return NextResponse.next();
    const language = isLanguage(remembered)
      ? remembered
      : (preferredLanguage(request.headers.get('accept-language')) ??
        DEFAULT_LANGUAGE);
    return toLanguage(request, language);
  }

  const host = visitorHost(request) ?? '';
  let shopId: string | null;
  try {
    shopId = await resolveShopId(host);
  } catch (error) {
    console.error('Could not look up the shop:', error);
    return new NextResponse('The shop can’t be reached at the moment.', {
      status: 503,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'retry-after': '30',
      },
    });
  }
  const url = request.nextUrl.clone();
  url.pathname = ['', first, shopId ?? NO_SHOP, ...rest].join('/');
  const response = NextResponse.rewrite(url);
  if (remembered !== first) {
    // The language of the page they chose is theirs from now on.
    response.cookies.set(LANGUAGE_COOKIE, first, {
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
      sameSite: 'lax',
    });
  }
  return response;
}

/**
 * The host the visitor asked for. Proxies in front pass it on, and each may
 * add its own after it: the first one is the visitor's.
 */
function visitorHost(request: NextRequest): string | null {
  const forwarded = request.headers.get('x-forwarded-host');
  const host = (forwarded ?? request.headers.get('host') ?? '')
    .split(',')[0]
    .trim();
  return host || null;
}

/**
 * Sends the visitor to the same address in a language. Built on the host
 * and scheme the visitor used: behind the proxies in front of this server,
 * the request's own address isn't theirs.
 */
function toLanguage(request: NextRequest, language: string) {
  const { pathname, search } = request.nextUrl;
  const url = request.nextUrl.clone();
  const host = visitorHost(request);
  const scheme = request.headers.get('x-forwarded-proto')?.split(',')[0];
  try {
    if (host) {
      // Setting a host without a port would keep this server's port.
      url.port = '';
      url.host = host;
    }
    if (scheme === 'http' || scheme === 'https') url.protocol = scheme;
  } catch {
    // An odd Host header: the request's own address will do.
  }
  url.pathname = `/${language}${pathname === '/' ? '' : pathname}`;
  url.search = search;
  const response = NextResponse.redirect(url, 307);
  response.headers.set('vary', 'Accept-Language, Cookie');
  response.headers.set('cache-control', 'private, no-store');
  return response;
}

export const config = {
  // Everything but Next's own files.
  matcher: ['/((?!_next/|favicon.ico).*)'],
};
