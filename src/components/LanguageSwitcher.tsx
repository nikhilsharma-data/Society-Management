import React from 'react';
import { Languages } from 'lucide-react';
import { LANGUAGE_OPTIONS } from '../i18n/translations';
import { useLanguage } from '../i18n/LanguageContext';

interface LanguageSwitcherProps {
  variant?: 'compact' | 'card' | 'sidebar';
}

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({ variant = 'compact' }) => {
  const { lang, setLang, t } = useLanguage();

  if (variant === 'card') {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#E8F1EF] text-[#0F4C45] flex items-center justify-center shrink-0">
            <Languages className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-sm font-bold text-slate-900">
              {t('languageLabel')}
            </h3>
            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
              {t('languageHelper')}
            </p>
          </div>
        </div>
        <div
          role="group"
          aria-label={t('languageLabel')}
          className="mt-3.5 grid grid-cols-3 gap-2"
        >
          {LANGUAGE_OPTIONS.map((opt) => {
            const active = lang === opt.code;
            return (
              <button
                key={opt.code}
                type="button"
                aria-pressed={active}
                onClick={() => setLang(opt.code)}
                className={`min-h-[46px] px-2.5 rounded-xl border text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#0F4C45] text-white border-[#0F4C45]'
                    : 'bg-[#F6F8F7] text-slate-800 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {opt.nativeLabel}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  if (variant === 'sidebar') {
    return (
      <div className="px-1">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 mb-1.5 px-1">
          <Languages className="w-3.5 h-3.5 text-[#0F4C45]" />
          <span>{t('languageLabel')}</span>
        </div>
        <div
          role="group"
          aria-label={t('languageLabel')}
          className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F6F8F7] border border-slate-200"
        >
          {LANGUAGE_OPTIONS.map((opt) => {
            const active = lang === opt.code;
            return (
              <button
                key={opt.code}
                type="button"
                aria-pressed={active}
                onClick={() => setLang(opt.code)}
                className={`min-h-[38px] px-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#0F4C45] text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                {opt.nativeLabel}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label={t('languageLabel')}
      className="inline-flex items-center rounded-xl border border-slate-200 bg-[#F6F8F7] p-0.5 shrink-0"
    >
      {LANGUAGE_OPTIONS.map((opt) => {
        const active = lang === opt.code;
        return (
          <button
            key={opt.code}
            type="button"
            aria-pressed={active}
            onClick={() => setLang(opt.code)}
            className={`min-h-[36px] px-2.5 rounded-[10px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              active
                ? 'bg-[#0F4C45] text-white'
                : 'text-slate-700 hover:text-slate-950'
            }`}
          >
            {opt.shortLabel}
          </button>
        );
      })}
    </div>
  );
};
