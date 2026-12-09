import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider, createRouter } from '@tanstack/react-router';
import { routeTree } from './routeTree.gen';
import { onUnauthorized } from './lib/api';
import { clearAdmin } from './lib/auth';
import './index.css';

const router = createRouter({ routeTree });

// A request found the session gone (it expired, or the admin signed out in
// another tab): forget the admin and let the sign-in check redirect.
onUnauthorized(() => {
  clearAdmin();
  void router.invalidate();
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
