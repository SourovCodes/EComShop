import {
  productsMetadata,
  ProductsScreen,
} from '@ecomshop/storefront/screens/products';
import { PageFrame } from '@/components/page-frame';
import { SHOP_KEY } from '@/lib/shop';

// Shared with every shop's storefront; copy the screen here to change it
// for this shop only.

export function generateMetadata({ params }: PageProps<'/[lang]/products'>) {
  return productsMetadata(SHOP_KEY, params);
}

export default function Page(props: PageProps<'/[lang]/products'>) {
  return (
    <PageFrame>
      <ProductsScreen shopKey={SHOP_KEY} {...props} />
    </PageFrame>
  );
}
