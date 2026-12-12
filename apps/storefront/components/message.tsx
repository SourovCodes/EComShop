import Link from 'next/link';
import type { ReactNode } from 'react';

/** A page that only says something: not found, no shop here. */
export function Message({
  title,
  children,
  home = true,
}: {
  title: string;
  children: ReactNode;
  home?: boolean;
}) {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 py-24 text-center">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="mt-3 text-neutral-600">{children}</p>
      {home && (
        <Link
          href="/"
          className="mt-8 inline-block rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700"
        >
          Zur Startseite
        </Link>
      )}
    </main>
  );
}
