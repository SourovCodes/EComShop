import {
  categoryMetadata,
  CategoryScreen,
} from '@ecomshop/storefront/screens/category';
import { PageFrame } from '@/components/page-frame';
import { SHOP_KEY } from '@/lib/shop';

type Props = PageProps<'/[lang]/c/[...slugs]'>;

export function generateMetadata({ params }: Props) {
  return categoryMetadata(SHOP_KEY, params);
}

export default function Page(props: Props) {
  return (
    <PageFrame>
      <CategoryScreen shopKey={SHOP_KEY} {...props} />
    </PageFrame>
  );
}
