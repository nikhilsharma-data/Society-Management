import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardList,
  Download,
  IndianRupee,
  KeyRound,
  Landmark,
  Megaphone,
  MessageCircle,
  RefreshCw,
  Users,
} from 'lucide-react';
import {
  DEFAULT_SOCIETY_NAME,
  FLAT_ID_REGEX,
  computeFlatArrears,
  computeFundBalances,
  formatINR,
  getDisplaySocietyAddress,
  getEffectiveExpenseStatus,
  type AccessRequest,
  type BuildingConfig,
  type BuildingSummary,
  type Complaint,
  type Flat,
  type FlatArrearsSummary,
  type JournalEntry,
  type MaintenanceBill,
  type NoticeBoardItem,
  type SocietyExpense,
  type SocietyPayment,
} from '../types/society';
import { ALLOW_DEV_DESTRUCTIVE_RESET } from '../lib/seedData';
import { exportBillsCsv } from '../lib/societyService';
import { useLanguage } from '../i18n/LanguageContext';
import { formatMonthLabelLocalized, getNoticeCategoryLabel } from '../i18n/translations';

export type NavTab = 'dashboard' | 'flats' | 'billing' | 'notices' | 'building';
export type FlatsQuickFilter = 'all' | 'owner_occupied' | 'rented' | 'empty' | 'dues';

interface DashboardViewProps {
  isAdmin: boolean;
  canApprove: boolean;
  config: BuildingConfig | null;
  summary: BuildingSummary | null;
  flats: Flat[];
  bills: MaintenanceBill[];
  expenses: SocietyExpense[];
  payments?: SocietyPayment[];
  journalEntries?: JournalEntry[];
  lastSyncedAt?: string | null;
  notices: NoticeBoardItem[];
  complaints: Complaint[];
  pendingRequests: AccessRequest[];
  pendingChangeRequestsCount: number;
  pendingComplaintsCount: number;
  currentMonth: string;
  initializing: boolean;
  onInitialize56Flats: (buildingName: string) => void;
  onMigrateToSaiMansarovar: () => void;
  onNavigate: (tab: NavTab, billingSubTab?: 'bills' | 'arrears' | 'expenses') => void;
  onOpenFlatsWithFilter: (filter: FlatsQuickFilter) => void;
  onSelectFlat: (flat: Flat) => void;
  onOpenPayment: (bill: MaintenanceBill) => void;
  onOpenReceipt: (bill: MaintenanceBill) => void;
  onWhatsAppArrearsReminder: (item: FlatArrearsSummary) => void;
}

const BUILDING_HERO_IMG = '/src/assets/images/building_hero_facade_1796130096159.jpg';

export const DashboardView: React.FC<DashboardViewProps> = ({
  isAdmin,
  canApprove,
  config,
  summary,
  flats,
  bills,
  expenses,
  payments = [],
  journalEntries = [],
  lastSyncedAt = null,
  notices,
  complaints,
  pendingRequests,
  pendingChangeRequestsCount,
  pendingComplaintsCount,
  currentMonth,
  initializing,
  onInitialize56Flats,
  onMigrateToSaiMansarovar,
  onNavigate,
  onOpenFlatsWithFilter,
  onSelectFlat,
  onOpenPayment,
  onOpenReceipt,
  onWhatsAppArrearsReminder,
}) => {
  const { lang, t } = useLanguage();
  const [setupBuildingName, setSetupBuildingName] = useState(DEFAULT_SOCIETY_NAME);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const hasLegacyFlats = useMemo(
    () =>
      ALLOW_DEV_DESTRUCTIVE_RESET &&
      isAdmin &&
      flats.length > 0 &&
      flats.some((f) => !FLAT_ID_REGEX.test(f.flatNumber)),
    [isAdmin, flats]
  );

  const monthBills = useMemo(
    () => bills.filter((b) => b.billingMonth === currentMonth),
    [bills, currentMonth]
  );

  const ownerCount = isAdmin
    ? flats.filter((f) => f.occupancyStatus === 'owner_occupied').length
    : summary?.ownerOccupiedCount ?? 0;
  const rentedCount = isAdmin
    ? flats.filter((f) => f.occupancyStatus === 'rented').length
    : summary?.rentedCount ?? 0;
  const emptyCount = isAdmin
    ? flats.filter((f) => f.occupancyStatus === 'empty').length
    : summary?.emptyCount ?? 0;
  const totalFlats = isAdmin ? flats.length || 56 : summary?.totalFlats ?? 56;

  const totalBilled = isAdmin
    ? monthBills.reduce((sum, b) => sum + b.totalAmount, 0)
    : summary?.totalBilled ?? 0;
  const totalCollected = isAdmin
    ? monthBills.reduce((sum, b) => sum + b.amountPaid, 0)
    : summary?.totalCollected ?? 0;
  const collectionPct = totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 100) : 0;

  const pendingVerifyBills = monthBills.filter((b) => b.status === 'pending_verification');
  const pendingPaymentsCount =
    payments.filter(
      (p) =>
        p.verificationStatus === 'submitted_unverified' ||
        p.verificationStatus === 'pending_clearance'
    ).length + pendingVerifyBills.length;
  const pendingExpensesCount = expenses.filter(
    (e) => getEffectiveExpenseStatus(e) === 'submitted'
  ).length;
  const unpaidCount = isAdmin
    ? monthBills.filter((b) => b.status !== 'paid').length
    : summary?.unpaidFlatsCount ?? 0;
  const openComplaintsCount = complaints.filter(
    (c) => c.status !== 'resolved' && c.status !== 'rejected'
  ).length;

  const fundBalances = useMemo(
    () => computeFundBalances(config, bills, expenses, payments, journalEntries),
    [config, bills, expenses, payments, journalEntries]
  );

  // For residents, overall society bank/cash balance comes from non-PII /building/summary
  const overallBankBalance = isAdmin ? fundBalances.bankBalance : summary?.bankBalance ?? 0;
  const overallCashBalance = isAdmin ? fundBalances.cashBalance : summary?.cashBalance ?? 0;
  const overallNetFund = overallBankBalance + overallCashBalance;
  const pendingSubmissionsTotal = pendingChangeRequestsCount + pendingComplaintsCount;
  const formattedSyncTime = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : null;

  const allArrears = useMemo(() => computeFlatArrears(bills), [bills]);
  const totalArrears = useMemo(
    () => allArrears.reduce((sum, a) => sum + a.totalArrears, 0),
    [allArrears]
  );

  const currentMonthLabel = formatMonthLabelLocalized(currentMonth, lang);
  const societyHeading =
    lang === 'en' ? config?.buildingName || DEFAULT_SOCIETY_NAME : t('societyName');

  // First-run setup state for Committee Admin before 56 flats are initialized
  if (isAdmin && flats.length === 0) {
    return (
      <div className="space-y-6">
        <div className="relative rounded-2xl overflow-hidden bg-[#0F4C45] min-h-[240px] flex items-end p-6 sm:p-8">
          {!heroImgFailed && (
            <img
              src={BUILDING_HERO_IMG}
              alt="Sai Mansarovar Co-operative Housing Society exterior"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-transparent" />
          <div className="relative z-10 max-w-xl">
            <p className="text-xs font-medium text-[#E5C48B]">{t('firstTimeKicker')}</p>
            <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-white [text-wrap:balance]">
              {t('firstTimeTitle')}
            </h1>
            <p className="mt-2 text-sm text-slate-200 leading-relaxed">{t('firstTimeDesc')}</p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-xl">
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            {t('societyNameField')}
          </label>
          <input
            type="text"
            maxLength={80}
            value={setupBuildingName}
            onChange={(e) => setSetupBuildingName(e.target.value)}
            className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]/25 focus:border-[#0F4C45]"
          />
          <button
            type="button"
            disabled={initializing}
            onClick={() => onInitialize56Flats(setupBuildingName)}
            className="mt-5 w-full sm:w-auto min-h-[48px] px-6 rounded-xl bg-[#0F4C45] text-white text-sm font-semibold hover:bg-[#0A3732] disabled:opacity-60 transition-colors cursor-pointer"
          >
            {initializing ? t('initSocietyBusy') : t('initSocietyBtn')}
          </button>
        </div>
      </div>
    );
  }

  const myFlat = !isAdmin ? flats[0] || null : null;
  const myCurrentBill = !isAdmin
    ? bills.find((b) => b.billingMonth === currentMonth) || bills[0] || null
    : null;

  return (
    <div className="space-y-6">
      {/* Legacy Layout Migration Banner */}
      {hasLegacyFlats && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-amber-950">{t('upgradeBannerTitle')}</p>
            <p className="text-xs text-amber-900 mt-1 leading-relaxed">{t('upgradeBannerDesc')}</p>
          </div>
          <button
            type="button"
            disabled={initializing}
            onClick={onMigrateToSaiMansarovar}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#0F4C45] text-white text-xs font-semibold hover:bg-[#0A3732] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${initializing ? 'animate-spin' : ''}`} />
            <span>{initializing ? t('upgradingBtn') : t('upgradeBtn')}</span>
          </button>
        </div>
      )}

      {/* Hero Building Overview Banner */}
      <div className="relative rounded-2xl overflow-hidden bg-[#0F4C45] min-h-[196px] sm:min-h-[220px] flex flex-col justify-end p-5 sm:p-7">
        {!heroImgFailed && (
          <img
            src={BUILDING_HERO_IMG}
            alt={societyHeading}
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-slate-950/20" />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#E5C48B]">
              {config?.registrationNo ? `${config.registrationNo} · ` : ''}
              {t('heroSubKicker')}
            </p>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-white tracking-tight [text-wrap:balance]">
              {societyHeading}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-200">
              {getDisplaySocietyAddress(config?.address)}
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            {isAdmin ? (
              <button
                type="button"
                onClick={() => onNavigate('billing', 'bills')}
                className="min-h-[44px] px-4 rounded-xl bg-white text-slate-900 text-xs sm:text-sm font-semibold hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
              >
                {t('accountsAndMonth')} · {currentMonthLabel}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('flats')}
                className="min-h-[44px] px-4 rounded-xl bg-white text-slate-900 text-xs sm:text-sm font-semibold hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
              >
                {t('viewDirectoryBtn')}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Resident Personalized Flat & Bill Spotlight */}
      {!isAdmin && myFlat && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div>
              <p className="text-xs text-slate-500">
                {t('yourVerifiedFlat')} · {t('wing')} {myFlat.wing} · {t('floor')} {myFlat.floor}
              </p>
              <div className="mt-1.5 flex items-baseline justify-between gap-4">
                <h2 className="font-display text-2xl font-bold font-mono text-slate-900">
                  {myFlat.flatNumber}
                </h2>
                <span className="text-xs font-medium text-slate-600">
                  {myFlat.bhkType} · {myFlat.areaSqFt} sq.ft
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-700">
                {t('ownerLabel')}: <span className="font-medium text-slate-900">{myFlat.ownerName}</span>
                {myFlat.occupancyStatus === 'rented' && myFlat.tenantName
                  ? ` · ${t('tenantLabel')}: ${myFlat.tenantName}`
                  : ''}
              </p>
              <p className="mt-1 text-xs text-slate-500 font-mono">
                {t('parkingLabel')} {myFlat.parkingSlot || '—'} ·{' '}
                {myFlat.vehicleNumbers.length > 0
                  ? myFlat.vehicleNumbers.join(', ')
                  : t('noVehicles')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectFlat(myFlat)}
              className="w-full sm:w-auto self-start min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              {t('viewFlatVehiclesBtn')}
            </button>
          </div>

          {myCurrentBill && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500">
                  {t('maintenanceBillLabel')} ·{' '}
                  {formatMonthLabelLocalized(myCurrentBill.billingMonth, lang)}
                </p>
                <div className="mt-1.5 flex items-baseline justify-between gap-4">
                  <span className="font-display text-2xl font-bold font-mono tabular-nums text-slate-900">
                    {formatINR(myCurrentBill.totalAmount)}
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      myCurrentBill.status === 'paid'
                        ? 'text-emerald-700'
                        : myCurrentBill.status === 'pending_verification'
                        ? 'text-amber-700'
                        : 'text-red-700'
                    }`}
                  >
                    {myCurrentBill.status === 'paid'
                      ? t('paidInFull')
                      : myCurrentBill.status === 'pending_verification'
                      ? t('utrUnderVerification')
                      : myCurrentBill.status === 'partial'
                      ? `${t('balanceLabel')} ${formatINR(myCurrentBill.totalAmount - myCurrentBill.amountPaid)}`
                      : `${t('dueLabel')} ${myCurrentBill.dueDate}`}
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-500 tabular-nums">
                  {formatINR(myCurrentBill.baseAmount)} + {formatINR(myCurrentBill.sinkingFund)}
                  {myCurrentBill.nonOccupancyCharge > 0
                    ? ` + NOC ${formatINR(myCurrentBill.nonOccupancyCharge)}`
                    : ''}
                  {myCurrentBill.paymentRef ? ` · Ref ${myCurrentBill.paymentRef}` : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {myCurrentBill.status !== 'paid' && (
                  <button
                    type="button"
                    onClick={() => onOpenPayment(myCurrentBill)}
                    className="min-h-[44px] px-4 rounded-xl bg-[#0F4C45] text-white text-xs font-semibold hover:bg-[#0A3732] transition-colors cursor-pointer"
                  >
                    {t('payUpiUtrBtn')}
                  </button>
                )}
                {myCurrentBill.receiptNo && (
                  <button
                    type="button"
                    onClick={() => onOpenReceipt(myCurrentBill)}
                    className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    {t('viewReceiptBtn')}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4-Column Building KPI Metric Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => onOpenFlatsWithFilter('owner_occupied')}
          className="text-left bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 hover:border-slate-300 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium">{t('kpiOwnerOccupied')}</span>
            <Building2 className="w-4 h-4 text-emerald-700 shrink-0" />
          </div>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900">
            {ownerCount}
            <span className="text-sm font-normal text-slate-400">/{totalFlats}</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">{t('kpiOwnerSub')}</p>
        </button>

        <button
          type="button"
          onClick={() => onOpenFlatsWithFilter('rented')}
          className="text-left bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 hover:border-slate-300 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium">{t('kpiOnRent')}</span>
            <Users className="w-4 h-4 text-amber-700 shrink-0" />
          </div>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900">
            {rentedCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">{t('kpiRentSub')}</p>
        </button>

        <button
          type="button"
          onClick={() => onOpenFlatsWithFilter('empty')}
          className="text-left bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 hover:border-slate-300 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium">{t('kpiEmptyFlats')}</span>
            <KeyRound className="w-4 h-4 text-slate-600 shrink-0" />
          </div>
          <p className="mt-2 font-display text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900">
            {emptyCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">{t('kpiEmptySub')}</p>
        </button>

        {/* KPI 4: Overall Society Net Fund — visible to BOTH Committee and Residents */}
        {isAdmin ? (
          <button
            type="button"
            onClick={() => onNavigate('billing', 'expenses')}
            className="text-left bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 hover:border-slate-300 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium">{t('kpiNetFund')}</span>
              <Landmark className="w-4 h-4 text-[#0F4C45] shrink-0" />
            </div>
            <p className="mt-2 font-display text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 truncate">
              {formatINR(overallNetFund)}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums truncate">
              {t('bankLabel')} {formatINR(overallBankBalance)} · {t('cashLabel')}{' '}
              {formatINR(overallCashBalance)}
            </p>
          </button>
        ) : (
          <div className="text-left bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium">{t('kpiNetFund')}</span>
              <Landmark className="w-4 h-4 text-[#0F4C45] shrink-0" />
            </div>
            <p className="mt-2 font-display text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 truncate">
              {formatINR(overallNetFund)}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums truncate">
              {t('bankLabel')} {formatINR(overallBankBalance)} · {t('cashLabel')}{' '}
              {formatINR(overallCashBalance)}
            </p>
          </div>
        )}
      </div>

      {/* Committee Action Alerts (Approvers: App Owner, Secretary, Treasurer) */}
      {canApprove &&
        (pendingPaymentsCount > 0 ||
          pendingExpensesCount > 0 ||
          pendingRequests.length > 0 ||
          pendingSubmissionsTotal > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {pendingPaymentsCount > 0 && (
              <div className="bg-white border border-amber-200 rounded-2xl p-5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-amber-800">{t('utrAwaitingTitle')}</p>
                  <p className="mt-1 text-sm text-slate-700 tabular-nums">
                    {pendingPaymentsCount} {t('utrAwaitingDesc')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('billing', 'bills')}
                  className="min-h-[44px] px-4 rounded-xl bg-amber-700 text-white text-xs font-semibold hover:bg-amber-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t('verifyNowBtn')}
                </button>
              </div>
            )}

            {pendingExpensesCount > 0 && (
              <div className="bg-white border border-amber-200 rounded-2xl p-5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-amber-800">
                    Expenses Awaiting Approval
                  </p>
                  <p className="mt-1 text-sm text-slate-700 tabular-nums">
                    {pendingExpensesCount} expense voucher(s) pending independent approval
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('billing', 'expenses')}
                  className="min-h-[44px] px-4 rounded-xl bg-amber-700 text-white text-xs font-semibold hover:bg-amber-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t('reviewBtn')}
                </button>
              </div>
            )}

            {pendingRequests.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-[#0F4C45]">{t('accessReqTitle')}</p>
                  <p className="mt-1 text-sm text-slate-700 tabular-nums">
                    {pendingRequests.length} {t('accessReqDesc')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('building')}
                  className="min-h-[44px] px-4 rounded-xl bg-[#0F4C45] text-white text-xs font-semibold hover:bg-[#0A3732] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t('reviewBtn')}
                </button>
              </div>
            )}

            {pendingSubmissionsTotal > 0 && (
              <div className="bg-white border border-amber-200 rounded-2xl p-5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-amber-800">
                    {t('pendingApprovalsAlertTitle')}
                  </p>
                  <p className="mt-1 text-sm text-slate-700 tabular-nums">
                    {pendingSubmissionsTotal} {t('pendingApprovalsAlertDesc')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(pendingChangeRequestsCount > 0 ? 'building' : 'notices')
                  }
                  className="min-h-[44px] px-4 rounded-xl bg-[#0F4C45] text-white text-xs font-semibold hover:bg-[#0A3732] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t('reviewBtn')}
                </button>
              </div>
            )}
          </div>
        )}

      {/* Two-Column Main Activity Area */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {isAdmin ? (
          /* Monthly Collection Progress & Arrears Spotlight (Committee & Accounting Staff Only) */
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  {currentMonthLabel} · {t('collectionAndArrearsTitle')}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {t('collectedOf')} {formatINR(totalCollected)} {t('ofWord')}{' '}
                  {formatINR(totalBilled)} · {t('totalArrearsLabel')}{' '}
                  <span className="font-semibold text-red-700">{formatINR(totalArrears)}</span>
                </p>
              </div>
              {monthBills.length > 0 && (
                <button
                  type="button"
                  onClick={() => exportBillsCsv(monthBills, currentMonth)}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('exportCsv')}</span>
                </button>
              )}
            </div>

            <div>
              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#0F4C45] transition-all duration-300"
                  style={{ width: `${Math.min(100, collectionPct)}%` }}
                />
              </div>
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
                <span>
                  {t('currentMonthCollected')}: {collectionPct}%
                </span>
                <span>
                  {t('monthBalance')}: {formatINR(Math.max(0, totalBilled - totalCollected))}
                </span>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between mb-3 gap-2">
                <h3 className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                  <span>
                    {t('topArrearsTitle')} ({allArrears.length} {t('flatsWord')})
                  </span>
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('billing', 'arrears')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F4C45] hover:underline whitespace-nowrap cursor-pointer"
                >
                  <span>{t('fullDefaulterReport')}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              {allArrears.length === 0 ? (
                <div className="py-5 flex items-center gap-2.5 text-sm text-emerald-700">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>{t('zeroArrearsMsg')}</span>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {allArrears.slice(0, 5).map((item) => (
                    <div
                      key={item.flatId}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">
                          <span className="font-mono font-bold mr-2">{item.flatId}</span>
                          {item.ownerName}
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                          <span className="font-semibold text-red-700">
                            {formatINR(item.totalArrears)}
                          </span>{' '}
                          · {item.unpaidMonthsCount}{' '}
                          {item.unpaidMonthsCount === 1
                            ? t('monthPendingSingle')
                            : t('monthsPendingPlural')}{' '}
                          ({t('sinceWord')} {item.oldestUnpaidMonth})
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onWhatsAppArrearsReminder(item)}
                          title={t('waArrearsTitle')}
                          className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-slate-200 text-emerald-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <MessageCircle className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenPayment(item.unpaidBills[0])}
                          className="min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                        >
                          {t('recordPayBtn')}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Regular Resident View: Overall Society Balance Only (Other Flats' Financial Data Hidden) */
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
                <Landmark className="w-4 h-4 text-[#0F4C45]" />
                {t('overallBalanceTitle')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">{t('residentOverallBalanceSub')}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="p-4 rounded-xl bg-[#E8F1EF]/60 border border-[#0F4C45]/20">
                <p className="text-xs text-slate-600">{t('kpiNetFund')}</p>
                <p className="mt-1.5 font-mono text-xl font-bold text-[#0F4C45] tabular-nums">
                  {formatINR(overallNetFund)}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <p className="text-xs text-slate-600">{t('societyBankAccount')}</p>
                <p className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums">
                  {formatINR(overallBankBalance)}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <p className="text-xs text-slate-600">{t('pettyCashInHand')}</p>
                <p className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums">
                  {formatINR(overallCashBalance)}
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-xs text-slate-500 leading-relaxed">{t('residentPiiHiddenNote')}</p>
                {formattedSyncTime && (
                  <p className="text-[11px] text-slate-400">
                    Cleared balances last synced at {formattedSyncTime}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onNavigate('billing', 'bills')}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-[#0F4C45] text-white text-xs font-semibold hover:bg-[#0A3732] whitespace-nowrap cursor-pointer"
              >
                <IndianRupee className="w-3.5 h-3.5" />
                <span>{t('navMyBills')}</span>
              </button>
            </div>
          </div>
        )}

        {/* Building Notice Board & Open Helpdesk Summary */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-[#0F4C45]" />
                {t('noticeBoardTitle')}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('notices')}
                className="text-xs font-semibold text-[#0F4C45] hover:underline whitespace-nowrap cursor-pointer"
              >
                {t('viewAllBtn')}
              </button>
            </div>

            {notices.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">{t('noNoticesYet')}</p>
            ) : (
              <div className="mt-4 divide-y divide-slate-100">
                {notices.slice(0, 3).map((notice) => (
                  <div key={notice.id} className="py-3 first:pt-0">
                    <p className="text-xs text-slate-500">
                      {getNoticeCategoryLabel(notice.category, lang)}
                      {notice.pinned ? ` · ${t('pinnedLabel')}` : ''}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-slate-900 leading-snug">
                      {notice.title}
                    </p>
                    <p className="mt-1 text-xs text-slate-600 line-clamp-2 leading-relaxed">
                      {notice.body}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('notices')}
            className="w-full min-h-[44px] px-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs font-medium text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-[#0F4C45]" />
              {t('helpdeskComplaints')}
            </span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {openComplaintsCount} {t('openCountLabel')}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
