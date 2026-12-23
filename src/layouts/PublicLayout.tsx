import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const NAV_LINKS = [
  { to: '/collections', label: 'Collections' },
  { to: '/templates', label: 'Templates' },
  { to: '/features', label: 'Features' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/about', label: 'About' },
];

export function PublicLayout() {
  const { user, isAdmin } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F4EF] text-[#292826]">
      {/* Strict 3-Zone Top Bar Contract (h-16 = 64px, <= 15% mobile sticky cap) */}
      <header className="sticky top-0 z-40 h-16 bg-[#F7F4EF]/95 backdrop-blur-sm border-b border-[#E8E0D6]">
        <div className="max-w-[1360px] mx-auto h-full px-6 md:px-10 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <Link
            to="/"
            className="font-serif text-xl md:text-2xl tracking-[0.14em] text-[#292826] whitespace-nowrap shrink-0"
          >
            LEQIR ALBUM
          </Link>

          {/* Zone 2: 5 concise single-line text links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm text-[#66615A]"
          >
            {NAV_LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  `whitespace-nowrap shrink-0 pb-0.5 transition-colors border-b ${
                    isActive
                      ? 'text-[#292826] border-[#292826]'
                      : 'border-transparent hover:text-[#292826] hover:border-[#292826]/40'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          {/* Zone 3: 1 primary action (plus mobile menu button on small viewports) */}
          <div className="flex items-center gap-3 shrink-0">
            <Link
              to={user ? '/dashboard' : '/auth'}
              className="hidden sm:inline-flex items-center justify-center px-5 py-2 bg-[#292826] text-white text-xs tracking-[0.06em] hover:bg-[#3f3d3a] transition-colors whitespace-nowrap shrink-0"
            >
              {user ? 'Open Studio' : 'Sign In'}
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="md:hidden p-2.5 text-[#292826] border border-[#E8E0D6] cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden bg-[#F7F4EF] border-b border-[#E8E0D6] px-6 py-6 shadow-md">
            <nav aria-label="Mobile navigation" className="flex flex-col gap-4">
              {NAV_LINKS.map((link) => (
                <NavLink
                  key={link.to}
                  to={link.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `text-base py-1 ${isActive ? 'text-[#292826] font-medium' : 'text-[#66615A]'}`
                  }
                >
                  {link.label}
                </NavLink>
              ))}
              <div className="pt-4 border-t border-[#E8E0D6]">
                <Link
                  to={user ? '/dashboard' : '/auth'}
                  onClick={() => setMobileMenuOpen(false)}
                  className="block w-full text-center py-3 bg-[#292826] text-white text-sm"
                >
                  {user ? 'Open Studio' : 'Sign In'}
                </Link>
              </div>
            </nav>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-[#E8E0D6] bg-[#F7F4EF]">
        <div className="max-w-[1360px] mx-auto px-6 md:px-10 py-16">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-12 pb-12 border-b border-[#E8E0D6]">
            <div className="md:col-span-5">
              <Link to="/" className="font-serif text-2xl tracking-[0.14em] text-[#292826]">
                LEQIR ALBUM
              </Link>
              <p className="font-serif italic text-lg text-[#66615A] mt-3">
                Every Photograph Deserves a Story.
              </p>
              <p className="text-sm text-[#66615A] leading-relaxed mt-4 max-w-sm">
                A dedicated digital photobook publishing studio for wedding photographers, fine-art
                collectors, and families seeking heirloom editorial layouts with print-ready 300 DPI
                PDF output.
              </p>
            </div>

            <div className="md:col-span-2">
              <p className="text-xs tracking-[0.14em] text-[#292826] font-medium mb-4">Platform</p>
              <ul className="space-y-2.5 text-sm text-[#66615A]">
                <li>
                  <Link to="/collections" className="hover:text-[#292826] transition-colors">
                    Album Categories
                  </Link>
                </li>
                <li>
                  <Link to="/templates" className="hover:text-[#292826] transition-colors">
                    Template Gallery
                  </Link>
                </li>
                <li>
                  <Link to="/features" className="hover:text-[#292826] transition-colors">
                    Editorial Features
                  </Link>
                </li>
                <li>
                  <Link to="/pricing" className="hover:text-[#292826] transition-colors">
                    Publishing Plans
                  </Link>
                </li>
              </ul>
            </div>

            <div className="md:col-span-2">
              <p className="text-xs tracking-[0.14em] text-[#292826] font-medium mb-4">
                Collections
              </p>
              <ul className="space-y-2.5 text-sm text-[#66615A]">
                <li>
                  <Link to="/templates?collection=Wedding" className="hover:text-[#292826] transition-colors">
                    Wedding Monographs
                  </Link>
                </li>
                <li>
                  <Link to="/templates?collection=Family" className="hover:text-[#292826] transition-colors">
                    Family Heirlooms
                  </Link>
                </li>
                <li>
                  <Link to="/templates?collection=Travel" className="hover:text-[#292826] transition-colors">
                    Travel Journals
                  </Link>
                </li>
                <li>
                  <Link to="/templates?collection=Portfolio" className="hover:text-[#292826] transition-colors">
                    Studio Portfolios
                  </Link>
                </li>
              </ul>
            </div>

            <div className="md:col-span-3">
              <p className="text-xs tracking-[0.14em] text-[#292826] font-medium mb-4">Studio</p>
              <ul className="space-y-2.5 text-sm text-[#66615A]">
                <li>
                  <Link to="/about" className="hover:text-[#292826] transition-colors">
                    About LEQIR ALBUM
                  </Link>
                </li>
                <li>
                  <Link to="/dashboard" className="hover:text-[#292826] transition-colors">
                    User Dashboard
                  </Link>
                </li>
                <li>
                  <Link to="/dashboard/new" className="hover:text-[#292826] transition-colors">
                    Create New Album
                  </Link>
                </li>
                {isAdmin && (
                  <>
                    <li>
                      <Link to="/owner" className="hover:text-[#292826] transition-colors">
                        Owner Control Center
                      </Link>
                    </li>
                    <li>
                      <Link to="/admin" className="hover:text-[#292826] transition-colors">
                        Admin Console
                      </Link>
                    </li>
                  </>
                )}
              </ul>
            </div>
          </div>

          <div className="pt-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#66615A]">
            <p>© {new Date().getFullYear()} LEQIR ALBUM. Digital Photobook Publishing Platform.</p>
            <p>High-Resolution Vector PDF Publishing · Independent of Print Vendor Lock-In</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
