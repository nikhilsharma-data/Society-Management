import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, FIREBASE_PROJECT_ID, handleFirestoreError, OperationType } from './firebase';
import {
  ALL_56_FLAT_IDS,
  DEFAULT_SOCIETY_ADDRESS,
  DEFAULT_SOCIETY_NAME,
  computeFlatArrears,
  computeFundBalances,
  getCurrentBillingMonth,
  getDisplaySocietyAddress,
  getOffsetBillingMonth,
  type ArchiveRecord,
  type BhkType,
  type BillStatus,
  type BuildingConfig,
  type BuildingMember,
  type ChangeRequest,
  type Complaint,
  type ComplaintCategory,
  type DirectoryFlatItem,
  type ExpenseCategory,
  type ExpensePaymentMode,
  type Flat,
  type MaintenanceBill,
  type Notice,
  type NoticeBoardItem,
  type NoticeCategory,
  type OccupancyStatus,
  type PaymentMode,
  type SocietyExpense,
  type Wing,
} from '../types/society';

const MUMBAI_OWNER_NAMES = [
  'Rajesh Sharma', 'Sunita Kulkarni', 'Vikram Deshmukh', 'Meera Nair',
  'Amitabh Joshi', 'Priya Menon', 'Suresh Iyer', 'Kavita Patil',
  'Rohan Malhotra', 'Anjali Verma', 'Deepak Agarwal', 'Neha Kapoor',
  'Prakash Sawant', 'Shweta Bhatia', 'Manoj Tiwari', 'Rekha Chawla',
  'Siddharth Jain', 'Pooja Sengupta', 'Arvind Mehta', 'Divya Bansal',
  'Harish Kulkarni', 'Nandini Krishnan', 'Gaurav Saxena', 'Ritu Khanna',
  'Ashok Deshpande', 'Swati Gokhale', 'Kiran Hegde', 'Sonal Mittal',
  'Nitin Choudhary', 'Archana Dubey', 'Vivek Banerjee', 'Pallavi Apte',
  'Ramesh Pillai', 'Bhavna Trivedi', 'Sanjay Arora', 'Madhuri Pawar',
  'Dinesh Reddy', 'Shalini Sinha', 'Alok Mishra', 'Preeti Talwar',
  'Mahesh Shetty', 'Komal Rathore', 'Tarun Bhardwaj', 'Vandana Kadam',
  'Yogesh Parikh', 'Smita Phadke', 'Rajiv Nambiar', 'Geeta Mahajan',
  'Pankaj Srivastava', 'Aarti Choudhury', 'Hemant Kulkarni', 'Usha Subramanian',
  'Nikhil Gokhale', 'Lata Bhandari', 'Devendra Thakur', 'Seema Kaul',
];

const TENANT_NAMES = [
  'Karan & Sneha Oberoi', 'Aarav & Tanya Roy', 'Pranav Deshpande',
  'Rishabh & Aditi Jain', 'Varun Menon', 'Nikhila & Arjun Nair',
  'Shubham Kulkarni', 'Tushar Verma', 'Ananya Chatterjee',
  'Mohit & Kriti Gupta', 'Saurabh Joshi', 'Harsha Vardhan',
  'Ishaan Kapoor',
];

const RENTED_INDICES = new Set([1, 4, 8, 12, 16, 21, 25, 30, 34, 39, 43, 47, 52]);
const EMPTY_INDICES = new Set([6, 14, 23, 32, 41, 49, 54]);
// Flats with multi-month arrears so Committee can test Defaulter Report immediately
const MULTI_MONTH_DEFAULTER_3M = new Set([7, 33]);
const MULTI_MONTH_DEFAULTER_2M = new Set([14, 22, 44]);

interface WriteOp {
  ref: ReturnType<typeof doc>;
  data: Record<string, unknown>;
}

async function commitSetOpsInChunks(
  ops: WriteOp[],
  pathLabel: string,
  chunkSize = 12
): Promise<void> {
  for (let i = 0; i < ops.length; i += chunkSize) {
    const slice = ops.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    slice.forEach((op) => batch.set(op.ref, op.data));
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, pathLabel);
    }
  }
}

async function commitDeleteRefsInChunks(
  refs: Array<ReturnType<typeof doc>>,
  pathLabel: string,
  chunkSize = 20
): Promise<void> {
  for (let i = 0; i < refs.length; i += chunkSize) {
    const slice = refs.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    slice.forEach((r) => batch.delete(r));
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, pathLabel);
    }
  }
}

const NON_PRODUCTION_PROJECT_PREFIX = /^(demo-|dev-|staging-|local-|test-)/i;

export function isDevDestructiveResetAllowed(opts: {
  isDev: boolean;
  allowFlag: string | undefined;
  projectId: string;
  allowedProjectId: string | undefined;
}): boolean {
  const projectId = (opts.projectId || '').trim();
  const allowedProjectId = (opts.allowedProjectId || '').trim();
  return (
    opts.isDev === true &&
    opts.allowFlag === 'true' &&
    projectId.length > 0 &&
    projectId === allowedProjectId &&
    NON_PRODUCTION_PROJECT_PREFIX.test(projectId)
  );
}

export const ALLOW_DEV_DESTRUCTIVE_RESET = isDevDestructiveResetAllowed({
  isDev: Boolean(import.meta.env.DEV),
  allowFlag: import.meta.env.VITE_ALLOW_DEV_RESET,
  projectId: FIREBASE_PROJECT_ID,
  allowedProjectId: import.meta.env.VITE_DEV_RESET_PROJECT_ID,
});

export async function wipeLegacySocietyData(params: {
  existingFlats: Flat[];
  existingBills: MaintenanceBill[];
  existingExpenses: SocietyExpense[];
  existingNotices: Notice[];
  existingComplaints: Complaint[];
  existingChangeRequests?: ChangeRequest[];
  existingArchives?: ArchiveRecord[];
}): Promise<void> {
  if (!ALLOW_DEV_DESTRUCTIVE_RESET) {
    throw new Error(
      'Destructive reset is disabled in production to protect society financial records and audit history.'
    );
  }
  const flatContactRefs = params.existingFlats.map((f) =>
    doc(db, 'flats', f.flatNumber, 'private', 'contacts')
  );
  const flatRefs = params.existingFlats.map((f) => doc(db, 'flats', f.flatNumber));
  const billRefs = params.existingBills.map((b) => doc(db, 'maintenanceBills', b.billId));
  const expenseRefs = params.existingExpenses.map((e) => doc(db, 'expenses', e.expenseId));
  const noticeRefs = params.existingNotices.map((n) => doc(db, 'notices', n.id));
  const complaintRefs = params.existingComplaints.map((c) => doc(db, 'complaints', c.id));
  const changeReqRefs = (params.existingChangeRequests || []).map((cr) =>
    doc(db, 'changeRequests', cr.requestId)
  );
  const archiveRefs = (params.existingArchives || []).map((a) => doc(db, 'archives', a.archiveId));

  await commitDeleteRefsInChunks(billRefs, 'maintenanceBills');
  await commitDeleteRefsInChunks(expenseRefs, 'expenses');
  await commitDeleteRefsInChunks(complaintRefs, 'complaints');
  await commitDeleteRefsInChunks(noticeRefs, 'notices');
  await commitDeleteRefsInChunks(changeReqRefs, 'changeRequests');
  await commitDeleteRefsInChunks(archiveRefs, 'archives');
  await commitDeleteRefsInChunks(flatContactRefs, 'flats/private/contacts');
  await commitDeleteRefsInChunks(flatRefs, 'flats');
}

export async function clearDummyDataAndStartFresh(params: {
  ownerUid: string;
  ownerName: string;
  committeeUids: string[];
  existingConfig: BuildingConfig | null;
  existingFlats: Flat[];
  existingBills: MaintenanceBill[];
  existingExpenses: SocietyExpense[];
  existingNotices: Notice[];
  existingComplaints: Complaint[];
  existingChangeRequests: ChangeRequest[];
  existingArchives: ArchiveRecord[];
  approvedMembers: BuildingMember[];
}): Promise<void> {
  if (!ALLOW_DEV_DESTRUCTIVE_RESET) {
    throw new Error(
      'Clear Dummy Data & Reset is permanently disabled in production builds. Use a separate development Firebase project for test resets.'
    );
  }
  // 1. Permanently delete all existing bills, expenses, notices, complaints, change requests, archives, and old flats/contacts
  await wipeLegacySocietyData({
    existingFlats: params.existingFlats,
    existingBills: params.existingBills,
    existingExpenses: params.existingExpenses,
    existingNotices: params.existingNotices,
    existingComplaints: params.existingComplaints,
    existingChangeRequests: params.existingChangeRequests,
    existingArchives: params.existingArchives,
  });

  const currentMonth = getCurrentBillingMonth();
  const safeCommitteeUids = Array.from(
    new Set([params.ownerUid, ...params.committeeUids].filter(Boolean))
  ).slice(0, 10);

  const defaultMaint = params.existingConfig?.defaultMaintenanceAmount ?? 2200;
  const sinkingFund = params.existingConfig?.sinkingFundAmount ?? 500;
  const monthlyMaintenance = defaultMaint + sinkingFund;

  // Preserve any real approved resident links so verified members stay connected to their flat
  const memberByFlat = new Map<string, BuildingMember>();
  params.approvedMembers
    .filter((m) => m.status === 'approved')
    .forEach((m) => {
      if (!memberByFlat.has(m.flatId)) {
        memberByFlat.set(m.flatId, m);
      }
    });

  // 2. Keep real society profile & UPI/bank details, reset dummy opening balances to ₹0
  const freshConfig = {
    buildingName: (params.existingConfig?.buildingName || DEFAULT_SOCIETY_NAME).slice(0, 80),
    address: getDisplaySocietyAddress(params.existingConfig?.address).slice(0, 200),
    registrationNo: (params.existingConfig?.registrationNo || '').slice(0, 60),
    totalFlats: 56,
    defaultMaintenanceAmount: defaultMaint,
    sinkingFundAmount: sinkingFund,
    applyNonOccupancyCharge: Boolean(params.existingConfig?.applyNonOccupancyCharge ?? false),
    nonOccupancyPercent: params.existingConfig?.nonOccupancyPercent ?? 10,
    openingBankBalance: 0,
    openingCashBalance: 0,
    upiId: (params.existingConfig?.upiId || '').slice(0, 100),
    bankName: (params.existingConfig?.bankName || '').slice(0, 100),
    accountNumber: (params.existingConfig?.accountNumber || '').slice(0, 40),
    ifscCode: (params.existingConfig?.ifscCode || '').slice(0, 20),
    secretaryName: (params.existingConfig?.secretaryName || params.ownerName || '').slice(0, 80),
    initialized: true,
    committeeUids: safeCommitteeUids,
    updatedAt: serverTimestamp(),
  };

  await commitSetOpsInChunks(
    [
      {
        ref: doc(db, 'building', 'publicConfig'),
        data: {
          buildingName: freshConfig.buildingName,
          address: freshConfig.address,
          registrationNo: freshConfig.registrationNo,
          totalFlats: 56,
          upiId: freshConfig.upiId,
          upiPayeeName: (params.existingConfig?.upiPayeeName || freshConfig.buildingName).slice(0, 80),
          publicPaymentInstructions: (
            params.existingConfig?.publicPaymentInstructions ||
            'Pay via UPI and submit UTR in My Bills for verification.'
          ).slice(0, 240),
          allowBankTransferDisplay: Boolean(params.existingConfig?.allowBankTransferDisplay ?? false),
          updatedAt: serverTimestamp(),
        },
      },
      {
        ref: doc(db, 'building', 'privateConfig'),
        data: {
          bankName: freshConfig.bankName,
          accountNumber: freshConfig.accountNumber,
          ifscCode: freshConfig.ifscCode,
          secretaryName: freshConfig.secretaryName,
          treasurerName: (params.existingConfig?.treasurerName || '').slice(0, 80),
          defaultMaintenanceAmount: freshConfig.defaultMaintenanceAmount,
          sinkingFundAmount: freshConfig.sinkingFundAmount,
          repairFundAmount: params.existingConfig?.repairFundAmount ?? 0,
          applyNonOccupancyCharge: freshConfig.applyNonOccupancyCharge,
          nonOccupancyPercent: freshConfig.nonOccupancyPercent,
          openingBankBalance: 0,
          openingCashBalance: 0,
          initialized: true,
          committeeUids: safeCommitteeUids,
          updatedAt: serverTimestamp(),
        },
      },
      { ref: doc(db, 'building', 'config'), data: freshConfig },
      {
        ref: doc(db, 'building', 'routing'),
        data: { committeeUids: safeCommitteeUids, updatedAt: serverTimestamp() },
      },
    ],
    'building/config',
    4
  );

  // 3. Create 56 clean blank flats (A1-101..A2-704) + empty private contacts
  const flatOps: WriteOp[] = [];
  const contactOps: WriteOp[] = [];
  const directoryItems: DirectoryFlatItem[] = [];

  ALL_56_FLAT_IDS.forEach((flatNumber) => {
    const [wingStr, unitStr] = flatNumber.split('-');
    const wing = wingStr as Wing;
    const floor = Number(unitStr[0]);
    const unitNum = Number(unitStr.slice(1));
    const bhkType: BhkType = unitNum <= 2 ? '1 BHK' : '2 BHK';
    const areaSqFt = bhkType === '1 BHK' ? 620 : 940;
    const linkedMember = memberByFlat.get(flatNumber);
    const ownerName =
      linkedMember && linkedMember.memberType === 'owner'
        ? linkedMember.name.slice(0, 80)
        : 'Not Updated';

    flatOps.push({
      ref: doc(db, 'flats', flatNumber),
      data: {
        flatNumber,
        wing,
        floor,
        bhkType,
        areaSqFt,
        occupancyStatus: 'owner_occupied' as OccupancyStatus,
        ownerName,
        tenantName: '',
        parkingSlot: '',
        vehicleNumbers: [],
        monthlyMaintenance,
        residentUid: linkedMember?.uid || '',
        committeeUids: safeCommitteeUids,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    });

    contactOps.push({
      ref: doc(db, 'flats', flatNumber, 'private', 'contacts'),
      data: {
        flatId: flatNumber,
        ownerPhone: '',
        ownerEmail: linkedMember && linkedMember.memberType === 'owner' ? linkedMember.email : '',
        tenantPhone: '',
        leaseStart: '',
        leaseEnd: '',
        policeVerified: false,
        monthlyRent: 0,
        emptySince: '',
        emptyKeyHolder: '',
        emptyKeyPhone: '',
        notes: '',
        updatedAt: serverTimestamp(),
      },
    });

    directoryItems.push({
      flatNumber,
      wing,
      floor,
      bhkType,
      occupancyStatus: 'owner_occupied',
      ownerName,
      tenantName: '',
      parkingSlot: '',
    });
  });

  await commitSetOpsInChunks(flatOps, 'flats', 12);
  await commitSetOpsInChunks(contactOps, 'flats/private/contacts', 12);

  // 4. Write clean zeroed summary, fresh 56-flat directory, and empty notice board
  await commitSetOpsInChunks(
    [
      {
        ref: doc(db, 'building', 'summary'),
        data: {
          totalFlats: 56,
          ownerOccupiedCount: 56,
          rentedCount: 0,
          emptyCount: 0,
          currentMonth,
          totalBilled: 0,
          totalCollected: 0,
          unpaidFlatsCount: 0,
          totalArrears: 0,
          totalExpenses: 0,
          bankBalance: 0,
          cashBalance: 0,
          updatedAt: serverTimestamp(),
        },
      },
      {
        ref: doc(db, 'building', 'directory'),
        data: {
          items: directoryItems,
          updatedAt: serverTimestamp(),
        },
      },
      {
        ref: doc(db, 'building', 'noticeBoard'),
        data: {
          items: [],
          updatedAt: serverTimestamp(),
        },
      },
    ],
    'building/fresh-meta',
    3
  );
}

export async function initializeSaiMansarovarSociety(
  adminUid: string,
  adminName: string,
  customBuildingName?: string
): Promise<void> {
  const currentMonth = getCurrentBillingMonth();
  const prevMonth1 = getOffsetBillingMonth(-1);
  const prevMonth2 = getOffsetBillingMonth(-2);
  const monthsToSeed = [prevMonth2, prevMonth1, currentMonth];

  const buildingName = (customBuildingName || DEFAULT_SOCIETY_NAME).trim().slice(0, 80);
  const committeeUids = [adminUid];

  // Maharashtra CHS equal service charges per flat (Bye-Law 67)
  const equalServiceCharge = 2200;
  const sinkingFundAmount = 500;
  const applyNonOccupancyCharge = false;
  const nonOccupancyPercent = 10;
  const openingBankBalance = 245000;
  const openingCashBalance = 18500;

  const configData: Omit<BuildingConfig, 'updatedAt'> = {
    buildingName,
    address: DEFAULT_SOCIETY_ADDRESS,
    registrationNo: 'DEMO-REG-0000',
    totalFlats: 56,
    defaultMaintenanceAmount: equalServiceCharge,
    sinkingFundAmount,
    applyNonOccupancyCharge,
    nonOccupancyPercent,
    openingBankBalance,
    openingCashBalance,
    upiId: 'demo.society@upi',
    bankName: 'Demo Co-operative Bank',
    accountNumber: '000000000000',
    ifscCode: 'DEMO0000000',
    secretaryName: adminName.slice(0, 80) || 'Hon. Secretary',
    initialized: true,
    committeeUids,
  };

  await commitSetOpsInChunks(
    [
      {
        ref: doc(db, 'building', 'publicConfig'),
        data: {
          buildingName: configData.buildingName,
          address: configData.address,
          registrationNo: configData.registrationNo,
          totalFlats: 56,
          upiId: configData.upiId,
          upiPayeeName: configData.buildingName,
          publicPaymentInstructions: 'Pay via UPI and submit UTR in My Bills for verification.',
          allowBankTransferDisplay: false,
          updatedAt: serverTimestamp(),
        },
      },
      {
        ref: doc(db, 'building', 'privateConfig'),
        data: {
          bankName: configData.bankName,
          accountNumber: configData.accountNumber,
          ifscCode: configData.ifscCode,
          secretaryName: configData.secretaryName,
          treasurerName: '',
          defaultMaintenanceAmount: configData.defaultMaintenanceAmount,
          sinkingFundAmount: configData.sinkingFundAmount,
          repairFundAmount: 0,
          applyNonOccupancyCharge: configData.applyNonOccupancyCharge,
          nonOccupancyPercent: configData.nonOccupancyPercent,
          openingBankBalance: configData.openingBankBalance,
          openingCashBalance: configData.openingCashBalance,
          initialized: true,
          committeeUids,
          updatedAt: serverTimestamp(),
        },
      },
      {
        ref: doc(db, 'building', 'config'),
        data: { ...configData, updatedAt: serverTimestamp() },
      },
      {
        ref: doc(db, 'building', 'routing'),
        data: { committeeUids, updatedAt: serverTimestamp() },
      },
    ],
    'building/config',
    4
  );

  // Build all 56 Flats: Wing A1 (A1-101..A1-704) & Wing A2 (A2-101..A2-704)
  // Every floor in each wing: units 01 & 02 are 1 BHK, units 03 & 04 are 2 BHK
  const flatOps: WriteOp[] = [];
  const contactOps: WriteOp[] = [];
  const generatedFlats: Flat[] = [];
  const directoryItems: DirectoryFlatItem[] = [];
  let tenantCursor = 0;

  ALL_56_FLAT_IDS.forEach((flatId, index) => {
    const [wingStr, numStr] = flatId.split('-');
    const wing = wingStr as Wing;
    const floor = Number(numStr[0]);
    const unit = Number(numStr[2]);
    const bhkType: BhkType = unit <= 2 ? '1 BHK' : '2 BHK';
    const areaSqFt = bhkType === '1 BHK' ? 620 : 940;
    const ownerName = MUMBAI_OWNER_NAMES[index] || `Owner ${flatId}`;

    let occupancyStatus: OccupancyStatus = 'owner_occupied';
    let tenantName = '';
    if (RENTED_INDICES.has(index)) {
      occupancyStatus = 'rented';
      tenantName = TENANT_NAMES[tenantCursor % TENANT_NAMES.length];
      tenantCursor++;
    } else if (EMPTY_INDICES.has(index)) {
      occupancyStatus = 'empty';
    }

    const monthlyMaintenance = equalServiceCharge + sinkingFundAmount;
    const parkingSlot = `P-${flatId}`;
    const vehicleNumbers =
      occupancyStatus === 'empty'
        ? []
        : index % 3 === 0
        ? [`MH-02-SM-${1100 + index * 17}`, `MH-02-EV-${4200 + index * 9}`]
        : [`MH-02-CH-${2300 + index * 13}`];

    const flatData = {
      flatNumber: flatId,
      wing,
      floor,
      bhkType,
      areaSqFt,
      occupancyStatus,
      ownerName,
      jointOwnerNames: [],
      tenantName,
      parkingSlot,
      vehicleNumbers,
      monthlyMaintenance,
      nocExempt: false,
      residentUid: '',
      residentUids: [],
      committeeUids,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    flatOps.push({ ref: doc(db, 'flats', flatId), data: flatData });
    generatedFlats.push(flatData as unknown as Flat);
    directoryItems.push({
      flatNumber: flatId,
      wing,
      floor,
      bhkType,
      occupancyStatus,
      ownerName,
      tenantName,
      parkingSlot,
    });

    const phoneSuffix = String(10000000 + index * 13729).slice(0, 8);
    const tenantPhoneSuffix = String(20000000 + index * 19231).slice(0, 8);
    const emailSlug = ownerName.toLowerCase().replace(/[^a-z]+/g, '.');

    contactOps.push({
      ref: doc(db, 'flats', flatId, 'private', 'contacts'),
      data: {
        flatId,
        ownerPhone: `+91 98${phoneSuffix}`,
        ownerEmail: `${emailSlug}@example.com`,
        tenantPhone: occupancyStatus === 'rented' ? `+91 97${tenantPhoneSuffix}` : '',
        leaseStart: occupancyStatus === 'rented' ? '2026-04-01' : '',
        leaseEnd: occupancyStatus === 'rented' ? '2027-03-31' : '',
        policeVerified: occupancyStatus === 'rented' ? index % 4 !== 0 : false,
        monthlyRent: occupancyStatus === 'rented' ? (bhkType === '2 BHK' ? 38000 : 25000) : 0,
        emptySince: occupancyStatus === 'empty' ? '2026-08-15' : '',
        emptyKeyHolder:
          occupancyStatus === 'empty'
            ? index % 2 === 0
              ? 'Society Office Safe'
              : 'Owner Family (Mumbai)'
            : '',
        emptyKeyPhone: occupancyStatus === 'empty' ? `+91 98${phoneSuffix}` : '',
        notes:
          occupancyStatus === 'empty'
            ? 'Main water valve closed. Periodic monthly inspection scheduled.'
            : occupancyStatus === 'rented'
            ? 'Leave & License registered copy submitted to Secretary.'
            : 'Resident owner family.',
        updatedAt: serverTimestamp(),
      },
    });
  });

  await commitSetOpsInChunks(flatOps, 'flats', 12);
  await commitSetOpsInChunks(contactOps, 'flats/private/contacts', 12);

  // Seed 3 Months of Maintenance Bills (prevMonth2, prevMonth1, currentMonth)
  // Equal Maharashtra CHS charges for both 1 BHK and 2 BHK
  const billOps: WriteOp[] = [];
  const generatedBills: MaintenanceBill[] = [];

  monthsToSeed.forEach((month, mIdx) => {
    const [yearStr, monthStr] = month.split('-');
    const dueDate = `${yearStr}-${monthStr}-10`;
    const isCurrent = mIdx === 2;
    const isPrev1 = mIdx === 1;

    generatedFlats.forEach((flat, index) => {
      const baseAmount = equalServiceCharge;
      const sinkingFund = sinkingFundAmount;
      const nonOccupancyCharge = 0;
      const totalAmount = baseAmount + sinkingFund + nonOccupancyCharge;

      let status: BillStatus = 'paid';
      let amountPaid = totalAmount;
      let paymentMode: PaymentMode =
        index % 9 === 0 ? 'Cash' : index % 4 === 0 ? 'Bank Transfer' : 'UPI';
      let paymentRef =
        paymentMode === 'Cash'
          ? `CASH-${yearStr}${monthStr}-${index + 1}`
          : `UTR${yearStr}${monthStr}${String(100400 + index * 91)}`;
      let receiptNo = `SM-${yearStr}${monthStr}-${flat.flatNumber.replace('-', '')}`;
      let paidDate = `${yearStr}-${monthStr}-0${(index % 7) + 2}`;

      const isUnpaidThisMonth =
        MULTI_MONTH_DEFAULTER_3M.has(index) ||
        (MULTI_MONTH_DEFAULTER_2M.has(index) && (isPrev1 || isCurrent)) ||
        (isCurrent && (index % 8 === 0 || index === 19 || index === 51));

      if (isUnpaidThisMonth) {
        status = 'unpaid';
        amountPaid = 0;
        paymentMode = '';
        paymentRef = '';
        receiptNo = '';
        paidDate = '';
      } else if (isCurrent && (index === 5 || index === 29)) {
        status = 'pending_verification';
        amountPaid = 0;
        paymentMode = 'UPI';
        paymentRef = `UPI-VERIFY-${492810 + index}`;
        receiptNo = '';
        paidDate = '';
      } else if (isCurrent && (index === 13 || index === 38)) {
        status = 'partial';
        amountPaid = 1500;
        paymentMode = 'UPI';
        paymentRef = `UPI-PART-${88210 + index}`;
        receiptNo = `SM-${yearStr}${monthStr}-${flat.flatNumber.replace('-', '')}-P`;
        paidDate = `${yearStr}-${monthStr}-06`;
      }

      const billId = `${month}_${flat.flatNumber}`;
      const billData = {
        billId,
        flatId: flat.flatNumber,
        billingMonth: month,
        ownerName: flat.ownerName,
        occupancyStatus: flat.occupancyStatus,
        baseAmount,
        sinkingFund,
        nonOccupancyCharge,
        lateFee: 0,
        totalAmount,
        amountPaid,
        status,
        dueDate,
        paymentMode,
        paymentRef,
        receiptNo,
        paidDate,
        residentUid: '',
        committeeUids,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      billOps.push({ ref: doc(db, 'maintenanceBills', billId), data: billData });
      generatedBills.push(billData as unknown as MaintenanceBill);
    });
  });

  await commitSetOpsInChunks(billOps, 'maintenanceBills', 12);

  // Seed Realistic Mumbai Society Operating Expenses
  const starterExpenses: Array<{
    id: string;
    date: string;
    billingMonth: string;
    category: ExpenseCategory;
    title: string;
    vendorName: string;
    amount: number;
    paymentMode: ExpensePaymentMode;
    voucherRef: string;
    notes: string;
  }> = [
    {
      id: `exp_${currentMonth.replace('-', '')}_sec`,
      date: `${currentMonth}-03`,
      billingMonth: currentMonth,
      category: 'Security & Watchman',
      title: 'Day & Night Security Guard Salary (3 Guards)',
      vendorName: 'Shree Ganesh Security Services',
      amount: 42000,
      paymentMode: 'Bank',
      voucherRef: 'NEFT-882104',
      notes: 'Monthly invoice for Wings A1 & A2 main gate watchmen.',
    },
    {
      id: `exp_${currentMonth.replace('-', '')}_elec`,
      date: `${currentMonth}-05`,
      billingMonth: currentMonth,
      category: 'Common Electricity',
      title: 'Common Meter, Lift & Corridor Electricity Bill',
      vendorName: 'Adani Electricity Mumbai',
      amount: 24800,
      paymentMode: 'Bank',
      voucherRef: 'BBPS-994102',
      notes: 'Includes stairwell lighting, pump room, and both lifts.',
    },
    {
      id: `exp_${currentMonth.replace('-', '')}_water`,
      date: `${currentMonth}-06`,
      billingMonth: currentMonth,
      category: 'Water & Tanker',
      title: 'BMC Water Charges & Emergency Tanker',
      vendorName: 'BMC / Mahalaxmi Tankers',
      amount: 11500,
      paymentMode: 'Bank',
      voucherRef: 'CHQ-441029',
      notes: 'Monthly municipal water bill plus 2 supplemental tankers.',
    },
    {
      id: `exp_${currentMonth.replace('-', '')}_house`,
      date: `${currentMonth}-04`,
      billingMonth: currentMonth,
      category: 'Housekeeping',
      title: 'Daily Sweeping, Garbage & Staircase Cleaning',
      vendorName: 'Swachh Housekeeping Staff',
      amount: 16500,
      paymentMode: 'Cash',
      voucherRef: 'VCH-2026-041',
      notes: '2 cleaning staff salaries paid via petty cash voucher.',
    },
    {
      id: `exp_${currentMonth.replace('-', '')}_lift`,
      date: `${currentMonth}-07`,
      billingMonth: currentMonth,
      category: 'Lift AMC',
      title: 'Wing A1 & Wing A2 Elevator Monthly AMC',
      vendorName: 'KONE Elevators India',
      amount: 14000,
      paymentMode: 'Bank',
      voucherRef: 'NEFT-883920',
      notes: 'Preventive maintenance for both passenger lifts.',
    },
    {
      id: `exp_${currentMonth.replace('-', '')}_petty`,
      date: `${currentMonth}-08`,
      billingMonth: currentMonth,
      category: 'Repairs & Maintenance',
      title: 'LED Tube Replacements & Main Gate Welding',
      vendorName: 'Local Electrician & Fabrication',
      amount: 3450,
      paymentMode: 'Cash',
      voucherRef: 'VCH-2026-042',
      notes: 'Replaced 6 corridor LED tubes and repaired A2 gate latch.',
    },
  ];

  const expenseOps: WriteOp[] = [];
  const generatedExpenses: SocietyExpense[] = [];

  starterExpenses.forEach((e) => {
    const expData = {
      expenseId: e.id,
      date: e.date,
      billingMonth: e.billingMonth,
      category: e.category,
      title: e.title,
      vendorName: e.vendorName,
      amount: e.amount,
      paymentMode: e.paymentMode,
      voucherRef: e.voucherRef,
      notes: e.notes,
      status: 'submitted' as const,
      recordedByUid: adminUid,
      recordedByName: adminName.slice(0, 80) || 'Treasurer',
      approvedByUid: '',
      approvedByName: '',
      approvedAtIso: '',
      paidByUid: '',
      paidByName: '',
      paidAtIso: '',
      rejectionReason: '',
      reversalReason: '',
      journalEntryId: '',
      reversalJournalEntryId: '',
      committeeUids,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    expenseOps.push({ ref: doc(db, 'expenses', e.id), data: expData });
    generatedExpenses.push(expData as unknown as SocietyExpense);
  });

  await commitSetOpsInChunks(expenseOps, 'expenses', 12);

  // Starter Notices, Complaints, Shared Directory, and Summary
  const starterNotices: Array<{
    id: string;
    title: string;
    body: string;
    category: NoticeCategory;
    pinned: boolean;
  }> = [
    {
      id: 'notice_water_tank_clean',
      title: 'Overhead Water Tank Cleaning (Wings A1 & A2) — Sunday 9 AM to 1 PM',
      body: 'Both Wing A1 and Wing A2 overhead water tanks will undergo quarterly mechanized cleaning this Sunday. Water supply will remain paused from 9:00 AM to 1:00 PM. Residents are requested to store adequate water.',
      category: 'Water & Power',
      pinned: true,
    },
    {
      id: 'notice_maintenance_due',
      title: 'Monthly Maintenance Due by 10th — Equal Charges per MCS Bye-Law 67',
      body: 'Members are requested to pay monthly maintenance before the 10th via the society official UPI ID (shown in My Bills), Bank Transfer, Cheque, or Cash at the society office, and submit your UTR inside the app for instant digital receipt.',
      category: 'Maintenance',
      pinned: true,
    },
    {
      id: 'notice_tenant_verification',
      title: 'Police Verification & Leave-and-License Submission for Rented Flats',
      body: 'Flat owners who have given flats on rent in Wing A1 or A2 must ensure Mumbai Police NOC and Leave & License copies are filed with the Managing Committee.',
      category: 'General',
      pinned: false,
    },
  ];

  const nowIso = new Date().toISOString();
  const boardItems: NoticeBoardItem[] = [];
  const metaOps: WriteOp[] = [];

  starterNotices.forEach((n) => {
    metaOps.push({
      ref: doc(db, 'notices', n.id),
      data: {
        title: n.title,
        body: n.body,
        category: n.category,
        pinned: n.pinned,
        authorUid: adminUid,
        authorName: adminName.slice(0, 80) || 'Managing Committee',
        committeeUids,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    });
    boardItems.push({
      id: n.id,
      title: n.title,
      body: n.body,
      category: n.category,
      pinned: n.pinned,
      authorName: adminName.slice(0, 80) || 'Managing Committee',
      createdAtIso: nowIso,
    });
  });

  const starterComplaints: Array<{
    id: string;
    flatId: string;
    category: ComplaintCategory;
    title: string;
    description: string;
  }> = [
    {
      id: 'comp_a2_lift',
      flatId: 'A2-502',
      category: 'Lift',
      title: 'Wing A2 Lift Floor Display Flickering',
      description: 'The floor number indicator inside Wing A2 lift flickers on floors 4 and 5.',
    },
    {
      id: 'comp_a1_parking',
      flatId: 'A1-203',
      category: 'Electrical',
      title: 'Stilt Parking Light Near Wing A1 Pillar 3',
      description: 'LED tube near slot P-A1-203 is not turning on at night.',
    },
  ];

  starterComplaints.forEach((c) => {
    metaOps.push({
      ref: doc(db, 'complaints', c.id),
      data: {
        flatId: c.flatId,
        residentUid: adminUid,
        residentName: adminName.slice(0, 80) || 'Committee Desk',
        category: c.category,
        title: c.title,
        description: c.description,
        status: 'open',
        adminRemarks: '',
        committeeUids,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    });
  });

  const ownerOccupiedCount = generatedFlats.filter((f) => f.occupancyStatus === 'owner_occupied').length;
  const rentedCount = generatedFlats.filter((f) => f.occupancyStatus === 'rented').length;
  const emptyCount = generatedFlats.filter((f) => f.occupancyStatus === 'empty').length;
  const currentMonthBills = generatedBills.filter((b) => b.billingMonth === currentMonth);
  const totalBilled = currentMonthBills.reduce((s, b) => s + b.totalAmount, 0);
  const totalCollected = currentMonthBills.reduce((s, b) => s + b.amountPaid, 0);
  const unpaidFlatsCount = currentMonthBills.filter((b) => b.status !== 'paid').length;
  const totalArrears = computeFlatArrears(generatedBills).reduce((s, a) => s + a.totalArrears, 0);
  const balances = computeFundBalances(
    configData as unknown as BuildingConfig,
    generatedBills,
    generatedExpenses
  );

  metaOps.push({
    ref: doc(db, 'building', 'summary'),
    data: {
      totalFlats: 56,
      ownerOccupiedCount,
      rentedCount,
      emptyCount,
      currentMonth,
      totalBilled,
      totalCollected,
      unpaidFlatsCount,
      totalArrears,
      totalExpenses: balances.totalExpenses,
      bankBalance: balances.bankBalance,
      cashBalance: balances.cashBalance,
      updatedAt: serverTimestamp(),
    },
  });

  metaOps.push({
    ref: doc(db, 'building', 'directory'),
    data: {
      items: directoryItems,
      updatedAt: serverTimestamp(),
    },
  });

  metaOps.push({
    ref: doc(db, 'building', 'noticeBoard'),
    data: {
      items: boardItems,
      updatedAt: serverTimestamp(),
    },
  });

  await commitSetOpsInChunks(metaOps, 'building/init-meta', 12);
}
