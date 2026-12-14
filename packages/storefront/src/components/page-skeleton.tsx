/** The placeholder for a page whose content is still loading. */
export function PageSkeleton() {
  return (
    <div aria-busy className="animate-pulse">
      <div className="bg-surface h-4 w-24 rounded-full" />
      <div className="bg-surface mt-5 h-8 w-56 rounded-lg" />
      <ul className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, index) => (
          <li key={index} className="rounded-card bg-surface aspect-[3/4]" />
        ))}
      </ul>
    </div>
  );
}
