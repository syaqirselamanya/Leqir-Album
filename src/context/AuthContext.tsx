import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut as firebaseSignOut, type User } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { isAllowedStudioUser, SOLO_STUDIO_OWNER_EMAIL } from '../lib/studioConfig';
import { ensureUserProfile } from '../services/firestoreService';
import type { UserProfile } from '../types/album';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  isAdmin: boolean;
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<boolean>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const hydrateUser = useCallback(async (firebaseUser: User | null): Promise<boolean> => {
    if (!firebaseUser) {
      setUser(null);
      setProfile(null);
      setIsAdmin(false);
      setAuthReady(true);
      return false;
    }

    if (!isAllowedStudioUser(firebaseUser.email)) {
      await firebaseSignOut(auth).catch(() => undefined);
      setUser(null);
      setProfile(null);
      setIsAdmin(false);
      setAuthError(
        `Private studio access is restricted exclusively to ${SOLO_STUDIO_OWNER_EMAIL}.`
      );
      setAuthReady(true);
      return false;
    }

    setUser(firebaseUser);
    setIsAdmin(true);
    try {
      const userProfile = await ensureUserProfile(firebaseUser);
      setProfile(userProfile);
    } catch (err) {
      console.error('Failed to hydrate user profile:', err);
      setAuthError('Signed in, but unable to load your studio profile. Please refresh.');
    } finally {
      setAuthReady(true);
    }
    return true;
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      void hydrateUser(firebaseUser);
    });
    return unsubscribe;
  }, [hydrateUser]);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      return await hydrateUser(result.user);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Sign-in was cancelled before completion.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError(
          'Pop-ups are blocked by your browser or embedded preview. Please allow pop-ups or open the app in a full browser tab to sign in with Google.'
        );
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(
          `This domain (${window.location.hostname}) is not authorized in Firebase Authentication yet. Open the primary AI Studio app URL or add this domain in Firebase Console → Authentication → Settings → Authorized domains.`
        );
      } else {
        setAuthError(
          `Unable to complete Google sign-in right now${code ? ` (${code})` : ''}. Please try again.`
        );
      }
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, [hydrateUser]);

  const signOut = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await firebaseSignOut(auth);
      setUser(null);
      setProfile(null);
      setIsAdmin(false);
    } catch {
      setAuthError('Could not sign out cleanly. Please try again.');
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!auth.currentUser) return;
    const updated = await ensureUserProfile(auth.currentUser);
    setProfile(updated);
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      isAdmin,
      authReady,
      authBusy,
      authError,
      signInWithGoogle,
      signOut,
      refreshProfile,
      clearAuthError,
    }),
    [
      user,
      profile,
      isAdmin,
      authReady,
      authBusy,
      authError,
      signInWithGoogle,
      signOut,
      refreshProfile,
      clearAuthError,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
