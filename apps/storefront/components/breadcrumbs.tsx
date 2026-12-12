import Link from 'next/link';

/** The way here from the start page; the last one is this page. */
export function Breadcrumbs({
  items,
}: {
  items: { name: string; href?: string }[];
}) {
  return (
    <nav aria-label="Pfad" className="mb-4 text-sm text-neutral-500">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <li>
          <Link href="/" className="hover:text-neutral-950">
            Start
          </Link>
        </li>
        {items.map((item) => (
          <li key={item.href ?? item.name} className="flex items-center gap-2">
            <span aria-hidden>/</span>
            {item.href ? (
              <Link href={item.href} className="hover:text-neutral-950">
                {item.name}
              </Link>
            ) : (
              <span aria-current="page" className="text-neutral-950">
                {item.name}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
