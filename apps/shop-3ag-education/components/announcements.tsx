'use client';

import { useEffect, useState } from 'react';

/**
 * The thin banner above the header: the shop's announcements (set in the admin),
 * one at a time, the next every few seconds. Without JavaScript the first
 * one stays.
 */
export function Announcements({
  items,
  label,
}: {
  items: string[];
  label: string;
}) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (items.length < 2) return;
    // Those who asked for less motion keep the first one.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(
      () => setShown((index) => (index + 1) % items.length),
      5000,
    );
    return () => window.clearInterval(timer);
  }, [items.length]);
  if (items.length === 0) return null;
  return (
    <section
      aria-label={label}
      className="bg-heading px-4 py-2 text-center text-xs font-medium text-white sm:text-[13px]"
    >
      <p aria-live="off">{items[shown % items.length]}</p>
      {items.length > 1 && (
        <ul className="sr-only">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
