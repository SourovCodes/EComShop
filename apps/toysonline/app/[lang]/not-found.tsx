import Link from 'next/link';
import { buttonVariants } from '@ecomshop/storefront/ui/button';
import { MESSAGES } from '@ecomshop/storefront/i18n';
import { currentLocale } from './locale';

export default async function NotFound() {
  const lang = await currentLocale();
  const t = MESSAGES[lang];
  return (
    <div className="flex flex-col items-center gap-4 py-16 text-center">
      <h1 className="text-2xl font-semibold">{t.notFoundTitle}</h1>
      <p className="text-muted-foreground">{t.notFoundText}</p>
      <Link href={`/${lang}`} className={buttonVariants()}>
        {t.toHome}
      </Link>
    </div>
  );
}
