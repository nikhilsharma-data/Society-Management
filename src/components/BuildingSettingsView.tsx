import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Check,
  ClipboardCheck,
  DatabaseBackup,
  Download,
  History,
  Lock,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserCog,
  UserMinus,
  UserX,
  X,
} from 'lucide-react';
import {
  DEFAULT_SOCIETY_NAME,
  computeArchivePreview,
  formatINR,
  getDisplaySocietyAddress,
  type AccessRequest,
  type AdminRecord,
  type ArchiveRecord,
  type AuditLogEntry,
  type BuildingConfig,
  type BuildingMember,
  type BuildingSummary,
  type ChangeRequest,
  type ChargeSchedule,
  type CommitteeRole,
  type Complaint,
  type Flat,
  type JournalEntry,
  type MaintenanceBill,
  type Notice,
  type PaymentReceipt,
  type SocietyExpense,
  type SocietyPayment,
  type StaffRole,
} from '../types/society';
import { ALLOW_DEV_DESTRUCTIVE_RESET } from '../lib/seedData';
import {
  approveBuildingAccessRequest,
  archiveOlderSocietyRecords,
  assignCommitteeRole,
  exportFullSocietyBackupJson,
  rejectBuildingAccessRequest,
  reviewResidentChangeRequest,
  revokeCommitteeRole,
  revokeMemberAccess,
  updateBuildingSettings,
} from '../lib/societyService';
import { PWAInstallButton } from './PWAInstallButton';
import { LanguageSwitcher } from './LanguageSwitcher';
import { useLanguage } from '../i18n/LanguageContext';
import {
  formatMonthLabelLocalized,
  getChangeRequestStatusLabel,
  getChangeRequestTypeLabel,
  getStaffRoleLabel,
} from '../i18n/translations';

interface BuildingSettingsViewProps {
  isAdmin: boolean;
  isAppOwner: boolean;
  canApprove: boolean;
  canApproveGovernance?: boolean;
  staffRole: StaffRole | null;
  currentUserUid: string;
  currentUserName: string;
  config: BuildingConfig | null;
  summary: BuildingSummary | null;
  flats: Flat[];
  bills: MaintenanceBill[];
  expenses: SocietyExpense[];
  payments?: SocietyPayment[];
  receipts?: PaymentReceipt[];
  journalEntries?: JournalEntry[];
  chargeSchedules?: ChargeSchedule[];
  auditLogs?: AuditLogEntry[];
  notices: Notice[];
  complaints: Complaint[];
  currentMonth: string;
  accessRequests: AccessRequest[];
  members: BuildingMember[];
  admins: AdminRecord[];
  changeRequests: ChangeRequest[];
  archives: ArchiveRecord[];
  committeeUids: string[];
  initializing: boolean;
  onResetToSaiMansarovar: () => void;
  onClearDummyDataStartFresh: () => Promise<void>;
}

export const BuildingSettingsView: React.FC<BuildingSettingsViewProps> = ({
  isAdmin,
  isAppOwner,
  canApprove,
  canApproveGovernance,
  staffRole,
  currentUserUid,
  currentUserName,
  config,
  summary,
  flats,
  bills,
  expenses,
  payments = [],
  receipts = [],
  journalEntries = [],
  chargeSchedules = [],
  auditLogs = [],
  notices,
  complaints,
  currentMonth,
  accessRequests,
  members,
  admins,
  changeRequests,
  archives,
  committeeUids,
  initializing,
  onResetToSaiMansarovar,
  onClearDummyDataStartFresh,
}) => {
  const { lang, t } = useLanguage();
  const [buildingName, setBuildingName] = useState(config?.buildingName || DEFAULT_SOCIETY_NAME);
  const [address, setAddress] = useState(getDisplaySocietyAddress(config?.address));
  const [registrationNo, setRegistrationNo] = useState(config?.registrationNo || '');
  const [secretaryName, setSecretaryName] = useState(config?.secretaryName || '');
  const [treasurerName, setTreasurerName] = useState(config?.treasurerName || '');
  const [publicPaymentInstructions, setPublicPaymentInstructions] = useState(
    config?.publicPaymentInstructions || ''
  );
  const [defaultMaintenanceAmount, setDefaultMaintenanceAmount] = useState(
    config?.defaultMaintenanceAmount ?? 2200
  );
  const [sinkingFundAmount, setSinkingFundAmount] = useState(config?.sinkingFundAmount ?? 500);
  const [repairFundAmount, setRepairFundAmount] = useState(config?.repairFundAmount ?? 0);
  const [applyNonOccupancyCharge, setApplyNonOccupancyCharge] = useState(
    config?.applyNonOccupancyCharge ?? false
  );
  const [nonOccupancyPercent, setNonOccupancyPercent] = useState(
    config?.nonOccupancyPercent ?? 10
  );
  const [openingBankBalance, setOpeningBankBalance] = useState(
    config?.openingBankBalance ?? 245000
  );
  const [openingCashBalance, setOpeningCashBalance] = useState(
    config?.openingCashBalance ?? 18500
  );
  const [upiId, setUpiId] = useState(config?.upiId || '');
  const [bankName, setBankName] = useState(config?.bankName || '');
  const [accountNumber, setAccountNumber] = useState(config?.accountNumber || '');
  const [ifscCode, setIfscCode] = useState(config?.ifscCode || '');
  const allowGovernance = canApproveGovernance ?? canApprove;
  const isOpeningBalanceLocked = Boolean(config?.openingBalanceLockedAt);
  const [lockOpeningOnSave, setLockOpeningOnSave] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmClearFresh, setConfirmClearFresh] = useState(false);
  const [clearFreshSuccess, setClearFreshSuccess] = useState(false);

  // Committee Role Assignment state (App Owner only)
  const [selectedMemberUid, setSelectedMemberUid] = useState('');
  const [selectedRole, setSelectedRole] = useState<CommitteeRole>('secretary');
  const [roleBusy, setRoleBusy] = useState(false);

  // Resident Change Request Review state
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [busyChangeReqId, setBusyChangeReqId] = useState<string | null>(null);

  // Archive & Backup Center state (Non-Destructive Snapshot Only)
  const [backupBusy, setBackupBusy] = useState(false);
  const [cutoffMonth, setCutoffMonth] = useState(currentMonth);
  const [archiveLabel, setArchiveLabel] = useState(`Snapshot before ${currentMonth}`);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [archiveFeedback, setArchiveFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!config) return;
    setBuildingName(config.buildingName);
    setAddress(getDisplaySocietyAddress(config.address));
    setRegistrationNo(config.registrationNo);
    setSecretaryName(config.secretaryName);
    setTreasurerName(config.treasurerName || '');
    setPublicPaymentInstructions(config.publicPaymentInstructions || '');
    setDefaultMaintenanceAmount(config.defaultMaintenanceAmount ?? 2200);
    setSinkingFundAmount(config.sinkingFundAmount ?? 500);
    setRepairFundAmount(config.repairFundAmount ?? 0);
    setApplyNonOccupancyCharge(Boolean(config.applyNonOccupancyCharge));
    setNonOccupancyPercent(config.nonOccupancyPercent ?? 10);
    setOpeningBankBalance(config.openingBankBalance ?? 0);
    setOpeningCashBalance(config.openingCashBalance ?? 0);
    setUpiId(config.upiId);
    setBankName(config.bankName);
    setAccountNumber(config.accountNumber);
    setIfscCode(config.ifscCode);
  }, [config]);

  const pendingRequests = accessRequests.filter((r) => r.status === 'pending');
  const activeMembers = members.filter((m) => m.status === 'approved');
  const assignableMembers = activeMembers.filter((m) => m.uid !== currentUserUid);

  const pendingChangeRequests = useMemo(
    () =>
      changeRequests
        .filter((r) => r.status === 'pending_approval')
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)),
    [changeRequests]
  );

  const archivePreview = useMemo(
    () => computeArchivePreview(bills, expenses, cutoffMonth),
    [bills, expenses, cutoffMonth]
  );

  const sortedArchives = useMemo(
    () => [...archives].sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)),
    [archives]
  );

  const sortedAuditLogs = useMemo(
    () =>
      [...auditLogs]
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0))
        .slice(0, 25),
    [auditLogs]
  );

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canApprove && !allowGovernance) return;
    setSaving(true);
    setSaved(false);
    setSettingsError(null);
    try {
      await updateBuildingSettings(
        {
          buildingName,
          address,
          registrationNo,
          totalFlats: 56,
          defaultMaintenanceAmount,
          sinkingFundAmount,
          repairFundAmount,
          applyNonOccupancyCharge,
          nonOccupancyPercent,
          openingBankBalance,
          openingCashBalance,
          openingBalanceLockedAt: config?.openingBalanceLockedAt || '',
          openingBalanceLockedByUid: config?.openingBalanceLockedByUid || '',
          upiId,
          upiPayeeName: buildingName,
          publicPaymentInstructions,
          allowBankTransferDisplay: false,
          bankName,
          accountNumber,
          ifscCode,
          secretaryName,
          treasurerName,
          initialized: config?.initialized ?? true,
          committeeUids: config?.committeeUids ?? committeeUids,
        },
        flats,
        bills,
        expenses,
        currentMonth,
        { uid: currentUserUid, name: currentUserName, role: staffRole },
        payments,
        journalEntries,
        { lockOpeningBalances: lockOpeningOnSave }
      );
      setLockOpeningOnSave(false);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : 'Unable to save society settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async (req: AccessRequest) => {
    if (!allowGovernance) return;
    setBusyUid(req.uid);
    try {
      const flatBills = bills.filter((b) => b.flatId === req.requestedFlatId);
      const targetFlat = flats.find((f) => f.flatNumber === req.requestedFlatId) || null;
      await approveBuildingAccessRequest(req, committeeUids, flatBills, targetFlat, {
        uid: currentUserUid,
        name: currentUserName,
        role: staffRole,
      });
    } finally {
      setBusyUid(null);
    }
  };

  const handleReject = async (req: AccessRequest) => {
    if (!allowGovernance) return;
    setBusyUid(req.uid);
    try {
      await rejectBuildingAccessRequest(req);
    } finally {
      setBusyUid(null);
    }
  };

  const handleRevoke = async (member: BuildingMember) => {
    if (!allowGovernance) return;
    setBusyUid(member.uid);
    try {
      const flatBills = bills.filter((b) => b.flatId === member.flatId);
      const targetFlat = flats.find((f) => f.flatNumber === member.flatId) || null;
      await revokeMemberAccess(member, flatBills, targetFlat, {
        uid: currentUserUid,
        name: currentUserName,
        role: staffRole,
      });
    } finally {
      setBusyUid(null);
    }
  };

  const handleAssignRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAppOwner || !selectedMemberUid) return;
    const member = assignableMembers.find((m) => m.uid === selectedMemberUid);
    if (!member) return;

    setRoleBusy(true);
    try {
      await assignCommitteeRole(
        {
          uid: member.uid,
          email: member.email,
          name: member.name,
          role: selectedRole,
        },
        currentUserUid,
        admins,
        {
          flats,
          bills,
          expenses,
          notices,
          complaints,
          members,
          accessRequests,
          changeRequests,
          archives,
          payments,
          receipts,
          journalEntries,
          chargeSchedules,
          auditLogs,
        },
        currentUserName
      );
      setSelectedMemberUid('');
    } finally {
      setRoleBusy(false);
    }
  };

  const handleRemoveRole = async (targetUid: string) => {
    if (!isAppOwner) return;
    setRoleBusy(true);
    try {
      await revokeCommitteeRole(
        targetUid,
        currentUserUid,
        admins,
        {
          flats,
          bills,
          expenses,
          notices,
          complaints,
          members,
          accessRequests,
          changeRequests,
          archives,
          payments,
          receipts,
          journalEntries,
          chargeSchedules,
          auditLogs,
        },
        currentUserName
      );
    } finally {
      setRoleBusy(false);
    }
  };

  const handleReviewChangeReq = async (
    req: ChangeRequest,
    decision: 'approved' | 'rejected'
  ) => {
    if (!allowGovernance) return;
    setBusyChangeReqId(req.requestId);
    try {
      await reviewResidentChangeRequest(
        req,
        decision,
        reviewNotes[req.requestId] || '',
        { uid: currentUserUid, name: currentUserName },
        flats
      );
      setReviewNotes((prev) => {
        const next = { ...prev };
        delete next[req.requestId];
        return next;
      });
    } finally {
      setBusyChangeReqId(null);
    }
  };

  const handleDownloadFullBackup = async () => {
    setBackupBusy(true);
    try {
      await exportFullSocietyBackupJson({
        config,
        summary,
        flats,
        bills,
        payments,
        receipts,
        expenses,
        journalEntries,
        chargeSchedules,
        auditLogs,
        notices,
        complaints,
        members,
        accessRequests,
        changeRequests,
        archives,
        admins,
      });
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRunNonDestructiveSnapshot = async () => {
    if (!canApprove) return;
    setArchiveBusy(true);
    setArchiveFeedback(null);
    try {
      await archiveOlderSocietyRecords({
        cutoffMonth,
        label: archiveLabel.trim() || `Snapshot before ${cutoffMonth}`,
        actorUid: currentUserUid,
        actorName: currentUserName,
        actorRole: staffRole || 'committee',
        committeeUids,
        allBills: bills,
        allExpenses: expenses,
      });
      setArchiveFeedback(
        'Non-destructive period snapshot saved & exported. All historical financial records remain intact.'
      );
      setTimeout(() => setArchiveFeedback(null), 5000);
    } catch (err) {
      setArchiveFeedback(err instanceof Error ? err.message : 'Unable to save snapshot.');
    } finally {
      setArchiveBusy(false);
    }
  };

  const hasEligibleArchiveRecords =
    archivePreview.eligibleBills.length > 0 || archivePreview.eligibleExpenses.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
            {t('settingsTitle')}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{t('settingsSub')}</p>
        </div>
        {staffRole && (
          <p className="text-xs font-semibold text-[#0F4C45] shrink-0">
            {getStaffRoleLabel(staffRole, lang)}
          </p>
        )}
      </div>

      {/* Prominent 3-Language Switcher for Residents & Committee */}
      <LanguageSwitcher variant="card" />

      {/* Android PWA Install Banner */}
      <PWAInstallButton variant="card" />

      {/* ==================== APP OWNER ONLY: COMMITTEE & ACCOUNTING ROLE ACCESS ==================== */}
      {isAppOwner && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <UserCog className="w-4 h-4 text-[#0F4C45]" />
              <span>{t('roleMgmtTitle')}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">{t('roleMgmtSub')}</p>
          </div>

          <form
            onSubmit={handleAssignRole}
            className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end p-4 rounded-xl bg-slate-50 border border-slate-200/80"
          >
            <div className="sm:col-span-6">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('assignFromMembersLabel')}
              </label>
              <select
                value={selectedMemberUid}
                onChange={(e) => setSelectedMemberUid(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900"
              >
                <option value="">{t('selectMemberPlaceholder')}</option>
                {assignableMembers.map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {m.flatId} · {m.name} ({m.email})
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('assignRoleLabel')}
              </label>
              <select
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value as CommitteeRole)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900"
              >
                <option value="secretary">{t('roleSecretaryLabel')}</option>
                <option value="treasurer">{t('roleTreasurerLabel')}</option>
                <option value="accountant">{t('roleAccountantLabel')}</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <button
                type="submit"
                disabled={roleBusy || !selectedMemberUid}
                className="w-full min-h-[44px] px-4 rounded-xl bg-[#0F4C45] text-white text-xs font-semibold hover:bg-[#0A3732] disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {roleBusy ? t('assigningRoleBtn') : t('assignRoleBtn')}
              </button>
            </div>
          </form>

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-700">
              {t('activeRolesTitle')} ({admins.length})
            </h3>
            {admins.length === 0 ? (
              <p className="text-xs text-slate-500 leading-relaxed">{t('noAssignedRolesMsg')}</p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {admins.map((adm) => {
                  const normalizedRole: CommitteeRole =
                    adm.role === 'treasurer'
                      ? 'treasurer'
                      : adm.role === 'accountant'
                      ? 'accountant'
                      : 'secretary';
                  const isApprover =
                    normalizedRole === 'secretary' || normalizedRole === 'treasurer';
                  return (
                    <div
                      key={adm.uid}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {adm.name} ·{' '}
                          <span className="text-[#0F4C45]">
                            {getStaffRoleLabel(normalizedRole, lang)}
                          </span>
                        </p>
                        <p className="text-xs text-slate-500 truncate">{adm.email}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {isApprover ? t('rolePermApprover') : t('rolePermAccountant')}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={roleBusy}
                        onClick={() => handleRemoveRole(adm.uid)}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-slate-200 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                        <span>{t('removeRoleBtn')}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== COMMITTEE STAFF: RESIDENT CHANGE REQUESTS APPROVAL QUEUE ==================== */}
      {isAdmin && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-[#0F4C45]" />
              <span>
                {t('changeRequestsQueueTitle')} ({pendingChangeRequests.length})
              </span>
            </h2>
            {!allowGovernance && (
              <span className="text-xs text-amber-800">Secretary / App Owner approval required</span>
            )}
          </div>

          {pendingChangeRequests.length === 0 ? (
            <p className="text-xs text-slate-500">{t('noPendingChangeReqsMsg')}</p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {pendingChangeRequests.map((cr) => (
                <div key={cr.requestId} className="p-4 space-y-2.5 bg-white">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500">
                        <span className="font-mono font-bold text-[#0F4C45]">{cr.flatId}</span> ·{' '}
                        {cr.residentName} · {getChangeRequestTypeLabel(cr.requestType, lang)}
                      </p>
                      <p className="text-sm font-semibold text-slate-900 mt-0.5">{cr.summary}</p>
                    </div>
                    <span className="text-xs font-semibold text-amber-700 shrink-0">
                      {getChangeRequestStatusLabel(cr.status, lang)}
                    </span>
                  </div>

                  {cr.proposedVehicleNumbers.length > 0 && (
                    <p className="text-xs font-mono text-slate-800 bg-slate-50 border border-slate-200/70 rounded-lg px-3 py-1.5">
                      {cr.proposedVehicleNumbers.join(', ')}
                    </p>
                  )}
                  {cr.details && <p className="text-xs text-slate-600">{cr.details}</p>}

                  {allowGovernance && (
                    <div className="pt-1 space-y-2">
                      <input
                        type="text"
                        maxLength={300}
                        value={reviewNotes[cr.requestId] || ''}
                        onChange={(e) =>
                          setReviewNotes((prev) => ({
                            ...prev,
                            [cr.requestId]: e.target.value,
                          }))
                        }
                        placeholder={t('reviewNotePlaceholder')}
                        className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs text-slate-900"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busyChangeReqId === cr.requestId}
                          onClick={() => handleReviewChangeReq(cr, 'approved')}
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-[#0F4C45] text-white text-xs font-semibold hover:bg-[#0A3732] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{t('approveApplyBtn')}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyChangeReqId === cr.requestId}
                          onClick={() => handleReviewChangeReq(cr, 'rejected')}
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-slate-200 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>{t('rejectReqBtn')}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== COMMITTEE PRIVATE MEMBER ACCESS CONTROL ==================== */}
      {isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Pending Access Requests */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <h2 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#0F4C45]" />
              {t('pendingVerifyTitle')} ({pendingRequests.length})
            </h2>

            {!allowGovernance && pendingRequests.length > 0 && (
              <p className="text-xs text-amber-800">Secretary / App Owner approval required</p>
            )}

            {pendingRequests.length === 0 ? (
              <p className="text-xs text-slate-500 leading-relaxed">{t('noPendingVerifyMsg')}</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {pendingRequests.map((req) => (
                  <div key={req.uid} className="py-3.5 first:pt-0 space-y-2.5">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {req.name} ·{' '}
                        <span className="font-mono text-[#0F4C45]">{req.requestedFlatId}</span>
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {req.memberType === 'owner' ? t('flatOwnerOption') : t('tenantOption')} ·{' '}
                        {req.phone} · {req.email}
                      </p>
                      {req.note && (
                        <p className="text-xs text-slate-600 mt-1 italic">&ldquo;{req.note}&rdquo;</p>
                      )}
                    </div>
                    {allowGovernance && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busyUid === req.uid}
                          onClick={() => handleApprove(req)}
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-[#0F4C45] text-white text-xs font-semibold hover:bg-[#0A3732] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>
                            {t('approveLinkBtn')} {req.requestedFlatId}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={busyUid === req.uid}
                          onClick={() => handleReject(req)}
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-slate-200 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                        >
                          <UserX className="w-3.5 h-3.5" />
                          <span>{t('declineBtn')}</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Approved Resident Accounts */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <h2 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              {t('approvedMembersTitle')} ({activeMembers.length})
            </h2>

            {activeMembers.length === 0 ? (
              <p className="text-xs text-slate-500 leading-relaxed">{t('noMembersYetMsg')}</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {activeMembers.map((m) => (
                  <div
                    key={m.uid}
                    className="py-3 first:pt-0 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        <span className="font-mono text-[#0F4C45] mr-1.5">{m.flatId}</span>
                        {m.name}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {m.memberType === 'owner' ? t('flatOwnerOption') : t('tenantOption')} ·{' '}
                        {m.email}
                      </p>
                    </div>
                    {allowGovernance && (
                      <button
                        type="button"
                        disabled={busyUid === m.uid}
                        onClick={() => handleRevoke(m)}
                        className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-xl border border-slate-200 text-xs font-medium text-red-700 hover:bg-red-50 shrink-0 whitespace-nowrap cursor-pointer"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                        <span>{t('revokeBtn')}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== ARCHIVE & BACKUP CENTER (COMMITTEE STAFF) ==================== */}
      {isAdmin && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <Archive className="w-4 h-4 text-[#0F4C45]" />
              <span>{t('archiveCenterTitle')}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">{t('archiveCenterSub')}</p>
          </div>

          {/* 1. Full Society Backup (JSON) */}
          <div className="p-4 rounded-xl bg-[#F6F8F7] border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
                <DatabaseBackup className="w-4 h-4 text-[#0F4C45]" />
                <span>{t('fullBackupTitle')}</span>
              </h3>
              <p className="text-xs text-slate-600 mt-1">{t('fullBackupDesc')}</p>
            </div>
            <button
              type="button"
              disabled={backupBusy}
              onClick={handleDownloadFullBackup}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#0F4C45] text-white text-xs font-semibold hover:bg-[#0A3732] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{backupBusy ? t('downloadingBackupBtn') : t('downloadFullBackupBtn')}</span>
            </button>
          </div>

          {/* 2. Archive Older Settled Records (Cutoff Month + Safe Opening Balance Rollover) */}
          <div className="p-4 sm:p-5 rounded-xl border border-slate-200 space-y-4">
            <h3 className="font-display text-sm font-bold text-slate-900">
              {t('archiveOlderTitle')}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('cutoffMonthLabel')}
                </label>
                <input
                  type="month"
                  value={cutoffMonth}
                  onChange={(e) => {
                    const next = e.target.value;
                    setCutoffMonth(next);
                    setArchiveLabel(`Snapshot before ${next}`);
                  }}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm font-mono text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('archivePeriodLabel')}
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={archiveLabel}
                  onChange={(e) => setArchiveLabel(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                />
              </div>
            </div>

            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              <strong>Non-Destructive Audit Snapshot:</strong> Exporting a period snapshot downloads
              JSON & CSV files and records an immutable summary in Firestore without deleting any
              historical bills, expenses, receipts, or ledger journals.
            </div>

            {/* Live Archive Preview Metrics */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                <p className="text-slate-500">{t('eligiblePaidBillsLabel')}</p>
                <p className="mt-1 font-mono text-sm font-bold text-slate-900 tabular-nums">
                  {archivePreview.eligibleBills.length} · {formatINR(archivePreview.totalCollected)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                <p className="text-slate-500">{t('eligibleExpensesLabel')}</p>
                <p className="mt-1 font-mono text-sm font-bold text-slate-900 tabular-nums">
                  {archivePreview.eligibleExpenses.length} ·{' '}
                  {formatINR(archivePreview.bankExpenses + archivePreview.cashExpenses)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                <p className="text-slate-500">{t('unpaidPreservedLabel')}</p>
                <p className="mt-1 font-mono text-sm font-bold text-emerald-700 tabular-nums">
                  {archivePreview.skippedUnpaidBillsCount}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                <p className="text-slate-500">Period Net Flow</p>
                <p className="mt-1 font-mono text-xs font-bold text-slate-900 tabular-nums">
                  {t('bankLabel')} {archivePreview.netDeltaBank >= 0 ? '+' : ''}
                  {formatINR(archivePreview.netDeltaBank)} · {t('cashLabel')}{' '}
                  {archivePreview.netDeltaCash >= 0 ? '+' : ''}
                  {formatINR(archivePreview.netDeltaCash)}
                </p>
              </div>
            </div>

            {!hasEligibleArchiveRecords && (
              <p className="text-xs text-slate-500">{t('noOldRecordsEligible')}</p>
            )}

            {archiveFeedback && (
              <p className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
                <Check className="w-4 h-4 shrink-0" />
                <span>{archiveFeedback}</span>
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={!canApprove || archiveBusy || !hasEligibleArchiveRecords}
                onClick={handleRunNonDestructiveSnapshot}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-[#0F4C45] text-white text-xs font-semibold hover:bg-[#0A3732] disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>
                  {archiveBusy ? t('archivingBusyBtn') : 'Save & Download Period Snapshot'}
                </span>
              </button>
              {!canApprove && (
                <span className="text-xs text-amber-800">
                  Treasurer or App Owner approval required to record fiscal snapshots
                </span>
              )}
            </div>
          </div>

          {/* 3. Past Archives Audit Log */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-700">
              {t('pastArchivesTitle')} ({sortedArchives.length})
            </h3>
            {sortedArchives.length === 0 ? (
              <p className="text-xs text-slate-500">{t('noPastArchivesMsg')}</p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {sortedArchives.map((arch) => (
                  <div
                    key={arch.archiveId}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900">
                        {arch.label}{' '}
                        <span className="font-normal text-slate-500">
                          ({formatMonthLabelLocalized(arch.cutoffMonth, lang)})
                        </span>
                      </p>
                      <p className="text-slate-500 tabular-nums mt-0.5">
                        {arch.billsCount} {t('tabMonthlyBills')} ({formatINR(arch.totalCollected)})
                        · {arch.expensesCount} {t('tabExpenses')} (
                        {formatINR(arch.bankExpenses + arch.cashExpenses)}) · {arch.archivedByName}
                      </p>
                    </div>
                    <span
                      className={`font-semibold shrink-0 ${
                        arch.purged ? 'text-emerald-700' : 'text-slate-600'
                      }`}
                    >
                      {arch.purged ? t('purgedTag') : t('exportOnlyTag')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Building Configuration (Split Public Profile + Committee-Only Private Bank & Rates) */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              {t('societyRatesTitle')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{t('societyRatesSub')}</p>
          </div>
          {isAdmin && !canApprove && !allowGovernance && (
            <span className="text-xs text-amber-800">{t('approverOnlyHint')}</span>
          )}
          {isAdmin && allowGovernance && !canApprove && (
            <span className="text-xs text-slate-600">
              Secretary scope: Society profile &amp; public UPI settings editable
            </span>
          )}
          {isAdmin && canApprove && !allowGovernance && (
            <span className="text-xs text-slate-600">
              Treasurer scope: Rates, bank account &amp; opening balances editable
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('societyNameField')}
            </label>
            <input
              type="text"
              required
              disabled={!allowGovernance}
              maxLength={80}
              value={buildingName}
              onChange={(e) => setBuildingName(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 disabled:bg-slate-50"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('societyAddressField')}
            </label>
            <input
              type="text"
              required
              disabled={!allowGovernance}
              maxLength={200}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('regNoField')}
            </label>
            <input
              type="text"
              disabled={!allowGovernance}
              maxLength={60}
              value={registrationNo}
              onChange={(e) => setRegistrationNo(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono text-slate-900 disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('officialUpiLabel')}
            </label>
            <input
              type="text"
              disabled={!allowGovernance}
              maxLength={100}
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono text-slate-900 disabled:bg-slate-50"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Public Resident Payment Instructions
            </label>
            <input
              type="text"
              disabled={!allowGovernance}
              maxLength={400}
              value={publicPaymentInstructions}
              onChange={(e) => setPublicPaymentInstructions(e.target.value)}
              placeholder="e.g., Pay via UPI and enter the 12-digit UTR reference in My Bills."
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 disabled:bg-slate-50"
            />
          </div>

          {/* Private Committee-Only Operational, Rate, Opening Ledger & Bank Configuration */}
          {isAdmin && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('secretaryField')}
                </label>
                <input
                  type="text"
                  disabled={!canApprove}
                  maxLength={80}
                  value={secretaryName}
                  onChange={(e) => setSecretaryName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Treasurer Name
                </label>
                <input
                  type="text"
                  disabled={!canApprove}
                  maxLength={80}
                  value={treasurerName}
                  onChange={(e) => setTreasurerName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('equalMaintField')}
                </label>
                <input
                  type="number"
                  disabled={!canApprove}
                  min={0}
                  max={100000}
                  value={defaultMaintenanceAmount}
                  onChange={(e) => setDefaultMaintenanceAmount(Number(e.target.value) || 0)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono tabular-nums text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('sinkingFundLabel')}
                </label>
                <input
                  type="number"
                  disabled={!canApprove}
                  min={0}
                  max={50000}
                  value={sinkingFundAmount}
                  onChange={(e) => setSinkingFundAmount(Number(e.target.value) || 0)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono tabular-nums text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Repair & Maintenance Fund (INR)
                </label>
                <input
                  type="number"
                  disabled={!canApprove}
                  min={0}
                  max={50000}
                  value={repairFundAmount}
                  onChange={(e) => setRepairFundAmount(Number(e.target.value) || 0)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono tabular-nums text-slate-900 disabled:bg-slate-50"
                />
              </div>

              <div className="sm:col-span-2 p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canApprove}
                    checked={applyNonOccupancyCharge}
                    onChange={(e) => setApplyNonOccupancyCharge(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-[#0F4C45]"
                  />
                  <span>
                    {t('applyNocLabel')} (Rented non-exempt flats only; never empty flats)
                  </span>
                </label>
                <div className="flex items-center gap-2 shrink-0">
                  <label className="text-xs text-slate-600">{t('nocRateLabel')}:</label>
                  <input
                    type="number"
                    disabled={!canApprove || !applyNonOccupancyCharge}
                    min={0}
                    max={10}
                    value={nonOccupancyPercent}
                    onChange={(e) =>
                      setNonOccupancyPercent(
                        Math.max(0, Math.min(10, Number(e.target.value) || 0))
                      )
                    }
                    className="w-20 min-h-[40px] px-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono tabular-nums text-slate-900 disabled:bg-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('openingBankField')} {isOpeningBalanceLocked ? '(Locked)' : ''}
                </label>
                <input
                  type="number"
                  disabled={!canApprove || isOpeningBalanceLocked}
                  min={-10000000}
                  max={100000000}
                  value={openingBankBalance}
                  onChange={(e) => setOpeningBankBalance(Number(e.target.value) || 0)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono tabular-nums text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('openingCashField')} {isOpeningBalanceLocked ? '(Locked)' : ''}
                </label>
                <input
                  type="number"
                  disabled={!canApprove || isOpeningBalanceLocked}
                  min={-1000000}
                  max={10000000}
                  value={openingCashBalance}
                  onChange={(e) => setOpeningCashBalance(Number(e.target.value) || 0)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono tabular-nums text-slate-900 disabled:bg-slate-50"
                />
              </div>

              <div className="sm:col-span-2">
                {isOpeningBalanceLocked ? (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Opening balances are permanently locked as of{' '}
                      <strong>{config?.openingBalanceLockedAt?.slice(0, 10)}</strong>. Future
                      corrections require an auditable adjustment journal entry.
                    </span>
                  </div>
                ) : (
                  canApprove && (
                    <label className="flex items-center gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={lockOpeningOnSave}
                        onChange={(e) => setLockOpeningOnSave(e.target.checked)}
                        className="w-4 h-4 accent-[#0F4C45]"
                      />
                      <span>
                        Lock opening bank &amp; cash balances permanently on save (also locks
                        automatically once the opening balance journal is posted).
                      </span>
                    </label>
                  )
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('bankNameField')} (Committee-Only)
                </label>
                <input
                  type="text"
                  disabled={!canApprove}
                  maxLength={100}
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('accountNoField')} (Committee-Only)
                </label>
                <input
                  type="text"
                  disabled={!canApprove}
                  maxLength={40}
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('ifscField')} (Committee-Only)
                </label>
                <input
                  type="text"
                  disabled={!canApprove}
                  maxLength={20}
                  value={ifscCode}
                  onChange={(e) => setIfscCode(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono uppercase text-slate-900 disabled:bg-slate-50"
                />
              </div>
            </>
          )}
        </div>

        {settingsError && (
          <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
            {settingsError}
          </p>
        )}

        {(canApprove || allowGovernance) && (
          <div className="pt-2 flex items-center justify-between gap-4">
            {saved ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                <Check className="w-4 h-4" />
                {t('settingsSavedMsg')}
              </span>
            ) : (
              <span className="text-xs text-slate-500">{t('settingsSyncHint')}</span>
            )}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-[#0F4C45] text-white text-sm font-semibold hover:bg-[#0A3732] disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? t('savingBtn') : t('saveSettingsBtn')}</span>
            </button>
          </div>
        )}
      </form>

      {/* Immutable Governance & Financial Audit Log (Committee Staff Only) */}
      {isAdmin && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
            <History className="w-4 h-4 text-[#0F4C45]" />
            <span>Immutable Audit Trail ({sortedAuditLogs.length})</span>
          </h2>
          {sortedAuditLogs.length === 0 ? (
            <p className="text-xs text-slate-500">
              Audit events (role changes, payment verifications, expense approvals, config changes,
              and snapshots) will be recorded permanently here.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {sortedAuditLogs.map((log) => (
                <div key={log.logId} className="p-3 bg-white text-xs space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{log.summary}</span>
                    <span className="font-mono text-[10px] text-slate-400 shrink-0 uppercase">
                      {log.eventType}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {log.actorName} ({log.actorRole}) · {log.targetType}/{log.targetId}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Production Data Protection Notice vs. Dev-Only Destructive Reset Tools */}
      {isAppOwner && !ALLOW_DEV_DESTRUCTIVE_RESET && (
        <div className="bg-white border border-emerald-200 rounded-2xl p-5 flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900">
              Production Data Protection Active
            </h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Destructive database wipe, clear-all-data, and purge controls are disabled in
              production builds to protect society financial records and audit history.
            </p>
          </div>
        </div>
      )}

      {isAppOwner && ALLOW_DEV_DESTRUCTIVE_RESET && (
        <>
          <div className="bg-white border border-red-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  {t('clearFreshTitle')} (Dev Only)
                </h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  {t('clearFreshDesc')}
                </p>
              </div>

              {!confirmClearFresh && (
                <button
                  type="button"
                  disabled={initializing}
                  onClick={() => {
                    setConfirmClearFresh(true);
                    setClearFreshSuccess(false);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl border border-red-200 bg-red-50 text-xs font-semibold text-red-800 hover:bg-red-100 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t('clearFreshBtn')}</span>
                </button>
              )}
            </div>

            {clearFreshSuccess && (
              <p className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
                <Check className="w-4 h-4 shrink-0" />
                <span>{t('clearFreshSuccessMsg')}</span>
              </p>
            )}

            {confirmClearFresh && (
              <div className="p-4 rounded-xl bg-red-50 border border-red-200 space-y-3">
                <p className="text-xs text-red-900 leading-relaxed">{t('clearFreshWarning')}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={initializing}
                    onClick={() => setConfirmClearFresh(false)}
                    className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 cursor-pointer"
                  >
                    {t('cancelBtn')}
                  </button>
                  <button
                    type="button"
                    disabled={initializing}
                    onClick={async () => {
                      await onClearDummyDataStartFresh();
                      setConfirmClearFresh(false);
                      setClearFreshSuccess(true);
                      setTimeout(() => setClearFreshSuccess(false), 5000);
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-red-700 text-white text-xs font-semibold hover:bg-red-800 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                  >
                    {initializing ? t('clearingFreshBtn') : t('confirmClearFreshBtn')}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                {t('resetSampleTitle')} (Dev Only)
              </h3>
              <p className="text-xs text-slate-500 mt-1">{t('resetSampleDesc')}</p>
            </div>

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t('reinitBtn')}</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 cursor-pointer"
                >
                  {t('cancelBtn')}
                </button>
                <button
                  type="button"
                  disabled={initializing}
                  onClick={() => {
                    setConfirmReset(false);
                    onResetToSaiMansarovar();
                  }}
                  className="min-h-[40px] px-4 rounded-xl bg-red-700 text-white text-xs font-semibold hover:bg-red-800 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  {initializing ? t('rebuildingBtn') : t('confirmWipeBtn')}
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

