import {
  checkoutMetadata,
  CheckoutScreen,
} from '@ecomshop/storefront/screens/checkout';
import { PageFrame } from '@/components/page-frame';
import { SHOP_KEY } from '@/lib/shop';

type Props = PageProps<'/[lang]/checkout'>;

export function generateMetadata({ params }: Props) {
  return checkoutMetadata(SHOP_KEY, params);
}

// The shared checkout: delivery address, then on to Stripe's payment page.
export default function Page({ params }: Props) {
  return (
    <PageFrame>
      <CheckoutScreen shopKey={SHOP_KEY} params={params} />
    </PageFrame>
  );
}
