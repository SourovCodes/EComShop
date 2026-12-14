'use server';

import {
  ORGANIZATION_PERMISSIONS,
  type CustomerSignIn,
  type InvitationPreview,
  type PermissionOverrides,
} from '@ecomshop/shared';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { accountApi, setSession } from './account';
import { isLanguage } from './i18n';

/**
 * What a form shows after it was sent: `error` is a key of the account
 * texts (the forms have them in the visitor's language).
 */
export type FormState = {
  ok?: boolean;
  error?: FormError;
};
export type FormError =
  | 'errorInput'
  | 'errorSignIn'
  | 'errorEmailTaken'
  | 'errorLink'
  | 'errorNotAllowed'
  | 'errorPassword'
  | 'errorLastManager'
  | 'errorTooMany'
  | 'errorSession'
  | 'errorGeneral';

/** The shop and language a form is bound to, checked again here. */
type Place = { shopId: string; language: string };

function valid({ shopId, language }: Place): boolean {
  return /^[0-9a-f-]{36}$/i.test(shopId) && isLanguage(language);
}

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
};

function address(form: FormData, prefix = '') {
  return {
    firstName: text(form, `${prefix}firstName`),
    lastName: text(form, `${prefix}lastName`),
    company: text(form, `${prefix}company`),
    street: text(form, `${prefix}street`),
    street2: text(form, `${prefix}street2`),
    postcode: text(form, `${prefix}postcode`),
    city: text(form, `${prefix}city`),
    country: text(form, `${prefix}country`) || 'CH',
    phone: text(form, `${prefix}phone`),
  };
}

/** What a refusal means to the visitor; `conflict` says what a 409 is here. */
function failure(
  status: number,
  conflict: FormError = 'errorGeneral',
): FormState {
  const error: FormError =
    status === 400
      ? 'errorInput'
      : status === 401
        ? 'errorSession'
        : status === 403
          ? 'errorNotAllowed'
          : status === 404
            ? 'errorLink'
            : status === 409
              ? conflict
              : status === 429
                ? 'errorTooMany'
                : 'errorGeneral';
  return { error };
}

async function signedIn(
  place: Place,
  answer: { ok: true; data: CustomerSignIn },
): Promise<never> {
  await setSession(answer.data.token);
  redirect(`/${place.language}/account`);
}

export async function signInAction(
  place: Place,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!valid(place)) return { error: 'errorGeneral' };
  const answer = await accountApi<CustomerSignIn>(place.shopId, 'sign-in', {
    method: 'POST',
    anonymous: true,
    body: { email: text(form, 'email'), password: text(form, 'password') },
  });
  if (!answer.ok) {
    return answer.status === 401 || answer.status === 400
      ? { error: 'errorSignIn' }
      : failure(answer.status);
  }
  return signedIn(place, answer);
}

export async function registerAction(
  place: Place,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!valid(place)) return { error: 'errorGeneral' };
  if (text(form, 'password') !== text(form, 'passwordAgain')) {
    return { error: 'errorPassword' };
  }
  const answer = await accountApi<CustomerSignIn>(place.shopId, 'register', {
    method: 'POST',
    anonymous: true,
    body: {
      organization: {
        name: text(form, 'organizationName'),
        taxId: text(form, 'taxId'),
        billing: { ...address(form), email: text(form, 'billingEmail') },
      },
      user: {
        firstName: text(form, 'firstName'),
        lastName: text(form, 'lastName'),
        email: text(form, 'email'),
        password: text(form, 'password'),
      },
    },
  });
  if (!answer.ok) return failure(answer.status, 'errorEmailTaken');
  return signedIn(place, answer);
}

export async function signOutAction(place: Place): Promise<void> {
  if (!valid(place)) return;
  await accountApi(place.shopId, 'sign-out', { method: 'POST' });
  await setSession(null);
  redirect(`/${place.language}/account/sign-in`);
}

export async function forgotPasswordAction(
  place: Place,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!valid(place)) return { error: 'errorGeneral' };
  const answer = await accountApi(place.shopId, 'password/forgot', {
    method: 'POST',
    anonymous: true,
    body: { email: text(form, 'email') },
  });
  return answer.ok ? { ok: true } : failure(answer.status);
}

export async function resetPasswordAction(
  place: Place,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!valid(place)) return { error: 'errorGeneral' };
  if (text(form, 'password') !== text(form, 'passwordAgain')) {
    return { error: 'errorPassword' };
  }
  const answer = await accountApi(place.shopId, 'password/reset', {
    method: 'POST',
    anonymous: true,
    body: { token: text(form, 'token'), password: text(form, 'password') },
  });
  if (answer.ok) return { ok: true };
  // A short password and a used link are both a 400 there.
  return text(form, 'password').length < 10
    ? { error: 'errorInput' }
    : answer.status === 400
      ? { error: 'errorLink' }
      : failure(answer.status);
}

/** What an invitation's link is for; null when it no longer works. */
export async function invitationPreview(
  place: Place,
  token: string,
): Promise<InvitationPreview | null> {
  if (!valid(place)) return null;
  const answer = await accountApi<InvitationPreview>(
    place.shopId,
    'invitations/preview',
    { method: 'POST', anonymous: true, body: { token } },
  );
  return answer.ok ? answer.data : null;
}

export async function acceptInvitationAction(
  place: Place,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!valid(place)) return { error: 'errorGeneral' };
  if (text(form, 'password') !== text(form, 'passwordAgain')) {
    return { error: 'errorPassword' };
  }
  const answer = await accountApi<CustomerSignIn>(
    place.shopId,
    'invitations/accept',
    {
      method: 'POST',
      anonymous: true,
      body: {
        token: text(form, 'token'),
        firstName: text(form, 'firstName'),
        lastName: text(form, 'lastName'),
        password: text(form, 'password'),
      },
    },
  );
  if (!answer.ok) return failure(answer.status, 'errorEmailTaken');
  return signedIn(place, answer);
}

/** A signed-in member's change; the page shows the new state after it. */
async function change(
  place: Place,
  path: string,
  method: string,
  body?: unknown,
  conflict?: FormError,
): Promise<FormState> {
  if (!valid(place)) return { error: 'errorGeneral' };
  const answer = await accountApi(place.shopId, path, { method, body });
  if (!answer.ok) return failure(answer.status, conflict);
  // Every page of the account, and the frame around them.
  revalidatePath(`/${place.language}/account`, 'layout');
  return { ok: true };
}

export async function updateProfileAction(
  place: Place,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  return change(place, 'profile', 'PUT', {
    firstName: text(form, 'firstName'),
    lastName: text(form, 'lastName'),
  });
}

export async function changePasswordAction(
  place: Place,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (text(form, 'newPassword') !== text(form, 'passwordAgain')) {
    return { error: 'errorPassword' };
  }
  return change(place, 'password', 'PUT', {
    currentPassword: text(form, 'currentPassword'),
    newPassword: text(form, 'newPassword'),
  });
}

export async function updateOrganizationAction(
  place: Place,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  return change(place, 'organization', 'PUT', {
    name: text(form, 'organizationName'),
    taxId: text(form, 'taxId'),
    billing: { ...address(form), email: text(form, 'billingEmail') },
  });
}

/** `id` empty: a new address. */
export async function saveLocationAction(
  place: Place,
  id: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  return change(
    place,
    id ? `locations/${encodeURIComponent(id)}` : 'locations',
    id ? 'PUT' : 'POST',
    {
      ...address(form),
      name: text(form, 'name'),
      isDefault: form.get('isDefault') === 'on',
    },
    'errorTooMany',
  );
}

export async function deleteLocationAction(
  place: Place,
  id: string,
): Promise<FormState> {
  return change(place, `locations/${encodeURIComponent(id)}`, 'DELETE');
}

export async function saveMemberAction(
  place: Place,
  id: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const permissions: PermissionOverrides = {};
  for (const permission of ORGANIZATION_PERMISSIONS) {
    const value = text(form, `permission-${permission}`);
    if (value === 'yes') permissions[permission] = true;
    if (value === 'no') permissions[permission] = false;
  }
  return change(
    place,
    `members/${encodeURIComponent(id)}`,
    'PUT',
    {
      role: text(form, 'role'),
      active: form.get('active') === 'on',
      permissions,
      locationIds:
        form.get('allLocations') === 'on'
          ? null
          : form.getAll('locationIds').filter((v) => typeof v === 'string'),
    },
    'errorLastManager',
  );
}

export async function removeMemberAction(
  place: Place,
  id: string,
): Promise<FormState> {
  return change(
    place,
    `members/${encodeURIComponent(id)}`,
    'DELETE',
    undefined,
    'errorLastManager',
  );
}

export async function inviteAction(
  place: Place,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  return change(
    place,
    'invitations',
    'POST',
    { email: text(form, 'email'), role: text(form, 'role') || 'member' },
    'errorEmailTaken',
  );
}

export async function resendInvitationAction(
  place: Place,
  id: string,
): Promise<FormState> {
  return change(place, `invitations/${encodeURIComponent(id)}/resend`, 'POST');
}

export async function revokeInvitationAction(
  place: Place,
  id: string,
): Promise<FormState> {
  return change(place, `invitations/${encodeURIComponent(id)}`, 'DELETE');
}
