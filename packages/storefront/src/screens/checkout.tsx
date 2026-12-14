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

export const ORDER_STATUS_TEXT: Record<OrderStatus, keyof AccountTexts> = {
  pending: 'statusOrderPending',
  paid: 'statusOrderPaid',
  shipped: 'statusOrderShipped',
  cancelled: 'statusOrderCancelled',
};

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
      {account.canOrder ? (
        <CheckoutView
          language={language}
          a={a}
          locations={locations}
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
            {a.backToAccount}
          </Link>
        </div>
      )}
    </main>
  );
}

export function CheckoutScreen(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CheckoutContent {...props} />
    </Suspense>
  );
}

type OrderProps = {
  shopKey: string;
  params: Promise<{ lang: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function OrderContent({ shopKey, params, searchParams }: OrderProps) {
  const context = await pageContext(shopKey, params);
  const { shop, language, t } = context;
  const a = t.account;
  if (!(await getAccount(shop.id))) redirect(`/${language}/account/sign-in`);
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const order = await getOrder(shop.id, id);
  const accountHref = `/${language}/account`;
  const crumbs = [{ name: a.account, href: accountHref }];
  if (!order) {
    return (
      <main>
        <Breadcrumbs context={context} items={crumbs} />
        <PageTitle>{a.ordersSection}</PageTitle>
        <p className="text-body">{a.orderNotFound}</p>
      </main>
    );
  }
  const title = a.orderTitle.replace('{number}', String(order.number));
  const back = query.paid !== undefined;
  const settled = order.status === 'paid' || order.status === 'shipped';
  const date = new Intl.DateTimeFormat(`${language}-CH`, {
    dateStyle: 'long',
    timeZone: 'Europe/Zurich',
  }).format(new Date(order.createdAt));
  return (
    <main>
      <Breadcrumbs context={context} items={[...crumbs, { name: title }]} />
      <PageTitle subtitle={`${date} · ${a[ORDER_STATUS_TEXT[order.status]]}`}>
        {title}
      </PageTitle>
      <div className="max-w-3xl space-y-8">
        {back && settled && (
          <>
            <ClearCart />
            <AccountNotice tone="ok">{a.orderThanks}</AccountNotice>
          </>
        )}
        {order.status === 'pending' && (
          <AccountNotice tone="info">{a.orderPending}</AccountNotice>
        )}
        <section className="border-line rounded-card border-2 bg-white p-5">
          <ul className="divide-line divide-y-2 text-sm">
            {order.lines.map((line) => (
              <li key={line.sku} className="flex gap-3 py-3">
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
        <div className="grid gap-6 sm:grid-cols-2">
          <section>
            <h2 className="text-heading mb-1 font-bold">
              {a.checkoutDelivery}: {order.delivery.name}
            </h2>
            <AddressLines
              address={{
                ...order.delivery,
                company: order.delivery.company || order.organizationName,
              }}
            />
          </section>
          <section>
            <h2 className="text-heading mb-1 font-bold">{a.checkoutBilling}</h2>
            <AddressLines
              address={{
                ...order.billing,
                company: order.billing.company || order.organizationName,
              }}
            />
          </section>
        </div>
        <p className="text-body text-sm">
          {a.orderedBy}: {order.customerName}
          {order.reference && ` · ${a.checkoutReference}: ${order.reference}`}
        </p>
        <Link href={accountHref} className={link}>
          {a.backToAccount}
        </Link>
      </div>
    </main>
  );
}

export function OrderScreen(props: OrderProps) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OrderContent {...props} />
    </Suspense>
  );
}
