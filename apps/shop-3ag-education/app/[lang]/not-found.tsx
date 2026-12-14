import { Message } from '@ecomshop/storefront/components/message';
import {
  DEFAULT_LANGUAGE,
  isLanguage,
  texts,
} from '@ecomshop/storefront/lib/i18n';
import { lang } from 'next/root-params';

export default async function NotFound() {
  const asked = await lang();
  const language = isLanguage(asked) ? asked : DEFAULT_LANGUAGE;
  const t = texts(language);
  return (
    <Message
      title={t.notFoundTitle}
      home={{ href: `/${language}`, label: t.toStart }}
    >
      {t.notFoundText}
    </Message>
  );
}
