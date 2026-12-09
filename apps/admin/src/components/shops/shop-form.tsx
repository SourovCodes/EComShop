import { useForm } from '@tanstack/react-form';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  type Shop,
  type ShopInput,
  displayDomain,
  normalizeDomain,
  shopInputSchema,
} from '@ecomshop/shared';
import {
  PAYMENT_METHODS,
  PRICES_INCLUDE_VAT,
  SHOP_TYPES,
  type ShopType,
} from '@ecomshop/shared/constants';
import { visibleErrors } from '@/components/forms/field-errors';
import { FormError } from '@/components/forms/form-error';
import { isConflict, saveErrorMessage } from '@/components/forms/save-error';
import { useLeaveGuard } from '@/components/forms/use-leave-guard';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { saveShop, shopsQuery } from '@/lib/catalog';
import {
  LAYOUT_VARIANTS,
  PAYMENT_METHOD_LABELS,
  SHOP_TYPE_LABELS,
} from '@/lib/labels';

const emptyShop: ShopInput = {
  name: '',
  type: 'b2c',
  domain: '',
  paymentMethods: ['invoice'],
  headerVariant: 'default',
  footerVariant: 'default',
};

const typeItems = SHOP_TYPES.map((type) => ({
  value: type,
  label: SHOP_TYPE_LABELS[type],
}));

/** Create a shop (no `shop`) or edit one. */
export function ShopForm({ shop }: { shop?: Shop }) {
  const navigate = useNavigate();
  // Active shops, to warn about a domain in use before saving.
  const { data: shops } = useSuspenseQuery(shopsQuery());

  const form = useForm({
    defaultValues: shop
      ? {
          name: shop.name,
          type: shop.type,
          domain: displayDomain(shop.domain),
          paymentMethods: shop.paymentMethods,
          headerVariant: shop.headerVariant,
          footerVariant: shop.footerVariant,
        }
      : emptyShop,
    validators: {
      onChange: shopInputSchema,
      // Saving is the last check: the server may still refuse the domain.
      onSubmitAsync: async ({ value }) => {
        try {
          await saveShop(shopInputSchema.parse(value), shop?.id);
          return undefined;
        } catch (error) {
          return isConflict(error)
            ? { fields: { domain: error.message } }
            : { form: saveErrorMessage(error), fields: {} };
        }
      },
    },
    onSubmit: async () => {
      markSaved();
      await navigate({ to: '/shops' });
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

            <form.Field name="type">
              {(field) => (
                <Field>
                  <FieldLabel htmlFor={field.name}>Type</FieldLabel>
                  <Select
                    items={typeItems}
                    value={field.state.value}
                    onValueChange={(value) => {
                      if (value) field.handleChange(value as ShopType);
                    }}
                  >
                    <SelectTrigger id={field.name} className="w-40!">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {typeItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldDescription>
                    Decides which product price this shop sells at. Its prices
                    are shown{' '}
                    {PRICES_INCLUDE_VAT[field.state.value]
                      ? 'including VAT'
                      : 'excluding VAT'}
                    .
                  </FieldDescription>
                  {shop && field.state.value !== shop.type && (
                    <output className="block rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
                      Changing from {SHOP_TYPE_LABELS[shop.type]} to{' '}
                      {SHOP_TYPE_LABELS[field.state.value]} switches every
                      product in this shop to the{' '}
                      {SHOP_TYPE_LABELS[field.state.value]} price
                      {PRICES_INCLUDE_VAT[shop.type] !==
                      PRICES_INCLUDE_VAT[field.state.value]
                        ? `, and its prices will be shown ${PRICES_INCLUDE_VAT[field.state.value] ? 'including' : 'excluding'} VAT`
                        : ''}
                      .
                    </output>
                  )}
                </Field>
              )}
            </form.Field>

            <form.Field
              name="domain"
              validators={{
                // Only active shops must have distinct domains (the API's
                // rule), so an archived one may keep a domain taken meanwhile.
                onChange: ({ value }) =>
                  !shop?.archivedAt &&
                  shops.some(
                    (other) =>
                      other.id !== shop?.id &&
                      other.domain === normalizeDomain(value),
                  )
                    ? 'Another shop already uses this domain'
                    : undefined,
              }}
            >
              {(field) => {
                const errors = visibleErrors(field.state.meta, submitted);
                return (
                  <Field data-invalid={errors.length > 0}>
                    <FieldLabel htmlFor={field.name}>Domain</FieldLabel>
                    <Input
                      id={field.name}
                      className="font-mono"
                      autoComplete="off"
                      placeholder="shop.example.ch"
                      value={field.state.value}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                      onBlur={field.handleBlur}
                      aria-invalid={errors.length > 0}
                    />
                    <FieldDescription>
                      The storefront address, without https://. Umlauts are
                      fine.
                    </FieldDescription>
                    <FieldError errors={errors} />
                  </Field>
                );
              }}
            </form.Field>

            <form.Field name="paymentMethods">
              {(field) => {
                const errors = visibleErrors(field.state.meta, submitted);
                return (
                  <FieldSet data-invalid={errors.length > 0}>
                    <FieldLegend variant="label">Payment methods</FieldLegend>
                    <FieldGroup data-slot="checkbox-group" className="gap-3">
                      {PAYMENT_METHODS.map((method) => (
                        <Field key={method} orientation="horizontal">
                          <Checkbox
                            id={`payment-${method}`}
                            checked={field.state.value.includes(method)}
                            onCheckedChange={(next) => {
                              field.handleChange(
                                next
                                  ? PAYMENT_METHODS.filter(
                                      (m) =>
                                        m === method ||
                                        field.state.value.includes(m),
                                    )
                                  : field.state.value.filter(
                                      (m) => m !== method,
                                    ),
                              );
                              field.handleBlur();
                            }}
                          />
                          <FieldLabel
                            htmlFor={`payment-${method}`}
                            className="font-normal"
                          >
                            {PAYMENT_METHOD_LABELS[method]}
                          </FieldLabel>
                        </Field>
                      ))}
                    </FieldGroup>
                    <FieldError errors={errors} />
                  </FieldSet>
                );
              }}
            </form.Field>

            <div className="grid gap-4 sm:grid-cols-2">
              {(['headerVariant', 'footerVariant'] as const).map((name) => (
                <form.Field key={name} name={name}>
                  {(field) => (
                    <Field>
                      <FieldLabel htmlFor={field.name}>
                        {name === 'headerVariant' ? 'Header' : 'Footer'}
                      </FieldLabel>
                      <Select
                        items={LAYOUT_VARIANTS}
                        value={field.state.value}
                        onValueChange={(value) => {
                          if (value) field.handleChange(value);
                        }}
                      >
                        <SelectTrigger id={field.name} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {LAYOUT_VARIANTS.map((item) => (
                            <SelectItem key={item.value} value={item.value}>
                              {item.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  )}
                </form.Field>
              ))}
            </div>

            <div className="flex gap-2">
              <form.Subscribe selector={(state) => state.isSubmitting}>
                {(isSubmitting) => (
                  <Button type="submit" disabled={isSubmitting}>
                    {shop ? 'Save changes' : 'Create shop'}
                  </Button>
                )}
              </form.Subscribe>
              <Link
                to="/shops"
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
