import { isAdmin, useAdmin } from '@/lib/access';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useSuspenseQuery } from '@tanstack/react-query';
import { InfoIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useForm, useStore } from '@tanstack/react-form';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  htmlTextLength,
  type Product,
  type ProductInput,
  productInputSchema,
  productText,
  SHORT_DESCRIPTION_MAX_TEXT,
} from '@ecomshop/shared';
import {
  PRICES_INCLUDE_VAT,
  SHOP_TYPES,
  type ShopType,
} from '@ecomshop/shared/constants';
import { TINTED_PAGE } from '@/components/layout/tinted-page';
import { visibleErrors } from '@/components/forms/field-errors';
import { FormError } from '@/components/forms/form-error';
import { isConflict, saveErrorMessage } from '@/components/forms/save-error';
import { useLeaveGuard } from '@/components/forms/use-leave-guard';
import { PriceInput } from '@/components/forms/price-input';
import { RichTextEditor } from '@/components/forms/rich-text-editor';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  saveLocalCategories,
  saveProductCategories,
  saveProduct,
  shopTypeCountsQuery,
} from '@/lib/catalog';
import { Badge } from '@/components/ui/badge';
import { formatDateTime } from '@/lib/format';
import { api } from '@/lib/api';
import { mergeCategoryIds } from './category-ids';
import { ManufacturerPicker } from '@/components/manufacturers/manufacturer-picker';
import { ProductCategories } from './product-categories';
import { SHOP_TYPE_LABELS } from '@/lib/labels';
import { toast } from 'sonner';
import { LOW_STOCK } from '@ecomshop/shared';
import {
  buyableShops,
  SELL_STATE_LABELS,
  type SellState,
  sellStates,
} from './sell-state';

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
  manufacturerId: null,
  ean: '',
  mpn: '',
  minQuantity: null,
  quantityStep: null,
};

/**
 * Create a product (no `product`) or edit one: the whole page, with its
 * title and actions in a bar that stays in view. `images` goes in the left
 * column, under the texts (it saves on its own).
 */
export function ProductForm({
  product,
  translations,
  translationsDirty,
  images,
}: {
  product?: Product;
  /** The other languages' texts, under the German ones (saves on its own). */
  translations?: ReactNode;
  /** Whether `translations` has unsaved texts: leaving asks about them too. */
  translationsDirty?: () => boolean;
  images: ReactNode;
}) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<ShopType>('b2c');
  // From Kontor (the CRM): read-only here, apart from its categories made
  // here; Kontor's sync keeps it up to date.
  const fromKontor = product !== undefined && product.inKontor !== null;
  // A shop manager only changes its links to their shops' categories.
  const manager = !isAdmin(useAdmin());
  const readOnly = fromKontor || manager;
  // What the last save returned, for after handleSubmit.
  const savedProduct = useRef<Product | undefined>(undefined);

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
          manufacturerId: product.manufacturerId,
          ean: product.ean,
          mpn: product.mpn,
          minQuantity: product.minQuantity,
          quantityStep: product.quantityStep,
        }
      : emptyProduct,
    validators: {
      // A Kontor product's fields are shown as Kontor has them (its texts
      // may be longer than the form allows); only its categories made here
      // are saved.
      onChange: readOnly ? undefined : productInputSchema,
      // Saving is the last check: the server may still refuse the SKU.
      onSubmitAsync: async ({ value }) => {
        try {
          if (product && readOnly) {
            const current = await api<Product>(
              `/products/${encodeURIComponent(product.id)}`,
            );
            const save = manager ? saveProductCategories : saveLocalCategories;
            savedProduct.current = await save(
              product.id,
              mergeCategoryIds(
                product.categoryIds,
                value.categoryIds,
                current.categoryIds,
              ),
            );
            return undefined;
          }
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
          savedProduct.current = await saveProduct(input, product?.id);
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
  });

  // One question for the page, whichever part has unsaved changes.
  const { markSaved } = useLeaveGuard(
    () => form.state.isDirty || (translationsDirty?.() ?? false),
  );
  const { data: shopCounts } = useSuspenseQuery(shopTypeCountsQuery());

  // The editors don't follow outside changes to their value: a new key
  // remounts them after Discard and after a save (which may clean the HTML).
  const [editorsKey, setEditorsKey] = useState(0);

  // Puts edits back on top of the saved values, as unsaved changes.
  const applyEdits = (edits: Partial<ProductInput>) => {
    for (const [key, value] of Object.entries(edits)) {
      form.setFieldValue(key as keyof ProductInput, value as never);
    }
  };

  // Edits typed on the new-product page while it was being created: put
  // back once, on arrival, then the editors remount to show them (after
  // this render, as an effect mustn't set state synchronously).
  useEffect(() => {
    if (!product) return;
    const edits = takeCarriedEdits(product.id);
    if (!edits) return;
    applyEdits(edits);
    // No cleanup: in development StrictMode runs this twice, and only the
    // first run finds the edits.
    setTimeout(() => setEditorsKey((key) => key + 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async () => {
    // What is being saved, to tell afterwards what was typed while the
    // save was under way (and only that: the saved product may differ in
    // other ways, e.g. category links made elsewhere, cleaned HTML).
    const sent = form.state.values;
    await form.handleSubmit();
    const saved = savedProduct.current;
    savedProduct.current = undefined;
    if (!saved) return;
    const edits = editsSince(sent, form.state.values);
    if (product) {
      // Stay here, with the saved values as the new starting point.
      form.reset(formValues(saved));
      if (edits) {
        // Keep those edits on top, unsaved, and leave the editors alone:
        // they already show them.
        applyEdits(edits);
      } else {
        setEditorsKey((key) => key + 1);
      }
      toast.success('Product saved');
    } else {
      // On to the new product's own page, where images can be added; what
      // was typed meanwhile comes along, unsaved.
      if (edits) carryEdits(saved.id, edits);
      markSaved();
      toast.success('Product created');
      await navigate({
        to: '/products/$productId',
        params: { productId: saved.id },
      });
    }
  };
  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  });

  // ⌘S (Ctrl+S elsewhere) saves, as in other apps.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === 's'
      ) {
        // Never the browser's own Save dialog.
        event.preventDefault();
        if (form.state.isSubmitting) return;
        // Like the Save button: nothing to save on an unchanged product.
        if (product && !form.state.isDirty) return;
        // A side panel (an image's alt text) has its own Save, and so
        // has the translations card.
        if (
          event.target instanceof Element &&
          event.target.closest('[role="dialog"], [data-own-save]')
        ) {
          return;
        }
        void submitRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [form, product]);

  const discard = () => {
    form.reset();
    setEditorsKey((key) => key + 1);
  };

  return (
    <form
      noValidate
      className={TINTED_PAGE}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <form.Subscribe selector={(state) => state.submissionAttempts > 0}>
        {(submitted) => (
          <>
            {/* The title and the actions stay in view while the page scrolls,
                with a failed save's message under them. */}
            <div className="sticky top-0 z-20 -mx-6 -mt-6 mb-6 border-b bg-background/95 px-6 py-4 backdrop-blur supports-backdrop-filter:bg-background/80">
              <div className="mx-auto flex max-w-6xl flex-col gap-2 2xl:max-w-7xl">
                <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                  <div className="min-w-0 space-y-1">
                    <h1 className="truncate text-2xl font-semibold tracking-tight">
                      {product
                        ? productText(product, 'b2c').name
                        : 'New product'}
                    </h1>
                    <ShallowSubscribe
                      store={form.store}
                      selector={(state: typeof form.state) =>
                        sellInputs(state.values)
                      }
                    >
                      {(inputs) => (
                        <ProductSummary
                          sku={product?.sku}
                          active={inputs.active}
                          yours={manager}
                          counts={buyableShops(
                            sellStates(fromSellInputs(inputs)),
                            shopCounts,
                          )}
                        />
                      )}
                    </ShallowSubscribe>
                  </div>
                  <ShallowSubscribe
                    store={form.store}
                    selector={(state: typeof form.state) => ({
                      isDirty: state.isDirty,
                      isSubmitting: state.isSubmitting,
                    })}
                  >
                    {({ isDirty, isSubmitting }) => (
                      <div className="flex flex-wrap items-center gap-2">
                        {isDirty && (
                          <>
                            <span className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-400">
                              <span
                                aria-hidden
                                className="size-2 rounded-full bg-amber-500"
                              />
                              Unsaved changes
                            </span>
                            <Button
                              type="button"
                              variant="outline"
                              disabled={isSubmitting}
                              onClick={discard}
                            >
                              Discard
                            </Button>
                          </>
                        )}
                        <Button
                          type="submit"
                          // Nothing to save yet on an existing product.
                          disabled={isSubmitting || (product && !isDirty)}
                          title={`Save (${SAVE_KEYS})`}
                          aria-keyshortcuts={SAVE_SHORTCUT}
                        >
                          {product ? 'Save changes' : 'Create product'}
                          <kbd
                            aria-hidden
                            className="ml-1 rounded bg-primary-foreground/15 px-1.5 font-mono text-[11px] font-normal"
                          >
                            {SAVE_KEYS}
                          </kbd>
                        </Button>
                      </div>
                    )}
                  </ShallowSubscribe>
                </div>
                <form.Subscribe selector={(state) => state.errorMap.onSubmit}>
                  {(error) => <FormError error={error} />}
                </form.Subscribe>
              </div>
            </div>

            {product && fromKontor && (
              <KontorNote product={product} manager={manager} />
            )}
            {product && manager && !fromKontor && <ManagerNote />}

            {/* Left: what customers read and see. Right: how and where it
                sells. One column below xl, the right one after the left. */}
            <div className="mx-auto grid max-w-6xl items-start 2xl:max-w-7xl gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
              <div className="min-w-0 space-y-6">
                <Card>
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
                        nameFrom: firstFilledType(name),
                        shortFrom: firstFilledType(shortDescription),
                        longFrom: firstFilledType(longDescription),
                        b2cInvalid: showsError(state.fieldMeta, 'b2c', shown),
                        b2bInvalid: showsError(state.fieldMeta, 'b2b', shown),
                        eduInvalid: showsError(state.fieldMeta, 'edu', shown),
                        b2cOwn: hasOwnText(state.values, 'b2c'),
                        b2bOwn: hasOwnText(state.values, 'b2b'),
                        eduOwn: hasOwnText(state.values, 'edu'),
                      };
                    }}
                  >
                    {(tabState) => (
                      <Tabs
                        key={editorsKey}
                        value={tab}
                        onValueChange={(next) => setTab(next as ShopType)}
                        className="gap-4"
                      >
                        <CardHeader>
                          <CardTitle>Title and descriptions</CardTitle>
                          <CardDescription>
                            In German. One version per shop type, with a title
                            in at least one. An empty field shows the first
                            filled version: B2C, then B2B, then Edu.
                          </CardDescription>
                          <CardAction>
                            <TabsList aria-label="Shop type">
                              {SHOP_TYPES.map((type) => {
                                // The version an empty one falls back to.
                                const sources = tabState[`${type}Own`]
                                  ? []
                                  : fallbackSources(tabState);
                                const from =
                                  sources.length === 1
                                    ? SHOP_TYPE_LABELS[sources[0]]
                                    : sources.length > 1
                                      ? 'others'
                                      : undefined;
                                return (
                                  <TabsTrigger key={type} value={type}>
                                    {SHOP_TYPE_LABELS[type]}
                                    {tabState[`${type}Invalid`] ? (
                                      <>
                                        <span
                                          aria-hidden
                                          className="text-destructive"
                                        >
                                          !
                                        </span>
                                        <span className="sr-only">
                                          , has errors
                                        </span>
                                      </>
                                    ) : (
                                      from && (
                                        <span className="text-xs font-normal text-muted-foreground">
                                          uses {from}
                                        </span>
                                      )
                                    )}
                                  </TabsTrigger>
                                );
                              })}
                            </TabsList>
                          </CardAction>
                        </CardHeader>
                        <CardContent>
                          {SHOP_TYPES.map((type) => (
                            <TabsContent
                              key={type}
                              value={type}
                              // Hidden versions stay mounted, so the form keeps
                              // checking their fields (and marks their tab).
                              keepMounted
                              className="[&[hidden]]:hidden"
                            >
                              <fieldset disabled={readOnly} className="min-w-0">
                                <FieldGroup>
                                  {!readOnly &&
                                    !tabState[`${type}Own`] &&
                                    fallbackSources(tabState).length > 0 && (
                                      <p className="flex items-start gap-2 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
                                        <InfoIcon
                                          aria-hidden
                                          className="mt-0.5 size-4 shrink-0"
                                        />
                                        <span>
                                          {SHOP_TYPE_LABELS[type]} shops show{' '}
                                          {fallbackSources(tabState).length ===
                                          1
                                            ? `the ${SHOP_TYPE_LABELS[fallbackSources(tabState)[0]]} text`
                                            : 'the first filled version of each field'}
                                          . Type in a field to give{' '}
                                          {SHOP_TYPE_LABELS[type]} its own.
                                        </span>
                                      </p>
                                    )}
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
                                              field.handleChange(
                                                event.target.value,
                                              )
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
                                            readOnly={readOnly}
                                          />
                                          <FieldDescription className="flex flex-wrap justify-between gap-x-4">
                                            <span>
                                              Shown in product lists.
                                              <FallbackNote
                                                empty={field.state.value === ''}
                                                from={tabState.shortFrom}
                                              />
                                            </span>
                                            <span className="tabular-nums">
                                              {htmlTextLength(
                                                field.state.value,
                                              )}{' '}
                                              / {SHORT_DESCRIPTION_MAX_TEXT}
                                            </span>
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
                                            readOnly={readOnly}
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
                              </fieldset>
                            </TabsContent>
                          ))}
                        </CardContent>
                      </Tabs>
                    )}
                  </ShallowSubscribe>
                </Card>

                {translations}

                {images}
              </div>

              <div className="min-w-0 space-y-6">
                {/* Kontor's fields, read-only for a Kontor product. */}
                <fieldset disabled={readOnly} className="min-w-0 space-y-6">
                  <Card>
                    <form.Field name="active">
                      {(field) => (
                        <CardHeader>
                          <CardTitle>
                            <label htmlFor={field.name}>Active</label>
                          </CardTitle>
                          <CardDescription>
                            Listed in every shop. Turn it off to hide it
                            everywhere.
                          </CardDescription>
                          <CardAction>
                            <Switch
                              id={field.name}
                              checked={field.state.value}
                              onCheckedChange={(checked) =>
                                field.handleChange(checked)
                              }
                            />
                          </CardAction>
                        </CardHeader>
                      )}
                    </form.Field>
                    <CardContent className="border-t pt-4">
                      <ShallowSubscribe
                        store={form.store}
                        selector={(state: typeof form.state) =>
                          sellInputs(state.values)
                        }
                      >
                        {(inputs) => (
                          <SellList
                            states={sellStates(fromSellInputs(inputs))}
                            counts={shopCounts}
                            yours={manager}
                          />
                        )}
                      </ShallowSubscribe>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle>Prices</CardTitle>
                      <CardDescription>
                        Each shop sells at the price for its type.
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <FieldGroup className="gap-4">
                        {SHOP_TYPES.map((type) => (
                          <form.Field key={type} name={`prices.${type}`}>
                            {(field) => {
                              const errors = visibleErrors(
                                field.state.meta,
                                submitted,
                              );
                              return (
                                <Field data-invalid={errors.length > 0}>
                                  <div className="flex items-center justify-between gap-4">
                                    <FieldLabel
                                      htmlFor={field.name}
                                      className="flex-col items-start gap-0"
                                    >
                                      {SHOP_TYPE_LABELS[type]}
                                      <span className="text-xs font-normal text-muted-foreground">
                                        {PRICES_INCLUDE_VAT[type]
                                          ? 'incl. VAT'
                                          : 'excl. VAT'}
                                      </span>
                                    </FieldLabel>
                                    <div className="w-40 shrink-0">
                                      <PriceInput
                                        id={field.name}
                                        value={field.state.value}
                                        invalid={errors.length > 0}
                                        onChange={field.handleChange}
                                        onBlur={field.handleBlur}
                                      />
                                    </div>
                                  </div>
                                  <FieldError errors={errors} />
                                </Field>
                              );
                            }}
                          </form.Field>
                        ))}
                      </FieldGroup>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle>Inventory</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <FieldGroup className="gap-4">
                        {/* A taken SKU is reported by the server on save (409). */}
                        <form.Field name="sku">
                          {(field) => {
                            const errors = visibleErrors(
                              field.state.meta,
                              submitted,
                            );
                            return (
                              <Field data-invalid={errors.length > 0}>
                                <FieldLabel htmlFor={field.name}>
                                  SKU
                                </FieldLabel>
                                <Input
                                  id={field.name}
                                  className="font-mono"
                                  autoComplete="off"
                                  value={field.state.value}
                                  onChange={(event) =>
                                    field.handleChange(event.target.value)
                                  }
                                  onBlur={field.handleBlur}
                                  aria-invalid={errors.length > 0}
                                />
                                <FieldDescription>
                                  Letters, digits, dashes and underscores, e.g.{' '}
                                  <span className="whitespace-nowrap">
                                    NB-A5_DOT
                                  </span>
                                  .
                                </FieldDescription>
                                <FieldError errors={errors} />
                              </Field>
                            );
                          }}
                        </form.Field>

                        <form.Field name="stock">
                          {(field) => {
                            const errors = visibleErrors(
                              field.state.meta,
                              submitted,
                            );
                            const stock = field.state.value;
                            return (
                              <Field data-invalid={errors.length > 0}>
                                <div className="flex items-center justify-between gap-2">
                                  <FieldLabel htmlFor={field.name}>
                                    Stock
                                  </FieldLabel>
                                  {!Number.isNaN(stock) && (
                                    <StockTag stock={stock} />
                                  )}
                                </div>
                                <Input
                                  id={field.name}
                                  type="number"
                                  min={0}
                                  step={1}
                                  className="tabular-nums"
                                  // Stop the mouse wheel from changing the number while scrolling.
                                  onWheel={(event) =>
                                    event.currentTarget.blur()
                                  }
                                  value={Number.isNaN(stock) ? '' : stock}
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
                                <FieldDescription>
                                  Shared by all shops.
                                </FieldDescription>
                                <FieldError errors={errors} />
                              </Field>
                            );
                          }}
                        </form.Field>

                        <form.Field name="manufacturerId">
                          {(field) => (
                            <Field>
                              <FieldLabel htmlFor={field.name}>
                                Manufacturer{' '}
                                <span className="font-normal text-muted-foreground">
                                  (optional)
                                </span>
                              </FieldLabel>
                              <ManufacturerPicker
                                id={field.name}
                                placeholder="No manufacturer"
                                value={field.state.value ?? null}
                                onChange={(next) => field.handleChange(next)}
                                onBlur={field.handleBlur}
                              />
                              <FieldDescription>
                                From Kontor;{' '}
                                <Link to="/manufacturers" className="underline">
                                  manufacturers
                                </Link>{' '}
                                are synced there.
                              </FieldDescription>
                            </Field>
                          )}
                        </form.Field>

                        <div className="grid grid-cols-2 gap-4">
                          <form.Field name="ean">
                            {(field) => (
                              <CodeField
                                label="EAN"
                                field={field}
                                submitted={submitted}
                              />
                            )}
                          </form.Field>
                          <form.Field name="mpn">
                            {(field) => (
                              <CodeField
                                label="MPN"
                                title="Manufacturer part number"
                                field={field}
                                submitted={submitted}
                              />
                            )}
                          </form.Field>
                          <form.Field name="minQuantity">
                            {(field) => (
                              <QuantityField
                                label="Min. quantity"
                                title="The fewest that can be ordered"
                                field={field}
                                submitted={submitted}
                              />
                            )}
                          </form.Field>
                          <form.Field name="quantityStep">
                            {(field) => (
                              <QuantityField
                                label="Quantity step"
                                title="Orders go up in steps of this"
                                field={field}
                                submitted={submitted}
                              />
                            )}
                          </form.Field>
                        </div>
                      </FieldGroup>
                    </CardContent>
                  </Card>
                </fieldset>

                <Card>
                  <CardHeader>
                    <CardTitle>Categories</CardTitle>
                    <CardDescription>
                      Where each shop lists it.
                      {fromKontor &&
                        ' Kontor’s categories come from Kontor; categories made here can be added.'}
                      {manager && ' You can change your shops’ categories.'}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <form.Field name="categoryIds">
                      {(field) => (
                        <ProductCategories
                          value={field.state.value}
                          onChange={(ids) => field.handleChange(ids)}
                          kontorLocked={fromKontor}
                        />
                      )}
                    </form.Field>
                  </CardContent>
                </Card>
              </div>
            </div>
          </>
        )}
      </form.Subscribe>
    </form>
  );
}

const IS_MAC =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/.test(navigator.userAgent);
/** ⌘S on a Mac, Ctrl+S elsewhere: as shown, and for aria-keyshortcuts. */
const SAVE_KEYS = IS_MAC ? '⌘S' : 'Ctrl+S';
const SAVE_SHORTCUT = IS_MAC ? 'Meta+S' : 'Control+S';

/**
 * The top-level fields that changed between two states of the form, or
 * undefined if none did.
 */
function editsSince(
  before: ProductInput,
  after: ProductInput,
): Partial<ProductInput> | undefined {
  const edits: Partial<ProductInput> = {};
  let any = false;
  for (const key of Object.keys(after) as (keyof ProductInput)[]) {
    // JSON: compares the nested versions and lists by value (a stock
    // being typed, NaN, compares equal to itself as null).
    if (JSON.stringify(after[key]) !== JSON.stringify(before[key])) {
      Object.assign(edits, { [key]: after[key] });
      any = true;
    }
  }
  return any ? edits : undefined;
}

// Edits typed while a new product was being created, for its own page.
let carried: { productId: string; edits: Partial<ProductInput> } | undefined;

function carryEdits(productId: string, edits: Partial<ProductInput>) {
  carried = { productId, edits };
}

function takeCarriedEdits(productId: string) {
  const edits = carried?.productId === productId ? carried.edits : undefined;
  carried = undefined;
  return edits;
}

/** The form's values as a product input (for a reset after saving). */
function formValues(product: Product): ProductInput {
  return {
    sku: product.sku,
    name: product.name,
    shortDescription: product.shortDescription,
    longDescription: product.longDescription,
    prices: product.prices,
    stock: product.stock,
    active: product.active,
    categoryIds: product.categoryIds,
    manufacturerId: product.manufacturerId,
    ean: product.ean,
    mpn: product.mpn,
    minQuantity: product.minQuantity,
    quantityStep: product.quantityStep,
  };
}

/** What decides where it sells, as flat values (for ShallowSubscribe). */
function sellInputs(values: ProductInput) {
  return {
    active: values.active,
    b2c: values.prices.b2c,
    b2b: values.prices.b2b,
    edu: values.prices.edu,
    stock: values.stock,
  };
}

function fromSellInputs(inputs: ReturnType<typeof sellInputs>) {
  return {
    active: inputs.active,
    prices: { b2c: inputs.b2c, b2b: inputs.b2b, edu: inputs.edu },
    stock: inputs.stock,
  };
}

/** Under the title: SKU, Active or not, and in how many shops it sells. */
function ProductSummary({
  sku,
  active,
  counts,
  yours,
}: {
  sku?: string;
  active: boolean;
  counts: { buyable: number; total: number };
  /** A shop manager: the counts cover only their shops. */
  yours: boolean;
}) {
  const shops = yours ? 'of your shops' : 'shops';
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
      {sku && (
        <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs text-foreground/80">
          {sku}
        </span>
      )}
      <span
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium',
          active
            ? 'bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-400'
            : 'bg-muted text-muted-foreground',
        )}
      >
        <span
          aria-hidden
          className={cn(
            'size-1.5 rounded-full',
            active ? 'bg-green-600' : 'bg-muted-foreground/50',
          )}
        />
        {active ? 'Active' : 'Inactive'}
      </span>
      {counts.total > 0 && (
        <span>
          {counts.buyable === 0
            ? `Can’t be bought in any ${yours ? 'of your shops' : 'shop'} yet`
            : counts.buyable === counts.total
              ? `Can be bought in all ${counts.total} ${shops}`
              : `Can be bought in ${counts.buyable} of ${counts.total} ${shops}`}
        </span>
      )}
    </div>
  );
}

const SELL_STATE_CLASSES: Record<SellState, string> = {
  buyable: 'bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-400',
  inactive: 'bg-muted text-muted-foreground',
  'no-price':
    'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-400',
  'out-of-stock': 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-400',
};

/** "Can it be bought?": one row per shop type, with its number of shops. */
function SellList({
  states,
  counts,
  yours,
}: {
  states: Record<ShopType, SellState>;
  counts: Record<ShopType, number>;
  /** A shop manager: the counts cover only their shops. */
  yours: boolean;
}) {
  const types = SHOP_TYPES.filter((type) => counts[type] > 0);
  const missing = new Set(
    types.map((type) => states[type]).filter((state) => state !== 'buyable'),
  );
  return (
    <div className="space-y-2">
      <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {yours ? 'Can it be bought in your shops?' : 'Can it be bought?'}
      </h3>
      {types.length === 0 ? (
        <p className="text-sm text-muted-foreground">There are no shops yet.</p>
      ) : (
        <ul className="space-y-1.5">
          {types.map((type) => (
            <li
              key={type}
              className="flex items-center justify-between gap-3 text-sm"
            >
              <span>
                {SHOP_TYPE_LABELS[type]}{' '}
                <span className="text-muted-foreground">
                  {counts[type] === 1 ? '1 shop' : `${counts[type]} shops`}
                </span>
              </span>
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap',
                  SELL_STATE_CLASSES[states[type]],
                )}
              >
                {SELL_STATE_LABELS[states[type]]}
              </span>
            </li>
          ))}
        </ul>
      )}
      {missing.size > 0 && !missing.has('inactive') && (
        <p className="text-xs text-muted-foreground">
          {missing.has('no-price') && missing.has('out-of-stock')
            ? 'Add the missing prices and some stock to sell in every shop.'
            : missing.has('no-price')
              ? 'Add the missing prices to sell in every shop.'
              : 'Add some stock to sell it.'}
        </p>
      )}
      {missing.has('inactive') && (
        <p className="text-xs text-muted-foreground">
          Turn on Active to list it again.
        </p>
      )}
    </div>
  );
}

/** Next to Stock: out of stock, or low, at a glance. */
function StockTag({ stock }: { stock: number }) {
  if (stock > LOW_STOCK) return null;
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-xs font-medium',
        stock <= 0
          ? SELL_STATE_CLASSES['out-of-stock']
          : SELL_STATE_CLASSES['no-price'],
      )}
    >
      {stock <= 0 ? 'Out of stock' : 'Low stock'}
    </span>
  );
}

/** A version (B2C, B2B or Edu) with any text of its own (title or descriptions). */
function hasOwnText(values: ProductInput, type: ShopType) {
  return Boolean(
    values.name[type] ||
    values.shortDescription[type] ||
    values.longDescription[type],
  );
}

/**
 * The versions a version with no text of its own shows, field by field
 * (title, short and long description), each once.
 */
function fallbackSources(fields: {
  nameFrom?: ShopType;
  shortFrom?: ShopType;
  longFrom?: ShopType;
}): ShopType[] {
  return SHOP_TYPES.filter((type) =>
    [fields.nameFrom, fields.shortFrom, fields.longFrom].includes(type),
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

/** What a shop manager can change here. */
function ManagerNote() {
  return (
    <div className="mx-auto mb-6 flex max-w-6xl items-center gap-3 rounded-lg border bg-card px-4 py-3 text-sm 2xl:max-w-7xl">
      <InfoIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="text-muted-foreground">
        Only an admin can change this product. You can put it in your shops’
        categories, or take it out.
      </span>
    </div>
  );
}

/** Says a product comes from Kontor and is read-only here. */
function KontorNote({
  product,
  manager,
}: {
  product: Product;
  manager: boolean;
}) {
  return (
    <div className="mx-auto mb-6 flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-card px-4 py-3 text-sm 2xl:max-w-7xl">
      <InfoIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="font-medium">From Kontor</span>
      {product.inKontor === false && (
        <Badge variant="outline" title="A full sync made it inactive">
          Not in Kontor
        </Badge>
      )}
      <span className="text-muted-foreground">
        Change it in Kontor; the Kontor sync brings it here
        {product.kontorUpdatedAt &&
          ` (Kontor’s last change: ${formatDateTime(product.kontorUpdatedAt)})`}
        .{' '}
        {manager
          ? 'You can put it in your shops’ categories made here, or take it out.'
          : 'Only its categories made here can be changed.'}
      </span>
    </div>
  );
}

type TextFieldApi = {
  name: string;
  // Optional in ProductInput (they default), so possibly undefined.
  state: { value?: string; meta: Parameters<typeof visibleErrors>[0] };
  handleChange: (value: string) => void;
  handleBlur: () => void;
};

/** EAN or MPN: optional text, kept as typed. */
function CodeField({
  label,
  title,
  field,
  submitted,
}: {
  label: string;
  title?: string;
  field: TextFieldApi;
  submitted: boolean;
}) {
  const errors = visibleErrors(field.state.meta, submitted);
  return (
    <Field data-invalid={errors.length > 0}>
      <FieldLabel htmlFor={field.name} title={title}>
        {label}
      </FieldLabel>
      <Input
        id={field.name}
        className="font-mono"
        autoComplete="off"
        value={field.state.value ?? ''}
        onChange={(event) => field.handleChange(event.target.value)}
        onBlur={field.handleBlur}
        aria-invalid={errors.length > 0}
      />
      <FieldError errors={errors} />
    </Field>
  );
}

type QuantityFieldApi = {
  name: string;
  state: {
    value?: number | null;
    meta: Parameters<typeof visibleErrors>[0];
  };
  handleChange: (value: number | null) => void;
  handleBlur: () => void;
};

/** An optional whole number of at least 1; empty for any. */
function QuantityField({
  label,
  title,
  field,
  submitted,
}: {
  label: string;
  title: string;
  field: QuantityFieldApi;
  submitted: boolean;
}) {
  const errors = visibleErrors(field.state.meta, submitted);
  const value = field.state.value ?? null;
  return (
    <Field data-invalid={errors.length > 0}>
      <FieldLabel htmlFor={field.name} title={title}>
        {label}
      </FieldLabel>
      <Input
        id={field.name}
        type="number"
        min={1}
        step={1}
        placeholder="Any"
        className="tabular-nums"
        onWheel={(event) => event.currentTarget.blur()}
        value={value === null || Number.isNaN(value) ? '' : value}
        onChange={(event) =>
          field.handleChange(
            event.target.value === '' ? null : event.target.valueAsNumber,
          )
        }
        onBlur={field.handleBlur}
        aria-invalid={errors.length > 0}
      />
      <FieldError errors={errors} />
    </Field>
  );
}
