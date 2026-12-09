import { useForm } from '@tanstack/react-form';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  type Product,
  type ProductInput,
  productInputSchema,
} from '@ecomshop/shared';
import { PRICES_INCLUDE_VAT, SHOP_TYPES } from '@ecomshop/shared/constants';
import { visibleErrors } from '@/components/forms/field-errors';
import { FormError } from '@/components/forms/form-error';
import { isConflict, saveErrorMessage } from '@/components/forms/save-error';
import { useLeaveGuard } from '@/components/forms/use-leave-guard';
import { PriceInput } from '@/components/forms/price-input';
import { Button, buttonVariants } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { productsQuery, saveProduct, shopsQuery } from '@/lib/catalog';
import { SHOP_TYPE_LABELS } from '@/lib/labels';
import { Link } from '@tanstack/react-router';

const emptyProduct: ProductInput = {
  sku: '',
  name: '',
  description: '',
  prices: { b2c: Number.NaN, b2b: Number.NaN, edu: Number.NaN },
  stock: 0,
  shopIds: [],
};

/** Create a product (no `product`) or edit one. */
export function ProductForm({ product }: { product?: Product }) {
  const navigate = useNavigate();
  const { data: products } = useSuspenseQuery(productsQuery());
  const { data: shops } = useSuspenseQuery(shopsQuery());
  const { data: archivedShops } = useSuspenseQuery(shopsQuery('archived'));

  // Active shops can be ticked. Archived shops this product is already in
  // stay listed so they can be unticked (they can't get new products), and
  // so do ids of shops that no longer exist.
  const linked = product?.shopIds ?? [];
  const shopOptions = [
    ...shops.map((shop) => ({
      id: shop.id,
      label: shop.name,
      hint: SHOP_TYPE_LABELS[shop.type],
      known: true,
    })),
    ...archivedShops
      .filter((shop) => linked.includes(shop.id))
      .map((shop) => ({
        id: shop.id,
        label: shop.name,
        hint: 'archived',
        known: true,
      })),
    ...linked
      .filter(
        (id) => ![...shops, ...archivedShops].some((shop) => shop.id === id),
      )
      .map((id) => ({ id, label: 'Unknown shop', hint: id, known: false })),
  ];

  const form = useForm({
    defaultValues: product
      ? {
          sku: product.sku,
          name: product.name,
          description: product.description,
          prices: product.prices,
          stock: product.stock,
          shopIds: product.shopIds,
        }
      : emptyProduct,
    validators: {
      onChange: productInputSchema,
      // Saving is the last check: the server may still refuse the SKU.
      onSubmitAsync: async ({ value }) => {
        try {
          await saveProduct(productInputSchema.parse(value), product?.id);
          return undefined;
        } catch (error) {
          return isConflict(error)
            ? { fields: { sku: error.message } }
            : { form: saveErrorMessage(error), fields: {} };
        }
      },
    },
    onSubmit: async () => {
      markSaved();
      await navigate({ to: '/products' });
    },
  });

  const { markSaved } = useLeaveGuard(() => form.state.isDirty);
  return (
    <form
      noValidate
      className="max-w-2xl"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.Subscribe selector={(state) => state.submissionAttempts > 0}>
        {(submitted) => (
          <FieldGroup>
            <form.Field name="name">
              {(field) => {
                const errors = visibleErrors(field.state.meta, submitted);
                return (
                  <Field data-invalid={errors.length > 0}>
                    <FieldLabel htmlFor={field.name}>Name</FieldLabel>
                    <Input
                      id={field.name}
                      value={field.state.value}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                      onBlur={field.handleBlur}
                      aria-invalid={errors.length > 0}
                    />
                    <FieldError errors={errors} />
                  </Field>
                );
              }}
            </form.Field>

            <form.Field
              name="sku"
              validators={{
                // Only active products must have distinct SKUs (the API's
                // rule), so an archived one may keep a SKU taken meanwhile.
                onChange: ({ value }) =>
                  !product?.archivedAt &&
                  products.some(
                    (other) =>
                      other.id !== product?.id &&
                      other.sku === value.trim().toUpperCase(),
                  )
                    ? 'Another product already uses this SKU'
                    : undefined,
              }}
            >
              {(field) => {
                const errors = visibleErrors(field.state.meta, submitted);
                return (
                  <Field data-invalid={errors.length > 0}>
                    <FieldLabel htmlFor={field.name}>SKU</FieldLabel>
                    <Input
                      id={field.name}
                      className="font-mono uppercase"
                      autoComplete="off"
                      value={field.state.value}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                      onBlur={field.handleBlur}
                      aria-invalid={errors.length > 0}
                    />
                    <FieldDescription>
                      Letters and digits with single dashes, e.g. NB-A5-DOT.
                    </FieldDescription>
                    <FieldError errors={errors} />
                  </Field>
                );
              }}
            </form.Field>

            <form.Field name="description">
              {(field) => {
                const errors = visibleErrors(field.state.meta, submitted);
                return (
                  <Field data-invalid={errors.length > 0}>
                    <FieldLabel htmlFor={field.name}>Description</FieldLabel>
                    <Textarea
                      id={field.name}
                      rows={4}
                      value={field.state.value}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                      onBlur={field.handleBlur}
                      aria-invalid={errors.length > 0}
                    />
                    <FieldError errors={errors} />
                  </Field>
                );
              }}
            </form.Field>

            <FieldSet>
              <FieldLegend>Prices</FieldLegend>
              <FieldDescription>
                Each shop sells at the price for its type.
              </FieldDescription>
              <div className="grid gap-4 sm:grid-cols-3">
                {SHOP_TYPES.map((type) => (
                  <form.Field key={type} name={`prices.${type}`}>
                    {(field) => {
                      const errors = visibleErrors(field.state.meta, submitted);
                      return (
                        <Field data-invalid={errors.length > 0}>
                          <FieldLabel htmlFor={field.name}>
                            {SHOP_TYPE_LABELS[type]}{' '}
                            <span className="font-normal text-muted-foreground">
                              {PRICES_INCLUDE_VAT[type]
                                ? 'incl. VAT'
                                : 'excl. VAT'}
                            </span>
                          </FieldLabel>
                          <PriceInput
                            id={field.name}
                            value={field.state.value}
                            invalid={errors.length > 0}
                            onChange={field.handleChange}
                            onBlur={field.handleBlur}
                          />
                          <FieldError errors={errors} />
                        </Field>
                      );
                    }}
                  </form.Field>
                ))}
              </div>
            </FieldSet>

            <form.Field name="stock">
              {(field) => {
                const errors = visibleErrors(field.state.meta, submitted);
                return (
                  <Field data-invalid={errors.length > 0} className="max-w-40">
                    <FieldLabel htmlFor={field.name}>Stock</FieldLabel>
                    <Input
                      id={field.name}
                      type="number"
                      min={0}
                      step={1}
                      className="tabular-nums"
                      // Stop the mouse wheel from changing the number while scrolling.
                      onWheel={(event) => event.currentTarget.blur()}
                      value={
                        Number.isNaN(field.state.value) ? '' : field.state.value
                      }
                      onChange={(event) =>
                        field.handleChange(
                          event.target.value === ''
                            ? Number.NaN
                            : event.target.valueAsNumber,
                        )
                      }
                      onBlur={field.handleBlur}
                      aria-invalid={errors.length > 0}
                    />
                    <FieldDescription>Shared by all shops.</FieldDescription>
                    <FieldError errors={errors} />
                  </Field>
                );
              }}
            </form.Field>

            <form.Field name="shopIds">
              {(field) => (
                <FieldSet>
                  <FieldLegend variant="label">Active in</FieldLegend>
                  <FieldDescription>
                    Leave all unticked to hide the product everywhere.
                  </FieldDescription>
                  <FieldGroup data-slot="checkbox-group" className="gap-3">
                    {shopOptions.map((option) => {
                      const checked = field.state.value.includes(option.id);
                      return (
                        <Field key={option.id} orientation="horizontal">
                          <Checkbox
                            id={`shop-${option.id}`}
                            checked={checked}
                            onCheckedChange={(next) =>
                              field.handleChange(
                                next
                                  ? [...field.state.value, option.id]
                                  : field.state.value.filter(
                                      (id) => id !== option.id,
                                    ),
                              )
                            }
                          />
                          <FieldLabel
                            htmlFor={`shop-${option.id}`}
                            className={
                              option.known
                                ? 'font-normal'
                                : 'font-normal text-muted-foreground'
                            }
                          >
                            {option.label}
                            <span className="text-muted-foreground">
                              ({option.hint})
                            </span>
                          </FieldLabel>
                        </Field>
                      );
                    })}
                  </FieldGroup>
                </FieldSet>
              )}
            </form.Field>

            <div className="flex gap-2">
              <form.Subscribe selector={(state) => state.isSubmitting}>
                {(isSubmitting) => (
                  <Button type="submit" disabled={isSubmitting}>
                    {product ? 'Save changes' : 'Create product'}
                  </Button>
                )}
              </form.Subscribe>
              <Link
                to="/products"
                className={buttonVariants({ variant: 'outline' })}
              >
                Cancel
              </Link>
            </div>
            <form.Subscribe selector={(state) => state.errorMap.onSubmit}>
              {(error) => <FormError error={error} />}
            </form.Subscribe>
          </FieldGroup>
        )}
      </form.Subscribe>
    </form>
  );
}
