import { isAdmin, useAdmin } from '@/lib/access';
import { useSuspenseQuery } from '@tanstack/react-query';
import { type Product, productText } from '@ecomshop/shared';
import { Link, createFileRoute } from '@tanstack/react-router';
import { useCallback, useRef } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { ProductForm } from '@/components/products/product-form';
import { ProductTranslations } from '@/components/products/product-translations';
import {
  KontorProductImages,
  ProductImages,
} from '@/components/products/product-images';
import {
  loadOrNotFound,
  productQuery,
  shopTypeCountsQuery,
} from '@/lib/catalog';
import { loadAllCategories } from '@/lib/categories';
import { productImagesQuery } from '@/lib/product-images';
import { queryClient } from '@/lib/query-client';

export const Route = createFileRoute('/_app/products/$productId')({
  // Always fresh, not from the cache: the form saves every field, so an
  // old copy would write old values (e.g. stock) back.
  // The images too, fetched alongside; the loader's data stays the product
  // (the breadcrumb reads it).
  loader: ({ params }) =>
    loadOrNotFound(async () => {
      const [product] = await Promise.all([
        queryClient.fetchQuery({
          ...productQuery(params.productId),
          staleTime: 0,
        }),
        queryClient.fetchQuery({
          ...productImagesQuery(params.productId),
          staleTime: 0,
        }),
        // For the Categories card.
        loadAllCategories(),
        // For "Can it be bought?".
        queryClient.ensureQueryData(shopTypeCountsQuery()),
      ]);
      return product;
    }),
  notFoundComponent: () => (
    <PageHeader
      title="Product not found"
      description={
        <Link to="/products" className="underline">
          Back to products
        </Link>
      }
    />
  ),
  staticData: {
    section: 'products',
    crumb: (data) => productText(data as Product, 'b2c').name,
  },
  component: EditProductPage,
});

function EditProductPage() {
  const { productId } = Route.useParams();
  const { data: product } = useSuspenseQuery(productQuery(productId));
  const admin = isAdmin(useAdmin());
  // Unsaved translations, so the form's question before leaving covers them.
  const translationsDirty = useRef(false);
  const setTranslationsDirty = useCallback((dirty: boolean) => {
    translationsDirty.current = dirty;
  }, []);

  // key: start fresh if the URL switches to another product.
  return (
    <ProductForm
      key={product.id}
      product={product}
      unsavedElsewhere={() => translationsDirty.current}
      translations={
        // Kontor products too: Kontor owns only the German texts.
        <ProductTranslations
          key={`translations-${product.id}`}
          productId={product.id}
          readOnly={!admin}
          onDirtyChange={setTranslationsDirty}
        />
      }
      images={
        // A Kontor product's images come from Kontor: shown, not edited;
        // so are every product's for a shop manager.
        product.inKontor === null && admin ? (
          <ProductImages key={`images-${product.id}`} productId={product.id} />
        ) : (
          <KontorProductImages
            productId={product.id}
            fromKontor={product.inKontor !== null}
          />
        )
      }
    />
  );
}
