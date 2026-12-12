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
  shopSettingsSchema,
} from '@ecomshop/shared';
import {
  PAYMENT_METHODS,
  PRICES_INCLUDE_VAT,
  type PaymentMethod,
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
import { KontorShopPicker } from '@/components/shops/kontor-shop-picker';
import { lastShopListSearch } from '@/components/shops/shop-list';
import { shopSettingsFields } from '@/components/shops/settings';
import { saveShop } from '@/lib/catalog';
import { PAYMENT_METHOD_LABELS, SHOP_TYPE_LABELS } from '@/lib/labels';

/**
 * Edits a shop: its domain, Kontor shop, payment methods and the settings
 * only it has. Which shops exist, and each one's name and type, are
 * written in code (SHOPS in shared), so there is nothing to create here.
 */
export function ShopForm({ shop }: { shop: Shop }) {
  const admin = isAdmin(useAdmin());
  const navigate = useNavigate();
  const SettingsFields = shopSettingsFields(shop.key);
  // The form's own check, with this shop's settings checked by its schema.
  const schema = shopInputSchema.extend({
    settings: shopSettingsSchema(shop.key),
  });

  const form = useForm({
    defaultValues: {
      domain: displayDomain(shop.domain) ?? '',
      kontorShopId: shop.kontorShopId ?? '',
      paymentMethods: usablePaymentMethods(shop.paymentMethods),
      settings: shop.settings,
    } as ShopInput & { settings: Record<string, unknown> },
    validators: {
      onChange: schema,
      // Saving is the last check: the server may still refuse the domain.
      onSubmitAsync: async ({ value }) => {
        try {
          await saveShop(schema.parse(value), shop.id);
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
      toast.success('Shop saved');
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
            <dl className="grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-2 rounded-lg border bg-muted/40 px-4 py-3 text-sm">
              <dt className="text-muted-foreground">Name</dt>
              <dd className="font-medium">{shop.name}</dd>
              <dt className="text-muted-foreground">Type</dt>
              <dd className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{SHOP_TYPE_LABELS[shop.type]}</Badge>
                <span className="text-muted-foreground">
                  Sells at the {SHOP_TYPE_LABELS[shop.type]} price, shown{' '}
                  {PRICES_INCLUDE_VAT[shop.type]
                    ? 'including VAT'
                    : 'excluding VAT'}
                  .
                </span>
              </dd>
              <dt className="text-muted-foreground">Key</dt>
              <dd className="font-mono text-xs">{shop.key}</dd>
              <dd className="col-span-2 text-xs text-muted-foreground">
                The shops, their names and types are set in the code, with each
                shop’s storefront. A developer adds or changes them.
              </dd>
            </dl>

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
                      The address of this shop’s storefront, without https://.
                      Umlauts are fine. Leave it empty while the shop has none.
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
                      Not in use yet: the storefronts have no checkout yet.
                    </FieldDescription>
                  </FieldSet>
                );
              }}
            </form.Field>

            {SettingsFields && (
              <form.Field name="settings">
                {(field) => (
                  <SettingsFields
                    value={field.state.value}
                    onChange={(value) => field.handleChange(value)}
                    onBlur={field.handleBlur}
                    showErrors={submitted || field.state.meta.isBlurred}
                  />
                )}
              </form.Field>
            )}

            <div className="flex gap-2">
              <form.Subscribe selector={(state) => state.isSubmitting}>
                {(isSubmitting) => (
                  <Button type="submit" disabled={isSubmitting}>
                    Save changes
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
 * Marks a setting kept for later (payment methods): shown and disabled, its
 * saved value sent back unchanged.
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
