import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { Cloud, LogOut, ShieldCheck, UserCheck, X } from 'lucide-react';
import { signInWithGoogleAccount, signOutAccount } from '../lib/firebase';
import { LOGO_IMAGE_URL } from './KeySetupPanel';

interface AuthModalProps {
  user: User | null;
  isOpen: boolean;
  isSyncing: boolean;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  user,
  isOpen,
  isSyncing,
  onClose,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleGoogleAuth = async () => {
    setError(null);
    setBusy(true);
    try {
      await signInWithGoogleAccount();
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setError(null);
    setBusy(true);
    try {
      await signOutAccount();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-out failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#12151B] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={LOGO_IMAGE_URL}
              alt="OpenKey Studio"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
            />
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50 truncate">
                {user ? 'Google Account & Sync' : 'Sign In or Sign Up'}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                Sync saved API keys and chats across web and Android app
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account dialog"
            className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {user ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3.5 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0E1116]">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Google Avatar'}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover border border-zinc-300 dark:border-zinc-700 shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-orange-600/20 text-orange-400 flex items-center justify-center shrink-0">
                    <UserCheck className="w-5 h-5" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {user.displayName || 'Google User'}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                    {user.email}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-3 py-2.5">
                <Cloud className="w-4 h-4 shrink-0" />
                <span>
                  {isSyncing
                    ? 'Syncing keys and conversations with Firebase...'
                    : 'Cloud sync active — web & mobile stay in sync automatically.'}
                </span>
              </div>

              {error && (
                <div className="text-xs text-red-600 dark:text-red-400 font-mono break-words">
                  {error}
                </div>
              )}

              <button
                type="button"
                onClick={handleSignOut}
                disabled={busy}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                <LogOut className="w-4 h-4" />
                <span>{busy ? 'Signing out...' : 'Sign Out'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2 text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                <p>
                  Sign in or create an account in one tap with Google to back up your saved AI API key profiles, system prompts, and chat history across your browser and Android app.
                </p>
                <div className="flex items-center gap-2 text-zinc-500 dark:text-zinc-400">
                  <ShieldCheck className="w-4 h-4 text-orange-500 shrink-0" />
                  <span>Protected by owner-only Firebase security rules.</span>
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-lg border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300 break-words">
                  {error}
                </div>
              )}

              <button
                type="button"
                onClick={handleGoogleAuth}
                disabled={busy}
                className="w-full flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 text-sm font-semibold transition-opacity cursor-pointer disabled:opacity-50"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>{busy ? 'Connecting to Google...' : 'Continue with Google'}</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="w-full py-2 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors cursor-pointer"
              >
                Continue locally without signing in
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
