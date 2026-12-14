import {
  AccountEntryScreen,
  accountMetadata,
} from '@ecomshop/storefront/screens/account';
import { PageFrame } from '@/components/page-frame';
import { SHOP_KEY } from '@/lib/shop';

type Props = PageProps<'/[lang]/account/forgot'>;

export function generateMetadata({ params }: Props) {
  return accountMetadata(SHOP_KEY, params, 'forgot');
}

export default function Page({ params }: Props) {
  return (
    <PageFrame>
      <AccountEntryScreen shopKey={SHOP_KEY} params={params} kind="forgot" />
    </PageFrame>
  );
}
