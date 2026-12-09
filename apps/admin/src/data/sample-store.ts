// In-memory store for the sample data, so the forms can add and edit
// shops and products before the API exists. Changes are lost on reload.
import { useSyncExternalStore } from 'react';
import type { Product, Shop } from '@ecomshop/shared';
import { sampleProducts, sampleShops } from './sample-products';

interface SampleData {
  products: Product[];
  shops: Shop[];
}

let data: SampleData = { products: sampleProducts, shops: sampleShops };
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function update(next: SampleData) {
  data = next;
  for (const listener of listeners) listener();
}

function upsert<T extends { id: string }>(items: T[], item: T): T[] {
  return items.some((existing) => existing.id === item.id)
    ? items.map((existing) => (existing.id === item.id ? item : existing))
    : [...items, item];
}

export function useSampleData(): SampleData {
  return useSyncExternalStore(subscribe, () => data);
}

export function saveProduct(product: Product) {
  update({ ...data, products: upsert(data.products, product) });
}

export function saveShop(shop: Shop) {
  update({ ...data, shops: upsert(data.shops, shop) });
}
