import React, { useEffect, useState } from 'react';
import { Check, Copy, MessageCircle, Phone, X } from 'lucide-react';
import type { BatchRecord } from '../types';
import {
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  sanitizeWhatsAppPhone,
  toEnglishDigits,
} from '../lib/format';
import { isRTL, localizeLaundryName, t, type AppLang } from '../lib/i18n';

interface WhatsAppModalProps {
  lang: AppLang;
  batch: BatchRecord | null;
  hotelName: string;
  isAdmin: boolean;
  onClose: () => void;
  onSent?: () => void;
  onSavePhone?: (laundryId: number, phone: string) => Promise<void>;
}

export const WhatsAppModal: React.FC<WhatsAppModalProps> = ({
  lang,
  batch,
  hotelName,
  isAdmin,
  onClose,
  onSent,
  onSavePhone,
}) => {
  const str = t(lang);
  const rtl = isRTL(lang);
  const [phoneInput, setPhoneInput] = useState('');
  const [saveToLaundry, setSaveToLaundry] = useState(true);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (batch) {
      setPhoneInput(batch.laundryPhone ?? '');
      setError(null);
      setCopied(false);
    }
  }, [batch]);

  if (!batch) return null;

  // WhatsApp group message is ALWAYS standardized in pure Arabic regardless of UI language
  const message = buildWhatsAppMessage(batch, hotelName);
  const cleanPhone = sanitizeWhatsAppPhone(phoneInput);
  const hasValidPhone = cleanPhone.length >= 9;
  const whatsappHref = hasValidPhone ? buildWhatsAppUrl(cleanPhone, message) : '#';

  const handleSaveAndPrepare = async () => {
    setError(null);
    if (!hasValidPhone) {
      setError(str.waEnterPhoneBtn);
      return;
    }
    if (isAdmin && saveToLaundry && onSavePhone && phoneInput.trim() !== (batch.laundryPhone ?? '')) {
      const normalizedLocal = toEnglishDigits(phoneInput).replace(/[^\d]/g, '');
      const saudiFormat =
        normalizedLocal.startsWith('9665') && normalizedLocal.length === 12
          ? `0${normalizedLocal.slice(3)}`
          : normalizedLocal;
      if (!/^05\d{8}$/.test(saudiFormat)) {
        setError(str.saudiMobileError);
        return;
      }
      setSaving(true);
      try {
        await onSavePhone(batch.laundryId, saudiFormat);
      } catch (err) {
        setError(err instanceof Error ? err.message : str.errSaveFailed);
        setSaving(false);
        return;
      }
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError(str.errSaveFailed);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#14346B]/45 p-0 sm:p-4 backdrop-blur-xs">
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white shadow-2xl border-[1.5px] border-[#1B4D9E] max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#C4D7F2] bg-[#F4F8FD] rounded-t-3xl sm:rounded-t-2xl">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#14346B]">
                {str.waTitle}{' '}
                <span className="font-num text-[#C9332B]">
                  #{String(batch.batchNumber).padStart(4, '0')}
                </span>
              </h3>
              <p className="text-xs text-[#4A6691]">
                {localizeLaundryName(batch.laundryName, lang)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#4A6691] hover:bg-[#EBF3FC] hover:text-[#1B4D9E] cursor-pointer"
            aria-label={str.close}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {!batch.laundryPhone && (
            <div className="rounded-xl bg-amber-50 border border-amber-300 px-4 py-3 text-sm text-amber-900">
              {str.waNoPhoneWarning}
            </div>
          )}

          {lang !== 'ar' && (
            <div className="rounded-xl bg-[#EBF3FC] border border-[#C4D7F2] px-4 py-2.5 text-xs font-semibold text-[#1B4D9E]">
              {str.waArabicNote}
            </div>
          )}

          <div>
            <label className="block text-sm font-bold text-[#1B4D9E] mb-1.5">
              {str.waPhoneLabel}
            </label>
            <div className="relative">
              <Phone
                className={`w-4 h-4 text-[#4A6691] absolute ${
                  rtl ? 'right-3.5' : 'left-3.5'
                } top-1/2 -translate-y-1/2 pointer-events-none`}
              />
              <input
                type="tel"
                lang="en"
                dir="ltr"
                value={phoneInput}
                onChange={(e) => {
                  setPhoneInput(toEnglishDigits(e.target.value));
                  setError(null);
                }}
                placeholder="05XXXXXXXX / 9665XXXXXXXX"
                className={`w-full min-h-[48px] rounded-xl border border-[#C4D7F2] bg-white ${
                  rtl ? 'pr-10 pl-4 text-right' : 'pl-10 pr-4 text-left'
                } text-sm font-num text-[#14346B] focus:border-[#1B4D9E] focus:outline-none`}
              />
            </div>
            {isAdmin && phoneInput.trim() !== (batch.laundryPhone ?? '') && hasValidPhone && (
              <label className="mt-2.5 flex items-center gap-2 text-xs text-[#14346B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveToLaundry}
                  onChange={(e) => setSaveToLaundry(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#1B4D9E]"
                />
                <span>{str.waSavePhoneCheck}</span>
              </label>
            )}
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-300 px-3.5 py-2.5 text-xs font-medium text-[#C9332B]">
              {error}
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-bold text-[#1B4D9E]">{str.waPreviewLabel}</span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1B4D9E] hover:bg-[#EBF3FC] px-2.5 py-1 rounded-lg cursor-pointer"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copied ? str.waCopied : str.waCopy}</span>
              </button>
            </div>
            <pre
              dir="rtl"
              className="whitespace-pre-wrap text-right rounded-xl bg-[#F4F8FD] border border-[#C4D7F2] p-3.5 text-xs text-[#14346B] leading-relaxed max-h-52 overflow-y-auto font-sans"
            >
              {message}
            </pre>
          </div>
        </div>

        <div className="p-4 border-t border-[#C4D7F2] flex flex-col sm:flex-row gap-2.5 pb-safe">
          {hasValidPhone ? (
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                void handleSaveAndPrepare().finally(() => {
                  onSent?.();
                });
              }}
              className="flex-1 min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-700 active:scale-[0.98] transition whitespace-nowrap"
            >
              <MessageCircle className="w-5 h-5" />
              <span>{saving ? str.saving : str.waOpenNow}</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={() => setError(str.waEnterPhoneBtn)}
              className="flex-1 min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-[#C4D7F2] px-5 py-3 text-sm font-bold text-[#4A6691] cursor-not-allowed whitespace-nowrap"
            >
              <MessageCircle className="w-5 h-5" />
              <span>{str.waEnterPhoneBtn}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] px-5 rounded-xl border border-[#9AB6E0] bg-white text-sm font-bold text-[#1B4D9E] hover:bg-[#EBF3FC] cursor-pointer whitespace-nowrap"
          >
            {str.close}
          </button>
        </div>
      </div>
    </div>
  );
};
