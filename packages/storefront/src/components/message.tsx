import Link from 'next/link';
import type { ReactNode } from 'react';

/** A page that only says something: not found, no shop here. */
export function Message({
  title,
  children,
  home,
}: {
  title: string;
  children: ReactNode;
  /** A link back to the start page, if there is one to go to. */
  home?: { href: string; label: string };
}) {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 py-20 text-center">
      <h1 className="font-heading text-heading text-3xl font-bold tracking-tight">
        {title}
      </h1>
      <p className="text-muted mt-3">{children}</p>
      {home && (
        <Link
          href={home.href}
          className="bg-primary hover:bg-primary-strong mt-8 inline-block rounded-full px-6 py-3 text-sm font-semibold text-white"
        >
          {home.label}
        </Link>
      )}
    </main>
  );
}
