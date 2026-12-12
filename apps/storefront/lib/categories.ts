import type { StorefrontCategory } from '@ecomshop/shared';
import type { Language } from './i18n';

export type CategoryNode = StorefrontCategory & {
  /** Its address: /<language>/c/ and the slugs from the top down to it. */
  href: string;
  /** The slugs from the top down to it, e.g. "mathe/geometrie". */
  path: string;
  /** From the top down to it, itself included. */
  trail: CategoryNode[];
  children: CategoryNode[];
};

export type CategoryTree = {
  roots: CategoryNode[];
  byId: Map<string, CategoryNode>;
  /** By slug path, e.g. "mathe/geometrie". */
  byPath: Map<string, CategoryNode>;
};

/** The tree from the API's flat list (each parent before its children). */
export function categoryTree(
  list: StorefrontCategory[],
  language: Language,
): CategoryTree {
  const tree: CategoryTree = {
    roots: [],
    byId: new Map(),
    byPath: new Map(),
  };
  for (const category of list) {
    const parent = category.parentId
      ? tree.byId.get(category.parentId)
      : undefined;
    if (category.parentId && !parent) continue;
    const path = parent ? `${parent.path}/${category.slug}` : category.slug;
    const node: CategoryNode = {
      ...category,
      href: `/${language}/c/${path}`,
      path,
      trail: [],
      children: [],
    };
    node.trail = [...(parent?.trail ?? []), node];
    (parent ? parent.children : tree.roots).push(node);
    tree.byId.set(node.id, node);
    tree.byPath.set(path, node);
  }
  return tree;
}
