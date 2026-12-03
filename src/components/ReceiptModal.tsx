import React from 'react';
import { Building2, MessageCircle, Printer, X } from 'lucide-react';
import {
  DEFAULT_SOCIETY_NAME,
  formatINR,
  getDisplaySocietyAddress,
  type BuildingConfig,
  type MaintenanceBill,
} from '../types/society';
import { useLanguage } from '../i18n/LanguageContext';
import { formatMonthLabelLocalized } from '../i18n/translations';

interface ReceiptModalProps {
  bill: MaintenanceBill;
  config: BuildingConfig | null;
  onShareWhatsApp: (bill: MaintenanceBill) => void;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  bill,
  config,
  onShareWhatsApp,
  onClose,
}) => {
  const { lang, t } = useLanguage();
  const noc = bill.nonOccupancyCharge || 0;
  const societyHeading =
    lang === 'en' ? config?.buildingName || DEFAULT_SOCIETY_NAME : t('societyName');

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Maintenance receipt ${bill.receiptNo}`}
        className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-slate-900 truncate">
            {t('digitalReceiptTitle')}
          </h2>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onShareWhatsApp(bill)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <MessageCircle className="w-4 h-4 text-emerald-700" />
              <span>WhatsApp</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-[#0F4C45] text-white text-xs font-medium hover:bg-[#0A3732] whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>{t('printPdfBtn')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div id="printable-receipt" className="p-6 space-y-5">
          <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#0F4C45] text-white flex items-center justify-center shrink-0">
                <Building2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  {societyHeading}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {getDisplaySocietyAddress(config?.address)}
                </p>
                {config?.registrationNo && (
                  <p className="text-xs text-slate-500 font-mono mt-0.5">
                    Reg. {config.registrationNo}
                  </p>
                )}
              </div>
            </div>
            <div className="text-right shrink-0">
              <p className="text-xs text-slate-500">{t('receiptNoLabel')}</p>
              <p className="text-xs font-mono font-semibold text-slate-900 mt-0.5">
                {bill.receiptNo || 'DRAFT'}
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-y-3 gap-x-4 text-sm">
            <div>
              <dt className="text-xs text-slate-500">{t('flatNumberLabel')}</dt>
              <dd className="font-mono font-bold text-slate-900 mt-0.5">{bill.flatId}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{t('billingMonthLabel')}</dt>
              <dd className="font-medium text-slate-900 mt-0.5">
                {formatMonthLabelLocalized(bill.billingMonth, lang)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{t('flatOwnerLabel')}</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{bill.ownerName}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{t('paymentDateLabel')}</dt>
              <dd className="font-mono text-slate-900 mt-0.5">{bill.paidDate || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{t('modeLabel')}</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{bill.paymentMode || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{t('utrRefLabel')}</dt>
              <dd className="font-mono text-xs text-slate-900 mt-0.5 break-all">
                {bill.paymentRef || '—'}
              </dd>
            </div>
          </dl>

          <div className="border-t border-b border-slate-200 py-4 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">{t('serviceChargesEqual')}</span>
              <span className="font-mono tabular-nums text-slate-900">
                {formatINR(bill.baseAmount)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">{t('sinkingRepairFund')}</span>
              <span className="font-mono tabular-nums text-slate-900">
                {formatINR(bill.sinkingFund)}
              </span>
            </div>
            {noc > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-600">{t('nocFullLabel')}</span>
                <span className="font-mono tabular-nums text-slate-900">{formatINR(noc)}</span>
              </div>
            )}
            {bill.lateFee > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-600">{t('lateFeeLabel')}</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {formatINR(bill.lateFee)}
                </span>
              </div>
            )}
            <div className="pt-2 mt-2 border-t border-slate-100 flex justify-between font-bold text-slate-900">
              <span>{t('amountReceivedLabel')}</span>
              <span className="font-mono tabular-nums text-emerald-700">
                {formatINR(bill.amountPaid)}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 gap-2">
            <span>
              {t('statusLabel')}:{' '}
              {bill.status === 'paid' ? t('paidInFull') : t('partialPaymentLabel')}
            </span>
            <span>
              {t('authorizedBy')} {config?.secretaryName || t('managingCommittee')}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
