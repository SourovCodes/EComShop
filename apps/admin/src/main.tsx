import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createRouter } from '@tanstack/react-router';
import { routeTree } from './routeTree.gen';
import { onForbidden, onUnauthorized } from './lib/api';
import { clearAdmin, forgetCachedAdmin, refreshAdmin } from './lib/auth';
import { queryClient } from './lib/query-client';
import { InlineRouteError } from './components/layout/route-error';
import './index.css';
import { rememberListSearch } from '@/components/products/product-list';

const router = createRouter({
  routeTree,
  // Pages' loaders read through the query cache, so the router needn't
  // keep its own copy: always run them, and let the cache decide.
  defaultPreloadStaleTime: 0,
  defaultPreload: 'intent',
  // Back returns to where a page was scrolled (the products list, say).
  scrollRestoration: true,
  // Pages inside the layout; _app and sign-in set the full-screen one.
  defaultErrorComponent: InlineRouteError,
  defaultPendingComponent: () => (
    <p className="text-sm text-muted-foreground">Loading…</p>
  ),
});

// A request found the session gone (it expired, or the admin signed out in
// another tab): forget the admin and let the sign-in check redirect.
onUnauthorized(() => {
  clearAdmin();
  queryClient.clear();
  rememberListSearch({});
  void router.invalidate();
});

// A refused request: an admin may have changed this user's role or shops.
// Ask who they are now; if that changed, refetch everything and run the
// pages' checks again (a page they lost redirects to the dashboard). Only on
// a change, so a page whose loader is refused doesn't loop.
let checkingAccess = false;
onForbidden(() => {
  if (checkingAccess) return;
  checkingAccess = true;
  void refreshAdmin()
    .then(async (changed) => {
      if (!changed) return;
      await queryClient.invalidateQueries();
      await router.invalidate();
    })
    .finally(() => {
      checkingAccess = false;
    });
});

// Sessions end after a day idle: when the tab comes back after a while,
// check the session again (sign-in page if it is gone), even on a page that
// has nothing to refetch.
const RECHECK_AFTER_MS = 60_000;
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    hiddenAt = Date.now();
  } else if (hiddenAt && Date.now() - hiddenAt > RECHECK_AFTER_MS) {
    forgetCachedAdmin();
    void router.invalidate();
  }
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
