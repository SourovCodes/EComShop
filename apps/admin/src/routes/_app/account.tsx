import { useForm, useStore } from '@tanstack/react-form';
import {
  type Admin,
  type ChangePasswordInput,
  type ProfileInput,
  changePasswordSchema,
  newAdminPasswordSchema,
  profileSchema,
} from '@ecomshop/shared';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { toast } from 'sonner';
import { visibleErrors } from '@/components/forms/field-errors';
import { FormError } from '@/components/forms/form-error';
import { isConflict, saveErrorMessage } from '@/components/forms/save-error';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ROLE_LABELS, isAdmin } from '@/lib/access';
import { ApiError } from '@/lib/api';
import { changePassword, saveProfile } from '@/lib/admin-users';
import { refreshAdmin } from '@/lib/auth';

export const Route = createFileRoute('/_app/account')({
  staticData: { crumb: 'Your account' },
  component: AccountPage,
});

type Values = ChangePasswordInput & { repeat: string };

const formSchema = changePasswordSchema
  .extend({ repeat: newAdminPasswordSchema })
  .refine((value) => value.repeat === value.newPassword, {
    error: 'The two new passwords differ',
    path: ['repeat'],
  });

/** Your own account: who you are, your name and email, and your password. */
function AccountPage() {
  const { admin } = Route.useRouteContext();
  return (
    <div className="max-w-xl space-y-6">
      <PageHeader
        title="Your account"
        description={`${admin.name ? `${admin.name} · ` : ''}${admin.email} · ${ROLE_LABELS[admin.role]}`}
      />
      {/* Remounts with what was saved, so the form starts from it. */}
      <ProfileForm key={`${admin.name}\n${admin.email}`} admin={admin} />
      <PasswordForm />
    </div>
  );
}

/**
 * Your name (optional, shown in the sidebar and the users list) and, for an
 * admin, your email. A shop manager asks an admin to change theirs.
 */
function ProfileForm({ admin }: { admin: Admin }) {
  const router = useRouter();
  const canChangeEmail = isAdmin(admin);
  // A shop manager's form holds only the name: their email is never sent,
  // so it isn't checked either.
  const form = useForm({
    defaultValues: (canChangeEmail
      ? { name: admin.name, email: admin.email }
      : { name: admin.name }) as ProfileInput,
    validators: {
      onChange: profileSchema,
      onSubmitAsync: async ({ value }) => {
        const { name, email } = profileSchema.parse(value);
        try {
          await saveProfile({ name, email });
        } catch (error) {
          return isConflict(error)
            ? { fields: { email: error.message } }
            : { form: saveErrorMessage(error), fields: {} };
        }
        return undefined;
      },
    },
    onSubmit: async ({ value }) => {
      toast.success('Saved');
      const saved = profileSchema.parse(value);
      form.reset(
        canChangeEmail ? { name: saved.name, email: saved.email } : saved,
      );
      // The sidebar and this page show it: learn it from the API.
      if (await refreshAdmin()) await router.invalidate();
    },
  });
  const changed = useStore(form.store, (state) => !state.isDefaultValue);

  return (
    <Card>
      <CardContent>
        <form
          noValidate
          className="space-y-6"
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <h2 className="font-medium">
            {canChangeEmail ? 'Your name and email' : 'Your name'}
          </h2>
          <form.Subscribe selector={(state) => state.submissionAttempts > 0}>
            {(submitted) => (
              <FieldGroup>
                <form.Field name="name">
                  {(field) => {
                    const errors = visibleErrors(field.state.meta, submitted);
                    return (
                      <Field data-invalid={errors.length > 0}>
                        <FieldLabel htmlFor="name">
                          Name{' '}
                          <span className="font-normal text-muted-foreground">
                            (optional)
                          </span>
                        </FieldLabel>
                        <Input
                          id="name"
                          autoComplete="name"
                          value={field.state.value ?? ''}
                          onChange={(event) =>
                            field.handleChange(event.target.value)
                          }
                          onBlur={field.handleBlur}
                          aria-invalid={errors.length > 0}
                        />
                        <FieldDescription>
                          Shown instead of your email in the sidebar and the
                          users list.
                        </FieldDescription>
                        <FieldError errors={errors} />
                      </Field>
                    );
                  }}
                </form.Field>
                {canChangeEmail ? (
                  <form.Field name="email">
                    {(field) => {
                      const errors = visibleErrors(field.state.meta, submitted);
                      return (
                        <Field data-invalid={errors.length > 0}>
                          <FieldLabel htmlFor="email">Email</FieldLabel>
                          <Input
                            id="email"
                            type="email"
                            autoComplete="email"
                            value={field.state.value ?? ''}
                            onChange={(event) =>
                              field.handleChange(event.target.value)
                            }
                            onBlur={field.handleBlur}
                            aria-invalid={errors.length > 0}
                          />
                          <FieldDescription>
                            You sign in with it.
                          </FieldDescription>
                          <FieldError errors={errors} />
                        </Field>
                      );
                    }}
                  </form.Field>
                ) : (
                  <Field>
                    <FieldLabel>Email</FieldLabel>
                    <FieldDescription>
                      {admin.email}. You sign in with it; only an admin can
                      change it.
                    </FieldDescription>
                  </Field>
                )}
              </FieldGroup>
            )}
          </form.Subscribe>
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <div className="space-y-2">
                <form.Subscribe selector={(state) => state.errorMap.onSubmit}>
                  {(error) => <FormError error={error} />}
                </form.Subscribe>
                <Button type="submit" disabled={isSubmitting || !changed}>
                  {isSubmitting ? 'Saving…' : 'Save'}
                </Button>
              </div>
            )}
          </form.Subscribe>
        </form>
      </CardContent>
    </Card>
  );
}

/** Changing your own password. */
function PasswordForm() {
  const form = useForm({
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      repeat: '',
    } as Values,
    validators: {
      onChange: formSchema,
      onSubmitAsync: async ({ value }) => {
        try {
          await changePassword(changePasswordSchema.parse(value));
        } catch (error) {
          return error instanceof ApiError && error.status === 400
            ? { fields: { currentPassword: error.message } }
            : { form: saveErrorMessage(error), fields: {} };
        }
        return undefined;
      },
    },
    onSubmit: () => {
      toast.success('Password changed. Your other browsers are signed out.');
      form.reset();
    },
  });

  const fields = [
    {
      name: 'currentPassword',
      label: 'Current password',
      autoComplete: 'current-password',
    },
    {
      name: 'newPassword',
      label: 'New password',
      autoComplete: 'new-password',
      hint: 'At least 12 characters.',
    },
    {
      name: 'repeat',
      label: 'New password again',
      autoComplete: 'new-password',
    },
  ] as const;

  return (
    <Card>
      <CardContent>
        <form
          noValidate
          className="space-y-6"
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <h2 className="font-medium">Change your password</h2>
          <form.Subscribe selector={(state) => state.submissionAttempts > 0}>
            {(submitted) => (
              <FieldGroup>
                {fields.map((each) => (
                  <form.Field key={each.name} name={each.name}>
                    {(field) => {
                      const errors = visibleErrors(field.state.meta, submitted);
                      return (
                        <Field data-invalid={errors.length > 0}>
                          <FieldLabel htmlFor={each.name}>
                            {each.label}
                          </FieldLabel>
                          <Input
                            id={each.name}
                            type="password"
                            autoComplete={each.autoComplete}
                            value={field.state.value}
                            onChange={(event) =>
                              field.handleChange(event.target.value)
                            }
                            onBlur={field.handleBlur}
                            aria-invalid={errors.length > 0}
                          />
                          {'hint' in each && (
                            <FieldDescription>{each.hint}</FieldDescription>
                          )}
                          <FieldError errors={errors} />
                        </Field>
                      );
                    }}
                  </form.Field>
                ))}
              </FieldGroup>
            )}
          </form.Subscribe>
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <div className="space-y-2">
                <form.Subscribe selector={(state) => state.errorMap.onSubmit}>
                  {(error) => <FormError error={error} />}
                </form.Subscribe>
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? 'Changing…' : 'Change password'}
                </Button>
                <p className="text-sm text-muted-foreground">
                  This signs you out in every other browser.
                </p>
              </div>
            )}
          </form.Subscribe>
        </form>
      </CardContent>
    </Card>
  );
}
