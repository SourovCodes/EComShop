import { NextResponse, type NextRequest } from 'next/server';
import { resolveShopId } from './lib/shop-resolver';

/** The route segment for an address that shows no shop. */
const NO_SHOP = 'none';

/**
 * One app serves every shop: the request's domain picks the shop, and the
 * request is passed on to app/[shop]/… with that shop's id in front of the
 * path. Visitors never see the id.
 */
export async function proxy(request: NextRequest) {
  const host =
    request.headers.get('x-forwarded-host') ??
    request.headers.get('host') ??
    '';
  let shopId: string | null;
  try {
    shopId = await resolveShopId(host);
  } catch (error) {
    console.error('Could not look up the shop:', error);
    return new NextResponse('Der Shop ist im Moment nicht erreichbar.', {
      status: 503,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'retry-after': '30',
      },
    });
  }
  const url = request.nextUrl.clone();
  url.pathname = `/${shopId ?? NO_SHOP}${url.pathname === '/' ? '' : url.pathname}`;
  return NextResponse.rewrite(url);
}

export const config = {
  // Everything but Next's own files.
  matcher: ['/((?!_next/|favicon.ico).*)'],
};
