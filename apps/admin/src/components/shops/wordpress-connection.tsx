import { useForm, useStore } from '@tanstack/react-form';
import { useQuery } from '@tanstack/react-query';
import {
  wordpressConnectionInputSchema,
  type WordPressConnection,
  type WordPressConnectionInput,
  type WordPressConnectionTest,
  type WordPressWriteAccess,
} from '@ecomshop/shared';
import { CheckIcon, TriangleAlertIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { visibleErrors } from '@/components/forms/field-errors';
import { FormError } from '@/components/forms/form-error';
import { errorMessage, saveErrorMessage } from '@/components/forms/save-error';
import { ApiError } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { WordPressCategorySendSheet } from '@/components/shops/wordpress-category-send';
import { WordPressPreviewSheet } from '@/components/shops/wordpress-preview';
import { WordPressProductSend } from '@/components/shops/wordpress-product-send';
import { formatCount } from '@/lib/format';
import {
  removeWordPressConnection,
  saveWordPressConnection,
  testWordPressConnection,
  wordpressConnectionQuery,
} from '@/lib/wordpress';

/** A test's outcome: what WooCommerce said, or why it failed. */
type TestState =
  | { status: 'running' }
  | { status: 'ok'; result: WordPressConnectionTest }
  | { status: 'failed'; message: string };

/**
 * The shop's WordPress (WooCommerce) site, for admins: its address and
 * REST API key pair (stored encrypted by the API, never shown again), and
 * a test that reads the site. Saving tests at once.
 */
export function WordPressConnectionCard({ shopId }: { shopId: string }) {
  const query = useQuery(wordpressConnectionQuery(shopId));
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          WordPress shop
          {query.data &&
            (query.data.connection ? (
              <Badge>Connected</Badge>
            ) : (
              <Badge variant="outline">Not connected</Badge>
            ))}
        </CardTitle>
        <CardDescription>
          Until our storefront is ready, the shop runs on WordPress
          (WooCommerce). Connect it to send it this shop’s categories and
          products from here; Preview takeover shows how they’d match the ones
          it has.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {query.isPending ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : query.isError ? (
          <p role="alert" className="text-sm text-destructive">
            {errorMessage(query.error)}{' '}
            <button
              type="button"
              className="underline"
              onClick={() => void query.refetch()}
            >
              Try again
            </button>
          </p>
        ) : (
          // Not keyed by the connection: connecting must keep this form (and
          // the test it starts) on screen.
          <ConnectionForm shopId={shopId} connection={query.data.connection} />
        )}
      </CardContent>
    </Card>
  );
}

function ConnectionForm({
  shopId,
  connection,
}: {
  shopId: string;
  connection: WordPressConnection | null;
}) {
  const [test, setTest] = useState<TestState>();
  const [removing, setRemoving] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);

  const runTest = async () => {
    setTest({ status: 'running' });
    try {
      setTest({ status: 'ok', result: await testWordPressConnection(shopId) });
    } catch (error) {
      setTest({ status: 'failed', message: errorMessage(error) });
    }
  };

  const form = useForm({
    defaultValues: {
      url: connection?.url ?? '',
      consumerKey: '',
      consumerSecret: '',
    } as WordPressConnectionInput,
    validators: {
      onChange: wordpressConnectionInputSchema,
      onSubmitAsync: async ({ value }) => {
        try {
          await saveWordPressConnection(
            shopId,
            wordpressConnectionInputSchema.parse(value),
          );
        } catch (error) {
          // A 503 is the server's setup (no SECRETS_KEY): trying again won't
          // help, so its message is shown as it is.
          return {
            form:
              error instanceof ApiError && error.status === 503
                ? error.message
                : saveErrorMessage(error),
            fields: {},
          };
        }
        return undefined;
      },
    },
    onSubmit: ({ value }) => {
      toast.success(connection ? 'Connection saved' : 'Shop connected');
      form.reset({
        url: wordpressConnectionInputSchema.parse(value).url,
        consumerKey: '',
        consumerSecret: '',
      });
      // Saving says nothing about the keys: try them at once.
      void runTest();
    },
  });
  const changed = useStore(form.store, (state) => !state.isDefaultValue);

  const disconnect = async () => {
    if (
      !window.confirm(
        'Disconnect this shop from WordPress? Its saved keys are deleted; nothing changes on the WordPress site.',
      )
    ) {
      return;
    }
    setRemoving(true);
    try {
      await removeWordPressConnection(shopId);
      toast.success('Shop disconnected');
      form.reset({ url: '', consumerKey: '', consumerSecret: '' });
      setTest(undefined);
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setRemoving(false);
  };

  const keyFields = [
    {
      name: 'consumerKey',
      label: 'Consumer key',
      placeholder: 'ck_…',
    },
    {
      name: 'consumerSecret',
      label: 'Consumer secret',
      placeholder: 'cs_…',
    },
  ] as const;

  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.Subscribe selector={(state) => state.submissionAttempts > 0}>
        {(submitted) => (
          <FieldGroup>
            <form.Field name="url">
              {(field) => {
                const errors = visibleErrors(field.state.meta, submitted);
                return (
                  <Field data-invalid={errors.length > 0}>
                    <FieldLabel htmlFor="wordpress-url">
                      WordPress site
                    </FieldLabel>
                    <Input
                      id="wordpress-url"
                      inputMode="url"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="https://shop.example.ch"
                      value={field.state.value}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                      onBlur={field.handleBlur}
                      aria-invalid={errors.length > 0}
                    />
                    <FieldDescription>
                      The shop’s address, with https:// (or http:// for a site
                      without it: the secret is never sent then, but the
                      consumer key and the data travel unencrypted).
                    </FieldDescription>
                    <FieldError errors={errors} />
                  </Field>
                );
              }}
            </form.Field>
            <div className="grid gap-4 sm:grid-cols-2">
              {keyFields.map(({ name, label, placeholder }) => (
                <form.Field key={name} name={name}>
                  {(field) => {
                    const errors = visibleErrors(field.state.meta, submitted);
                    const id = `wordpress-${name}`;
                    return (
                      <Field data-invalid={errors.length > 0}>
                        <FieldLabel htmlFor={id}>{label}</FieldLabel>
                        <Input
                          id={id}
                          type="password"
                          autoComplete="off"
                          spellCheck={false}
                          placeholder={
                            connection
                              ? 'Saved: leave empty to keep'
                              : placeholder
                          }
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
              ))}
              <FieldDescription className="sm:col-span-2">
                {connection && (
                  <>
                    Saved key: {connection.consumerKeyHint}; a new address needs
                    the keys again.{' '}
                  </>
                )}
                In WordPress: WooCommerce → Settings → Advanced → REST API → Add
                key, with Read/Write permissions. The keys are stored encrypted
                and never shown again.
              </FieldDescription>
            </div>
          </FieldGroup>
        )}
      </form.Subscribe>

      {connection && <WriteAccessNote access={connection.writeAccess} />}

      <TestResult test={test} />

      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <div className="space-y-2">
            <form.Subscribe selector={(state) => state.errorMap.onSubmit}>
              {(error) => <FormError error={error} />}
            </form.Subscribe>
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                disabled={isSubmitting || removing || !changed}
              >
                {isSubmitting ? 'Saving…' : connection ? 'Save' : 'Connect'}
              </Button>
              {connection && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    // It tests what's saved: save the form's changes first
                    // (saving tests them).
                    disabled={
                      isSubmitting ||
                      removing ||
                      changed ||
                      test?.status === 'running'
                    }
                    title={
                      changed
                        ? 'Save first: saving tests the changes'
                        : undefined
                    }
                    onClick={() => void runTest()}
                  >
                    {test?.status === 'running'
                      ? 'Testing…'
                      : 'Test connection'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    // Reads with the saved connection, like the test.
                    disabled={isSubmitting || removing || changed}
                    title={
                      changed ? 'Save first: it reads what’s saved' : undefined
                    }
                    onClick={() => setPreviewOpen(true)}
                  >
                    Preview takeover
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isSubmitting || removing || changed}
                    title={
                      changed ? 'Save first: it uses what’s saved' : undefined
                    }
                    onClick={() => setSendOpen(true)}
                  >
                    Send categories
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="text-destructive"
                    disabled={isSubmitting || removing}
                    onClick={() => void disconnect()}
                  >
                    Disconnect
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </form.Subscribe>
      {connection && (
        <>
          <WordPressProductSend
            shopId={shopId}
            writeAccess={connection.writeAccess}
            disabled={changed}
          />
          <WordPressPreviewSheet
            shopId={shopId}
            open={previewOpen}
            onOpenChange={setPreviewOpen}
          />
          <WordPressCategorySendSheet
            shopId={shopId}
            open={sendOpen}
            onOpenChange={setSendOpen}
          />
        </>
      )}
    </form>
  );
}

/** Whether changes may be sent to the site from this API, and why. */
function WriteAccessNote({ access }: { access: WordPressWriteAccess }) {
  return (
    <p className="text-sm text-muted-foreground">
      {access === 'test-site'
        ? 'Sending changes: allowed, as a .local test site.'
        : access === 'live'
          ? 'Sending changes: allowed.'
          : 'Sending changes: off here. Only the live server (WORDPRESS_WRITES=on) or a .local test site may receive changes; reading works everywhere.'}
    </p>
  );
}

function TestResult({ test }: { test: TestState | undefined }) {
  if (!test || test.status === 'running') return null;
  if (test.status === 'failed') {
    return (
      <p
        role="alert"
        className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
      >
        <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
        {test.message}
      </p>
    );
  }
  const { siteName, products, categories } = test.result;
  return (
    <output className="flex items-start gap-2 rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100">
      <CheckIcon className="mt-0.5 size-4 shrink-0" />
      <span>
        Connected{siteName && <> to {siteName}</>}: WooCommerce has{' '}
        {formatCount(products)} {products === 1 ? 'product' : 'products'} and{' '}
        {formatCount(categories)} {categories === 1 ? 'category' : 'categories'}
        .
      </span>
    </output>
  );
}
