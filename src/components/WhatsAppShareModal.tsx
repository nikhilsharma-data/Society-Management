import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, MessageCircle, X } from 'lucide-react';
import { fetchFlatPrivateContacts } from '../lib/societyService';
import { buildWhatsAppUrl } from '../lib/whatsapp';
import { LANGUAGE_OPTIONS, type AppLanguage } from '../i18n/translations';
import { useLanguage } from '../i18n/LanguageContext';

export interface WhatsAppSharePayload {
  flatId: string;
  recipientLabel: string;
  defaultMessage: string;
  title: string;
  buildMessage?: (lang: AppLanguage) => string;
}

interface WhatsAppShareModalProps {
  payload: WhatsAppSharePayload;
  isAdmin: boolean;
  onClose: () => void;
}

export const WhatsAppShareModal: React.FC<WhatsAppShareModalProps> = ({
  payload,
  isAdmin,
  onClose,
}) => {
  const { lang, t } = useLanguage();
  const [msgLang, setMsgLang] = useState<AppLanguage>(lang);
  const [phone, setPhone] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [tenantPhone, setTenantPhone] = useState('');
  const [loadingPhone, setLoadingPhone] = useState(false);
  const [message, setMessage] = useState(() =>
    payload.buildMessage ? payload.buildMessage(lang) : payload.defaultMessage
  );
  const [copied, setCopied] = useState(false);

  const handleMsgLangChange = (nextLang: AppLanguage) => {
    setMsgLang(nextLang);
    if (payload.buildMessage) {
      setMessage(payload.buildMessage(nextLang));
    }
  };

  useEffect(() => {
    let active = true;
    if (!isAdmin || !payload.flatId) return;
    setLoadingPhone(true);
    fetchFlatPrivateContacts(payload.flatId)
      .then((c) => {
        if (!active || !c) return;
        const oPhone = c.ownerPhone || '';
        const tPhone = c.tenantPhone || '';
        setOwnerPhone(oPhone);
        setTenantPhone(tPhone);
        setPhone(oPhone || tPhone);
      })
      .catch(() => {
        // Admin can still type phone manually or open WhatsApp picker
      })
      .finally(() => {
        if (active) setLoadingPhone(false);
      });
    return () => {
      active = false;
    };
  }, [isAdmin, payload.flatId]);

  const waUrl = buildWhatsAppUrl(phone, message);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={payload.title}
        className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 max-h-[92vh] flex flex-col"
      >
        <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mt-3 sm:hidden shrink-0" />

        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-slate-900 truncate">
              {payload.title}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              <span className="font-mono font-semibold text-slate-800">{payload.flatId}</span> ·{' '}
              {payload.recipientLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close WhatsApp share modal"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="wa-phone-input"
                className="block text-xs font-medium text-slate-700"
              >
                {t('waPhoneLabel')}
              </label>
            </div>
            <input
              id="wa-phone-input"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={loadingPhone ? '...' : '+91 98XXXXXXXX'}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono text-slate-900"
            />
            {(ownerPhone || tenantPhone) && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {ownerPhone && (
                  <button
                    type="button"
                    onClick={() => setPhone(ownerPhone)}
                    className={`min-h-[36px] px-3 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                      phone === ownerPhone
                        ? 'border-[#0F4C45] bg-[#E8F1EF] text-[#0F4C45]'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {t('ownerLabel')}: <span className="font-mono">{ownerPhone}</span>
                  </button>
                )}
                {tenantPhone && (
                  <button
                    type="button"
                    onClick={() => setPhone(tenantPhone)}
                    className={`min-h-[36px] px-3 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                      phone === tenantPhone
                        ? 'border-[#0F4C45] bg-[#E8F1EF] text-[#0F4C45]'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {t('tenantLabel')}: <span className="font-mono">{tenantPhone}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {payload.buildMessage && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700">{t('waMsgLangLabel')}</span>
              <div
                role="group"
                aria-label={t('waMsgLangLabel')}
                className="inline-flex items-center rounded-xl border border-slate-200 bg-[#F6F8F7] p-0.5"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <button
                    key={opt.code}
                    type="button"
                    aria-pressed={msgLang === opt.code}
                    onClick={() => handleMsgLangChange(opt.code)}
                    className={`min-h-[36px] px-3 rounded-[10px] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      msgLang === opt.code
                        ? 'bg-[#0F4C45] text-white'
                        : 'text-slate-700 hover:text-slate-950'
                    }`}
                  >
                    {opt.nativeLabel}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="wa-message-input"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              {t('waMsgPreviewLabel')}
            </label>
            <textarea
              id="wa-message-input"
              rows={9}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full p-3.5 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-900 leading-relaxed font-sans"
            />
          </div>

          <div className="pt-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[46px] px-4 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              {copied ? (
                <Check className="w-4 h-4 text-emerald-700" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
              <span>{copied ? t('msgCopiedBtn') : t('copyTextBtn')}</span>
            </button>

            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 min-h-[46px] px-5 rounded-xl bg-[#0F4C45] text-white text-sm font-semibold hover:bg-[#0A3732] inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4" />
              <span>{t('openWhatsAppBtn')}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
