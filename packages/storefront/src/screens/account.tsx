import type { OrderListItem } from '@ecomshop/shared';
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
import { AccountNav } from '../components/account-nav';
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
import type { AccountTexts, Language } from '../lib/i18n';
import { pageContext, pageTitle } from '../lib/page';
import { OrderStatusPill } from './checkout';
import type { ScreenProps } from './products';

// Customers' accounts. Before sign-in: /<language>/account/sign-in,
// register, forgot, reset and invitation. Signed in: /account (overview)
// and a page each for orders, the organization, delivery addresses, the
// team and the profile, inside AccountFrame (the app's layout for them),
// which keeps the heading and the way between them while a page loads.
// Every customer belongs to an organization; what shows follows their
// permissions.

type Props = Omit<ScreenProps, 'searchParams'>;
type Kind = 'signIn' | 'register' | 'forgot' | 'reset' | 'invitation';
/** The signed-in account's pages: /account and one under it each. */
export type AccountSection =
  'overview' | 'orders' | 'organization' | 'addresses' | 'team' | 'profile';

const TITLES: Record<Kind | AccountSection, keyof AccountTexts> = {
  overview: 'account',
  orders: 'ordersSection',
  organization: 'organizationSection',
  addresses: 'locationsSection',
  team: 'navTeam',
  profile: 'profileSection',
  signIn: 'signInTitle',
  register: 'registerTitle',
  forgot: 'forgotTitle',
  reset: 'resetTitle',
  invitation: 'invitationTitle',
};

export function accountMetadata(
  shopKey: string,
  params: Props['params'],
  page: Kind | AccountSection = 'overview',
): Promise<Metadata> {
  return pageTitle(shopKey, params, (t) => t.account[TITLES[page]]);
}

const link = 'text-primary font-bold underline-offset-4 hover:underline';

/** The pages before sign-in: one white card in the middle. */
function EntryCard({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="border-line rounded-card mx-auto max-w-xl border-2 bg-white p-5 sm:p-8">
      <h1 className="font-heading text-heading mb-5 text-3xl leading-tight font-semibold">
        {title}
      </h1>
      {children}
    </div>
  );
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
      <EntryCard title={a[TITLES[kind]]}>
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
      </EntryCard>
    </main>
  );
}

export function AccountEntryScreen(props: Props & { kind: Kind }) {
  return (
    <Suspense fallback={<PageSkeleton shape="boxes" />}>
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

const card = 'border-line rounded-card border-2 bg-white p-4';

async function FrameContent({
  shopKey,
  params,
  children,
}: Props & { children: ReactNode }) {
  const context = await pageContext(shopKey, params);
  const { shop, language, t } = context;
  const a = t.account;
  const account = await getAccount(shop.id);
  // Not signed in: the page inside sends the visitor to sign in.
  if (!account) return <>{children}</>;
  const { customer, organization, permissions } = account;
  const home = `/${language}/account`;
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
  const team =
    permissions.includes('manageMembers') ||
    permissions.includes('inviteMembers');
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
      {status && (
        <div className="mb-6 max-w-3xl">
          <AccountNotice tone="info">{status}</AccountNotice>
        </div>
      )}
      <div className="lg:grid lg:grid-cols-[13rem_1fr] lg:gap-10">
        <AccountNav
          label={a.account}
          items={[
            { href: home, label: a.navOverview, exact: true },
            { href: `${home}/orders`, label: a.ordersSection },
            { href: `${home}/organization`, label: a.organizationSection },
            { href: `${home}/addresses`, label: a.locationsSection },
            ...(team ? [{ href: `${home}/team`, label: a.navTeam }] : []),
            { href: `${home}/profile`, label: a.profileSection },
          ]}
        />
        <div className="max-w-3xl min-w-0">{children}</div>
      </div>
    </main>
  );
}

/** Around the signed-in account's pages: who, and the way between them. */
export function AccountFrame(props: Props & { children: ReactNode }) {
  return (
    <Suspense fallback={<PageSkeleton shape="boxes" />}>
      <FrameContent {...props} />
    </Suspense>
  );
}

function OrderList({
  orders,
  ownName,
  language,
  a,
}: {
  orders: OrderListItem[];
  /** Orders by someone else in the organization say whose they are. */
  ownName: string;
  language: Language;
  a: AccountTexts;
}) {
  const date = new Intl.DateTimeFormat(`${language}-CH`, {
    dateStyle: 'medium',
    timeZone: 'Europe/Zurich',
  });
  if (orders.length === 0) {
    return <p className="text-muted">{a.ordersEmpty}</p>;
  }
  return (
    <ul className="space-y-3">
      {orders.map((order) => (
        <li key={order.id}>
          <Link
            href={`/${language}/account/orders/${order.id}`}
            className={`${card} hover:border-primary flex items-center justify-between gap-4`}
          >
            <span className="min-w-0">
              <span className="text-heading block font-bold">
                {a.orderTitle.replace('{number}', String(order.number))}
              </span>
              <span className="text-muted block text-sm">
                {date.format(new Date(order.createdAt))}
                {order.customerName !== ownName && ` · ${order.customerName}`}
              </span>
              <OrderStatusPill status={order.status} a={a} />
            </span>
            <span className="text-heading shrink-0 font-bold tabular-nums">
              {formatPrice(order.total, language)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** One page of the signed-in customer's account. */
async function AccountContent({
  shopKey,
  params,
  section,
}: Props & { section: AccountSection }) {
  const { shop, language, t } = await pageContext(shopKey, params);
  const a = t.account;
  const account = await getAccount(shop.id);
  if (!account) redirect(`/${language}/account/sign-in`);
  const place = { shopId: shop.id, language };
  const home = `/${language}/account`;
  const { customer, organization, permissions } = account;
  const may = (permission: (typeof permissions)[number]) =>
    permissions.includes(permission);
  const ownName = `${customer.firstName} ${customer.lastName}`;
  const more =
    'text-primary text-sm font-bold underline-offset-4 hover:underline';

  if (section === 'overview') {
    const [orders, locations] = await Promise.all([
      getOrders(shop.id),
      getLocations(shop.id),
    ]);
    const address =
      locations.find((location) => location.isDefault) ?? locations[0];
    return (
      <div className="space-y-10">
        <Section title={a.hello.replace('{name}', customer.firstName)}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className={card}>
              <p className="text-muted text-xs font-bold tracking-wider uppercase">
                {a.organizationSection}
              </p>
              <p className="text-heading mt-1 font-bold">{organization.name}</p>
              <p className="text-body text-sm break-all">
                {organization.billing.email}
              </p>
              <Link
                href={`${home}/organization`}
                className={`${more} mt-3 block`}
              >
                {a.organizationSection}
              </Link>
            </div>
            <div className={card}>
              <p className="text-muted text-xs font-bold tracking-wider uppercase">
                {a.locationDefault}
              </p>
              {address ? (
                <>
                  <p className="text-heading mt-1 font-bold">{address.name}</p>
                  <AddressLines address={address} />
                </>
              ) : (
                <p className="text-muted mt-1 text-sm">{a.locationsEmpty}</p>
              )}
              <Link href={`${home}/addresses`} className={`${more} mt-3 block`}>
                {a.locationsSection}
              </Link>
            </div>
          </div>
        </Section>
        <Section title={a.recentOrders}>
          <OrderList
            orders={orders.slice(0, 3)}
            ownName={ownName}
            language={language}
            a={a}
          />
          {orders.length > 3 && (
            <Link href={`${home}/orders`} className={more}>
              {a.allOrders}
            </Link>
          )}
        </Section>
      </div>
    );
  }

  if (section === 'orders') {
    return (
      <Section title={a.ordersSection}>
        <OrderList
          orders={await getOrders(shop.id)}
          ownName={ownName}
          language={language}
          a={a}
        />
      </Section>
    );
  }

  if (section === 'organization') {
    return (
      <Section title={a.organizationSection}>
        {may('manageOrganization') && may('manageBilling') ? (
          <OrganizationForm place={place} a={a} organization={organization} />
        ) : (
          <div className={card}>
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
    );
  }

  if (section === 'addresses') {
    return (
      <Section title={a.locationsSection}>
        <Locations
          place={place}
          a={a}
          locations={await getLocations(shop.id)}
          editable={may('manageLocations')}
        />
      </Section>
    );
  }

  if (section === 'team') {
    if (!may('manageMembers') && !may('inviteMembers')) redirect(home);
    const [members, invitations, locations] = await Promise.all([
      may('manageMembers') ? getMembers(shop.id) : [],
      may('inviteMembers') ? getInvitations(shop.id) : [],
      may('manageMembers') ? getLocations(shop.id) : [],
    ]);
    return (
      <div className="space-y-10">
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
      </div>
    );
  }

  return (
    <div className="space-y-10">
      <Section title={a.profileSection}>
        <p className="text-muted text-sm break-all">{customer.email}</p>
        <ProfileForm place={place} a={a} customer={customer} />
      </Section>
      <Section title={a.passwordSection}>
        <PasswordForm place={place} a={a} />
      </Section>
      <SignOutButton place={place} a={a} />
    </div>
  );
}

export function AccountScreen(props: Props & { section: AccountSection }) {
  return (
    <Suspense
      fallback={
        <div aria-busy className="animate-pulse space-y-3">
          <div className="bg-surface h-8 w-48 rounded-lg" />
          <div className="rounded-card bg-surface h-24" />
          <div className="rounded-card bg-surface h-24" />
        </div>
      }
    >
      <AccountContent {...props} />
    </Suspense>
  );
}
