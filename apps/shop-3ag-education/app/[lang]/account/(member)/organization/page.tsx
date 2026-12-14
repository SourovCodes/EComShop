import {
  accountMetadata,
  AccountScreen,
} from '@ecomshop/storefront/screens/account';
import { SHOP_KEY } from '@/lib/shop';

type Props = PageProps<'/[lang]/account/organization'>;

export function generateMetadata({ params }: Props) {
  return accountMetadata(SHOP_KEY, params, 'organization');
}

export default function Page({ params }: Props) {
  return (
    <AccountScreen shopKey={SHOP_KEY} params={params} section="organization" />
  );
}
