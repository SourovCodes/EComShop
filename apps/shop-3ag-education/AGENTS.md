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

- The storefront of one shop, 3ag Education (`SHOP_KEY` in `lib/shop.ts`: the short name set on the shop in the admin, which the API answers the shop for; without a shop of that name every page says so). Every shop has its own app like this one (`apps/shop-<name>`); what they share is `packages/storefront` (read its `AGENTS.md`). Rule of thumb: the look (header, footer, tab bar, start page, theme, shop-only texts and actions) lives here; the catalog (data, languages, lists, product page) is shared, and a shared part moves here only when this shop really needs its own.
- Design (the user's wish: mobile first, polished, free to differ from the old WordPress site 3ag.education, whose texts and pictures are reused): a toy shop for people who teach (the user: "use your imagination", everything redesigned, more storytelling). Round fonts, Fredoka for headings and Nunito for text (variable, `app/[lang]/layout.tsx`); the logo's red for actions, ink blue text, a warm cream page, and a toy box of colours (`sun`, `sky`, `leaf`, `berry`, `grape`, each with a `-soft`) for tiles and stickers; big round corners, 2px cream borders, buttons on a block that sink when pressed (`.btn-block`), a few floating shapes (`.float`, still under reduced motion). All in `app/globals.css`, with an `@source` for the shared package and its `styles/base.css`; the toy colours are this app's own, shared components only use the common tokens. A dark strip of promises sits above the header. Phones: a sticky header with logo and the search across the width, and a tab bar at the bottom (`components/bottom-nav.tsx`: start, categories, products, cart with its count; the body keeps room for it). From `md`: logo, search and phone in one row, the top categories as a hover menu under it (`components/header.tsx`). The footer (`components/footer.tsx`, `id="contact"`) has contact and shop links. Icons are inline SVG (`components/icons.tsx`).
- Routes (`app/[lang]/…`): `/` (start page, written for a phone first: welcome, promises as stickers, top categories as coloured tiles, newest products, four benefits with pictures, in-stock products, the brands with their stories, who they are with long texts folded behind "Weiterlesen", the team with call and email buttons; sideways rows snap on phones and become grids from `lg`), `/account` with `/sign-in`, `/register`, `/forgot`, `/reset` and `/invitation` under it (the shared account pages; the header has a link), `/cart` (the shared cart; under the total a note that paying online comes soon, and a call button), `/products`, `/search?q=`, `/categories`, `/c/<slugs…>`, `/p/<sku>`. Each catalog page hands `SHOP_KEY` and its `params` / `searchParams` to a shared screen. The product page adds `components/product-extras.tsx`: into the cart (quantity, then the button) or call, and three promises; there is no checkout yet. `[...rest]` catches every other address (the not-found page).
- Phone, phone hours, email and address are written in `lib/shop.ts` (`CONTACT`).
- Texts: the shared `texts(lang)` for the catalog, `lib/texts.ts` for this shop's own menu and buttons (German only so far; tested). The start page's marketing texts are in `content/home.ts`. Pictures taken from 3ag.education are in `public/images`.
- Prices are shown (an edu shop), including VAT (`PRICES_PUBLIC` and `PRICES_INCLUDE_VAT` in shared).
- The root layout is `app/[lang]/layout.tsx` (there is no `app/layout.tsx`): `generateStaticParams` for the languages. `not-found.tsx` gets no params and reads the language with `lang()` from `next/root-params`. `proxy.ts` only sends an address without a language to the visitor's (`languageProxy` from the shared package).
- Images: lists show the API's 320px WebP thumbnails as they are (`unoptimized`); a product's main image goes through `next/image`, which may only fetch from the hosts in `next.config.ts` (the R2 domain; in development the local API's `/media` on any port). `transpilePackages` there compiles the shared package's TypeScript.
- Locally the API is reached at `API_INTERNAL_URL`, else `NEXT_PUBLIC_API_URL`, else `http://localhost:4000`. To try the production build: `PORT=3100 HOSTNAME=0.0.0.0 node .next/standalone/apps/shop-3ag-education/server.js` after a build (with `HOSTNAME=127.0.0.1` pages hung in such a run; the production build refuses to resize images from the local API, a private address).
- Tests: Vitest for `lib/` (`pnpm test`); pages are checked in the browser against the local API.
- In Docker and on FlyWP this app is the `storefront` target and service (the name the domain is set up for).
- Route groups (no part of the address): `app/[lang]/(catalog)/` holds `/products` and `/c/…` under a layout with the shared `CatalogFrame`, and `app/[lang]/account/(member)/` the signed-in account's pages (`/account`, `/orders`, `/orders/[id]`, `/organization`, `/addresses`, `/team`, `/profile`) under `AccountFrame`; those pages don't wrap themselves in `PageFrame`, their layout does.
- Checkout: `/checkout` and `/account/orders/[id]` are the shared screens; the cart's button leads there. Orders need the shop to have Stripe among its payment methods (admin) and its Stripe keys on the API.
- Not built yet: brand pages, other languages, wishlist, price filters, the legal pages, about, blog, Child-Aid Papua, a contact form.
