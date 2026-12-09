import { useState } from 'react';
import { useForm, useStore } from '@tanstack/react-form';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  type Product,
  type ProductInput,
  productInputSchema,
} from '@ecomshop/shared';
import {
  PRICES_INCLUDE_VAT,
  SHOP_TYPES,
  type ShopType,
} from '@ecomshop/shared/constants';
import { visibleErrors } from '@/components/forms/field-errors';
import { FormError } from '@/components/forms/form-error';
import { isConflict, saveErrorMessage } from '@/components/forms/save-error';
import { useLeaveGuard } from '@/components/forms/use-leave-guard';
import { PriceInput } from '@/components/forms/price-input';
import { RichTextEditor } from '@/components/forms/rich-text-editor';
import { Button, buttonVariants } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { productsQuery, saveProduct } from '@/lib/catalog';
import { SHOP_TYPE_LABELS } from '@/lib/labels';
import { Link } from '@tanstack/react-router';

const noText = { b2c: '', b2b: '', edu: '' };

const emptyProduct: ProductInput = {
  sku: '',
  name: noText,
  shortDescription: noText,
  longDescription: noText,
  prices: { b2c: Number.NaN, b2b: Number.NaN, edu: Number.NaN },
  stock: 0,
  active: false,
};

/** Create a product (no `product`) or edit one. */
export function ProductForm({ product }: { product?: Product }) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<ShopType>('b2c');
  const { data: products } = useSuspenseQuery(productsQuery());

  const form = useForm({
    defaultValues: product
      ? {
          sku: product.sku,
          name: product.name,
          shortDescription: product.shortDescription,
          longDescription: product.longDescription,
          prices: product.prices,
          stock: product.stock,
          active: product.active,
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
    // Show the first version whose fields hold an error (e.g. no B2C title).
    onSubmitInvalid: ({ formApi }) => {
      const first = SHOP_TYPES.find((type) =>
        showsError(formApi.state.fieldMeta, type, true),
      );
      if (first) setTab(first);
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
            <form.Field
              name="sku"
              validators={{
                onChange: ({ value }) =>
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

            <FieldSet>
              <FieldLegend>Title and descriptions</FieldLegend>
              <FieldDescription>
                One version per shop type. B2B and Edu fields left empty show
                the B2C text.
              </FieldDescription>
              <ShallowSubscribe
                // Only what the tabs show, as flat values compared one by
                // one: this part re-renders when one of them changes, not
                // on every key typed anywhere in the form.
                store={form.store}
                selector={(state: typeof form.state) => {
                  const shown = state.submissionAttempts > 0;
                  return {
                    b2cName: state.values.name.b2c,
                    b2cShort: state.values.shortDescription.b2c,
                    b2cInvalid: showsError(state.fieldMeta, 'b2c', shown),
                    b2bInvalid: showsError(state.fieldMeta, 'b2b', shown),
                    eduInvalid: showsError(state.fieldMeta, 'edu', shown),
                    b2bOwn: hasOwnText(state.values, 'b2b'),
                    eduOwn: hasOwnText(state.values, 'edu'),
                  };
                }}
              >
                {(tabState) => (
                  <Tabs
                    value={tab}
                    onValueChange={(next) => setTab(next as ShopType)}
                  >
                    <TabsList>
                      {SHOP_TYPES.map((type) => (
                        <TabsTrigger key={type} value={type}>
                          {SHOP_TYPE_LABELS[type]}
                          {tabState[`${type}Invalid`] ? (
                            <>
                              <span aria-hidden className="text-destructive">
                                !
                              </span>
                              <span className="sr-only">, has errors</span>
                            </>
                          ) : (
                            type !== 'b2c' &&
                            tabState[`${type}Own`] && (
                              <>
                                <span
                                  aria-hidden
                                  className="size-1.5 rounded-full bg-primary"
                                />
                                <span className="sr-only">
                                  , has its own text
                                </span>
                              </>
                            )
                          )}
                        </TabsTrigger>
                      ))}
                    </TabsList>
                    {SHOP_TYPES.map((type) => (
                      <TabsContent
                        key={type}
                        value={type}
                        // Hidden versions stay mounted, so the form keeps
                        // checking their fields (and marks their tab).
                        keepMounted
                        className="pt-2 [&[hidden]]:hidden"
                      >
                        <FieldGroup>
                          <form.Field name={`name.${type}`}>
                            {(field) => {
                              const errors = visibleErrors(
                                field.state.meta,
                                submitted,
                              );
                              return (
                                <Field data-invalid={errors.length > 0}>
                                  <FieldLabel htmlFor={field.name}>
                                    Title
                                    {type !== 'b2c' && <OptionalHint />}
                                  </FieldLabel>
                                  <Input
                                    id={field.name}
                                    value={field.state.value}
                                    placeholder={
                                      type === 'b2c'
                                        ? undefined
                                        : tabState.b2cName
                                    }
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

                          <form.Field name={`shortDescription.${type}`}>
                            {(field) => {
                              const errors = visibleErrors(
                                field.state.meta,
                                submitted,
                              );
                              return (
                                <Field data-invalid={errors.length > 0}>
                                  <FieldLabel htmlFor={field.name}>
                                    Short description
                                  </FieldLabel>
                                  <Textarea
                                    id={field.name}
                                    rows={2}
                                    maxLength={300}
                                    value={field.state.value}
                                    placeholder={
                                      type === 'b2c'
                                        ? undefined
                                        : tabState.b2cShort
                                    }
                                    onChange={(event) =>
                                      field.handleChange(event.target.value)
                                    }
                                    onBlur={field.handleBlur}
                                    aria-invalid={errors.length > 0}
                                  />
                                  <FieldDescription>
                                    Plain text for product lists, up to 300
                                    characters ({field.state.value.length}{' '}
                                    used).
                                  </FieldDescription>
                                  <FieldError errors={errors} />
                                </Field>
                              );
                            }}
                          </form.Field>

                          <form.Field name={`longDescription.${type}`}>
                            {(field) => {
                              const errors = visibleErrors(
                                field.state.meta,
                                submitted,
                              );
                              return (
                                <Field data-invalid={errors.length > 0}>
                                  {/* A label can't focus the editor (it's no form control), so
                                      a click does it instead; screen readers get the name
                                      through aria-labelledby. */}
                                  <FieldLabel
                                    id={`${field.name}-label`}
                                    onClick={() =>
                                      document
                                        .getElementById(field.name)
                                        ?.focus()
                                    }
                                  >
                                    Long description
                                  </FieldLabel>
                                  <RichTextEditor
                                    id={field.name}
                                    labelId={`${field.name}-label`}
                                    value={field.state.value}
                                    onChange={field.handleChange}
                                    onBlur={field.handleBlur}
                                    invalid={errors.length > 0}
                                  />
                                  <FieldDescription>
                                    Shown on the product page.
                                    {type !== 'b2c' &&
                                      ' Left empty, the B2C long description is shown.'}
                                  </FieldDescription>
                                  <FieldError errors={errors} />
                                </Field>
                              );
                            }}
                          </form.Field>
                        </FieldGroup>
                      </TabsContent>
                    ))}
                  </Tabs>
                )}
              </ShallowSubscribe>
            </FieldSet>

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

            <form.Field name="active">
              {(field) => (
                <Field orientation="horizontal">
                  <Switch
                    id={field.name}
                    checked={field.state.value}
                    onCheckedChange={(checked) => field.handleChange(checked)}
                  />
                  <FieldLabel htmlFor={field.name} className="font-normal">
                    Active
                    <span className="text-muted-foreground">
                      (sold in every shop)
                    </span>
                  </FieldLabel>
                </Field>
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

/** A B2B or Edu version that differs from B2C in any field. */
function hasOwnText(values: ProductInput, type: ShopType) {
  return Boolean(
    values.name[type] ||
    values.shortDescription[type] ||
    values.longDescription[type],
  );
}

function OptionalHint() {
  return (
    <span className="font-normal text-muted-foreground">(empty: uses B2C)</span>
  );
}

const TEXT_FIELDS = ['name', 'shortDescription', 'longDescription'] as const;

/**
 * Whether a version's title or descriptions show an error, by the fields'
 * own rule (visibleErrors): once left or after a save attempt, not while
 * a new form is still being filled in.
 */
function showsError(
  fieldMeta: Partial<
    Record<string, { isBlurred: boolean; errors: unknown[] } | undefined>
  >,
  type: ShopType,
  submitted: boolean,
): boolean {
  return TEXT_FIELDS.some((key) => {
    const meta = fieldMeta[`${key}.${type}`];
    return meta ? visibleErrors(meta, submitted).length > 0 : false;
  });
}

/**
 * Like form.Subscribe, but re-renders only when a value of the selected
 * object changes (form.Subscribe compares the object itself, which is new
 * every time).
 */
function ShallowSubscribe<State, Selected extends Record<string, unknown>>({
  store,
  selector,
  children,
}: {
  store: Parameters<typeof useStore<State, Selected>>[0];
  selector: (state: State) => Selected;
  children: (selected: Selected) => React.ReactNode;
}) {
  const selected = useStore(store, selector, (a, b) =>
    Object.keys(a).every((key) => Object.is(a[key], b[key])),
  );
  return children(selected);
}
