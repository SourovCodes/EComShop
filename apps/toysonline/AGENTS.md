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

`check-types` (`next typegen && tsc --noEmit`) reads `.next/types`, which `next build` also writes, so `turbo.json` runs it after this app's build (`toysonline#check-types`); running both at once made CI fail now and then.

## Toysonline

- The Toysonline shop's storefront (b2c). Every shop gets its own app like this one; what they share lives in `packages/storefront` (`@ecomshop/storefront`: `api` reads the API's public `/storefront/shops/:shopId` endpoints with `'use cache'` for a minute, product texts in the page's language; `i18n` has the languages (de, fr, it, en; German by default) and the shared texts; `locale-proxy`; `format`; `components`). Keep anything another shop could use there, and only what is this shop's own here.
- Default look only (the user's choice): shadcn/ui's default theme (neutral, base-nova, as in the admin) and Tailwind, with Geist; no shop design (brand colours, logo, hero) until asked, while the features come first. `app/globals.css` holds shadcn's theme variables and scans `packages/storefront/src` (`@source`). The shadcn pieces live in `packages/storefront/src/ui` (`@ecomshop/storefront/ui/*`: `buttonVariants`, `Badge`, `Card`, `Skeleton`, copied from the admin's and kept server-rendered: no Base UI); add more there the same way.
- Runtime settings: `SHOP_ID` (the shop's id in the admin) and `API_INTERNAL_URL` (default `http://localhost:4000`); locally in `.env.local` (gitignored). The build calls nothing: pages read the API only at request time (inside `<Suspense>`), so the Docker build needs no API.
- Every page lives under its language (`app/[lang]`, the root layout; `currentLocale()` in `app/[lang]/locale.ts` reads it with `next/root-params`). `proxy.ts` (`localeRedirect`) sends paths without one to the visitor's language (Accept-Language), `/DE/…` to `/de/…`, and `?lang=fr` to the same page in French (the language switcher's links in the prerendered page; once loaded they are the exact addresses, query included). Product texts come from the API in the page's language (`getProducts` and `getProduct` take the locale and send `?lang=`), each one in German where it has no translation; a saved translation shows within a minute (the cache).
- Pages: `/[lang]` (all active products, 24 a page, `?page=`, read with `parsePage`: anything but 1 to 10,000 is not found), `/[lang]/products/[id]` (an id that isn't a UUID is not found without asking the API). Anything else under a language is the not-found page, in the page's language. A `notFound()` inside `<Suspense>` still answers 200 (the shell has gone out), but Next adds `noindex`. A missing or wrong `SHOP_ID` is an error naming the setting, never a not-found page.
