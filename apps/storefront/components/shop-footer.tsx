import type { StorefrontShop } from '@ecomshop/shared';
import type { ComponentType } from 'react';
import type { Texts } from '@/lib/i18n';

export type FooterProps = { shop: StorefrontShop; t: Texts };

function DefaultFooter({ shop, t }: FooterProps) {
  return (
    <footer className="mt-16 border-t border-neutral-200">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap justify-between gap-2 px-4 py-6 text-sm text-neutral-500">
        <span>{shop.name}</span>
        {shop.pricesShown && <span>{t.pricesNote(shop.pricesIncludeVat)}</span>}
      </div>
    </footer>
  );
}

/** The coded footer designs a shop can pick (its `footerVariant`). */
const FOOTERS: Record<string, ComponentType<FooterProps>> = {
  default: DefaultFooter,
};

export function ShopFooter(props: FooterProps) {
  const Footer = FOOTERS[props.shop.footerVariant] ?? DefaultFooter;
  return <Footer {...props} />;
}
