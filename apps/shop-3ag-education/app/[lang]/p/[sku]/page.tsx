import {
  productMetadata,
  ProductScreen,
} from '@ecomshop/storefront/screens/product';
import { PageFrame } from '@/components/page-frame';
import { ProductActions, ProductPromises } from '@/components/product-extras';
import { SHOP_KEY, shopSettings } from '@/lib/shop';
import { shopTexts } from '@/lib/texts';

type Props = PageProps<'/[lang]/p/[sku]'>;

export function generateMetadata({ params }: Props) {
  return productMetadata(SHOP_KEY, params);
}

// The shared product page, with this shop's ways to ask about a product
// and its promises.
export default function Page({ params }: Props) {
  return (
    <PageFrame>
      <ProductScreen
        shopKey={SHOP_KEY}
        params={params}
        actions={(product, { shop, language }) => (
          <ProductActions
            product={product}
            settings={shopSettings(shop)}
            st={shopTexts(language)}
          />
        )}
        aside={(_, { shop, language }) => (
          <ProductPromises
            settings={shopSettings(shop)}
            st={shopTexts(language)}
          />
        )}
      />
    </PageFrame>
  );
}
