import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  Download,
  Landmark,
  MessageCircle,
  Plus,
  Receipt,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  computeFlatArrears,
  computeFundBalances,
  formatINR,
  type BillStatus,
  type BuildingConfig,
  type ExpenseCategory,
  type ExpensePaymentMode,
  type Flat,
  type FlatArrearsSummary,
  type MaintenanceBill,
  type SocietyExpense,
} from '../types/society';
import {
  createSocietyExpense,
  deleteSocietyExpense,
  exportBillsCsv,
  exportDefaultersCsv,
  exportExpensesCsv,
  generateMonthlyBillsForBuilding,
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
  config: BuildingConfig | null;
  flats: Flat[];
  bills: MaintenanceBill[];
  expenses: SocietyExpense[];
  currentMonth: string;
  userUid: string;
  userName: string;
  committeeUids: string[];
  initialSubTab?: AccountsTab;
  onOpenPayment: (bill: MaintenanceBill) => void;
  onOpenReceipt: (bill: MaintenanceBill) => void;
  onWhatsAppBillReminder: (bill: MaintenanceBill) => void;
  onWhatsAppArrearsReminder: (item: FlatArrearsSummary) => void;
  onWhatsAppReceipt: (bill: MaintenanceBill) => void;
}

export const BillingView: React.FC<BillingViewProps> = ({
  isAdmin,
  canApprove,
  config,
  flats,
  bills,
  expenses,
  currentMonth,
  userUid,
  userName,
  committeeUids,
  initialSubTab = 'bills',
  onOpenPayment,
  onOpenReceipt,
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

  // Generate Monthly Bills Modal State (Maharashtra CHS Equal Charges + 10% NOC)
  const [genMonth, setGenMonth] = useState(currentMonth);
  const [genDueDate, setGenDueDate] = useState(`${currentMonth}-10`);
  const [genEqualCharge, setGenEqualCharge] = useState(config?.defaultMaintenanceAmount ?? 2200);
  const [genSinkingFund, setGenSinkingFund] = useState(config?.sinkingFundAmount ?? 500);
  const [genApplyNoc, setGenApplyNoc] = useState(config?.applyNonOccupancyCharge ?? false);
  const [genNocPct, setGenNocPct] = useState(config?.nonOccupancyPercent ?? 10);
  const [generating, setGenerating] = useState(false);
  const [genResultMsg, setGenResultMsg] = useState<string | null>(null);

  // --- Arrears & Defaulters State ---
  const [minPendingMonths, setMinPendingMonths] = useState<1 | 2 | 3>(1);
  const [arrearsSearch, setArrearsSearch] = useState('');

  // --- Expenses & Cash/Bank State ---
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
  const [savingExpense, setSavingExpense] = useState(false);
  const [deletingExpenseId, setDeletingExpenseId] = useState<string | null>(null);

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
    () => computeFundBalances(config, bills, expenses),
    [config, bills, expenses]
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

  const filteredExpensesTotal = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + e.amount, 0),
    [filteredExpenses]
  );

  const handleGenerateBills = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setGenResultMsg(null);
    try {
      const created = await generateMonthlyBillsForBuilding(flats, bills, expenses, config, {
        billingMonth: genMonth,
        dueDate: genDueDate,
        equalServiceCharge: genEqualCharge,
        sinkingFund: genSinkingFund,
        applyNonOccupancyCharge: genApplyNoc,
        nonOccupancyPercent: genNocPct,
        committeeUids,
      });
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
    } finally {
      setGenerating(false);
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expTitle.trim() || expAmount <= 0) return;
    setSavingExpense(true);
    try {
      await createSocietyExpense(
        {
          date: expDate,
          category: expCategory,
          title: expTitle,
          vendorName: expVendor,
          amount: expAmount,
          paymentMode: expMode,
          voucherRef: expVoucher,
          notes: expNotes,
          recordedByUid: userUid,
          recordedByName: userName,
          committeeUids,
        },
        flats,
        bills,
        expenses,
        config,
        currentMonth
      );
      setExpTitle('');
      setExpVendor('');
      setExpAmount(0);
      setExpVoucher('');
      setExpNotes('');
      setShowExpenseForm(false);
    } finally {
      setSavingExpense(false);
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    setDeletingExpenseId(expenseId);
    try {
      await deleteSocietyExpense(expenseId, flats, bills, expenses, config, currentMonth);
    } finally {
      setDeletingExpenseId(null);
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

      {/* ==================== TAB 1: MONTHLY BILLS ==================== */}
      {activeTab === 'bills' && (
        <div className="space-y-4">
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
                                ? t('editBtn')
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

      {/* ==================== TAB 3: EXPENSES & CASH/BANK LEDGER (ADMIN) ==================== */}
      {activeTab === 'expenses' && isAdmin && (
        <div className="space-y-4">
          {/* Live Society Fund & Bank/Cash Position */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{t('kpiNetFund')}</span>
                <Landmark className="w-4 h-4 text-[#0F4C45]" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {formatINR(fundBalances.netFundBalance)}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {t('totalOutflow')}: {formatINR(fundBalances.totalExpenses)}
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
                Open {formatINR(fundBalances.openingBank)} + In{' '}
                {formatINR(fundBalances.bankCollections)} − Out{' '}
                {formatINR(fundBalances.bankExpenses)}
              </p>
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
                Open {formatINR(fundBalances.openingCash)} + In{' '}
                {formatINR(fundBalances.cashCollections)} − Out{' '}
                {formatINR(fundBalances.cashExpenses)}
              </p>
            </div>
          </div>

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
                {t('showingWord')} {filteredExpenses.length} · {formatINR(filteredExpensesTotal)}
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

          {/* Add Society Expense Inline Form */}
          {showExpenseForm && (
            <form
              onSubmit={handleAddExpense}
              className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
            >
              <h3 className="font-display text-sm font-bold text-slate-900">
                {t('recordExpenseTitle')}
              </h3>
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
                  {savingExpense ? t('recordingBtn') : t('saveExpenseBtn')}
                </button>
              </div>
            </form>
          )}

          {/* Expense Ledger List */}
          {filteredExpenses.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
              <p className="text-sm font-medium text-slate-900">{t('noExpensesMsg')}</p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-100">
              {filteredExpenses.map((exp) => (
                <div
                  key={exp.expenseId}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">{exp.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      <span className="font-mono">{exp.date}</span> ·{' '}
                      {getExpenseCategoryLabel(exp.category, lang)}
                      {exp.vendorName ? ` · ${exp.vendorName}` : ''}
                      {exp.voucherRef ? ` · Ref ${exp.voucherRef}` : ''}
                    </p>
                    {exp.notes && <p className="text-xs text-slate-500 mt-1">{exp.notes}</p>}
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <div className="sm:text-right">
                      <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                        − {formatINR(exp.amount)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {t('paidVia')} {exp.paymentMode === 'Bank' ? t('bankLabel') : t('cashLabel')}
                      </p>
                    </div>
                    {canApprove && (
                      <button
                        type="button"
                        disabled={deletingExpenseId === exp.expenseId}
                        onClick={() => handleDeleteExpense(exp.expenseId)}
                        aria-label={`Delete expense ${exp.title}`}
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-700 hover:bg-red-50 disabled:opacity-40 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Generate Monthly Bills Modal (Committee Admin Only) */}
      {showGenerateModal && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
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

            <form onSubmit={handleGenerateBills} className="p-6 space-y-4">
              <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl p-3">
                {t('mcsByeLawNote')}
              </p>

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
                  <span>{t('applyNocLabel')}</span>
                </label>

                {genApplyNoc && (
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <span className="text-xs text-slate-600">
                      {t('nocRateLabel')} ={' '}
                      <strong className="font-mono text-slate-900">
                        {formatINR(Math.round((genEqualCharge * Math.min(10, genNocPct)) / 100))}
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
