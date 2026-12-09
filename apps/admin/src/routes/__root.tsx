import { Outlet, createRootRoute } from '@tanstack/react-router';
import { TanStackRouterDevtools } from '@tanstack/react-router-devtools';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';

// The sign-in page and the signed-in pages (routes/_app.tsx) both live here.
export const Route = createRootRoute({
  component: () => (
    <TooltipProvider>
      <Outlet />
      {/* Short notices such as "Product saved". */}
      <Toaster position="top-center" />
      <TanStackRouterDevtools position="bottom-right" />
    </TooltipProvider>
  ),
});
