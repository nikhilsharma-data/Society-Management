import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarPlus,
  Check,
  CheckCircle2,
  Download,
  Landmark,
  Lock,
  MessageCircle,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Wallet,
  X,
} from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  computeFlatArrears,
  computeFundBalances,
  formatINR,
  getEffectiveExpenseStatus,
  type BillStatus,
  type BuildingConfig,
  type ChargeHead,
  type ChargeSchedule,
  type ExpenseCategory,
  type ExpensePaymentMode,
  type Flat,
  type FlatArrearsSummary,
  type JournalEntry,
  type MaintenanceBill,
  type PaymentReceipt,
  type SocietyExpense,
  type SocietyPayment,
  type StaffRole,
} from '../types/society';
import {
  approveChargeSchedule,
  bounceOrReversePaymentTransaction,
  createChargeSchedule,
  createSocietyExpense,
  exportBillsCsv,
  exportDefaultersCsv,
  exportExpensesCsv,
  generateMonthlyBillsForBuilding,
  markSocietyExpensePaid,
  rejectPaymentTransaction,
  reverseSocietyExpense,
  reviewSocietyExpense,
  submitDraftExpense,
  verifyAndClearPaymentTransaction,
} from '../lib/societyService';
import { useLanguage } from '../i18n/LanguageContext';
import {
  formatMonthLabelLocalized,
  getExpenseCategoryLabel,
  getOccupancyLabel,
} from '../i18n/translations';

type AccountsTab = 'bills' | 'arrears' | 'expenses';

interface BillingViewProps {
  isAdmin: boolean;
  canApprove: boolean;
  staffRole?: StaffRole | null;
  config: BuildingConfig | null;
  flats: Flat[];
  bills: MaintenanceBill[];
  expenses: SocietyExpense[];
  payments?: SocietyPayment[];
  receipts?: PaymentReceipt[];
  journalEntries?: JournalEntry[];
  chargeSchedules?: ChargeSchedule[];
  currentMonth: string;
  userUid: string;
  userName: string;
  committeeUids: string[];
  initialSubTab?: AccountsTab;
  onOpenPayment: (bill: MaintenanceBill) => void;
  onOpenReceipt: (bill: MaintenanceBill) => void;
  onOpenReceiptRecord?: (receipt: PaymentReceipt) => void;
  onWhatsAppBillReminder: (bill: MaintenanceBill) => void;
  onWhatsAppArrearsReminder: (item: FlatArrearsSummary) => void;
  onWhatsAppReceipt: (bill: MaintenanceBill) => void;
}

export const BillingView: React.FC<BillingViewProps> = ({
  isAdmin,
  canApprove,
  staffRole = null,
  config,
  flats,
  bills,
  expenses,
  payments = [],
  receipts = [],
  journalEntries = [],
  chargeSchedules = [],
  currentMonth,
  userUid,
  userName,
  committeeUids,
  initialSubTab = 'bills',
  onOpenPayment,
  onOpenReceipt,
  onOpenReceiptRecord,
  onWhatsAppBillReminder,
  onWhatsAppArrearsReminder,
  onWhatsAppReceipt,
}) => {
  const { lang, t } = useLanguage();
  const [activeTab, setActiveTab] = useState<AccountsTab>(isAdmin ? initialSubTab : 'bills');

  // --- Monthly Bills State ---
  const availableMonths = useMemo(() => {
    const set = new Set<string>([currentMonth]);
    bills.forEach((b) => set.add(b.billingMonth));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [bills, currentMonth]);

  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [statusFilter, setStatusFilter] = useState<'all' | BillStatus>('all');
  const [search, setSearch] = useState('');
  const [showGenerateModal, setShowGenerateModal] = useState(false);

  // Payment Verification Queue state
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);
  const [paymentActionReasons, setPaymentActionReasons] = useState<Record<string, string>>({});
  const [paymentActionError, setPaymentActionError] = useState<string | null>(null);

  // Generate Monthly Bills Modal State (Multi-Head Schedule OR Standard Equal Charges + Rented-only NOC)
  const [genMonth, setGenMonth] = useState(currentMonth);
  const [genDueDate, setGenDueDate] = useState(`${currentMonth}-10`);
  const [genEqualCharge, setGenEqualCharge] = useState(config?.defaultMaintenanceAmount ?? 2200);
  const [genSinkingFund, setGenSinkingFund] = useState(config?.sinkingFundAmount ?? 500);
  const [genApplyNoc, setGenApplyNoc] = useState(config?.applyNonOccupancyCharge ?? false);
  const [genNocPct, setGenNocPct] = useState(config?.nonOccupancyPercent ?? 10);
  const [selectedScheduleId, setSelectedScheduleId] = useState<string>('');
  const [showNewScheduleForm, setShowNewScheduleForm] = useState(false);
  const [schedTitle, setSchedTitle] = useState('FY 2026-27 Society Charge Schedule');
  const [schedResNo, setSchedResNo] = useState('AGM-2026/01');
  const [schedWater, setSchedWater] = useState(0);
  const [schedLift, setSchedLift] = useState(0);
  const [schedPropertyTax, setSchedPropertyTax] = useState(0);
  const [schedRepairFund, setSchedRepairFund] = useState(config?.repairFundAmount ?? 0);
  const [schedBusy, setSchedBusy] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [genResultMsg, setGenResultMsg] = useState<string | null>(null);

  // --- Arrears & Defaulters State ---
  const [minPendingMonths, setMinPendingMonths] = useState<1 | 2 | 3>(1);
  const [arrearsSearch, setArrearsSearch] = useState('');

  // --- Expenses & Ledger State ---
  const [expenseMonthFilter, setExpenseMonthFilter] = useState<string>('all');
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState<'all' | ExpenseCategory>('all');
  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [expDate, setExpDate] = useState(new Date().toISOString().slice(0, 10));
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('Security & Watchman');
  const [expTitle, setExpTitle] = useState('');
  const [expVendor, setExpVendor] = useState('');
  const [expAmount, setExpAmount] = useState<number>(0);
  const [expMode, setExpMode] = useState<ExpensePaymentMode>('Bank');
  const [expVoucher, setExpVoucher] = useState('');
  const [expNotes, setExpNotes] = useState('');
  const [expInitialStatus, setExpInitialStatus] = useState<'submitted' | 'draft'>('submitted');
  const [savingExpense, setSavingExpense] = useState(false);
  const [busyExpenseId, setBusyExpenseId] = useState<string | null>(null);
  const [expenseReasonInputs, setExpenseReasonInputs] = useState<Record<string, string>>({});
  const [expenseError, setExpenseError] = useState<string | null>(null);
  const [showGeneralLedger, setShowGeneralLedger] = useState(false);

  const actor = useMemo(
    () => ({ uid: userUid, name: userName, role: staffRole }),
    [userUid, userName, staffRole]
  );

  // --- Derived Monthly Bills ---
  const monthBills = useMemo(() => {
    return bills
      .filter((b) => b.billingMonth === selectedMonth)
      .sort((a, b) => a.flatId.localeCompare(b.flatId));
  }, [bills, selectedMonth]);

  const billStats = useMemo(() => {
    let billed = 0;
    let collected = 0;
    let paid = 0;
    let unpaid = 0;
    let verify = 0;
    let partial = 0;
    monthBills.forEach((b) => {
      billed += b.totalAmount;
      collected += b.amountPaid;
      if (b.status === 'paid') paid++;
      else if (b.status === 'pending_verification') verify++;
      else if (b.status === 'partial') partial++;
      else unpaid++;
    });
    return { billed, collected, paid, unpaid, verify, partial };
  }, [monthBills]);

  const filteredBills = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthBills.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        b.flatId.toLowerCase().includes(q) ||
        b.ownerName.toLowerCase().includes(q) ||
        b.paymentRef.toLowerCase().includes(q) ||
        b.receiptNo.toLowerCase().includes(q)
      );
    });
  }, [monthBills, statusFilter, search]);

  const pendingPaymentsQueue = useMemo(
    () =>
      payments
        .filter(
          (p) =>
            p.verificationStatus === 'submitted_unverified' ||
            p.verificationStatus === 'pending_clearance'
        )
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)),
    [payments]
  );

  const recentVerifiedPayments = useMemo(
    () =>
      payments
        .filter((p) => p.verificationStatus === 'verified_cleared')
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0))
        .slice(0, 12),
    [payments]
  );

  const approvedSchedules = useMemo(
    () => chargeSchedules.filter((s) => s.status === 'approved'),
    [chargeSchedules]
  );
  const draftSchedules = useMemo(
    () => chargeSchedules.filter((s) => s.status === 'draft'),
    [chargeSchedules]
  );

  // --- Derived Arrears ---
  const allArrears = useMemo(() => computeFlatArrears(bills), [bills]);
  const totalSocietyArrears = useMemo(
    () => allArrears.reduce((sum, a) => sum + a.totalArrears, 0),
    [allArrears]
  );
  const filteredArrears = useMemo(() => {
    const q = arrearsSearch.trim().toLowerCase();
    return allArrears.filter((a) => {
      if (a.unpaidMonthsCount < minPendingMonths) return false;
      if (!q) return true;
      return a.flatId.toLowerCase().includes(q) || a.ownerName.toLowerCase().includes(q);
    });
  }, [allArrears, minPendingMonths, arrearsSearch]);

  // --- Derived Expenses & Fund Balances ---
  const fundBalances = useMemo(
    () => computeFundBalances(config, bills, expenses, payments, journalEntries),
    [config, bills, expenses, payments, journalEntries]
  );

  const expenseMonths = useMemo(() => {
    const set = new Set<string>([currentMonth]);
    expenses.forEach((e) => set.add(e.billingMonth));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [expenses, currentMonth]);

  const filteredExpenses = useMemo(() => {
    return expenses
      .filter((e) => {
        if (expenseMonthFilter !== 'all' && e.billingMonth !== expenseMonthFilter) return false;
        if (expenseCategoryFilter !== 'all' && e.category !== expenseCategoryFilter) return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [expenses, expenseMonthFilter, expenseCategoryFilter]);

  const filteredPaidExpensesTotal = useMemo(
    () =>
      filteredExpenses
        .filter((e) => getEffectiveExpenseStatus(e) === 'paid')
        .reduce((sum, e) => sum + e.amount, 0),
    [filteredExpenses]
  );

  const sortedJournals = useMemo(
    () =>
      [...journalEntries].sort(
        (a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
      ),
    [journalEntries]
  );

  // --- Handlers: Payments Queue ---
  const handleVerifyPayment = async (p: SocietyPayment) => {
    setPaymentActionError(null);
    setBusyPaymentId(p.paymentId);
    try {
      await verifyAndClearPaymentTransaction({
        payment: p,
        actor,
        allFlats: flats,
        allBills: bills,
        allPayments: payments,
        allReceipts: receipts,
        allExpenses: expenses,
        allJournals: journalEntries,
        config,
        currentMonth,
      });
    } catch (err) {
      setPaymentActionError(err instanceof Error ? err.message : 'Unable to verify payment.');
    } finally {
      setBusyPaymentId(null);
    }
  };

  const handleRejectPayment = async (p: SocietyPayment) => {
    setPaymentActionError(null);
    const reason = (paymentActionReasons[p.paymentId] || '').trim();
    if (reason.length < 3) {
      setPaymentActionError('Enter a rejection reason (min 3 characters) before rejecting.');
      return;
    }
    setBusyPaymentId(p.paymentId);
    try {
      await rejectPaymentTransaction({ payment: p, reason, actor, allBills: bills });
      setPaymentActionReasons((prev) => {
        const next = { ...prev };
        delete next[p.paymentId];
        return next;
      });
    } catch (err) {
      setPaymentActionError(err instanceof Error ? err.message : 'Unable to reject payment.');
    } finally {
      setBusyPaymentId(null);
    }
  };

  const handleBounceOrReversePayment = async (p: SocietyPayment) => {
    setPaymentActionError(null);
    const reason = (paymentActionReasons[p.paymentId] || '').trim();
    if (reason.length < 3) {
      setPaymentActionError('Enter a bounce or reversal reason (min 3 characters).');
      return;
    }
    setBusyPaymentId(p.paymentId);
    try {
      await bounceOrReversePaymentTransaction({
        payment: p,
        reason,
        actor,
        allFlats: flats,
        allBills: bills,
        allPayments: payments,
        allExpenses: expenses,
        allJournals: journalEntries,
        config,
        currentMonth,
      });
      setPaymentActionReasons((prev) => {
        const next = { ...prev };
        delete next[p.paymentId];
        return next;
      });
    } catch (err) {
      setPaymentActionError(err instanceof Error ? err.message : 'Unable to reverse payment.');
    } finally {
      setBusyPaymentId(null);
    }
  };

  // --- Handlers: Charge Schedules & Billing ---
  const handleCreateSchedule = async () => {
    if (!schedTitle.trim() || !staffRole) return;
    setSchedBusy(true);
    try {
      const heads: ChargeHead[] = [
        {
          code: 'service_charges',
          label: 'Service Charges (Equal)',
          calculationBasis: 'equal_per_flat',
          rate: genEqualCharge,
          applicability: 'all_flats',
          active: true,
        },
        {
          code: 'sinking_fund',
          label: 'Sinking Fund',
          calculationBasis: 'equal_per_flat',
          rate: genSinkingFund,
          applicability: 'all_flats',
          active: true,
        },
      ];
      if (schedRepairFund > 0) {
        heads.push({
          code: 'repair_fund',
          label: 'Repair & Maintenance Fund',
          calculationBasis: 'equal_per_flat',
          rate: schedRepairFund,
          applicability: 'all_flats',
          active: true,
        });
      }
      if (schedWater > 0) {
        heads.push({
          code: 'water_charges',
          label: 'Water Charges',
          calculationBasis: 'equal_per_flat',
          rate: schedWater,
          applicability: 'all_flats',
          active: true,
        });
      }
      if (schedLift > 0) {
        heads.push({
          code: 'lift_expenses',
          label: 'Lift Maintenance',
          calculationBasis: 'equal_per_flat',
          rate: schedLift,
          applicability: 'all_flats',
          active: true,
        });
      }
      if (schedPropertyTax > 0) {
        heads.push({
          code: 'property_tax',
          label: 'Property Tax',
          calculationBasis: 'equal_per_flat',
          rate: schedPropertyTax,
          applicability: 'all_flats',
          active: true,
        });
      }
      if (genApplyNoc && genNocPct > 0) {
        heads.push({
          code: 'non_occupancy_charges',
          label: `Non-Occupancy Charge (${Math.min(10, genNocPct)}% of Service)`,
          calculationBasis: 'percent_of_service',
          rate: Math.min(10, genNocPct),
          applicability: 'rented_non_exempt',
          active: true,
        });
      }
      await createChargeSchedule({
        title: schedTitle,
        resolutionNumber: schedResNo,
        effectiveFrom: genMonth,
        effectiveTo: '',
        heads,
        actorUid: userUid,
        actorName: userName,
        actorRole: staffRole,
        committeeUids,
      });
      setShowNewScheduleForm(false);
    } finally {
      setSchedBusy(false);
    }
  };

  const handleApproveSchedule = async (sched: ChargeSchedule) => {
    setSchedBusy(true);
    setGenResultMsg(null);
    try {
      await approveChargeSchedule(sched, actor);
      setSelectedScheduleId(sched.scheduleId);
    } catch (err) {
      setGenResultMsg(err instanceof Error ? err.message : 'Unable to approve schedule.');
    } finally {
      setSchedBusy(false);
    }
  };

  const handleGenerateBills = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setGenResultMsg(null);
    try {
      const chosenSchedule =
        approvedSchedules.find((s) => s.scheduleId === selectedScheduleId) || null;
      const created = await generateMonthlyBillsForBuilding(
        flats,
        bills,
        expenses,
        config,
        {
          billingMonth: genMonth,
          dueDate: genDueDate,
          equalServiceCharge: genEqualCharge,
          sinkingFund: genSinkingFund,
          applyNonOccupancyCharge: genApplyNoc,
          nonOccupancyPercent: genNocPct,
          committeeUids,
          approvedSchedule: chosenSchedule,
          actor: { uid: userUid, name: userName, role: staffRole },
        },
        payments,
        journalEntries
      );
      setSelectedMonth(genMonth);
      setGenResultMsg(
        created === 0
          ? `56/56 · ${formatMonthLabelLocalized(genMonth, lang)}`
          : `+${created} · ${formatMonthLabelLocalized(genMonth, lang)}`
      );
      if (created > 0) {
        setTimeout(() => {
          setShowGenerateModal(false);
          setGenResultMsg(null);
        }, 1200);
      }
    } catch (err) {
      setGenResultMsg(err instanceof Error ? err.message : 'Unable to generate bills right now.');
    } finally {
      setGenerating(false);
    }
  };

  // --- Handlers: Expense Approval Lifecycle ---
  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expTitle.trim() || expAmount <= 0) return;
    setSavingExpense(true);
    setExpenseError(null);
    try {
      await createSocietyExpense({
        date: expDate,
        category: expCategory,
        title: expTitle,
        vendorName: expVendor,
        amount: expAmount,
        paymentMode: expMode,
        voucherRef: expVoucher,
        notes: expNotes,
        initialStatus: expInitialStatus,
        recordedByUid: userUid,
        recordedByName: userName,
        recordedByRole: staffRole || 'committee',
        committeeUids,
      });
      setExpTitle('');
      setExpVendor('');
      setExpAmount(0);
      setExpVoucher('');
      setExpNotes('');
      setShowExpenseForm(false);
    } catch (err) {
      setExpenseError(err instanceof Error ? err.message : 'Unable to save expense.');
    } finally {
      setSavingExpense(false);
    }
  };

  const handleReviewExpense = async (
    exp: SocietyExpense,
    decision: 'approved' | 'rejected'
  ) => {
    setExpenseError(null);
    setBusyExpenseId(exp.expenseId);
    try {
      await reviewSocietyExpense(
        exp,
        decision,
        expenseReasonInputs[exp.expenseId] || '',
        actor
      );
      setExpenseReasonInputs((prev) => {
        const next = { ...prev };
        delete next[exp.expenseId];
        return next;
      });
    } catch (err) {
      setExpenseError(err instanceof Error ? err.message : 'Unable to review expense.');
    } finally {
      setBusyExpenseId(null);
    }
  };

  const handleMarkExpensePaid = async (exp: SocietyExpense) => {
    setExpenseError(null);
    setBusyExpenseId(exp.expenseId);
    try {
      await markSocietyExpensePaid({
        expense: exp,
        voucherRef: expenseReasonInputs[exp.expenseId] || exp.voucherRef,
        actor,
        allFlats: flats,
        allBills: bills,
        allExpenses: expenses,
        allPayments: payments,
        allJournals: journalEntries,
        config,
        currentMonth,
      });
    } catch (err) {
      setExpenseError(err instanceof Error ? err.message : 'Unable to mark expense paid.');
    } finally {
      setBusyExpenseId(null);
    }
  };

  const handleReverseExpense = async (exp: SocietyExpense) => {
    setExpenseError(null);
    const reason = (expenseReasonInputs[exp.expenseId] || '').trim();
    if (reason.length < 3) {
      setExpenseError('Enter a reversal reason (min 3 characters) to reverse a paid expense.');
      return;
    }
    setBusyExpenseId(exp.expenseId);
    try {
      await reverseSocietyExpense({
        expense: exp,
        reason,
        actor,
        allFlats: flats,
        allBills: bills,
        allExpenses: expenses,
        allPayments: payments,
        allJournals: journalEntries,
        config,
        currentMonth,
      });
      setExpenseReasonInputs((prev) => {
        const next = { ...prev };
        delete next[exp.expenseId];
        return next;
      });
    } catch (err) {
      setExpenseError(err instanceof Error ? err.message : 'Unable to reverse expense.');
    } finally {
      setBusyExpenseId(null);
    }
  };

  const handleSubmitDraft = async (exp: SocietyExpense) => {
    setBusyExpenseId(exp.expenseId);
    try {
      await submitDraftExpense(exp);
    } finally {
      setBusyExpenseId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Sub-Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
            {isAdmin ? t('accountsHubTitle') : t('myBillsTitle')}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5 tabular-nums">
            {isAdmin
              ? `${t('kpiNetFund')} ${formatINR(fundBalances.netFundBalance)} · ${t(
                  'totalArrearsLabel'
                )} ${formatINR(totalSocietyArrears)} (${allArrears.length} ${t('flatsWord')})`
              : t('equalChargesSub')}
          </p>
        </div>

        {isAdmin && (
          <div className="inline-flex bg-slate-200/70 p-1 rounded-xl self-start sm:self-auto overflow-x-auto max-w-full">
            {(
              [
                { id: 'bills', label: t('tabMonthlyBills') },
                { id: 'arrears', label: `${t('tabArrears')} (${allArrears.length})` },
                { id: 'expenses', label: t('tabExpenses') },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ==================== TAB 1: MONTHLY BILLS & PAYMENT QUEUE ==================== */}
      {activeTab === 'bills' && (
        <div className="space-y-4">
          {/* Independent Payment & Cheque Verification Queue (Committee & Resident Visibility) */}
          {(pendingPaymentsQueue.length > 0 || (isAdmin && recentVerifiedPayments.length > 0)) && (
            <div className="bg-white border border-amber-200 rounded-2xl p-4 sm:p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                    Payment & Cheque Verification Queue ({pendingPaymentsQueue.length} pending)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Unverified UTRs and pending cheques never inflate Cleared Bank/Cash until an
                    independent approver verifies (Maker ≠ Checker).
                  </p>
                </div>
                {fundBalances.chequesInClearing > 0 && (
                  <span className="text-xs font-mono font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1">
                    Cheques in Clearing: {formatINR(fundBalances.chequesInClearing)}
                  </span>
                )}
              </div>

              {paymentActionError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
                  {paymentActionError}
                </p>
              )}

              {pendingPaymentsQueue.length > 0 && (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {pendingPaymentsQueue.map((p) => {
                    const isSelfMaker =
                      p.createdByUid === userUid || (p.payerUid && p.payerUid === userUid);
                    const canVerifyThis = isAdmin && canApprove && !isSelfMaker;
                    return (
                      <div key={p.paymentId} className="p-3.5 space-y-2.5 bg-white">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-slate-900">
                              <span className="font-mono font-bold text-[#0F4C45] mr-1.5">
                                {p.flatId}
                              </span>
                              {p.ownerName} ·{' '}
                              <span className="font-mono">{formatINR(p.amount)}</span>
                            </p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {p.paymentMode} · Ref{' '}
                              <span className="font-mono text-slate-800">{p.paymentRef}</span>
                              {p.chequeBank ? ` (${p.chequeBank}, ${p.chequeDate})` : ''} · By{' '}
                              {p.createdByName} on {p.submittedDate}
                            </p>
                          </div>
                          <span className="text-xs font-semibold text-amber-800">
                            {p.verificationStatus === 'pending_clearance'
                              ? 'Cheque Pending Clearance'
                              : 'Awaiting UTR Verification'}
                          </span>
                        </div>

                        {isAdmin && (
                          <div className="space-y-2 pt-1 border-t border-slate-100">
                            {isSelfMaker ? (
                              <p className="text-xs text-amber-900 flex items-center gap-1.5">
                                <Lock className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  Maker ≠ Checker: Another Secretary, Treasurer, or App Owner must
                                  verify this payment.
                                </span>
                              </p>
                            ) : !canApprove ? (
                              <p className="text-xs text-slate-500">{t('approverOnlyHint')}</p>
                            ) : (
                              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                <input
                                  type="text"
                                  maxLength={240}
                                  value={paymentActionReasons[p.paymentId] || ''}
                                  onChange={(e) =>
                                    setPaymentActionReasons((prev) => ({
                                      ...prev,
                                      [p.paymentId]: e.target.value,
                                    }))
                                  }
                                  placeholder="Optional note / required reason for rejection or bounce"
                                  className="flex-1 min-h-[38px] px-3 rounded-xl border border-slate-200 text-xs text-slate-900"
                                />
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    disabled={busyPaymentId === p.paymentId || !canVerifyThis}
                                    onClick={() => handleVerifyPayment(p)}
                                    className="inline-flex items-center gap-1 min-h-[38px] px-3.5 rounded-xl bg-[#0F4C45] text-white text-xs font-semibold hover:bg-[#0A3732] disabled:opacity-50 cursor-pointer"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    <span>
                                      {p.paymentMode === 'Cheque'
                                        ? 'Mark Cleared & Issue Receipt'
                                        : 'Verify & Post Ledger'}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyPaymentId === p.paymentId}
                                    onClick={() => handleRejectPayment(p)}
                                    className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-xl border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                    <span>Reject</span>
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Verified Payment Receipts & Cheque Bounce / Reversal Control */}
              {isAdmin && recentVerifiedPayments.length > 0 && (
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <p className="text-xs font-semibold text-slate-700">
                    Recent Verified Payments & Receipts ({recentVerifiedPayments.length})
                  </p>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {recentVerifiedPayments.slice(0, 6).map((p) => {
                      const matchedReceipt = receipts.find((r) => r.receiptId === p.receiptId);
                      return (
                        <div
                          key={p.paymentId}
                          className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/50 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900">
                              <span className="font-mono text-[#0F4C45] mr-1.5">{p.flatId}</span>
                              {formatINR(p.amount)} · {p.paymentMode} ·{' '}
                              <span className="font-mono">{p.receiptNo}</span>
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Verified by {p.verifiedByName} · Ref {p.paymentRef}
                              {p.unallocatedAmount > 0
                                ? ` · Advance Credit ${formatINR(p.unallocatedAmount)}`
                                : ''}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {matchedReceipt && onOpenReceiptRecord && (
                              <button
                                type="button"
                                onClick={() => onOpenReceiptRecord(matchedReceipt)}
                                className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                              >
                                Receipt
                              </button>
                            )}
                            {canApprove && (
                              <>
                                <input
                                  type="text"
                                  maxLength={160}
                                  value={paymentActionReasons[p.paymentId] || ''}
                                  onChange={(e) =>
                                    setPaymentActionReasons((prev) => ({
                                      ...prev,
                                      [p.paymentId]: e.target.value,
                                    }))
                                  }
                                  placeholder="Bounce/reversal reason"
                                  className="w-40 min-h-[34px] px-2.5 rounded-lg border border-slate-200 bg-white text-[11px] text-slate-900"
                                />
                                <button
                                  type="button"
                                  disabled={busyPaymentId === p.paymentId}
                                  onClick={() => handleBounceOrReversePayment(p)}
                                  className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border border-red-200 text-[11px] font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>{p.paymentMode === 'Cheque' ? 'Bounce' : 'Reverse'}</span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Resident Verified Receipts List */}
          {!isAdmin && receipts.length > 0 && onOpenReceiptRecord && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
              <h2 className="font-display text-sm font-bold text-slate-900">
                My Verified Receipts ({receipts.length})
              </h2>
              <div className="divide-y divide-slate-100">
                {receipts.slice(0, 6).map((rcpt) => (
                  <div
                    key={rcpt.receiptId}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900 font-mono">
                        {rcpt.receiptNo} · {formatINR(rcpt.amount)}
                      </p>
                      <p className="text-slate-500">
                        {rcpt.issuedDate} · {rcpt.paymentMode} ·{' '}
                        {rcpt.status === 'cancelled_bounced' ? (
                          <span className="text-red-700 font-semibold">Cancelled / Bounced</span>
                        ) : (
                          <span className="text-emerald-700 font-semibold">Verified</span>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenReceiptRecord(rcpt)}
                      className="min-h-[36px] px-3 rounded-xl border border-slate-200 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      {t('viewReceiptBtn')}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <select
              aria-label="Select billing month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-medium text-slate-900"
            >
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabelLocalized(m, lang)}
                </option>
              ))}
            </select>

            {isAdmin && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportBillsCsv(filteredBills, selectedMonth)}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>{t('billsCsvBtn')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGenEqualCharge(config?.defaultMaintenanceAmount ?? 2200);
                    setGenSinkingFund(config?.sinkingFundAmount ?? 500);
                    setGenApplyNoc(config?.applyNonOccupancyCharge ?? false);
                    setGenNocPct(config?.nonOccupancyPercent ?? 10);
                    setShowGenerateModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-[#0F4C45] text-white text-xs font-semibold hover:bg-[#0A3732] whitespace-nowrap cursor-pointer"
                >
                  <CalendarPlus className="w-4 h-4" />
                  <span>{t('generateBillsBtn')}</span>
                </button>
              </div>
            )}
          </div>

          {/* Month Summary Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
              <div>
                <p className="text-xs text-slate-500">{t('totalBilledLabel')}</p>
                <p className="mt-1 font-mono font-bold text-slate-900 tabular-nums">
                  {formatINR(billStats.billed)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{t('collectedLabel')}</p>
                <p className="mt-1 font-mono font-bold text-emerald-700 tabular-nums">
                  {formatINR(billStats.collected)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{t('monthPendingLabel')}</p>
                <p className="mt-1 font-mono font-bold text-red-700 tabular-nums">
                  {formatINR(Math.max(0, billStats.billed - billStats.collected))}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{t('flatsClearedLabel')}</p>
                <p className="mt-1 font-mono font-bold text-slate-900 tabular-nums">
                  {billStats.paid}/{monthBills.length}
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 flex flex-col md:flex-row gap-3">
              {isAdmin && (
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t('searchBillsPlaceholder')}
                    className="w-full min-h-[42px] pl-10 pr-3.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                  />
                </div>
              )}

              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {(
                  [
                    { id: 'all', label: `${t('filterAll')} (${monthBills.length})` },
                    { id: 'unpaid', label: `${t('statusUnpaid')} (${billStats.unpaid})` },
                    { id: 'pending_verification', label: `${t('verifyUtr')} (${billStats.verify})` },
                    { id: 'partial', label: `${t('statusPartial')} (${billStats.partial})` },
                    { id: 'paid', label: `${t('statusPaid')} (${billStats.paid})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      statusFilter === tab.id
                        ? 'bg-[#0F4C45] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Bill Rows */}
          {filteredBills.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
              <p className="text-sm font-medium text-slate-900">{t('noBillsMatch')}</p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-100">
              {filteredBills.map((bill) => {
                const balance = Math.max(0, bill.totalAmount - bill.amountPaid);
                return (
                  <div
                    key={bill.billId}
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div className="w-16 shrink-0 pt-0.5">
                        <p className="font-mono text-sm font-bold text-slate-900">{bill.flatId}</p>
                        <p className="text-[11px] text-slate-500">
                          {getOccupancyLabel(bill.occupancyStatus, lang)}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {bill.ownerName}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {t('billWord')} {formatINR(bill.totalAmount)} · {t('statusPaid')}{' '}
                          {formatINR(bill.amountPaid)}
                          {bill.nonOccupancyCharge > 0
                            ? ` · NOC ${formatINR(bill.nonOccupancyCharge)}`
                            : ''}
                          {bill.paymentMode ? ` · ${bill.paymentMode}` : ''}
                          {bill.paymentRef ? ` · ${bill.paymentRef}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 flex-wrap">
                      <div className="sm:text-right mr-1">
                        <p
                          className={`text-xs font-semibold tabular-nums ${
                            bill.status === 'paid'
                              ? 'text-emerald-700'
                              : bill.status === 'pending_verification'
                              ? 'text-amber-700'
                              : bill.status === 'partial'
                              ? 'text-amber-800'
                              : 'text-red-700'
                          }`}
                        >
                          {bill.status === 'paid'
                            ? t('statusPaid')
                            : bill.status === 'pending_verification'
                            ? t('verifyUtr')
                            : bill.status === 'partial'
                            ? `${t('statusDue')} ${formatINR(balance)}`
                            : `${t('statusUnpaid')} · ${formatINR(balance)}`}
                        </p>
                        <p className="text-[11px] text-slate-500 font-mono">
                          {bill.paidDate
                            ? `${t('statusPaid')} ${bill.paidDate}`
                            : `${t('dueLabel')} ${bill.dueDate}`}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {isAdmin && bill.status !== 'paid' && (
                          <button
                            type="button"
                            onClick={() => onWhatsAppBillReminder(bill)}
                            title={t('waBillReminderTitle')}
                            className="inline-flex items-center gap-1 min-h-[40px] px-2.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                          >
                            <MessageCircle className="w-3.5 h-3.5 text-emerald-700" />
                            <span className="hidden md:inline">{t('remindBtn')}</span>
                          </button>
                        )}
                        {bill.receiptNo && (
                          <>
                            <button
                              type="button"
                              onClick={() => onOpenReceipt(bill)}
                              className="inline-flex items-center gap-1 min-h-[40px] px-2.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                            >
                              <Receipt className="w-3.5 h-3.5" />
                              <span>{t('receiptBtn')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onWhatsAppReceipt(bill)}
                              title={t('waReceiptTitle')}
                              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-slate-200 text-emerald-700 hover:bg-slate-100 cursor-pointer"
                            >
                              <MessageCircle className="w-4 h-4" />
                            </button>
                          </>
                        )}
                        {(isAdmin ||
                          bill.status === 'unpaid' ||
                          bill.status === 'partial') && (
                          <button
                            type="button"
                            onClick={() => onOpenPayment(bill)}
                            className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                              bill.status === 'paid'
                                ? 'border border-slate-200 text-slate-700 hover:bg-slate-100'
                                : bill.status === 'pending_verification' && isAdmin
                                ? canApprove
                                  ? 'bg-amber-700 text-white hover:bg-amber-800'
                                  : 'border border-amber-200 text-amber-800 bg-amber-50 hover:bg-amber-100'
                                : 'bg-[#0F4C45] text-white hover:bg-[#0A3732]'
                            }`}
                          >
                            {isAdmin
                              ? bill.status === 'paid'
                                ? 'Advance / Pay'
                                : bill.status === 'pending_verification'
                                ? canApprove
                                  ? t('verifyBtn')
                                  : t('utrApprovalNeededBadge')
                                : t('recordPayBtn')
                              : t('payUtrShortBtn')}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: ARREARS & DEFAULTERS (ADMIN) ==================== */}
      {activeTab === 'arrears' && isAdmin && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="grid grid-cols-3 gap-5 text-sm">
                <div>
                  <p className="text-xs text-slate-500">{t('totalSocietyArrears')}</p>
                  <p className="mt-1 font-mono text-lg font-bold text-red-700 tabular-nums">
                    {formatINR(totalSocietyArrears)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">{t('flatsWithDues')}</p>
                  <p className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums">
                    {allArrears.length} / 56
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">{t('twoPlusMonthsOverdue')}</p>
                  <p className="mt-1 font-mono text-lg font-bold text-amber-800 tabular-nums">
                    {allArrears.filter((a) => a.unpaidMonthsCount >= 2).length}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => exportDefaultersCsv(filteredArrears)}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap self-start sm:self-auto cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{t('exportDefaultersCsv')}</span>
              </button>
            </div>

            <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={arrearsSearch}
                  onChange={(e) => setArrearsSearch(e.target.value)}
                  placeholder={t('searchDefaulterPlaceholder')}
                  className="w-full min-h-[42px] pl-10 pr-3.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {(
                  [
                    { val: 1, label: t('allOverdue1Plus') },
                    { val: 2, label: t('twoPlusMonths') },
                    { val: 3, label: t('threePlusMonths') },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => setMinPendingMonths(opt.val)}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      minPendingMonths === opt.val
                        ? 'bg-[#0F4C45] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredArrears.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
              <p className="text-sm font-medium text-slate-900">{t('noArrearsMatch')}</p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-100">
              {filteredArrears.map((item) => (
                <div
                  key={item.flatId}
                  className="p-4 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-16 shrink-0 pt-0.5">
                      <p className="font-mono text-sm font-bold text-slate-900">{item.flatId}</p>
                      <p className="text-[11px] text-slate-500">
                        {getOccupancyLabel(item.occupancyStatus, lang)}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {item.ownerName}
                        </p>
                        {item.unpaidMonthsCount >= 2 && (
                          <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                        {item.unpaidMonthsCount}{' '}
                        {item.unpaidMonthsCount === 1
                          ? t('monthPendingSingle')
                          : t('monthsPendingPlural')}{' '}
                        · {t('sinceWord')} {formatMonthLabelLocalized(item.oldestUnpaidMonth, lang)}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                        {item.unpaidBills
                          .map(
                            (b) =>
                              `${b.billingMonth}: ${formatINR(
                                Math.max(0, b.totalAmount - b.amountPaid)
                              )}`
                          )
                          .join(' · ')}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between md:justify-end gap-3 shrink-0">
                    <div className="md:text-right">
                      <p className="text-xs text-slate-500">{t('totalArrearsLabel')}</p>
                      <p className="font-mono text-base font-bold text-red-700 tabular-nums">
                        {formatINR(item.totalArrears)}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onWhatsAppArrearsReminder(item)}
                        className="inline-flex items-center gap-1.5 min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-emerald-700" />
                        <span>WhatsApp</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenPayment(item.unpaidBills[0])}
                        className="min-h-[42px] px-3.5 rounded-xl bg-[#0F4C45] text-white text-xs font-semibold hover:bg-[#0A3732] whitespace-nowrap cursor-pointer"
                      >
                        {t('clearOldestBtn')}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: EXPENSES, APPROVALS & DOUBLE-ENTRY LEDGER (ADMIN) ==================== */}
      {activeTab === 'expenses' && isAdmin && (
        <div className="space-y-4">
          {/* Live Cleared Society Fund & Bank/Cash Position */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{t('kpiNetFund')} (Cleared)</span>
                <Landmark className="w-4 h-4 text-[#0F4C45]" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {formatINR(fundBalances.netFundBalance)}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                Paid Outflow: {formatINR(fundBalances.totalExpenses)}
                {fundBalances.pendingExpensesAmount > 0
                  ? ` · Pending Approval: ${formatINR(fundBalances.pendingExpensesAmount)}`
                  : ''}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{t('societyBankAccount')}</span>
                <span className="font-mono text-[11px] text-slate-400">
                  {config?.bankName || 'SBI'}
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
                {formatINR(fundBalances.bankBalance)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                Open {formatINR(fundBalances.openingBank)} + Cleared{' '}
                {formatINR(fundBalances.bankCollections)} − Paid{' '}
                {formatINR(fundBalances.bankExpenses)}
              </p>
              {(fundBalances.chequesInClearing > 0 || fundBalances.pendingUtrAmount > 0) && (
                <p className="mt-1 text-[11px] text-amber-800 tabular-nums">
                  Excluded: Cheques {formatINR(fundBalances.chequesInClearing)} · Unverified UTR{' '}
                  {formatINR(fundBalances.pendingUtrAmount)}
                </p>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{t('pettyCashInHand')}</span>
                <Wallet className="w-4 h-4 text-amber-700" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {formatINR(fundBalances.cashBalance)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                Open {formatINR(fundBalances.openingCash)} + Cleared{' '}
                {formatINR(fundBalances.cashCollections)} − Paid{' '}
                {formatINR(fundBalances.cashExpenses)}
              </p>
              {fundBalances.memberAdvancesTotal > 0 && (
                <p className="mt-1 text-[11px] text-[#0F4C45] tabular-nums">
                  Member Advance Credits: {formatINR(fundBalances.memberAdvancesTotal)}
                </p>
              )}
            </div>
          </div>

          {/* Double-Entry General Ledger Health Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs">
              <CheckCircle2
                className={`w-4 h-4 shrink-0 ${
                  fundBalances.ledgerIsBalanced ? 'text-emerald-700' : 'text-red-700'
                }`}
              />
              <div>
                <p className="font-semibold text-slate-900">
                  Double-Entry General Ledger ({fundBalances.journalEntryCount} posted entries)
                </p>
                <p className="text-slate-500 font-mono tabular-nums">
                  Total Debits {formatINR(fundBalances.ledgerTotalDebits)} = Total Credits{' '}
                  {formatINR(fundBalances.ledgerTotalCredits)} ·{' '}
                  {fundBalances.ledgerIsBalanced ? 'Balanced' : 'Out of Balance'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowGeneralLedger((v) => !v)}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{showGeneralLedger ? 'Hide Journal Entries' : 'View General Ledger'}</span>
            </button>
          </div>

          {showGeneralLedger && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              {sortedJournals.length === 0 ? (
                <p className="p-6 text-xs text-slate-500 text-center">
                  No double-entry journal entries posted yet. Verified payments, paid expenses, and
                  reversals automatically post immutable balanced entries here.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {sortedJournals.slice(0, 20).map((je) => (
                    <div key={je.entryId} className="p-4 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-slate-900">
                          <span className="font-mono text-[#0F4C45] mr-1.5">{je.entryDate}</span>
                          {je.description}
                        </p>
                        <span className="font-mono text-[11px] text-slate-500">
                          Dr {formatINR(je.totalDebit)} / Cr {formatINR(je.totalCredit)} · By{' '}
                          {je.postedByName}
                        </span>
                      </div>
                      <div className="bg-slate-50 rounded-xl p-2.5 space-y-1 font-mono text-[11px]">
                        {je.lines.map((line, idx) => (
                          <div key={idx} className="flex items-center justify-between gap-2">
                            <span className="text-slate-700">
                              {line.accountCode} {line.accountName}
                            </span>
                            <span className="tabular-nums text-slate-900">
                              {line.debit > 0 ? `Dr ${formatINR(line.debit)}` : ''}{' '}
                              {line.credit > 0 ? `Cr ${formatINR(line.credit)}` : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Controls Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter expenses by month"
                value={expenseMonthFilter}
                onChange={(e) => setExpenseMonthFilter(e.target.value)}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm text-slate-900"
              >
                <option value="all">{t('allMonthsOpt')}</option>
                {expenseMonths.map((m) => (
                  <option key={m} value={m}>
                    {formatMonthLabelLocalized(m, lang)}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter expenses by category"
                value={expenseCategoryFilter}
                onChange={(e) =>
                  setExpenseCategoryFilter(e.target.value as 'all' | ExpenseCategory)
                }
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm text-slate-900"
              >
                <option value="all">{t('allCategoriesOpt')}</option>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {getExpenseCategoryLabel(c, lang)}
                  </option>
                ))}
              </select>

              <span className="text-xs text-slate-500 font-mono tabular-nums px-1">
                {t('showingWord')} {filteredExpenses.length} · Paid{' '}
                {formatINR(filteredPaidExpensesTotal)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => exportExpensesCsv(filteredExpenses, expenseMonthFilter)}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => setShowExpenseForm((v) => !v)}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-[#0F4C45] text-white text-xs font-semibold hover:bg-[#0A3732] whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{showExpenseForm ? t('closeFormBtn') : t('addExpenseBtn')}</span>
              </button>
            </div>
          </div>

          {expenseError && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
              {expenseError}
            </p>
          )}

          {/* Add Society Expense Inline Form (Submits into Maker -> Checker Approval Workflow) */}
          {showExpenseForm && (
            <form
              onSubmit={handleAddExpense}
              className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
            >
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  {t('recordExpenseTitle')}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  New expenses require independent committee approval (Maker ≠ Checker) and payment
                  execution before deducting Bank or Cash balances.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('dateLabel')}
                  </label>
                  <input
                    type="date"
                    required
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('categoryLabel')}
                  </label>
                  <select
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {getExpenseCategoryLabel(c, lang)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('paidFromLabel')}
                  </label>
                  <select
                    value={expMode}
                    onChange={(e) => setExpMode(e.target.value as ExpensePaymentMode)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900"
                  >
                    <option value="Bank">{t('bankAccountOpt')}</option>
                    <option value="Cash">{t('pettyCashOpt')}</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('expenseDescLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={expTitle}
                    onChange={(e) => setExpTitle(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('amountInrLabel')}
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={5000000}
                    value={expAmount || ''}
                    onChange={(e) => setExpAmount(Number(e.target.value) || 0)}
                    placeholder="e.g., 14500"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono tabular-nums text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('vendorPayeeLabel')}
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={expVendor}
                    onChange={(e) => setExpVendor(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('voucherRefLabel')}
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={expVoucher}
                    onChange={(e) => setExpVoucher(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Initial Workflow State
                  </label>
                  <select
                    value={expInitialStatus}
                    onChange={(e) =>
                      setExpInitialStatus(e.target.value as 'submitted' | 'draft')
                    }
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900"
                  >
                    <option value="submitted">Submit for Approval</option>
                    <option value="draft">Save as Draft</option>
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('notesOptional')}
                  </label>
                  <input
                    type="text"
                    maxLength={400}
                    value={expNotes}
                    onChange={(e) => setExpNotes(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowExpenseForm(false)}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {t('cancelBtn')}
                </button>
                <button
                  type="submit"
                  disabled={savingExpense}
                  className="min-h-[42px] px-5 rounded-xl bg-[#0F4C45] text-white text-xs font-semibold hover:bg-[#0A3732] disabled:opacity-60 cursor-pointer"
                >
                  {savingExpense ? t('recordingBtn') : 'Submit Expense Voucher'}
                </button>
              </div>
            </form>
          )}

          {/* Expense Ledger List with Explicit Approval & Reversal Lifecycle (NO Hard Delete!) */}
          {filteredExpenses.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
              <p className="text-sm font-medium text-slate-900">{t('noExpensesMsg')}</p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-100">
              {filteredExpenses.map((exp) => {
                const status = getEffectiveExpenseStatus(exp);
                const isOwnExpense = exp.recordedByUid === userUid;
                const statusColors: Record<string, string> = {
                  draft: 'text-slate-600 bg-slate-100',
                  submitted: 'text-amber-800 bg-amber-50',
                  approved: 'text-sky-800 bg-sky-50',
                  paid: 'text-emerald-800 bg-emerald-50',
                  rejected: 'text-red-700 bg-red-50',
                  reversed: 'text-red-800 bg-red-50 line-through',
                  cancelled: 'text-slate-500 bg-slate-100',
                };

                return (
                  <div key={exp.expenseId} className="p-4 sm:px-5 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-slate-900">{exp.title}</p>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-md uppercase ${
                              statusColors[status] || 'text-slate-600 bg-slate-100'
                            }`}
                          >
                            {status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          <span className="font-mono">{exp.date}</span> ·{' '}
                          {getExpenseCategoryLabel(exp.category, lang)}
                          {exp.vendorName ? ` · ${exp.vendorName}` : ''}
                          {exp.voucherRef ? ` · Ref ${exp.voucherRef}` : ''} · By{' '}
                          {exp.recordedByName}
                          {exp.approvedByName ? ` · Approved by ${exp.approvedByName}` : ''}
                        </p>
                        {exp.notes && <p className="text-xs text-slate-500 mt-1">{exp.notes}</p>}
                        {exp.rejectionReason && (
                          <p className="text-xs text-red-700 mt-1">
                            Rejected: {exp.rejectionReason}
                          </p>
                        )}
                        {exp.reversalReason && (
                          <p className="text-xs text-red-700 mt-1">
                            Reversed: {exp.reversalReason}
                          </p>
                        )}
                      </div>

                      <div className="sm:text-right shrink-0">
                        <p
                          className={`font-mono text-sm font-bold tabular-nums ${
                            status === 'reversed' || status === 'rejected'
                              ? 'text-slate-400 line-through'
                              : 'text-slate-900'
                          }`}
                        >
                          − {formatINR(exp.amount)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {exp.paymentMode === 'Bank' ? t('bankLabel') : t('cashLabel')}
                        </p>
                      </div>
                    </div>

                    {/* Lifecycle Action Bar */}
                    {status === 'draft' && isOwnExpense && (
                      <div className="pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          disabled={busyExpenseId === exp.expenseId}
                          onClick={() => handleSubmitDraft(exp)}
                          className="min-h-[36px] px-3.5 rounded-xl bg-[#0F4C45] text-white text-xs font-semibold hover:bg-[#0A3732] cursor-pointer"
                        >
                          Submit for Independent Approval
                        </button>
                      </div>
                    )}

                    {status === 'submitted' && (
                      <div className="pt-2 border-t border-slate-100">
                        {isOwnExpense ? (
                          <p className="text-xs text-amber-800 flex items-center gap-1.5">
                            <Lock className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Maker ≠ Checker: Another Secretary, Treasurer, or App Owner must
                              approve your submitted expense.
                            </span>
                          </p>
                        ) : !canApprove ? (
                          <p className="text-xs text-slate-500">{t('approverOnlyHint')}</p>
                        ) : (
                          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                            <input
                              type="text"
                              maxLength={240}
                              value={expenseReasonInputs[exp.expenseId] || ''}
                              onChange={(e) =>
                                setExpenseReasonInputs((prev) => ({
                                  ...prev,
                                  [exp.expenseId]: e.target.value,
                                }))
                              }
                              placeholder="Optional note / required reason if rejecting"
                              className="flex-1 min-h-[36px] px-3 rounded-xl border border-slate-200 text-xs text-slate-900"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busyExpenseId === exp.expenseId}
                                onClick={() => handleReviewExpense(exp, 'approved')}
                                className="inline-flex items-center gap-1 min-h-[36px] px-3.5 rounded-xl bg-[#0F4C45] text-white text-xs font-semibold hover:bg-[#0A3732] cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                disabled={busyExpenseId === exp.expenseId}
                                onClick={() => handleReviewExpense(exp, 'rejected')}
                                className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-xl border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>Reject</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {status === 'approved' && (
                      <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center gap-2">
                        <input
                          type="text"
                          maxLength={80}
                          value={expenseReasonInputs[exp.expenseId] ?? exp.voucherRef}
                          onChange={(e) =>
                            setExpenseReasonInputs((prev) => ({
                              ...prev,
                              [exp.expenseId]: e.target.value,
                            }))
                          }
                          placeholder="Payment UTR / Cheque / Cash Voucher Ref"
                          className="flex-1 min-h-[36px] px-3 rounded-xl border border-slate-200 text-xs font-mono text-slate-900"
                        />
                        <button
                          type="button"
                          disabled={busyExpenseId === exp.expenseId}
                          onClick={() => handleMarkExpensePaid(exp)}
                          className="min-h-[36px] px-4 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 whitespace-nowrap cursor-pointer"
                        >
                          Mark Paid & Post Journal
                        </button>
                      </div>
                    )}

                    {status === 'paid' && canApprove && (
                      <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center gap-2">
                        <input
                          type="text"
                          maxLength={240}
                          value={expenseReasonInputs[exp.expenseId] || ''}
                          onChange={(e) =>
                            setExpenseReasonInputs((prev) => ({
                              ...prev,
                              [exp.expenseId]: e.target.value,
                            }))
                          }
                          placeholder="Reason for reversal (paid expenses cannot be hard-deleted)"
                          className="flex-1 min-h-[36px] px-3 rounded-xl border border-slate-200 text-xs text-slate-900"
                        />
                        <button
                          type="button"
                          disabled={busyExpenseId === exp.expenseId}
                          onClick={() => handleReverseExpense(exp)}
                          className="inline-flex items-center gap-1 min-h-[36px] px-3.5 rounded-xl border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Post Reversal Entry</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Generate Monthly Bills Modal (Committee Admin Only — Multi-Head Schedule Support) */}
      {showGenerateModal && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h2 className="font-display text-base font-bold text-slate-900">
                {t('generateModalTitle')}
              </h2>
              <button
                type="button"
                onClick={() => setShowGenerateModal(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleGenerateBills} className="p-6 space-y-4 overflow-y-auto">
              <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl p-3">
                {t('mcsByeLawNote')} Non-Occupancy Charge (max 10% of service charge) applies ONLY
                to rented non-exempt flats — never automatically to empty flats.
              </p>

              {/* Approved Multi-Head Charge Schedule Selector */}
              <div className="p-3.5 rounded-xl border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-800">
                    Approved Multi-Head Charge Schedule
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowNewScheduleForm((v) => !v)}
                    className="text-xs font-semibold text-[#0F4C45] hover:underline cursor-pointer"
                  >
                    {showNewScheduleForm ? 'Cancel Draft' : '+ Draft New Schedule'}
                  </button>
                </div>

                <select
                  value={selectedScheduleId}
                  onChange={(e) => setSelectedScheduleId(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900"
                >
                  <option value="">Use Standard Society Rates (below)</option>
                  {approvedSchedules.map((s) => (
                    <option key={s.scheduleId} value={s.scheduleId}>
                      {s.title} ({s.resolutionNumber}, eff. {s.effectiveFrom})
                    </option>
                  ))}
                </select>

                {draftSchedules.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <p className="text-[11px] font-semibold text-amber-800">
                      Draft Schedules Awaiting Independent Approval ({draftSchedules.length})
                    </p>
                    {draftSchedules.map((s) => (
                      <div
                        key={s.scheduleId}
                        className="flex items-center justify-between gap-2 text-xs bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5"
                      >
                        <span className="truncate text-amber-950">
                          {s.title} ({s.resolutionNumber})
                        </span>
                        {canApprove && s.createdByUid !== userUid ? (
                          <button
                            type="button"
                            disabled={schedBusy}
                            onClick={() => handleApproveSchedule(s)}
                            className="px-2.5 py-1 rounded-lg bg-[#0F4C45] text-white text-[11px] font-semibold cursor-pointer shrink-0"
                          >
                            Approve
                          </button>
                        ) : (
                          <span className="text-[10px] text-amber-800 shrink-0">
                            Maker ≠ Checker
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {showNewScheduleForm && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={schedTitle}
                        onChange={(e) => setSchedTitle(e.target.value)}
                        placeholder="Schedule Title"
                        className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                      <input
                        type="text"
                        value={schedResNo}
                        onChange={(e) => setSchedResNo(e.target.value)}
                        placeholder="AGM Resolution No"
                        className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                      />
                      <input
                        type="number"
                        min={0}
                        value={schedRepairFund}
                        onChange={(e) => setSchedRepairFund(Number(e.target.value) || 0)}
                        placeholder="Repair Fund (INR)"
                        className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                      />
                      <input
                        type="number"
                        min={0}
                        value={schedWater}
                        onChange={(e) => setSchedWater(Number(e.target.value) || 0)}
                        placeholder="Water Charges (INR)"
                        className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                      />
                      <input
                        type="number"
                        min={0}
                        value={schedLift}
                        onChange={(e) => setSchedLift(Number(e.target.value) || 0)}
                        placeholder="Lift Charges (INR)"
                        className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                      />
                      <input
                        type="number"
                        min={0}
                        value={schedPropertyTax}
                        onChange={(e) => setSchedPropertyTax(Number(e.target.value) || 0)}
                        placeholder="Property Tax (INR)"
                        className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={schedBusy}
                      onClick={handleCreateSchedule}
                      className="min-h-[36px] px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                    >
                      Save Draft Schedule (Requires Approval)
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('billingMonthLabel')}
                  </label>
                  <input
                    type="month"
                    required
                    value={genMonth}
                    onChange={(e) => {
                      setGenMonth(e.target.value);
                      setGenDueDate(`${e.target.value}-10`);
                    }}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('dueDateLabel')}
                  </label>
                  <input
                    type="date"
                    required
                    value={genDueDate}
                    onChange={(e) => setGenDueDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm text-slate-900"
                  />
                </div>
              </div>

              {!selectedScheduleId && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {t('equalServiceChargeLabel')}
                      </label>
                      <input
                        type="number"
                        required
                        min={0}
                        max={100000}
                        value={genEqualCharge}
                        onChange={(e) => setGenEqualCharge(Number(e.target.value) || 0)}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm font-mono tabular-nums text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {t('sinkingFundLabel')}
                      </label>
                      <input
                        type="number"
                        required
                        min={0}
                        max={50000}
                        value={genSinkingFund}
                        onChange={(e) => setGenSinkingFund(Number(e.target.value) || 0)}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm font-mono tabular-nums text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl border border-slate-200 space-y-2.5">
                    <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={genApplyNoc}
                        onChange={(e) => setGenApplyNoc(e.target.checked)}
                        className="w-4 h-4 mt-0.5 rounded accent-[#0F4C45]"
                      />
                      <span>
                        {t('applyNocLabel')} (Rented non-exempt flats only; empty flats excluded)
                      </span>
                    </label>

                    {genApplyNoc && (
                      <div className="flex items-center justify-between gap-3 pt-1">
                        <span className="text-xs text-slate-600">
                          {t('nocRateLabel')} ={' '}
                          <strong className="font-mono text-slate-900">
                            {formatINR(
                              Math.round((genEqualCharge * Math.min(10, genNocPct)) / 100)
                            )}
                          </strong>
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={10}
                          value={genNocPct}
                          onChange={(e) =>
                            setGenNocPct(Math.max(0, Math.min(10, Number(e.target.value) || 0)))
                          }
                          className="w-20 min-h-[38px] px-2.5 rounded-lg border border-slate-200 text-xs font-mono tabular-nums text-slate-900"
                        />
                      </div>
                    )}
                  </div>
                </>
              )}

              {genResultMsg && (
                <p className="text-xs font-medium text-[#0F4C45] bg-[#E8F1EF] rounded-xl p-3">
                  {genResultMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={generating}
                className="w-full min-h-[46px] rounded-xl bg-[#0F4C45] text-white text-sm font-semibold hover:bg-[#0A3732] disabled:opacity-60 cursor-pointer"
              >
                {generating ? t('generatingBillsBtn') : t('generateMissingBtn')}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
