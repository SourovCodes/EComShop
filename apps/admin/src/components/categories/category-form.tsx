import { useForm, useStore } from '@tanstack/react-form';
import {
  CATEGORY_NAME_MAX,
  type CategoryInput,
  categoryInputSchema,
  slugify,
} from '@ecomshop/shared';
import {
  TRANSLATION_LOCALES,
  type TranslationLocale,
} from '@ecomshop/shared/constants';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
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
import { Switch } from '@/components/ui/switch';
import {
  deleteCategory,
  refreshCategories,
  removeCategoryImage,
  saveCategory,
  uploadCategoryImage,
} from '@/lib/categories';
import {
  LOCALE_LABELS,
  categoryTranslationsQuery,
  saveCategoryTranslation,
} from '@/lib/translations';
import { CategoryPicture, type PictureChange } from './category-picture';
import {
  type CategoryNode,
  deleteEffects,
  findNode,
  flatten,
  selfAndBelow,
} from './category-tree';

/** The Select's value for "no parent". */
const TOP = 'top';

/**
 * Creates a category (no `category`; `parentId` says where) or edits one.
 * Saves at once, then `onDone` closes the panel.
 */
export function CategoryForm({
  shopId,
  tree,
  category,
  gone = false,
  parentId = null,
  onDirtyChange,
  onDone,
  onCancel,
}: {
  shopId: string;
  tree: CategoryNode[];
  category?: CategoryNode;
  /** The category was deleted (by someone else, or a delete here just ended). */
  gone?: boolean;
  parentId?: string | null;
  onDirtyChange: (dirty: boolean) => void;
  onDone: () => void;
  /** Closes the panel, asking first if there are unsaved changes. */
  onCancel: () => void;
}) {
  // A new category's slug follows its name until it is edited by hand.
  const [slugEdited, setSlugEdited] = useState(category !== undefined);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // The picture is saved with the rest, by Save.
  const [picture, setPicture] = useState<PictureChange>({ kind: 'keep' });
  const [progress, setProgress] = useState<number | null>(null);
  // A new category that was created, but whose picture failed: the panel
  // stays open and saving again updates it instead of making another.
  const [createdId, setCreatedId] = useState<string>();
  // The upload under way, stopped if the panel closes; and whether it has
  // closed, so a save that ends later doesn't close a panel opened since.
  const upload = useRef<AbortController>(undefined);
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
      upload.current?.abort();
    };
  }, []);

  // Its name in the other languages: what was typed, on top of what is
  // saved (read when the panel opens; nothing yet for a new category).
  const [names, setNames] = useState<
    Partial<Record<TranslationLocale, string>>
  >({});
  const translations = useQuery({
    ...categoryTranslationsQuery(shopId, category?.id ?? ''),
    enabled: category !== undefined && !gone,
  });
  const savedName = (locale: TranslationLocale) =>
    translations.data?.[locale].name ?? '';
  // Not until the saved ones are known: an edit could wipe them.
  const namesReady = category === undefined || translations.data !== undefined;
  const changedNames = TRANSLATION_LOCALES.filter(
    (locale) =>
      names[locale] !== undefined && names[locale].trim() !== savedName(locale),
  );

  const defaultValues: CategoryInput = category
    ? {
        name: category.name,
        slug: category.slug,
        parentId: category.parentId,
        active: category.active,
      }
    : { name: '', slug: '', parentId, active: true };

  const form = useForm({
    defaultValues,
    validators: {
      onChange: categoryInputSchema,
      onSubmitAsync: async ({ value }) => {
        let saved;
        try {
          saved = await saveCategory(
            shopId,
            categoryInputSchema.parse(value),
            category?.id ?? createdId,
          );
        } catch (error) {
          return isConflict(error)
            ? { fields: { slug: error.message } }
            : { form: saveErrorMessage(error), fields: {} };
        }
        // Its names in the other languages, one request each: a failed one
        // doesn't stop the others, or the picture.
        const failedNames: string[] = [];
        let namesWhy = '';
        for (const locale of changedNames) {
          try {
            await saveCategoryTranslation(
              shopId,
              saved.id,
              locale,
              (names[locale] ?? '').trim(),
            );
          } catch (error) {
            failedNames.push(LOCALE_LABELS[locale]);
            namesWhy = sentence(errorMessage(error));
          }
        }
        // The inputs then show what is stored; the failed ones stay typed.
        if (category && changedNames.length > 0) {
          await translations.refetch();
        }
        const namesProblem =
          failedNames.length > 0
            ? `the ${failedNames.join(' and ')} name could not be saved. ${namesWhy}`
            : undefined;
        const isNew = !category && !createdId;
        const done = () => {
          if (!namesProblem || closed.current) return undefined;
          if (isNew) setCreatedId(saved.id);
          return {
            form: isNew
              ? `The category was created, but ${namesProblem} Save to try again.`
              : `Saved, but ${namesProblem}`,
            fields: {},
          };
        };
        if (picture.kind === 'keep') return done();
        const what = picture.kind === 'new' ? 'uploaded' : 'removed';
        try {
          if (picture.kind === 'new') {
            setProgress(0);
            upload.current = new AbortController();
            await uploadCategoryImage(
              shopId,
              saved.id,
              picture.file,
              setProgress,
              upload.current.signal,
            );
          } else {
            await removeCategoryImage(shopId, saved.id);
          }
          await refreshCategories(shopId);
          // Sent: saving again (for a name that failed) leaves it alone.
          if (namesProblem && !closed.current) setPicture({ kind: 'keep' });
          return done();
        } catch (error) {
          void refreshCategories(shopId);
          if (closed.current) return undefined; // stopped by closing
          const why = sentence(errorMessage(error));
          const alsoNames = namesProblem ? ` Also, ${namesProblem}` : '';
          if (isNew) {
            setCreatedId(saved.id);
            return {
              form: `The category was created, but its picture could not be ${what}. ${why}${alsoNames} Save to try again.`,
              fields: {},
            };
          }
          return {
            form: `Saved, but the picture could not be ${what}. ${why}${alsoNames}`,
            fields: {},
          };
        } finally {
          upload.current = undefined;
          if (!closed.current) setProgress(null);
        }
      },
    },
    onSubmit: () => {
      toast.success(category ? 'Category saved' : 'Category created');
      // Closed while saving: the panel open now may be another one.
      if (closed.current) return;
      onDirtyChange(false);
      onDone();
    },
  });

  // Changed from what was loaded (changing it back counts as unchanged).
  const fieldsChanged = useStore(form.store, (state) => !state.isDefaultValue);
  const changed =
    fieldsChanged || picture.kind !== 'keep' || changedNames.length > 0;
  // Unsaved changes to a category that is gone can't be saved: not asked about.
  useEffect(
    () => onDirtyChange(changed && !gone),
    [changed, gone, onDirtyChange],
  );

  // Where it can go: anywhere but itself and what's under it.
  const excluded = category ? selfAndBelow(category) : new Set<string>();
  const parents = flatten(tree).filter((node) => !excluded.has(node.id));
  const parentItems = [
    { value: TOP, label: 'None (top level)', name: 'None (top level)' },
    // The closed picker shows the whole trail: names can repeat.
    ...parents.map((node) => ({
      value: node.id,
      label: node.trail,
      name: node.name,
    })),
  ];
  const depthOf = new Map(parents.map((node) => [node.id, node.depth]));

  async function remove() {
    if (!category) return;
    setDeleting(true);
    try {
      await deleteCategory(shopId, category.id);
      onDirtyChange(false);
      toast.success('Category deleted');
      onDone();
    } catch (error) {
      toast.error(`Could not delete the category. ${errorMessage(error)}`);
      setDeleting(false);
      setConfirmDelete(false);
    }
  }

  if (gone) {
    return (
      <div className="space-y-4 px-4 pb-4">
        <p role="alert" className="text-sm">
          This category no longer exists: it was deleted.
        </p>
        <Button type="button" variant="outline" onClick={onDone}>
          Close
        </Button>
      </div>
    );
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
            <form.Field
              name="name"
              listeners={{
                onChange: ({ value }) => {
                  if (!slugEdited) form.setFieldValue('slug', slugify(value));
                },
              }}
            >
              {(field) => {
                const errors = visibleErrors(field.state.meta, submitted);
                return (
                  <Field data-invalid={errors.length > 0}>
                    <FieldLabel htmlFor="category-name">Name</FieldLabel>
                    <Input
                      id="category-name"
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

            <fieldset className="min-w-0 space-y-2">
              <legend className="text-sm font-medium">
                Name in other languages
              </legend>
              {TRANSLATION_LOCALES.map((locale) => (
                <div key={locale} className="flex items-center gap-2">
                  <label
                    htmlFor={`category-name-${locale}`}
                    className="w-20 shrink-0 text-sm text-muted-foreground"
                  >
                    {LOCALE_LABELS[locale]}
                  </label>
                  <Input
                    id={`category-name-${locale}`}
                    lang={locale}
                    maxLength={CATEGORY_NAME_MAX}
                    disabled={!namesReady}
                    value={names[locale] ?? savedName(locale)}
                    onChange={(event) =>
                      setNames((current) => ({
                        ...current,
                        [locale]: event.target.value,
                      }))
                    }
                  />
                </div>
              ))}
              {translations.isError ? (
                <p role="alert" className="text-sm text-destructive">
                  Could not read the translated names.{' '}
                  {sentence(errorMessage(translations.error))}{' '}
                  <button
                    type="button"
                    className="underline"
                    onClick={() => void translations.refetch()}
                  >
                    Try again
                  </button>
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Left empty, the shop shows the name above (German). The URL
                  slug is the same in every language.
                </p>
              )}
            </fieldset>

            <form.Field name="slug">
              {(field) => {
                const errors = visibleErrors(field.state.meta, submitted);
                return (
                  <Field data-invalid={errors.length > 0}>
                    <FieldLabel htmlFor="category-slug">URL slug</FieldLabel>
                    <Input
                      id="category-slug"
                      className="font-mono"
                      autoComplete="off"
                      value={field.state.value}
                      onChange={(event) => {
                        setSlugEdited(true);
                        field.handleChange(event.target.value);
                      }}
                      onBlur={field.handleBlur}
                      aria-invalid={errors.length > 0}
                    />
                    <FieldDescription>
                      Its web address:{' '}
                      {/* Follows the Parent field too, not only the slug. */}
                      <form.Subscribe
                        selector={(state) => state.values.parentId}
                      >
                        {(parentId) => (
                          <span className="font-mono">
                            {parentId
                              ? (findNode(tree, parentId)?.path ?? '')
                              : ''}
                            /{field.state.value || '…'}
                          </span>
                        )}
                      </form.Subscribe>
                      {category && field.state.value !== category.slug
                        ? '. Changing it changes the address of this category and everything under it.'
                        : ''}
                    </FieldDescription>
                    <FieldError errors={errors} />
                  </Field>
                );
              }}
            </form.Field>

            <form.Field name="parentId">
              {(field) => (
                <Field>
                  <FieldLabel htmlFor="category-parent">Parent</FieldLabel>
                  <Select
                    items={parentItems}
                    value={field.state.value ?? TOP}
                    onValueChange={(value) =>
                      field.handleChange(
                        value === TOP || value === null ? null : String(value),
                      )
                    }
                  >
                    <SelectTrigger id="category-parent" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {parentItems.map((item) => (
                        <SelectItem
                          key={item.value}
                          value={item.value}
                          style={{
                            paddingLeft: `${0.5 + (depthOf.get(item.value) ?? 0) * 1}rem`,
                          }}
                        >
                          {/* Indented under its parent, so the name is enough. */}
                          {item.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {category && field.state.value !== category.parentId && (
                    <FieldDescription>
                      It moves to the end of its new level, with everything
                      under it.
                    </FieldDescription>
                  )}
                </Field>
              )}
            </form.Field>

            <form.Subscribe selector={(state) => state.isSubmitting}>
              {(isSubmitting) => (
                <CategoryPicture
                  current={category?.image ?? null}
                  change={picture}
                  onChange={setPicture}
                  progress={progress}
                  disabled={isSubmitting}
                />
              )}
            </form.Subscribe>

            <form.Field name="active">
              {(field) => (
                <Field orientation="horizontal">
                  <Switch
                    id="category-active"
                    checked={field.state.value}
                    onCheckedChange={(checked) => field.handleChange(checked)}
                  />
                  <FieldLabel htmlFor="category-active" className="font-normal">
                    Active
                    <span className="text-muted-foreground">
                      (shown in the shop, with what's under it)
                    </span>
                  </FieldLabel>
                </Field>
              )}
            </form.Field>
            {category?.hiddenByParent && (
              <p className="text-sm text-muted-foreground">
                A category above it is inactive, so the shop doesn't show it
                either way.
              </p>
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
            <div className="flex gap-2">
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting
                  ? 'Saving…'
                  : category || createdId
                    ? 'Save category'
                    : 'Create category'}
              </Button>
              <Button type="button" variant="outline" onClick={onCancel}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </form.Subscribe>

      {category && (
        <div className="space-y-2 border-t pt-4">
          {!confirmDelete ? (
            <Button
              type="button"
              variant="destructive"
              onClick={() => setConfirmDelete(true)}
            >
              Delete category
            </Button>
          ) : (
            <div
              role="alert"
              className="space-y-2 rounded-lg border border-destructive/50 p-3 text-sm"
            >
              <p>Delete “{category.name}”? This can't be undone.</p>
              {deleteEffects(tree, category).map((line) => (
                <p key={line}>{line}</p>
              ))}
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  disabled={deleting}
                  onClick={() => void remove()}
                >
                  {deleting ? 'Deleting…' : 'Delete'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={deleting}
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </form>
  );
}

/** A message as a sentence: ends with a full stop if it has none. */
function sentence(message: string): string {
  return /[.!?]$/.test(message) ? message : `${message}.`;
}
