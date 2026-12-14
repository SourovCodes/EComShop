'use client';

import {
  COUNTRIES,
  CUSTOMER_PASSWORD_MIN,
  ORGANIZATION_PERMISSIONS,
  ROLE_PERMISSIONS,
  memberPermissions,
  type Address,
  type InvitationPreview,
  type OrganizationInvitation,
  type OrganizationLocation,
  type OrganizationMember,
} from '@ecomshop/shared';
import Link from 'next/link';
import {
  useActionState,
  useEffect,
  useState,
  useSyncExternalStore,
  useTransition,
  type ReactNode,
} from 'react';
import {
  acceptInvitationAction,
  changePasswordAction,
  deleteLocationAction,
  forgotPasswordAction,
  invitationPreview,
  inviteAction,
  registerAction,
  removeMemberAction,
  resendInvitationAction,
  resetPasswordAction,
  revokeInvitationAction,
  saveLocationAction,
  saveMemberAction,
  signInAction,
  signOutAction,
  updateOrganizationAction,
  updateProfileAction,
  type FormState,
} from '../lib/account-actions';
import type { AccountTexts } from '../lib/i18n';

// The account forms. They run in the browser and send to this app's
// server (the actions), which talks to the API. Texts come in whole as
// `a`, the language's account texts.

type Place = { shopId: string; language: string };
type Base = { place: Place; a: AccountTexts };
type Action = (state: FormState, form: FormData) => Promise<FormState>;

const inputClass =
  'border-line text-heading focus:border-primary h-12 w-full rounded-control border-2 bg-white px-3.5 text-base outline-none';
const primaryButton =
  'bg-primary hover:bg-primary-strong inline-flex h-12 items-center justify-center rounded-full px-7 font-bold text-white disabled:opacity-60';
const quietButton =
  'border-line text-heading hover:bg-surface inline-flex h-10 items-center justify-center rounded-full border-2 bg-white px-4 text-sm font-bold disabled:opacity-60';

export function Field({
  label,
  name,
  hint,
  optional,
  className = '',
  ...input
}: {
  label: string;
  name: string;
  hint?: string;
  /** The word for "optional", shown after the label. */
  optional?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={`block ${className}`}>
      <span className="text-heading mb-1 block text-sm font-bold">
        {label}
        {optional && (
          <span className="text-muted font-normal"> ({optional})</span>
        )}
      </span>
      <input
        name={name}
        required={!optional}
        className={inputClass}
        {...input}
      />
      {hint && <span className="text-muted mt-1 block text-xs">{hint}</span>}
    </label>
  );
}

function Notice({
  tone,
  children,
}: {
  tone: 'error' | 'ok' | 'info';
  children: ReactNode;
}) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-control px-4 py-3 text-sm font-semibold ${
        tone === 'error'
          ? 'bg-primary-soft text-primary-strong'
          : 'bg-surface text-heading'
      }`}
    >
      {children}
    </p>
  );
}

/**
 * A form around an action: shows what the action answered and keeps the
 * button from being pressed twice. `done` replaces the form once it worked.
 */
function ActionForm({
  action,
  a,
  submit,
  success,
  done,
  children,
  className = 'space-y-4',
}: {
  action: Action;
  a: AccountTexts;
  submit: string;
  /** Said under the form after it worked. */
  success?: string;
  done?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const [state, send, pending] = useActionState(action, {});
  if (state.ok && done) return <>{done}</>;
  return (
    <form action={send} className={className}>
      {children}
      {state.error && <Notice tone="error">{a[state.error]}</Notice>}
      {state.ok && success && <Notice tone="ok">{success}</Notice>}
      <button type="submit" disabled={pending} className={primaryButton}>
        {submit}
      </button>
    </form>
  );
}

function PasswordFields({
  a,
  name = 'password',
  label,
}: {
  a: AccountTexts;
  name?: string;
  label?: string;
}) {
  return (
    <>
      <Field
        label={label ?? a.password}
        name={name}
        type="password"
        autoComplete="new-password"
        minLength={CUSTOMER_PASSWORD_MIN}
        maxLength={200}
        hint={a.passwordHint}
      />
      <Field
        label={a.passwordAgain}
        name="passwordAgain"
        type="password"
        autoComplete="new-password"
        minLength={CUSTOMER_PASSWORD_MIN}
        maxLength={200}
      />
    </>
  );
}

function AddressFields({
  a,
  value,
  contact = false,
}: {
  a: AccountTexts;
  value?: Partial<Address>;
  /**
   * With the contact person's names. Without (registration): the form
   * has the visitor's own names, which the address takes.
   */
  contact?: boolean;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {contact && (
        <>
          <Field
            label={a.contactFirstName}
            name="firstName"
            defaultValue={value?.firstName}
            maxLength={100}
          />
          <Field
            label={a.contactLastName}
            name="lastName"
            defaultValue={value?.lastName}
            maxLength={100}
            optional={a.optional}
          />
        </>
      )}
      <Field
        label={a.company}
        name="company"
        defaultValue={value?.company}
        maxLength={150}
        optional={a.optional}
        className="sm:col-span-2"
      />
      <Field
        label={a.street}
        name="street"
        defaultValue={value?.street}
        maxLength={150}
        autoComplete="address-line1"
        className="sm:col-span-2"
      />
      <Field
        label={a.street2}
        name="street2"
        defaultValue={value?.street2}
        maxLength={150}
        autoComplete="address-line2"
        optional={a.optional}
        className="sm:col-span-2"
      />
      <Field
        label={a.postcode}
        name="postcode"
        defaultValue={value?.postcode}
        maxLength={12}
        autoComplete="postal-code"
        inputMode="numeric"
      />
      <Field
        label={a.city}
        name="city"
        defaultValue={value?.city}
        maxLength={100}
        autoComplete="address-level2"
      />
      <label className="block">
        <span className="text-heading mb-1 block text-sm font-bold">
          {a.country}
        </span>
        <select
          name="country"
          defaultValue={value?.country ?? 'CH'}
          autoComplete="country"
          className={inputClass}
        >
          {COUNTRIES.map((country) => (
            <option key={country} value={country}>
              {a[`country${country}`]}
            </option>
          ))}
        </select>
      </label>
      <Field
        label={a.phone}
        name="phone"
        type="tel"
        defaultValue={value?.phone}
        maxLength={40}
        autoComplete="tel"
        optional={a.optional}
      />
    </div>
  );
}

function Legend({ children }: { children: ReactNode }) {
  return (
    <h2 className="font-heading text-heading text-xl font-semibold">
      {children}
    </h2>
  );
}

export function SignInForm({ place, a }: Base) {
  return (
    <ActionForm action={signInAction.bind(null, place)} a={a} submit={a.signIn}>
      <Field
        label={a.email}
        name="email"
        type="email"
        autoComplete="username"
        maxLength={254}
      />
      <Field
        label={a.password}
        name="password"
        type="password"
        autoComplete="current-password"
        maxLength={200}
      />
    </ActionForm>
  );
}

export function RegisterForm({ place, a }: Base) {
  return (
    <ActionForm
      action={registerAction.bind(null, place)}
      a={a}
      submit={a.register}
      className="space-y-8"
    >
      <fieldset className="space-y-4">
        <Legend>{a.organizationSection}</Legend>
        <Field
          label={a.organizationName}
          name="organizationName"
          maxLength={150}
          autoComplete="organization"
        />
        <Field
          label={a.taxId}
          name="taxId"
          maxLength={50}
          optional={a.optional}
        />
      </fieldset>
      <fieldset className="space-y-4">
        <Legend>{a.billingSection}</Legend>
        <AddressFields a={a} />
        <Field
          label={a.billingEmail}
          name="billingEmail"
          type="email"
          maxLength={254}
        />
      </fieldset>
      <fieldset className="space-y-4">
        <Legend>{a.personSection}</Legend>
        <div className="grid gap-4 sm:grid-cols-2">
          {/* Also the billing address's contact person. */}
          <PersonFields a={a} />
        </div>
        <Field
          label={a.email}
          name="email"
          type="email"
          autoComplete="username"
          maxLength={254}
        />
        <PasswordFields a={a} />
      </fieldset>
    </ActionForm>
  );
}

function PersonFields({
  a,
  value,
}: {
  a: AccountTexts;
  value?: { firstName: string; lastName: string };
}) {
  return (
    <>
      <Field
        label={a.firstName}
        name="firstName"
        defaultValue={value?.firstName}
        maxLength={100}
        autoComplete="given-name"
      />
      <Field
        label={a.lastName}
        name="lastName"
        defaultValue={value?.lastName}
        maxLength={100}
        autoComplete="family-name"
      />
    </>
  );
}

export function ForgotForm({ place, a }: Base) {
  return (
    <ActionForm
      action={forgotPasswordAction.bind(null, place)}
      a={a}
      submit={a.forgotSend}
      done={<Notice tone="ok">{a.forgotSent}</Notice>}
    >
      <Field
        label={a.email}
        name="email"
        type="email"
        autoComplete="username"
        maxLength={254}
      />
    </ActionForm>
  );
}

const noChange = () => () => {};

/**
 * The token of an emailed link: what follows `#` in the address (it stays
 * in the browser that way). Undefined until the page runs in the browser.
 */
function useLinkToken(): string | undefined {
  return useSyncExternalStore(
    noChange,
    () => window.location.hash.slice(1),
    () => undefined,
  );
}

export function ResetForm({ place, a }: Base) {
  const token = useLinkToken();
  if (token === undefined) return <p className="text-muted">{a.loading}</p>;
  if (token.length < 20) return <Notice tone="error">{a.linkMissing}</Notice>;
  return (
    <ActionForm
      action={resetPasswordAction.bind(null, place)}
      a={a}
      submit={a.resetSave}
      done={
        <div className="space-y-4">
          <Notice tone="ok">{a.resetDone}</Notice>
          <Link
            href={`/${place.language}/account/sign-in`}
            className={primaryButton}
          >
            {a.signIn}
          </Link>
        </div>
      }
    >
      <input type="hidden" name="token" value={token} />
      <PasswordFields a={a} label={a.newPassword} />
    </ActionForm>
  );
}

export function InvitationForm({ place, a }: Base) {
  const token = useLinkToken();
  const [preview, setPreview] = useState<InvitationPreview | null>();
  const { shopId, language } = place;
  useEffect(() => {
    if (token === undefined || token.length < 20) return;
    let current = true;
    void invitationPreview({ shopId, language }, token).then((answer) => {
      if (current) setPreview(answer);
    });
    return () => {
      current = false;
    };
  }, [token, shopId, language]);

  if (token !== undefined && token.length < 20) {
    return <Notice tone="error">{a.linkMissing}</Notice>;
  }
  if (token === undefined || preview === undefined) {
    return <p className="text-muted">{a.loading}</p>;
  }
  if (preview === null) {
    return <Notice tone="error">{a.invitationInvalid}</Notice>;
  }
  return (
    <ActionForm
      action={acceptInvitationAction.bind(null, place)}
      a={a}
      submit={a.invitationAccept}
    >
      <p className="text-body">
        {a.invitationIntro.replace('{organization}', preview.organizationName)}
      </p>
      <input type="hidden" name="token" value={token} />
      <Field
        label={a.email}
        name="shownEmail"
        type="email"
        value={preview.email}
        readOnly
        autoComplete="username"
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <PersonFields a={a} />
      </div>
      <PasswordFields a={a} />
    </ActionForm>
  );
}

export function SignOutButton({ place, a }: Base) {
  return (
    <form action={signOutAction.bind(null, place)}>
      <button type="submit" className={quietButton}>
        {a.signOut}
      </button>
    </form>
  );
}

export function ProfileForm({
  place,
  a,
  customer,
}: Base & { customer: { firstName: string; lastName: string } }) {
  return (
    <ActionForm
      action={updateProfileAction.bind(null, place)}
      a={a}
      submit={a.save}
      success={a.saved}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <PersonFields a={a} value={customer} />
      </div>
    </ActionForm>
  );
}

export function PasswordForm({ place, a }: Base) {
  return (
    <ActionForm
      action={changePasswordAction.bind(null, place)}
      a={a}
      submit={a.save}
      success={a.passwordChanged}
    >
      <Field
        label={a.currentPassword}
        name="currentPassword"
        type="password"
        autoComplete="current-password"
        maxLength={200}
      />
      <PasswordFields a={a} name="newPassword" label={a.newPassword} />
    </ActionForm>
  );
}

export function OrganizationForm({
  place,
  a,
  organization,
}: Base & {
  organization: {
    name: string;
    taxId: string;
    billing: Address & { email: string };
  };
}) {
  return (
    <ActionForm
      action={updateOrganizationAction.bind(null, place)}
      a={a}
      submit={a.save}
      success={a.saved}
    >
      <Field
        label={a.organizationName}
        name="organizationName"
        defaultValue={organization.name}
        maxLength={150}
      />
      <Field
        label={a.taxId}
        name="taxId"
        defaultValue={organization.taxId}
        maxLength={50}
        optional={a.optional}
      />
      <h3 className="text-heading pt-2 font-bold">{a.billingSection}</h3>
      <AddressFields a={a} value={organization.billing} contact />
      <Field
        label={a.billingEmail}
        name="billingEmail"
        type="email"
        defaultValue={organization.billing.email}
        maxLength={254}
      />
    </ActionForm>
  );
}

/** A button that runs an action at once, after asking if `confirm` is set. */
function ActionButton({
  run,
  a,
  confirm,
  children,
}: {
  run: () => Promise<FormState>;
  a: AccountTexts;
  confirm?: string;
  children: ReactNode;
}) {
  const [pending, start] = useTransition();
  const [state, setState] = useState<FormState>({});
  return (
    <>
      <button
        type="button"
        disabled={pending}
        className={quietButton}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return;
          start(async () => setState(await run()));
        }}
      >
        {children}
      </button>
      {state.error && (
        <span role="alert" className="text-primary-strong text-sm font-bold">
          {a[state.error]}
        </span>
      )}
    </>
  );
}

/** A row that opens its form in place ("Bearbeiten"). */
function Editable({
  summary,
  a,
  actions,
  children,
}: {
  summary: ReactNode;
  a: AccountTexts;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <li className="border-line rounded-card border-2 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">{summary}</div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={quietButton}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? a.cancel : a.edit}
          </button>
          {actions}
        </div>
      </div>
      {open && (
        <div className="border-line mt-4 border-t-2 pt-4">{children}</div>
      )}
    </li>
  );
}

export function AddressLines({ address }: { address: Address }) {
  return (
    <address className="text-body text-sm not-italic">
      {address.company && <div>{address.company}</div>}
      <div>
        {address.firstName} {address.lastName}
      </div>
      <div>{address.street}</div>
      {address.street2 && <div>{address.street2}</div>}
      <div>
        {address.postcode} {address.city}
      </div>
    </address>
  );
}

function LocationFields({
  a,
  location,
}: {
  a: AccountTexts;
  location?: OrganizationLocation;
}) {
  return (
    <>
      <Field
        label={a.locationName}
        name="name"
        defaultValue={location?.name}
        maxLength={100}
      />
      <AddressFields a={a} value={location} contact />
      <label className="text-heading flex items-center gap-2.5 text-sm font-bold">
        <input
          type="checkbox"
          name="isDefault"
          defaultChecked={location?.isDefault}
          className="accent-primary size-5"
        />
        {a.locationDefault}
      </label>
    </>
  );
}

/** The organization's delivery addresses, to change if `editable`. */
export function Locations({
  place,
  a,
  locations,
  editable,
}: Base & { locations: OrganizationLocation[]; editable: boolean }) {
  const [adding, setAdding] = useState(false);
  const summary = (location: OrganizationLocation) => (
    <>
      <p className="text-heading font-bold">
        {location.name}
        {location.isDefault && (
          <span className="bg-surface ml-2 rounded-full px-2.5 py-0.5 text-xs">
            {a.locationDefault}
          </span>
        )}
      </p>
      <AddressLines address={location} />
    </>
  );
  return (
    <div className="space-y-3">
      {locations.length === 0 && (
        <p className="text-muted">{a.locationsEmpty}</p>
      )}
      <ul className="space-y-3">
        {locations.map((location) =>
          editable ? (
            <Editable
              key={location.id}
              a={a}
              summary={summary(location)}
              actions={
                <ActionButton
                  a={a}
                  confirm={a.confirmDelete}
                  run={() => deleteLocationAction(place, location.id)}
                >
                  {a.delete}
                </ActionButton>
              }
            >
              <ActionForm
                action={saveLocationAction.bind(null, place, location.id)}
                a={a}
                submit={a.save}
                success={a.saved}
              >
                <LocationFields a={a} location={location} />
              </ActionForm>
            </Editable>
          ) : (
            <li
              key={location.id}
              className="border-line rounded-card border-2 bg-white p-4"
            >
              {summary(location)}
            </li>
          ),
        )}
      </ul>
      {editable &&
        (adding ? (
          <div className="border-line rounded-card border-2 bg-white p-4">
            <ActionForm
              // A new form after each one added.
              key={locations.length}
              action={saveLocationAction.bind(null, place, '')}
              a={a}
              submit={a.save}
              success={a.saved}
            >
              <LocationFields a={a} />
            </ActionForm>
          </div>
        ) : (
          <button
            type="button"
            className={quietButton}
            onClick={() => setAdding(true)}
          >
            {a.locationAdd}
          </button>
        ))}
    </div>
  );
}

/** What can be switched for a member, in plain words; the rest is the admins'. */
const MEMBER_RIGHTS = [
  'placeOrders',
  'viewOrganizationOrders',
  'inviteMembers',
  'manageLocations',
] as const satisfies readonly (typeof ORGANIZATION_PERMISSIONS)[number][];

function MemberForm({
  place,
  a,
  member,
  locations,
}: Base & { member: OrganizationMember; locations: OrganizationLocation[] }) {
  const [role, setRole] = useState(member.role);
  // As a member: what they may do (an admin may do everything).
  const [rights, setRights] = useState(() =>
    memberPermissions(
      'member',
      member.role === 'member' ? member.overrides : {},
    ),
  );
  const [all, setAll] = useState(member.locationIds === null);
  return (
    <ActionForm
      action={saveMemberAction.bind(null, place, member.id)}
      a={a}
      submit={a.save}
      success={a.saved}
    >
      <label className="block">
        <span className="text-heading mb-1 block text-sm font-bold">
          {a.memberRole}
        </span>
        <select
          name="role"
          value={role}
          onChange={(event) =>
            setRole(event.target.value === 'admin' ? 'admin' : 'member')
          }
          className={inputClass}
        >
          <option value="member">{a.roleMember}</option>
          <option value="admin">{a.roleAdmin}</option>
        </select>
      </label>
      <label className="text-heading flex items-center gap-2.5 text-sm font-bold">
        <input
          type="checkbox"
          name="active"
          defaultChecked={member.active}
          className="accent-primary size-5"
        />
        {a.memberActive}
      </label>
      {role === 'admin' ? (
        <p className="text-muted text-sm">{a.memberAdminHint}</p>
      ) : (
        <fieldset className="space-y-2">
          <legend className="text-heading mb-1 text-sm font-bold">
            {a.memberMay}
          </legend>
          {MEMBER_RIGHTS.map((permission) => (
            <label
              key={permission}
              className="flex items-center gap-2.5 text-sm"
            >
              <input
                type="checkbox"
                checked={rights.includes(permission)}
                onChange={(event) =>
                  setRights((before) =>
                    event.target.checked
                      ? [...before, permission]
                      : before.filter((each) => each !== permission),
                  )
                }
                className="accent-primary size-5"
              />
              {a[permission]}
            </label>
          ))}
        </fieldset>
      )}
      {/* What the action reads: only a member's differences from the role. */}
      {role === 'member' &&
        ORGANIZATION_PERMISSIONS.map((permission) => {
          const wanted = rights.includes(permission);
          const byRole = ROLE_PERMISSIONS.member.includes(permission);
          return wanted === byRole ? null : (
            <input
              key={permission}
              type="hidden"
              name={`permission-${permission}`}
              value={wanted ? 'yes' : 'no'}
            />
          );
        })}
      <fieldset className="space-y-2">
        <legend className="text-heading mb-1 text-sm font-bold">
          {a.memberLocations}
        </legend>
        <label className="flex items-center gap-2.5 text-sm">
          <input
            type="checkbox"
            name="allLocations"
            checked={all}
            onChange={(event) => setAll(event.target.checked)}
            className="accent-primary size-5"
          />
          {a.memberAllLocations}
        </label>
        {!all &&
          locations.map((location) => (
            <label
              key={location.id}
              className="flex items-center gap-2.5 pl-6 text-sm"
            >
              <input
                type="checkbox"
                name="locationIds"
                value={location.id}
                defaultChecked={member.locationIds?.includes(location.id)}
                className="accent-primary size-5"
              />
              {location.name}
            </label>
          ))}
      </fieldset>
    </ActionForm>
  );
}

/** The organization's members, for whoever may manage them. */
export function Members({
  place,
  a,
  members,
  locations,
  ownId,
}: Base & {
  members: OrganizationMember[];
  locations: OrganizationLocation[];
  /** The signed-in customer, who can't remove themselves. */
  ownId: string;
}) {
  return (
    <ul className="space-y-3">
      {members.map((member) => (
        <Editable
          key={member.id}
          a={a}
          summary={
            <>
              <p className="text-heading font-bold">
                {member.customer.firstName} {member.customer.lastName}
                {member.customer.id === ownId && (
                  <span className="text-muted font-normal"> ({a.you})</span>
                )}
              </p>
              <p className="text-muted text-sm break-all">
                {member.customer.email}
              </p>
              <p className="text-body text-sm">
                {member.role === 'admin' ? a.roleAdmin : a.roleMember}
                {!member.active && ` · ${a.memberInactive}`}
              </p>
            </>
          }
          actions={
            member.customer.id !== ownId && (
              <ActionButton
                a={a}
                confirm={a.memberRemoveConfirm}
                run={() => removeMemberAction(place, member.id)}
              >
                {a.memberRemove}
              </ActionButton>
            )
          }
        >
          <MemberForm
            place={place}
            a={a}
            member={member}
            locations={locations}
          />
        </Editable>
      ))}
    </ul>
  );
}

/** Inviting by email, and the invitations still open. */
export function Invitations({
  place,
  a,
  invitations,
  language,
  mayInviteAdmins,
}: Base & {
  invitations: OrganizationInvitation[];
  language: string;
  mayInviteAdmins: boolean;
}) {
  const date = new Intl.DateTimeFormat(`${language}-CH`, {
    dateStyle: 'medium',
    timeZone: 'Europe/Zurich',
  });
  return (
    <div className="space-y-4">
      <ActionForm
        key={invitations.length}
        action={inviteAction.bind(null, place)}
        a={a}
        submit={a.inviteSend}
        success={a.inviteSent}
        className="space-y-3"
      >
        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <Field
            label={a.inviteEmail}
            name="email"
            type="email"
            maxLength={254}
          />
          {mayInviteAdmins && (
            <label className="block">
              <span className="text-heading mb-1 block text-sm font-bold">
                {a.memberRole}
              </span>
              <select name="role" defaultValue="member" className={inputClass}>
                <option value="member">{a.roleMember}</option>
                <option value="admin">{a.roleAdmin}</option>
              </select>
            </label>
          )}
        </div>
      </ActionForm>
      {invitations.length > 0 && (
        <>
          <h3 className="text-heading font-bold">{a.inviteOpen}</h3>
          <ul className="space-y-3">
            {invitations.map((invitation) => (
              <li
                key={invitation.id}
                className="border-line rounded-card flex flex-wrap items-center justify-between gap-3 border-2 bg-white p-4"
              >
                <div className="min-w-0">
                  <p className="text-heading font-bold break-all">
                    {invitation.email}
                  </p>
                  <p className="text-muted text-sm">
                    {invitation.role === 'admin' ? a.roleAdmin : a.roleMember}
                    {' · '}
                    {invitation.expired
                      ? a.inviteExpired
                      : a.inviteUntil.replace(
                          '{date}',
                          date.format(new Date(invitation.expiresAt)),
                        )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <ActionButton
                    a={a}
                    run={() => resendInvitationAction(place, invitation.id)}
                  >
                    {a.inviteResend}
                  </ActionButton>
                  <ActionButton
                    a={a}
                    confirm={a.confirmDelete}
                    run={() => revokeInvitationAction(place, invitation.id)}
                  >
                    {a.inviteRevoke}
                  </ActionButton>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export { Notice as AccountNotice };
