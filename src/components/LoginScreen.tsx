import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  ShieldCheck,
  Shirt,
  UtensilsCrossed,
} from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';
import { t, type AppLang } from '../lib/i18n';

export type WorkspaceKey = 'laundry' | 'restaurant';

interface LoginScreenProps {
  lang: AppLang;
  onChangeLang: (lang: AppLang) => void;
  selectedWorkspace: WorkspaceKey;
  onSelectWorkspace: (ws: WorkspaceKey) => void;
  externalError?: string | null;
}

const LANG_OPTIONS: Array<{ code: AppLang; label: string }> = [
  { code: 'ar', label: 'عربي' },
  { code: 'en', label: 'EN' },
  { code: 'hi', label: 'हिंदी' },
];

function detectInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /WhatsApp|FBAN|FBAV|Instagram|Line|Snapchat|Twitter|MicroMessenger|wv\b/i.test(ua);
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  lang,
  onChangeLang,
  selectedWorkspace,
  onSelectWorkspace,
  externalError,
}) => {
  const str = t(lang);
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unauthorizedHost, setUnauthorizedHost] = useState<string | null>(null);
  const [copiedHost, setCopiedHost] = useState(false);
  const [copied, setCopied] = useState(false);
  const isInApp = useMemo(() => detectInAppBrowser(), []);

  const handleGoogleSignIn = async () => {
    setError(null);
    setUnauthorizedHost(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError(str.errPopupClosed);
      } else if (code === 'auth/popup-blocked') {
        setError(str.errPopupBlocked);
      } else if (code === 'auth/unauthorized-domain') {
        setError(str.errUnauthorizedDomain);
        if (typeof window !== 'undefined' && window.location.hostname) {
          setUnauthorizedHost(window.location.hostname);
        }
      } else {
        setError(str.errAuthGeneric);
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleCopyHost = async () => {
    if (!unauthorizedHost) return;
    try {
      await navigator.clipboard.writeText(unauthorizedHost);
      setCopiedHost(true);
      setTimeout(() => setCopiedHost(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const shownError = error || externalError;

  return (
    <div className="min-h-screen bg-[#F4F8FD] flex flex-col items-center justify-center p-4">
      {/* Top Language Switcher */}
      <div className="mb-5">
        <div
          role="group"
          aria-label="Language"
          className="inline-flex items-center p-1 rounded-xl bg-white border border-[#C4D7F2] shadow-xs"
        >
          {LANG_OPTIONS.map((opt) => {
            const active = lang === opt.code;
            return (
              <button
                key={opt.code}
                type="button"
                onClick={() => onChangeLang(opt.code)}
                className={`min-h-[36px] px-3.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  active ? 'bg-[#1B4D9E] text-white' : 'text-[#4A6691] hover:text-[#1B4D9E]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Login Card */}
      <div className="w-full max-w-md rounded-2xl bg-white border-2 border-[#1B4D9E] shadow-lg overflow-hidden">
        <div className="bg-[#1B4D9E] text-white px-6 py-6 text-center space-y-2">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center">
            <ShieldCheck className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-xl font-bold leading-snug">{str.loginBrandTitle}</h1>
          <p className="text-xs sm:text-sm text-blue-100 leading-relaxed">
            {str.chooseWorkspaceLabel}
          </p>
        </div>

        <div className="p-6 space-y-5">
          {/* Separated Department Entry Selector: Laundry vs Restaurant */}
          <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label={str.chooseWorkspaceLabel}>
            <button
              type="button"
              role="radio"
              aria-checked={selectedWorkspace === 'laundry'}
              onClick={() => onSelectWorkspace('laundry')}
              className={`relative rounded-xl border-2 p-4 text-center flex flex-col items-center gap-2 transition cursor-pointer ${
                selectedWorkspace === 'laundry'
                  ? 'border-[#1B4D9E] bg-[#EBF3FC] text-[#14346B] shadow-xs'
                  : 'border-[#DCE8F8] bg-white text-[#4A6691] hover:border-[#9BBCEB] hover:bg-[#F7FAFF]'
              }`}
            >
              {selectedWorkspace === 'laundry' && (
                <span className="absolute top-2.5 end-2.5 w-5 h-5 rounded-full bg-[#1B4D9E] text-white flex items-center justify-center">
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                </span>
              )}
              <div
                className={`w-12 h-12 rounded-xl flex items-center justify-center transition ${
                  selectedWorkspace === 'laundry'
                    ? 'bg-[#1B4D9E] text-white'
                    : 'bg-[#EBF3FC] text-[#1B4D9E]'
                }`}
              >
                <Shirt className="w-6 h-6" />
              </div>
              <div className="text-base font-bold leading-snug">{str.workspaceLaundry}</div>
              <p className="text-[11px] leading-relaxed text-[#4A6691]">
                {str.laundryDescShort}
              </p>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={selectedWorkspace === 'restaurant'}
              onClick={() => onSelectWorkspace('restaurant')}
              className={`relative rounded-xl border-2 p-4 text-center flex flex-col items-center gap-2 transition cursor-pointer ${
                selectedWorkspace === 'restaurant'
                  ? 'border-[#1B4D9E] bg-[#EBF3FC] text-[#14346B] shadow-xs'
                  : 'border-[#DCE8F8] bg-white text-[#4A6691] hover:border-[#9BBCEB] hover:bg-[#F7FAFF]'
              }`}
            >
              {selectedWorkspace === 'restaurant' && (
                <span className="absolute top-2.5 end-2.5 w-5 h-5 rounded-full bg-[#1B4D9E] text-white flex items-center justify-center">
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                </span>
              )}
              <div
                className={`w-12 h-12 rounded-xl flex items-center justify-center transition ${
                  selectedWorkspace === 'restaurant'
                    ? 'bg-[#1B4D9E] text-white'
                    : 'bg-[#EBF3FC] text-[#1B4D9E]'
                }`}
              >
                <UtensilsCrossed className="w-6 h-6" />
              </div>
              <div className="text-base font-bold leading-snug">{str.workspaceRestaurant}</div>
              <p className="text-[11px] leading-relaxed text-[#4A6691]">
                {str.restaurantDescShort}
              </p>
            </button>
          </div>

          {isInApp && (
            <div className="rounded-xl bg-amber-50 border border-amber-300 p-3.5 space-y-2.5 text-xs text-amber-950 leading-relaxed">
              <div className="flex items-start gap-2 font-bold">
                <ExternalLink className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>{str.errWhatsAppBrowserLogin}</span>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-white border border-amber-400 px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 transition cursor-pointer"
              >
                {copied ? (
                  <Check className="w-4 h-4 text-emerald-600" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span>{copied ? str.pwaLinkCopied : str.pwaCopyLink}</span>
              </button>
            </div>
          )}

          {shownError && (
            <div className="rounded-xl bg-red-50 border border-red-300 px-4 py-3 space-y-2.5 text-xs font-bold text-[#C9332B] leading-relaxed">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{shownError}</span>
              </div>
              {unauthorizedHost && (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-white border border-red-200 px-2.5 py-2">
                  <code
                    dir="ltr"
                    lang="en"
                    className="text-[11px] font-mono font-bold text-[#14346B] break-all select-all"
                  >
                    {unauthorizedHost}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyHost()}
                    className="shrink-0 min-h-[32px] inline-flex items-center gap-1 rounded-md bg-[#1B4D9E] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#153D7E] cursor-pointer"
                  >
                    {copiedHost ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedHost ? str.pwaLinkCopied : str.pwaCopyLink}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={signingIn}
            onClick={() => void handleGoogleSignIn()}
            className="w-full min-h-[54px] flex items-center justify-center gap-3 rounded-xl bg-[#1B4D9E] px-5 py-3.5 text-sm sm:text-base font-bold text-white hover:bg-[#153D7E] active:scale-[0.99] transition disabled:opacity-60 cursor-pointer shadow-sm"
          >
            <span className="w-7 h-7 rounded-lg bg-white flex items-center justify-center shrink-0">
              <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3.01h3.87c2.26-2.08 3.56-5.15 3.56-8.66Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3.01c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.29v3.1A12 12 0 0 0 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.29 14.28A7.2 7.2 0 0 1 4.91 12c0-.79.14-1.56.38-2.28v-3.1H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l4-3.1Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l4 3.1c.94-2.84 3.59-4.95 6.71-4.95Z"
                />
              </svg>
            </span>
            <span>
              {signingIn
                ? str.signingIn
                : `${str.signInWithGoogle} · ${
                    selectedWorkspace === 'restaurant'
                      ? str.workspaceRestaurant
                      : str.workspaceLaundry
                  }`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
