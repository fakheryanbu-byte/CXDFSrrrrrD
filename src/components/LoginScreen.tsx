import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ShieldCheck,
  Shirt,
  UtensilsCrossed,
} from 'lucide-react';
import { isRTL, t, type AppLang } from '../lib/i18n';

export type WorkspaceKey = 'laundry' | 'restaurant';

interface LoginScreenProps {
  lang: AppLang;
  onChangeLang: (lang: AppLang) => void;
  selectedWorkspace: WorkspaceKey;
  onSelectWorkspace: (ws: WorkspaceKey) => void;
  onEnterWorkspace: (ws: WorkspaceKey) => void;
}

const LANG_OPTIONS: Array<{ code: AppLang; label: string }> = [
  { code: 'ar', label: 'عربي' },
  { code: 'en', label: 'EN' },
  { code: 'hi', label: 'हिंदी' },
];

export const LoginScreen: React.FC<LoginScreenProps> = ({
  lang,
  onChangeLang,
  selectedWorkspace,
  onSelectWorkspace,
  onEnterWorkspace,
}) => {
  const str = t(lang);
  const rtl = isRTL(lang);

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

      {/* Department Chooser Card */}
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
              onDoubleClick={() => onEnterWorkspace('laundry')}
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
              onDoubleClick={() => onEnterWorkspace('restaurant')}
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

          <button
            type="button"
            onClick={() => onEnterWorkspace(selectedWorkspace)}
            className="w-full min-h-[54px] flex items-center justify-center gap-2.5 rounded-xl bg-[#1B4D9E] px-5 py-3.5 text-sm sm:text-base font-bold text-white hover:bg-[#153D7E] active:scale-[0.99] transition cursor-pointer shadow-sm"
          >
            {selectedWorkspace === 'restaurant' ? (
              <UtensilsCrossed className="w-5 h-5 shrink-0" />
            ) : (
              <Shirt className="w-5 h-5 shrink-0" />
            )}
            <span>
              {`${str.enterDepartment} · ${
                selectedWorkspace === 'restaurant'
                  ? str.workspaceRestaurant
                  : str.workspaceLaundry
              }`}
            </span>
            {rtl ? (
              <ArrowLeft className="w-4 h-4 shrink-0" />
            ) : (
              <ArrowRight className="w-4 h-4 shrink-0" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
