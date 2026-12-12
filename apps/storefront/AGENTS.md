<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Type check

`check-types` (`next typegen && tsc --noEmit`) reads `.next/types`, which `next build` also writes, so `turbo.json` runs it after this app's build (`storefront#check-types`); running both at once made CI fail now and then.

## The shops' catalog

- One app serves every shop. `proxy.ts` picks the shop from the request's domain (`x-forwarded-host`, else `Host`) and passes the request on to `app/[lang]/[shop]/…` with the shop's id after the language; visitors only see `/de`, `/de/products`, `/de/search?q=`, `/de/c/<slugs…>` (a category, by its path of slugs) and `/de/p/<sku>`. Links are written with the language and without the id. An address typed with an id in it is the shop's not-found page, since the proxy puts another in front of it (`[...rest]/page.tsx` catches every other address).
- Four languages (`lib/i18n.ts`): `de`, `fr`, `it`, `en`, always the first part of the address. An address without one is redirected (307) by the proxy to the visitor's language: the `lang` cookie (the language of the last page they opened, set by the proxy, one year), else the first of ours in the browser's `Accept-Language` by weight, else `de`. The redirect is built on the forwarded host and scheme. The switcher in the header (`components/language-switcher.tsx`) works out the current page's address in the browser on click, because on the server `usePathname` has the shop's id in it. The storefront's own texts are in `texts(lang)` (one object per language with the same keys; `lib/i18n.test.ts` checks that). Product and category names and descriptions come from the API in the page's language (`?lang=`, passed by every function in `lib/api.ts`, so each language is cached apart): translated where the catalog has a translation, German where not. Category slugs and SKUs are the same in every language, so the switcher's address always exists. Prices are written as `<lang>-CH` does (`lib/format.ts`).
- The root layout is `app/[lang]/layout.tsx` (there is no `app/layout.tsx`): it has `generateStaticParams` for the four languages, so it may read `lang` directly for `<html lang>`. `not-found.tsx` gets no params and reads the language with `lang()` from `next/root-params`.
- `lib/shop-resolver.ts` asks the API which shop a domain is (`GET /storefront/shops/by-domain/…`) and remembers answers for a minute, misses too (at most 500 hosts). An address that is no shop's domain (localhost, an IP, an unknown domain) shows the shop in `STOREFRONT_FALLBACK_SHOP_ID` (runtime env, a shop's id), or "no shop here" (`[shop]` is then `none`) when that isn't set. A trailing `.localhost` is dropped, so in development `http://shop.example.ch.localhost:3000` shows the shop on `shop.example.ch`; plain `http://localhost:3000` needs the fallback in `apps/storefront/.env.local` (gitignored). When the API can't be asked, the proxy answers 503.
- Data comes from the API's public catalog (`/storefront/…`, see `apps/api/AGENTS.md`) through `lib/api.ts`: every function is `'use cache'` with `cacheLife('minutes')`, so a change in the admin shows within a minute or so. The API is reached at `API_INTERNAL_URL` (set in compose), else `NEXT_PUBLIC_API_URL`, else `http://localhost:4000`. Answers are the `Storefront…` types from `@ecomshop/shared`: no prices in b2b and edu shops (`shop.pricesShown`), stock only as `inStock`.
- Cache Components: only the language is known ahead; the shop and everything after it isn't, so there `params` and `searchParams` are request data and every page reads them inside its own `<Suspense>` (the default export is a plain wrapper around an async `…Content`); the dev overlay complains otherwise. The shop layout does the same for the header and footer. Not-found inside a page keeps status 200 (the response has started), with Next's `noindex` tag.
- Header and footer designs are coded: `components/shop-header.tsx` and `shop-footer.tsx` map a shop's `headerVariant` / `footerVariant` to a component (only `default` so far; an unknown name shows it).
- Images: lists show the API's 320px WebP thumbnails as they are (`unoptimized`); a product's main image goes through `next/image`, which may only fetch from the hosts in `next.config.ts` (`images.remotePatterns`: the R2 domain, and the local API's `/media` in development). The descriptions are HTML the API cleaned on save, shown as stored (`.rich` in `globals.css`).
- To try the production build locally: `PORT=3100 HOSTNAME=0.0.0.0 node .next/standalone/apps/storefront/server.js` after a build. With `HOSTNAME=127.0.0.1` every page behind the proxy hung in such a run (not looked into; compose and the Dockerfile set `0.0.0.0`). The production build refuses to resize images from the local API (a private address), so product pages show no main image there.
- Tests: Vitest for the logic in `lib/` (`lib/**/*.test.ts`, `pnpm test`); pages are checked in the browser against the local API.
