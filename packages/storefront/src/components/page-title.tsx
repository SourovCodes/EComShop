import type { ReactNode } from 'react';

/** A page's heading, with an optional line under it (e.g. a count). */
export function PageTitle({
  children,
  subtitle,
}: {
  children: ReactNode;
  subtitle?: ReactNode;
}) {
  return (
    <div className="mb-5 md:mb-6">
      <h1 className="font-heading text-heading text-3xl leading-tight font-semibold sm:text-4xl">
        {children}
      </h1>
      {subtitle && <p className="text-muted mt-1 text-sm">{subtitle}</p>}
    </div>
  );
}
