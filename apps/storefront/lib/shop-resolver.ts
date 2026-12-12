// Which shop a request's domain shows. Used by proxy.ts on every request,
// so answers are remembered for a minute (misses too).

const API =
  process.env.API_INTERNAL_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  'http://localhost:4000';

const TTL_MS = 60_000;
/** Hosts remembered at once; past it the oldest go (odd Host headers). */
const MAX_ENTRIES = 500;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const known = new Map<string, { shopId: string | null; at: number }>();

/**
 * The domain as shops store it: lower case, no port, no trailing dot. A
 * trailing ".localhost" is dropped, so in development
 * http://shop.example.ch.localhost:3000 shows the shop on shop.example.ch.
 * Null for what can't be a shop's domain (localhost, an IP address).
 */
export function shopDomain(host: string): string | null {
  const domain = host
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, '')
    .replace(/\.$/, '')
    .replace(/\.localhost$/, '');
  if (!/^[a-z0-9.-]{1,253}$/.test(domain)) return null;
  if (!domain.includes('.') || /^[\d.]+$/.test(domain)) return null;
  return domain;
}

/** The shop shown on addresses that are no shop's domain, if one is set. */
function fallbackShopId(): string | null {
  const id = process.env.STOREFRONT_FALLBACK_SHOP_ID?.trim().toLowerCase();
  return id && UUID.test(id) ? id : null;
}

/**
 * The id of the shop on this host, else the fallback shop's, else null.
 * Throws when the API can't be asked (nothing is remembered then).
 */
export async function resolveShopId(host: string): Promise<string | null> {
  const domain = shopDomain(host);
  if (!domain) return fallbackShopId();
  const hit = known.get(domain);
  if (hit && Date.now() - hit.at < TTL_MS) {
    return hit.shopId ?? fallbackShopId();
  }
  const response = await fetch(
    `${API}/storefront/shops/by-domain/${encodeURIComponent(domain)}`,
    { signal: AbortSignal.timeout(5000), cache: 'no-store' },
  );
  let shopId: string | null = null;
  if (response.ok) {
    shopId = ((await response.json()) as { id: string }).id;
  } else if (response.status !== 404) {
    throw new Error(`The API answered ${response.status} for ${domain}`);
  }
  known.delete(domain);
  known.set(domain, { shopId, at: Date.now() });
  if (known.size > MAX_ENTRIES) {
    for (const key of known.keys()) {
      if (known.size <= MAX_ENTRIES) break;
      known.delete(key);
    }
  }
  return shopId ?? fallbackShopId();
}
