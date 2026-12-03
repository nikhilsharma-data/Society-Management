import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useLanguage } from '../i18n/LanguageContext';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'compact' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { lang, t } = useLanguage();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      {variant === 'compact' ? (
        <button
          type="button"
          onClick={handleAction}
          className="inline-flex items-center gap-2 px-3 py-2 min-h-[40px] rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-[#0F4C45]" />
          <span>{isInstallable ? t('installAppCompact') : t('androidAppCompact')}</span>
        </button>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#E8F1EF] text-[#0F4C45] flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                {t('installCardTitle')}
              </h3>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed max-w-md">
                {t('installCardDesc')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleAction}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#0F4C45] text-white text-sm font-medium hover:bg-[#0A3732] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{isInstallable ? t('installAndroidBtn') : t('howToInstallBtn')}</span>
          </button>
        </div>
      )}

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-6 border border-slate-200">
            <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-center justify-between gap-4">
              <h3 className="font-display text-base font-bold text-slate-900">
                {isIOS
                  ? lang === 'hi'
                    ? 'iPhone / iPad पर इंस्टॉल करें'
                    : lang === 'mr'
                    ? 'iPhone / iPad वर इंस्टॉल करा'
                    : 'Install on iPhone / iPad'
                  : t('installCardTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close installation guide"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              lang === 'hi' ? (
                <ol className="mt-4 space-y-2.5 text-sm text-slate-600 list-decimal list-inside">
                  <li>अपने iPhone पर यह लिंक <strong>Safari</strong> में खोलें।</li>
                  <li>नीचे दिए गए <strong>Share</strong> बटन पर टैप करें।</li>
                  <li><strong>Add to Home Screen</strong> चुनें।</li>
                </ol>
              ) : lang === 'mr' ? (
                <ol className="mt-4 space-y-2.5 text-sm text-slate-600 list-decimal list-inside">
                  <li>तुमच्या iPhone वर ही लिंक <strong>Safari</strong> मध्ये उघडा.</li>
                  <li>खाली असलेल्या <strong>Share</strong> आयकॉनवर टॅप करा.</li>
                  <li><strong>Add to Home Screen</strong> निवडा.</li>
                </ol>
              ) : (
                <ol className="mt-4 space-y-2.5 text-sm text-slate-600 list-decimal list-inside">
                  <li>Open this app in Safari on your iPhone.</li>
                  <li>Tap the <strong>Share</strong> icon in the bottom Safari bar.</li>
                  <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                </ol>
              )
            ) : lang === 'hi' ? (
              <ol className="mt-4 space-y-2.5 text-sm text-slate-600 list-decimal list-inside">
                <li>यह लिंक अपने एंड्रॉइड फोन पर <strong>Google Chrome</strong> में खोलें।</li>
                <li>ऊपर दाईं ओर तीन डॉट (<strong>⋮</strong>) पर टैप करें।</li>
                <li><strong>Install app</strong> या <strong>Add to Home screen</strong> पर टैप करें।</li>
                <li>अब सीधे अपनी होम स्क्रीन से <strong>Sai CHS</strong> खोलें।</li>
              </ol>
            ) : lang === 'mr' ? (
              <ol className="mt-4 space-y-2.5 text-sm text-slate-600 list-decimal list-inside">
                <li>ही लिंक तुमच्या अँड्रॉइड फोनवर <strong>Google Chrome</strong> मध्ये उघडा.</li>
                <li>वरच्या उजव्या कोपऱ्यातील तीन डॉट (<strong>⋮</strong>) वर टॅप करा.</li>
                <li><strong>Install app</strong> किंवा <strong>Add to Home screen</strong> वर टॅप करा.</li>
                <li>आता थेट होम स्क्रीनवरून <strong>Sai CHS</strong> उघडा.</li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 text-sm text-slate-600 list-decimal list-inside">
                <li>Open this link in <strong>Google Chrome</strong> on your Android phone.</li>
                <li>Tap the three-dot menu (<strong>⋮</strong>) at the top-right corner.</li>
                <li>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                <li>Launch <strong>Sai CHS</strong> directly from your Android app drawer.</li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full min-h-[44px] rounded-xl bg-[#0F4C45] text-white text-sm font-medium hover:bg-[#0A3732] transition-colors cursor-pointer"
            >
              {t('gotItBtn')}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
