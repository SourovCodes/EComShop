import { notFound } from 'next/navigation';

/** Any other address in a shop: its not-found page, in its language. */
export default function UnknownPage() {
  notFound();
}
