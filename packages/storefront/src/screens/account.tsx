import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import {
  AccountNotice,
  AddressLines,
  ForgotForm,
  InvitationForm,
  Invitations,
  Locations,
  Members,
  OrganizationForm,
  PasswordForm,
  ProfileForm,
  RegisterForm,
  ResetForm,
  SignInForm,
  SignOutButton,
} from '../components/account';
import { Breadcrumbs } from '../components/breadcrumbs';
import { PageSkeleton } from '../components/page-skeleton';
import { PageTitle } from '../components/page-title';
import {
  getAccount,
  getInvitations,
  getLocations,
  getMembers,
  getOrders,
} from '../lib/account';
import { formatPrice } from '../lib/format';
import type { AccountTexts } from '../lib/i18n';
import { pageContext, pageTitle } from '../lib/page';
import { ORDER_STATUS_TEXT } from './checkout';
import type { ScreenProps } from './products';

// Customers' accounts: /<language>/account and, under it, sign-in,
// register, forgot, reset and invitation. Every customer belongs to an
// organization; what the account page shows follows their permissions.

type Props = Omit<ScreenProps, 'searchParams'>;
type Kind = 'signIn' | 'register' | 'forgot' | 'reset' | 'invitation';

const TITLES: Record<Kind | 'account', keyof AccountTexts> = {
  account: 'account',
  signIn: 'signInTitle',
  register: 'registerTitle',
  forgot: 'forgotTitle',
  reset: 'resetTitle',
  invitation: 'invitationTitle',
};

export function accountMetadata(
  shopKey: string,
  params: Props['params'],
  page: Kind | 'account' = 'account',
): Promise<Metadata> {
  return pageTitle(shopKey, params, (t) => t.account[TITLES[page]]);
}

const link = 'text-primary font-bold underline-offset-4 hover:underline';

function Narrow({ children }: { children: ReactNode }) {
  return <div className="max-w-xl">{children}</div>;
}

/** The pages before sign-in. Signed-in visitors go to their account. */
async function EntryContent({ shopKey, params, kind }: Props & { kind: Kind }) {
  const context = await pageContext(shopKey, params);
  const { shop, language, t } = context;
  const a = t.account;
  const place = { shopId: shop.id, language };
  const home = `/${language}/account`;
  // A link from an email is for whoever opens it, signed in or not.
  if (kind !== 'reset' && kind !== 'invitation') {
    if (await getAccount(shop.id)) redirect(home);
  }
  return (
    <main>
      <Breadcrumbs context={context} items={[{ name: a[TITLES[kind]] }]} />
      <PageTitle>{a[TITLES[kind]]}</PageTitle>
      <Narrow>
        {kind === 'signIn' && (
          <div className="space-y-6">
            <p className="text-body">{a.signInIntro}</p>
            <SignInForm place={place} a={a} />
            <p className="text-sm">
              <Link href={`${home}/forgot`} className={link}>
                {a.forgotLink}
              </Link>
            </p>
            <p className="border-line text-body border-t-2 pt-5">
              {a.noAccount}{' '}
              <Link href={`${home}/register`} className={link}>
                {a.registerLink}
              </Link>
            </p>
          </div>
        )}
        {kind === 'register' && (
          <div className="space-y-6">
            <p className="text-body">{a.registerIntro}</p>
            <RegisterForm place={place} a={a} />
            <p className="border-line text-body border-t-2 pt-5">
              {a.haveAccount}{' '}
              <Link href={`${home}/sign-in`} className={link}>
                {a.signIn}
              </Link>
            </p>
          </div>
        )}
        {kind === 'forgot' && (
          <div className="space-y-6">
            <p className="text-body">{a.forgotIntro}</p>
            <ForgotForm place={place} a={a} />
          </div>
        )}
        {kind === 'reset' && <ResetForm place={place} a={a} />}
        {kind === 'invitation' && <InvitationForm place={place} a={a} />}
      </Narrow>
    </main>
  );
}

export function AccountEntryScreen(props: Props & { kind: Kind }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EntryContent {...props} />
    </Suspense>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="font-heading text-heading text-2xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** The signed-in customer's account; the sign-in page without a session. */
async function AccountContent({ shopKey, params }: Props) {
  const context = await pageContext(shopKey, params);
  const { shop, language, t } = context;
  const a = t.account;
  const account = await getAccount(shop.id);
  if (!account) redirect(`/${language}/account/sign-in`);
  const place = { shopId: shop.id, language };
  const { customer, organization, permissions } = account;
  const may = (permission: (typeof permissions)[number]) =>
    permissions.includes(permission);
  const [orders, locations, members, invitations] = await Promise.all([
    getOrders(shop.id),
    getLocations(shop.id),
    may('manageMembers') ? getMembers(shop.id) : [],
    may('inviteMembers') ? getInvitations(shop.id) : [],
  ]);
  const orderDate = new Intl.DateTimeFormat(`${language}-CH`, {
    dateStyle: 'medium',
    timeZone: 'Europe/Zurich',
  });
  const status = account.canOrder
    ? null
    : organization.status === 'pending'
      ? a.statusPending
      : organization.status === 'suspended'
        ? a.statusSuspended
        : organization.status === 'rejected'
          ? a.statusRejected
          : permissions.length === 0
            ? a.statusInactive
            : a.statusNoOrders;

  return (
    <main>
      <Breadcrumbs context={context} items={[{ name: a.account }]} />
      <PageTitle
        subtitle={`${customer.firstName} ${customer.lastName} · ${organization.name} · ${
          account.role === 'admin' ? a.roleAdmin : a.roleMember
        }`}
      >
        {a.account}
      </PageTitle>
      <div className="max-w-3xl space-y-10">
        {status && <AccountNotice tone="info">{status}</AccountNotice>}

        <Section title={a.ordersSection}>
          {orders.length === 0 ? (
            <p className="text-muted">{a.ordersEmpty}</p>
          ) : (
            <ul className="space-y-3">
              {orders.map((order) => (
                <li key={order.id}>
                  <Link
                    href={`/${language}/account/orders/${order.id}`}
                    className="border-line rounded-card hover:border-primary flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-2 bg-white p-4"
                  >
                    <span>
                      <span className="text-heading block font-bold">
                        {a.orderTitle.replace('{number}', String(order.number))}
                      </span>
                      <span className="text-muted block text-sm">
                        {orderDate.format(new Date(order.createdAt))} ·{' '}
                        {a[ORDER_STATUS_TEXT[order.status]]}
                        {order.customerName !==
                          `${customer.firstName} ${customer.lastName}` &&
                          ` · ${order.customerName}`}
                      </span>
                    </span>
                    <span className="text-heading font-bold tabular-nums">
                      {formatPrice(order.total, language)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title={a.organizationSection}>
          {may('manageOrganization') && may('manageBilling') ? (
            <OrganizationForm place={place} a={a} organization={organization} />
          ) : (
            <div className="border-line rounded-card border-2 bg-white p-4">
              <p className="text-heading font-bold">{organization.name}</p>
              <p className="text-muted mt-2 text-sm font-bold">
                {a.billingSection}
              </p>
              <AddressLines address={organization.billing} />
              <p className="text-body text-sm break-all">
                {organization.billing.email}
              </p>
            </div>
          )}
        </Section>

        <Section title={a.locationsSection}>
          <Locations
            place={place}
            a={a}
            locations={locations}
            editable={may('manageLocations')}
          />
        </Section>

        {may('manageMembers') && (
          <Section title={a.membersSection}>
            <Members
              place={place}
              a={a}
              members={members}
              locations={locations}
              ownId={customer.id}
            />
          </Section>
        )}

        {may('inviteMembers') && organization.status !== 'rejected' && (
          <Section title={a.invitationsSection}>
            <Invitations
              place={place}
              a={a}
              invitations={invitations}
              language={language}
              mayInviteAdmins={may('manageMembers')}
            />
          </Section>
        )}

        <Section title={a.profileSection}>
          <p className="text-muted text-sm break-all">{customer.email}</p>
          <ProfileForm place={place} a={a} customer={customer} />
        </Section>

        <Section title={a.passwordSection}>
          <PasswordForm place={place} a={a} />
        </Section>

        <SignOutButton place={place} a={a} />
      </div>
    </main>
  );
}

export function AccountScreen(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AccountContent {...props} />
    </Suspense>
  );
}
