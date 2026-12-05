import type { Timestamp } from 'firebase/firestore';

export type OccupancyStatus = 'owner_occupied' | 'rented' | 'empty';
export type BhkType = '1 BHK' | '2 BHK';
export type Wing = 'A1' | 'A2';
export type BillStatus = 'unpaid' | 'pending_verification' | 'partial' | 'paid';
export type PaymentMode = '' | 'UPI' | 'Bank Transfer' | 'Cash' | 'Cheque';
export type ActivePaymentMode = 'UPI' | 'Bank Transfer' | 'Cash' | 'Cheque';
export type ExpensePaymentMode = 'Bank' | 'Cash';
export type ExpenseStatus =
  | 'draft'
  | 'submitted'
  | 'approved'
  | 'rejected'
  | 'paid'
  | 'reversed'
  | 'cancelled';
export type ExpenseCategory =
  | 'Security & Watchman'
  | 'Common Electricity'
  | 'Water & Tanker'
  | 'Lift AMC'
  | 'Housekeeping'
  | 'Repairs & Maintenance'
  | 'Office & Admin'
  | 'Other';
export type NoticeCategory = 'General' | 'Maintenance' | 'Water & Power' | 'Meeting' | 'Urgent';
export type ComplaintCategory =
  | 'Plumbing'
  | 'Electrical'
  | 'Lift'
  | 'Security'
  | 'Housekeeping'
  | 'Parking'
  | 'Other';
export type ComplaintStatus =
  | 'pending_approval'
  | 'open'
  | 'in_progress'
  | 'resolved'
  | 'rejected';
export type MemberType = 'owner' | 'tenant' | 'committee';
export type MemberStatus = 'approved' | 'revoked';
export type AccessRequestStatus = 'pending' | 'approved' | 'rejected';
export type CommitteeRole = 'secretary' | 'treasurer' | 'accountant';
export type StaffRole = 'owner' | CommitteeRole;
export type ChangeRequestType = 'vehicle_update' | 'contact_update' | 'general_record';
export type ChangeRequestStatus = 'pending_approval' | 'approved' | 'rejected';

export type PaymentVerificationStatus =
  | 'submitted_unverified'
  | 'pending_clearance'
  | 'verified_cleared'
  | 'rejected'
  | 'bounced'
  | 'reversed';

export type ReceiptStatus = 'valid' | 'cancelled_bounced';

export type ChartOfAccountCode =
  | '1010'
  | '1020'
  | '1030'
  | '1100'
  | '2010'
  | '2020'
  | '3000'
  | '3100'
  | '3200'
  | '4010'
  | '4020'
  | '4030'
  | '5010'
  | '5020'
  | '5030'
  | '5040'
  | '5050'
  | '5060'
  | '5070'
  | '5080';

export type JournalEntryType =
  | 'opening_balance'
  | 'bill_generated'
  | 'payment_verified'
  | 'payment_reversal'
  | 'expense_paid'
  | 'expense_reversal'
  | 'adjustment';

export type ChargeHeadCode =
  | 'service_charges'
  | 'sinking_fund'
  | 'repair_fund'
  | 'property_tax'
  | 'water_charges'
  | 'lift_expenses'
  | 'parking_charges'
  | 'insurance'
  | 'non_occupancy_charges'
  | 'interest_penalty'
  | 'other_approved';

export type ChargeCalculationBasis =
  | 'equal_per_flat'
  | 'per_sqft'
  | 'bhk_tiered'
  | 'percent_of_service';

export type ChargeApplicability = 'all_flats' | 'bhk_1' | 'bhk_2' | 'rented_non_exempt';

export type AuditEventType =
  | 'role_assigned'
  | 'role_revoked'
  | 'member_approved'
  | 'member_revoked'
  | 'config_updated'
  | 'charge_schedule_created'
  | 'charge_schedule_approved'
  | 'payment_verified'
  | 'payment_rejected'
  | 'cheque_cleared'
  | 'cheque_bounced'
  | 'expense_submitted'
  | 'expense_approved'
  | 'expense_rejected'
  | 'expense_paid'
  | 'expense_reversed'
  | 'archive_snapshot_created';

export const DEFAULT_SOCIETY_NAME = 'Sai Mansarovar Co-operative Housing Society';
export const DEFAULT_SOCIETY_SHORT = 'Sai Mansarovar CHS';
export const DEFAULT_SOCIETY_ADDRESS = 'Mansarovar, Bhiwandi';
const LEGACY_SEEDED_ADDRESS = 'Plot 24, Sector 11, Sai Mansarovar Road, Mumbai';

export function getDisplaySocietyAddress(address?: string | null): string {
  const trimmed = (address || '').trim();
  if (!trimmed || trimmed === LEGACY_SEEDED_ADDRESS) {
    return DEFAULT_SOCIETY_ADDRESS;
  }
  return trimmed;
}

export const BOOTSTRAPPED_ADMIN_EMAIL = 'nikhilsharma9653341@gmail.com';
export const FLAT_ID_REGEX = /^A[12]-[1-7]0[1-4]$/;
export const BILLING_MONTH_REGEX = /^\d{4}-\d{2}$/;
export const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

export function canApproveFinanceRole(role: StaffRole | null | undefined): boolean {
  return role === 'owner' || role === 'treasurer';
}

export function canApproveGovernanceRole(role: StaffRole | null | undefined): boolean {
  return role === 'owner' || role === 'secretary';
}

export function canApproveAnyRole(role: StaffRole | null | undefined): boolean {
  return role === 'owner' || role === 'secretary' || role === 'treasurer';
}

export function getEffectiveExpenseStatus(expense: Pick<SocietyExpense, 'status'>): ExpenseStatus {
  return expense.status ?? 'paid';
}

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Security & Watchman',
  'Common Electricity',
  'Water & Tanker',
  'Lift AMC',
  'Housekeeping',
  'Repairs & Maintenance',
  'Office & Admin',
  'Other',
];

export const ALL_56_FLAT_IDS: string[] = (() => {
  const ids: string[] = [];
  for (const wing of ['A1', 'A2'] as const) {
    for (let floor = 1; floor <= 7; floor++) {
      for (let unit = 1; unit <= 4; unit++) {
        ids.push(`${wing}-${floor}0${unit}`);
      }
    }
  }
  return ids;
})();

export interface BuildingPublicConfig {
  buildingName: string;
  address: string;
  registrationNo: string;
  totalFlats: number;
  upiId: string;
  upiPayeeName: string;
  publicPaymentInstructions: string;
  allowBankTransferDisplay: boolean;
  updatedAt: Timestamp;
}

export interface BuildingPrivateConfig {
  bankName: string;
  accountNumber: string;
  ifscCode: string;
  secretaryName: string;
  treasurerName: string;
  defaultMaintenanceAmount: number;
  sinkingFundAmount: number;
  repairFundAmount: number;
  applyNonOccupancyCharge: boolean;
  nonOccupancyPercent: number;
  openingBankBalance: number;
  openingCashBalance: number;
  openingBalanceLockedAt?: string;
  openingBalanceLockedByUid?: string;
  initialized: boolean;
  committeeUids: string[];
  updatedAt: Timestamp;
}

export interface BuildingConfig {
  buildingName: string;
  address: string;
  registrationNo: string;
  totalFlats: number;
  defaultMaintenanceAmount: number;
  sinkingFundAmount: number;
  repairFundAmount?: number;
  applyNonOccupancyCharge: boolean;
  nonOccupancyPercent: number;
  openingBankBalance: number;
  openingCashBalance: number;
  openingBalanceLockedAt?: string;
  openingBalanceLockedByUid?: string;
  upiId: string;
  upiPayeeName?: string;
  publicPaymentInstructions?: string;
  allowBankTransferDisplay?: boolean;
  bankName: string;
  accountNumber: string;
  ifscCode: string;
  secretaryName: string;
  treasurerName?: string;
  initialized: boolean;
  committeeUids: string[];
  updatedAt: Timestamp;
}

/**
 * Merges split public/private society configs cleanly.
 * CRITICAL SECURITY INVARIANT: When `isAdmin` is false (resident), private bank A/C,
 * IFSC, opening balances, and committee UIDs are NEVER exposed even if legacy/private objects are passed.
 */
export function mergeBuildingConfigs(
  publicCfg: BuildingPublicConfig | null,
  privateCfg: BuildingPrivateConfig | null,
  legacyCfg: BuildingConfig | null,
  isAdmin: boolean
): BuildingConfig | null {
  if (!publicCfg && !privateCfg && !legacyCfg) return null;

  const baseUpdatedAt = (publicCfg?.updatedAt || privateCfg?.updatedAt || legacyCfg?.updatedAt) as Timestamp;

  if (!isAdmin) {
    if (!publicCfg) return null;
    return {
      buildingName: publicCfg.buildingName || DEFAULT_SOCIETY_NAME,
      address: publicCfg.address || DEFAULT_SOCIETY_ADDRESS,
      registrationNo: publicCfg.registrationNo || '',
      totalFlats: publicCfg.totalFlats || 56,
      upiId: publicCfg.upiId || '',
      upiPayeeName: publicCfg.upiPayeeName || publicCfg.buildingName || DEFAULT_SOCIETY_NAME,
      publicPaymentInstructions: publicCfg.publicPaymentInstructions || '',
      allowBankTransferDisplay: Boolean(publicCfg.allowBankTransferDisplay),
      defaultMaintenanceAmount: 0,
      sinkingFundAmount: 0,
      repairFundAmount: 0,
      applyNonOccupancyCharge: false,
      nonOccupancyPercent: 0,
      openingBankBalance: 0,
      openingCashBalance: 0,
      bankName: '',
      accountNumber: '',
      ifscCode: '',
      secretaryName: '',
      treasurerName: '',
      initialized: true,
      committeeUids: [],
      updatedAt: baseUpdatedAt,
    };
  }

  return {
    buildingName: publicCfg?.buildingName || legacyCfg?.buildingName || DEFAULT_SOCIETY_NAME,
    address: publicCfg?.address || legacyCfg?.address || DEFAULT_SOCIETY_ADDRESS,
    registrationNo: publicCfg?.registrationNo ?? legacyCfg?.registrationNo ?? '',
    totalFlats: publicCfg?.totalFlats ?? legacyCfg?.totalFlats ?? 56,
    upiId: publicCfg?.upiId ?? legacyCfg?.upiId ?? '',
    upiPayeeName:
      publicCfg?.upiPayeeName ||
      legacyCfg?.upiPayeeName ||
      publicCfg?.buildingName ||
      legacyCfg?.buildingName ||
      DEFAULT_SOCIETY_NAME,
    publicPaymentInstructions:
      publicCfg?.publicPaymentInstructions ?? legacyCfg?.publicPaymentInstructions ?? '',
    allowBankTransferDisplay:
      publicCfg?.allowBankTransferDisplay ?? legacyCfg?.allowBankTransferDisplay ?? false,
    bankName: privateCfg?.bankName ?? legacyCfg?.bankName ?? '',
    accountNumber: privateCfg?.accountNumber ?? legacyCfg?.accountNumber ?? '',
    ifscCode: privateCfg?.ifscCode ?? legacyCfg?.ifscCode ?? '',
    secretaryName: privateCfg?.secretaryName ?? legacyCfg?.secretaryName ?? '',
    treasurerName: privateCfg?.treasurerName ?? legacyCfg?.treasurerName ?? '',
    defaultMaintenanceAmount:
      privateCfg?.defaultMaintenanceAmount ?? legacyCfg?.defaultMaintenanceAmount ?? 2200,
    sinkingFundAmount: privateCfg?.sinkingFundAmount ?? legacyCfg?.sinkingFundAmount ?? 500,
    repairFundAmount: privateCfg?.repairFundAmount ?? legacyCfg?.repairFundAmount ?? 0,
    applyNonOccupancyCharge:
      privateCfg?.applyNonOccupancyCharge ?? legacyCfg?.applyNonOccupancyCharge ?? false,
    nonOccupancyPercent: privateCfg?.nonOccupancyPercent ?? legacyCfg?.nonOccupancyPercent ?? 10,
    openingBankBalance: privateCfg?.openingBankBalance ?? legacyCfg?.openingBankBalance ?? 0,
    openingCashBalance: privateCfg?.openingCashBalance ?? legacyCfg?.openingCashBalance ?? 0,
    openingBalanceLockedAt: privateCfg?.openingBalanceLockedAt ?? '',
    openingBalanceLockedByUid: privateCfg?.openingBalanceLockedByUid ?? '',
    initialized: privateCfg?.initialized ?? legacyCfg?.initialized ?? Boolean(publicCfg),
    committeeUids: privateCfg?.committeeUids ?? legacyCfg?.committeeUids ?? [],
    updatedAt: baseUpdatedAt,
  };
}

export interface BuildingSummary {
  totalFlats: number;
  ownerOccupiedCount: number;
  rentedCount: number;
  emptyCount: number;
  currentMonth: string;
  totalBilled: number;
  totalCollected: number;
  unpaidFlatsCount: number;
  totalArrears: number;
  totalExpenses: number;
  bankBalance: number;
  cashBalance: number;
  chequesInClearing?: number;
  pendingUtrAmount?: number;
  memberAdvances?: number;
  updatedAt: Timestamp;
}

export interface DirectoryFlatItem {
  flatNumber: string;
  wing: Wing;
  floor: number;
  bhkType: BhkType;
  occupancyStatus: OccupancyStatus;
  ownerName: string;
  tenantName: string;
  parkingSlot: string;
}

export interface BuildingDirectory {
  items: DirectoryFlatItem[];
  updatedAt: Timestamp;
}

export interface NoticeBoardItem {
  id: string;
  title: string;
  body: string;
  category: NoticeCategory;
  pinned: boolean;
  authorName: string;
  createdAtIso: string;
}

export interface NoticeBoard {
  items: NoticeBoardItem[];
  updatedAt: Timestamp;
}

export interface AdminRecord {
  uid: string;
  email: string;
  name: string;
  role: CommitteeRole;
  designation: string;
  createdAt: Timestamp;
}

export interface BuildingMember {
  uid: string;
  email: string;
  name: string;
  flatId: string;
  memberType: MemberType;
  status: MemberStatus;
  committeeUids: string[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AccessRequest {
  uid: string;
  email: string;
  name: string;
  requestedFlatId: string;
  memberType: 'owner' | 'tenant';
  phone: string;
  note: string;
  status: AccessRequestStatus;
  committeeUids: string[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Flat {
  flatNumber: string;
  wing: Wing;
  floor: number;
  bhkType: BhkType;
  areaSqFt: number;
  occupancyStatus: OccupancyStatus;
  ownerName: string;
  jointOwnerNames?: string[];
  tenantName: string;
  parkingSlot: string;
  vehicleNumbers: string[];
  monthlyMaintenance: number;
  nocExempt?: boolean;
  residentUid: string;
  residentUids?: string[];
  committeeUids: string[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface FlatPrivateContacts {
  flatId: string;
  ownerPhone: string;
  ownerEmail: string;
  tenantPhone: string;
  leaseStart: string;
  leaseEnd: string;
  policeVerified: boolean;
  monthlyRent: number;
  emptySince: string;
  emptyKeyHolder: string;
  emptyKeyPhone: string;
  notes: string;
  updatedAt: Timestamp;
}

export interface OwnershipHistoryRecord {
  historyId: string;
  flatId: string;
  ownerName: string;
  jointOwnerNames: string[];
  fromDate: string;
  toDate: string;
  shareCertificateNo: string;
  notes: string;
  recordedByUid: string;
  recordedByName: string;
  createdAt: Timestamp;
}

export interface TenancyHistoryRecord {
  historyId: string;
  flatId: string;
  tenantName: string;
  leaseStart: string;
  leaseEnd: string;
  monthlyRent: number;
  policeVerified: boolean;
  notes: string;
  recordedByUid: string;
  recordedByName: string;
  createdAt: Timestamp;
}

export interface BillChargeLineItem {
  code: ChargeHeadCode;
  label: string;
  amount: number;
}

export interface ChargeHead {
  code: ChargeHeadCode;
  label: string;
  calculationBasis: ChargeCalculationBasis;
  applicability: ChargeApplicability;
  rate: number;
  active: boolean;
}

export interface ChargeSchedule {
  scheduleId: string;
  title: string;
  resolutionNumber: string;
  effectiveFrom: string;
  effectiveTo: string;
  heads: ChargeHead[];
  status: 'draft' | 'approved' | 'superseded';
  createdByUid: string;
  createdByName: string;
  approvedByUid: string;
  approvedByName: string;
  committeeUids: string[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface MaintenanceBill {
  billId: string;
  flatId: string;
  billingMonth: string;
  ownerName: string;
  occupancyStatus: OccupancyStatus;
  baseAmount: number;
  sinkingFund: number;
  nonOccupancyCharge: number;
  lateFee: number;
  otherCharges?: number;
  lineItems?: BillChargeLineItem[];
  chargeScheduleId?: string;
  totalAmount: number;
  amountPaid: number;
  status: BillStatus;
  dueDate: string;
  paymentMode: PaymentMode;
  paymentRef: string;
  receiptNo: string;
  paidDate: string;
  residentUid: string;
  residentUids?: string[];
  committeeUids: string[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PaymentAllocation {
  billId: string;
  billingMonth: string;
  allocatedAmount: number;
}

export interface SocietyPayment {
  paymentId: string;
  flatId: string;
  ownerName: string;
  amount: number;
  paymentMode: ActivePaymentMode;
  paymentRef: string;
  chequeNumber?: string;
  chequeDate?: string;
  chequeBank?: string;
  submittedDate: string;
  verificationStatus: PaymentVerificationStatus;
  allocations: PaymentAllocation[];
  unallocatedAmount: number;
  createdByUid: string;
  createdByName: string;
  payerUid: string;
  verifiedByUid: string;
  verifiedByName: string;
  verifiedAtIso: string;
  rejectionOrBounceReason: string;
  receiptId: string;
  receiptNo: string;
  journalEntryId: string;
  reversalJournalEntryId: string;
  residentUids: string[];
  committeeUids: string[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PaymentReceipt {
  receiptId: string;
  receiptNo: string;
  paymentId: string;
  flatId: string;
  ownerName: string;
  amount: number;
  paymentMode: ActivePaymentMode;
  paymentRef: string;
  allocations: PaymentAllocation[];
  unallocatedAmount: number;
  status: ReceiptStatus;
  issuedByUid: string;
  issuedByName: string;
  issuedDate: string;
  cancelledReason: string;
  residentUids: string[];
  committeeUids: string[];
  createdAt: Timestamp;
}

export interface JournalLine {
  accountCode: ChartOfAccountCode;
  accountName: string;
  debit: number;
  credit: number;
  flatId?: string;
  memo?: string;
}

export interface JournalEntry {
  entryId: string;
  entryDate: string;
  billingMonth: string;
  entryType: JournalEntryType;
  referenceType: 'payment' | 'expense' | 'config' | 'bill';
  referenceId: string;
  description: string;
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
  reversesEntryId: string;
  postedByUid: string;
  postedByName: string;
  approvedByUid: string;
  committeeUids: string[];
  createdAt: Timestamp;
}

export interface SocietyExpense {
  expenseId: string;
  date: string;
  billingMonth: string;
  category: ExpenseCategory;
  title: string;
  vendorName: string;
  amount: number;
  paymentMode: ExpensePaymentMode;
  voucherRef: string;
  notes: string;
  status?: ExpenseStatus;
  recordedByUid: string;
  recordedByName: string;
  approvedByUid?: string;
  approvedByName?: string;
  approvedAtIso?: string;
  paidByUid?: string;
  paidByName?: string;
  paidAtIso?: string;
  rejectionReason?: string;
  reversalReason?: string;
  journalEntryId?: string;
  reversalJournalEntryId?: string;
  committeeUids: string[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AuditLogEntry {
  logId: string;
  eventType: AuditEventType;
  actorUid: string;
  actorName: string;
  actorRole: string;
  targetType: string;
  targetId: string;
  summary: string;
  committeeUids: string[];
  createdAt: Timestamp;
}

export interface Notice {
  id: string;
  title: string;
  body: string;
  category: NoticeCategory;
  pinned: boolean;
  authorUid: string;
  authorName: string;
  committeeUids: string[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Complaint {
  id: string;
  flatId: string;
  residentUid: string;
  residentName: string;
  category: ComplaintCategory;
  title: string;
  description: string;
  status: ComplaintStatus;
  adminRemarks: string;
  committeeUids: string[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ChangeRequest {
  requestId: string;
  flatId: string;
  residentUid: string;
  residentName: string;
  requestType: ChangeRequestType;
  summary: string;
  proposedVehicleNumbers: string[];
  details: string;
  status: ChangeRequestStatus;
  reviewedByUid: string;
  reviewedByName: string;
  reviewNote: string;
  committeeUids: string[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ArchiveRecord {
  archiveId: string;
  label: string;
  cutoffMonth: string;
  billsCount: number;
  expensesCount: number;
  totalBilled: number;
  totalCollected: number;
  bankCollections: number;
  cashCollections: number;
  bankExpenses: number;
  cashExpenses: number;
  netDeltaBank: number;
  netDeltaCash: number;
  purged: boolean;
  archivedByUid: string;
  archivedByName: string;
  committeeUids: string[];
  createdAt: Timestamp;
}

export interface ArchivePreview {
  cutoffMonth: string;
  eligibleBills: MaintenanceBill[];
  skippedUnpaidBillsCount: number;
  eligibleExpenses: SocietyExpense[];
  totalBilled: number;
  totalCollected: number;
  bankCollections: number;
  cashCollections: number;
  bankExpenses: number;
  cashExpenses: number;
  netDeltaBank: number;
  netDeltaCash: number;
}

export interface FundBalances {
  openingBank: number;
  openingCash: number;
  bankCollections: number;
  cashCollections: number;
  bankExpenses: number;
  cashExpenses: number;
  bankBalance: number;
  cashBalance: number;
  netFundBalance: number;
  totalExpenses: number;
  pendingExpensesAmount: number;
  chequesInClearing: number;
  pendingUtrAmount: number;
  memberAdvancesTotal: number;
  journalEntryCount: number;
  ledgerTotalDebits: number;
  ledgerTotalCredits: number;
  ledgerIsBalanced: boolean;
}

export interface FlatArrearsSummary {
  flatId: string;
  ownerName: string;
  occupancyStatus: OccupancyStatus;
  unpaidMonthsCount: number;
  totalArrears: number;
  oldestUnpaidMonth: string;
  latestBill: MaintenanceBill;
  unpaidBills: MaintenanceBill[];
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatMonthLabel(ym: string): string {
  if (!BILLING_MONTH_REGEX.test(ym)) return ym;
  const [y, m] = ym.split('-').map(Number);
  const date = new Date(y, m - 1, 1);
  return date.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

export function getCurrentBillingMonth(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getOffsetBillingMonth(offsetMonths: number): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() + offsetMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function clampStr(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

/**
 * Computes strictly verified society bank, cash, clearing, advance, and double-entry trial balances.
 * - Unverified UTR claims (`submitted_unverified`), pending cheques (`pending_clearance`), rejected/bounced/reversed
 *   payments, and non-`paid` expenses (`draft`, `submitted`, `approved`, `rejected`, `reversed`) NEVER alter live balances.
 * - Verified independent `/payments` are reconciled cleanly with any pre-existing legacy bill payments without double-counting.
 */
export function computeFundBalances(
  config: BuildingConfig | null,
  bills: MaintenanceBill[],
  expenses: SocietyExpense[],
  payments: SocietyPayment[] = [],
  journalEntries: JournalEntry[] = []
): FundBalances {
  const openingBank = config?.openingBankBalance ?? 0;
  const openingCash = config?.openingCashBalance ?? 0;

  let bankCollections = 0;
  let cashCollections = 0;
  let chequesInClearing = 0;
  let pendingUtrAmount = 0;
  let memberAdvancesTotal = 0;

  // Track amounts already accounted for on bills via independent verified payments to avoid double-counting
  const billPaidViaPayments = new Map<string, number>();

  payments.forEach((p) => {
    if (p.verificationStatus === 'verified_cleared') {
      if (p.paymentMode === 'Cash') cashCollections += p.amount;
      else bankCollections += p.amount;
      memberAdvancesTotal += Math.max(0, p.unallocatedAmount || 0);
      (p.allocations || []).forEach((alloc) => {
        billPaidViaPayments.set(
          alloc.billId,
          (billPaidViaPayments.get(alloc.billId) || 0) + alloc.allocatedAmount
        );
      });
    } else if (p.verificationStatus === 'pending_clearance') {
      chequesInClearing += p.amount;
    } else if (p.verificationStatus === 'submitted_unverified') {
      pendingUtrAmount += p.amount;
    }
  });

  // Include legacy pre-ledger settled bill collections that were not posted through /payments
  bills.forEach((b) => {
    const trackedViaPayments = billPaidViaPayments.get(b.billId) || 0;
    const legacyRemainder = Math.max(0, b.amountPaid - trackedViaPayments);
    if (legacyRemainder > 0 && (b.status === 'paid' || b.status === 'partial')) {
      if (b.paymentMode === 'Cash') cashCollections += legacyRemainder;
      else bankCollections += legacyRemainder;
    }
    if (b.status === 'pending_verification') {
      const hasMatchingPayment = payments.some(
        (p) =>
          p.verificationStatus === 'submitted_unverified' &&
          (p.allocations || []).some((a) => a.billId === b.billId)
      );
      if (!hasMatchingPayment) {
        pendingUtrAmount += Math.max(0, b.totalAmount - b.amountPaid);
      }
    }
  });

  let bankExpenses = 0;
  let cashExpenses = 0;
  let pendingExpensesAmount = 0;
  expenses.forEach((e) => {
    const st = getEffectiveExpenseStatus(e);
    if (st === 'submitted' || st === 'approved') {
      pendingExpensesAmount += e.amount;
      return;
    }
    // Only PAID expenses (or legacy expenses without status field) reduce live society funds!
    if (st !== 'paid') return;
    if (e.paymentMode === 'Cash') cashExpenses += e.amount;
    else bankExpenses += e.amount;
  });

  let ledgerTotalDebits = 0;
  let ledgerTotalCredits = 0;
  journalEntries.forEach((j) => {
    ledgerTotalDebits += j.totalDebit || 0;
    ledgerTotalCredits += j.totalCredit || 0;
  });
  ledgerTotalDebits = Math.round(ledgerTotalDebits * 100) / 100;
  ledgerTotalCredits = Math.round(ledgerTotalCredits * 100) / 100;

  const bankBalance = openingBank + bankCollections - bankExpenses;
  const cashBalance = openingCash + cashCollections - cashExpenses;

  return {
    openingBank,
    openingCash,
    bankCollections,
    cashCollections,
    bankExpenses,
    cashExpenses,
    bankBalance,
    cashBalance,
    netFundBalance: bankBalance + cashBalance,
    totalExpenses: bankExpenses + cashExpenses,
    pendingExpensesAmount,
    chequesInClearing,
    pendingUtrAmount,
    memberAdvancesTotal,
    journalEntryCount: journalEntries.length,
    ledgerTotalDebits,
    ledgerTotalCredits,
    ledgerIsBalanced: Math.abs(ledgerTotalDebits - ledgerTotalCredits) < 0.01,
  };
}

export function computeFlatArrears(bills: MaintenanceBill[]): FlatArrearsSummary[] {
  const map = new Map<string, MaintenanceBill[]>();
  bills.forEach((b) => {
    const balance = Math.max(0, b.totalAmount - b.amountPaid);
    if (b.status !== 'paid' && balance > 0) {
      const list = map.get(b.flatId) || [];
      list.push(b);
      map.set(b.flatId, list);
    }
  });

  const result: FlatArrearsSummary[] = [];
  map.forEach((unpaidList, flatId) => {
    const sortedAsc = [...unpaidList].sort((a, b) => a.billingMonth.localeCompare(b.billingMonth));
    const totalArrears = sortedAsc.reduce(
      (sum, b) => sum + Math.max(0, b.totalAmount - b.amountPaid),
      0
    );
    const latestBill = sortedAsc[sortedAsc.length - 1];
    result.push({
      flatId,
      ownerName: latestBill.ownerName,
      occupancyStatus: latestBill.occupancyStatus,
      unpaidMonthsCount: sortedAsc.length,
      totalArrears,
      oldestUnpaidMonth: sortedAsc[0].billingMonth,
      latestBill,
      unpaidBills: sortedAsc,
    });
  });

  return result.sort((a, b) => {
    if (b.totalArrears !== a.totalArrears) return b.totalArrears - a.totalArrears;
    return a.flatId.localeCompare(b.flatId);
  });
}

export function computeArchivePreview(
  bills: MaintenanceBill[],
  expenses: SocietyExpense[],
  cutoffMonth: string
): ArchivePreview {
  const olderBills = bills.filter((b) => b.billingMonth < cutoffMonth);
  const eligibleBills = olderBills.filter((b) => b.status === 'paid');
  const skippedUnpaidBillsCount = olderBills.length - eligibleBills.length;
  const eligibleExpenses = expenses.filter(
    (e) => e.billingMonth < cutoffMonth && getEffectiveExpenseStatus(e) === 'paid'
  );

  let totalBilled = 0;
  let totalCollected = 0;
  let bankCollections = 0;
  let cashCollections = 0;
  eligibleBills.forEach((b) => {
    totalBilled += b.totalAmount;
    totalCollected += b.amountPaid;
    if (b.amountPaid > 0) {
      if (b.paymentMode === 'Cash') cashCollections += b.amountPaid;
      else bankCollections += b.amountPaid;
    }
  });

  let bankExpenses = 0;
  let cashExpenses = 0;
  eligibleExpenses.forEach((e) => {
    if (e.paymentMode === 'Cash') cashExpenses += e.amount;
    else bankExpenses += e.amount;
  });

  return {
    cutoffMonth,
    eligibleBills,
    skippedUnpaidBillsCount,
    eligibleExpenses,
    totalBilled,
    totalCollected,
    bankCollections,
    cashCollections,
    bankExpenses,
    cashExpenses,
    netDeltaBank: bankCollections - bankExpenses,
    netDeltaCash: cashCollections - cashExpenses,
  };
}
