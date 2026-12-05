import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  IndianRupee,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  DEFAULT_SOCIETY_NAME,
  formatINR,
  type ActivePaymentMode,
  type BuildingConfig,
  type Flat,
  type JournalEntry,
  type MaintenanceBill,
  type PaymentMode,
  type PaymentReceipt,
  type SocietyExpense,
  type SocietyPayment,
  type StaffRole,
} from '../types/society';
import {
  rejectLegacyBillUtr,
  submitPaymentTransaction,
  verifyAndClearPaymentTransaction,
} from '../lib/societyService';
import { useLanguage } from '../i18n/LanguageContext';
import { formatMonthLabelLocalized } from '../i18n/translations';

interface PaymentModalProps {
  bill: MaintenanceBill;
  config: BuildingConfig | null;
  allFlats: Flat[];
  allBills: MaintenanceBill[];
  allExpenses: SocietyExpense[];
  allPayments?: SocietyPayment[];
  allReceipts?: PaymentReceipt[];
  allJournals?: JournalEntry[];
  currentMonth: string;
  isAdmin: boolean;
  canApprove: boolean;
  staffRole?: StaffRole | null;
  userUid?: string;
  userName?: string;
  committeeUids?: string[];
  onClose: () => void;
}

export const PaymentModal: React.FC<PaymentModalProps> = ({
  bill,
  config,
  allFlats,
  allBills,
  allExpenses,
  allPayments = [],
  allReceipts = [],
  allJournals = [],
  currentMonth,
  isAdmin,
  canApprove,
  staffRole = null,
  userUid = '',
  userName = 'Member',
  committeeUids = [],
  onClose,
}) => {
  const { lang, t } = useLanguage();
  const todayStr = new Date().toISOString().slice(0, 10);
  const noc = bill.nonOccupancyCharge || 0;
  const otherCharges = bill.otherCharges || 0;
  const [lateFee, setLateFee] = useState<number>(bill.lateFee);
  const totalDue = bill.baseAmount + bill.sinkingFund + noc + otherCharges + lateFee;
  const remainingBalance = Math.max(0, totalDue - bill.amountPaid);

  const [amountInput, setAmountInput] = useState<number>(
    remainingBalance > 0 ? remainingBalance : totalDue
  );
  const [paymentMode, setPaymentMode] = useState<PaymentMode>(bill.paymentMode || 'UPI');
  const [paymentRef, setPaymentRef] = useState(bill.paymentRef || '');
  const [chequeNumber, setChequeNumber] = useState('');
  const [chequeDate, setChequeDate] = useState(todayStr);
  const [chequeBank, setChequeBank] = useState('');
  const [paidDate, setPaidDate] = useState(bill.paidDate || todayStr);
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedUpi, setCopiedUpi] = useState(false);

  const targetFlat =
    allFlats.find((f) => f.flatNumber === bill.flatId) ||
    ({
      flatNumber: bill.flatId,
      wing: bill.flatId.startsWith('A2') ? 'A2' : 'A1',
      floor: 1,
      bhkType: '2 BHK',
      areaSqFt: 880,
      occupancyStatus: bill.occupancyStatus,
      ownerName: bill.ownerName,
      tenantName: '',
      parkingSlot: '',
      vehicleNumbers: [],
      monthlyMaintenance: bill.baseAmount,
      residentUid: bill.residentUid,
      residentUids: bill.residentUids || (bill.residentUid ? [bill.residentUid] : []),
      committeeUids: bill.committeeUids,
    } as unknown as Flat);

  const matchingPendingPayment =
    allPayments.find(
      (p) =>
        p.flatId === bill.flatId &&
        (p.verificationStatus === 'submitted_unverified' ||
          p.verificationStatus === 'pending_clearance') &&
        (p.allocations.some((a) => a.billId === bill.billId) ||
          (bill.paymentRef && p.paymentRef.toLowerCase() === bill.paymentRef.toLowerCase()))
    ) || null;

  const isLegacyPendingUtr = bill.status === 'pending_verification';
  const isUnledgeredLegacyUtr = isLegacyPendingUtr && !matchingPendingPayment;
  const isSelfFlatUtr = Boolean(
    isLegacyPendingUtr &&
      userUid &&
      (bill.residentUid === userUid ||
        (bill.residentUids || []).includes(userUid) ||
        matchingPendingPayment?.createdByUid === userUid ||
        matchingPendingPayment?.payerUid === userUid)
  );
  const lockedForAccountant = isAdmin && !canApprove && isLegacyPendingUtr;
  const lockedForSelfApproval = isAdmin && isSelfFlatUtr;
  const lockedForResident = !isAdmin && (bill.status === 'paid' || isLegacyPendingUtr);
  const formLocked =
    lockedForAccountant ||
    lockedForSelfApproval ||
    lockedForResident ||
    (isAdmin && isUnledgeredLegacyUtr);

  const upiId = (config?.upiId || '').trim();
  const payeeName = config?.upiPayeeName || config?.buildingName || DEFAULT_SOCIETY_NAME;
  const upiDeepLink = upiId
    ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(
        payeeName
      )}&am=${amountInput > 0 ? amountInput : remainingBalance}&cu=INR&tn=${encodeURIComponent(
        `Maint ${bill.flatId} ${bill.billingMonth}`
      )}`
    : '';

  const handleCopyUpi = async () => {
    if (!upiId) return;
    try {
      await navigator.clipboard.writeText(upiId);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // Clipboard fallback not needed
    }
  };

  const handleRejectLegacyUtr = async () => {
    if (!canApprove || isSelfFlatUtr) return;
    if (rejectReason.trim().length < 3) {
      setError('Please enter a reason (min 3 characters) to reject this UTR claim.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await rejectLegacyBillUtr(
        bill,
        rejectReason,
        { uid: userUid, name: userName, role: staffRole },
        committeeUids.length > 0 ? committeeUids : bill.committeeUids
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reject UTR claim.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formLocked) return;
    setError(null);
    setSaving(true);

    try {
      const effectiveMode: ActivePaymentMode =
        paymentMode === 'Bank Transfer' ||
        paymentMode === 'Cash' ||
        paymentMode === 'Cheque'
          ? paymentMode
          : 'UPI';

      if (isAdmin && isLegacyPendingUtr) {
        if (!matchingPendingPayment) {
          setError(
            'This legacy UTR claim has no linked Payment Ledger entry. Please reject the legacy UTR below and log the verified payment via the Payment Ledger so an official receipt and journal entry are generated.'
          );
          return;
        }
        await verifyAndClearPaymentTransaction({
          payment: matchingPendingPayment,
          actor: { uid: userUid, name: userName, role: staffRole },
          allFlats,
          allBills,
          allPayments,
          allReceipts,
          allExpenses,
          allJournals,
          config,
          currentMonth,
        });
      } else {
        // Submit an independent Payment Transaction into /payments (supports partial, multi-bill, advance, cheque)
        // Requires independent committee verification before affecting Cleared Bank/Cash!
        const candidateBills = allBills.filter((b) => b.flatId === bill.flatId);
        // Ensure clicked bill is prioritized if it's unpaid/partial
        const orderedCandidates = [
          bill,
          ...candidateBills.filter((b) => b.billId !== bill.billId),
        ];

        await submitPaymentTransaction({
          flat: targetFlat,
          amount: amountInput,
          paymentMode: isAdmin
            ? effectiveMode
            : effectiveMode === 'Cash'
            ? 'UPI'
            : effectiveMode,
          paymentRef: effectiveMode === 'Cheque' ? chequeNumber || paymentRef : paymentRef,
          chequeNumber: effectiveMode === 'Cheque' ? chequeNumber : '',
          chequeDate: effectiveMode === 'Cheque' ? chequeDate : '',
          chequeBank: effectiveMode === 'Cheque' ? chequeBank : '',
          submittedDate: paidDate,
          actorUid: userUid,
          actorName: userName,
          actorRole: isAdmin ? staffRole || 'committee' : 'resident',
          payerUid: isAdmin ? bill.residentUid || '' : userUid,
          candidateBills: orderedCandidates,
          existingPayments: allPayments,
          existingBills: allBills,
          committeeUids: committeeUids.length > 0 ? committeeUids : bill.committeeUids,
        });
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
              {isAdmin
                ? isLegacyPendingUtr
                  ? t('verifyBtn')
                  : t('recordPaymentTitle')
                : t('payMaintenanceTitle')}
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
            {otherCharges > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Other Approved Charges</span>
                <span className="font-mono tabular-nums">{formatINR(otherCharges)}</span>
              </div>
            )}
            {lateFee > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>{t('lateFeeLabel')}</span>
                <span className="font-mono tabular-nums">{formatINR(lateFee)}</span>
              </div>
            )}
            {bill.amountPaid > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Already Verified & Paid</span>
                <span className="font-mono tabular-nums">− {formatINR(bill.amountPaid)}</span>
              </div>
            )}
            <div className="pt-2 mt-2 border-t border-slate-200 flex justify-between font-semibold text-slate-900">
              <span>{t('totalPayableLabel')}</span>
              <span className="font-mono tabular-nums">{formatINR(remainingBalance)}</span>
            </div>
          </div>

          {!isLegacyPendingUtr && (
            <div className="p-3 rounded-xl bg-[#E8F1EF]/70 border border-[#0F4C45]/20 text-[11px] text-[#0F4C45] flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Payments are logged as independent ledger claims (supports partial, multi-bill, or
                advance credits) and only update cleared Bank/Cash after independent verification
                (Maker ≠ Checker).
              </span>
            </div>
          )}

          {isLegacyPendingUtr && isAdmin && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
              <p>
                Resident submitted <strong>{bill.paymentMode}</strong> reference{' '}
                <span className="font-mono font-semibold">{bill.paymentRef}</span>.
              </p>
              {lockedForAccountant && (
                <p className="font-semibold flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('approverOnlyHint')}</span>
                </p>
              )}
              {lockedForSelfApproval && (
                <p className="font-semibold text-red-800 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Maker ≠ Checker Policy: Another Secretary, Treasurer, or App Owner must verify
                    your own flat&apos;s payment.
                  </span>
                </p>
              )}
              {isUnledgeredLegacyUtr && !lockedForAccountant && !lockedForSelfApproval && (
                <p className="font-semibold text-amber-900 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Legacy UTR without a Payment Ledger entry: reject this legacy claim below and
                    re-log via the Payment Ledger to issue a sequential receipt and journal entry.
                  </span>
                </p>
              )}
              {canApprove && !lockedForSelfApproval && (
                <div className="pt-1">
                  {!showRejectBox ? (
                    <button
                      type="button"
                      onClick={() => setShowRejectBox(true)}
                      className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                    >
                      Reject Invalid / Unmatched UTR Claim
                    </button>
                  ) : (
                    <div className="space-y-2 pt-1 border-t border-amber-200">
                      <input
                        type="text"
                        maxLength={240}
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Reason (e.g., UTR not found in society bank statement)"
                        className="w-full min-h-[38px] px-3 rounded-lg border border-amber-300 bg-white text-xs text-slate-900"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={handleRejectLegacyUtr}
                          className="min-h-[36px] px-3 rounded-lg bg-red-700 text-white text-xs font-semibold hover:bg-red-800 disabled:opacity-60 cursor-pointer"
                        >
                          Confirm Reject UTR
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowRejectBox(false)}
                          className="min-h-[36px] px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-600 cursor-pointer"
                        >
                          {t('cancelBtn')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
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

          {/* Resident UPI Payment Helper (Private Bank Account/IFSC NEVER leaked unless explicitly opted in) */}
          {!isAdmin && !lockedForResident && (
            <div className="p-4 rounded-xl border border-slate-200 space-y-3">
              {upiId ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500">{t('officialUpiLabel')}</p>
                      <p className="text-sm font-mono font-semibold text-slate-900 truncate">
                        {upiId}
                      </p>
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
                  {config?.publicPaymentInstructions && (
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {config.publicPaymentInstructions}
                    </p>
                  )}
                  <a
                    href={upiDeepLink}
                    className="w-full min-h-[44px] px-4 rounded-xl border border-[#0F4C45] text-[#0F4C45] text-xs font-semibold hover:bg-[#E8F1EF] transition-colors flex items-center justify-center gap-2"
                  >
                    <IndianRupee className="w-4 h-4" />
                    <span>
                      {t('openUpiAppBtn')}{' '}
                      {formatINR(amountInput > 0 ? amountInput : remainingBalance)}
                    </span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </>
              ) : (
                <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Society UPI ID has not been configured yet by the Managing Committee. Please
                    confirm payment instructions with the Secretary or Treasurer before transferring
                    funds.
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Payment Amount (supports partial payments & advance credits!) */}
          <div className="grid grid-cols-2 gap-3">
            <div className={isAdmin && isLegacyPendingUtr ? '' : 'col-span-2'}>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('amountReceivedInr')} (Partial / Advance Supported)
              </label>
              <input
                type="number"
                required
                disabled={formLocked}
                min={1}
                max={2000000}
                value={amountInput}
                onChange={(e) => setAmountInput(Number(e.target.value) || 0)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono tabular-nums text-slate-900 disabled:bg-slate-50"
              />
            </div>
            {isAdmin && isLegacyPendingUtr && (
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
                  onChange={(e) => setLateFee(Number(e.target.value) || 0)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono tabular-nums text-slate-900 disabled:bg-slate-50"
                />
              </div>
            )}
          </div>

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
          </div>

          {paymentMode === 'Cheque' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Cheque Number
                </label>
                <input
                  type="text"
                  required
                  disabled={formLocked}
                  maxLength={40}
                  value={chequeNumber}
                  onChange={(e) => setChequeNumber(e.target.value)}
                  placeholder="e.g., 441092"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white text-sm font-mono text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Cheque Date
                </label>
                <input
                  type="date"
                  required
                  disabled={formLocked}
                  value={chequeDate}
                  onChange={(e) => setChequeDate(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Drawee Bank Name
                </label>
                <input
                  type="text"
                  required
                  disabled={formLocked}
                  maxLength={80}
                  value={chequeBank}
                  onChange={(e) => setChequeBank(e.target.value)}
                  placeholder="e.g., State Bank of India, Bhiwandi"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900"
                />
              </div>
              <p className="sm:col-span-2 text-[11px] text-amber-800">
                Cheques enter &ldquo;Pending Clearance&rdquo; and do not increase Cleared Bank Balance
                until cleared by an independent approver.
              </p>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {isAdmin ? t('adminRefLabel') : t('residentRefLabel')}
              </label>
              <input
                type="text"
                required={!isAdmin || paymentMode === 'UPI' || paymentMode === 'Bank Transfer'}
                disabled={formLocked}
                maxLength={80}
                value={paymentRef}
                onChange={(e) => setPaymentRef(e.target.value)}
                placeholder={
                  paymentMode === 'Cash'
                    ? 'e.g., CASH-VOUCH-041'
                    : 'e.g., UTR432109876543'
                }
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono text-slate-900 disabled:bg-slate-50"
              />
            </div>
          )}

          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
              {error}
            </p>
          )}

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
                  : isAdmin && isLegacyPendingUtr
                  ? t('confirmPaymentBtn')
                  : isAdmin
                  ? 'Log Payment for Verification'
                  : t('submitUtrBtn')}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
