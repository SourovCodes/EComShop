import {
  accountMetadata,
  AccountScreen,
} from '@ecomshop/storefront/screens/account';
import { PageFrame } from '@/components/page-frame';
import { SHOP_KEY } from '@/lib/shop';

type Props = PageProps<'/[lang]/account'>;

export function generateMetadata({ params }: Props) {
  return accountMetadata(SHOP_KEY, params);
}

// The signed-in customer's account (shared); sign-in without a session.
export default function Page({ params }: Props) {
  return (
    <PageFrame>
      <AccountScreen shopKey={SHOP_KEY} params={params} />
    </PageFrame>
  );
}
