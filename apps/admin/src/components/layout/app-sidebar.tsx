import { ROLE_LABELS, isAdmin } from '@/lib/access';
import { Link, useLocation, useRouter } from '@tanstack/react-router';
import { type Admin, adminDisplayName } from '@ecomshop/shared';
import { useState } from 'react';
import {
  Building2,
  Factory,
  FolderTree,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  Package,
  ShoppingBag,
  ShoppingCart,
  Store,
  UserRound,
  Users,
} from 'lucide-react';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar';
import { signOut } from '@/lib/auth';

// `admins`: hidden from shop managers (the pages send them away too).
// `soon`: the page isn't built yet (marked "Soon").
const navItems = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/shops', label: 'Shops', icon: Store },
  { to: '/products', label: 'Products', icon: Package },
  { to: '/categories', label: 'Categories', icon: FolderTree },
  { to: '/manufacturers', label: 'Manufacturers', icon: Factory, admins: true },
  { to: '/kontor-sync', label: 'Kontor sync', icon: RefreshCw, admins: true },
  { to: '/organizations', label: 'Organizations', icon: Building2 },
  { to: '/orders', label: 'Orders', icon: ShoppingCart, soon: true },
  { to: '/users', label: 'Users', icon: Users, admins: true },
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
              {navItems
                .filter((item) => !('admins' in item) || isAdmin(admin))
                .map((item) => (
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
                    {'soon' in item && (
                      <SidebarMenuBadge className="font-normal text-muted-foreground">
                        Soon
                      </SidebarMenuBadge>
                    )}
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
              {adminDisplayName(admin)} · {ROLE_LABELS[admin.role]}
            </p>
            <SidebarMenuButton
              isActive={pathname.startsWith('/account')}
              tooltip="Your account"
              render={<Link to="/account" onClick={closeOnMobile} />}
            >
              <UserRound />
              <span>Your account</span>
            </SidebarMenuButton>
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
