import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeDollarSign,
  ClipboardList,
  Clock,
  CreditCard,
  Crown,
  LayoutDashboard,
  Menu,
  Receipt,
  Settings,
  Sliders,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCommerceStore } from '../store/commerceStore';

const OWNER_NAV = [
  { to: '/owner', label: 'Business Overview', icon: LayoutDashboard, end: true },
  { to: '/owner/pricing', label: 'Pricing & Plans', icon: BadgeDollarSign, end: false },
  { to: '/owner/subscriptions', label: 'Customer Subscriptions', icon: CreditCard, end: false },
  { to: '/owner/customers', label: 'Customer Management', icon: Users, end: false },
  { to: '/owner/entitlements', label: 'Features & Quotas', icon: Sliders, end: false },
  { to: '/owner/ai-credits', label: 'AI Credit Management', icon: Sparkles, end: false },
  { to: '/owner/transactions', label: 'Transaction Records', icon: Receipt, end: false },
  { to: '/owner/audit-logs', label: 'Audit Logs', icon: ClipboardList, end: false },
  { to: '/owner/settings', label: 'System Settings', icon: Settings, end: false },
];

export function OwnerLayout() {
  const { user } = useAuth();
  const { me, systemSettings } = useCommerceStore();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const settings = me?.systemSettings ?? systemSettings;
  const isHoldMode = settings?.paymentGatewayMode !== 'live';

  const renderNav = () => (
    <div className="flex flex-col h-full">
      <div className="h-16 px-6 flex items-center justify-between border-b border-[#E8E0D6]">
        <div>
          <Link
            to="/owner"
            className="font-serif text-lg tracking-[0.12em] text-[#292826] flex items-center gap-2 whitespace-nowrap"
          >
            <Crown className="w-4 h-4 text-[#8B7355]" strokeWidth={1.6} />
            <span>LEQIR OWNER</span>
          </Link>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close owner navigation"
          className="lg:hidden p-1.5 text-[#66615A] hover:text-[#292826] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Hold Mode Indicator */}
      <div className="px-5 py-3 border-b border-[#E8E0D6] bg-[#FBF9F5]">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-mono uppercase tracking-[0.12em] text-[#66615A]">
            Payment Gateway
          </span>
          <span
            className={`inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.1em] ${
              isHoldMode ? 'text-[#8B7355]' : 'text-[#2E6B47]'
            }`}
          >
            <Clock className="w-3 h-3" />
            {isHoldMode ? 'ON HOLD' : 'LIVE'}
          </span>
        </div>
      </div>

      <nav aria-label="Owner Control Center" className="flex-1 px-4 py-5 space-y-1 overflow-y-auto">
        {OWNER_NAV.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 text-sm transition-colors ${
                  isActive
                    ? 'bg-[#292826] text-white'
                    : 'text-[#66615A] hover:text-[#292826] hover:bg-[#F5EFE6]'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" strokeWidth={1.5} />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="p-5 border-t border-[#E8E0D6] bg-[#F7F4EF] space-y-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B7355]">
            Verified Platform Owner
          </p>
          <p className="text-xs font-medium text-[#292826] truncate mt-0.5">{user?.email}</p>
        </div>
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-2 text-xs text-[#66615A] hover:text-[#292826]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Return to Studio Dashboard</span>
        </Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F4EF] text-[#292826] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-68 shrink-0 bg-white border-r border-[#E8E0D6] sticky top-0 h-screen">
        {renderNav()}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[85vw] bg-white border-r border-[#E8E0D6] h-full shadow-xl">
            {renderNav()}
          </div>
          <button
            type="button"
            aria-label="Dismiss owner navigation"
            onClick={() => setSidebarOpen(false)}
            className="flex-1 bg-[#292826]/40 cursor-pointer"
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="lg:hidden sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-sm border-b border-[#E8E0D6] px-4 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open owner menu"
            className="p-2 text-[#292826] cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <Link to="/owner" className="font-serif text-base tracking-[0.14em] text-[#292826]">
            OWNER CONTROL CENTER
          </Link>
          <Link to="/dashboard" className="text-xs text-[#66615A] hover:text-[#292826]">
            Studio
          </Link>
        </header>

        <main className="flex-1 px-6 md:px-10 py-8 md:py-10 max-w-[1380px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
