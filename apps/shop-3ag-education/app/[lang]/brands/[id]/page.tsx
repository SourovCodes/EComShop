import {
  brandMetadata,
  BrandScreen,
} from '@ecomshop/storefront/screens/brands';
import { PageFrame } from '@/components/page-frame';
import { SHOP_KEY } from '@/lib/shop';

type Props = PageProps<'/[lang]/brands/[id]'>;

export function generateMetadata({ params }: Props) {
  return brandMetadata(SHOP_KEY, params);
}

export default function Page(props: Props) {
  return (
    <PageFrame>
      <BrandScreen shopKey={SHOP_KEY} {...props} />
    </PageFrame>
  );
}
