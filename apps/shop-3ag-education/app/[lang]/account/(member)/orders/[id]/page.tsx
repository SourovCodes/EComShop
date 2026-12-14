import {
  orderMetadata,
  OrderScreen,
} from '@ecomshop/storefront/screens/checkout';
import { SHOP_KEY } from '@/lib/shop';

type Props = PageProps<'/[lang]/account/orders/[id]'>;

export function generateMetadata({ params }: Props) {
  return orderMetadata(SHOP_KEY, params);
}

// One order (shared); Stripe sends the customer back here after paying.
export default function Page({ params, searchParams }: Props) {
  return (
    <OrderScreen
      shopKey={SHOP_KEY}
      params={params}
      searchParams={searchParams}
    />
  );
}
