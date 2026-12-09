import { DESCRIPTION_TAGS } from '@ecomshop/shared';
import sanitizeHtml from 'sanitize-html';

const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [...DESCRIPTION_TAGS],
  allowedAttributes: {
    a: ['href', 'rel'],
    th: ['colspan', 'rowspan'],
    td: ['colspan', 'rowspan'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowProtocolRelative: false,
  // Every link: no access to this page, and no ranking boost for it.
  transformTags: {
    a: sanitizeHtml.simpleTransform('a', { rel: 'noopener nofollow' }),
  },
};

/**
 * Cleans a description's HTML (short or long) before it is stored: only the
 * editor's formatting stays (DESCRIPTION_TAGS), with no scripts, styles or
 * event handlers, so the storefront can show it as it is. An editor left
 * empty (only empty paragraphs) becomes ''.
 */
export function cleanDescription(html: string): string {
  const clean = sanitizeHtml(html, OPTIONS).trim();
  return /^(<p>(<br \/>|<br>)?<\/p>\s*)*$/.test(clean) ? '' : clean;
}
