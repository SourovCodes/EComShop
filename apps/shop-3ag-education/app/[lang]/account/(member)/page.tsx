import {
  accountMetadata,
  AccountScreen,
} from '@ecomshop/storefront/screens/account';
import { SHOP_KEY } from '@/lib/shop';

type Props = PageProps<'/[lang]/account'>;

export function generateMetadata({ params }: Props) {
  return accountMetadata(SHOP_KEY, params, 'overview');
}

export default function Page({ params }: Props) {
  return (
    <AccountScreen shopKey={SHOP_KEY} params={params} section="overview" />
  );
}
