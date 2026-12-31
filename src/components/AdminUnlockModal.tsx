import React, { useEffect, useState } from 'react';
import { AlertCircle, Eye, EyeOff, Lock, X } from 'lucide-react';
import { api } from '../lib/api';
import { toEnglishDigits } from '../lib/format';
import { t, type AppLang } from '../lib/i18n';
import type { AppUser } from '../types';

interface AdminUnlockModalProps {
  lang: AppLang;
  open: boolean;
  onClose: () => void;
  onUnlocked: (token: string, user: AppUser) => void;
}

export const AdminUnlockModal: React.FC<AdminUnlockModalProps> = ({
  lang,
  open,
  onClose,
  onUnlocked,
}) => {
  const str = t(lang);
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setPasscode('');
      setShowPasscode(false);
      setError(null);
      setSubmitting(false);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = toEnglishDigits(passcode).trim();
    if (!cleaned) {
      setError(str.adminPasscodeWrong);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await api.unlockAdmin(cleaned);
      onUnlocked(res.adminSessionToken, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : str.adminPasscodeWrong);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#14346B]/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-white border-2 border-[#1B4D9E] shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#1B4D9E] text-white px-5 py-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0" />
            <h2 className="text-sm sm:text-base font-bold">{str.adminLockTitle}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={str.close}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-blue-100 hover:bg-white/15 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <p className="text-xs sm:text-sm text-[#4A6691] leading-relaxed">
            {str.adminLockSubtitle}
          </p>

          <div>
            <label className="block text-xs font-bold text-[#1B4D9E] mb-1.5">
              {str.adminPasscodeLabel}
            </label>
            <div className="relative">
              <input
                type={showPasscode ? 'text' : 'password'}
                dir="ltr"
                lang="en"
                autoFocus
                autoComplete="current-password"
                value={passcode}
                onChange={(e) => {
                  setPasscode(toEnglishDigits(e.target.value));
                  setError(null);
                }}
                placeholder={str.adminPasscodePlaceholder}
                className="w-full min-h-[48px] rounded-xl border border-[#9AB6E0] bg-white pl-12 pr-3.5 text-base font-bold text-[#14346B] font-num tracking-wider focus:border-[#1B4D9E] focus:ring-2 focus:ring-[#1B4D9E]/20 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPasscode((prev) => !prev)}
                className="absolute inset-y-0 left-1.5 my-auto h-9 w-9 flex items-center justify-center rounded-lg text-[#4A6691] hover:bg-[#EBF3FC] hover:text-[#1B4D9E] cursor-pointer"
                aria-label={showPasscode ? str.hideDetails : str.adminPasscodeLabel}
              >
                {showPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-300 px-3.5 py-2.5 flex items-center gap-2 text-xs font-bold text-[#C9332B]">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[46px] rounded-xl border border-[#C4D7F2] bg-white px-4 py-2.5 text-sm font-bold text-[#4A6691] hover:bg-[#F4F8FD] cursor-pointer"
            >
              {str.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-[1.5] min-h-[46px] rounded-xl bg-[#1B4D9E] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#153D7E] disabled:opacity-50 cursor-pointer"
            >
              {submitting ? str.processing : str.adminUnlockBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
