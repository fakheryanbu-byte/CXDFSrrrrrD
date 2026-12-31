import React, { useState } from 'react';
import { Clock, LogOut, RefreshCw, ShieldAlert, XCircle } from 'lucide-react';
import type { AppUser } from '../types';
import { t, type AppLang } from '../lib/i18n';

interface AccountStatusScreenProps {
  lang: AppLang;
  onChangeLang: (lang: AppLang) => void;
  user: AppUser;
  onCheckStatus: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

const LANG_OPTIONS: Array<{ code: AppLang; label: string }> = [
  { code: 'ar', label: 'عربي' },
  { code: 'en', label: 'EN' },
  { code: 'hi', label: 'हिंदी' },
];

export const AccountStatusScreen: React.FC<AccountStatusScreenProps> = ({
  lang,
  onChangeLang,
  user,
  onCheckStatus,
  onSignOut,
}) => {
  const str = t(lang);
  const [checking, setChecking] = useState(false);

  const isPending = user.status === 'pending';
  const isRejected = user.status === 'rejected';

  const title = isPending
    ? str.pendingTitle
    : isRejected
      ? str.rejectedTitle
      : str.disabledTitle;

  const subtitle = isPending
    ? str.pendingSubtitle
    : isRejected
      ? str.rejectedSubtitle
      : str.disabledSubtitle;

  const handleCheck = async () => {
    setChecking(true);
    try {
      await onCheckStatus();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F8FD] flex flex-col items-center justify-center p-4">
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

      <div className="w-full max-w-md rounded-2xl bg-white border-2 border-[#1B4D9E] shadow-lg overflow-hidden">
        <div className="bg-[#1B4D9E] text-white px-6 py-5 text-center space-y-2">
          <div
            className={`w-14 h-14 mx-auto rounded-2xl flex items-center justify-center ${
              isPending
                ? 'bg-amber-400/20 text-amber-200 border border-amber-300/40'
                : 'bg-red-500/25 text-red-100 border border-red-300/40'
            }`}
          >
            {isPending ? (
              <Clock className="w-8 h-8" />
            ) : isRejected ? (
              <XCircle className="w-8 h-8" />
            ) : (
              <ShieldAlert className="w-8 h-8" />
            )}
          </div>
          <h1 className="text-lg sm:text-xl font-bold">{title}</h1>
        </div>

        <div className="p-6 space-y-5 text-center">
          <p className="text-sm text-[#4A6691] leading-relaxed">{subtitle}</p>

          <div className="rounded-xl bg-[#F4F8FD] border border-[#C4D7F2] px-4 py-3 text-xs space-y-1">
            <div className="text-[#4A6691] font-semibold">{str.signedInAs}</div>
            <div className="font-bold text-[#14346B] text-sm">{user.name}</div>
            <div dir="ltr" lang="en" className="text-[#4A6691] font-num">
              {user.email}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              disabled={checking}
              onClick={() => void handleCheck()}
              className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1B4D9E] px-4 py-3 text-sm font-bold text-white hover:bg-[#153D7E] disabled:opacity-60 transition cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
              <span>{checking ? str.checkingStatus : str.checkStatusBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => void onSignOut()}
              className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#C4D7F2] bg-white px-4 py-3 text-sm font-bold text-[#C9332B] hover:bg-red-50 transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>{str.signOut}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
