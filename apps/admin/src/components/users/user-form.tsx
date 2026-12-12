import { useForm, useStore } from '@tanstack/react-form';
import {
  ADMIN_ROLES,
  type AdminRole,
  type AdminUserListItem,
  type Shop,
  adminUserCreateSchema,
  adminDisplayName,
  adminUserUpdateSchema,
} from '@ecomshop/shared';
import { useRouter } from '@tanstack/react-router';
import { Fragment, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { visibleErrors } from '@/components/forms/field-errors';
import { FormError } from '@/components/forms/form-error';
import {
  errorMessage,
  isConflict,
  saveErrorMessage,
} from '@/components/forms/save-error';
import { Button } from '@/components/ui/button';
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from '@/components/ui/combobox';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ROLE_LABELS } from '@/lib/access';
import { deleteAdminUser, saveAdminUser } from '@/lib/admin-users';
import { refreshAdmin } from '@/lib/auth';
import { SHOP_TYPE_LABELS } from '@/lib/labels';

type Values = {
  // Optional in the schema's input (it defaults to empty).
  name?: string;
  email: string;
  role: AdminRole;
  shopIds: string[];
  password: string;
};

const ROLE_HINTS: Record<AdminRole, string> = {
  admin:
    'Everything: every shop, products, manufacturers, Kontor sync and users.',
  shop_manager:
    'Only the shops below: their settings and categories (with Kontor), and putting products in their categories. Products are read-only.',
};

/**
 * Adds someone (no `user`) or changes them. Saves at once, then `onDone`
 * closes the panel.
 */
export function UserForm({
  user,
  shops,
  onDirtyChange,
  onDone,
  onCancel,
}: {
  user?: AdminUserListItem;
  /** The shops to pick from. */
  shops: Shop[];
  onDirtyChange: (dirty: boolean) => void;
  onDone: () => void;
  onCancel: () => void;
}) {
  const router = useRouter();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // Both take these values (the update's password may be empty).
  const schema = (
    user ? adminUserUpdateSchema : adminUserCreateSchema
  ) as typeof adminUserCreateSchema;

  const form = useForm({
    defaultValues: {
      name: user?.name ?? '',
      email: user?.email ?? '',
      role: user?.role ?? 'shop_manager',
      shopIds: user?.shopIds ?? [],
      password: '',
    } as Values,
    validators: {
      onChange: schema,
      onSubmitAsync: async ({ value }) => {
        try {
          await saveAdminUser(schema.parse(value), user?.id);
        } catch (error) {
          return isConflict(error) && error.message.includes('email')
            ? { fields: { email: error.message } }
            : { form: saveErrorMessage(error), fields: {} };
        }
        return undefined;
      },
    },
    onSubmit: ({ value }) => {
      toast.success(
        user
          ? value.password
            ? `${adminDisplayName({ name: value.name?.trim() ?? '', email: value.email })} saved, with a new password: they’re signed out`
            : `${adminDisplayName({ name: value.name?.trim() ?? '', email: value.email })} saved`
          : `${adminDisplayName({ name: value.name?.trim() ?? '', email: value.email })} added. Tell them their password.`,
      );
      onDirtyChange(false);
      onDone();
      // Your own name or email: the sidebar shows them.
      if (user?.you) {
        void refreshAdmin().then(async (changed) => {
          if (changed) await router.invalidate();
        });
      }
    },
  });

  const changed = useStore(form.store, (state) => !state.isDefaultValue);
  useEffect(() => onDirtyChange(changed), [changed, onDirtyChange]);

  async function remove() {
    if (!user) return;
    setDeleting(true);
    try {
      await deleteAdminUser(user.id);
      onDirtyChange(false);
      toast.success(`${adminDisplayName(user)} removed`);
      onDone();
    } catch (error) {
      toast.error(`Could not remove them. ${errorMessage(error)}`);
      setDeleting(false);
      setConfirmDelete(false);
    }
  }

  return (
    <form
      noValidate
      className="space-y-6 px-4 pb-4"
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
                    <FieldLabel htmlFor="user-name">
                      Name{' '}
                      <span className="font-normal text-muted-foreground">
                        (optional)
                      </span>
                    </FieldLabel>
                    <Input
                      id="user-name"
                      autoComplete="off"
                      value={field.state.value ?? ''}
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

            <form.Field name="email">
              {(field) => {
                const errors = visibleErrors(field.state.meta, submitted);
                return (
                  <Field data-invalid={errors.length > 0}>
                    <FieldLabel htmlFor="user-email">Email</FieldLabel>
                    <Input
                      id="user-email"
                      type="email"
                      autoComplete="off"
                      value={field.state.value}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                      onBlur={field.handleBlur}
                      aria-invalid={errors.length > 0}
                    />
                    <FieldDescription>They sign in with it.</FieldDescription>
                    <FieldError errors={errors} />
                  </Field>
                );
              }}
            </form.Field>

            <form.Field name="role">
              {(field) => (
                <Field>
                  <FieldLabel htmlFor="user-role">Role</FieldLabel>
                  {user?.you ? (
                    <FieldDescription>
                      {ROLE_LABELS[field.state.value]}. You can’t change your
                      own role.
                    </FieldDescription>
                  ) : (
                    <>
                      <Select
                        items={ADMIN_ROLES.map((role) => ({
                          value: role,
                          label: ROLE_LABELS[role],
                        }))}
                        value={field.state.value}
                        onValueChange={(value) =>
                          value && field.handleChange(value as AdminRole)
                        }
                      >
                        <SelectTrigger id="user-role" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ADMIN_ROLES.map((role) => (
                            <SelectItem key={role} value={role}>
                              {ROLE_LABELS[role]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FieldDescription>
                        {ROLE_HINTS[field.state.value]}
                      </FieldDescription>
                    </>
                  )}
                </Field>
              )}
            </form.Field>

            <form.Subscribe selector={(state) => state.values.role}>
              {(role) =>
                role === 'shop_manager' && (
                  <form.Field name="shopIds">
                    {(field) => (
                      <ShopsPicker
                        shops={shops}
                        value={field.state.value}
                        onChange={(ids) => field.handleChange(ids)}
                        onBlur={field.handleBlur}
                        errors={visibleErrors(field.state.meta, submitted)}
                      />
                    )}
                  </form.Field>
                )
              }
            </form.Subscribe>

            <form.Field name="password">
              {(field) => {
                const errors = visibleErrors(field.state.meta, submitted);
                return (
                  <Field data-invalid={errors.length > 0}>
                    <FieldLabel htmlFor="user-password">
                      {user ? 'New password' : 'Password'}
                    </FieldLabel>
                    <Input
                      id="user-password"
                      type="password"
                      autoComplete="new-password"
                      value={field.state.value}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                      onBlur={field.handleBlur}
                      aria-invalid={errors.length > 0}
                    />
                    <FieldDescription>
                      {user
                        ? user.you
                          ? 'Leave empty to keep it. A new one signs you out in your other browsers.'
                          : 'Leave empty to keep it. A new one signs them out: tell them the new one.'
                        : 'At least 12 characters. Tell them; they can change it under Your account.'}
                    </FieldDescription>
                    <FieldError errors={errors} />
                  </Field>
                );
              }}
            </form.Field>
          </FieldGroup>
        )}
      </form.Subscribe>

      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <div className="space-y-2">
            <form.Subscribe selector={(state) => state.errorMap.onSubmit}>
              {(error) => <FormError error={error} />}
            </form.Subscribe>
            <div className="flex gap-2">
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Saving…' : user ? 'Save' : 'Add user'}
              </Button>
              <Button type="button" variant="outline" onClick={onCancel}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </form.Subscribe>

      {user && !user.you && (
        <div className="space-y-2 border-t pt-4">
          {!confirmDelete ? (
            <Button
              type="button"
              variant="destructive"
              onClick={() => setConfirmDelete(true)}
            >
              Remove user
            </Button>
          ) : (
            <div role="alert" className="space-y-2">
              <p className="text-sm">
                Remove {adminDisplayName(user)}? They’re signed out at once and
                can’t sign in again.
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  disabled={deleting}
                  onClick={() => void remove()}
                >
                  {deleting ? 'Removing…' : 'Yes, remove'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={deleting}
                  onClick={() => setConfirmDelete(false)}
                >
                  Keep
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </form>
  );
}

/** A shop manager's shops: a searchable multiple picker with chips. */
function ShopsPicker({
  shops,
  value,
  onChange,
  onBlur,
  errors,
}: {
  shops: Shop[];
  value: string[];
  onChange: (ids: string[]) => void;
  onBlur: () => void;
  errors: { message?: string }[];
}) {
  const anchor = useComboboxAnchor();
  const [open, setOpen] = useState(false);
  const wanted = new Set(value.map((id) => id.toLowerCase()));
  const selected = shops.filter((shop) => wanted.has(shop.id.toLowerCase()));
  // Shops past the first 100 aren't offered here: keep them as they are.
  const listed = new Set(shops.map((shop) => shop.id.toLowerCase()));
  const unlisted = value.filter((id) => !listed.has(id.toLowerCase()));
  return (
    <Field data-invalid={errors.length > 0}>
      <FieldLabel htmlFor="user-shops">Shops</FieldLabel>
      <Combobox
        multiple
        autoHighlight
        items={shops}
        value={selected}
        itemToStringLabel={(shop: Shop) => shop.name}
        isItemEqualToValue={(a: Shop, b: Shop) => a.id === b.id}
        open={open}
        onOpenChange={setOpen}
        onValueChange={(next: Shop[]) =>
          onChange([...unlisted, ...next.map((shop) => shop.id)])
        }
      >
        <ComboboxChips ref={anchor}>
          <ComboboxValue>
            {(chosen: Shop[]) => (
              <Fragment>
                {chosen.map((shop) => (
                  <ComboboxChip key={shop.id}>{shop.name}</ComboboxChip>
                ))}
                <ComboboxChipsInput
                  id="user-shops"
                  onBlur={onBlur}
                  aria-invalid={errors.length > 0}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.preventDefault();
                    if (event.key === 'Escape') {
                      // With the list open, close only the list, not the
                      // side panel around it. With it closed, Base UI would
                      // clear every shop: let Escape close the panel instead.
                      if (open) event.stopPropagation();
                      else event.preventBaseUIHandler();
                    }
                  }}
                  placeholder={chosen.length ? '' : 'Add a shop…'}
                />
              </Fragment>
            )}
          </ComboboxValue>
        </ComboboxChips>
        <ComboboxContent anchor={anchor}>
          <ComboboxEmpty>No shop matches.</ComboboxEmpty>
          <ComboboxList>
            {(shop: Shop) => (
              <ComboboxItem key={shop.id} value={shop}>
                <span className="truncate">{shop.name}</span>
                <span className="ml-2 text-xs text-muted-foreground">
                  {SHOP_TYPE_LABELS[shop.type]}
                </span>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {unlisted.length > 0 && (
        <FieldDescription>
          {unlisted.length === 1
            ? 'And 1 more shop not listed here; it stays.'
            : `And ${unlisted.length} more shops not listed here; they stay.`}
        </FieldDescription>
      )}
      <FieldError errors={errors} />
    </Field>
  );
}
