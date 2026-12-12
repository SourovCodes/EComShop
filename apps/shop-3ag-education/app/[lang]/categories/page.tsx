import {
  categoriesMetadata,
  CategoriesScreen,
} from '@ecomshop/storefront/screens/categories';
import { PageFrame } from '@/components/page-frame';
import { SHOP_KEY } from '@/lib/shop';

// Shared with every shop's storefront; copy the screen here to change it
// for this shop only.

export function generateMetadata({ params }: PageProps<'/[lang]/categories'>) {
  return categoriesMetadata(SHOP_KEY, params);
}

export default function Page({ params }: PageProps<'/[lang]/categories'>) {
  return (
    <PageFrame>
      <CategoriesScreen shopKey={SHOP_KEY} params={params} />
    </PageFrame>
  );
}
