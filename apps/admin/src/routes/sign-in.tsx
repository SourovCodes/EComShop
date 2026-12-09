import { useForm } from '@tanstack/react-form';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { signInSchema } from '@ecomshop/shared';
import { ShoppingBag } from 'lucide-react';
import { useState } from 'react';
import { visibleErrors } from '@/components/forms/field-errors';
import { Button } from '@/components/ui/button';
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ApiError } from '@/lib/api';
import { getAdmin, safeRedirect, signIn } from '@/lib/auth';
import { RouteError } from '@/components/layout/route-error';

export const Route = createFileRoute('/sign-in')({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } =>
    typeof search.redirect === 'string' ? { redirect: search.redirect } : {},
  // Already signed in: go straight on.
  beforeLoad: async ({ search }) => {
    if (await getAdmin()) {
      throw redirect({ href: safeRedirect(search.redirect) });
    }
  },
  errorComponent: RouteError,
  component: SignInPage,
});

function SignInPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [error, setError] = useState<string>();

  const form = useForm({
    defaultValues: { email: '', password: '' },
    validators: { onChange: signInSchema },
    onSubmit: async ({ value }) => {
      setError(undefined);
      try {
        await signIn(signInSchema.parse(value));
      } catch (caught) {
        setError(
          caught instanceof ApiError && caught.status === 429
            ? 'Too many attempts. Wait a few minutes and try again.'
            : caught instanceof ApiError
              ? caught.message
              : 'Something went wrong. Try again.',
        );
        return;
      }
      await navigate({ href: safeRedirect(search.redirect), replace: true });
    },
  });

  return (
    <div className="flex min-h-svh items-center justify-center bg-muted/40 p-6">
      <div className="w-full max-w-sm space-y-6 rounded-xl border bg-background p-6 shadow-sm">
        <div className="flex items-center gap-2">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <ShoppingBag className="size-4" />
          </div>
          <h1 className="text-lg font-semibold">EComShop Admin</h1>
        </div>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.Subscribe selector={(state) => state.submissionAttempts > 0}>
            {(submitted) => (
              <FieldGroup>
                <form.Field name="email">
                  {(field) => {
                    const errors = visibleErrors(field.state.meta, submitted);
                    return (
                      <Field data-invalid={errors.length > 0}>
                        <FieldLabel htmlFor={field.name}>Email</FieldLabel>
                        <Input
                          id={field.name}
                          type="email"
                          autoComplete="username"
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
                <form.Field name="password">
                  {(field) => {
                    const errors = visibleErrors(field.state.meta, submitted);
                    return (
                      <Field data-invalid={errors.length > 0}>
                        <FieldLabel htmlFor={field.name}>Password</FieldLabel>
                        <Input
                          id={field.name}
                          type="password"
                          autoComplete="current-password"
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
                {error && (
                  <p role="alert" className="text-sm text-destructive">
                    {error}
                  </p>
                )}
                <form.Subscribe selector={(state) => state.isSubmitting}>
                  {(isSubmitting) => (
                    <Button type="submit" disabled={isSubmitting}>
                      {isSubmitting ? 'Signing in…' : 'Sign in'}
                    </Button>
                  )}
                </form.Subscribe>
              </FieldGroup>
            )}
          </form.Subscribe>
        </form>
      </div>
    </div>
  );
}
