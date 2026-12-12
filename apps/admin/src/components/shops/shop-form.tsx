import { KontorShopName } from '@/components/shops/kontor-shop-name';
import { isAdmin, useAdmin } from '@/lib/access';
import { useForm } from '@tanstack/react-form';
import { toast } from 'sonner';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  type Shop,
  type ShopInput,
  displayDomain,
  shopInputSchema,
} from '@ecomshop/shared';
import {
  PAYMENT_METHODS,
  PRICES_INCLUDE_VAT,
  SHOP_TYPES,
  type PaymentMethod,
  type ShopType,
} from '@ecomshop/shared/constants';
import { visibleErrors } from '@/components/forms/field-errors';
import { FormError } from '@/components/forms/form-error';
import { isConflict, saveErrorMessage } from '@/components/forms/save-error';
import { useLeaveGuard } from '@/components/forms/use-leave-guard';
import { Badge } from '@/components/ui/badge';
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
import { KontorShopPicker } from '@/components/shops/kontor-shop-picker';
import { lastShopListSearch } from '@/components/shops/shop-list';
import { saveShop } from '@/lib/catalog';
import {
  LAYOUT_VARIANTS,
  PAYMENT_METHOD_LABELS,
  SHOP_TYPE_LABELS,
} from '@/lib/labels';

const emptyShop: ShopInput = {
  name: '',
  type: 'b2c',
  domain: '',
  kontorShopId: '',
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
  const admin = isAdmin(useAdmin());
  const navigate = useNavigate();

  const form = useForm({
    defaultValues: shop
      ? {
          name: shop.name,
          type: shop.type,
          domain: displayDomain(shop.domain) ?? '',
          kontorShopId: shop.kontorShopId ?? '',
          paymentMethods: usablePaymentMethods(shop.paymentMethods),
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
      toast.success(shop ? 'Shop saved' : 'Shop created');
      await navigate({ to: '/shops', search: lastShopListSearch() });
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

            <form.Field name="domain">
              {(field) => {
                const errors = visibleErrors(field.state.meta, submitted);
                return (
                  <Field data-invalid={errors.length > 0}>
                    <FieldLabel htmlFor={field.name}>
                      Domain{' '}
                      <span className="font-normal text-muted-foreground">
                        (optional)
                      </span>
                    </FieldLabel>
                    <Input
                      id={field.name}
                      className="font-mono"
                      autoComplete="off"
                      placeholder="shop.example.ch"
                      value={field.state.value ?? ''}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                      onBlur={field.handleBlur}
                      aria-invalid={errors.length > 0}
                    />
                    <FieldDescription>
                      The storefront address, without https://. Umlauts are
                      fine. Leave it empty while the shop has none.
                    </FieldDescription>
                    <FieldError errors={errors} />
                  </Field>
                );
              }}
            </form.Field>

            <form.Field name="kontorShopId">
              {(field) => {
                const errors = visibleErrors(field.state.meta, submitted);
                return (
                  <Field data-invalid={errors.length > 0}>
                    <FieldLabel htmlFor={admin ? field.name : undefined}>
                      Kontor shop{' '}
                      {admin && (
                        <span className="font-normal text-muted-foreground">
                          (optional)
                        </span>
                      )}
                    </FieldLabel>
                    {admin ? (
                      <>
                        <KontorShopPicker
                          id={field.name}
                          value={field.state.value ?? ''}
                          onChange={(next) => field.handleChange(next)}
                          onBlur={field.handleBlur}
                          invalid={errors.length > 0}
                        />
                        <FieldDescription>
                          The shop in Kontor (the CRM), to sync its categories
                          from. Leave it empty if the shop isn’t in Kontor.
                        </FieldDescription>
                      </>
                    ) : (
                      <FieldDescription>
                        {field.state.value ? (
                          <KontorShopName id={field.state.value} />
                        ) : (
                          'None'
                        )}
                        . Only an admin can change it.
                      </FieldDescription>
                    )}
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
                    <FieldLegend
                      variant="label"
                      className="flex items-center gap-2 opacity-50"
                    >
                      Payment methods <ComingLater />
                    </FieldLegend>
                    <FieldGroup data-slot="checkbox-group" className="gap-3">
                      {PAYMENT_METHODS.map((method) => (
                        <Field
                          key={method}
                          orientation="horizontal"
                          data-disabled
                        >
                          <Checkbox
                            id={`payment-${method}`}
                            disabled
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
                    <FieldDescription>
                      Not in use yet: our storefront is still in development.
                      Until it replaces the shop's WordPress site, payments are
                      set up there.
                    </FieldDescription>
                  </FieldSet>
                );
              }}
            </form.Field>

            <div className="grid gap-4 sm:grid-cols-2">
              {(['headerVariant', 'footerVariant'] as const).map((name) => (
                <form.Field key={name} name={name}>
                  {(field) => (
                    <Field data-disabled>
                      <FieldLabel htmlFor={field.name}>
                        {name === 'headerVariant' ? 'Header' : 'Footer'}{' '}
                        <ComingLater />
                      </FieldLabel>
                      <Select
                        disabled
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
              <FieldDescription className="sm:col-span-2">
                Not in use yet: our storefront is still in development. Until it
                replaces the shop's WordPress site, its header and footer are
                set up there.
              </FieldDescription>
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
                search={lastShopListSearch()}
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

/**
 * Marks a setting kept for later (payment methods, header and footer): shown
 * and disabled, its saved value sent back unchanged.
 */
function ComingLater() {
  return (
    <Badge variant="secondary" className="font-normal">
      Coming later
    </Badge>
  );
}

/**
 * A shop's saved payment methods as the form can send them back: known ones,
 * each once, else Invoice. They can't be changed while the field is
 * disabled, so a saved value the schema refuses mustn't block every save.
 */
function usablePaymentMethods(saved: readonly string[]): PaymentMethod[] {
  const known = PAYMENT_METHODS.filter((method) => saved.includes(method));
  return known.length > 0 ? known : ['invoice'];
}
