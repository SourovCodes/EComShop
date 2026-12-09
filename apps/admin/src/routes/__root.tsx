import { Outlet, createRootRoute } from '@tanstack/react-router';
import { TanStackRouterDevtools } from '@tanstack/react-router-devtools';
import { TooltipProvider } from '@/components/ui/tooltip';

// The sign-in page and the signed-in pages (routes/_app.tsx) both live here.
export const Route = createRootRoute({
  component: () => (
    <TooltipProvider>
      <Outlet />
      <TanStackRouterDevtools position="bottom-right" />
    </TooltipProvider>
  ),
});
