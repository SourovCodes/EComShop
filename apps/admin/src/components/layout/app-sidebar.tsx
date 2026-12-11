import { Link, useLocation, useRouter } from '@tanstack/react-router';
import type { Admin } from '@ecomshop/shared';
import { useState } from 'react';
import {
  Factory,
  FolderTree,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  Package,
  ShoppingBag,
  ShoppingCart,
  Store,
} from 'lucide-react';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar';
import { signOut } from '@/lib/auth';

const navItems = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/shops', label: 'Shops', icon: Store },
  { to: '/products', label: 'Products', icon: Package },
  { to: '/categories', label: 'Categories', icon: FolderTree },
  { to: '/manufacturers', label: 'Manufacturers', icon: Factory },
  { to: '/kontor-sync', label: 'Kontor sync', icon: RefreshCw },
  { to: '/orders', label: 'Orders', icon: ShoppingCart },
] as const;

export function AppSidebar({ admin }: { admin: Admin }) {
  const { pathname } = useLocation();
  const router = useRouter();
  const [signOutError, setSignOutError] = useState<string>();
  // On phones the sidebar is a slide-over sheet: close it after picking a page.
  const { setOpenMobile } = useSidebar();
  const closeOnMobile = () => setOpenMobile(false);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              render={<Link to="/" onClick={closeOnMobile} />}
            >
              <div className="flex size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                <ShoppingBag className="size-4" />
              </div>
              <span className="truncate font-semibold group-data-[collapsible=icon]:hidden">
                EComShop Admin
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItems.map((item) => (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton
                    isActive={
                      item.to === '/'
                        ? pathname === '/'
                        : pathname.startsWith(item.to)
                    }
                    tooltip={item.label}
                    render={<Link to={item.to} onClick={closeOnMobile} />}
                  >
                    <item.icon />
                    <span>{item.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <p className="truncate px-2 pb-1 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
              {admin.email}
            </p>
            <SidebarMenuButton
              tooltip="Sign out"
              onClick={async () => {
                setSignOutError(undefined);
                try {
                  await signOut();
                } catch {
                  setSignOutError(
                    "Couldn't sign out: the server can't be reached. Try again.",
                  );
                  return;
                }
                // Re-runs the sign-in check, which sends this page to /sign-in.
                await router.invalidate();
              }}
            >
              <LogOut />
              <span>Sign out</span>
            </SidebarMenuButton>
            {signOutError && (
              <p
                role="alert"
                className="px-2 pt-1 text-xs text-destructive group-data-[collapsible=icon]:hidden"
              >
                {signOutError}
              </p>
            )}
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
