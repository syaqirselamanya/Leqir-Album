import React, { useEffect } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCommerceStore } from '../store/commerceStore';

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, authReady } = useAuth();
  const location = useLocation();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F7F4EF] flex items-center justify-center px-6">
        <div className="text-center">
          <p className="font-serif text-2xl text-[#292826] mb-2">LEQIR ALBUM</p>
          <p className="text-sm text-[#66615A]">Restoring your studio session...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    const returnTo = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/auth?next=${returnTo}`} replace />;
  }

  return <>{children}</>;
}

export function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { user, isAdmin, authReady } = useAuth();
  const location = useLocation();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F7F4EF] flex items-center justify-center px-6">
        <div className="text-center">
          <p className="font-serif text-2xl text-[#292826] mb-2">LEQIR ALBUM</p>
          <p className="text-sm text-[#66615A]">Verifying administrator permissions...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    const returnTo = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/auth?next=${returnTo}`} replace />;
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#F7F4EF] flex items-center justify-center px-6">
        <div className="max-w-md w-full bg-white border border-[#E8E0D6] p-10 text-center">
          <p className="text-xs tracking-[0.18em] text-[#66615A] mb-3">RESTRICTED ACCESS</p>
          <h1 className="font-serif text-3xl text-[#292826] mb-3">Administrator Console</h1>
          <p className="text-sm text-[#66615A] leading-relaxed mb-8">
            Your account ({user.email}) does not currently have administrator privileges for LEQIR ALBUM.
          </p>
          <Link
            to="/dashboard"
            className="inline-block px-6 py-2.5 bg-[#292826] text-white text-sm hover:bg-[#3d3b38] transition-colors"
          >
            Return to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

/**
 * Strict Platform Owner Route Guard.
 * Verifies the user's Owner role directly against the backend `/api/commerce/me` response
 * (signed RS256 Firebase ID token verified server-side). Ordinary customers and ordinary Admins
 * are cleanly blocked from the Owner Control Center.
 */
export function RequireOwner({ children }: { children: React.ReactNode }) {
  const { user, profile, authReady, signOut } = useAuth();
  const { me, loadingMe, error: meError, fetchCommerceMe, clearSession } = useCommerceStore();
  const location = useLocation();
  const [attemptedUid, setAttemptedUid] = React.useState<string | null>(null);

  const hasVerifiedMeForUser = Boolean(user && me && me.user.uid === user.uid);
  const needsInitialFetch = Boolean(
    authReady && user && !hasVerifiedMeForUser && !loadingMe && attemptedUid !== user.uid
  );

  useEffect(() => {
    if (needsInitialFetch && user) {
      setAttemptedUid(user.uid);
      void fetchCommerceMe(profile?.plan ?? null);
    }
  }, [needsInitialFetch, user, fetchCommerceMe, profile?.plan]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F7F4EF] flex items-center justify-center px-6">
        <div className="text-center">
          <p className="font-serif text-2xl text-[#292826] mb-2">LEQIR ALBUM</p>
          <p className="text-sm text-[#66615A]">Restoring your studio session…</p>
        </div>
      </div>
    );
  }

  if (!user) {
    const returnTo = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/auth?next=${returnTo}`} replace />;
  }

  if (loadingMe || (!hasVerifiedMeForUser && !meError && attemptedUid !== user.uid)) {
    return (
      <div className="min-h-screen bg-[#F7F4EF] flex items-center justify-center px-6">
        <div className="text-center">
          <p className="font-serif text-2xl text-[#292826] mb-2">LEQIR ALBUM</p>
          <p className="text-sm text-[#66615A]">Verifying Platform Owner credentials…</p>
        </div>
      </div>
    );
  }

  if (!hasVerifiedMeForUser && meError) {
    return (
      <div className="min-h-screen bg-[#F7F4EF] flex items-center justify-center px-6">
        <div className="max-w-md w-full bg-white border border-[#E8E0D6] p-10 text-center">
          <p className="text-xs tracking-[0.18em] text-[#8F352E] mb-3">VERIFICATION ERROR</p>
          <h1 className="font-serif text-3xl text-[#292826] mb-3">Could Not Verify Owner Session</h1>
          <p className="text-sm text-[#66615A] leading-relaxed mb-4">
            Signed in as <span className="font-medium text-[#292826]">{user.email}</span>, but the
            backend could not verify your Owner session:
          </p>
          <p className="text-xs font-mono text-[#8F352E] bg-[#FDF4F3] border border-[#8F352E]/30 px-3 py-2 mb-6 break-words">
            {meError}
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setAttemptedUid(user.uid);
                void fetchCommerceMe(profile?.plan ?? null);
              }}
              className="w-full sm:w-auto px-5 py-2.5 bg-[#292826] text-white text-sm hover:bg-[#3d3b38] transition-colors cursor-pointer"
            >
              Retry Verification
            </button>
            <button
              type="button"
              onClick={async () => {
                clearSession();
                await signOut();
              }}
              className="w-full sm:w-auto px-5 py-2.5 border border-[#E8E0D6] text-[#292826] text-sm hover:border-[#292826] transition-colors cursor-pointer"
            >
              Sign Out &amp; Switch Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!me?.user.isOwner) {
    return (
      <div className="min-h-screen bg-[#F7F4EF] flex items-center justify-center px-6">
        <div className="max-w-md w-full bg-white border border-[#E8E0D6] p-10 text-center">
          <p className="text-xs tracking-[0.18em] text-[#8B7355] mb-3">PLATFORM OWNER ONLY</p>
          <h1 className="font-serif text-3xl text-[#292826] mb-3">Owner Control Center</h1>
          <p className="text-sm text-[#66615A] leading-relaxed mb-8">
            Your account ({user.email}) has role{' '}
            <span className="font-mono uppercase">{me?.user.role || 'user'}</span>. The Owner Control
            Center is restricted exclusively to verified Platform Owner accounts.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              to="/dashboard"
              className="w-full sm:w-auto inline-block px-5 py-2.5 bg-[#292826] text-white text-sm hover:bg-[#3d3b38] transition-colors"
            >
              Return to Studio Dashboard
            </Link>
            <button
              type="button"
              onClick={async () => {
                clearSession();
                await signOut();
              }}
              className="w-full sm:w-auto px-5 py-2.5 border border-[#E8E0D6] text-[#292826] text-sm hover:border-[#292826] transition-colors cursor-pointer"
            >
              Switch Google Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
