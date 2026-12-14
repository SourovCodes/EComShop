import type { OrderStatus } from '@ecomshop/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { AccountNotice, AddressLines } from '../components/account';
import { Breadcrumbs } from '../components/breadcrumbs';
import { CheckoutView, ClearCart } from '../components/checkout';
import { PageSkeleton } from '../components/page-skeleton';
import { PageTitle } from '../components/page-title';
import { getAccount, getLocations, getOrder } from '../lib/account';
import { formatPrice } from '../lib/format';
import type { AccountTexts } from '../lib/i18n';
import { pageContext, pageTitle } from '../lib/page';
import type { ScreenProps } from './products';

// The checkout (/<language>/checkout) and one order
// (/<language>/account/orders/<id>), where Stripe sends the customer back.

type Props = Omit<ScreenProps, 'searchParams'>;

export function checkoutMetadata(
  shopKey: string,
  params: Props['params'],
): Promise<Metadata> {
  return pageTitle(shopKey, params, (t) => t.account.checkoutTitle);
}

export function orderMetadata(
  shopKey: string,
  params: Props['params'],
): Promise<Metadata> {
  return pageTitle(shopKey, params, (t) => t.account.ordersSection);
}

const ORDER_STATUS_TEXT: Record<OrderStatus, keyof AccountTexts> = {
  pending: 'statusOrderPending',
  paid: 'statusOrderPaid',
  shipped: 'statusOrderShipped',
  cancelled: 'statusOrderCancelled',
};

const ORDER_STATUS_LOOK: Record<OrderStatus, string> = {
  pending: 'bg-surface text-heading',
  paid: 'bg-success/15 text-success',
  shipped: 'bg-heading text-white',
  cancelled: 'bg-primary-soft text-primary-strong',
};

/** An order's status as a small coloured label. */
export function OrderStatusPill({
  status,
  a,
}: {
  status: OrderStatus;
  a: AccountTexts;
}) {
  return (
    <span
      className={`mt-1.5 inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${ORDER_STATUS_LOOK[status]}`}
    >
      {a[ORDER_STATUS_TEXT[status]]}
    </span>
  );
}

const link = 'text-primary font-bold underline-offset-4 hover:underline';

async function CheckoutContent({ shopKey, params }: Props) {
  const context = await pageContext(shopKey, params);
  const { shop, language, t } = context;
  const a = t.account;
  const account = await getAccount(shop.id);
  if (!account) redirect(`/${language}/account/sign-in`);
  const locations = account.canOrder ? await getLocations(shop.id) : [];
  return (
    <main>
      <Breadcrumbs
        context={context}
        items={[
          { name: t.cart, href: `/${language}/cart` },
          { name: a.checkoutTitle },
        ]}
      />
      <PageTitle subtitle={account.organization.name}>
        {a.checkoutTitle}
      </PageTitle>
      <ol className="text-muted mb-6 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-bold">
        {[t.cart, a.checkoutStepCheck, a.checkoutStepPay].map((step, index) => (
          <li key={step} className="flex items-center gap-2">
            {index > 0 && <span aria-hidden>›</span>}
            <span
              aria-current={index === 1 ? 'step' : undefined}
              className={
                index === 1
                  ? 'bg-heading rounded-full px-3 py-1 text-white'
                  : undefined
              }
            >
              {index + 1}. {step}
            </span>
          </li>
        ))}
      </ol>
      {account.canOrder ? (
        <CheckoutView
          language={language}
          a={a}
          locations={locations}
          billing={{
            ...account.organization.billing,
            company:
              account.organization.billing.company || account.organization.name,
          }}
          pricesIncludeVat={shop.pricesIncludeVat}
        />
      ) : (
        <div className="max-w-xl space-y-4">
          <AccountNotice tone="info">
            {account.organization.status === 'pending'
              ? a.statusPending
              : a.statusNoOrders}
          </AccountNotice>
          <Link href={`/${language}/account`} className={link}>
            {a.account}
          </Link>
        </div>
      )}
    </main>
  );
}

export function CheckoutScreen(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton shape="boxes" />}>
      <CheckoutContent {...props} />
    </Suspense>
  );
}

type OrderProps = {
  shopKey: string;
  params: Promise<{ lang: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** One order, inside the account's frame. */
async function OrderContent({ shopKey, params, searchParams }: OrderProps) {
  const { shop, language, t } = await pageContext(shopKey, params);
  const a = t.account;
  if (!(await getAccount(shop.id))) redirect(`/${language}/account/sign-in`);
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const order = await getOrder(shop.id, id);
  const back = (
    <Link href={`/${language}/account/orders`} className={link}>
      ‹ {a.ordersSection}
    </Link>
  );
  if (!order) {
    return (
      <div className="space-y-4">
        <p className="text-body">{a.orderNotFound}</p>
        {back}
      </div>
    );
  }
  const returned = query.paid !== undefined;
  const settled = order.status === 'paid' || order.status === 'shipped';
  const date = new Intl.DateTimeFormat(`${language}-CH`, {
    dateStyle: 'long',
    timeZone: 'Europe/Zurich',
  }).format(new Date(order.createdAt));
  const box = 'border-line rounded-card border-2 bg-white p-5';
  return (
    <div className="space-y-6">
      {back}
      {returned && settled && (
        <>
          <ClearCart />
          <AccountNotice tone="ok">{a.orderThanks}</AccountNotice>
        </>
      )}
      {order.status === 'pending' && (
        <AccountNotice tone="info">{a.orderPending}</AccountNotice>
      )}
      <div>
        <h2 className="font-heading text-heading text-2xl font-semibold">
          {a.orderTitle.replace('{number}', String(order.number))}
        </h2>
        <p className="text-muted text-sm">
          {date} · {a.orderedBy}: {order.customerName}
          {order.reference && ` · ${a.checkoutReference}: ${order.reference}`}
        </p>
        <OrderStatusPill status={order.status} a={a} />
      </div>
      <section className={box}>
        <ul className="divide-line divide-y-2 text-sm">
          {order.lines.map((line) => (
            <li key={line.sku} className="flex gap-3 py-3 first:pt-0">
              <span className="text-heading w-10 shrink-0 font-bold tabular-nums">
                {line.quantity} ×
              </span>
              <span className="min-w-0 flex-1">
                <Link
                  href={`/${language}/p/${encodeURIComponent(line.sku)}`}
                  className="text-heading font-bold underline-offset-4 hover:underline"
                >
                  {line.name}
                </Link>
                <span className="text-muted block text-xs">
                  {t.sku} {line.sku} · {formatPrice(line.unitPrice, language)}
                </span>
              </span>
              <span className="text-heading font-bold tabular-nums">
                {formatPrice(line.total, language)}
              </span>
            </li>
          ))}
        </ul>
        <dl className="border-line space-y-1.5 border-t-2 pt-3 text-sm">
          <div className="flex justify-between">
            <dt>{a.subtotal}</dt>
            <dd className="tabular-nums">
              {formatPrice(order.subtotal, language)}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt>{a.shipping}</dt>
            <dd className="tabular-nums">
              {order.shipping === 0
                ? a.shippingFree
                : formatPrice(order.shipping, language)}
            </dd>
          </div>
          <div className="text-heading flex items-baseline justify-between pt-2">
            <dt className="font-bold">
              {a.total}{' '}
              <span className="text-muted text-xs font-normal">
                {order.pricesIncludeVat ? a.vatIncluded : a.vatExcluded}
              </span>
            </dt>
            <dd className="font-heading text-2xl font-semibold tabular-nums">
              {formatPrice(order.total, language)}
            </dd>
          </div>
        </dl>
      </section>
      <div className="grid gap-3 sm:grid-cols-2">
        <section className={box}>
          <h3 className="text-muted mb-1 text-xs font-bold tracking-wider uppercase">
            {a.checkoutDelivery}
          </h3>
          <p className="text-heading font-bold">{order.delivery.name}</p>
          <AddressLines
            address={{
              ...order.delivery,
              company: order.delivery.company || order.organizationName,
            }}
          />
        </section>
        <section className={box}>
          <h3 className="text-muted mb-1 text-xs font-bold tracking-wider uppercase">
            {a.checkoutBilling}
          </h3>
          <AddressLines
            address={{
              ...order.billing,
              company: order.billing.company || order.organizationName,
            }}
          />
          <p className="text-body text-sm break-all">{order.billing.email}</p>
        </section>
      </div>
    </div>
  );
}

export function OrderScreen(props: OrderProps) {
  return (
    <Suspense
      fallback={
        <div aria-busy className="animate-pulse space-y-3">
          <div className="bg-surface h-8 w-56 rounded-lg" />
          <div className="rounded-card bg-surface h-48" />
        </div>
      }
    >
      <OrderContent {...props} />
    </Suspense>
  );
}
