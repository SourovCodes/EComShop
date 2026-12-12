/** The placeholder for a page whose content is still loading. */
export function PageSkeleton() {
  return (
    <div aria-busy className="animate-pulse">
      <div className="h-7 w-56 rounded bg-neutral-100" />
      <ul className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, index) => (
          <li key={index} className="aspect-[3/4] rounded-lg bg-neutral-100" />
        ))}
      </ul>
    </div>
  );
}
