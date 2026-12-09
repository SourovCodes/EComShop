import { Outlet, createFileRoute, redirect } from '@tanstack/react-router';
import { AppSidebar } from '@/components/layout/app-sidebar';
import { Separator } from '@/components/ui/separator';
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/sidebar';
import { getAdmin } from '@/lib/auth';
import { RouteError } from '@/components/layout/route-error';

/** Every page but sign-in: needs a signed-in admin. */
export const Route = createFileRoute('/_app')({
  beforeLoad: async ({ location }) => {
    const admin = await getAdmin();
    if (!admin) {
      throw redirect({
        to: '/sign-in',
        search: { redirect: location.href },
      });
    }
    return { admin };
  },
  errorComponent: RouteError,
  component: AppLayout,
});

function AppLayout() {
  const { admin } = Route.useRouteContext();
  return (
    <SidebarProvider>
      <AppSidebar admin={admin} />
      <SidebarInset>
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger className="-ml-1" />
          <Separator
            orientation="vertical"
            className="mr-2 data-vertical:h-4 data-vertical:self-center"
          />
          <span className="text-sm text-muted-foreground">EComShop</span>
        </header>
        <main className="flex-1 p-6">
          <Outlet />
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}
