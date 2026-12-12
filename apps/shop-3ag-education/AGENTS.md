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

`check-types` (`next typegen && tsc --noEmit`) reads `.next/types`, which `next build` also writes, so `turbo.json` runs it after this app's build (`shop-3ag-education#check-types`); running both at once made CI fail now and then.

## This shop

- The storefront of one shop, 3ag Education (`SHOP_KEY` in `lib/shop.ts`, its key in `SHOPS` in shared). Every shop has its own app like this one (`apps/shop-<key>`); what they share is `packages/storefront` (read its `AGENTS.md`). Rule of thumb: the look (header, footer, tab bar, start page, theme, shop-only texts and actions) lives here; the catalog (data, languages, lists, product page) is shared, and a shared part moves here only when this shop really needs its own.
- Design (the user's wish: mobile first, polished, free to differ from the old WordPress site 3ag.education, whose texts and pictures are reused): one font, Plus Jakarta Sans (variable, `app/[lang]/layout.tsx`); the logo's red for actions, ink blue text, warm off-white page (`app/globals.css` tokens, plus an `@source` for the shared package and its `styles/base.css`). Phones: a sticky header with logo, languages and the search across the width, and a tab bar at the bottom (`components/bottom-nav.tsx`: start, categories, brands, contact; the body keeps room for it). From `md`: logo, search, phone and languages in one row, the top categories as a hover menu under it (`components/header.tsx`). The banner above the header turns through the shop's announcements (`components/announcements.tsx`). The footer (`components/footer.tsx`, `id="contact"`) has contact and shop links. Icons are inline SVG (`components/icons.tsx`).
- Routes (`app/[lang]/…`): `/` (start page: welcome, categories, newest products, benefits, in-stock products, top brands, about with "more about us" folded, a contact card with the team), `/products`, `/search?q=`, `/categories`, `/c/<slugs…>`, `/p/<sku>`, `/brands`, `/brands/<manufacturer id>`. Each catalog page hands `SHOP_KEY` and its `params` / `searchParams` to a shared screen. The product page adds `components/product-extras.tsx`: ask by email (subject with name and SKU) or call, since there is no cart yet, and three promises. `[...rest]` catches every other address (the not-found page).
- Settings edited in the admin (`shop.settings`, `EduSettings` in shared; read with `shopSettings(shop)`): phone, phone hours, email, address, announcements. They come with the shop from the API, cached a minute.
- Texts: the shared `texts(lang)` for the catalog, `lib/texts.ts` for this shop's own menu and buttons (four languages, same keys; tested). The start page's and brands page's marketing texts (`content/home.ts`) are German in every language (the user's choice). Pictures taken from 3ag.education are in `public/images`.
- Prices are shown (an edu shop), including VAT (`PRICES_INCLUDE_VAT.edu` in shared).
- The root layout is `app/[lang]/layout.tsx` (there is no `app/layout.tsx`): `generateStaticParams` for the four languages. `not-found.tsx` gets no params and reads the language with `lang()` from `next/root-params`. `proxy.ts` only sends an address without a language to the visitor's (`languageProxy` from the shared package).
- Images: lists show the API's 320px WebP thumbnails as they are (`unoptimized`); a product's main image goes through `next/image`, which may only fetch from the hosts in `next.config.ts` (the R2 domain; in development the local API's `/media` on any port). `transpilePackages` there compiles the shared package's TypeScript.
- Locally the API is reached at `API_INTERNAL_URL`, else `NEXT_PUBLIC_API_URL`, else `http://localhost:4000`. To try the production build: `PORT=3100 HOSTNAME=0.0.0.0 node .next/standalone/apps/shop-3ag-education/server.js` after a build (with `HOSTNAME=127.0.0.1` pages hung in such a run; the production build refuses to resize images from the local API, a private address).
- Tests: Vitest for `lib/` (`pnpm test`); pages are checked in the browser against the local API.
- Not built yet: cart, checkout, customer and company accounts, wishlist, price and stock filters, the legal pages, about, blog, Child-Aid Papua, a contact form.
