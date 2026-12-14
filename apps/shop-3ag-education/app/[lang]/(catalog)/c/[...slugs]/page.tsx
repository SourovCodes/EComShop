import {
  categoryMetadata,
  CategoryScreen,
} from '@ecomshop/storefront/screens/category';
import { SHOP_KEY } from '@/lib/shop';

type Props = PageProps<'/[lang]/c/[...slugs]'>;

export function generateMetadata({ params }: Props) {
  return categoryMetadata(SHOP_KEY, params);
}

export default function Page(props: Props) {
  return <CategoryScreen shopKey={SHOP_KEY} {...props} />;
}
