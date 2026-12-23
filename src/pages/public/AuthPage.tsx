import { useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { EDITORIAL_IMAGES } from '../../assets/editorialMedia';
import { EditorialImage } from '../../components/EditorialImage';

export function AuthPage() {
  const { user, authReady, authBusy, authError, signInWithGoogle, clearAuthError } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rawNext = searchParams.get('next');
  const safeNext = rawNext && rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/dashboard';

  useEffect(() => {
    if (authReady && user) {
      navigate(safeNext, { replace: true });
    }
  }, [authReady, user, navigate, safeNext]);

  const handleGoogleAuth = async () => {
    clearAuthError();
    const ok = await signInWithGoogle();
    if (ok) {
      navigate(safeNext, { replace: true });
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] lg:h-[calc(100vh-4rem)] grid grid-cols-1 lg:grid-cols-12">
      {/* Left Visual Column */}
      <div className="hidden lg:block lg:col-span-6 relative bg-[#E8E0D6] border-r border-[#E8E0D6] overflow-hidden">
        <EditorialImage
          src={EDITORIAL_IMAGES.wedding}
          alt="Fine-art editorial wedding portrait"
          fallbackTitle="LEQIR ALBUM Studio"
          className="w-full h-full object-cover object-center scale-[1.04]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#292826]/80 via-[#292826]/20 to-transparent flex flex-col justify-end p-12 text-white">
          <p className="font-serif italic text-3xl leading-snug max-w-md mb-3">
            “Every Photograph Deserves a Story.”
          </p>
          <p className="text-xs tracking-[0.14em] text-white/80">
            LEQIR ALBUM · DIGITAL PHOTOBOOK PUBLISHING STUDIO
          </p>
        </div>
      </div>

      {/* Right Authentication Column */}
      <div className="lg:col-span-6 flex items-center justify-center px-6 py-16 bg-[#F7F4EF]">
        <div className="max-w-md w-full bg-white border border-[#E8E0D6] p-8 md:p-12">
          <p className="text-xs tracking-[0.18em] text-[#66615A] mb-3">
            {safeNext.startsWith('/owner') ? 'PLATFORM OWNER ACCESS' : 'Studio Access'}
          </p>
          <h1 className="font-serif text-4xl font-normal text-[#292826] mb-3">
            {safeNext.startsWith('/owner')
              ? 'Sign in to Owner Control Center'
              : 'Sign in or create your studio account'}
          </h1>
          <p className="text-sm text-[#66615A] leading-relaxed mb-8">
            {safeNext.startsWith('/owner')
              ? 'Continue with your authorized Owner Google account to manage pricing plans, customer subscriptions, and system settings.'
              : 'Continue with your Google account to save private album projects, manage templates, and sync drafts securely with Cloud Firestore.'}
          </p>

          {authError && (
            <div
              role="alert"
              className="mb-6 p-4 border border-[#8F352E]/30 bg-[#8F352E]/5 text-sm text-[#8F352E]"
            >
              {authError}
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleAuth}
            disabled={authBusy || !authReady}
            className="w-full flex items-center justify-center gap-3 px-6 py-3.5 bg-[#292826] text-white text-sm hover:bg-[#3f3d3a] transition-colors disabled:opacity-50 cursor-pointer"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.48-1.71 4.35-5.27 4.35-3.17 0-5.76-2.63-5.76-5.88s2.59-5.88 5.76-5.88c1.81 0 3.02.77 3.71 1.44l2.53-2.44C16.78 4.15 14.69 3.2 12.17 3.2 7.21 3.2 3.2 7.21 3.2 12.17s4.01 8.97 8.97 8.97c5.18 0 8.61-3.64 8.61-8.77 0-.59-.06-1.04-.14-1.27z"
              />
            </svg>
            {authBusy ? 'Connecting to Google...' : 'Continue with Google'}
          </button>

          <div className="mt-8 pt-6 border-t border-[#E8E0D6] space-y-2 text-xs text-[#66615A] leading-relaxed">
            <p>
              New photographers are automatically provisioned with a private Personal Edition
              workspace on first sign-in.
            </p>
            <p>
              All projects are strictly private to your authenticated account unless explicitly
              shared.
            </p>
          </div>

          <div className="mt-8">
            <Link
              to="/"
              className="text-xs text-[#66615A] hover:text-[#292826] underline underline-offset-4"
            >
              Return to LEQIR ALBUM Homepage
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
