import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider, createRouter } from '@tanstack/react-router';
import { routeTree } from './routeTree.gen';
import { onUnauthorized } from './lib/api';
import { clearAdmin, forgetCachedAdmin } from './lib/auth';
import './index.css';

const router = createRouter({ routeTree });

// A request found the session gone (it expired, or the admin signed out in
// another tab): forget the admin and let the sign-in check redirect.
onUnauthorized(() => {
  clearAdmin();
  void router.invalidate();
});

// Sessions end after a day idle, and no page asks the API by itself yet: when
// the tab comes back after a while, check the session again (sign-in page if
// it is gone).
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
    <RouterProvider router={router} />
  </StrictMode>,
);
