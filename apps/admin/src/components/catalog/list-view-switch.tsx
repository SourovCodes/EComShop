import { Link } from '@tanstack/react-router';
import { cn } from '@/lib/utils';
import type { ListView } from '@/lib/catalog';

/** "Active | Archived" above a list; the choice lives in `?view=`. */
export function ListViewSwitch({
  to,
  view,
}: {
  to: '/shops' | '/products';
  view: ListView;
}) {
  const options: { value: ListView; label: string }[] = [
    { value: 'active', label: 'Active' },
    { value: 'archived', label: 'Archived' },
  ];
  return (
    <nav
      aria-label="Show"
      className="inline-flex rounded-lg border bg-muted p-0.5 text-sm"
    >
      {options.map((option) => (
        <Link
          key={option.value}
          to={to}
          search={option.value === 'archived' ? { view: 'archived' } : {}}
          aria-current={view === option.value ? 'page' : undefined}
          className={cn(
            'rounded-md px-3 py-1 text-muted-foreground transition-colors hover:text-foreground',
            view === option.value &&
              'bg-background font-medium text-foreground shadow-sm',
          )}
        >
          {option.label}
        </Link>
      ))}
    </nav>
  );
}
