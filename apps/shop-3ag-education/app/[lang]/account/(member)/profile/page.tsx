import {
  accountMetadata,
  AccountScreen,
} from '@ecomshop/storefront/screens/account';
import { SHOP_KEY } from '@/lib/shop';

type Props = PageProps<'/[lang]/account/profile'>;

export function generateMetadata({ params }: Props) {
  return accountMetadata(SHOP_KEY, params, 'profile');
}

export default function Page({ params }: Props) {
  return <AccountScreen shopKey={SHOP_KEY} params={params} section="profile" />;
}
