'use client';

import { useRouter } from 'next/navigation';

/**
 * The list's order as a native select (the phone's own picker), which
 * opens the chosen order's address. The addresses are worked out on the
 * server; without JavaScript the list keeps its order.
 */
export function SortSelect({
  label,
  value,
  options,
}: {
  label: string;
  value: string;
  options: { value: string; label: string; href: string }[];
}) {
  const router = useRouter();
  return (
    <label className="relative inline-flex items-center">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(event) => {
          const option = options.find((o) => o.value === event.target.value);
          if (option) router.push(option.href, { scroll: false });
        }}
        className="text-heading ring-line hover:ring-heading appearance-none rounded-full bg-white py-2 pr-9 pl-3.5 text-sm font-medium ring-1 outline-none focus-visible:ring-2"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <svg
        aria-hidden
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-muted pointer-events-none absolute right-3 size-4"
      >
        <path d="m5 8 5 5 5-5" />
      </svg>
    </label>
  );
}
