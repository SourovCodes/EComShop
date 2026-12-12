import {
  brandsMetadata,
  BrandsScreen,
} from '@ecomshop/storefront/screens/brands';
import { PageFrame } from '@/components/page-frame';
import { brandsPage } from '@/content/home';
import { SHOP_KEY } from '@/lib/shop';

export function generateMetadata({ params }: PageProps<'/[lang]/brands'>) {
  return brandsMetadata(SHOP_KEY, params);
}

export default function Page(props: PageProps<'/[lang]/brands'>) {
  return (
    <PageFrame>
      <BrandsScreen
        shopKey={SHOP_KEY}
        {...props}
        title={brandsPage.title}
        intro={<p lang="de">{brandsPage.text}</p>}
      />
    </PageFrame>
  );
}
