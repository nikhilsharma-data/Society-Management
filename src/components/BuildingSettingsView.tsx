import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Check,
  ClipboardCheck,
  DatabaseBackup,
  Download,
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
  type BuildingConfig,
  type BuildingMember,
  type BuildingSummary,
  type ChangeRequest,
  type CommitteeRole,
  type Complaint,
  type Flat,
  type MaintenanceBill,
  type Notice,
  type SocietyExpense,
  type StaffRole,
} from '../types/society';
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
  staffRole: StaffRole | null;
  currentUserUid: string;
  currentUserName: string;
  config: BuildingConfig | null;
  summary: BuildingSummary | null;
  flats: Flat[];
  bills: MaintenanceBill[];
  expenses: SocietyExpense[];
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
  staffRole,
  currentUserUid,
  currentUserName,
  config,
  summary,
  flats,
  bills,
  expenses,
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
  const [defaultMaintenanceAmount, setDefaultMaintenanceAmount] = useState(
    config?.defaultMaintenanceAmount ?? 2200
  );
  const [sinkingFundAmount, setSinkingFundAmount] = useState(config?.sinkingFundAmount ?? 500);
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
  const [upiId, setUpiId] = useState(config?.upiId || 'saimansarovar.chs@sbi');
  const [bankName, setBankName] = useState(config?.bankName || 'State Bank of India');
  const [accountNumber, setAccountNumber] = useState(config?.accountNumber || '');
  const [ifscCode, setIfscCode] = useState(config?.ifscCode || '');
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

  // Archive & Backup Center state
  const [backupBusy, setBackupBusy] = useState(false);
  const [cutoffMonth, setCutoffMonth] = useState(currentMonth);
  const [archiveLabel, setArchiveLabel] = useState(`Before ${currentMonth}`);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [archiveFeedback, setArchiveFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!config) return;
    setBuildingName(config.buildingName);
    setAddress(getDisplaySocietyAddress(config.address));
    setRegistrationNo(config.registrationNo);
    setSecretaryName(config.secretaryName);
    setDefaultMaintenanceAmount(config.defaultMaintenanceAmount ?? 2200);
    setSinkingFundAmount(config.sinkingFundAmount ?? 500);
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

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    try {
      await updateBuildingSettings(
        {
          buildingName,
          address,
          registrationNo,
          totalFlats: 56,
          defaultMaintenanceAmount,
          sinkingFundAmount,
          applyNonOccupancyCharge,
          nonOccupancyPercent,
          openingBankBalance,
          openingCashBalance,
          upiId,
          bankName,
          accountNumber,
          ifscCode,
          secretaryName,
          initialized: config?.initialized ?? true,
          committeeUids: config?.committeeUids ?? committeeUids,
        },
        flats,
        bills,
        expenses,
        currentMonth
      );
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async (req: AccessRequest) => {
    if (!canApprove) return;
    setBusyUid(req.uid);
    try {
      const flatBills = bills.filter((b) => b.flatId === req.requestedFlatId);
      await approveBuildingAccessRequest(req, committeeUids, flatBills);
    } finally {
      setBusyUid(null);
    }
  };

  const handleReject = async (req: AccessRequest) => {
    if (!canApprove) return;
    setBusyUid(req.uid);
    try {
      await rejectBuildingAccessRequest(req);
    } finally {
      setBusyUid(null);
    }
  };

  const handleRevoke = async (member: BuildingMember) => {
    if (!canApprove) return;
    setBusyUid(member.uid);
    try {
      const flatBills = bills.filter((b) => b.flatId === member.flatId);
      await revokeMemberAccess(member, flatBills);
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
        }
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
      await revokeCommitteeRole(targetUid, currentUserUid, admins, {
        flats,
        bills,
        expenses,
        notices,
        complaints,
        members,
        accessRequests,
        changeRequests,
        archives,
      });
    } finally {
      setRoleBusy(false);
    }
  };

  const handleReviewChangeReq = async (
    req: ChangeRequest,
    decision: 'approved' | 'rejected'
  ) => {
    if (!canApprove) return;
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
        expenses,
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

  const handleRunArchive = async (purgeFromDatabase: boolean) => {
    if (!config) return;
    if (purgeFromDatabase && !canApprove) return;
    setArchiveBusy(true);
    setArchiveFeedback(null);
    try {
      await archiveOlderSocietyRecords({
        cutoffMonth,
        label: archiveLabel.trim() || `Before ${cutoffMonth}`,
        purgeFromDatabase,
        actorUid: currentUserUid,
        actorName: currentUserName,
        committeeUids,
        config,
        allFlats: flats,
        allBills: bills,
        allExpenses: expenses,
        currentMonth,
      });
      setConfirmPurge(false);
      setArchiveFeedback(t('archiveSuccessMsg'));
      setTimeout(() => setArchiveFeedback(null), 4000);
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
            {!canApprove && (
              <span className="text-xs text-amber-800">{t('approverOnlyHint')}</span>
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

                  {canApprove && (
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

            {!canApprove && pendingRequests.length > 0 && (
              <p className="text-xs text-amber-800">{t('approverOnlyHint')}</p>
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
                    {canApprove && (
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
                    {canApprove && (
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
                    setArchiveLabel(`Before ${next}`);
                    setConfirmPurge(false);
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
                <p className="text-slate-500">{t('rolloverImpactLabel')}</p>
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

            {!confirmPurge ? (
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={archiveBusy || !hasEligibleArchiveRecords}
                  onClick={() => handleRunArchive(false)}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>{archiveBusy ? t('archivingBusyBtn') : t('downloadArchiveOnlyBtn')}</span>
                </button>

                {canApprove ? (
                  <button
                    type="button"
                    disabled={archiveBusy || !hasEligibleArchiveRecords}
                    onClick={() => setConfirmPurge(true)}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-[#0F4C45] text-white text-xs font-semibold hover:bg-[#0A3732] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>{t('archiveAndPurgeBtn')}</span>
                  </button>
                ) : (
                  <span className="text-xs text-amber-800">{t('approverOnlyHint')}</span>
                )}
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3">
                <p className="text-xs text-amber-950 leading-relaxed">{t('confirmPurgeWarning')}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={archiveBusy}
                    onClick={() => setConfirmPurge(false)}
                    className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 cursor-pointer"
                  >
                    {t('cancelBtn')}
                  </button>
                  <button
                    type="button"
                    disabled={archiveBusy}
                    onClick={() => handleRunArchive(true)}
                    className="min-h-[40px] px-4 rounded-xl bg-red-700 text-white text-xs font-semibold hover:bg-red-800 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                  >
                    {archiveBusy ? t('archivingBusyBtn') : t('confirmPurgeBtn')}
                  </button>
                </div>
              </div>
            )}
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

      {/* Building Configuration, Maharashtra CHS Rates, Opening Ledger & Bank Details */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5"
      >
        <div>
          <h2 className="font-display text-base font-bold text-slate-900">
            {t('societyRatesTitle')}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">{t('societyRatesSub')}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('societyNameField')}
            </label>
            <input
              type="text"
              required
              disabled={!isAdmin}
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
              disabled={!isAdmin}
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
              disabled={!isAdmin}
              maxLength={60}
              value={registrationNo}
              onChange={(e) => setRegistrationNo(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono text-slate-900 disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('secretaryField')}
            </label>
            <input
              type="text"
              disabled={!isAdmin}
              maxLength={80}
              value={secretaryName}
              onChange={(e) => setSecretaryName(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 disabled:bg-slate-50"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('equalMaintField')}
            </label>
            <input
              type="number"
              disabled={!isAdmin}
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
              disabled={!isAdmin}
              min={0}
              max={50000}
              value={sinkingFundAmount}
              onChange={(e) => setSinkingFundAmount(Number(e.target.value) || 0)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono tabular-nums text-slate-900 disabled:bg-slate-50"
            />
          </div>

          <div className="sm:col-span-2 p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={applyNonOccupancyCharge}
                onChange={(e) => setApplyNonOccupancyCharge(e.target.checked)}
                className="w-4 h-4 mt-0.5 accent-[#0F4C45]"
              />
              <span>{t('applyNocLabel')}</span>
            </label>
            <div className="flex items-center gap-2 shrink-0">
              <label className="text-xs text-slate-600">{t('nocRateLabel')}:</label>
              <input
                type="number"
                disabled={!isAdmin || !applyNonOccupancyCharge}
                min={0}
                max={10}
                value={nonOccupancyPercent}
                onChange={(e) =>
                  setNonOccupancyPercent(Math.max(0, Math.min(10, Number(e.target.value) || 0)))
                }
                className="w-20 min-h-[40px] px-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono tabular-nums text-slate-900 disabled:bg-slate-100"
              />
            </div>
          </div>

          {isAdmin && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('openingBankField')}
                </label>
                <input
                  type="number"
                  min={-10000000}
                  max={100000000}
                  value={openingBankBalance}
                  onChange={(e) => setOpeningBankBalance(Number(e.target.value) || 0)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono tabular-nums text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('openingCashField')}
                </label>
                <input
                  type="number"
                  min={-1000000}
                  max={10000000}
                  value={openingCashBalance}
                  onChange={(e) => setOpeningCashBalance(Number(e.target.value) || 0)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono tabular-nums text-slate-900"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('officialUpiLabel')}
            </label>
            <input
              type="text"
              disabled={!isAdmin}
              maxLength={100}
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono text-slate-900 disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('bankNameField')}
            </label>
            <input
              type="text"
              disabled={!isAdmin}
              maxLength={100}
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('accountNoField')}
            </label>
            <input
              type="text"
              disabled={!isAdmin}
              maxLength={40}
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono text-slate-900 disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('ifscField')}
            </label>
            <input
              type="text"
              disabled={!isAdmin}
              maxLength={20}
              value={ifscCode}
              onChange={(e) => setIfscCode(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono uppercase text-slate-900 disabled:bg-slate-50"
            />
          </div>
        </div>

        {isAdmin && (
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

      {/* App Owner Only: Permanently Clear Dummy Data & Start Fresh (56 Clean Blank Flats) */}
      {isAppOwner && (
        <div className="bg-white border border-red-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                {t('clearFreshTitle')}
              </h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">{t('clearFreshDesc')}</p>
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
      )}

      {/* Safe Inline-Confirmed Reset / Re-Initialize Tool (APP OWNER ONLY) */}
      {isAppOwner && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900">
              {t('resetSampleTitle')}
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
      )}
    </div>
  );
};
