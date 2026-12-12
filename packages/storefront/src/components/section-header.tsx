import Link from 'next/link';

/** A section's heading, with a link to everything in it on the right. */
export function SectionHeader({
  title,
  link,
  id,
}: {
  title: string;
  link?: { href: string; label: string };
  /** For aria-labelledby on the section. */
  id?: string;
}) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <h2
        id={id}
        className="font-heading text-heading text-xl font-bold tracking-tight sm:text-2xl"
      >
        {title}
      </h2>
      {link && (
        <Link
          href={link.href}
          className="text-primary hover:text-primary-strong inline-flex shrink-0 items-center gap-1 text-sm font-semibold"
        >
          {link.label}
          <svg
            aria-hidden
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-4"
          >
            <path d="M4 10h12m-5-5 5 5-5 5" />
          </svg>
        </Link>
      )}
    </div>
  );
}
