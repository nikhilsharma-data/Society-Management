import React, { useState } from 'react';
import { Check, Copy, ExternalLink, IndianRupee, Lock, X } from 'lucide-react';
import {
  DEFAULT_SOCIETY_NAME,
  formatINR,
  type BuildingConfig,
  type Flat,
  type MaintenanceBill,
  type PaymentMode,
  type SocietyExpense,
} from '../types/society';
import {
  recordAdminBillPayment,
  submitResidentBillPaymentRef,
} from '../lib/societyService';
import { useLanguage } from '../i18n/LanguageContext';
import { formatMonthLabelLocalized } from '../i18n/translations';

interface PaymentModalProps {
  bill: MaintenanceBill;
  config: BuildingConfig | null;
  allFlats: Flat[];
  allBills: MaintenanceBill[];
  allExpenses: SocietyExpense[];
  currentMonth: string;
  isAdmin: boolean;
  canApprove: boolean;
  onClose: () => void;
}

export const PaymentModal: React.FC<PaymentModalProps> = ({
  bill,
  config,
  allFlats,
  allBills,
  allExpenses,
  currentMonth,
  isAdmin,
  canApprove,
  onClose,
}) => {
  const { lang, t } = useLanguage();
  const todayStr = new Date().toISOString().slice(0, 10);
  const noc = bill.nonOccupancyCharge || 0;
  const [lateFee, setLateFee] = useState<number>(bill.lateFee);
  const totalDue = bill.baseAmount + bill.sinkingFund + noc + lateFee;
  const [amountPaid, setAmountPaid] = useState<number>(
    bill.status === 'paid' ? bill.amountPaid : totalDue
  );
  const [paymentMode, setPaymentMode] = useState<PaymentMode>(bill.paymentMode || 'UPI');
  const [paymentRef, setPaymentRef] = useState(bill.paymentRef || '');
  const [paidDate, setPaidDate] = useState(bill.paidDate || todayStr);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedUpi, setCopiedUpi] = useState(false);

  // Only Secretary / Treasurer / App Owner may verify resident-submitted UTR proofs.
  const lockedForAccountant = isAdmin && !canApprove && bill.status === 'pending_verification';
  // Residents cannot edit an already-submitted UTR or a paid bill.
  const lockedForResident =
    !isAdmin && (bill.status === 'paid' || bill.status === 'pending_verification');
  const formLocked = lockedForAccountant || lockedForResident;

  const upiId = config?.upiId || 'saimansarovar.chs@sbi';
  const payeeName = config?.buildingName || DEFAULT_SOCIETY_NAME;
  const remainingBalance = Math.max(0, totalDue - bill.amountPaid);
  const upiDeepLink = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(
    payeeName
  )}&am=${remainingBalance}&cu=INR&tn=${encodeURIComponent(
    `Maint ${bill.flatId} ${bill.billingMonth}`
  )}`;

  const handleCopyUpi = async () => {
    try {
      await navigator.clipboard.writeText(upiId);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // Clipboard fallback not needed
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formLocked) return;
    setError(null);
    setSaving(true);

    try {
      if (isAdmin) {
        await recordAdminBillPayment(
          bill,
          {
            amountPaid,
            lateFee,
            paymentMode: paymentMode || 'UPI',
            paymentRef,
            paidDate,
            status: amountPaid >= totalDue ? 'paid' : amountPaid > 0 ? 'partial' : 'unpaid',
          },
          allFlats,
          allBills,
          allExpenses,
          config,
          currentMonth
        );
      } else {
        const mode =
          paymentMode === 'Bank Transfer' || paymentMode === 'Cheque' ? paymentMode : 'UPI';
        await submitResidentBillPaymentRef(bill, mode, paymentRef);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save payment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Maintenance payment for ${bill.flatId}`}
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 max-h-[92vh] flex flex-col"
      >
        <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mt-3 sm:hidden shrink-0" />

        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              {isAdmin ? t('recordPaymentTitle') : t('payMaintenanceTitle')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              <span className="font-mono font-semibold text-slate-800">{bill.flatId}</span> ·{' '}
              {bill.ownerName} · {formatMonthLabelLocalized(bill.billingMonth, lang)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment modal"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {/* Bill Breakdown */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>{t('serviceChargesEqual')}</span>
              <span className="font-mono tabular-nums">{formatINR(bill.baseAmount)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>{t('sinkingRepairFund')}</span>
              <span className="font-mono tabular-nums">{formatINR(bill.sinkingFund)}</span>
            </div>
            {noc > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>{t('nocFullLabel')}</span>
                <span className="font-mono tabular-nums">{formatINR(noc)}</span>
              </div>
            )}
            {lateFee > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>{t('lateFeeLabel')}</span>
                <span className="font-mono tabular-nums">{formatINR(lateFee)}</span>
              </div>
            )}
            <div className="pt-2 mt-2 border-t border-slate-200 flex justify-between font-semibold text-slate-900">
              <span>{t('totalPayableLabel')}</span>
              <span className="font-mono tabular-nums">{formatINR(totalDue)}</span>
            </div>
          </div>

          {bill.status === 'pending_verification' && isAdmin && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
              <p>
                Resident submitted <strong>{bill.paymentMode}</strong> reference{' '}
                <span className="font-mono font-semibold">{bill.paymentRef}</span>.
              </p>
              {lockedForAccountant && (
                <p className="font-semibold flex items-center gap-1.5 pt-1">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('approverOnlyHint')}</span>
                </p>
              )}
            </div>
          )}

          {lockedForResident && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                {bill.status === 'pending_verification'
                  ? `${t('utrUnderVerification')} (${bill.paymentRef})`
                  : t('paidInFull')}
              </span>
            </div>
          )}

          {/* Resident UPI Payment Helper */}
          {!isAdmin && !lockedForResident && (
            <div className="p-4 rounded-xl border border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs text-slate-500">{t('officialUpiLabel')}</p>
                  <p className="text-sm font-mono font-semibold text-slate-900 truncate">{upiId}</p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyUpi}
                  className="min-h-[40px] px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  {copiedUpi ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedUpi ? t('copiedBtn') : t('copyBtn')}
                </button>
              </div>
              {config?.bankName && (
                <p className="text-xs text-slate-500 tabular-nums">
                  {config.bankName} · A/C {config.accountNumber} · IFSC {config.ifscCode}
                </p>
              )}
              <a
                href={upiDeepLink}
                className="w-full min-h-[44px] px-4 rounded-xl border border-[#0F4C45] text-[#0F4C45] text-xs font-semibold hover:bg-[#E8F1EF] transition-colors flex items-center justify-center gap-2"
              >
                <IndianRupee className="w-4 h-4" />
                <span>
                  {t('openUpiAppBtn')} {formatINR(remainingBalance)}
                </span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}

          {isAdmin && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('amountReceivedInr')}
                </label>
                <input
                  type="number"
                  required
                  disabled={formLocked}
                  min={0}
                  max={200000}
                  value={amountPaid}
                  onChange={(e) => setAmountPaid(Number(e.target.value) || 0)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono tabular-nums text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('lateFeeLabel')} (INR)
                </label>
                <input
                  type="number"
                  disabled={formLocked}
                  min={0}
                  max={50000}
                  value={lateFee}
                  onChange={(e) => {
                    const nextFee = Number(e.target.value) || 0;
                    setLateFee(nextFee);
                    if (amountPaid === totalDue) {
                      setAmountPaid(bill.baseAmount + bill.sinkingFund + noc + nextFee);
                    }
                  }}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono tabular-nums text-slate-900 disabled:bg-slate-50"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('paymentModeLabel')}
              </label>
              <select
                disabled={formLocked}
                value={paymentMode || 'UPI'}
                onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 disabled:bg-slate-50"
              >
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer</option>
                {isAdmin && <option value="Cash">Cash</option>}
                <option value="Cheque">Cheque</option>
              </select>
            </div>
            {isAdmin && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('paymentDateLabel')}
                </label>
                <input
                  type="date"
                  required
                  disabled={formLocked}
                  value={paidDate}
                  onChange={(e) => setPaidDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {isAdmin ? t('adminRefLabel') : t('residentRefLabel')}
            </label>
            <input
              type="text"
              required={!isAdmin}
              disabled={formLocked}
              maxLength={80}
              value={paymentRef}
              onChange={(e) => setPaymentRef(e.target.value)}
              placeholder={
                paymentMode === 'Cash'
                  ? 'e.g., CASH-REC-041'
                  : paymentMode === 'Cheque'
                  ? 'e.g., CHQ-441092 / SBI'
                  : 'e.g., UTR432109876543'
              }
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono text-slate-900 disabled:bg-slate-50"
            />
          </div>

          {error && <p className="text-xs text-red-700">{error}</p>}

          <div className="pt-2 flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[44px] rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {t('cancelBtn')}
            </button>
            {!formLocked && (
              <button
                type="submit"
                disabled={saving}
                className="flex-1 min-h-[44px] rounded-xl bg-[#0F4C45] text-white text-sm font-semibold hover:bg-[#0A3732] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {saving
                  ? t('savingBtn')
                  : isAdmin
                  ? t('confirmPaymentBtn')
                  : t('submitUtrBtn')}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
