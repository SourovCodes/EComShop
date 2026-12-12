import {
  CATEGORY_NAME_MAX,
  TRANSLATION_LANGUAGES,
  type TranslationLanguage,
} from '@ecomshop/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { saveErrorMessage } from '@/components/forms/save-error';
import { Button } from '@/components/ui/button';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  LANGUAGE_LABELS,
  categoryTranslationsQuery,
  saveCategoryTranslations,
} from '@/lib/translations';

type Names = Record<TranslationLanguage, string>;
const NONE: Names = { fr: '', it: '', en: '' };

/**
 * A category's name in French, Italian and English, under its form in the
 * panel, with its own Save. An empty one shows the category's own name in
 * the storefront.
 */
export function CategoryTranslations({
  shopId,
  categoryId,
  onDirtyChange,
}: {
  shopId: string;
  categoryId: string;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const query = useQuery(categoryTranslationsQuery(shopId));
  const entry = query.data?.find((item) => item.categoryId === categoryId);
  const saved = entry?.translations ?? NONE;
  const [draft, setDraft] = useState<Names>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const names = draft ?? saved;
  const dirty = TRANSLATION_LANGUAGES.some(
    (language) => names[language].trim() !== saved[language],
  );
  const outdated = entry?.outdated ?? [];
  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await saveCategoryTranslations(shopId, categoryId, names);
      setDraft(undefined);
      toast.success('Saved the translated names');
    } catch (failure) {
      setError(saveErrorMessage(failure));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="space-y-4 border-t px-4 pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!saving && (dirty || outdated.length > 0)) void save();
      }}
    >
      <div>
        <h3 className="font-medium">Name in other languages</h3>
        <p className="text-sm text-muted-foreground">
          Shown to visitors reading the storefront in that language. Left empty,
          they see “{entry?.name ?? '…'}”.
        </p>
      </div>
      {query.isError && !query.data ? (
        <div className="space-y-2 text-sm">
          <p role="alert" className="text-destructive">
            The translated names could not be read.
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
        <fieldset disabled={!query.data || saving} className="space-y-4">
          <FieldGroup>
            {TRANSLATION_LANGUAGES.map((language) => (
              <Field key={language}>
                <FieldLabel htmlFor={`category-name-${language}`}>
                  {LANGUAGE_LABELS[language]}
                  {outdated.includes(language) && (
                    <span className="text-xs font-normal text-amber-600">
                      the name changed since: check
                    </span>
                  )}
                </FieldLabel>
                <Input
                  id={`category-name-${language}`}
                  value={names[language]}
                  maxLength={CATEGORY_NAME_MAX}
                  onChange={(event) =>
                    setDraft({ ...names, [language]: event.target.value })
                  }
                />
              </Field>
            ))}
          </FieldGroup>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="submit"
              variant="outline"
              disabled={saving || !(dirty || outdated.length > 0)}
            >
              {saving
                ? 'Saving…'
                : !dirty && outdated.length > 0
                  ? 'Mark as current'
                  : 'Save names'}
            </Button>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
        </fieldset>
      )}
    </form>
  );
}
