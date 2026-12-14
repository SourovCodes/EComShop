const bar = 'bg-surface rounded-full';

/** Cards where a list of products is still loading (with its toolbar). */
export function ListingSkeleton({ wide }: { wide?: boolean }) {
  return (
    <div aria-busy className="animate-pulse">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className={`${bar} h-4 w-24`} />
        <div className={`${bar} h-10 w-40`} />
      </div>
      <ul
        className={`grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 ${wide ? 'lg:grid-cols-4' : ''}`}
      >
        {Array.from({ length: 6 }, (_, index) => (
          <li key={index} className="rounded-card bg-surface aspect-[3/4]" />
        ))}
      </ul>
    </div>
  );
}

/**
 * The placeholder for a page whose content is still loading, in the rough
 * shape of what comes: a list of products, one product, or a page of
 * boxes (cart, checkout, account).
 */
export function PageSkeleton({
  shape = 'list',
}: {
  shape?: 'list' | 'product' | 'boxes';
}) {
  const head = (
    <>
      <div className={`${bar} h-4 w-24`} />
      <div className="bg-surface mt-5 h-9 w-56 rounded-lg" />
    </>
  );
  if (shape === 'product') {
    return (
      <div aria-busy className="animate-pulse">
        <div className={`${bar} h-4 w-40`} />
        <div className="mt-5 grid gap-6 md:grid-cols-2 md:gap-10">
          <div className="rounded-card bg-surface aspect-square" />
          <div className="space-y-4">
            <div className="bg-surface h-9 w-4/5 rounded-lg" />
            <div className={`${bar} h-4 w-1/3`} />
            <div className="bg-surface h-10 w-36 rounded-lg" />
            <div className={`${bar} h-14 w-full`} />
          </div>
        </div>
      </div>
    );
  }
  if (shape === 'boxes') {
    return (
      <div aria-busy className="animate-pulse">
        {head}
        <div className="mt-6 grid gap-4 lg:grid-cols-[1fr_22rem] lg:gap-8">
          <div className="space-y-3">
            <div className="rounded-card bg-surface h-28" />
            <div className="rounded-card bg-surface h-28" />
          </div>
          <div className="rounded-card bg-surface h-56" />
        </div>
      </div>
    );
  }
  return (
    <div aria-busy className="animate-pulse">
      {head}
      <div className="mt-6">
        <ListingSkeleton wide />
      </div>
    </div>
  );
}
