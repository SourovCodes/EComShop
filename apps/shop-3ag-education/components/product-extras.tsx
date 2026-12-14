import type { StorefrontProduct } from '@ecomshop/shared';
import { phoneHref, type Contact } from '@/lib/shop';
import type { ShopTexts } from '@/lib/texts';
import { MailIcon, PhoneIcon, ShieldIcon, SparkIcon, ChatIcon } from './icons';

/**
 * Under a product's price: ask about it by email (subject filled in) or
 * call. There is no cart yet, so this is how an order starts for now.
 */
export function ProductActions({
  product,
  contact,
  st,
}: {
  product: StorefrontProduct;
  contact: Contact;
  st: ShopTexts;
}) {
  const subject = encodeURIComponent(
    st.inquirySubject(product.name, product.sku),
  );
  return (
    <div>
      <div className="flex flex-col gap-2.5 sm:flex-row">
        {contact.email && (
          <a
            href={`mailto:${contact.email}?subject=${subject}`}
            className="bg-primary hover:bg-primary-strong inline-flex h-12 shrink-0 items-center sm:flex-1 justify-center gap-2 rounded-full px-6 text-[15px] font-semibold text-white transition-colors"
          >
            <MailIcon className="size-5" />
            {st.inquiry}
          </a>
        )}
        {contact.phone && (
          <a
            href={phoneHref(contact.phone)}
            className="text-heading ring-line hover:ring-heading inline-flex h-12 items-center justify-center gap-2 rounded-full bg-white px-6 text-[15px] font-semibold ring-1 transition"
          >
            <PhoneIcon className="size-5" />
            {st.call}
          </a>
        )}
      </div>
      <p className="text-muted mt-2.5 text-xs">{st.inquiryHint}</p>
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
