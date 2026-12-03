import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  DEFAULT_SOCIETY_ADDRESS,
  DEFAULT_SOCIETY_NAME,
  clampStr,
  computeArchivePreview,
  computeFlatArrears,
  computeFundBalances,
  type AccessRequest,
  type AdminRecord,
  type ArchiveRecord,
  type BillStatus,
  type BuildingConfig,
  type BuildingMember,
  type BuildingSummary,
  type ChangeRequest,
  type ChangeRequestType,
  type CommitteeRole,
  type Complaint,
  type ComplaintCategory,
  type ComplaintStatus,
  type DirectoryFlatItem,
  type ExpenseCategory,
  type ExpensePaymentMode,
  type Flat,
  type FlatArrearsSummary,
  type FlatPrivateContacts,
  type MaintenanceBill,
  type Notice,
  type NoticeBoardItem,
  type NoticeCategory,
  type PaymentMode,
  type SocietyExpense,
} from '../types/society';

export async function syncBuildingSummary(
  flats: Flat[],
  bills: MaintenanceBill[],
  expenses: SocietyExpense[],
  config: BuildingConfig | null,
  currentMonth: string
): Promise<void> {
  const ownerOccupiedCount = flats.filter((f) => f.occupancyStatus === 'owner_occupied').length;
  const rentedCount = flats.filter((f) => f.occupancyStatus === 'rented').length;
  const emptyCount = flats.filter((f) => f.occupancyStatus === 'empty').length;
  const monthBills = bills.filter((b) => b.billingMonth === currentMonth);
  const totalBilled = monthBills.reduce((acc, b) => acc + b.totalAmount, 0);
  const totalCollected = monthBills.reduce((acc, b) => acc + b.amountPaid, 0);
  const unpaidFlatsCount = monthBills.filter((b) => b.status !== 'paid').length;
  const totalArrears = computeFlatArrears(bills).reduce((acc, a) => acc + a.totalArrears, 0);
  const balances = computeFundBalances(config, bills, expenses);

  try {
    await setDoc(doc(db, 'building', 'summary'), {
      totalFlats: flats.length,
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
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'building/summary');
  }
}

export async function syncBuildingDirectory(flats: Flat[]): Promise<void> {
  const items: DirectoryFlatItem[] = [...flats]
    .sort((a, b) => a.flatNumber.localeCompare(b.flatNumber))
    .slice(0, 56)
    .map((f) => ({
      flatNumber: f.flatNumber,
      wing: f.wing,
      floor: f.floor,
      bhkType: f.bhkType,
      occupancyStatus: f.occupancyStatus,
      ownerName: clampStr(f.ownerName, 80),
      tenantName: clampStr(f.tenantName, 80),
      parkingSlot: clampStr(f.parkingSlot, 20),
    }));

  try {
    await setDoc(doc(db, 'building', 'directory'), {
      items,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'building/directory');
  }
}

export async function syncNoticeBoardSnapshot(notices: Notice[]): Promise<void> {
  const sorted = [...notices]
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      const aTime = a.createdAt?.toMillis?.() ?? 0;
      const bTime = b.createdAt?.toMillis?.() ?? 0;
      return bTime - aTime;
    })
    .slice(0, 25);

  const items: NoticeBoardItem[] = sorted.map((n) => ({
    id: n.id,
    title: clampStr(n.title, 120),
    body: clampStr(n.body, 2000),
    category: n.category,
    pinned: n.pinned,
    authorName: clampStr(n.authorName, 80),
    createdAtIso: n.createdAt?.toDate?.()?.toISOString() ?? new Date().toISOString(),
  }));

  try {
    await setDoc(doc(db, 'building', 'noticeBoard'), {
      items,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'building/noticeBoard');
  }
}

export async function fetchFlatPrivateContacts(flatId: string): Promise<FlatPrivateContacts | null> {
  const path = `flats/${flatId}/private/contacts`;
  try {
    const snap = await getDoc(doc(db, 'flats', flatId, 'private', 'contacts'));
    if (!snap.exists()) return null;
    return snap.data() as FlatPrivateContacts;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveFlatDetailsAdmin(
  flat: Flat,
  contacts: Omit<FlatPrivateContacts, 'updatedAt'>,
  allFlats: Flat[],
  allBills: MaintenanceBill[],
  allExpenses: SocietyExpense[],
  config: BuildingConfig | null,
  currentMonth: string
): Promise<void> {
  const flatId = flat.flatNumber;
  const batch = writeBatch(db);

  const sanitizedVehicles = flat.vehicleNumbers
    .map((v) => clampStr(v.toUpperCase(), 20))
    .filter(Boolean)
    .slice(0, 4);

  const cleanOwnerName = clampStr(flat.ownerName, 80) || `Owner ${flatId}`;
  const cleanTenantName = flat.occupancyStatus === 'rented' ? clampStr(flat.tenantName, 80) : '';

  batch.update(doc(db, 'flats', flatId), {
    bhkType: flat.bhkType,
    areaSqFt: Math.max(300, Math.min(5000, Number(flat.areaSqFt) || 650)),
    occupancyStatus: flat.occupancyStatus,
    ownerName: cleanOwnerName,
    tenantName: cleanTenantName,
    parkingSlot: clampStr(flat.parkingSlot, 20),
    vehicleNumbers: sanitizedVehicles,
    monthlyMaintenance: Math.max(0, Math.min(100000, Number(flat.monthlyMaintenance) || 0)),
    residentUid: clampStr(flat.residentUid, 128),
    committeeUids: flat.committeeUids.slice(0, 10),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'flats', flatId, 'private', 'contacts'), {
    flatId,
    ownerPhone: clampStr(contacts.ownerPhone, 20),
    ownerEmail: clampStr(contacts.ownerEmail, 120),
    tenantPhone: flat.occupancyStatus === 'rented' ? clampStr(contacts.tenantPhone, 20) : '',
    leaseStart: flat.occupancyStatus === 'rented' ? clampStr(contacts.leaseStart, 20) : '',
    leaseEnd: flat.occupancyStatus === 'rented' ? clampStr(contacts.leaseEnd, 20) : '',
    policeVerified: flat.occupancyStatus === 'rented' ? Boolean(contacts.policeVerified) : false,
    monthlyRent:
      flat.occupancyStatus === 'rented'
        ? Math.max(0, Math.min(500000, Number(contacts.monthlyRent) || 0))
        : 0,
    emptySince: flat.occupancyStatus === 'empty' ? clampStr(contacts.emptySince, 20) : '',
    emptyKeyHolder: flat.occupancyStatus === 'empty' ? clampStr(contacts.emptyKeyHolder, 80) : '',
    emptyKeyPhone: flat.occupancyStatus === 'empty' ? clampStr(contacts.emptyKeyPhone, 20) : '',
    notes: clampStr(contacts.notes, 500),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `flats/${flatId}`);
  }

  const nextFlats = allFlats.map((f) =>
    f.flatNumber === flatId
      ? {
          ...flat,
          ownerName: cleanOwnerName,
          tenantName: cleanTenantName,
          vehicleNumbers: sanitizedVehicles,
        }
      : f
  );
  await syncBuildingDirectory(nextFlats);
  await syncBuildingSummary(nextFlats, allBills, allExpenses, config, currentMonth);
}

export async function submitResidentChangeRequest(payload: {
  flatId: string;
  residentUid: string;
  residentName: string;
  requestType: ChangeRequestType;
  summary: string;
  proposedVehicleNumbers: string[];
  details: string;
  committeeUids: string[];
}): Promise<void> {
  const requestId = `cr_${Date.now()}`;
  const sanitizedVehicles = payload.proposedVehicleNumbers
    .map((v) => clampStr(v.toUpperCase(), 20))
    .filter(Boolean)
    .slice(0, 4);

  try {
    await setDoc(doc(db, 'changeRequests', requestId), {
      requestId,
      flatId: payload.flatId,
      residentUid: payload.residentUid,
      residentName: clampStr(payload.residentName, 80) || 'Resident',
      requestType: payload.requestType,
      summary: clampStr(payload.summary, 120) || 'Flat Record Update Request',
      proposedVehicleNumbers: sanitizedVehicles,
      details: clampStr(payload.details, 600),
      status: 'pending_approval',
      reviewedByUid: '',
      reviewedByName: '',
      reviewNote: '',
      committeeUids: payload.committeeUids.slice(0, 10),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `changeRequests/${requestId}`);
  }
}

export async function reviewResidentChangeRequest(
  req: ChangeRequest,
  decision: 'approved' | 'rejected',
  reviewNote: string,
  reviewer: { uid: string; name: string },
  allFlats: Flat[]
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'changeRequests', req.requestId), {
    status: decision,
    reviewedByUid: reviewer.uid,
    reviewedByName: clampStr(reviewer.name, 80) || 'Committee Approver',
    reviewNote: clampStr(reviewNote, 300),
    updatedAt: serverTimestamp(),
  });

  let updatedFlat: Flat | null = null;
  if (decision === 'approved' && req.requestType === 'vehicle_update') {
    const cleanVehicles = req.proposedVehicleNumbers
      .map((v) => clampStr(v.toUpperCase(), 20))
      .filter(Boolean)
      .slice(0, 4);
    batch.update(doc(db, 'flats', req.flatId), {
      vehicleNumbers: cleanVehicles,
      updatedAt: serverTimestamp(),
    });
    const existingFlat = allFlats.find((f) => f.flatNumber === req.flatId);
    if (existingFlat) {
      updatedFlat = { ...existingFlat, vehicleNumbers: cleanVehicles };
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `changeRequests/${req.requestId}`);
  }

  if (updatedFlat) {
    const nextFlats = allFlats.map((f) =>
      f.flatNumber === req.flatId ? updatedFlat! : f
    );
    await syncBuildingDirectory(nextFlats);
  }
}

export async function generateMonthlyBillsForBuilding(
  flats: Flat[],
  existingBills: MaintenanceBill[],
  existingExpenses: SocietyExpense[],
  config: BuildingConfig | null,
  options: {
    billingMonth: string;
    dueDate: string;
    equalServiceCharge: number;
    sinkingFund: number;
    applyNonOccupancyCharge: boolean;
    nonOccupancyPercent: number;
    committeeUids: string[];
  }
): Promise<number> {
  const existingSet = new Set(
    existingBills
      .filter((b) => b.billingMonth === options.billingMonth)
      .map((b) => b.flatId)
  );

  const missingFlats = flats.filter((f) => !existingSet.has(f.flatNumber));
  if (missingFlats.length === 0) return 0;

  const newBillDocs: MaintenanceBill[] = [];
  const chunkSize = 12;
  const safeNocPct = Math.max(0, Math.min(10, Number(options.nonOccupancyPercent) || 0));

  for (let i = 0; i < missingFlats.length; i += chunkSize) {
    const slice = missingFlats.slice(i, i + chunkSize);
    const batch = writeBatch(db);

    slice.forEach((flat) => {
      // Maharashtra CHS Model Bye-Law 67: Equal Service Charges for 1 BHK & 2 BHK
      const baseAmount = Math.max(0, Math.min(100000, Number(options.equalServiceCharge) || 0));
      const sinkingFund = Math.max(0, Math.min(50000, Number(options.sinkingFund) || 0));
      // MCS Section 79A: Non-Occupancy Charge capped strictly at 10% of Service Charges
      const nonOccupancyCharge =
        options.applyNonOccupancyCharge && flat.occupancyStatus !== 'owner_occupied'
          ? Math.round((baseAmount * safeNocPct) / 100)
          : 0;
      const totalAmount = baseAmount + sinkingFund + nonOccupancyCharge;
      const billId = `${options.billingMonth}_${flat.flatNumber}`;

      const billPayload = {
        billId,
        flatId: flat.flatNumber,
        billingMonth: options.billingMonth,
        ownerName: clampStr(flat.ownerName, 80),
        occupancyStatus: flat.occupancyStatus,
        baseAmount,
        sinkingFund,
        nonOccupancyCharge,
        lateFee: 0,
        totalAmount,
        amountPaid: 0,
        status: 'unpaid' as BillStatus,
        dueDate: clampStr(options.dueDate, 20),
        paymentMode: '' as PaymentMode,
        paymentRef: '',
        receiptNo: '',
        paidDate: '',
        residentUid: flat.residentUid || '',
        committeeUids: options.committeeUids.slice(0, 10),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      batch.set(doc(db, 'maintenanceBills', billId), billPayload);
      newBillDocs.push(billPayload as unknown as MaintenanceBill);
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'maintenanceBills');
    }
  }

  await syncBuildingSummary(
    flats,
    [...existingBills, ...newBillDocs],
    existingExpenses,
    config,
    options.billingMonth
  );
  return missingFlats.length;
}

export async function recordAdminBillPayment(
  bill: MaintenanceBill,
  payload: {
    amountPaid: number;
    lateFee: number;
    paymentMode: PaymentMode;
    paymentRef: string;
    paidDate: string;
    status: BillStatus;
  },
  allFlats: Flat[],
  allBills: MaintenanceBill[],
  allExpenses: SocietyExpense[],
  config: BuildingConfig | null,
  currentMonth: string
): Promise<void> {
  const lateFee = Math.max(0, Math.min(50000, Number(payload.lateFee) || 0));
  const noc = bill.nonOccupancyCharge || 0;
  const totalAmount = bill.baseAmount + bill.sinkingFund + noc + lateFee;
  const amountPaid = Math.max(0, Math.min(totalAmount, Number(payload.amountPaid) || 0));

  let computedStatus: BillStatus = payload.status;
  if (amountPaid >= totalAmount && totalAmount > 0) {
    computedStatus = 'paid';
  } else if (amountPaid > 0 && amountPaid < totalAmount) {
    computedStatus = 'partial';
  } else if (amountPaid === 0) {
    computedStatus = 'unpaid';
  }

  const cleanMonth = bill.billingMonth.replace('-', '');
  const cleanFlat = bill.flatId.replace('-', '');
  const receiptNo =
    computedStatus === 'paid'
      ? bill.receiptNo || `SM-${cleanMonth}-${cleanFlat}`
      : computedStatus === 'partial'
      ? `SM-${cleanMonth}-${cleanFlat}-P`
      : '';

  const updateFields = {
    nonOccupancyCharge: noc,
    lateFee,
    totalAmount,
    amountPaid,
    status: computedStatus,
    paymentMode: computedStatus === 'unpaid' ? '' : payload.paymentMode,
    paymentRef: computedStatus === 'unpaid' ? '' : clampStr(payload.paymentRef, 80),
    receiptNo,
    paidDate: computedStatus === 'unpaid' ? '' : clampStr(payload.paidDate, 20),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, 'maintenanceBills', bill.billId), updateFields);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `maintenanceBills/${bill.billId}`);
  }

  const nextBills = allBills.map((b) =>
    b.billId === bill.billId ? { ...b, ...updateFields, updatedAt: b.updatedAt } : b
  );
  await syncBuildingSummary(allFlats, nextBills, allExpenses, config, currentMonth);
}

export async function submitResidentBillPaymentRef(
  bill: MaintenanceBill,
  paymentMode: 'UPI' | 'Bank Transfer' | 'Cheque',
  paymentRef: string
): Promise<void> {
  const cleanRef = clampStr(paymentRef, 80);
  if (cleanRef.length < 4) {
    throw new Error('Please enter a valid UTR / Transaction Reference (at least 4 characters).');
  }
  try {
    await updateDoc(doc(db, 'maintenanceBills', bill.billId), {
      paymentMode,
      paymentRef: cleanRef,
      status: 'pending_verification',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `maintenanceBills/${bill.billId}`);
  }
}

export async function createSocietyExpense(
  payload: {
    date: string;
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
  },
  allFlats: Flat[],
  allBills: MaintenanceBill[],
  existingExpenses: SocietyExpense[],
  config: BuildingConfig | null,
  currentMonth: string
): Promise<void> {
  const expenseId = `exp_${Date.now()}`;
  const billingMonth = payload.date.slice(0, 7);
  const amount = Math.max(1, Math.min(5000000, Math.round(Number(payload.amount) || 0)));

  const docData = {
    expenseId,
    date: clampStr(payload.date, 20),
    billingMonth,
    category: payload.category,
    title: clampStr(payload.title, 120),
    vendorName: clampStr(payload.vendorName, 80),
    amount,
    paymentMode: payload.paymentMode,
    voucherRef: clampStr(payload.voucherRef, 80),
    notes: clampStr(payload.notes, 400),
    recordedByUid: payload.recordedByUid,
    recordedByName: clampStr(payload.recordedByName, 80) || 'Treasurer',
    committeeUids: payload.committeeUids.slice(0, 10),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'expenses', expenseId), docData);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `expenses/${expenseId}`);
  }

  const nextExpenses = [docData as unknown as SocietyExpense, ...existingExpenses];
  await syncBuildingSummary(allFlats, allBills, nextExpenses, config, currentMonth);
}

export async function deleteSocietyExpense(
  expenseId: string,
  allFlats: Flat[],
  allBills: MaintenanceBill[],
  existingExpenses: SocietyExpense[],
  config: BuildingConfig | null,
  currentMonth: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'expenses', expenseId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `expenses/${expenseId}`);
  }

  const nextExpenses = existingExpenses.filter((e) => e.expenseId !== expenseId);
  await syncBuildingSummary(allFlats, allBills, nextExpenses, config, currentMonth);
}

export async function publishBuildingNotice(
  payload: {
    title: string;
    body: string;
    category: NoticeCategory;
    pinned: boolean;
    authorUid: string;
    authorName: string;
    committeeUids: string[];
  },
  existingNotices: Notice[]
): Promise<void> {
  const id = `notice_${Date.now()}`;
  const docData = {
    title: clampStr(payload.title, 120),
    body: clampStr(payload.body, 2000),
    category: payload.category,
    pinned: payload.pinned,
    authorUid: payload.authorUid,
    authorName: clampStr(payload.authorName, 80) || 'Committee Admin',
    committeeUids: payload.committeeUids.slice(0, 10),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'notices', id), docData);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `notices/${id}`);
  }

  const syntheticNotice = {
    id,
    ...docData,
    createdAt: { toMillis: () => Date.now(), toDate: () => new Date() },
  } as unknown as Notice;
  await syncNoticeBoardSnapshot([syntheticNotice, ...existingNotices]);
}

export async function toggleNoticePinned(
  notice: Notice,
  existingNotices: Notice[]
): Promise<void> {
  const nextPinned = !notice.pinned;
  try {
    await updateDoc(doc(db, 'notices', notice.id), {
      pinned: nextPinned,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notices/${notice.id}`);
  }

  const nextList = existingNotices.map((n) =>
    n.id === notice.id ? { ...n, pinned: nextPinned } : n
  );
  await syncNoticeBoardSnapshot(nextList);
}

export async function deleteBuildingNotice(
  noticeId: string,
  existingNotices: Notice[]
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'notices', noticeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `notices/${noticeId}`);
  }
  await syncNoticeBoardSnapshot(existingNotices.filter((n) => n.id !== noticeId));
}

export async function createFacilityComplaint(payload: {
  flatId: string;
  residentUid: string;
  residentName: string;
  category: ComplaintCategory;
  title: string;
  description: string;
  committeeUids: string[];
  isCommitteeStaff: boolean;
}): Promise<void> {
  const id = `comp_${Date.now()}`;
  try {
    await setDoc(doc(db, 'complaints', id), {
      flatId: payload.flatId,
      residentUid: payload.residentUid,
      residentName: clampStr(payload.residentName, 80) || 'Resident',
      category: payload.category,
      title: clampStr(payload.title, 120),
      description: clampStr(payload.description, 1000),
      status: payload.isCommitteeStaff ? 'open' : 'pending_approval',
      adminRemarks: '',
      committeeUids: payload.committeeUids.slice(0, 10),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `complaints/${id}`);
  }
}

export async function updateFacilityComplaintAdmin(
  complaintId: string,
  status: ComplaintStatus,
  adminRemarks: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'complaints', complaintId), {
      status,
      adminRemarks: clampStr(adminRemarks, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `complaints/${complaintId}`);
  }
}

export async function submitBuildingAccessRequest(
  user: User,
  payload: {
    name: string;
    requestedFlatId: string;
    memberType: 'owner' | 'tenant';
    phone: string;
    note: string;
    isResubmit: boolean;
  }
): Promise<void> {
  const ref = doc(db, 'accessRequests', user.uid);
  try {
    if (payload.isResubmit) {
      await updateDoc(ref, {
        name: clampStr(payload.name, 80),
        requestedFlatId: payload.requestedFlatId,
        memberType: payload.memberType,
        phone: clampStr(payload.phone, 20),
        note: clampStr(payload.note, 240),
        status: 'pending',
        updatedAt: serverTimestamp(),
      });
    } else {
      let routingUids: string[] = [];
      try {
        const routingSnap = await getDoc(doc(db, 'building', 'routing'));
        if (routingSnap.exists()) {
          const data = routingSnap.data() as { committeeUids?: string[] };
          if (Array.isArray(data.committeeUids)) {
            routingUids = data.committeeUids.slice(0, 10);
          }
        }
      } catch {
        // Fallback to empty if routing doc not initialized yet (App Owner still sees all requests)
      }

      await setDoc(ref, {
        uid: user.uid,
        email: clampStr(user.email || '', 120),
        name: clampStr(payload.name, 80),
        requestedFlatId: payload.requestedFlatId,
        memberType: payload.memberType,
        phone: clampStr(payload.phone, 20),
        note: clampStr(payload.note, 240),
        status: 'pending',
        committeeUids: routingUids,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `accessRequests/${user.uid}`);
  }
}

export async function approveBuildingAccessRequest(
  req: AccessRequest,
  committeeUids: string[],
  flatBills: MaintenanceBill[]
): Promise<void> {
  const batch = writeBatch(db);
  const safeCommittee = committeeUids.slice(0, 10);

  batch.set(doc(db, 'members', req.uid), {
    uid: req.uid,
    email: req.email,
    name: clampStr(req.name, 80),
    flatId: req.requestedFlatId,
    memberType: req.memberType,
    status: 'approved',
    committeeUids: safeCommittee,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'accessRequests', req.uid), {
    status: 'approved',
    committeeUids: safeCommittee,
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'flats', req.requestedFlatId), {
    residentUid: req.uid,
    updatedAt: serverTimestamp(),
  });

  flatBills.forEach((b) => {
    batch.update(doc(db, 'maintenanceBills', b.billId), {
      residentUid: req.uid,
      updatedAt: serverTimestamp(),
    });
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `members/${req.uid}`);
  }
}

export async function rejectBuildingAccessRequest(req: AccessRequest): Promise<void> {
  try {
    await updateDoc(doc(db, 'accessRequests', req.uid), {
      status: 'rejected',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `accessRequests/${req.uid}`);
  }
}

export async function revokeMemberAccess(
  member: BuildingMember,
  flatBills: MaintenanceBill[]
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'members', member.uid), {
    status: 'revoked',
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'flats', member.flatId), {
    residentUid: '',
    updatedAt: serverTimestamp(),
  });
  flatBills.forEach((b) => {
    batch.update(doc(db, 'maintenanceBills', b.billId), {
      residentUid: '',
      updatedAt: serverTimestamp(),
    });
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `members/${member.uid}`);
  }
}

export async function updateBuildingSettings(
  config: Omit<BuildingConfig, 'updatedAt'>,
  allFlats: Flat[],
  allBills: MaintenanceBill[],
  allExpenses: SocietyExpense[],
  currentMonth: string
): Promise<void> {
  const nextConfig: Omit<BuildingConfig, 'updatedAt'> = {
    buildingName: clampStr(config.buildingName, 80) || DEFAULT_SOCIETY_NAME,
    address: clampStr(config.address, 200) || DEFAULT_SOCIETY_ADDRESS,
    registrationNo: clampStr(config.registrationNo, 60),
    totalFlats: 56,
    defaultMaintenanceAmount: Math.max(0, Math.min(100000, Number(config.defaultMaintenanceAmount) || 0)),
    sinkingFundAmount: Math.max(0, Math.min(50000, Number(config.sinkingFundAmount) || 0)),
    applyNonOccupancyCharge: Boolean(config.applyNonOccupancyCharge),
    nonOccupancyPercent: Math.max(0, Math.min(10, Number(config.nonOccupancyPercent) || 0)),
    openingBankBalance: Math.max(-10000000, Math.min(100000000, Number(config.openingBankBalance) || 0)),
    openingCashBalance: Math.max(-1000000, Math.min(10000000, Number(config.openingCashBalance) || 0)),
    upiId: clampStr(config.upiId, 100),
    bankName: clampStr(config.bankName, 100),
    accountNumber: clampStr(config.accountNumber, 40),
    ifscCode: clampStr(config.ifscCode.toUpperCase(), 20),
    secretaryName: clampStr(config.secretaryName, 80),
    initialized: config.initialized,
    committeeUids: config.committeeUids.slice(0, 10),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'building', 'config'), {
      ...nextConfig,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'building', 'routing'), {
      committeeUids: nextConfig.committeeUids,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'building/config');
  }

  if (allFlats.length > 0) {
    await syncBuildingSummary(
      allFlats,
      allBills,
      allExpenses,
      nextConfig as BuildingConfig,
      currentMonth
    );
  }
}

const ROLE_DESIGNATION: Record<CommitteeRole, string> = {
  secretary: 'Secretary',
  treasurer: 'Treasurer',
  accountant: 'Accountant',
};

async function syncCommitteeUidsAcrossCollections(
  nextCommitteeUids: string[],
  collectionsData: {
    flats: Flat[];
    bills: MaintenanceBill[];
    expenses: SocietyExpense[];
    notices: Notice[];
    complaints: Complaint[];
    members: BuildingMember[];
    accessRequests: AccessRequest[];
    changeRequests: ChangeRequest[];
    archives: ArchiveRecord[];
  }
): Promise<void> {
  const safeUids = Array.from(new Set(nextCommitteeUids.filter(Boolean))).slice(0, 10);

  // Update building/config & building/routing first
  try {
    const topBatch = writeBatch(db);
    topBatch.update(doc(db, 'building', 'config'), {
      committeeUids: safeUids,
      updatedAt: serverTimestamp(),
    });
    topBatch.set(doc(db, 'building', 'routing'), {
      committeeUids: safeUids,
      updatedAt: serverTimestamp(),
    });
    await topBatch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'building/config');
  }

  const updateTargets: Array<{ ref: ReturnType<typeof doc>; hasUpdatedAt: boolean }> = [
    ...collectionsData.flats.map((f) => ({ ref: doc(db, 'flats', f.flatNumber), hasUpdatedAt: true })),
    ...collectionsData.bills.map((b) => ({ ref: doc(db, 'maintenanceBills', b.billId), hasUpdatedAt: true })),
    ...collectionsData.expenses.map((e) => ({ ref: doc(db, 'expenses', e.expenseId), hasUpdatedAt: true })),
    ...collectionsData.notices.map((n) => ({ ref: doc(db, 'notices', n.id), hasUpdatedAt: true })),
    ...collectionsData.complaints.map((c) => ({ ref: doc(db, 'complaints', c.id), hasUpdatedAt: true })),
    ...collectionsData.members.map((m) => ({ ref: doc(db, 'members', m.uid), hasUpdatedAt: true })),
    ...collectionsData.accessRequests.map((r) => ({ ref: doc(db, 'accessRequests', r.uid), hasUpdatedAt: true })),
    ...collectionsData.changeRequests.map((cr) => ({ ref: doc(db, 'changeRequests', cr.requestId), hasUpdatedAt: true })),
    ...collectionsData.archives.map((a) => ({ ref: doc(db, 'archives', a.archiveId), hasUpdatedAt: false })),
  ];

  const chunkSize = 250;
  for (let i = 0; i < updateTargets.length; i += chunkSize) {
    const slice = updateTargets.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    slice.forEach(({ ref, hasUpdatedAt }) => {
      if (hasUpdatedAt) {
        batch.update(ref, { committeeUids: safeUids, updatedAt: serverTimestamp() });
      } else {
        batch.update(ref, { committeeUids: safeUids });
      }
    });
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'committeeUids-sync');
    }
  }
}

export async function assignCommitteeRole(
  target: { uid: string; email: string; name: string; role: CommitteeRole },
  ownerUid: string,
  existingAdmins: AdminRecord[],
  collectionsData: {
    flats: Flat[];
    bills: MaintenanceBill[];
    expenses: SocietyExpense[];
    notices: Notice[];
    complaints: Complaint[];
    members: BuildingMember[];
    accessRequests: AccessRequest[];
    changeRequests: ChangeRequest[];
    archives: ArchiveRecord[];
  }
): Promise<void> {
  const alreadyExists = existingAdmins.some((a) => a.uid === target.uid);
  const designation = ROLE_DESIGNATION[target.role];
  const adminRef = doc(db, 'admins', target.uid);

  try {
    if (alreadyExists) {
      await updateDoc(adminRef, {
        email: clampStr(target.email, 120),
        name: clampStr(target.name, 80),
        role: target.role,
        designation,
      });
    } else {
      await setDoc(adminRef, {
        uid: target.uid,
        email: clampStr(target.email, 120),
        name: clampStr(target.name, 80),
        role: target.role,
        designation,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `admins/${target.uid}`);
  }

  const nextUids = [ownerUid, ...existingAdmins.map((a) => a.uid), target.uid];
  await syncCommitteeUidsAcrossCollections(nextUids, collectionsData);
}

export async function revokeCommitteeRole(
  targetUid: string,
  ownerUid: string,
  existingAdmins: AdminRecord[],
  collectionsData: {
    flats: Flat[];
    bills: MaintenanceBill[];
    expenses: SocietyExpense[];
    notices: Notice[];
    complaints: Complaint[];
    members: BuildingMember[];
    accessRequests: AccessRequest[];
    changeRequests: ChangeRequest[];
    archives: ArchiveRecord[];
  }
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'admins', targetUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `admins/${targetUid}`);
  }

  const nextUids = [
    ownerUid,
    ...existingAdmins.filter((a) => a.uid !== targetUid).map((a) => a.uid),
  ];
  await syncCommitteeUidsAcrossCollections(nextUids, collectionsData);
}

function triggerJsonDownload(filename: string, payload: unknown): void {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function exportFullSocietyBackupJson(params: {
  config: BuildingConfig | null;
  summary: BuildingSummary | null;
  flats: Flat[];
  bills: MaintenanceBill[];
  expenses: SocietyExpense[];
  notices: Notice[];
  complaints: Complaint[];
  members: BuildingMember[];
  accessRequests: AccessRequest[];
  changeRequests: ChangeRequest[];
  archives: ArchiveRecord[];
  admins: AdminRecord[];
}): Promise<void> {
  // Fetch private contact sheets for all 56 flats in parallel batches for a truly complete society backup
  const privateContacts: Record<string, FlatPrivateContacts | null> = {};
  const chunkSize = 14;
  for (let i = 0; i < params.flats.length; i += chunkSize) {
    const slice = params.flats.slice(i, i + chunkSize);
    const results = await Promise.all(
      slice.map(async (f) => {
        try {
          const snap = await getDoc(doc(db, 'flats', f.flatNumber, 'private', 'contacts'));
          return [f.flatNumber, snap.exists() ? (snap.data() as FlatPrivateContacts) : null] as const;
        } catch {
          return [f.flatNumber, null] as const;
        }
      })
    );
    results.forEach(([flatId, data]) => {
      privateContacts[flatId] = data;
    });
  }

  const backupBundle = {
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    society: params.config?.buildingName || DEFAULT_SOCIETY_NAME,
    counts: {
      flats: params.flats.length,
      bills: params.bills.length,
      expenses: params.expenses.length,
      notices: params.notices.length,
      complaints: params.complaints.length,
      members: params.members.length,
      changeRequests: params.changeRequests.length,
      archives: params.archives.length,
    },
    config: params.config,
    summary: params.summary,
    flats: params.flats,
    privateContacts,
    maintenanceBills: params.bills,
    expenses: params.expenses,
    notices: params.notices,
    complaints: params.complaints,
    members: params.members,
    accessRequests: params.accessRequests,
    changeRequests: params.changeRequests,
    archives: params.archives,
    committeeRoles: params.admins,
  };

  const dateTag = new Date().toISOString().slice(0, 10);
  triggerJsonDownload(`sai-mansarovar-full-backup-${dateTag}.json`, backupBundle);
}

export async function archiveOlderSocietyRecords(params: {
  cutoffMonth: string;
  label: string;
  purgeFromDatabase: boolean;
  actorUid: string;
  actorName: string;
  committeeUids: string[];
  config: BuildingConfig;
  allFlats: Flat[];
  allBills: MaintenanceBill[];
  allExpenses: SocietyExpense[];
  currentMonth: string;
}): Promise<{ billsArchived: number; expensesArchived: number }> {
  const preview = computeArchivePreview(params.allBills, params.allExpenses, params.cutoffMonth);
  const billsArchived = preview.eligibleBills.length;
  const expensesArchived = preview.eligibleExpenses.length;

  if (billsArchived === 0 && expensesArchived === 0) {
    return { billsArchived: 0, expensesArchived: 0 };
  }

  // Step 1: Always download offline JSON + CSV audit archive files BEFORE touching Firestore
  const archiveId = `arch_${params.cutoffMonth.replace('-', '')}_${Date.now()}`;
  const archiveBundle = {
    archiveId,
    label: params.label,
    cutoffMonth: params.cutoffMonth,
    archivedAt: new Date().toISOString(),
    archivedBy: params.actorName,
    purgedFromLiveDb: params.purgeFromDatabase,
    totals: {
      billsCount: billsArchived,
      expensesCount: expensesArchived,
      totalBilled: preview.totalBilled,
      totalCollected: preview.totalCollected,
      bankCollections: preview.bankCollections,
      cashCollections: preview.cashCollections,
      bankExpenses: preview.bankExpenses,
      cashExpenses: preview.cashExpenses,
      netDeltaBank: preview.netDeltaBank,
      netDeltaCash: preview.netDeltaCash,
      skippedUnpaidBillsPreservedInLiveDb: preview.skippedUnpaidBillsCount,
    },
    settledBills: preview.eligibleBills,
    expenses: preview.eligibleExpenses,
  };

  triggerJsonDownload(`sai-mansarovar-archive-before-${params.cutoffMonth}.json`, archiveBundle);
  if (billsArchived > 0) {
    exportBillsCsv(preview.eligibleBills, `archive-before-${params.cutoffMonth}`);
  }
  if (expensesArchived > 0) {
    exportExpensesCsv(preview.eligibleExpenses, `archive-before-${params.cutoffMonth}`);
  }

  // Step 2: Write immutable audit summary record to /archives/{archiveId}
  try {
    await setDoc(doc(db, 'archives', archiveId), {
      archiveId,
      label: clampStr(params.label, 100) || `Archive before ${params.cutoffMonth}`,
      cutoffMonth: params.cutoffMonth,
      billsCount: billsArchived,
      expensesCount: expensesArchived,
      totalBilled: preview.totalBilled,
      totalCollected: preview.totalCollected,
      bankCollections: preview.bankCollections,
      cashCollections: preview.cashCollections,
      bankExpenses: preview.bankExpenses,
      cashExpenses: preview.cashExpenses,
      netDeltaBank: preview.netDeltaBank,
      netDeltaCash: preview.netDeltaCash,
      purged: params.purgeFromDatabase,
      archivedByUid: params.actorUid,
      archivedByName: clampStr(params.actorName, 80) || 'Committee Admin',
      committeeUids: params.committeeUids.slice(0, 10),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `archives/${archiveId}`);
  }

  // Step 3: If purge requested, delete settled bills & old expenses in chunks AND carry over net Bank/Cash delta into opening balances
  if (params.purgeFromDatabase) {
    const deleteRefs = [
      ...preview.eligibleBills.map((b) => doc(db, 'maintenanceBills', b.billId)),
      ...preview.eligibleExpenses.map((e) => doc(db, 'expenses', e.expenseId)),
    ];

    const chunkSize = 250;
    for (let i = 0; i < deleteRefs.length; i += chunkSize) {
      const slice = deleteRefs.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      slice.forEach((r) => batch.delete(r));
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, 'archive-purge');
      }
    }

    const updatedConfig: Omit<BuildingConfig, 'updatedAt'> = {
      ...params.config,
      openingBankBalance: (params.config.openingBankBalance || 0) + preview.netDeltaBank,
      openingCashBalance: (params.config.openingCashBalance || 0) + preview.netDeltaCash,
      committeeUids: params.config.committeeUids.slice(0, 10),
    };

    const archivedBillIds = new Set(preview.eligibleBills.map((b) => b.billId));
    const archivedExpenseIds = new Set(preview.eligibleExpenses.map((e) => e.expenseId));
    const remainingBills = params.allBills.filter((b) => !archivedBillIds.has(b.billId));
    const remainingExpenses = params.allExpenses.filter((e) => !archivedExpenseIds.has(e.expenseId));

    await updateBuildingSettings(
      updatedConfig,
      params.allFlats,
      remainingBills,
      remainingExpenses,
      params.currentMonth
    );
  }

  return { billsArchived, expensesArchived };
}

function triggerCsvDownload(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportBillsCsv(bills: MaintenanceBill[], billingMonth: string): void {
  const headers = [
    'Flat No',
    'Month',
    'Owner Name',
    'Occupancy',
    'Service Charge (INR)',
    'Sinking Fund (INR)',
    'NOC (INR)',
    'Late Fee (INR)',
    'Total (INR)',
    'Paid (INR)',
    'Balance (INR)',
    'Status',
    'Payment Mode',
    'UTR / Reference',
    'Receipt No',
    'Paid Date',
  ];

  const rows = bills.map((b) => [
    b.flatId,
    b.billingMonth,
    `"${b.ownerName.replace(/"/g, '""')}"`,
    b.occupancyStatus,
    b.baseAmount,
    b.sinkingFund,
    b.nonOccupancyCharge || 0,
    b.lateFee,
    b.totalAmount,
    b.amountPaid,
    Math.max(0, b.totalAmount - b.amountPaid),
    b.status,
    b.paymentMode,
    `"${b.paymentRef.replace(/"/g, '""')}"`,
    b.receiptNo,
    b.paidDate,
  ]);

  triggerCsvDownload(`sai-mansarovar-bills-${billingMonth}.csv`, headers, rows);
}

export function exportDefaultersCsv(arrears: FlatArrearsSummary[]): void {
  const headers = [
    'Flat No',
    'Owner Name',
    'Occupancy',
    'Pending Months',
    'Oldest Unpaid Month',
    'Total Arrears (INR)',
    'Unpaid Months Breakdown',
  ];

  const rows = arrears.map((a) => [
    a.flatId,
    `"${a.ownerName.replace(/"/g, '""')}"`,
    a.occupancyStatus,
    a.unpaidMonthsCount,
    a.oldestUnpaidMonth,
    a.totalArrears,
    `"${a.unpaidBills
      .map((b) => `${b.billingMonth}: Rs.${Math.max(0, b.totalAmount - b.amountPaid)}`)
      .join('; ')}"`,
  ]);

  triggerCsvDownload(`sai-mansarovar-defaulters-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
}

export function exportExpensesCsv(expenses: SocietyExpense[], label: string): void {
  const headers = [
    'Date',
    'Category',
    'Description',
    'Vendor / Payee',
    'Payment Mode',
    'Voucher / Ref',
    'Amount (INR)',
    'Recorded By',
    'Notes',
  ];

  const rows = expenses.map((e) => [
    e.date,
    `"${e.category}"`,
    `"${e.title.replace(/"/g, '""')}"`,
    `"${e.vendorName.replace(/"/g, '""')}"`,
    e.paymentMode,
    `"${e.voucherRef.replace(/"/g, '""')}"`,
    e.amount,
    `"${e.recordedByName.replace(/"/g, '""')}"`,
    `"${e.notes.replace(/"/g, '""')}"`,
  ]);

  triggerCsvDownload(`sai-mansarovar-expenses-${label}.csv`, headers, rows);
}
