import type { Timestamp } from 'firebase/firestore';

export type OccupancyStatus = 'owner_occupied' | 'rented' | 'empty';
export type BhkType = '1 BHK' | '2 BHK';
export type Wing = 'A1' | 'A2';
export type BillStatus = 'unpaid' | 'pending_verification' | 'partial' | 'paid';
export type PaymentMode = '' | 'UPI' | 'Bank Transfer' | 'Cash' | 'Cheque';
export type ExpensePaymentMode = 'Bank' | 'Cash';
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
export type ComplaintCategory = 'Plumbing' | 'Electrical' | 'Lift' | 'Security' | 'Housekeeping' | 'Parking' | 'Other';
export type ComplaintStatus = 'pending_approval' | 'open' | 'in_progress' | 'resolved' | 'rejected';
export type MemberType = 'owner' | 'tenant' | 'committee';
export type MemberStatus = 'approved' | 'revoked';
export type AccessRequestStatus = 'pending' | 'approved' | 'rejected';
export type CommitteeRole = 'secretary' | 'treasurer' | 'accountant';
export type StaffRole = 'owner' | CommitteeRole;
export type ChangeRequestType = 'vehicle_update' | 'contact_update' | 'general_record';
export type ChangeRequestStatus = 'pending_approval' | 'approved' | 'rejected';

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

export interface BuildingConfig {
  buildingName: string;
  address: string;
  registrationNo: string;
  totalFlats: number;
  defaultMaintenanceAmount: number;
  sinkingFundAmount: number;
  applyNonOccupancyCharge: boolean;
  nonOccupancyPercent: number;
  openingBankBalance: number;
  openingCashBalance: number;
  upiId: string;
  bankName: string;
  accountNumber: string;
  ifscCode: string;
  secretaryName: string;
  initialized: boolean;
  committeeUids: string[];
  updatedAt: Timestamp;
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
  tenantName: string;
  parkingSlot: string;
  vehicleNumbers: string[];
  monthlyMaintenance: number;
  residentUid: string;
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
  totalAmount: number;
  amountPaid: number;
  status: BillStatus;
  dueDate: string;
  paymentMode: PaymentMode;
  paymentRef: string;
  receiptNo: string;
  paidDate: string;
  residentUid: string;
  committeeUids: string[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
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
  recordedByUid: string;
  recordedByName: string;
  committeeUids: string[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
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

export function computeFundBalances(
  config: BuildingConfig | null,
  bills: MaintenanceBill[],
  expenses: SocietyExpense[]
): FundBalances {
  const openingBank = config?.openingBankBalance ?? 0;
  const openingCash = config?.openingCashBalance ?? 0;

  let bankCollections = 0;
  let cashCollections = 0;
  bills.forEach((b) => {
    if (b.amountPaid > 0) {
      if (b.paymentMode === 'Cash') cashCollections += b.amountPaid;
      else bankCollections += b.amountPaid;
    }
  });

  let bankExpenses = 0;
  let cashExpenses = 0;
  expenses.forEach((e) => {
    if (e.paymentMode === 'Cash') cashExpenses += e.amount;
    else bankExpenses += e.amount;
  });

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
  const eligibleExpenses = expenses.filter((e) => e.billingMonth < cutoffMonth);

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

