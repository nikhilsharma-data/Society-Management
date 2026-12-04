import React, { useEffect, useState } from 'react';
import {
  Car,
  Check,
  FileText,
  KeyRound,
  Lock,
  MessageCircle,
  Receipt,
  Save,
  Send,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import {
  formatINR,
  type BhkType,
  type BuildingConfig,
  type ChangeRequest,
  type ChangeRequestType,
  type Flat,
  type FlatPrivateContacts,
  type JournalEntry,
  type MaintenanceBill,
  type OccupancyStatus,
  type OwnershipHistoryRecord,
  type SocietyExpense,
  type SocietyPayment,
  type TenancyHistoryRecord,
} from '../types/society';
import {
  addFlatOwnershipHistory,
  addFlatTenancyHistory,
  fetchFlatOwnershipHistory,
  fetchFlatPrivateContacts,
  fetchFlatTenancyHistory,
  saveFlatDetailsAdmin,
  submitResidentChangeRequest,
} from '../lib/societyService';
import { useLanguage } from '../i18n/LanguageContext';
import {
  formatMonthLabelLocalized,
  getChangeRequestStatusLabel,
  getChangeRequestTypeLabel,
} from '../i18n/translations';

interface FlatDetailSheetProps {
  flat: Flat;
  allFlats: Flat[];
  allBills: MaintenanceBill[];
  allExpenses: SocietyExpense[];
  allPayments?: SocietyPayment[];
  allJournals?: JournalEntry[];
  config: BuildingConfig | null;
  currentMonth: string;
  isAdmin: boolean;
  userUid: string;
  userName: string;
  committeeUids: string[];
  flatChangeRequests: ChangeRequest[];
  onClose: () => void;
  onOpenPayment: (bill: MaintenanceBill) => void;
  onOpenReceipt: (bill: MaintenanceBill) => void;
  onWhatsAppBillReminder: (bill: MaintenanceBill) => void;
}

const EMPTY_CONTACTS = (flatId: string): Omit<FlatPrivateContacts, 'updatedAt'> => ({
  flatId,
  ownerPhone: '',
  ownerEmail: '',
  tenantPhone: '',
  leaseStart: '',
  leaseEnd: '',
  policeVerified: false,
  monthlyRent: 0,
  emptySince: '',
  emptyKeyHolder: '',
  emptyKeyPhone: '',
  notes: '',
});

export const FlatDetailSheet: React.FC<FlatDetailSheetProps> = ({
  flat,
  allFlats,
  allBills,
  allExpenses,
  allPayments = [],
  allJournals = [],
  config,
  currentMonth,
  isAdmin,
  userUid,
  userName,
  committeeUids,
  flatChangeRequests,
  onClose,
  onOpenPayment,
  onOpenReceipt,
  onWhatsAppBillReminder,
}) => {
  const { lang, t } = useLanguage();
  const [occupancyStatus, setOccupancyStatus] = useState<OccupancyStatus>(flat.occupancyStatus);
  const [bhkType, setBhkType] = useState<BhkType>(flat.bhkType === '1 BHK' ? '1 BHK' : '2 BHK');
  const [areaSqFt, setAreaSqFt] = useState<number>(flat.areaSqFt);
  const [ownerName, setOwnerName] = useState(flat.ownerName);
  const [jointOwnersText, setJointOwnersText] = useState((flat.jointOwnerNames || []).join(', '));
  const [nocExempt, setNocExempt] = useState(Boolean(flat.nocExempt));
  const [tenantName, setTenantName] = useState(flat.tenantName);
  const [parkingSlot, setParkingSlot] = useState(flat.parkingSlot);
  const [monthlyMaintenance, setMonthlyMaintenance] = useState<number>(flat.monthlyMaintenance);
  const [vehiclesText, setVehiclesText] = useState(flat.vehicleNumbers.join(', '));
  const [contacts, setContacts] = useState<Omit<FlatPrivateContacts, 'updatedAt'>>(
    EMPTY_CONTACTS(flat.flatNumber)
  );
  const [loadingContacts, setLoadingContacts] = useState(isAdmin);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  // Committee-only Ownership & Tenancy History state
  const [ownershipHistory, setOwnershipHistory] = useState<OwnershipHistoryRecord[]>([]);
  const [tenancyHistory, setTenancyHistory] = useState<TenancyHistoryRecord[]>([]);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [histOwnerName, setHistOwnerName] = useState('');
  const [histShareCert, setHistShareCert] = useState('');
  const [histFromDate, setHistFromDate] = useState('');
  const [histTenantName, setHistTenantName] = useState('');
  const [histLeaseStart, setHistLeaseStart] = useState('');
  const [histLeaseEnd, setHistLeaseEnd] = useState('');

  // Resident approval-gated Change Request form state
  const [reqType, setReqType] = useState<ChangeRequestType>('vehicle_update');
  const [reqSummary, setReqSummary] = useState('');
  const [reqVehiclesText, setReqVehiclesText] = useState(flat.vehicleNumbers.join(', '));
  const [reqDetails, setReqDetails] = useState('');
  const [submittingReq, setSubmittingReq] = useState(false);
  const [reqSentNotice, setReqSentNotice] = useState(false);

  const flatBills = allBills
    .filter((b) => b.flatId === flat.flatNumber)
    .sort((a, b) => b.billingMonth.localeCompare(a.billingMonth));

  const flatArrearsTotal = flatBills.reduce(
    (sum, b) => sum + (b.status !== 'paid' ? Math.max(0, b.totalAmount - b.amountPaid) : 0),
    0
  );

  const sortedChangeRequests = [...flatChangeRequests].sort(
    (a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
  );

  const linkedAccountCount = Array.from(
    new Set([...(flat.residentUids || []), ...(flat.residentUid ? [flat.residentUid] : [])].filter(Boolean))
  ).length;

  useEffect(() => {
    // Private PII contacts & history are strictly restricted to Managing Committee & Accounting staff.
    if (!isAdmin) {
      setLoadingContacts(false);
      setContacts(EMPTY_CONTACTS(flat.flatNumber));
      setOwnershipHistory([]);
      setTenancyHistory([]);
      return;
    }

    let active = true;
    setLoadingContacts(true);
    Promise.all([
      fetchFlatPrivateContacts(flat.flatNumber),
      fetchFlatOwnershipHistory(flat.flatNumber).catch(() => [] as OwnershipHistoryRecord[]),
      fetchFlatTenancyHistory(flat.flatNumber).catch(() => [] as TenancyHistoryRecord[]),
    ])
      .then(([data, ownHist, tenHist]) => {
        if (!active) return;
        if (data) {
          const { updatedAt: _u, ...rest } = data;
          setContacts(rest);
        } else {
          setContacts(EMPTY_CONTACTS(flat.flatNumber));
        }
        setOwnershipHistory(ownHist);
        setTenancyHistory(tenHist);
      })
      .finally(() => {
        if (active) setLoadingContacts(false);
      });
    return () => {
      active = false;
    };
  }, [flat.flatNumber, isAdmin]);

  const handleAdminSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    setSavedNotice(false);

    const parsedVehicles = vehiclesText
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
      .slice(0, 4);

    const parsedJointOwners = jointOwnersText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4);

    try {
      await saveFlatDetailsAdmin(
        {
          ...flat,
          bhkType,
          areaSqFt,
          occupancyStatus,
          ownerName,
          jointOwnerNames: parsedJointOwners,
          nocExempt,
          tenantName,
          parkingSlot,
          vehicleNumbers: parsedVehicles,
          monthlyMaintenance,
        },
        contacts,
        allFlats,
        allBills,
        allExpenses,
        config,
        currentMonth,
        allPayments,
        allJournals
      );
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  const handleAddOwnershipRecord = async () => {
    if (!isAdmin || !histOwnerName.trim()) return;
    setHistoryBusy(true);
    try {
      await addFlatOwnershipHistory(flat.flatNumber, {
        ownerName: histOwnerName,
        jointOwnerNames: [],
        fromDate: histFromDate,
        toDate: '',
        shareCertificateNo: histShareCert,
        notes: 'Recorded via Flat Register',
        recordedByUid: userUid,
        recordedByName: userName,
      });
      setHistOwnerName('');
      setHistShareCert('');
      setHistFromDate('');
      const refreshed = await fetchFlatOwnershipHistory(flat.flatNumber).catch(() => []);
      setOwnershipHistory(refreshed);
    } finally {
      setHistoryBusy(false);
    }
  };

  const handleAddTenancyRecord = async () => {
    if (!isAdmin || !histTenantName.trim()) return;
    setHistoryBusy(true);
    try {
      await addFlatTenancyHistory(flat.flatNumber, {
        tenantName: histTenantName,
        leaseStart: histLeaseStart,
        leaseEnd: histLeaseEnd,
        monthlyRent: contacts.monthlyRent || 0,
        policeVerified: contacts.policeVerified,
        notes: 'Archived tenancy record',
        recordedByUid: userUid,
        recordedByName: userName,
      });
      setHistTenantName('');
      setHistLeaseStart('');
      setHistLeaseEnd('');
      const refreshed = await fetchFlatTenancyHistory(flat.flatNumber).catch(() => []);
      setTenancyHistory(refreshed);
    } finally {
      setHistoryBusy(false);
    }
  };

  const handleSubmitChangeRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAdmin) return;
    if (!reqSummary.trim() && !reqDetails.trim()) return;

    setSubmittingReq(true);
    setReqSentNotice(false);
    const parsedVehicles =
      reqType === 'vehicle_update'
        ? reqVehiclesText
            .split(',')
            .map((s) => s.trim().toUpperCase())
            .filter(Boolean)
            .slice(0, 4)
        : [];

    try {
      await submitResidentChangeRequest({
        flatId: flat.flatNumber,
        residentUid: userUid,
        residentName: userName,
        requestType: reqType,
        summary: reqSummary.trim() || getChangeRequestTypeLabel(reqType, lang),
        proposedVehicleNumbers: parsedVehicles,
        details: reqDetails.trim(),
        committeeUids,
      });
      setReqSummary('');
      setReqDetails('');
      setReqSentNotice(true);
      setTimeout(() => setReqSentNotice(false), 3500);
    } finally {
      setSubmittingReq(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end lg:items-stretch lg:justify-end bg-slate-950/50 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Flat ${flat.flatNumber} details`}
        className="w-full lg:w-[540px] max-h-[92vh] lg:max-h-screen bg-white rounded-t-3xl lg:rounded-none flex flex-col border-t lg:border-t-0 lg:border-l border-slate-200"
      >
        <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mt-3 lg:hidden shrink-0" />

        {/* Sheet Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="font-display text-xl font-bold font-mono text-slate-900">
                {flat.flatNumber}
              </h2>
              <span className="text-xs text-slate-500">
                {t('wing')} {flat.wing} · {t('floor')} {flat.floor} · {bhkType}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {areaSqFt} sq.ft · {t('parkingLabel')} {parkingSlot || '—'} ·{' '}
              {formatINR(monthlyMaintenance)}/mo
              {flatArrearsTotal > 0 ? (
                <span className="text-red-700 font-semibold">
                  {' '}
                  · {t('tabArrears')} {formatINR(flatArrearsTotal)}
                </span>
              ) : null}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close flat details"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Resident Read-Only & PII Protection Banner */}
          {!isAdmin && (
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
              <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#0F4C45] shrink-0" />
                <span>{t('residentReadOnlyBanner')}</span>
              </p>
              <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>{t('residentPiiHiddenNote')}</span>
              </p>
            </div>
          )}

          {/* Main Flat Details Section (Editable for Committee Staff, Read-Only & PII-free for Residents) */}
          <form id="admin-flat-form" onSubmit={handleAdminSave} className="space-y-6">
            {/* Occupancy Segmented Control */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                {t('occupancyStatusLabel')}
              </label>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
                {(
                  [
                    { id: 'owner_occupied', label: t('ownerOccupiedOpt') },
                    { id: 'rented', label: t('onRentOpt') },
                    { id: 'empty', label: t('emptyFlatOpt') },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!isAdmin}
                    onClick={() => setOccupancyStatus(opt.id)}
                    className={`min-h-[40px] px-2 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:cursor-default ${
                      occupancyStatus === opt.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Owner Section (PII Phone & Email strictly Committee Staff only) */}
            <div className="space-y-3 pt-4 border-t border-slate-100">
              <h3 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#0F4C45]" />
                {t('flatOwnerDetails')}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs text-slate-600 mb-1">{t('ownerFullName')}</label>
                  <input
                    type="text"
                    required
                    disabled={!isAdmin}
                    maxLength={80}
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 disabled:bg-slate-50"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs text-slate-600 mb-1">
                    Joint Owner(s) (comma-separated, optional)
                  </label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    maxLength={240}
                    value={jointOwnersText}
                    onChange={(e) => setJointOwnersText(e.target.value)}
                    placeholder="e.g., Sunita Sharma, Rajesh Sharma"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 disabled:bg-slate-50"
                  />
                </div>
                {isAdmin && (
                  <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-700">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={nocExempt}
                        onChange={(e) => setNocExempt(e.target.checked)}
                        className="w-4 h-4 accent-[#0F4C45]"
                      />
                      <span>
                        NOC Exempt (family / blood-relative / resolution exemption)
                      </span>
                    </label>
                    <span className="font-mono text-[11px] text-slate-500">
                      Linked App Accounts: {linkedAccountCount}
                    </span>
                  </div>
                )}
                {isAdmin && (
                  <>
                    <div>
                      <label className="block text-xs text-slate-600 mb-1">
                        {t('ownerPhoneWa')}
                      </label>
                      <input
                        type="tel"
                        disabled={loadingContacts}
                        maxLength={20}
                        value={contacts.ownerPhone}
                        onChange={(e) => setContacts((c) => ({ ...c, ownerPhone: e.target.value }))}
                        placeholder={loadingContacts ? '...' : '+91 98XXXXXXXX'}
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono text-slate-900 disabled:bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-600 mb-1">{t('ownerEmail')}</label>
                      <input
                        type="email"
                        disabled={loadingContacts}
                        maxLength={120}
                        value={contacts.ownerEmail}
                        onChange={(e) => setContacts((c) => ({ ...c, ownerEmail: e.target.value }))}
                        placeholder="owner@example.com"
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 disabled:bg-slate-50"
                      />
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Conditional Tenant Section (On Rent — PII phone/rent/lease strictly Committee Staff only) */}
            {occupancyStatus === 'rented' && (
              <div className="space-y-3 pt-4 border-t border-slate-100">
                <h3 className="font-display text-sm font-bold text-amber-800 flex items-center gap-2">
                  <FileText className="w-4 h-4" />
                  {t('tenantAgreementTitle')}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-slate-600 mb-1">{t('tenantNames')}</label>
                    <input
                      type="text"
                      disabled={!isAdmin}
                      maxLength={80}
                      value={tenantName}
                      onChange={(e) => setTenantName(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 disabled:bg-slate-50"
                    />
                  </div>
                  {isAdmin && (
                    <>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">
                          {t('tenantPhone')}
                        </label>
                        <input
                          type="tel"
                          disabled={loadingContacts}
                          maxLength={20}
                          value={contacts.tenantPhone}
                          onChange={(e) =>
                            setContacts((c) => ({ ...c, tenantPhone: e.target.value }))
                          }
                          placeholder="+91 97XXXXXXXX"
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono text-slate-900 disabled:bg-slate-50"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">
                          {t('monthlyRentInr')}
                        </label>
                        <input
                          type="number"
                          disabled={loadingContacts}
                          min={0}
                          max={500000}
                          value={contacts.monthlyRent}
                          onChange={(e) =>
                            setContacts((c) => ({
                              ...c,
                              monthlyRent: Number(e.target.value) || 0,
                            }))
                          }
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono tabular-nums text-slate-900 disabled:bg-slate-50"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">
                          {t('leaseStartDate')}
                        </label>
                        <input
                          type="date"
                          disabled={loadingContacts}
                          value={contacts.leaseStart}
                          onChange={(e) =>
                            setContacts((c) => ({ ...c, leaseStart: e.target.value }))
                          }
                          className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm text-slate-900 disabled:bg-slate-50"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">
                          {t('leaseEndDate')}
                        </label>
                        <input
                          type="date"
                          disabled={loadingContacts}
                          value={contacts.leaseEnd}
                          onChange={(e) => setContacts((c) => ({ ...c, leaseEnd: e.target.value }))}
                          className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm text-slate-900 disabled:bg-slate-50"
                        />
                      </div>
                      <label className="sm:col-span-2 flex items-center gap-3 min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={loadingContacts}
                          checked={contacts.policeVerified}
                          onChange={(e) =>
                            setContacts((c) => ({ ...c, policeVerified: e.target.checked }))
                          }
                          className="w-4 h-4 accent-[#0F4C45]"
                        />
                        <span className="text-sm text-slate-800">{t('policeVerifiedLabel')}</span>
                      </label>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Conditional Empty Flat Section (Committee Staff Only — contains key holder PII) */}
            {occupancyStatus === 'empty' && isAdmin && (
              <div className="space-y-3 pt-4 border-t border-slate-100">
                <h3 className="font-display text-sm font-bold text-slate-800 flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-slate-600" />
                  {t('emptyTrackingTitle')}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">{t('vacantSince')}</label>
                    <input
                      type="date"
                      disabled={loadingContacts}
                      value={contacts.emptySince}
                      onChange={(e) => setContacts((c) => ({ ...c, emptySince: e.target.value }))}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm text-slate-900 disabled:bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      {t('keyHolderName')}
                    </label>
                    <input
                      type="text"
                      disabled={loadingContacts}
                      maxLength={80}
                      value={contacts.emptyKeyHolder}
                      onChange={(e) =>
                        setContacts((c) => ({ ...c, emptyKeyHolder: e.target.value }))
                      }
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 disabled:bg-slate-50"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-slate-600 mb-1">
                      {t('keyHolderPhone')}
                    </label>
                    <input
                      type="tel"
                      disabled={loadingContacts}
                      maxLength={20}
                      value={contacts.emptyKeyPhone}
                      onChange={(e) =>
                        setContacts((c) => ({ ...c, emptyKeyPhone: e.target.value }))
                      }
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono text-slate-900 disabled:bg-slate-50"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Unit Specs, Parking & Vehicles */}
            <div className="space-y-3 pt-4 border-t border-slate-100">
              <h3 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
                <Car className="w-4 h-4 text-[#0F4C45]" />
                {t('unitSpecsTitle')}
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    {t('configurationLabel')}
                  </label>
                  <select
                    disabled={!isAdmin}
                    value={bhkType}
                    onChange={(e) => setBhkType(e.target.value as BhkType)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 disabled:bg-slate-50"
                  >
                    <option value="1 BHK">1 BHK</option>
                    <option value="2 BHK">2 BHK</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">{t('areaSqFtLabel')}</label>
                  <input
                    type="number"
                    disabled={!isAdmin}
                    min={300}
                    max={5000}
                    value={areaSqFt}
                    onChange={(e) => setAreaSqFt(Number(e.target.value) || 620)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm font-mono tabular-nums text-slate-900 disabled:bg-slate-50"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs text-slate-600 mb-1">
                    {t('parkingSlotLabel')}
                  </label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    maxLength={20}
                    value={parkingSlot}
                    onChange={(e) => setParkingSlot(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm font-mono text-slate-900 disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    {t('monthlyMaintLabel')}
                  </label>
                  <input
                    type="number"
                    disabled={!isAdmin}
                    min={0}
                    max={100000}
                    value={monthlyMaintenance}
                    onChange={(e) => setMonthlyMaintenance(Number(e.target.value) || 0)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm font-mono tabular-nums text-slate-900 disabled:bg-slate-50"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs text-slate-600 mb-1">
                    {t('vehicleNumbersLabel')}
                  </label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    value={vehiclesText}
                    onChange={(e) => setVehiclesText(e.target.value)}
                    placeholder="MH-02-SM-1234, MH-02-EV-5678"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono text-slate-900 disabled:bg-slate-50"
                  />
                </div>
              </div>

              {isAdmin && (
                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    {t('committeeNotesLabel')}
                  </label>
                  <textarea
                    rows={2}
                    maxLength={500}
                    disabled={loadingContacts}
                    value={contacts.notes}
                    onChange={(e) => setContacts((c) => ({ ...c, notes: e.target.value }))}
                    className="w-full p-3 rounded-xl border border-slate-200 text-sm text-slate-900"
                  />
                </div>
              )}
            </div>
          </form>

          {/* Committee-Only Historical Ownership & Tenancy Register (Preserves Earlier Records) */}
          {isAdmin && (
            <div className="space-y-4 pt-4 border-t border-slate-100">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Historical Ownership & Tenancy Register
              </h3>
              <div className="grid grid-cols-1 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                  <p className="text-xs font-semibold text-slate-800">
                    Past / Recorded Ownership ({ownershipHistory.length})
                  </p>
                  {ownershipHistory.length > 0 && (
                    <div className="space-y-1.5">
                      {ownershipHistory.slice(0, 4).map((rec) => (
                        <div
                          key={rec.historyId}
                          className="text-xs bg-white border border-slate-200/70 rounded-lg px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <span className="font-medium text-slate-900">{rec.ownerName}</span>
                          <span className="font-mono text-[11px] text-slate-500">
                            {rec.shareCertificateNo ? `Cert ${rec.shareCertificateNo} · ` : ''}
                            {rec.fromDate || '—'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      maxLength={80}
                      value={histOwnerName}
                      onChange={(e) => setHistOwnerName(e.target.value)}
                      placeholder="Owner name"
                      className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900"
                    />
                    <input
                      type="text"
                      maxLength={40}
                      value={histShareCert}
                      onChange={(e) => setHistShareCert(e.target.value)}
                      placeholder="Share Cert No"
                      className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono text-slate-900"
                    />
                    <input
                      type="date"
                      value={histFromDate}
                      onChange={(e) => setHistFromDate(e.target.value)}
                      className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={historyBusy || !histOwnerName.trim()}
                    onClick={handleAddOwnershipRecord}
                    className="min-h-[36px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                  >
                    + Append Ownership Record
                  </button>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                  <p className="text-xs font-semibold text-slate-800">
                    Past / Recorded Tenancies ({tenancyHistory.length})
                  </p>
                  {tenancyHistory.length > 0 && (
                    <div className="space-y-1.5">
                      {tenancyHistory.slice(0, 4).map((rec) => (
                        <div
                          key={rec.historyId}
                          className="text-xs bg-white border border-slate-200/70 rounded-lg px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <span className="font-medium text-slate-900">{rec.tenantName}</span>
                          <span className="font-mono text-[11px] text-slate-500">
                            {rec.leaseStart || '—'} → {rec.leaseEnd || '—'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      maxLength={80}
                      value={histTenantName}
                      onChange={(e) => setHistTenantName(e.target.value)}
                      placeholder="Tenant name"
                      className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900"
                    />
                    <input
                      type="date"
                      value={histLeaseStart}
                      onChange={(e) => setHistLeaseStart(e.target.value)}
                      className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900"
                    />
                    <input
                      type="date"
                      value={histLeaseEnd}
                      onChange={(e) => setHistLeaseEnd(e.target.value)}
                      className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={historyBusy || !histTenantName.trim()}
                    onClick={handleAddTenancyRecord}
                    className="min-h-[36px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                  >
                    + Append Tenancy Record
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Resident New Record / Change Request Submission (Requires Secretary/Treasurer Approval) */}
          {!isAdmin && (
            <div className="space-y-4 pt-4 border-t border-slate-100">
              <form
                onSubmit={handleSubmitChangeRequest}
                className="p-4 rounded-2xl bg-[#F6F8F7] border border-slate-200 space-y-3"
              >
                <h3 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Send className="w-4 h-4 text-[#0F4C45]" />
                  <span>{t('submitChangeReqTitle')}</span>
                </h3>

                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    {t('changeReqTypeLabel')}
                  </label>
                  <select
                    value={reqType}
                    onChange={(e) => setReqType(e.target.value as ChangeRequestType)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900"
                  >
                    <option value="vehicle_update">{t('changeReqVehicleOpt')}</option>
                    <option value="contact_update">{t('changeReqContactOpt')}</option>
                    <option value="general_record">{t('changeReqGeneralOpt')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    {t('changeReqSummaryLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={reqSummary}
                    onChange={(e) => setReqSummary(e.target.value)}
                    placeholder={t('changeReqSummaryPlaceholder')}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900"
                  />
                </div>

                {reqType === 'vehicle_update' && (
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      {t('changeReqVehiclesLabel')}
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={reqVehiclesText}
                      onChange={(e) => setReqVehiclesText(e.target.value)}
                      placeholder="MH-02-SM-1234, MH-02-EV-5678"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-sm font-mono text-slate-900"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    {t('changeReqDetailsLabel')}
                  </label>
                  <textarea
                    rows={2}
                    maxLength={600}
                    value={reqDetails}
                    onChange={(e) => setReqDetails(e.target.value)}
                    placeholder={t('changeReqDetailsPlaceholder')}
                    className="w-full p-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900"
                  />
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                  {reqSentNotice ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                      <Check className="w-4 h-4 shrink-0" />
                      <span>{t('changeReqSentMsg')}</span>
                    </span>
                  ) : (
                    <span />
                  )}
                  <button
                    type="submit"
                    disabled={submittingReq}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#0F4C45] text-white text-xs font-semibold hover:bg-[#0A3732] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{submittingReq ? t('submittingBtn') : t('sendForApprovalBtn')}</span>
                  </button>
                </div>
              </form>

              {sortedChangeRequests.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-display text-xs font-bold text-slate-700">
                    {t('myChangeRequestsTitle')} ({sortedChangeRequests.length})
                  </h4>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden bg-white">
                    {sortedChangeRequests.map((cr) => (
                      <div key={cr.requestId} className="p-3.5 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[11px] text-slate-500">
                              {getChangeRequestTypeLabel(cr.requestType, lang)}
                            </p>
                            <p className="text-xs font-semibold text-slate-900">{cr.summary}</p>
                          </div>
                          <span
                            className={`text-xs font-semibold shrink-0 ${
                              cr.status === 'approved'
                                ? 'text-emerald-700'
                                : cr.status === 'rejected'
                                ? 'text-red-700'
                                : 'text-amber-700'
                            }`}
                          >
                            {getChangeRequestStatusLabel(cr.status, lang)}
                          </span>
                        </div>
                        {cr.proposedVehicleNumbers.length > 0 && (
                          <p className="text-[11px] font-mono text-slate-600">
                            {cr.proposedVehicleNumbers.join(', ')}
                          </p>
                        )}
                        {cr.details && <p className="text-xs text-slate-600">{cr.details}</p>}
                        {cr.reviewNote && (
                          <p className="text-[11px] text-slate-700 bg-slate-50 rounded-lg p-2 mt-1">
                            <span className="font-semibold">{t('committeeUpdateLabel')}:</span>{' '}
                            {cr.reviewNote}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Flat Maintenance Bill History */}
          <div className="space-y-3 pt-4 border-t border-slate-100">
            <h3 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
              <Receipt className="w-4 h-4 text-[#0F4C45]" />
              {t('billsHistoryTitle')} ({flatBills.length})
            </h3>
            {flatBills.length === 0 ? (
              <p className="text-xs text-slate-500">{t('noBillsForFlat')}</p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {flatBills.map((bill) => {
                  const canResidentPay =
                    !isAdmin && (bill.status === 'unpaid' || bill.status === 'partial');
                  return (
                    <div
                      key={bill.billId}
                      className="p-3.5 flex items-center justify-between gap-3 bg-white"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900">
                          {formatMonthLabelLocalized(bill.billingMonth, lang)}
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                          {t('billWord')} {formatINR(bill.totalAmount)} · {t('statusPaid')}{' '}
                          {formatINR(bill.amountPaid)} ·{' '}
                          <span
                            className={
                              bill.status === 'paid'
                                ? 'text-emerald-700 font-medium'
                                : bill.status === 'pending_verification'
                                ? 'text-amber-700 font-medium'
                                : 'text-red-700 font-medium'
                            }
                          >
                            {bill.status === 'paid'
                              ? t('statusPaid')
                              : bill.status === 'pending_verification'
                              ? t('verifyUtr')
                              : bill.status === 'partial'
                              ? t('statusPartial')
                              : t('statusUnpaid')}
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isAdmin && bill.status !== 'paid' && (
                          <button
                            type="button"
                            onClick={() => onWhatsAppBillReminder(bill)}
                            title={t('waBillReminderTitle')}
                            className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg border border-slate-200 text-emerald-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </button>
                        )}
                        {bill.status === 'paid' || bill.receiptNo ? (
                          <button
                            type="button"
                            onClick={() => onOpenReceipt(bill)}
                            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                          >
                            {t('receiptBtn')}
                          </button>
                        ) : null}
                        {isAdmin || canResidentPay ? (
                          <button
                            type="button"
                            onClick={() => onOpenPayment(bill)}
                            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#0F4C45] text-white text-xs font-medium hover:bg-[#0A3732] whitespace-nowrap cursor-pointer"
                          >
                            {isAdmin
                              ? bill.status === 'paid'
                                ? t('editBtn')
                                : t('recordPayBtn')
                              : t('payUtrShortBtn')}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Sticky Footer Save Bar (Committee Staff Only — Residents Cannot Edit Existing Flat Records) */}
        {isAdmin && (
          <div className="px-6 py-4 border-t border-slate-200 bg-white flex items-center justify-between gap-3 shrink-0 pb-safe">
            {savedNotice ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                <Check className="w-4 h-4" />
                {t('savedSyncedMsg')}
              </span>
            ) : (
              <span className="text-xs text-slate-500">{t('adminSyncHint')}</span>
            )}
            <button
              type="submit"
              form="admin-flat-form"
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 px-5 min-h-[44px] rounded-xl bg-[#0F4C45] text-white text-sm font-semibold hover:bg-[#0A3732] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? t('savingBtn') : t('saveChangesBtn')}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
