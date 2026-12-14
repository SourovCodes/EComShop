import {
  productsMetadata,
  ProductsScreen,
} from '@ecomshop/storefront/screens/products';
import { SHOP_KEY } from '@/lib/shop';

// Shared with every shop's storefront; copy the screen here to change it
// for this shop only.

export function generateMetadata({ params }: PageProps<'/[lang]/products'>) {
  return productsMetadata(SHOP_KEY, params);
}

export default function Page(props: PageProps<'/[lang]/products'>) {
  return <ProductsScreen shopKey={SHOP_KEY} {...props} />;
}
