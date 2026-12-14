import Link from 'next/link';
import { MESSAGES } from '@ecomshop/storefront/i18n';
import { currentLocale } from './locale';

export default async function NotFound() {
  const lang = await currentLocale();
  const t = MESSAGES[lang];
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-4 px-4 py-24 text-center">
      <h1 className="text-3xl font-extrabold">{t.notFoundTitle}</h1>
      <p className="text-stone-600">{t.notFoundText}</p>
      <Link
        href={`/${lang}`}
        className="rounded-full bg-brand px-5 py-2.5 font-semibold text-white hover:bg-brand-dark"
      >
        {t.toHome}
      </Link>
    </div>
  );
}
