import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  ArrowLeft,
  BarChart3,
  CreditCard,
  Crown,
  FolderKanban,
  LayoutTemplate,
  Menu,
  Receipt,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const ADMIN_LINKS = [
  { to: '/admin', label: 'Overview & Analytics', icon: BarChart3, end: true },
  { to: '/admin/users', label: 'Users & Subscriptions', icon: Users, end: false },
  { to: '/admin/plans', label: 'Plans & Pricing (MYR)', icon: CreditCard, end: false },
  { to: '/admin/transactions', label: 'Transactions & Audit', icon: Receipt, end: false },
  { to: '/admin/templates', label: 'Template Management', icon: LayoutTemplate, end: false },
  { to: '/admin/projects', label: 'Project Overview', icon: FolderKanban, end: false },
  { to: '/admin/settings', label: 'Application Settings', icon: Settings, end: false },
];

export function AdminLayout() {
  const { user } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const renderSidebar = () => (
    <div className="flex flex-col h-full bg-[#292826] text-[#F7F4EF]">
      <div className="h-16 px-6 flex items-center justify-between border-b border-white/10">
        <Link to="/admin" className="font-serif text-xl tracking-[0.14em] text-white">
          LEQIR ADMIN
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close admin sidebar"
          className="lg:hidden p-1 text-[#E8E0D6] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav aria-label="Admin navigation" className="flex-1 px-4 py-6 space-y-1 overflow-y-auto">
        {ADMIN_LINKS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 text-sm transition-colors ${
                  isActive
                    ? 'bg-white text-[#292826]'
                    : 'text-[#E8E0D6]/80 hover:text-white hover:bg-white/10'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" strokeWidth={1.5} />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
        <div className="pt-4 mt-4 border-t border-white/10">
          <Link
            to="/owner"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-3 px-3.5 py-2.5 text-sm text-[#E2C799] hover:text-white hover:bg-white/10 transition-colors"
          >
            <Crown className="w-4 h-4 shrink-0" strokeWidth={1.5} />
            <span className="truncate font-medium">Owner Control Center</span>
          </Link>
        </div>
      </nav>

      <div className="p-5 border-t border-white/10 space-y-3">
        <p className="text-xs text-[#E8E0D6]/75 truncate">{user?.email}</p>
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-2 text-xs text-white hover:underline underline-offset-4"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Return to Studio
        </Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F4EF] text-[#292826] flex">
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {renderSidebar()}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[85vw] h-full shadow-xl">{renderSidebar()}</div>
          <button
            type="button"
            aria-label="Close admin navigation"
            onClick={() => setMobileOpen(false)}
            className="flex-1 bg-black/40 cursor-pointer"
          />
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="lg:hidden sticky top-0 z-30 h-14 bg-[#292826] text-white px-4 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open admin navigation"
            className="p-2 cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-serif text-lg tracking-[0.14em]">LEQIR ADMIN</span>
          <Link to="/dashboard" className="text-xs text-[#E8E0D6]">
            Studio
          </Link>
        </header>

        <main className="flex-1 px-6 md:px-8 py-8 md:py-10 max-w-[1280px] mx-auto w-full min-w-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
