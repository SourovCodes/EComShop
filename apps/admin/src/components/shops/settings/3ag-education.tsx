import { useState } from 'react';
import { eduSettingsSchema, SHOPS, type EduSettings } from '@ecomshop/shared';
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
import { Textarea } from '@/components/ui/textarea';
import type { ShopSettingsProps } from './index';

const TEXT_FIELDS = [
  {
    name: 'phone',
    label: 'Phone',
    hint: 'Shown in the header and footer. Empty hides it.',
  },
  {
    name: 'phoneHours',
    label: 'Phone hours',
    hint: 'When the phone is answered, e.g. “Mo. - Fr. 9-15 Uhr”.',
  },
  { name: 'email', label: 'Email', hint: 'Shown in the footer.' },
  {
    name: 'address',
    label: 'Address',
    hint: 'Shown in the footer, with a link to the map.',
  },
] as const;

/** The lines of a text, trimmed, without the empty ones. */
function announcementLines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

/**
 * 3ag Education's own settings: what its storefront's header, banner and
 * footer show (eduSettingsSchema in shared).
 */
export function EduSettingsFields({
  value,
  onChange,
  onBlur,
  showErrors,
}: ShopSettingsProps) {
  // Settings saved by an older version may lack a field: fill those in.
  const settings: EduSettings = {
    ...SHOPS['3ag-education'].defaults,
    ...(value as Partial<EduSettings>),
  };
  // The textarea keeps what was typed (an empty last line too); the
  // setting is its lines.
  const [announcements, setAnnouncements] = useState(() =>
    settings.announcements.join('\n'),
  );
  const parsed = eduSettingsSchema.safeParse(settings);
  const errorsOf = (name: keyof EduSettings) =>
    showErrors && !parsed.success
      ? parsed.error.issues
          .filter((issue) => issue.path[0] === name)
          .map((issue) => ({ message: issue.message }))
      : [];

  return (
    <FieldSet>
      <FieldLegend>Storefront</FieldLegend>
      <FieldDescription>
        Only 3ag Education has these. A change shows on its storefront within a
        minute or so.
      </FieldDescription>
      <FieldGroup>
        <div className="grid gap-4 sm:grid-cols-2">
          {TEXT_FIELDS.map(({ name, label, hint }) => {
            const errors = errorsOf(name);
            return (
              <Field key={name} data-invalid={errors.length > 0}>
                <FieldLabel htmlFor={`settings-${name}`}>{label}</FieldLabel>
                <Input
                  id={`settings-${name}`}
                  type={name === 'email' ? 'email' : 'text'}
                  value={settings[name]}
                  onChange={(event) =>
                    onChange({ ...settings, [name]: event.target.value })
                  }
                  onBlur={onBlur}
                  aria-invalid={errors.length > 0}
                />
                <FieldDescription>{hint}</FieldDescription>
                <FieldError errors={errors} />
              </Field>
            );
          })}
        </div>
        {(() => {
          const errors = errorsOf('announcements');
          return (
            <Field data-invalid={errors.length > 0}>
              <FieldLabel htmlFor="settings-announcements">
                Announcements
              </FieldLabel>
              <Textarea
                id="settings-announcements"
                rows={3}
                placeholder="Adventskalender Aktion"
                value={announcements}
                onChange={(event) => {
                  setAnnouncements(event.target.value);
                  onChange({
                    ...settings,
                    announcements: announcementLines(event.target.value),
                  });
                }}
                onBlur={onBlur}
                aria-invalid={errors.length > 0}
              />
              <FieldDescription>
                One per line, up to 5, each up to 120 characters. Shown in turn
                in the banner under the menu; with none, there is no banner.
              </FieldDescription>
              <FieldError errors={errors} />
            </Field>
          );
        })()}
      </FieldGroup>
    </FieldSet>
  );
}
