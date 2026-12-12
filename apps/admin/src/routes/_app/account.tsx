import { useForm } from '@tanstack/react-form';
import {
  type ChangePasswordInput,
  changePasswordSchema,
  newAdminPasswordSchema,
} from '@ecomshop/shared';
import { createFileRoute } from '@tanstack/react-router';
import { toast } from 'sonner';
import { visibleErrors } from '@/components/forms/field-errors';
import { FormError } from '@/components/forms/form-error';
import { saveErrorMessage } from '@/components/forms/save-error';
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
import { ROLE_LABELS } from '@/lib/access';
import { ApiError } from '@/lib/api';
import { changePassword } from '@/lib/admin-users';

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

/** Your own account: who you are, and changing your password. */
function AccountPage() {
  const { admin } = Route.useRouteContext();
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
    <div className="max-w-xl space-y-6">
      <PageHeader
        title="Your account"
        description={`${admin.name ? `${admin.name} · ` : ''}${admin.email} · ${ROLE_LABELS[admin.role]}`}
      />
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
                        const errors = visibleErrors(
                          field.state.meta,
                          submitted,
                        );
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
    </div>
  );
}
