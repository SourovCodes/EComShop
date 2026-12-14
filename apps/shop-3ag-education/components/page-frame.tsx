import type { ReactNode } from 'react';

/** The width and spacing of every page but the start page. */
export function PageFrame({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 py-4 sm:px-6 md:py-8">
      {children}
    </div>
  );
}
