import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { t, type AppLang } from '../lib/i18n';

type GuideTab = 'ios' | 'android' | 'huawei_cn';

interface PWAInstallButtonProps {
  lang?: AppLang;
  variant?: 'floating' | 'compact' | 'card' | 'inline';
  lifted?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  lang = 'ar',
  variant = 'compact',
  lifted = false,
}) => {
  const str = t(lang);
  const { isInstallable, isInstalled, devicePlatform, isInAppBrowser, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [guideTab, setGuideTab] = useState<GuideTab>('android');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (devicePlatform === 'ios') {
      setGuideTab('ios');
    } else if (devicePlatform === 'huawei_cn') {
      setGuideTab('huawei_cn');
    } else {
      setGuideTab('android');
    }
  }, [devicePlatform]);

  if (isInstalled) {
    if (variant === 'card') {
      return <div className="text-sm text-emerald-700 font-medium">{str.pwaInstalledMsg}</div>;
    }
    return null;
  }

  const handleTriggerInstall = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors on restricted contexts
    }
  };

  const renderModal = () =>
    showGuide ? (
      <div
        className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#14346B]/50 p-3.5 sm:p-4 backdrop-blur-xs"
        onClick={() => setShowGuide(false)}
      >
        <div
          className="w-full max-w-md rounded-2xl bg-white p-5 sm:p-6 shadow-xl border-2 border-[#1B4D9E] max-h-[88vh] overflow-y-auto"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-[#EBF3FC] text-[#1B4D9E] flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-[#1B4D9E]">{str.pwaGuideTitle}</h3>
            </div>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#4A6691] hover:bg-[#EBF3FC] cursor-pointer"
              aria-label={str.close}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {isInAppBrowser && (
            <div className="mb-3.5 rounded-xl bg-amber-50 border border-amber-300 p-3 text-xs text-amber-900 leading-relaxed">
              {str.pwaInAppTip}
            </div>
          )}

          {/* Device selector tabs: iPhone / Android / Huawei & Chinese Phones */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#EBF3FC] border border-[#C4D7F2] mb-4">
            <button
              type="button"
              onClick={() => setGuideTab('ios')}
              className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-bold transition cursor-pointer ${
                guideTab === 'ios'
                  ? 'bg-[#1B4D9E] text-white shadow-xs'
                  : 'text-[#4A6691] hover:text-[#1B4D9E]'
              }`}
            >
              {str.pwaTabIos}
            </button>
            <button
              type="button"
              onClick={() => setGuideTab('android')}
              className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-bold transition cursor-pointer ${
                guideTab === 'android'
                  ? 'bg-[#1B4D9E] text-white shadow-xs'
                  : 'text-[#4A6691] hover:text-[#1B4D9E]'
              }`}
            >
              {str.pwaTabAndroid}
            </button>
            <button
              type="button"
              onClick={() => setGuideTab('huawei_cn')}
              className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-bold transition cursor-pointer ${
                guideTab === 'huawei_cn'
                  ? 'bg-[#1B4D9E] text-white shadow-xs'
                  : 'text-[#4A6691] hover:text-[#1B4D9E]'
              }`}
            >
              {str.pwaTabHuawei}
            </button>
          </div>

          {guideTab === 'ios' && (
            <div className="rounded-xl bg-[#F4F8FD] border border-[#C4D7F2] p-4 space-y-2.5 text-sm text-[#14346B] leading-relaxed">
              <div className="flex items-center gap-2 font-bold text-[#1B4D9E]">
                <Share className="w-4 h-4 shrink-0" />
                <span>{str.pwaIosTitle}</span>
              </div>
              <ol className="list-decimal list-inside space-y-2 text-xs sm:text-sm">
                <li>{str.pwaIos1}</li>
                <li>{str.pwaIos2}</li>
                <li>{str.pwaIos3}</li>
              </ol>
            </div>
          )}

          {guideTab === 'android' && (
            <div className="rounded-xl bg-[#F4F8FD] border border-[#C4D7F2] p-4 space-y-2.5 text-sm text-[#14346B] leading-relaxed">
              <div className="flex items-center gap-2 font-bold text-[#1B4D9E]">
                <Download className="w-4 h-4 shrink-0" />
                <span>{str.pwaAndroidTitle}</span>
              </div>
              <ol className="list-decimal list-inside space-y-2 text-xs sm:text-sm">
                <li>{str.pwaAndroid1}</li>
                <li>{str.pwaAndroid2}</li>
                <li>{str.pwaAndroid3}</li>
              </ol>
            </div>
          )}

          {guideTab === 'huawei_cn' && (
            <div className="rounded-xl bg-[#F4F8FD] border border-[#C4D7F2] p-4 space-y-2.5 text-sm text-[#14346B] leading-relaxed">
              <div className="flex items-center gap-2 font-bold text-[#1B4D9E]">
                <Smartphone className="w-4 h-4 shrink-0" />
                <span>{str.pwaHuaweiTitle}</span>
              </div>
              <ol className="list-decimal list-inside space-y-2 text-xs sm:text-sm">
                <li>{str.pwaHuawei1}</li>
                <li>{str.pwaHuawei2}</li>
                <li>{str.pwaHuawei3}</li>
              </ol>
            </div>
          )}

          <div className="mt-4 flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={handleCopyLink}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#9AB6E0] bg-white px-4 py-2.5 text-xs font-bold text-[#1B4D9E] hover:bg-[#EBF3FC] transition cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? str.pwaLinkCopied : str.pwaCopyLink}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="flex-1 min-h-[44px] rounded-xl bg-[#1B4D9E] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#153D7E] transition cursor-pointer"
            >
              {str.ok}
            </button>
          </div>
        </div>
      </div>
    ) : null;

  if (variant === 'inline') {
    return (
      <>
        <button
          type="button"
          onClick={() => void handleTriggerInstall()}
          aria-label={str.pwaInstallBtn}
          className="no-print w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-white text-[#1B4D9E] border-[1.5px] border-[#9AB6E0] px-4 py-2.5 min-h-[44px] text-xs sm:text-sm font-bold hover:bg-[#EBF3FC] active:scale-[0.98] transition cursor-pointer whitespace-nowrap shadow-xs"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>{str.pwaInstallBtn}</span>
        </button>
        {renderModal()}
      </>
    );
  }

  if (variant === 'floating') {
    return (
      <>
        <button
          type="button"
          onClick={() => void handleTriggerInstall()}
          aria-label={str.pwaInstallBtn}
          className={`no-print fixed left-3.5 md:left-6 z-30 inline-flex items-center gap-1.5 rounded-2xl bg-[#1B4D9E] text-white border-2 border-white shadow-[0_6px_18px_rgba(27,77,158,0.32)] px-3.5 py-2.5 min-h-[44px] text-xs font-bold hover:bg-[#153D7E] active:scale-95 transition-all cursor-pointer whitespace-nowrap ${
            lifted ? 'bottom-[138px] md:bottom-6' : 'bottom-[74px] md:bottom-6'
          }`}
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>{str.pwaInstallBtn}</span>
        </button>
        {renderModal()}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void handleTriggerInstall()}
        className={
          variant === 'card'
            ? 'w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-[#1B4D9E] px-5 py-3 text-sm font-bold text-white hover:bg-[#153D7E] active:scale-[0.98] transition cursor-pointer whitespace-nowrap'
            : 'min-h-[40px] flex items-center gap-1.5 rounded-lg bg-[#1B4D9E] px-3 py-2 text-xs font-bold text-white hover:bg-[#153D7E] transition cursor-pointer whitespace-nowrap shrink-0'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{str.pwaInstallBtn}</span>
      </button>
      {renderModal()}
    </>
  );
};

export const OfflineIndicator: React.FC<{ lang?: AppLang }> = ({ lang = 'ar' }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;
  const str = t(lang);

  return (
    <div className="no-print fixed top-16 left-4 right-4 sm:left-auto sm:right-6 sm:w-auto z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg">
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>{str.offlineBanner}</span>
    </div>
  );
};
