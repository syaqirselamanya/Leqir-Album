import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Bell,
  BookOpen,
  CreditCard,
  Crown,
  FileDown,
  FolderOpen,
  Images,
  LayoutGrid,
  LayoutTemplate,
  LogOut,
  Menu,
  Palette,
  Plus,
  Settings,
  Shield,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCommerceStore } from '../store/commerceStore';

const SIDEBAR_LINKS = [
  { to: '/dashboard', label: 'Overview', icon: LayoutGrid, end: true },
  { to: '/dashboard/albums', label: 'My Albums', icon: FolderOpen, end: false },
  { to: '/dashboard/new', label: 'Create New Album', icon: Plus, end: false },
  { to: '/dashboard/templates', label: 'My Templates', icon: LayoutTemplate, end: false },
  { to: '/dashboard/library', label: 'Image Library', icon: Images, end: false },
  { to: '/dashboard/exports', label: 'Export History', icon: FileDown, end: false },
  { to: '/dashboard/billing', label: 'Billing & Plans', icon: CreditCard, end: false },
  { to: '/dashboard/branding', label: 'Studio Branding', icon: Palette, end: false },
  { to: '/dashboard/notifications', label: 'Notifications', icon: Bell, end: false },
  { to: '/dashboard/settings', label: 'Account Settings', icon: Settings, end: false },
];

export function DashboardLayout() {
  const { user, profile, isAdmin, signOut } = useAuth();
  const { me, error: commerceError, fetchCommerceMe, fetchPublicCatalog, clearSession } =
    useCommerceStore();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    void fetchPublicCatalog();
  }, [fetchPublicCatalog]);

  useEffect(() => {
    if (!user) {
      clearSession();
      return;
    }
    void fetchCommerceMe(profile?.plan ?? null);
  }, [user, profile?.plan, fetchCommerceMe, clearSession]);

  const unreadCount = Array.isArray(me?.notifications)
    ? me.notifications.filter((n) => !n.read).length
    : 0;

  const handleSignOut = async () => {
    clearSession();
    await signOut();
    navigate('/');
  };

  const renderSidebarNav = () => (
    <div className="flex flex-col h-full">
      <div className="h-16 px-6 flex items-center justify-between border-b border-[#E8E0D6]">
        <Link
          to="/"
          className="font-serif text-xl tracking-[0.14em] text-[#292826] whitespace-nowrap"
        >
          LEQIR ALBUM
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close sidebar"
          className="lg:hidden p-1.5 text-[#66615A] hover:text-[#292826] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav aria-label="Studio navigation" className="flex-1 px-4 py-5 space-y-1 overflow-y-auto">
        {SIDEBAR_LINKS.map((item) => {
          const Icon = item.icon;
          const isNotif = item.to === '/dashboard/notifications';
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm transition-colors ${
                  isActive
                    ? 'bg-[#292826] text-white'
                    : 'text-[#66615A] hover:text-[#292826] hover:bg-[#E8E0D6]/50'
                }`
              }
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                <span className="truncate">{item.label}</span>
              </span>
              {isNotif && unreadCount > 0 && (
                <span className="font-mono text-[11px] tabular-nums">{unreadCount}</span>
              )}
            </NavLink>
          );
        })}

        {(me?.user.isOwner || isAdmin) && (
          <div className="pt-4 mt-4 border-t border-[#E8E0D6] space-y-1">
            {(me ? me.user.isOwner : isAdmin) && (
              <NavLink
                to="/owner"
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 text-sm transition-colors ${
                    isActive
                      ? 'bg-[#292826] text-white'
                      : 'text-[#8B7355] hover:text-[#292826] hover:bg-[#F5EFE6]'
                  }`
                }
              >
                <Crown className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                <span className="truncate font-medium">Owner Control Center</span>
              </NavLink>
            )}
            {isAdmin && (
              <NavLink
                to="/admin"
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 text-sm transition-colors ${
                    isActive
                      ? 'bg-[#292826] text-white'
                      : 'text-[#66615A] hover:text-[#292826] hover:bg-[#E8E0D6]/50'
                  }`
                }
              >
                <Shield className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                <span className="truncate">Admin Console</span>
              </NavLink>
            )}
          </div>
        )}
      </nav>

      <div className="p-5 border-t border-[#E8E0D6] bg-[#F7F4EF]">
        <div className="mb-3">
          <p className="text-sm font-medium text-[#292826] truncate">
            {profile?.displayName || user?.displayName || 'Studio Member'}
          </p>
          <p className="text-xs text-[#66615A] truncate">{user?.email}</p>
          <div className="mt-2 pt-2 border-t border-[#E8E0D6] flex items-center justify-between text-[11px]">
            {me ? (
              <>
                <span className="text-[#292826] font-medium">
                  {me.entitlements.effectivePlanName} Plan
                </span>
                <span className="font-mono tabular-nums text-[#66615A]">
                  {me.entitlements.aiCreditsRemaining} AI cr
                </span>
              </>
            ) : commerceError ? (
              <button
                type="button"
                onClick={() => void fetchCommerceMe(profile?.plan ?? null)}
                className="text-[#8F352E] underline underline-offset-2 text-left cursor-pointer"
                title={commerceError}
              >
                Session sync failed — Retry
              </button>
            ) : (
              <span className="text-[#66615A]">Loading plan…</span>
            )}
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs text-[#66615A] hover:text-[#292826]"
          >
            <BookOpen className="w-3.5 h-3.5" />
            Public Site
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 text-xs text-[#66615A] hover:text-[#292826] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F4EF] text-[#292826] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 bg-white border-r border-[#E8E0D6] sticky top-0 h-screen">
        {renderSidebarNav()}
      </aside>

      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[85vw] bg-white border-r border-[#E8E0D6] h-full shadow-xl">
            {renderSidebarNav()}
          </div>
          <button
            type="button"
            aria-label="Dismiss navigation drawer"
            onClick={() => setSidebarOpen(false)}
            className="flex-1 bg-[#292826]/40 cursor-pointer"
          />
        </div>
      )}

      {/* Workspace Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="lg:hidden sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-sm border-b border-[#E8E0D6] px-4 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open studio navigation"
            className="p-2 text-[#292826] cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <Link to="/dashboard" className="font-serif text-lg tracking-[0.14em] text-[#292826]">
            LEQIR ALBUM
          </Link>
          <Link
            to="/dashboard/new"
            className="px-3 py-1.5 bg-[#292826] text-white text-xs whitespace-nowrap"
          >
            New Album
          </Link>
        </header>

        <main className="flex-1 px-6 md:px-10 py-8 md:py-12 max-w-[1280px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
