import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { t, type AppLang } from '../lib/i18n';

interface ConfirmDialogProps {
  lang?: AppLang;
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  lang = 'ar',
  open,
  title,
  description,
  confirmLabel,
  loading = false,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;
  const str = t(lang);

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#14346B]/45 p-4 backdrop-blur-xs">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl border-[1.5px] border-[#1B4D9E]">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-red-50 text-[#C9332B] flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#14346B]">{title}</h3>
            <p className="mt-1.5 text-sm text-[#4A6691] leading-relaxed">{description}</p>
          </div>
        </div>
        <div className="mt-6 flex items-center gap-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className="flex-1 min-h-[44px] rounded-xl bg-[#C9332B] px-4 py-2.5 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50 transition cursor-pointer whitespace-nowrap"
          >
            {loading ? str.processing : (confirmLabel ?? str.yesDelete)}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="flex-1 min-h-[44px] rounded-xl border border-[#9AB6E0] bg-white px-4 py-2.5 text-sm font-bold text-[#1B4D9E] hover:bg-[#EBF3FC] transition cursor-pointer whitespace-nowrap"
          >
            {str.cancel}
          </button>
        </div>
      </div>
    </div>
  );
};
