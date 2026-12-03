import { Timestamp } from 'firebase/firestore';

export type Wing = 'A' | 'B';
export type BhkType = '2 BHK' | '3 BHK';
export type OccupancyStatus = 'owner_occupied' | 'rented' | 'empty';
export type BillStatus = 'unpaid' | 'pending_verification' | 'partial' | 'paid';
export type PaymentMode = '' | 'UPI' | 'Bank Transfer' | 'Cash' | 'Cheque';
export type MemberType = 'owner' | 'tenant' | 'committee';
export type MemberStatus = 'approved' | 'revoked';
export type AccessRequestStatus = 'pending' | 'approved' | 'rejected';
export type NoticeCategory = 'General' | 'Maintenance' | 'Water & Power' | 'Meeting' | 'Urgent';
export type ComplaintCategory = 'Plumbing' | 'Electrical' | 'Lift' | 'Security' | 'Housekeeping' | 'Parking' | 'Other';
export type ComplaintStatus = 'open' | 'in_progress' | 'resolved';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'nikhilsharma9653341@gmail.com';

export const VALIDATION_PATTERNS = {
  flatId: /^[AB]-[1-7]0[1-4]$/,
  month: /^\d{4}-\d{2}$/,
  docId: /^[a-zA-Z0-9_-]+$/,
} as const;

export const FIELD_LIMITS = {
  buildingName: 80,
  address: 200,
  registrationNo: 60,
  upiId: 100,
  bankName: 100,
  accountNumber: 40,
  ifscCode: 20,
  secretaryName: 80,
  personName: 80,
  email: 120,
  phone: 20,
  parkingSlot: 20,
  vehicleNo: 20,
  maxVehicles: 4,
  dateStr: 20,
  notes: 500,
  paymentRef: 80,
  receiptNo: 40,
  noticeTitle: 120,
  noticeBody: 2000,
  complaintTitle: 120,
  complaintDesc: 1000,
  adminRemarks: 500,
  requestNote: 240,
} as const;

export interface BuildingConfig {
  buildingName: string;
  address: string;
  registrationNo: string;
  totalFlats: number;
  defaultMaintenanceAmount: number;
  vacantMaintenanceAmount: number;
  sinkingFundAmount: number;
  upiId: string;
  bankName: string;
  accountNumber: string;
  ifscCode: string;
  secretaryName: string;
  initialized: boolean;
  committeeUids: string[];
  updatedAt?: Timestamp;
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
  updatedAt?: Timestamp;
}

export interface NoticeBoardItem {
  id: string;
  title: string;
  body: string;
  category: NoticeCategory;
  pinned: boolean;
  authorName: string;
  createdDate: string;
}

export interface NoticeBoard {
  items: NoticeBoardItem[];
  updatedAt?: Timestamp;
}

export interface AdminRecord {
  uid: string;
  email: string;
  name: string;
  designation: string;
  createdAt?: Timestamp;
}

export interface BuildingMember {
  uid: string;
  email: string;
  name: string;
  flatId: string;
  memberType: MemberType;
  status: MemberStatus;
  committeeUids: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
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
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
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
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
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
  updatedAt?: Timestamp;
}

export interface MaintenanceBill {
  billId: string;
  flatId: string;
  billingMonth: string;
  ownerName: string;
  occupancyStatus: OccupancyStatus;
  baseAmount: number;
  sinkingFund: number;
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
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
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
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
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
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type AppTab = 'dashboard' | 'flats' | 'billing' | 'notices' | 'building';
