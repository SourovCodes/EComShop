import { useSuspenseQuery } from '@tanstack/react-query';
import {
  htmlTextLength,
  type Product,
  type ProductTranslation,
  productText,
  productTranslationInputSchema,
  SHORT_DESCRIPTION_MAX_TEXT,
} from '@ecomshop/shared';
import {
  SHOP_TYPES,
  type ShopType,
  TRANSLATION_LOCALES,
  type TranslationLocale,
} from '@ecomshop/shared/constants';
import { useState } from 'react';
import { toast } from 'sonner';
import { FormError } from '@/components/forms/form-error';
import { RichTextEditor } from '@/components/forms/rich-text-editor';
import { saveErrorMessage } from '@/components/forms/save-error';
import { useLeaveGuard } from '@/components/forms/use-leave-guard';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { SHOP_TYPE_LABELS } from '@/lib/labels';
import {
  LOCALE_LABELS,
  productTranslationsQuery,
  saveProductTranslation,
} from '@/lib/translations';
import {
  type TextField,
  changedLocales,
  fieldErrors,
  isEmptyTranslation,
} from './translation-edits';

type Edits = Partial<Record<TranslationLocale, ProductTranslation>>;

/**
 * The product's texts in French, Italian and English, a card under the
 * German ones. It saves on its own (its own Save, or ⌘S from inside it),
 * apart from the product form's Save. `readOnly` for a shop manager.
 */
export function ProductTranslationsCard({
  product,
  readOnly,
}: {
  product: Product;
  readOnly: boolean;
}) {
  const { data: saved } = useSuspenseQuery(
    productTranslationsQuery(product.id),
  );
  const [locale, setLocale] = useState<TranslationLocale>('fr');
  const [type, setType] = useState<ShopType>('b2c');
  // What was typed, per language, on top of what is saved.
  const [edits, setEdits] = useState<Edits>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  // The editors don't follow outside changes to their value: a new key
  // remounts them after Discard and after a save (which cleans the HTML).
  const [editorsKey, setEditorsKey] = useState(0);

  const changed = changedLocales(saved, edits);
  const dirty = changed.length > 0;
  useLeaveGuard(
    () => dirty,
    'You have unsaved translations. Leave without saving them?',
  );

  const shown = edits[locale] ?? saved[locale];
  const german = productText(product, type);
  const errors = fieldErrors(shown);

  const setText = (field: TextField, value: string) => {
    setError(undefined);
    setEdits((current) => {
      const base = current[locale] ?? saved[locale];
      return {
        ...current,
        [locale]: { ...base, [field]: { ...base[field], [type]: value } },
      };
    });
  };

  const discard = () => {
    setEdits({});
    setError(undefined);
    setEditorsKey((key) => key + 1);
  };

  async function save() {
    if (saving || !dirty) return;
    const sent: Edits = {};
    for (const changedLocale of changed) {
      const parsed = productTranslationInputSchema.safeParse(
        edits[changedLocale],
      );
      if (!parsed.success) {
        // Show the language (and version) with the problem.
        setLocale(changedLocale);
        const version = parsed.error.issues[0]?.path[1];
        if (SHOP_TYPES.includes(version as ShopType)) {
          setType(version as ShopType);
        }
        setError(`Check the ${LOCALE_LABELS[changedLocale]} texts first.`);
        return;
      }
      sent[changedLocale] = parsed.data;
    }
    setSaving(true);
    setError(undefined);
    try {
      for (const changedLocale of changed) {
        const input = sent[changedLocale];
        if (!input) continue;
        await saveProductTranslation(product.id, changedLocale, input);
        // Anything typed while it was being saved stays, unsaved.
        setEdits((current) => {
          const now = current[changedLocale];
          if (now && !sameTexts(now, edits[changedLocale])) return current;
          const { [changedLocale]: _done, ...rest } = current;
          return rest;
        });
      }
      setEditorsKey((key) => key + 1);
      toast.success('Translations saved');
    } catch (failure) {
      setError(saveErrorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card
      // The product form's ⌘S leaves this card to its own Save.
      data-own-save
      onKeyDown={(event) => {
        if (
          !readOnly &&
          (event.metaKey || event.ctrlKey) &&
          !event.altKey &&
          !event.shiftKey &&
          event.key.toLowerCase() === 's'
        ) {
          event.preventDefault();
          void save();
        }
      }}
    >
      <Tabs
        value={locale}
        onValueChange={(next) => setLocale(next as TranslationLocale)}
        className="gap-4"
      >
        <CardHeader>
          <CardTitle>Translations</CardTitle>
          <CardDescription>
            The texts in the shops’ other languages. A field left empty shows
            the German text.
            {readOnly ? ' Only an admin can change them.' : ''}
          </CardDescription>
          <CardAction>
            <TabsList aria-label="Language">
              {TRANSLATION_LOCALES.map((each) => (
                <TabsTrigger key={each} value={each}>
                  {LOCALE_LABELS[each]}
                  {changed.includes(each) ? (
                    <>
                      <span
                        aria-hidden
                        className="size-1.5 rounded-full bg-amber-500"
                      />
                      <span className="sr-only">, unsaved changes</span>
                    </>
                  ) : (
                    isEmptyTranslation(saved[each]) && (
                      <span className="text-xs font-normal text-muted-foreground">
                        empty
                      </span>
                    )
                  )}
                </TabsTrigger>
              ))}
            </TabsList>
          </CardAction>
        </CardHeader>
        <CardContent>
          <TabsContent value={locale}>
            <Tabs
              value={type}
              onValueChange={(next) => setType(next as ShopType)}
              className="gap-4"
            >
              <TabsList aria-label="Shop type">
                {SHOP_TYPES.map((each) => (
                  <TabsTrigger key={each} value={each}>
                    {SHOP_TYPE_LABELS[each]}
                  </TabsTrigger>
                ))}
              </TabsList>
              <TabsContent value={type}>
                <FieldGroup key={`${locale}-${type}-${editorsKey}`}>
                  <Field data-invalid={errors.name[type] !== undefined}>
                    <FieldLabel htmlFor="translation-name">Title</FieldLabel>
                    <Input
                      id="translation-name"
                      lang={locale}
                      value={shown.name[type]}
                      disabled={readOnly}
                      placeholder={german.name}
                      onChange={(event) => setText('name', event.target.value)}
                      // Enter would submit the product form around this card.
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') event.preventDefault();
                      }}
                      aria-invalid={errors.name[type] !== undefined}
                    />
                    <FieldDescription>
                      German: <span lang="de">{german.name || 'none'}</span>
                    </FieldDescription>
                    <FieldError errors={messages(errors.name[type])} />
                  </Field>

                  <Field
                    data-invalid={errors.shortDescription[type] !== undefined}
                  >
                    <FieldLabel
                      id="translation-short-label"
                      onClick={() =>
                        document.getElementById('translation-short')?.focus()
                      }
                    >
                      Short description
                    </FieldLabel>
                    <RichTextEditor
                      id="translation-short"
                      labelId="translation-short-label"
                      size="small"
                      value={shown.shortDescription[type]}
                      onChange={(html) => setText('shortDescription', html)}
                      invalid={errors.shortDescription[type] !== undefined}
                      readOnly={readOnly}
                    />
                    <FieldDescription className="flex justify-end tabular-nums">
                      {htmlTextLength(shown.shortDescription[type])} /{' '}
                      {SHORT_DESCRIPTION_MAX_TEXT}
                    </FieldDescription>
                    <FieldError
                      errors={messages(errors.shortDescription[type])}
                    />
                    <GermanText
                      id="translation-short-german"
                      html={german.shortDescription}
                    />
                  </Field>

                  <Field
                    data-invalid={errors.longDescription[type] !== undefined}
                  >
                    <FieldLabel
                      id="translation-long-label"
                      onClick={() =>
                        document.getElementById('translation-long')?.focus()
                      }
                    >
                      Long description
                    </FieldLabel>
                    <RichTextEditor
                      id="translation-long"
                      labelId="translation-long-label"
                      value={shown.longDescription[type]}
                      onChange={(html) => setText('longDescription', html)}
                      invalid={errors.longDescription[type] !== undefined}
                      readOnly={readOnly}
                    />
                    <FieldError
                      errors={messages(errors.longDescription[type])}
                    />
                    <GermanText
                      id="translation-long-german"
                      html={german.longDescription}
                    />
                  </Field>
                </FieldGroup>
              </TabsContent>
            </Tabs>
          </TabsContent>

          {!readOnly && (
            <div className="mt-6 space-y-2">
              <div className="flex flex-wrap items-center justify-end gap-2">
                {dirty && (
                  <>
                    <span className="mr-auto flex items-center gap-2 text-sm text-amber-700 dark:text-amber-400">
                      <span
                        aria-hidden
                        className="size-2 rounded-full bg-amber-500"
                      />
                      Unsaved translations
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={saving}
                      onClick={discard}
                    >
                      Discard
                    </Button>
                  </>
                )}
                <Button
                  type="button"
                  disabled={saving || !dirty}
                  onClick={() => void save()}
                >
                  {saving ? 'Saving…' : 'Save translations'}
                </Button>
              </div>
              <FormError error={error} />
            </div>
          )}
        </CardContent>
      </Tabs>
    </Card>
  );
}

/** The German text a translation stands for, folded away under its field. */
function GermanText({ id, html }: { id: string; html: string }) {
  if (!html) {
    return (
      <p className="text-sm text-muted-foreground">No German text to show.</p>
    );
  }
  return (
    <details className="text-sm">
      <summary id={`${id}-label`} className="cursor-pointer select-none">
        German text
      </summary>
      <div lang="de" className="mt-2">
        <RichTextEditor
          id={id}
          labelId={`${id}-label`}
          size="small"
          value={html}
          onChange={() => undefined}
          readOnly
        />
      </div>
    </details>
  );
}

function messages(message: string | undefined) {
  return message ? [{ message }] : [];
}

function sameTexts(a: ProductTranslation, b: ProductTranslation | undefined) {
  return JSON.stringify(a) === JSON.stringify(b);
}
