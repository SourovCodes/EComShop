import Link from 'next/link';
import { MESSAGES } from '@ecomshop/storefront/i18n';
import { currentLocale } from './locale';

export default async function NotFound() {
  const lang = await currentLocale();
  const t = MESSAGES[lang];
  return (
    <>
      <h1>{t.notFoundTitle}</h1>
      <p>{t.notFoundText}</p>
      <p>
        <Link href={`/${lang}`}>{t.toHome}</Link>
      </p>
    </>
  );
}
