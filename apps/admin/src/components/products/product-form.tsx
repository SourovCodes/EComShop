import { useState } from 'react';
import { useForm, useStore } from '@tanstack/react-form';
import { useNavigate } from '@tanstack/react-router';
import {
  htmlTextLength,
  type Product,
  type ProductInput,
  productInputSchema,
  SHORT_DESCRIPTION_MAX_TEXT,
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
import { saveProduct } from '@/lib/catalog';
import { api } from '@/lib/api';
import { mergeCategoryIds } from './category-ids';
import { ProductCategories } from './product-categories';
import { SHOP_TYPE_LABELS } from '@/lib/labels';
import { Link } from '@tanstack/react-router';
import { toast } from 'sonner';
import { lastListSearch } from '@/components/products/product-list';

const noText = { b2c: '', b2b: '', edu: '' };

const emptyProduct: ProductInput = {
  sku: '',
  name: noText,
  shortDescription: noText,
  longDescription: noText,
  prices: { b2c: null, b2b: null, edu: null },
  stock: 0,
  active: false,
  categoryIds: [],
};

/** Create a product (no `product`) or edit one. */
export function ProductForm({ product }: { product?: Product }) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<ShopType>('b2c');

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
          categoryIds: product.categoryIds,
        }
      : emptyProduct,
    validators: {
      onChange: productInputSchema,
      // Saving is the last check: the server may still refuse the SKU.
      onSubmitAsync: async ({ value }) => {
        try {
          const input = productInputSchema.parse(value);
          if (product) {
            // Keep links made elsewhere since the page opened (the category
            // panel saves at once): apply only this form's changes.
            const current = await api<Product>(
              `/products/${encodeURIComponent(product.id)}`,
            );
            input.categoryIds = mergeCategoryIds(
              product.categoryIds,
              input.categoryIds,
              current.categoryIds,
            );
          }
          await saveProduct(input, product?.id);
          return undefined;
        } catch (error) {
          return isConflict(error)
            ? { fields: { sku: error.message } }
            : { form: saveErrorMessage(error), fields: {} };
        }
      },
    },
    // Show the first version whose fields hold an error (e.g. no title),
    // then bring the first field with an error into view: Save may have
    // been pressed in the sticky bar, far from it.
    onSubmitInvalid: ({ formApi }) => {
      const first = SHOP_TYPES.find((type) =>
        showsError(formApi.state.fieldMeta, type, true),
      );
      if (first) setTab(first);
      requestAnimationFrame(() => {
        const field = document.querySelector<HTMLElement>(
          'form [aria-invalid="true"]',
        );
        field?.scrollIntoView({ block: 'center' });
        field?.focus({ preventScroll: true });
      });
    },
    onSubmit: async () => {
      markSaved();
      toast.success(product ? 'Product saved' : 'Product created');
      await navigate({ to: '/products', search: lastListSearch() });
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
            {/* A taken SKU is reported by the server on save (409). */}
            <form.Field name="sku">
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
                      Letters, digits, dashes and underscores, e.g. NB-A5_DOT.
                    </FieldDescription>
                    <FieldError errors={errors} />
                  </Field>
                );
              }}
            </form.Field>

            <FieldSet>
              <FieldLegend>Title and descriptions</FieldLegend>
              <FieldDescription>
                One version per shop type, with a title in at least one. A field
                left empty shows the first filled version: B2C, then B2B, then
                Edu.
              </FieldDescription>
              <ShallowSubscribe
                // Only what the tabs show, as flat values compared one by
                // one: this part re-renders when one of them changes, not
                // on every key typed anywhere in the form.
                store={form.store}
                selector={(state: typeof form.state) => {
                  const shown = state.submissionAttempts > 0;
                  const { name, shortDescription, longDescription } =
                    state.values;
                  return {
                    // What an empty field shows instead.
                    shownName: firstFilled(name),
                    shortFrom: firstFilledType(shortDescription),
                    longFrom: firstFilledType(longDescription),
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
                            // B2C is what empty fields show first, so only
                            // B2B and Edu get the "own text" dot.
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
                                  </FieldLabel>
                                  <Input
                                    id={field.name}
                                    value={field.state.value}
                                    placeholder={tabState.shownName}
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
                                  <FieldLabel
                                    id={`${field.name}-label`}
                                    onClick={() =>
                                      document
                                        .getElementById(field.name)
                                        ?.focus()
                                    }
                                  >
                                    Short description
                                  </FieldLabel>
                                  <RichTextEditor
                                    id={field.name}
                                    labelId={`${field.name}-label`}
                                    size="small"
                                    value={field.state.value}
                                    onChange={field.handleChange}
                                    onBlur={field.handleBlur}
                                    invalid={errors.length > 0}
                                  />
                                  <FieldDescription>
                                    For product lists, up to{' '}
                                    {SHORT_DESCRIPTION_MAX_TEXT} characters (
                                    {htmlTextLength(field.state.value)} used).
                                    <FallbackNote
                                      empty={field.state.value === ''}
                                      from={tabState.shortFrom}
                                    />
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
                                    <FallbackNote
                                      empty={field.state.value === ''}
                                      from={tabState.longFrom}
                                    />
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
                Each shop sells at the price for its type. Left empty, shops of
                that type show the product, but it can&rsquo;t be bought.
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

            {/* Stays in view at the bottom while the long form scrolls, with
                a failed save's message, so it shows wherever Save was pressed. */}
            <FieldSet>
              <FieldLegend>Categories</FieldLegend>
              <FieldDescription>
                Where each shop lists it. Saved with the rest.
              </FieldDescription>
              <form.Field name="categoryIds">
                {(field) => (
                  <ProductCategories
                    value={field.state.value}
                    onChange={(ids) => field.handleChange(ids)}
                  />
                )}
              </form.Field>
            </FieldSet>

            <div className="sticky bottom-0 z-10 -mx-6 space-y-2 border-t bg-background/95 px-6 py-3 backdrop-blur supports-backdrop-filter:bg-background/80">
              <form.Subscribe selector={(state) => state.errorMap.onSubmit}>
                {(error) => <FormError error={error} />}
              </form.Subscribe>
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
                  search={lastListSearch()}
                  className={buttonVariants({ variant: 'outline' })}
                >
                  Cancel
                </Link>
              </div>
            </div>
          </FieldGroup>
        )}
      </form.Subscribe>
    </form>
  );
}

/** A B2B or Edu version with any text of its own (title or descriptions). */
function hasOwnText(values: ProductInput, type: ShopType) {
  return Boolean(
    values.name[type] ||
    values.shortDescription[type] ||
    values.longDescription[type],
  );
}

/** The first filled version, in the order empty fields fall back to. */
function firstFilledType(versions: Record<ShopType, string>) {
  // Trimmed, as the schema stores it: a title of spaces counts as empty.
  return SHOP_TYPES.find((type) => versions[type].trim() !== '');
}

function firstFilled(versions: Record<ShopType, string>) {
  const type = firstFilledType(versions);
  return type ? versions[type] : undefined;
}

/** Says which version an empty description shows. */
function FallbackNote({ empty, from }: { empty: boolean; from?: ShopType }) {
  if (!empty || !from) return null;
  return <> Left empty, the {SHOP_TYPE_LABELS[from]} version is shown.</>;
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
