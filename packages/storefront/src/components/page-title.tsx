import type { ReactNode } from 'react';

/** A page's main heading, with an optional line under it. */
export function PageTitle({
  children,
  note,
}: {
  children: ReactNode;
  note?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-1">
      <h1 className="font-heading text-2xl font-semibold text-heading md:text-3xl">
        {children}
      </h1>
      {note ? <p className="text-sm text-muted">{note}</p> : null}
    </header>
  );
}
