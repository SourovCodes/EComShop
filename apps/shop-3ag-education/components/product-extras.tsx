import type { StorefrontProduct } from '@ecomshop/shared';
import { AddToCart } from '@ecomshop/storefront/components/cart';
import type { Language, Texts } from '@ecomshop/storefront/lib/i18n';
import { phoneHref, type Contact } from '@/lib/shop';
import type { ShopTexts } from '@/lib/texts';
import { PhoneIcon, ShieldIcon, SparkIcon, ChatIcon } from './icons';

/**
 * Under a product's price: put it in the cart (when it has a price and is
 * in stock), or call. Paying online comes later, so the hint says how to
 * order until then.
 */
export function ProductActions({
  product,
  contact,
  language,
  t,
  st,
}: {
  product: StorefrontProduct;
  contact: Contact;
  language: Language;
  t: Texts;
  st: ShopTexts;
}) {
  const buyable = product.price !== null && product.inStock;
  return (
    <div>
      {buyable && (
        <AddToCart
          sku={product.sku}
          minQuantity={product.minQuantity}
          quantityStep={product.quantityStep}
          cartHref={`/${language}/cart`}
          buttonClassName="btn-block btn-block-primary bg-primary hover:bg-primary-strong rounded-full text-white"
          labels={{
            quantity: t.quantity,
            decrease: t.decrease,
            increase: t.increase,
            add: t.addToCart,
            added: t.addedToCart,
            toCart: t.toCart,
          }}
        />
      )}
      {contact.phone && (
        <a
          href={phoneHref(contact.phone)}
          className={`btn-block text-heading flex h-12 items-center justify-center gap-2 rounded-full bg-white px-6 font-extrabold ${buyable ? 'mt-4' : ''}`}
        >
          <PhoneIcon className="size-5" />
          {st.call}
        </a>
      )}
      <p className="text-muted mt-3.5 text-sm">{st.inquiryHint}</p>
    </div>
  );
}

/** Why buy here, in three short lines. */
export function ProductPromises({
  contact,
  st,
}: {
  contact: Contact;
  st: ShopTexts;
}) {
  const items = [
    { icon: <ShieldIcon className="size-5" />, text: st.guarantee },
    { icon: <SparkIcon className="size-5" />, text: st.pedagogical },
    {
      icon: <ChatIcon className="size-5" />,
      text: contact.phoneHours
        ? `${st.advice} · ${contact.phoneHours}`
        : st.advice,
    },
  ];
  return (
    <ul className="bg-surface rounded-card divide-line divide-y px-4 text-sm">
      {items.map((item) => (
        <li
          key={item.text}
          className="text-heading flex items-center gap-3 py-3"
        >
          <span className="text-primary">{item.icon}</span>
          {item.text}
        </li>
      ))}
    </ul>
  );
}
