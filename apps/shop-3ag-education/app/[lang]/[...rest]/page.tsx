import { notFound } from 'next/navigation';

/** Any other address: the not-found page, in its language. */
export default function UnknownPage() {
  notFound();
}
