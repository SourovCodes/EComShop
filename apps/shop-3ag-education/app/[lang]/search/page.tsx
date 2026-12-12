import {
  searchMetadata,
  SearchScreen,
} from '@ecomshop/storefront/screens/search';
import { PageFrame } from '@/components/page-frame';
import { SHOP_KEY } from '@/lib/shop';

export function generateMetadata({ params }: PageProps<'/[lang]/search'>) {
  return searchMetadata(SHOP_KEY, params);
}

export default function Page(props: PageProps<'/[lang]/search'>) {
  return (
    <PageFrame>
      <SearchScreen shopKey={SHOP_KEY} {...props} />
    </PageFrame>
  );
}
