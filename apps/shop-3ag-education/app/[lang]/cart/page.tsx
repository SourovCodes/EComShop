import { cartMetadata, CartScreen } from '@ecomshop/storefront/screens/cart';
import Link from 'next/link';
import { PageFrame } from '@/components/page-frame';
import { CONTACT, phoneHref, SHOP_KEY } from '@/lib/shop';
import { shopTexts } from '@/lib/texts';

type Props = PageProps<'/[lang]/cart'>;

export function generateMetadata({ params }: Props) {
  return cartMetadata(SHOP_KEY, params);
}

// The shared cart page. There is no checkout yet: under the total this
// shop says so and offers a call instead.
export default function Page({ params }: Props) {
  return (
    <PageFrame>
      <CartScreen
        shopKey={SHOP_KEY}
        params={params}
        next={({ language, t }) => {
          const st = shopTexts(language);
          return (
            <>
              <p className="text-muted text-sm">{st.checkoutSoon}</p>
              <p className="text-muted mt-2 text-sm">
                <Link
                  href={`/${language}/account`}
                  className="text-primary font-bold underline-offset-4 hover:underline"
                >
                  {t.account.account}
                </Link>
              </p>
              <a
                href={phoneHref(CONTACT.phone)}
                className="btn-block text-heading border-line mt-4 flex h-12 items-center justify-center rounded-full border-2 bg-white font-extrabold"
              >
                {st.call}: {CONTACT.phone}
              </a>
            </>
          );
        }}
      />
    </PageFrame>
  );
}
