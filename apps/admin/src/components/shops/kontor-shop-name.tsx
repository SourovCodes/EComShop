import { useQuery } from '@tanstack/react-query';
import { findKontorShop, kontorShopsQuery } from '@/lib/kontor';

/**
 * A Kontor shop's name, from Kontor's list (which the API keeps an hour).
 * Its ID instead while the list loads or can't be read, and when Kontor
 * doesn't have it (marked so). Never waits on Kontor: the page shows first.
 */
export function KontorShopName({ id }: { id: string }) {
  const query = useQuery(kontorShopsQuery());
  const shop = findKontorShop(query.data, id);
  if (shop) return <span title={`Kontor shop ID ${id}`}>{shop.name}</span>;
  return (
    <span
      title={
        query.isError
          ? 'Kontor’s shops couldn’t be read'
          : query.isPending
            ? 'Loading Kontor’s shops…'
            : 'Kontor has no shop with this ID'
      }
    >
      <span className="font-mono text-xs">{id}</span>
      {query.isSuccess && (
        <span className="ml-1 text-xs text-destructive">(not in Kontor)</span>
      )}
    </span>
  );
}
