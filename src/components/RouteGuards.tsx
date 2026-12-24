import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { isAllowedStudioUser } from '../lib/studioConfig';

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

  if (!user || !isAllowedStudioUser(user.email)) {
    const returnTo = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/auth?next=${returnTo}`} replace />;
  }

  return <>{children}</>;
}
