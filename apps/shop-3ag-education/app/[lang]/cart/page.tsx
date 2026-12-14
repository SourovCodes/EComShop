import { cartMetadata, CartScreen } from '@ecomshop/storefront/screens/cart';
import Link from 'next/link';
import { PageFrame } from '@/components/page-frame';
import { SHOP_KEY } from '@/lib/shop';

type Props = PageProps<'/[lang]/cart'>;

export function generateMetadata({ params }: Props) {
  return cartMetadata(SHOP_KEY, params);
}

// The shared cart page; under the total, the way to the checkout.
export default function Page({ params }: Props) {
  return (
    <PageFrame>
      <CartScreen
        shopKey={SHOP_KEY}
        params={params}
        next={({ language, t }) => (
          <Link
            href={`/${language}/checkout`}
            className="btn-block btn-block-primary flex h-14 items-center justify-center rounded-full text-lg font-extrabold"
          >
            {t.account.checkout}
          </Link>
        )}
      />
    </PageFrame>
  );
}
