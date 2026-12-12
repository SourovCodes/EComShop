import {
  SHOP_TYPES,
  TRANSLATION_LANGUAGES,
  TRANSLATION_NAME_MAX,
  type ProductTexts,
  type ProductTranslation,
  type ShopType,
  type TranslationLanguage,
} from '@ecomshop/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { RichTextEditor } from '@/components/forms/rich-text-editor';
import { saveErrorMessage } from '@/components/forms/save-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { SHOP_TYPE_LABELS } from '@/lib/labels';
import {
  LANGUAGE_LABELS,
  productTranslationsQuery,
  saveProductTranslation,
} from '@/lib/translations';

const NONE = { b2c: '', b2b: '', edu: '' };
const EMPTY: ProductTexts = {
  name: NONE,
  shortDescription: NONE,
  longDescription: NONE,
};
const FIELDS = ['name', 'shortDescription', 'longDescription'] as const;
type TextField = (typeof FIELDS)[number];
const FIELD_LABELS: Record<TextField, string> = {
  name: 'Title',
  shortDescription: 'Short description',
  longDescription: 'Long description',
};

/** Only the texts: what is saved, and what a draft is compared with. */
function textsOf(translation: ProductTranslation | null): ProductTexts {
  return translation
    ? {
        name: translation.name,
        shortDescription: translation.shortDescription,
        longDescription: translation.longDescription,
      }
    : EMPTY;
}

function sameTexts(a: ProductTexts, b: ProductTexts): boolean {
  return FIELDS.every((field) =>
    SHOP_TYPES.every((type) => a[field][type] === b[field][type]),
  );
}

/**
 * A product's texts in French, Italian and English: a card on the product
 * page that saves on its own, one language at a time. Also for products
 * from Kontor, whose German texts can't be changed here. What is left
 * empty shows the German text in the storefront.
 */
export function ProductTranslations({
  productId,
  readOnly,
  onDirtyChange,
}: {
  productId: string;
  /** Shown, not edited (shop managers). */
  readOnly: boolean;
  /** Unsaved translations, for the page's one question before leaving. */
  onDirtyChange: (dirty: boolean) => void;
}) {
  const query = useQuery(productTranslationsQuery(productId));
  const [language, setLanguage] = useState<TranslationLanguage>('fr');
  // What was typed and not saved yet, by language; kept across the tabs.
  const [drafts, setDrafts] = useState<
    Partial<Record<TranslationLanguage, ProductTexts>>
  >({});
  // Remounts a language's editors once saved: they don't follow new values.
  const [saves, setSaves] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const data = query.data;
  const unsaved = (which: TranslationLanguage) => {
    const draft = drafts[which];
    return (
      draft !== undefined &&
      data !== undefined &&
      !sameTexts(draft, textsOf(data.translations[which]))
    );
  };
  const someUnsaved = TRANSLATION_LANGUAGES.some(unsaved);
  useEffect(() => {
    onDirtyChange(someUnsaved);
  }, [someUnsaved, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
  // The drafts as they are now, for a save that ends later.
  const latestDrafts = useRef(drafts);
  useEffect(() => {
    latestDrafts.current = drafts;
  }, [drafts]);

  const translation = data?.translations[language] ?? null;
  const saved = textsOf(translation);
  const draft = drafts[language] ?? saved;
  const dirty = unsaved(language);

  const save = async () => {
    // Nothing to save: Enter in an unchanged title does nothing.
    if (saving || !(dirty || translation?.outdated)) return;
    setSaving(true);
    setError(null);
    const sent = draft;
    try {
      const result = await saveProductTranslation(productId, language, sent);
      // Typed while the save ran (the editors can't be locked meanwhile):
      // it stays on top, unsaved, and the editors are left alone.
      const now = latestDrafts.current[language];
      if (!now || sameTexts(now, sent)) {
        setDrafts((all) => ({ ...all, [language]: undefined }));
        setSaves((n) => n + 1);
      }
      toast.success(
        result
          ? `Saved the ${LANGUAGE_LABELS[language]} texts`
          : `Removed the ${LANGUAGE_LABELS[language]} texts`,
      );
    } catch (failure) {
      setError(saveErrorMessage(failure));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <Tabs
        value={language}
        onValueChange={(value) => {
          setLanguage(value as TranslationLanguage);
          setError(null);
        }}
      >
        <CardHeader>
          <CardTitle>Translations</CardTitle>
          <CardDescription>
            What visitors reading the storefront in another language see. A text
            left empty shows the German one.
          </CardDescription>
          <CardAction>
            <TabsList>
              {TRANSLATION_LANGUAGES.map((which) => (
                <TabsTrigger key={which} value={which}>
                  {LANGUAGE_LABELS[which]}
                  {unsaved(which) ? (
                    <span className="text-xs font-normal text-muted-foreground">
                      unsaved
                    </span>
                  ) : data?.translations[which]?.outdated ? (
                    <span className="text-xs font-normal text-amber-600">
                      check
                    </span>
                  ) : (
                    data &&
                    !data.translations[which] && (
                      <span className="text-xs font-normal text-muted-foreground">
                        none
                      </span>
                    )
                  )}
                </TabsTrigger>
              ))}
            </TabsList>
          </CardAction>
        </CardHeader>
        <CardContent>
          {!data ? (
            query.isError ? (
              <div className="space-y-2 text-sm">
                <p role="alert" className="text-destructive">
                  The translations could not be read.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void query.refetch()}
                >
                  Try again
                </Button>
              </div>
            ) : (
              <Skeleton className="h-24 w-full" />
            )
          ) : (
            <div className="space-y-6">
              {translation?.outdated && (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                  The German texts changed after this translation was saved.
                  {readOnly
                    ? ''
                    : ' Check it against them, then save (also unchanged) to mark it as current.'}
                </p>
              )}
              <LanguageTexts
                key={`${language}-${saves}`}
                language={language}
                source={data.source}
                saved={saved}
                draft={draft}
                disabled={readOnly || saving}
                readOnly={readOnly}
                onChange={(field, type, value) =>
                  // From the latest draft: two editors may report at once.
                  setDrafts((now) => {
                    const base = now[language] ?? saved;
                    return {
                      ...now,
                      [language]: {
                        ...base,
                        [field]: { ...base[field], [type]: value },
                      },
                    };
                  })
                }
                onEnter={() => void save()}
              />
              {!readOnly && (
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    disabled={saving || !(dirty || translation?.outdated)}
                    onClick={() => void save()}
                  >
                    {saving
                      ? 'Saving…'
                      : !dirty && translation?.outdated
                        ? 'Mark as current'
                        : `Save ${LANGUAGE_LABELS[language]}`}
                  </Button>
                  {dirty && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={saving}
                      onClick={() => {
                        setDrafts((now) => ({ ...now, [language]: undefined }));
                        setSaves((n) => n + 1);
                        setError(null);
                      }}
                    >
                      Discard
                    </Button>
                  )}
                  {translation && !dirty && !translation.outdated && (
                    <Badge variant="secondary">Saved</Badge>
                  )}
                  {error && (
                    <p role="alert" className="text-sm text-destructive">
                      {error}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Tabs>
    </Card>
  );
}

/**
 * One language's fields: for each version (B2C, B2B, Edu) the product has
 * a text in, that text in German and a field for its translation.
 */
function LanguageTexts({
  language,
  source,
  saved,
  draft,
  disabled,
  readOnly,
  onChange,
  onEnter,
}: {
  language: TranslationLanguage;
  source: ProductTexts;
  saved: ProductTexts;
  draft: ProductTexts;
  disabled: boolean;
  readOnly: boolean;
  onChange: (field: TextField, type: ShopType, value: string) => void;
  onEnter: () => void;
}) {
  // A text with nothing in German has nothing to translate; one that was
  // translated anyway still shows, so it can be emptied.
  const shown = (field: TextField, type: ShopType) =>
    source[field][type] !== '' || saved[field][type] !== '';
  const types = SHOP_TYPES.filter((type) =>
    FIELDS.some((field) => shown(field, type)),
  );
  const set = onChange;

  if (types.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        This product has no texts to translate yet.
      </p>
    );
  }
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-8">
      {types.map((type) => (
        <section key={type} className="space-y-4">
          {types.length > 1 && (
            <h3 className="text-sm font-medium">
              {SHOP_TYPE_LABELS[type]} version
            </h3>
          )}
          <FieldGroup>
            {FIELDS.filter((field) => shown(field, type)).map((field) => {
              const id = `translation-${language}-${field}-${type}`;
              const german = source[field][type];
              return (
                <Field key={field}>
                  <FieldLabel id={`${id}-label`} htmlFor={id}>
                    {FIELD_LABELS[field]}
                  </FieldLabel>
                  {field === 'name' ? (
                    <>
                      <p className="text-sm text-muted-foreground">
                        <span className="font-medium">German:</span>{' '}
                        {german || '(none)'}
                      </p>
                      <Input
                        id={id}
                        value={draft.name[type]}
                        maxLength={TRANSLATION_NAME_MAX}
                        readOnly={readOnly}
                        onChange={(event) =>
                          set('name', type, event.target.value)
                        }
                        onKeyDown={(event) => {
                          // Inside the product's form: Enter saves this
                          // translation, not the product.
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            if (!readOnly) onEnter();
                          }
                        }}
                      />
                    </>
                  ) : (
                    <>
                      <details className="text-sm">
                        <summary className="cursor-pointer text-muted-foreground">
                          <span className="font-medium">German text</span>
                          {german === '' && ' (none)'}
                        </summary>
                        {german !== '' && (
                          <div className="mt-2">
                            <RichTextEditor
                              // Remounted when the German text changes:
                              // an editor doesn't follow a new value.
                              key={german}
                              id={`${id}-german`}
                              labelId={`${id}-label`}
                              size="small"
                              value={german}
                              onChange={() => {}}
                              readOnly
                            />
                          </div>
                        )}
                      </details>
                      <RichTextEditor
                        id={id}
                        labelId={`${id}-label`}
                        size={field === 'shortDescription' ? 'small' : 'large'}
                        value={draft[field][type]}
                        onChange={(html) => set(field, type, html)}
                        readOnly={readOnly}
                      />
                    </>
                  )}
                </Field>
              );
            })}
          </FieldGroup>
        </section>
      ))}
    </fieldset>
  );
}
