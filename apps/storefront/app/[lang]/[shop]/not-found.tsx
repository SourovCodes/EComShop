import { lang } from 'next/root-params';
import { Message } from '@/components/message';
import { DEFAULT_LANGUAGE, isLanguage, texts } from '@/lib/i18n';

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
