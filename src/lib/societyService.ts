import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  allocatePaymentToBills,
  buildExpensePaidJournalLines,
  buildExpenseReversalJournalLines,
  buildMonthlyBillingJournalLines,
  buildOpeningBalanceJournalLines,
  buildPaymentClearedJournalLines,
  buildPaymentReversalJournalLines,
  canActorApproveTransaction,
  computeMultiHeadBillBreakdown,
  formatSequentialReceiptNumber,
  getIndianFinancialYearTag,
  isDuplicatePaymentReference,
  normalizePaymentRefKey,
  sanitizeCsvCell,
  validateBalancedJournal,
} from './accounting';
import {
  DEFAULT_SOCIETY_ADDRESS,
  DEFAULT_SOCIETY_NAME,
  canApproveFinanceRole,
  canApproveGovernanceRole,
  clampStr,
  computeArchivePreview,
  computeFlatArrears,
  computeFundBalances,
  getEffectiveExpenseStatus,
  type AccessRequest,
  type ActivePaymentMode,
  type AdminRecord,
  type ArchiveRecord,
  type AuditEventType,
  type AuditLogEntry,
  type BillStatus,
  type BuildingConfig,
  type BuildingMember,
  type BuildingPrivateConfig,
  type BuildingPublicConfig,
  type BuildingSummary,
  type ChangeRequest,
  type ChangeRequestType,
  type ChargeHead,
  type ChargeSchedule,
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
  type JournalEntry,
  type MaintenanceBill,
  type Notice,
  type NoticeBoardItem,
  type NoticeCategory,
  type OwnershipHistoryRecord,
  type PaymentMode,
  type PaymentReceipt,
  type SocietyExpense,
  type SocietyPayment,
  type StaffRole,
  type TenancyHistoryRecord,
} from '../types/society';

/**
 * Priority 4 Financial Safety Guard:
 * Blocks financial mutations when the browser is offline so users never queue stale
 * payment submissions, receipt approvals, or expense postings against outdated state.
 */
export function assertOnlineForFinancialWrite(actionLabel = 'financial action'): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(
      `You are currently offline. Please reconnect to the internet before completing this ${actionLabel}.`
    );
  }
}

function buildAuditLogRecord(params: {
  eventType: AuditEventType;
  actorUid: string;
  actorName: string;
  actorRole: string;
  targetType: string;
  targetId: string;
  summary: string;
  committeeUids: string[];
}): { logId: string; data: Record<string, unknown> } {
  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  return {
    logId,
    data: {
      logId,
      eventType: params.eventType,
      actorUid: params.actorUid,
      actorName: clampStr(params.actorName, 80) || 'Committee',
      actorRole: clampStr(params.actorRole, 40) || 'committee',
      targetType: clampStr(params.targetType, 40),
      targetId: clampStr(params.targetId, 128),
      summary: clampStr(params.summary, 300),
      committeeUids: params.committeeUids.slice(0, 10),
      createdAt: serverTimestamp(),
    },
  };
}

export async function writeAuditLog(params: {
  eventType: AuditEventType;
  actorUid: string;
  actorName: string;
  actorRole: string;
  targetType: string;
  targetId: string;
  summary: string;
  committeeUids: string[];
}): Promise<void> {
  const { logId, data } = buildAuditLogRecord(params);
  try {
    await setDoc(doc(db, 'auditLogs', logId), data);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `auditLogs/${logId}`);
  }
}

export async function syncBuildingSummary(
  flats: Flat[],
  bills: MaintenanceBill[],
  expenses: SocietyExpense[],
  config: BuildingConfig | null,
  currentMonth: string,
  payments: SocietyPayment[] = [],
  journalEntries: JournalEntry[] = []
): Promise<void> {
  const ownerOccupiedCount = flats.filter((f) => f.occupancyStatus === 'owner_occupied').length;
  const rentedCount = flats.filter((f) => f.occupancyStatus === 'rented').length;
  const emptyCount = flats.filter((f) => f.occupancyStatus === 'empty').length;
  const monthBills = bills.filter((b) => b.billingMonth === currentMonth);
  const totalBilled = monthBills.reduce((acc, b) => acc + b.totalAmount, 0);
  const totalCollected = monthBills.reduce((acc, b) => acc + b.amountPaid, 0);
  const unpaidFlatsCount = monthBills.filter((b) => b.status !== 'paid').length;
  const totalArrears = computeFlatArrears(bills).reduce((acc, a) => acc + a.totalArrears, 0);
  const balances = computeFundBalances(config, bills, expenses, payments, journalEntries);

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
      chequesInClearing: balances.chequesInClearing,
      pendingUtrAmount: balances.pendingUtrAmount,
      memberAdvances: balances.memberAdvancesTotal,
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

export async function fetchFlatOwnershipHistory(flatId: string): Promise<OwnershipHistoryRecord[]> {
  const path = `flats/${flatId}/ownershipHistory`;
  try {
    const snap = await getDocs(
      query(collection(db, 'flats', flatId, 'ownershipHistory'), orderBy('createdAt', 'desc'))
    );
    return snap.docs.map((d) => d.data() as OwnershipHistoryRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addFlatOwnershipHistory(
  flatId: string,
  payload: {
    ownerName: string;
    jointOwnerNames: string[];
    fromDate: string;
    toDate: string;
    shareCertificateNo: string;
    notes: string;
    recordedByUid: string;
    recordedByName: string;
  }
): Promise<void> {
  const historyId = `own_${Date.now()}`;
  const path = `flats/${flatId}/ownershipHistory/${historyId}`;
  try {
    await setDoc(doc(db, 'flats', flatId, 'ownershipHistory', historyId), {
      historyId,
      flatId,
      ownerName: clampStr(payload.ownerName, 80),
      jointOwnerNames: payload.jointOwnerNames.map((n) => clampStr(n, 80)).filter(Boolean).slice(0, 4),
      fromDate: clampStr(payload.fromDate, 20),
      toDate: clampStr(payload.toDate, 20),
      shareCertificateNo: clampStr(payload.shareCertificateNo, 40),
      notes: clampStr(payload.notes, 400),
      recordedByUid: payload.recordedByUid,
      recordedByName: clampStr(payload.recordedByName, 80) || 'Committee',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchFlatTenancyHistory(flatId: string): Promise<TenancyHistoryRecord[]> {
  const path = `flats/${flatId}/tenancyHistory`;
  try {
    const snap = await getDocs(
      query(collection(db, 'flats', flatId, 'tenancyHistory'), orderBy('createdAt', 'desc'))
    );
    return snap.docs.map((d) => d.data() as TenancyHistoryRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addFlatTenancyHistory(
  flatId: string,
  payload: {
    tenantName: string;
    leaseStart: string;
    leaseEnd: string;
    monthlyRent: number;
    policeVerified: boolean;
    notes: string;
    recordedByUid: string;
    recordedByName: string;
  }
): Promise<void> {
  const historyId = `ten_${Date.now()}`;
  const path = `flats/${flatId}/tenancyHistory/${historyId}`;
  try {
    await setDoc(doc(db, 'flats', flatId, 'tenancyHistory', historyId), {
      historyId,
      flatId,
      tenantName: clampStr(payload.tenantName, 80),
      leaseStart: clampStr(payload.leaseStart, 20),
      leaseEnd: clampStr(payload.leaseEnd, 20),
      monthlyRent: Math.max(0, Math.min(500000, Number(payload.monthlyRent) || 0)),
      policeVerified: Boolean(payload.policeVerified),
      notes: clampStr(payload.notes, 400),
      recordedByUid: payload.recordedByUid,
      recordedByName: clampStr(payload.recordedByName, 80) || 'Committee',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function saveFlatDetailsAdmin(
  flat: Flat,
  contacts: Omit<FlatPrivateContacts, 'updatedAt'>,
  allFlats: Flat[],
  allBills: MaintenanceBill[],
  allExpenses: SocietyExpense[],
  config: BuildingConfig | null,
  currentMonth: string,
  payments: SocietyPayment[] = [],
  journalEntries: JournalEntry[] = []
): Promise<void> {
  const flatId = flat.flatNumber;
  const batch = writeBatch(db);

  const sanitizedVehicles = flat.vehicleNumbers
    .map((v) => clampStr(v.toUpperCase(), 20))
    .filter(Boolean)
    .slice(0, 4);

  const sanitizedJointOwners = (flat.jointOwnerNames || [])
    .map((n) => clampStr(n, 80))
    .filter(Boolean)
    .slice(0, 4);

  const mergedResidentUids = Array.from(
    new Set([...(flat.residentUids || []), ...(flat.residentUid ? [flat.residentUid] : [])].filter(Boolean))
  ).slice(0, 6);

  const cleanOwnerName = clampStr(flat.ownerName, 80) || `Owner ${flatId}`;
  const cleanTenantName = flat.occupancyStatus === 'rented' ? clampStr(flat.tenantName, 80) : '';

  batch.update(doc(db, 'flats', flatId), {
    bhkType: flat.bhkType,
    areaSqFt: Math.max(300, Math.min(5000, Number(flat.areaSqFt) || 650)),
    occupancyStatus: flat.occupancyStatus,
    ownerName: cleanOwnerName,
    jointOwnerNames: sanitizedJointOwners,
    tenantName: cleanTenantName,
    parkingSlot: clampStr(flat.parkingSlot, 20),
    vehicleNumbers: sanitizedVehicles,
    monthlyMaintenance: Math.max(0, Math.min(100000, Number(flat.monthlyMaintenance) || 0)),
    nocExempt: Boolean(flat.nocExempt),
    residentUid: clampStr(flat.residentUid, 128),
    residentUids: mergedResidentUids,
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
          jointOwnerNames: sanitizedJointOwners,
          tenantName: cleanTenantName,
          vehicleNumbers: sanitizedVehicles,
          residentUids: mergedResidentUids,
          nocExempt: Boolean(flat.nocExempt),
        }
      : f
  );
  await syncBuildingDirectory(nextFlats);
  await syncBuildingSummary(nextFlats, allBills, allExpenses, config, currentMonth, payments, journalEntries);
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
  if (reviewer.uid === req.residentUid) {
    throw new Error('Separation of Duties: You cannot approve your own flat change request.');
  }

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
    const nextFlats = allFlats.map((f) => (f.flatNumber === req.flatId ? updatedFlat! : f));
    await syncBuildingDirectory(nextFlats);
  }
}

// -----------------------------------------------------------------------------
// Flexible Multi-Head Charge Schedules & Maharashtra CHS Billing
// -----------------------------------------------------------------------------
export async function createChargeSchedule(params: {
  title: string;
  resolutionNumber: string;
  effectiveFrom: string;
  effectiveTo: string;
  heads: ChargeHead[];
  actorUid: string;
  actorName: string;
  actorRole: StaffRole;
  committeeUids: string[];
}): Promise<string> {
  assertOnlineForFinancialWrite('charge schedule creation');
  const scheduleId = `sched_${params.effectiveFrom.replace('-', '')}_${Date.now()}`;
  const audit = buildAuditLogRecord({
    eventType: 'charge_schedule_created',
    actorUid: params.actorUid,
    actorName: params.actorName,
    actorRole: params.actorRole,
    targetType: 'chargeSchedule',
    targetId: scheduleId,
    summary: `Drafted charge schedule "${params.title}" (Res: ${params.resolutionNumber}, eff. ${params.effectiveFrom})`,
    committeeUids: params.committeeUids,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, 'chargeSchedules', scheduleId), {
    scheduleId,
    title: clampStr(params.title, 120),
    resolutionNumber: clampStr(params.resolutionNumber, 80),
    effectiveFrom: params.effectiveFrom,
    effectiveTo: clampStr(params.effectiveTo, 10),
    heads: params.heads.slice(0, 15),
    status: 'draft',
    createdByUid: params.actorUid,
    createdByName: clampStr(params.actorName, 80) || 'Committee',
    approvedByUid: '',
    approvedByName: '',
    committeeUids: params.committeeUids.slice(0, 10),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'auditLogs', audit.logId), audit.data);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `chargeSchedules/${scheduleId}`);
  }

  return scheduleId;
}

export async function approveChargeSchedule(
  schedule: ChargeSchedule,
  actor: { uid: string; name: string; role: StaffRole | null }
): Promise<void> {
  assertOnlineForFinancialWrite('charge schedule approval');
  const check = canActorApproveTransaction({
    actorUid: actor.uid,
    actorRole: actor.role,
    creatorUid: schedule.createdByUid,
  });
  if (!check.allowed) {
    throw new Error(check.reason || 'Approval denied.');
  }

  const audit = buildAuditLogRecord({
    eventType: 'charge_schedule_approved',
    actorUid: actor.uid,
    actorName: actor.name,
    actorRole: actor.role || 'committee',
    targetType: 'chargeSchedule',
    targetId: schedule.scheduleId,
    summary: `Approved charge schedule "${schedule.title}" (${schedule.resolutionNumber})`,
    committeeUids: schedule.committeeUids,
  });

  const batch = writeBatch(db);
  batch.update(doc(db, 'chargeSchedules', schedule.scheduleId), {
    status: 'approved',
    approvedByUid: actor.uid,
    approvedByName: clampStr(actor.name, 80) || 'Approver',
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'auditLogs', audit.logId), audit.data);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chargeSchedules/${schedule.scheduleId}`);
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
    approvedSchedule?: ChargeSchedule | null;
    actor?: { uid: string; name: string; role: StaffRole | null };
  },
  payments: SocietyPayment[] = [],
  journalEntries: JournalEntry[] = []
): Promise<number> {
  assertOnlineForFinancialWrite('monthly bill generation');
  const existingSet = new Set(
    existingBills
      .filter((b) => b.billingMonth === options.billingMonth)
      .map((b) => b.flatId)
  );

  const missingFlats = flats.filter((f) => !existingSet.has(f.flatNumber));
  if (missingFlats.length === 0) return 0;

  const newBillDocs: MaintenanceBill[] = [];
  const safeNocPct = Math.max(0, Math.min(10, Number(options.nonOccupancyPercent) || 0));
  const safeCommittee = options.committeeUids.slice(0, 10);

  let totalBaseService = 0;
  let totalSinkingFund = 0;
  let totalOtherAndNoc = 0;

  // All 56 flats + 1 double-entry receivables journal + 1 audit log (<= 58 writes) fit inside one atomic batch
  const batch = writeBatch(db);

  missingFlats.forEach((flat) => {
    let baseAmount = Math.max(0, Math.min(100000, Number(options.equalServiceCharge) || 0));
    let sinkingFund = Math.max(0, Math.min(50000, Number(options.sinkingFund) || 0));
    let nonOccupancyCharge = 0;
    let otherCharges = 0;
    let lineItems = undefined;
    let chargeScheduleId = '';

    if (options.approvedSchedule && options.approvedSchedule.status === 'approved') {
      const computed = computeMultiHeadBillBreakdown(flat, options.approvedSchedule.heads);
      baseAmount = computed.baseAmount;
      sinkingFund = computed.sinkingFund;
      nonOccupancyCharge = computed.nonOccupancyCharge;
      otherCharges = computed.otherCharges;
      lineItems = computed.lineItems;
      chargeScheduleId = options.approvedSchedule.scheduleId;
    } else {
      // NEVER auto-apply Non-Occupancy Charge to empty flats or NOC-exempt flats!
      if (
        options.applyNonOccupancyCharge &&
        flat.occupancyStatus === 'rented' &&
        !flat.nocExempt
      ) {
        nonOccupancyCharge = Math.round((baseAmount * safeNocPct) / 100);
      }
    }

    const totalAmount = baseAmount + sinkingFund + nonOccupancyCharge + otherCharges;
    totalBaseService += baseAmount;
    totalSinkingFund += sinkingFund;
    totalOtherAndNoc += nonOccupancyCharge + otherCharges;

    const billId = `${options.billingMonth}_${flat.flatNumber}`;
    const residentUids = Array.from(
      new Set([...(flat.residentUids || []), ...(flat.residentUid ? [flat.residentUid] : [])].filter(Boolean))
    ).slice(0, 6);

    const billPayload: Record<string, unknown> = {
      billId,
      flatId: flat.flatNumber,
      billingMonth: options.billingMonth,
      ownerName: clampStr(flat.ownerName, 80),
      occupancyStatus: flat.occupancyStatus,
      baseAmount,
      sinkingFund,
      nonOccupancyCharge,
      lateFee: 0,
      otherCharges,
      totalAmount,
      amountPaid: 0,
      status: 'unpaid' as BillStatus,
      dueDate: clampStr(options.dueDate, 20),
      paymentMode: '' as PaymentMode,
      paymentRef: '',
      receiptNo: '',
      paidDate: '',
      residentUid: flat.residentUid || '',
      residentUids,
      committeeUids: safeCommittee,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (lineItems) billPayload.lineItems = lineItems;
    if (chargeScheduleId) billPayload.chargeScheduleId = chargeScheduleId;

    batch.set(doc(db, 'maintenanceBills', billId), billPayload);
    newBillDocs.push(billPayload as unknown as MaintenanceBill);
  });

  // Double-Entry Completeness (Priority 2): Post Dr 1100 Maintenance Receivables / Cr Income & Sinking Fund
  let postedBillingJournal: JournalEntry | null = null;
  if (options.actor && options.actor.uid && totalBaseService + totalSinkingFund + totalOtherAndNoc > 0) {
    const billingLines = buildMonthlyBillingJournalLines({
      billingMonth: options.billingMonth,
      billCount: newBillDocs.length,
      baseTotal: totalBaseService,
      sinkingFundTotal: totalSinkingFund,
      nocAndOtherTotal: totalOtherAndNoc,
    });
    const jCheck = validateBalancedJournal(billingLines);
    if (jCheck.valid) {
      const entryId = `je_bill_${options.billingMonth.replace('-', '')}_${Date.now()}`;
      const todayStr = new Date().toISOString().slice(0, 10);
      const journalDoc = {
        entryId,
        entryDate: todayStr,
        billingMonth: options.billingMonth,
        entryType: 'bill_generated' as const,
        referenceType: 'bill' as const,
        referenceId: options.billingMonth,
        description: clampStr(
          `Monthly maintenance billing raised for ${newBillDocs.length} flats (${options.billingMonth})`,
          240
        ),
        lines: billingLines,
        totalDebit: jCheck.totalDebit,
        totalCredit: jCheck.totalCredit,
        reversesEntryId: '',
        postedByUid: options.actor.uid,
        postedByName: clampStr(options.actor.name, 80) || 'Committee Staff',
        approvedByUid: options.approvedSchedule?.approvedByUid || '',
        committeeUids: safeCommittee,
        createdAt: serverTimestamp(),
      };
      batch.set(doc(db, 'journalEntries', entryId), journalDoc);
      postedBillingJournal = journalDoc as unknown as JournalEntry;
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'maintenanceBills');
  }

  await syncBuildingSummary(
    flats,
    [...existingBills, ...newBillDocs],
    existingExpenses,
    config,
    options.billingMonth,
    payments,
    postedBillingJournal ? [...journalEntries, postedBillingJournal] : journalEntries
  );
  return missingFlats.length;
}

// -----------------------------------------------------------------------------
// Independent Payment Transaction, Immutable Receipt & Double-Entry Ledger
// -----------------------------------------------------------------------------
export async function submitPaymentTransaction(params: {
  flat: Flat;
  amount: number;
  paymentMode: ActivePaymentMode;
  paymentRef: string;
  chequeNumber?: string;
  chequeDate?: string;
  chequeBank?: string;
  submittedDate: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  payerUid: string;
  candidateBills: MaintenanceBill[];
  existingPayments: SocietyPayment[];
  existingBills: MaintenanceBill[];
  committeeUids: string[];
}): Promise<string> {
  assertOnlineForFinancialWrite('payment submission');
  const safeAmount = Math.max(1, Math.min(2000000, Math.round(Number(params.amount) || 0)));
  const cleanRef = clampStr(params.paymentRef, 80);
  const cleanChequeNo = params.paymentMode === 'Cheque' ? clampStr(params.chequeNumber || '', 40) : '';
  const effectiveRef = cleanRef || cleanChequeNo;

  if ((params.paymentMode === 'UPI' || params.paymentMode === 'Bank Transfer') && cleanRef.length < 4) {
    throw new Error('Please enter a valid UTR / Transaction Reference (at least 4 characters).');
  }
  if (params.paymentMode === 'Cheque' && cleanChequeNo.length < 4) {
    throw new Error('Please enter a valid Cheque Number.');
  }

  if (
    effectiveRef.length >= 4 &&
    isDuplicatePaymentReference(effectiveRef, params.existingPayments, params.existingBills)
  ) {
    throw new Error(`Duplicate reference "${effectiveRef}": this UTR / reference has already been submitted.`);
  }

  const paymentId = `pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const { allocations, unallocatedAmount } = allocatePaymentToBills(safeAmount, params.candidateBills);

  // Cheques start as pending_clearance; UPI/Bank/Cash claims start as submitted_unverified.
  // NEVER credited to Cleared Bank/Cash until an independent Financial Approver verifies!
  const initialStatus =
    params.paymentMode === 'Cheque' ? 'pending_clearance' : 'submitted_unverified';

  const residentUids = Array.from(
    new Set(
      [
        ...(params.flat.residentUids || []),
        ...(params.flat.residentUid ? [params.flat.residentUid] : []),
        ...(params.payerUid ? [params.payerUid] : []),
      ].filter(Boolean)
    )
  ).slice(0, 6);

  const refKey = effectiveRef.length >= 4 ? normalizePaymentRefKey(effectiveRef) : '';
  const shouldMarkBillPending =
    params.actorRole === 'resident' &&
    allocations.length > 0 &&
    params.paymentMode !== 'Cash';
  const primaryBillId = shouldMarkBillPending ? allocations[0].billId : null;

  try {
    await runTransaction(db, async (tx) => {
      // 1. ALL reads first (server-enforced UTR/Cheque uniqueness lock + live bill status)
      const refLockRef = refKey ? doc(db, 'paymentRefs', refKey) : null;
      const refLockSnap = refLockRef ? await tx.get(refLockRef) : null;

      if (refLockSnap?.exists() && refLockSnap.data().status === 'active') {
        throw new Error(
          `Duplicate reference "${effectiveRef}": this UTR / cheque reference is already locked by another payment.`
        );
      }

      const primaryBillRef = primaryBillId ? doc(db, 'maintenanceBills', primaryBillId) : null;
      const primaryBillSnap = primaryBillRef ? await tx.get(primaryBillRef) : null;

      // 2. ALL writes second (atomic payment creation + reference lock + optional bill status)
      tx.set(doc(db, 'payments', paymentId), {
        paymentId,
        flatId: params.flat.flatNumber,
        ownerName: clampStr(params.flat.ownerName, 80),
        amount: safeAmount,
        paymentMode: params.paymentMode,
        paymentRef: effectiveRef,
        chequeNumber: cleanChequeNo,
        chequeDate: params.paymentMode === 'Cheque' ? clampStr(params.chequeDate || '', 20) : '',
        chequeBank: params.paymentMode === 'Cheque' ? clampStr(params.chequeBank || '', 80) : '',
        submittedDate: clampStr(params.submittedDate, 20),
        verificationStatus: initialStatus,
        allocations,
        unallocatedAmount,
        createdByUid: params.actorUid,
        createdByName: clampStr(params.actorName, 80) || 'Member',
        payerUid: params.payerUid,
        verifiedByUid: '',
        verifiedByName: '',
        verifiedAtIso: '',
        rejectionOrBounceReason: '',
        receiptId: '',
        receiptNo: '',
        journalEntryId: '',
        reversalJournalEntryId: '',
        residentUids,
        committeeUids: params.committeeUids.slice(0, 10),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (refLockRef && refKey) {
        if (refLockSnap?.exists()) {
          // Previously released lock being cleanly reused for a new submission
          tx.update(refLockRef, {
            paymentId,
            flatId: params.flat.flatNumber,
            status: 'active',
            createdByUid: params.actorUid,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(refLockRef, {
            refKey,
            paymentId,
            flatId: params.flat.flatNumber,
            status: 'active',
            createdByUid: params.actorUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      if (primaryBillRef && primaryBillSnap?.exists()) {
        const liveBill = primaryBillSnap.data() as MaintenanceBill;
        if (liveBill.status === 'unpaid' || liveBill.status === 'partial') {
          tx.update(primaryBillRef, {
            paymentMode: params.paymentMode,
            paymentRef: effectiveRef,
            status: 'pending_verification',
            updatedAt: serverTimestamp(),
          });
        }
      }
    });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Duplicate reference')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `payments/${paymentId}`);
  }

  return paymentId;
}

export async function verifyAndClearPaymentTransaction(params: {
  payment: SocietyPayment;
  actor: { uid: string; name: string; role: StaffRole | null };
  allFlats: Flat[];
  allBills: MaintenanceBill[];
  allPayments: SocietyPayment[];
  allReceipts: PaymentReceipt[];
  allExpenses: SocietyExpense[];
  allJournals: JournalEntry[];
  config: BuildingConfig | null;
  currentMonth: string;
}): Promise<{ receiptNo: string; journalEntryId: string }> {
  assertOnlineForFinancialWrite('payment verification');
  const check = canActorApproveTransaction({
    actorUid: params.actor.uid,
    actorRole: params.actor.role,
    creatorUid: params.payment.createdByUid,
    payerUid: params.payment.payerUid,
  });
  if (!check.allowed) {
    throw new Error(check.reason || 'Maker != Checker violation.');
  }

  if (
    params.payment.verificationStatus !== 'submitted_unverified' &&
    params.payment.verificationStatus !== 'pending_clearance'
  ) {
    throw new Error('Only pending payments or cheques awaiting clearance can be verified.');
  }

  const nowIso = new Date().toISOString();
  const todayStr = nowIso.slice(0, 10);
  const billingMonth = todayStr.slice(0, 7);
  const fyTag = getIndianFinancialYearTag(todayStr);
  const counterId = `receipts_${fyTag}`;
  const receiptId = `rcpt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const journalEntryId = `je_pay_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;

  // Fallback sequence baseline if /counters/receipts_{fyTag} has not yet been initialized
  const fyPrefix = `SM/${fyTag}/`;
  let fallbackMaxSeq = 0;
  params.allReceipts.forEach((r) => {
    if (r.receiptNo?.startsWith(fyPrefix)) {
      const parsed = parseInt(r.receiptNo.slice(fyPrefix.length), 10);
      if (!Number.isNaN(parsed) && parsed > fallbackMaxSeq) fallbackMaxSeq = parsed;
    }
  });

  // Candidate unpaid/partial bills for this flat (read live inside runTransaction)
  const candidateBillIds = params.allBills
    .filter((b) => b.flatId === params.payment.flatId && b.status !== 'paid')
    .sort((a, b) => a.billingMonth.localeCompare(b.billingMonth))
    .slice(0, 24)
    .map((b) => b.billId);

  let finalReceiptNo = '';
  let finalAllocations = params.payment.allocations;
  let finalUnallocated = params.payment.unallocatedAmount;
  const updatedBillsMap = new Map<string, MaintenanceBill>();

  try {
    await runTransaction(db, async (tx) => {
      // 1. ALL reads first: live payment, monotonic FY receipt counter, and live candidate bills
      const paymentRef = doc(db, 'payments', params.payment.paymentId);
      const counterRef = doc(db, 'counters', counterId);
      const [paymentSnap, counterSnap] = await Promise.all([
        tx.get(paymentRef),
        tx.get(counterRef),
      ]);

      if (!paymentSnap.exists()) {
        throw new Error('Payment record no longer exists.');
      }
      const livePayment = paymentSnap.data() as SocietyPayment;
      if (
        livePayment.verificationStatus !== 'submitted_unverified' &&
        livePayment.verificationStatus !== 'pending_clearance'
      ) {
        throw new Error('This payment has already been processed by another approver.');
      }

      const liveCheck = canActorApproveTransaction({
        actorUid: params.actor.uid,
        actorRole: params.actor.role,
        creatorUid: livePayment.createdByUid,
        payerUid: livePayment.payerUid,
      });
      if (!liveCheck.allowed) {
        throw new Error(liveCheck.reason || 'Maker != Checker violation.');
      }

      const liveFlatBills: MaintenanceBill[] = [];
      for (const billId of candidateBillIds) {
        const billSnap = await tx.get(doc(db, 'maintenanceBills', billId));
        if (billSnap.exists()) {
          liveFlatBills.push(billSnap.data() as MaintenanceBill);
        }
      }

      // 2. Deterministic calculations against live server state
      const nextSeq = counterSnap.exists()
        ? Math.max(1, Number(counterSnap.data().lastSeq || 0) + 1)
        : fallbackMaxSeq + 1;
      const receiptNo = formatSequentialReceiptNumber(todayStr, nextSeq);
      finalReceiptNo = receiptNo;

      const { allocations, unallocatedAmount } = allocatePaymentToBills(
        livePayment.amount,
        liveFlatBills
      );
      finalAllocations = allocations;
      finalUnallocated = unallocatedAmount;
      const allocatedTotal = allocations.reduce((sum, a) => sum + a.allocatedAmount, 0);

      const lines = buildPaymentClearedJournalLines({
        flatId: livePayment.flatId,
        paymentMode: livePayment.paymentMode,
        amount: livePayment.amount,
        allocatedTotal,
        unallocatedAmount,
        paymentRef: livePayment.paymentRef,
      });

      const journalCheck = validateBalancedJournal(lines);
      if (!journalCheck.valid) {
        throw new Error(journalCheck.error || 'Unbalanced payment journal.');
      }

      // 3. ALL writes atomically inside the transaction
      if (counterSnap.exists()) {
        tx.update(counterRef, {
          lastSeq: nextSeq,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(counterRef, {
          counterId,
          fyTag,
          lastSeq: nextSeq,
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(paymentRef, {
        verificationStatus: 'verified_cleared',
        allocations,
        unallocatedAmount,
        verifiedByUid: params.actor.uid,
        verifiedByName: clampStr(params.actor.name, 80) || 'Approver',
        verifiedAtIso: nowIso,
        receiptId,
        receiptNo,
        journalEntryId,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'receipts', receiptId), {
        receiptId,
        receiptNo,
        paymentId: livePayment.paymentId,
        flatId: livePayment.flatId,
        ownerName: livePayment.ownerName,
        amount: livePayment.amount,
        paymentMode: livePayment.paymentMode,
        paymentRef: livePayment.paymentRef,
        allocations,
        unallocatedAmount,
        status: 'valid',
        issuedByUid: params.actor.uid,
        issuedByName: clampStr(params.actor.name, 80) || 'Approver',
        issuedDate: todayStr,
        cancelledReason: '',
        residentUids: livePayment.residentUids.slice(0, 6),
        committeeUids: livePayment.committeeUids.slice(0, 10),
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'journalEntries', journalEntryId), {
        entryId: journalEntryId,
        entryDate: todayStr,
        billingMonth,
        entryType: 'payment_verified',
        referenceType: 'payment',
        referenceId: livePayment.paymentId,
        description: clampStr(
          `Verified ${livePayment.paymentMode} payment ${receiptNo} for ${livePayment.flatId}`,
          240
        ),
        lines,
        totalDebit: journalCheck.totalDebit,
        totalCredit: journalCheck.totalCredit,
        reversesEntryId: '',
        postedByUid: params.actor.uid,
        postedByName: clampStr(params.actor.name, 80) || 'Approver',
        approvedByUid: params.actor.uid,
        committeeUids: livePayment.committeeUids.slice(0, 10),
        createdAt: serverTimestamp(),
      });

      updatedBillsMap.clear();
      allocations.forEach((alloc) => {
        const bill = liveFlatBills.find((b) => b.billId === alloc.billId);
        if (!bill) return;
        const nextAmountPaid = Math.min(bill.totalAmount, bill.amountPaid + alloc.allocatedAmount);
        const nextStatus: BillStatus =
          nextAmountPaid >= bill.totalAmount ? 'paid' : nextAmountPaid > 0 ? 'partial' : 'unpaid';
        tx.update(doc(db, 'maintenanceBills', bill.billId), {
          amountPaid: nextAmountPaid,
          status: nextStatus,
          paymentMode: livePayment.paymentMode,
          paymentRef: livePayment.paymentRef,
          receiptNo,
          paidDate: todayStr,
          updatedAt: serverTimestamp(),
        });
        updatedBillsMap.set(bill.billId, {
          ...bill,
          amountPaid: nextAmountPaid,
          status: nextStatus,
          paymentMode: livePayment.paymentMode,
          paymentRef: livePayment.paymentRef,
          receiptNo,
          paidDate: todayStr,
        });
      });

      const audit = buildAuditLogRecord({
        eventType: livePayment.paymentMode === 'Cheque' ? 'cheque_cleared' : 'payment_verified',
        actorUid: params.actor.uid,
        actorName: params.actor.name,
        actorRole: params.actor.role || 'committee',
        targetType: 'payment',
        targetId: livePayment.paymentId,
        summary: `Verified ${livePayment.paymentMode} Rs.${livePayment.amount} for ${livePayment.flatId} -> Receipt ${receiptNo}`,
        committeeUids: livePayment.committeeUids,
      });
      tx.set(doc(db, 'auditLogs', audit.logId), audit.data);
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('already been processed') ||
        err.message.includes('Maker != Checker') ||
        err.message.includes('Unbalanced'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `payments/${params.payment.paymentId}`);
  }

  const nextBills = params.allBills.map((b) => updatedBillsMap.get(b.billId) || b);
  const nextPayments = params.allPayments.map((p) =>
    p.paymentId === params.payment.paymentId
      ? {
          ...p,
          verificationStatus: 'verified_cleared' as const,
          allocations: finalAllocations,
          unallocatedAmount: finalUnallocated,
          receiptId,
          receiptNo: finalReceiptNo,
          journalEntryId,
        }
      : p
  );
  await syncBuildingSummary(
    params.allFlats,
    nextBills,
    params.allExpenses,
    params.config,
    params.currentMonth,
    nextPayments,
    params.allJournals
  );

  return { receiptNo: finalReceiptNo, journalEntryId };
}

export async function rejectPaymentTransaction(params: {
  payment: SocietyPayment;
  reason: string;
  actor: { uid: string; name: string; role: StaffRole | null };
  allBills: MaintenanceBill[];
}): Promise<void> {
  assertOnlineForFinancialWrite('payment rejection');
  const check = canActorApproveTransaction({
    actorUid: params.actor.uid,
    actorRole: params.actor.role,
    creatorUid: params.payment.createdByUid,
    payerUid: params.payment.payerUid,
  });
  if (!check.allowed) {
    throw new Error(check.reason || 'Approval denied.');
  }

  const cleanReason = clampStr(params.reason, 300);
  if (cleanReason.length < 3) {
    throw new Error('Please provide a reason for rejecting this payment submission.');
  }

  try {
    await runTransaction(db, async (tx) => {
      const paymentRef = doc(db, 'payments', params.payment.paymentId);
      const paymentSnap = await tx.get(paymentRef);
      if (!paymentSnap.exists()) {
        throw new Error('Payment record no longer exists.');
      }
      const livePayment = paymentSnap.data() as SocietyPayment;
      if (
        livePayment.verificationStatus !== 'submitted_unverified' &&
        livePayment.verificationStatus !== 'pending_clearance'
      ) {
        throw new Error('This payment has already been processed.');
      }

      const refKey = normalizePaymentRefKey(livePayment.paymentRef || livePayment.chequeNumber || '');
      const refLockRef = refKey ? doc(db, 'paymentRefs', refKey) : null;
      const refLockSnap = refLockRef ? await tx.get(refLockRef) : null;

      const liveBillsToRestore: MaintenanceBill[] = [];
      for (const alloc of livePayment.allocations || []) {
        const bSnap = await tx.get(doc(db, 'maintenanceBills', alloc.billId));
        if (bSnap.exists()) {
          liveBillsToRestore.push(bSnap.data() as MaintenanceBill);
        }
      }

      tx.update(paymentRef, {
        verificationStatus: 'rejected',
        verifiedByUid: params.actor.uid,
        verifiedByName: clampStr(params.actor.name, 80) || 'Approver',
        verifiedAtIso: new Date().toISOString(),
        rejectionOrBounceReason: cleanReason,
        updatedAt: serverTimestamp(),
      });

      if (
        refLockRef &&
        refLockSnap?.exists() &&
        refLockSnap.data().status === 'active' &&
        refLockSnap.data().paymentId === livePayment.paymentId
      ) {
        tx.update(refLockRef, {
          status: 'released',
          updatedAt: serverTimestamp(),
        });
      }

      liveBillsToRestore.forEach((bill) => {
        if (bill.status === 'pending_verification') {
          tx.update(doc(db, 'maintenanceBills', bill.billId), {
            status: bill.amountPaid > 0 ? 'partial' : 'unpaid',
            paymentRef: '',
            updatedAt: serverTimestamp(),
          });
        }
      });

      const audit = buildAuditLogRecord({
        eventType: 'payment_rejected',
        actorUid: params.actor.uid,
        actorName: params.actor.name,
        actorRole: params.actor.role || 'committee',
        targetType: 'payment',
        targetId: livePayment.paymentId,
        summary: `Rejected ${livePayment.paymentMode} Rs.${livePayment.amount} (${livePayment.flatId}): ${cleanReason}`,
        committeeUids: livePayment.committeeUids,
      });
      tx.set(doc(db, 'auditLogs', audit.logId), audit.data);
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('already been processed')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `payments/${params.payment.paymentId}`);
  }
}

export async function bounceOrReversePaymentTransaction(params: {
  payment: SocietyPayment;
  reason: string;
  actor: { uid: string; name: string; role: StaffRole | null };
  allFlats: Flat[];
  allBills: MaintenanceBill[];
  allPayments: SocietyPayment[];
  allExpenses: SocietyExpense[];
  allJournals: JournalEntry[];
  config: BuildingConfig | null;
  currentMonth: string;
}): Promise<void> {
  assertOnlineForFinancialWrite('payment reversal');
  const cleanReason = clampStr(params.reason, 300);
  if (cleanReason.length < 3) {
    throw new Error('Please enter a bounce or reversal reason (min 3 characters).');
  }

  const nextStatus = params.payment.paymentMode === 'Cheque' ? 'bounced' : 'reversed';
  const todayStr = new Date().toISOString().slice(0, 10);
  const billingMonth = todayStr.slice(0, 7);
  let finalReversalJournalId = '';
  const updatedBillsMap = new Map<string, MaintenanceBill>();

  try {
    await runTransaction(db, async (tx) => {
      const paymentRef = doc(db, 'payments', params.payment.paymentId);
      const paymentSnap = await tx.get(paymentRef);
      if (!paymentSnap.exists()) {
        throw new Error('Payment record no longer exists.');
      }
      const livePayment = paymentSnap.data() as SocietyPayment;
      if (
        livePayment.verificationStatus !== 'pending_clearance' &&
        livePayment.verificationStatus !== 'verified_cleared'
      ) {
        throw new Error('Only pending cheques or verified cleared payments can be bounced/reversed.');
      }

      const wasCleared = livePayment.verificationStatus === 'verified_cleared';
      if (wasCleared && livePayment.verifiedByUid && livePayment.verifiedByUid === params.actor.uid) {
        throw new Error(
          'Maker != Checker Policy: Another independent approver must reverse a payment that you verified.'
        );
      }
      if (
        !wasCleared &&
        (livePayment.createdByUid === params.actor.uid || livePayment.payerUid === params.actor.uid)
      ) {
        throw new Error(
          'Maker != Checker Policy: Another independent approver must mark a pending cheque bounced.'
        );
      }

      const refKey = normalizePaymentRefKey(livePayment.paymentRef || livePayment.chequeNumber || '');
      const refLockRef = refKey ? doc(db, 'paymentRefs', refKey) : null;
      const refLockSnap = refLockRef ? await tx.get(refLockRef) : null;

      const liveTargetBills: MaintenanceBill[] = [];
      if (wasCleared) {
        for (const alloc of livePayment.allocations || []) {
          const bSnap = await tx.get(doc(db, 'maintenanceBills', alloc.billId));
          if (bSnap.exists()) {
            liveTargetBills.push(bSnap.data() as MaintenanceBill);
          }
        }
      }

      const reversalJournalEntryId = wasCleared
        ? `je_rev_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`
        : '';
      finalReversalJournalId = reversalJournalEntryId;

      tx.update(paymentRef, {
        verificationStatus: nextStatus,
        rejectionOrBounceReason: cleanReason,
        reversalJournalEntryId,
        updatedAt: serverTimestamp(),
      });

      if (
        refLockRef &&
        refLockSnap?.exists() &&
        refLockSnap.data().status === 'active' &&
        refLockSnap.data().paymentId === livePayment.paymentId
      ) {
        tx.update(refLockRef, {
          status: 'released',
          updatedAt: serverTimestamp(),
        });
      }

      updatedBillsMap.clear();
      if (wasCleared) {
        const allocatedTotal = livePayment.allocations.reduce((s, a) => s + a.allocatedAmount, 0);
        const revLines = buildPaymentReversalJournalLines({
          flatId: livePayment.flatId,
          paymentMode: livePayment.paymentMode,
          amount: livePayment.amount,
          allocatedTotal,
          unallocatedAmount: livePayment.unallocatedAmount || 0,
          reason: cleanReason,
        });
        const jCheck = validateBalancedJournal(revLines);
        if (!jCheck.valid) {
          throw new Error(jCheck.error || 'Unbalanced reversal journal.');
        }

        tx.set(doc(db, 'journalEntries', reversalJournalEntryId), {
          entryId: reversalJournalEntryId,
          entryDate: todayStr,
          billingMonth,
          entryType: 'payment_reversal',
          referenceType: 'payment',
          referenceId: livePayment.paymentId,
          description: clampStr(
            `Reversal (${nextStatus}) of ${livePayment.paymentMode} ${livePayment.receiptNo || livePayment.paymentId}: ${cleanReason}`,
            240
          ),
          lines: revLines,
          totalDebit: jCheck.totalDebit,
          totalCredit: jCheck.totalCredit,
          reversesEntryId: livePayment.journalEntryId || '',
          postedByUid: params.actor.uid,
          postedByName: clampStr(params.actor.name, 80) || 'Approver',
          approvedByUid: params.actor.uid,
          committeeUids: livePayment.committeeUids.slice(0, 10),
          createdAt: serverTimestamp(),
        });

        if (livePayment.receiptId) {
          tx.update(doc(db, 'receipts', livePayment.receiptId), {
            status: 'cancelled_bounced',
            cancelledReason: cleanReason,
          });
        }

        livePayment.allocations.forEach((alloc) => {
          const bill = liveTargetBills.find((b) => b.billId === alloc.billId);
          if (!bill) return;
          const restoredPaid = Math.max(0, bill.amountPaid - alloc.allocatedAmount);
          const restoredStatus: BillStatus =
            restoredPaid >= bill.totalAmount ? 'paid' : restoredPaid > 0 ? 'partial' : 'unpaid';
          tx.update(doc(db, 'maintenanceBills', bill.billId), {
            amountPaid: restoredPaid,
            status: restoredStatus,
            receiptNo: restoredPaid === 0 ? '' : bill.receiptNo,
            updatedAt: serverTimestamp(),
          });
          updatedBillsMap.set(bill.billId, {
            ...bill,
            amountPaid: restoredPaid,
            status: restoredStatus,
          });
        });
      }

      const audit = buildAuditLogRecord({
        eventType: 'cheque_bounced',
        actorUid: params.actor.uid,
        actorName: params.actor.name,
        actorRole: params.actor.role || 'committee',
        targetType: 'payment',
        targetId: livePayment.paymentId,
        summary: `Marked ${livePayment.paymentMode} Rs.${livePayment.amount} (${livePayment.flatId}) as ${nextStatus}: ${cleanReason}`,
        committeeUids: livePayment.committeeUids,
      });
      tx.set(doc(db, 'auditLogs', audit.logId), audit.data);
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Maker != Checker') ||
        err.message.includes('Only pending cheques') ||
        err.message.includes('Unbalanced'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `payments/${params.payment.paymentId}`);
  }

  const nextBills = params.allBills.map((b) => updatedBillsMap.get(b.billId) || b);
  const nextPayments = params.allPayments.map((p) =>
    p.paymentId === params.payment.paymentId
      ? {
          ...p,
          verificationStatus: nextStatus as SocietyPayment['verificationStatus'],
          reversalJournalEntryId: finalReversalJournalId,
        }
      : p
  );
  await syncBuildingSummary(
    params.allFlats,
    nextBills,
    params.allExpenses,
    params.config,
    params.currentMonth,
    nextPayments,
    params.allJournals
  );
}

/**
 * Legacy bill-level UTR rejection (for bills that entered pending_verification prior to /payments)
 */
export async function rejectLegacyBillUtr(
  bill: MaintenanceBill,
  reason: string,
  actor: { uid: string; name: string; role: StaffRole | null },
  committeeUids: string[]
): Promise<void> {
  assertOnlineForFinancialWrite('UTR rejection');
  const check = canActorApproveTransaction({
    actorUid: actor.uid,
    actorRole: actor.role,
    creatorUid: '',
    payerUid: bill.residentUid,
  });
  if (!check.allowed) {
    throw new Error(check.reason || 'Approval denied.');
  }

  const nextStatus: BillStatus = bill.amountPaid > 0 ? 'partial' : 'unpaid';
  const audit = buildAuditLogRecord({
    eventType: 'payment_rejected',
    actorUid: actor.uid,
    actorName: actor.name,
    actorRole: actor.role || 'committee',
    targetType: 'maintenanceBill',
    targetId: bill.billId,
    summary: `Rejected UTR claim "${bill.paymentRef}" on ${bill.flatId} (${bill.billingMonth}): ${clampStr(reason, 180)}`,
    committeeUids,
  });

  const batch = writeBatch(db);
  batch.update(doc(db, 'maintenanceBills', bill.billId), {
    status: nextStatus,
    paymentRef: '',
    paymentMode: bill.amountPaid > 0 ? bill.paymentMode : '',
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'auditLogs', audit.logId), audit.data);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `maintenanceBills/${bill.billId}`);
  }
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
  currentMonth: string,
  actor?: { uid: string; name: string; role: StaffRole | null },
  allPayments: SocietyPayment[] = [],
  allJournals: JournalEntry[] = []
): Promise<void> {
  assertOnlineForFinancialWrite('bill payment update');
  if (bill.status === 'pending_verification' && actor) {
    const check = canActorApproveTransaction({
      actorUid: actor.uid,
      actorRole: actor.role,
      creatorUid: '',
      payerUid: bill.residentUid,
    });
    if (!check.allowed) {
      throw new Error(check.reason || 'Maker != Checker violation.');
    }
  }

  const lateFee = Math.max(0, Math.min(50000, Number(payload.lateFee) || 0));
  const noc = bill.nonOccupancyCharge || 0;
  const other = bill.otherCharges || 0;
  const totalAmount = bill.baseAmount + bill.sinkingFund + noc + lateFee + other;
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

  const batch = writeBatch(db);
  batch.update(doc(db, 'maintenanceBills', bill.billId), updateFields);
  if (actor) {
    const audit = buildAuditLogRecord({
      eventType: 'payment_verified',
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role || 'committee',
      targetType: 'maintenanceBill',
      targetId: bill.billId,
      summary: `Updated bill ${bill.flatId} (${bill.billingMonth}): status=${computedStatus}, paid=Rs.${amountPaid}`,
      committeeUids: bill.committeeUids,
    });
    batch.set(doc(db, 'auditLogs', audit.logId), audit.data);
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `maintenanceBills/${bill.billId}`);
  }

  const nextBills = allBills.map((b) =>
    b.billId === bill.billId ? { ...b, ...updateFields, updatedAt: b.updatedAt } : b
  );
  await syncBuildingSummary(allFlats, nextBills, allExpenses, config, currentMonth, allPayments, allJournals);
}

export async function submitResidentBillPaymentRef(
  bill: MaintenanceBill,
  paymentMode: 'UPI' | 'Bank Transfer' | 'Cheque',
  paymentRef: string
): Promise<void> {
  assertOnlineForFinancialWrite('payment reference submission');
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

// -----------------------------------------------------------------------------
// Explicit Expense Lifecycle (Draft -> Submitted -> Approved/Rejected -> Paid -> Reversed)
// -----------------------------------------------------------------------------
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
    initialStatus?: 'draft' | 'submitted';
    recordedByUid: string;
    recordedByName: string;
    recordedByRole?: string;
    committeeUids: string[];
  }
): Promise<string> {
  assertOnlineForFinancialWrite('expense creation');
  const expenseId = `exp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
  const billingMonth = payload.date.slice(0, 7);
  const amount = Math.max(1, Math.min(5000000, Math.round(Number(payload.amount) || 0)));
  const status = payload.initialStatus === 'draft' ? 'draft' : 'submitted';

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
    status,
    recordedByUid: payload.recordedByUid,
    recordedByName: clampStr(payload.recordedByName, 80) || 'Committee Staff',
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
    committeeUids: payload.committeeUids.slice(0, 10),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const audit = buildAuditLogRecord({
    eventType: 'expense_submitted',
    actorUid: payload.recordedByUid,
    actorName: payload.recordedByName,
    actorRole: payload.recordedByRole || 'committee',
    targetType: 'expense',
    targetId: expenseId,
    summary: `Created expense (${status}): "${payload.title}" Rs.${amount} (${payload.paymentMode})`,
    committeeUids: payload.committeeUids,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, 'expenses', expenseId), docData);
  batch.set(doc(db, 'auditLogs', audit.logId), audit.data);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `expenses/${expenseId}`);
  }

  return expenseId;
}

export async function submitDraftExpense(expense: SocietyExpense): Promise<void> {
  assertOnlineForFinancialWrite('expense submission');
  try {
    await updateDoc(doc(db, 'expenses', expense.expenseId), {
      status: 'submitted',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `expenses/${expense.expenseId}`);
  }
}

export async function reviewSocietyExpense(
  expense: SocietyExpense,
  decision: 'approved' | 'rejected',
  reason: string,
  actor: { uid: string; name: string; role: StaffRole | null }
): Promise<void> {
  assertOnlineForFinancialWrite('expense review');
  const check = canActorApproveTransaction({
    actorUid: actor.uid,
    actorRole: actor.role,
    creatorUid: expense.recordedByUid,
  });
  if (!check.allowed) {
    throw new Error(check.reason || 'Maker != Checker violation.');
  }

  if (decision === 'rejected' && clampStr(reason, 300).length < 3) {
    throw new Error('Please enter a reason when rejecting an expense.');
  }

  const audit = buildAuditLogRecord({
    eventType: decision === 'approved' ? 'expense_approved' : 'expense_rejected',
    actorUid: actor.uid,
    actorName: actor.name,
    actorRole: actor.role || 'committee',
    targetType: 'expense',
    targetId: expense.expenseId,
    summary: `${decision === 'approved' ? 'Approved' : 'Rejected'} expense "${expense.title}" Rs.${expense.amount}${
      decision === 'rejected' ? `: ${reason}` : ''
    }`,
    committeeUids: expense.committeeUids,
  });

  const batch = writeBatch(db);
  batch.update(doc(db, 'expenses', expense.expenseId), {
    status: decision,
    approvedByUid: actor.uid,
    approvedByName: clampStr(actor.name, 80) || 'Approver',
    approvedAtIso: new Date().toISOString(),
    rejectionReason: decision === 'rejected' ? clampStr(reason, 300) : '',
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'auditLogs', audit.logId), audit.data);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `expenses/${expense.expenseId}`);
  }
}

export async function markSocietyExpensePaid(params: {
  expense: SocietyExpense;
  voucherRef: string;
  actor: { uid: string; name: string; role: StaffRole | null };
  allFlats: Flat[];
  allBills: MaintenanceBill[];
  allExpenses: SocietyExpense[];
  allPayments: SocietyPayment[];
  allJournals: JournalEntry[];
  config: BuildingConfig | null;
  currentMonth: string;
}): Promise<string> {
  assertOnlineForFinancialWrite('expense disbursement');
  if (getEffectiveExpenseStatus(params.expense) !== 'approved') {
    throw new Error('Only an approved expense can be marked as paid.');
  }

  const lines = buildExpensePaidJournalLines({
    ...params.expense,
    voucherRef: clampStr(params.voucherRef || params.expense.voucherRef, 80),
  });
  const jCheck = validateBalancedJournal(lines);
  if (!jCheck.valid) {
    throw new Error(jCheck.error || 'Unbalanced expense journal.');
  }

  const nowIso = new Date().toISOString();
  const todayStr = nowIso.slice(0, 10);
  const journalEntryId = `je_exp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;

  const audit = buildAuditLogRecord({
    eventType: 'expense_paid',
    actorUid: params.actor.uid,
    actorName: params.actor.name,
    actorRole: params.actor.role || 'committee',
    targetType: 'expense',
    targetId: params.expense.expenseId,
    summary: `Paid approved expense "${params.expense.title}" Rs.${params.expense.amount} via ${params.expense.paymentMode}`,
    committeeUids: params.expense.committeeUids,
  });

  const batch = writeBatch(db);
  batch.update(doc(db, 'expenses', params.expense.expenseId), {
    status: 'paid',
    paidByUid: params.actor.uid,
    paidByName: clampStr(params.actor.name, 80) || 'Committee Staff',
    paidAtIso: nowIso,
    voucherRef: clampStr(params.voucherRef || params.expense.voucherRef, 80),
    journalEntryId,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'journalEntries', journalEntryId), {
    entryId: journalEntryId,
    entryDate: todayStr,
    billingMonth: params.expense.billingMonth,
    entryType: 'expense_paid',
    referenceType: 'expense',
    referenceId: params.expense.expenseId,
    description: clampStr(`Paid expense: ${params.expense.title} (${params.expense.vendorName})`, 240),
    lines,
    totalDebit: jCheck.totalDebit,
    totalCredit: jCheck.totalCredit,
    reversesEntryId: '',
    postedByUid: params.actor.uid,
    postedByName: clampStr(params.actor.name, 80) || 'Committee Staff',
    approvedByUid: params.expense.approvedByUid || '',
    committeeUids: params.expense.committeeUids.slice(0, 10),
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'auditLogs', audit.logId), audit.data);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `expenses/${params.expense.expenseId}`);
  }

  const nextExpenses = params.allExpenses.map((e) =>
    e.expenseId === params.expense.expenseId
      ? { ...e, status: 'paid' as const, journalEntryId }
      : e
  );
  await syncBuildingSummary(
    params.allFlats,
    params.allBills,
    nextExpenses,
    params.config,
    params.currentMonth,
    params.allPayments,
    params.allJournals
  );

  return journalEntryId;
}

export async function reverseSocietyExpense(params: {
  expense: SocietyExpense;
  reason: string;
  actor: { uid: string; name: string; role: StaffRole | null };
  allFlats: Flat[];
  allBills: MaintenanceBill[];
  allExpenses: SocietyExpense[];
  allPayments: SocietyPayment[];
  allJournals: JournalEntry[];
  config: BuildingConfig | null;
  currentMonth: string;
}): Promise<void> {
  assertOnlineForFinancialWrite('expense reversal');
  const cleanReason = clampStr(params.reason, 300);
  if (cleanReason.length < 3) {
    throw new Error('Please provide a reason (at least 3 characters) to reverse this paid expense.');
  }
  if (params.expense.paidByUid && params.expense.paidByUid === params.actor.uid) {
    throw new Error(
      'Maker != Checker Policy: Another independent approver must reverse an expense that you marked paid.'
    );
  }

  const lines = buildExpenseReversalJournalLines(params.expense, cleanReason);
  const jCheck = validateBalancedJournal(lines);
  if (!jCheck.valid) {
    throw new Error(jCheck.error || 'Unbalanced expense reversal journal.');
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const reversalJournalEntryId = `je_exprev_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;

  const audit = buildAuditLogRecord({
    eventType: 'expense_reversed',
    actorUid: params.actor.uid,
    actorName: params.actor.name,
    actorRole: params.actor.role || 'committee',
    targetType: 'expense',
    targetId: params.expense.expenseId,
    summary: `Reversed paid expense "${params.expense.title}" Rs.${params.expense.amount}: ${cleanReason}`,
    committeeUids: params.expense.committeeUids,
  });

  const batch = writeBatch(db);
  batch.update(doc(db, 'expenses', params.expense.expenseId), {
    status: 'reversed',
    reversalReason: cleanReason,
    reversalJournalEntryId,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'journalEntries', reversalJournalEntryId), {
    entryId: reversalJournalEntryId,
    entryDate: todayStr,
    billingMonth: todayStr.slice(0, 7),
    entryType: 'expense_reversal',
    referenceType: 'expense',
    referenceId: params.expense.expenseId,
    description: clampStr(`Reversed expense "${params.expense.title}": ${cleanReason}`, 240),
    lines,
    totalDebit: jCheck.totalDebit,
    totalCredit: jCheck.totalCredit,
    reversesEntryId: params.expense.journalEntryId || '',
    postedByUid: params.actor.uid,
    postedByName: clampStr(params.actor.name, 80) || 'Approver',
    approvedByUid: params.actor.uid,
    committeeUids: params.expense.committeeUids.slice(0, 10),
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'auditLogs', audit.logId), audit.data);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `expenses/${params.expense.expenseId}`);
  }

  const nextExpenses = params.allExpenses.map((e) =>
    e.expenseId === params.expense.expenseId
      ? { ...e, status: 'reversed' as const, reversalReason: cleanReason, reversalJournalEntryId }
      : e
  );
  await syncBuildingSummary(
    params.allFlats,
    params.allBills,
    nextExpenses,
    params.config,
    params.currentMonth,
    params.allPayments,
    params.allJournals
  );
}

// -----------------------------------------------------------------------------
// Notices & Complaints
// -----------------------------------------------------------------------------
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

// -----------------------------------------------------------------------------
// Multi-Resident Access Requests & Membership Management
// -----------------------------------------------------------------------------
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
      await setDoc(ref, {
        uid: user.uid,
        email: clampStr(user.email || '', 120),
        name: clampStr(payload.name, 80),
        requestedFlatId: payload.requestedFlatId,
        memberType: payload.memberType,
        phone: clampStr(payload.phone, 20),
        note: clampStr(payload.note, 240),
        status: 'pending',
        committeeUids: [],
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
  flatBills: MaintenanceBill[],
  targetFlat?: Flat | null,
  actor?: { uid: string; name: string; role: StaffRole | null }
): Promise<void> {
  const batch = writeBatch(db);
  const safeCommittee = committeeUids.slice(0, 10);

  // Preserve existing co-owners/tenants by appending to residentUids[] instead of overwriting!
  const nextResidentUids = Array.from(
    new Set(
      [
        ...(targetFlat?.residentUids || []),
        ...(targetFlat?.residentUid ? [targetFlat.residentUid] : []),
        req.uid,
      ].filter(Boolean)
    )
  ).slice(0, 6);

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
    residentUid: targetFlat?.residentUid || req.uid,
    residentUids: nextResidentUids,
    updatedAt: serverTimestamp(),
  });

  flatBills.forEach((b) => {
    const billResidents = Array.from(
      new Set([...(b.residentUids || []), ...(b.residentUid ? [b.residentUid] : []), req.uid].filter(Boolean))
    ).slice(0, 6);
    batch.update(doc(db, 'maintenanceBills', b.billId), {
      residentUid: b.residentUid || req.uid,
      residentUids: billResidents,
      updatedAt: serverTimestamp(),
    });
  });

  if (actor) {
    const audit = buildAuditLogRecord({
      eventType: 'member_approved',
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role || 'committee',
      targetType: 'member',
      targetId: req.uid,
      summary: `Approved ${req.name} (${req.memberType}) for Flat ${req.requestedFlatId}`,
      committeeUids: safeCommittee,
    });
    batch.set(doc(db, 'auditLogs', audit.logId), audit.data);
  }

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
  flatBills: MaintenanceBill[],
  targetFlat?: Flat | null,
  actor?: { uid: string; name: string; role: StaffRole | null }
): Promise<void> {
  const remainingResidentUids = Array.from(
    new Set(
      [...(targetFlat?.residentUids || []), ...(targetFlat?.residentUid ? [targetFlat.residentUid] : [])]
        .filter((uid) => uid && uid !== member.uid)
    )
  ).slice(0, 6);

  const nextPrimaryUid = remainingResidentUids[0] || '';

  const batch = writeBatch(db);
  batch.update(doc(db, 'members', member.uid), {
    status: 'revoked',
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'flats', member.flatId), {
    residentUid: nextPrimaryUid,
    residentUids: remainingResidentUids,
    updatedAt: serverTimestamp(),
  });
  flatBills.forEach((b) => {
    const nextBillResidents = Array.from(
      new Set(
        [...(b.residentUids || []), ...(b.residentUid ? [b.residentUid] : [])].filter(
          (uid) => uid && uid !== member.uid
        )
      )
    ).slice(0, 6);
    batch.update(doc(db, 'maintenanceBills', b.billId), {
      residentUid: nextBillResidents[0] || '',
      residentUids: nextBillResidents,
      updatedAt: serverTimestamp(),
    });
  });

  if (actor) {
    const audit = buildAuditLogRecord({
      eventType: 'member_revoked',
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role || 'committee',
      targetType: 'member',
      targetId: member.uid,
      summary: `Revoked access for ${member.name} (Flat ${member.flatId})`,
      committeeUids: member.committeeUids,
    });
    batch.set(doc(db, 'auditLogs', audit.logId), audit.data);
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `members/${member.uid}`);
  }
}

// -----------------------------------------------------------------------------
// Split Public & Private Building Settings (Role-Scoped + Opening Balance Lock)
// -----------------------------------------------------------------------------
export async function updateBuildingSettings(
  config: Omit<BuildingConfig, 'updatedAt'>,
  allFlats: Flat[],
  allBills: MaintenanceBill[],
  allExpenses: SocietyExpense[],
  currentMonth: string,
  actor?: { uid: string; name: string; role: StaffRole | null },
  payments: SocietyPayment[] = [],
  journalEntries: JournalEntry[] = [],
  options?: { lockOpeningBalances?: boolean }
): Promise<void> {
  assertOnlineForFinancialWrite('society configuration update');

  const allowGov = !actor || canApproveGovernanceRole(actor.role);
  const allowFin = !actor || canApproveFinanceRole(actor.role);
  if (!allowGov && !allowFin) {
    throw new Error('Only Secretary, Treasurer, or App Owner can update society settings.');
  }

  const safeCommittee = config.committeeUids.slice(0, 10);
  const publicPayload: Omit<BuildingPublicConfig, 'updatedAt'> = {
    buildingName: clampStr(config.buildingName, 80) || DEFAULT_SOCIETY_NAME,
    address: clampStr(config.address, 200) || DEFAULT_SOCIETY_ADDRESS,
    registrationNo: clampStr(config.registrationNo, 60),
    totalFlats: 56,
    upiId: clampStr(config.upiId, 100),
    upiPayeeName: clampStr(config.upiPayeeName || config.buildingName, 80) || DEFAULT_SOCIETY_NAME,
    publicPaymentInstructions: clampStr(config.publicPaymentInstructions || '', 400),
    allowBankTransferDisplay: Boolean(config.allowBankTransferDisplay),
  };

  let existingPrivate: BuildingPrivateConfig | null = null;
  if (allowFin) {
    try {
      const privSnap = await getDoc(doc(db, 'building', 'privateConfig'));
      if (privSnap.exists()) {
        existingPrivate = privSnap.data() as BuildingPrivateConfig;
      }
    } catch {
      existingPrivate = null;
    }
  }

  const alreadyLockedAt = existingPrivate?.openingBalanceLockedAt || config.openingBalanceLockedAt || '';
  const alreadyLockedBy =
    existingPrivate?.openingBalanceLockedByUid || config.openingBalanceLockedByUid || '';

  const requestedOpeningBank = Math.max(
    -100000000,
    Math.min(500000000, Number(config.openingBankBalance) || 0)
  );
  const requestedOpeningCash = Math.max(
    -10000000,
    Math.min(50000000, Number(config.openingCashBalance) || 0)
  );

  // Respect immutable opening balance lock once established
  const effectiveOpeningBank = alreadyLockedAt
    ? existingPrivate?.openingBankBalance ?? requestedOpeningBank
    : requestedOpeningBank;
  const effectiveOpeningCash = alreadyLockedAt
    ? existingPrivate?.openingCashBalance ?? requestedOpeningCash
    : requestedOpeningCash;

  const hasOpeningJournal = journalEntries.some((j) => j.entryType === 'opening_balance');
  const shouldPostOpeningJournal =
    allowFin &&
    !alreadyLockedAt &&
    !hasOpeningJournal &&
    Boolean(actor) &&
    (effectiveOpeningBank > 0 || effectiveOpeningCash > 0);

  const shouldLockNow =
    !alreadyLockedAt && (Boolean(options?.lockOpeningBalances) || shouldPostOpeningJournal);
  const finalLockedAt = alreadyLockedAt || (shouldLockNow ? new Date().toISOString() : '');
  const finalLockedBy = alreadyLockedBy || (shouldLockNow ? actor?.uid || '' : '');

  const privatePayload: Omit<BuildingPrivateConfig, 'updatedAt'> = {
    bankName: clampStr(config.bankName, 100),
    accountNumber: clampStr(config.accountNumber, 40),
    ifscCode: clampStr(config.ifscCode.toUpperCase(), 20),
    secretaryName: clampStr(config.secretaryName, 80),
    treasurerName: clampStr(config.treasurerName || '', 80),
    defaultMaintenanceAmount: Math.max(0, Math.min(100000, Number(config.defaultMaintenanceAmount) || 0)),
    sinkingFundAmount: Math.max(0, Math.min(50000, Number(config.sinkingFundAmount) || 0)),
    repairFundAmount: Math.max(0, Math.min(50000, Number(config.repairFundAmount) || 0)),
    applyNonOccupancyCharge: Boolean(config.applyNonOccupancyCharge),
    nonOccupancyPercent: Math.max(0, Math.min(10, Number(config.nonOccupancyPercent) || 0)),
    openingBankBalance: effectiveOpeningBank,
    openingCashBalance: effectiveOpeningCash,
    openingBalanceLockedAt: finalLockedAt,
    openingBalanceLockedByUid: finalLockedBy,
    initialized: config.initialized,
    committeeUids: safeCommittee,
  };

  const legacyCompatConfig: Omit<BuildingConfig, 'updatedAt'> = {
    buildingName: publicPayload.buildingName,
    address: publicPayload.address,
    registrationNo: publicPayload.registrationNo,
    totalFlats: 56,
    defaultMaintenanceAmount: privatePayload.defaultMaintenanceAmount,
    sinkingFundAmount: privatePayload.sinkingFundAmount,
    applyNonOccupancyCharge: privatePayload.applyNonOccupancyCharge,
    nonOccupancyPercent: privatePayload.nonOccupancyPercent,
    openingBankBalance: privatePayload.openingBankBalance,
    openingCashBalance: privatePayload.openingCashBalance,
    upiId: publicPayload.upiId,
    bankName: privatePayload.bankName,
    accountNumber: privatePayload.accountNumber,
    ifscCode: privatePayload.ifscCode,
    secretaryName: privatePayload.secretaryName,
    initialized: privatePayload.initialized,
    committeeUids: safeCommittee,
  };

  try {
    const batch = writeBatch(db);
    if (allowGov) {
      batch.set(doc(db, 'building', 'publicConfig'), {
        ...publicPayload,
        updatedAt: serverTimestamp(),
      });
    }
    if (allowFin) {
      batch.set(doc(db, 'building', 'privateConfig'), {
        ...privatePayload,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'building', 'config'), {
        ...legacyCompatConfig,
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'building', 'routing'), {
      committeeUids: safeCommittee,
      updatedAt: serverTimestamp(),
    });

    if (shouldPostOpeningJournal && actor) {
      const openingLines = buildOpeningBalanceJournalLines(
        Math.max(0, privatePayload.openingBankBalance),
        Math.max(0, privatePayload.openingCashBalance)
      );
      const jCheck = validateBalancedJournal(openingLines);
      if (jCheck.valid) {
        const entryId = `je_open_${Date.now()}`;
        const todayStr = new Date().toISOString().slice(0, 10);
        batch.set(doc(db, 'journalEntries', entryId), {
          entryId,
          entryDate: todayStr,
          billingMonth: todayStr.slice(0, 7),
          entryType: 'opening_balance',
          referenceType: 'config',
          referenceId: 'privateConfig',
          description: 'Controlled Opening Fund Balance Journal (Locked)',
          lines: openingLines,
          totalDebit: jCheck.totalDebit,
          totalCredit: jCheck.totalCredit,
          reversesEntryId: '',
          postedByUid: actor.uid,
          postedByName: clampStr(actor.name, 80) || 'Committee',
          approvedByUid: actor.uid,
          committeeUids: safeCommittee,
          createdAt: serverTimestamp(),
        });
      }
    }

    if (actor) {
      const scopeLabel =
        allowGov && allowFin
          ? 'publicConfig+privateConfig'
          : allowGov
          ? 'publicConfig'
          : 'privateConfig';
      const audit = buildAuditLogRecord({
        eventType: 'config_updated',
        actorUid: actor.uid,
        actorName: actor.name,
        actorRole: actor.role || 'committee',
        targetType: 'buildingConfig',
        targetId: scopeLabel,
        summary: `Updated ${scopeLabel} (UPI: ${publicPayload.upiId || 'none'}, Maint: Rs.${privatePayload.defaultMaintenanceAmount}${
          shouldLockNow ? ', opening balances locked' : ''
        })`,
        committeeUids: safeCommittee,
      });
      batch.set(doc(db, 'auditLogs', audit.logId), audit.data);
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      allowGov ? 'building/publicConfig' : 'building/privateConfig'
    );
  }

  if (allFlats.length > 0) {
    await syncBuildingSummary(
      allFlats,
      allBills,
      allExpenses,
      { ...legacyCompatConfig, ...publicPayload, ...privatePayload } as BuildingConfig,
      currentMonth,
      payments,
      journalEntries
    );
  }
}

// -----------------------------------------------------------------------------
// Committee Role Governance (Immediate Revocation + Full Collection Sync + Audit)
// -----------------------------------------------------------------------------
const ROLE_DESIGNATION: Record<CommitteeRole, string> = {
  secretary: 'Secretary',
  treasurer: 'Treasurer',
  accountant: 'Accountant',
};

export interface CommitteeSyncPayload {
  flats: Flat[];
  bills: MaintenanceBill[];
  expenses: SocietyExpense[];
  notices: Notice[];
  complaints: Complaint[];
  members: BuildingMember[];
  accessRequests: AccessRequest[];
  changeRequests: ChangeRequest[];
  archives: ArchiveRecord[];
  payments?: SocietyPayment[];
  receipts?: PaymentReceipt[];
  journalEntries?: JournalEntry[];
  chargeSchedules?: ChargeSchedule[];
  auditLogs?: AuditLogEntry[];
}

async function syncCommitteeUidsAcrossCollections(
  nextCommitteeUids: string[],
  collectionsData: CommitteeSyncPayload
): Promise<void> {
  const safeUids = Array.from(new Set(nextCommitteeUids.filter(Boolean))).slice(0, 10);

  // Sync top-level config docs safely (update if present)
  try {
    const topBatch = writeBatch(db);
    const privSnap = await getDoc(doc(db, 'building', 'privateConfig'));
    if (privSnap.exists()) {
      topBatch.update(doc(db, 'building', 'privateConfig'), {
        committeeUids: safeUids,
        updatedAt: serverTimestamp(),
      });
    }
    const legSnap = await getDoc(doc(db, 'building', 'config'));
    if (legSnap.exists()) {
      topBatch.update(doc(db, 'building', 'config'), {
        committeeUids: safeUids,
        updatedAt: serverTimestamp(),
      });
    }
    topBatch.set(doc(db, 'building', 'routing'), {
      committeeUids: safeUids,
      updatedAt: serverTimestamp(),
    });
    await topBatch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'building/privateConfig');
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
    ...(collectionsData.payments || []).map((p) => ({ ref: doc(db, 'payments', p.paymentId), hasUpdatedAt: true })),
    ...(collectionsData.receipts || []).map((r) => ({ ref: doc(db, 'receipts', r.receiptId), hasUpdatedAt: false })),
    ...(collectionsData.journalEntries || []).map((j) => ({ ref: doc(db, 'journalEntries', j.entryId), hasUpdatedAt: false })),
    ...(collectionsData.chargeSchedules || []).map((s) => ({ ref: doc(db, 'chargeSchedules', s.scheduleId), hasUpdatedAt: true })),
    ...(collectionsData.auditLogs || []).map((l) => ({ ref: doc(db, 'auditLogs', l.logId), hasUpdatedAt: false })),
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
  collectionsData: CommitteeSyncPayload,
  ownerName = 'App Owner'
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

  const nextUids = Array.from(new Set([ownerUid, ...existingAdmins.map((a) => a.uid), target.uid])).slice(0, 10);
  await syncCommitteeUidsAcrossCollections(nextUids, collectionsData);

  await writeAuditLog({
    eventType: 'role_assigned',
    actorUid: ownerUid,
    actorName: ownerName,
    actorRole: 'owner',
    targetType: 'admin',
    targetId: target.uid,
    summary: `Assigned role "${designation}" to ${target.name} (${target.email})`,
    committeeUids: nextUids,
  });
}

export async function revokeCommitteeRole(
  targetUid: string,
  ownerUid: string,
  existingAdmins: AdminRecord[],
  collectionsData: CommitteeSyncPayload,
  ownerName = 'App Owner'
): Promise<void> {
  const removed = existingAdmins.find((a) => a.uid === targetUid);
  try {
    await deleteDoc(doc(db, 'admins', targetUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `admins/${targetUid}`);
  }

  const nextUids = Array.from(
    new Set([ownerUid, ...existingAdmins.filter((a) => a.uid !== targetUid).map((a) => a.uid)])
  ).slice(0, 10);
  await syncCommitteeUidsAcrossCollections(nextUids, collectionsData);

  await writeAuditLog({
    eventType: 'role_revoked',
    actorUid: ownerUid,
    actorName: ownerName,
    actorRole: 'owner',
    targetType: 'admin',
    targetId: targetUid,
    summary: `Revoked committee role (${removed?.designation || 'Staff'}) from ${removed?.name || targetUid}`,
    committeeUids: nextUids,
  });
}

// -----------------------------------------------------------------------------
// Non-Destructive Fiscal Period Snapshot & Sanitized Exports
// -----------------------------------------------------------------------------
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
  payments?: SocietyPayment[];
  receipts?: PaymentReceipt[];
  expenses: SocietyExpense[];
  journalEntries?: JournalEntry[];
  chargeSchedules?: ChargeSchedule[];
  auditLogs?: AuditLogEntry[];
  notices: Notice[];
  complaints: Complaint[];
  members: BuildingMember[];
  accessRequests: AccessRequest[];
  changeRequests: ChangeRequest[];
  archives: ArchiveRecord[];
  admins: AdminRecord[];
}): Promise<void> {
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
    schemaVersion: 3,
    exportType: 'client_side_json_export_unencrypted',
    warning:
      'Contains private resident contact details and society bank configuration. Store securely in encrypted offline storage. This client JSON export is NOT a replacement for scheduled server-side Cloud Firestore exports.',
    exportedAt: new Date().toISOString(),
    society: params.config?.buildingName || DEFAULT_SOCIETY_NAME,
    counts: {
      flats: params.flats.length,
      bills: params.bills.length,
      payments: (params.payments || []).length,
      receipts: (params.receipts || []).length,
      expenses: params.expenses.length,
      journalEntries: (params.journalEntries || []).length,
      chargeSchedules: (params.chargeSchedules || []).length,
      auditLogs: (params.auditLogs || []).length,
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
    payments: params.payments || [],
    receipts: params.receipts || [],
    expenses: params.expenses,
    journalEntries: params.journalEntries || [],
    chargeSchedules: params.chargeSchedules || [],
    auditLogs: params.auditLogs || [],
    notices: params.notices,
    complaints: params.complaints,
    members: params.members,
    accessRequests: params.accessRequests,
    changeRequests: params.changeRequests,
    archives: params.archives,
    committeeRoles: params.admins,
  };

  const dateTag = new Date().toISOString().slice(0, 10);
  triggerJsonDownload(`sai-mansarovar-society-export-${dateTag}.json`, backupBundle);
}

/**
 * Non-Destructive Fiscal Period Snapshot:
 * - Downloads offline JSON + CSV audit files.
 * - Writes an immutable summary snapshot in /archives/{archiveId} with `purged: false`.
 * - NEVER deletes bills or expenses and NEVER mutates opening balances!
 */
export async function archiveOlderSocietyRecords(params: {
  cutoffMonth: string;
  label: string;
  actorUid: string;
  actorName: string;
  actorRole?: string;
  committeeUids: string[];
  allBills: MaintenanceBill[];
  allExpenses: SocietyExpense[];
}): Promise<{ billsArchived: number; expensesArchived: number }> {
  assertOnlineForFinancialWrite('period snapshot archive');
  const preview = computeArchivePreview(params.allBills, params.allExpenses, params.cutoffMonth);
  const billsArchived = preview.eligibleBills.length;
  const expensesArchived = preview.eligibleExpenses.length;

  if (billsArchived === 0 && expensesArchived === 0) {
    return { billsArchived: 0, expensesArchived: 0 };
  }

  const archiveId = `arch_${params.cutoffMonth.replace('-', '')}_${Date.now()}`;
  const archiveBundle = {
    archiveId,
    label: params.label,
    cutoffMonth: params.cutoffMonth,
    archivedAt: new Date().toISOString(),
    archivedBy: params.actorName,
    purgedFromLiveDb: false,
    nonDestructiveAuditGuarantee:
      'Original bills, expenses, payments, receipts, and general ledger entries are preserved intact in Firestore.',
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
    paidExpenses: preview.eligibleExpenses,
  };

  triggerJsonDownload(`sai-mansarovar-snapshot-before-${params.cutoffMonth}.json`, archiveBundle);
  if (billsArchived > 0) {
    exportBillsCsv(preview.eligibleBills, `snapshot-before-${params.cutoffMonth}`);
  }
  if (expensesArchived > 0) {
    exportExpensesCsv(preview.eligibleExpenses, `snapshot-before-${params.cutoffMonth}`);
  }

  const audit = buildAuditLogRecord({
    eventType: 'archive_snapshot_created',
    actorUid: params.actorUid,
    actorName: params.actorName,
    actorRole: params.actorRole || 'committee',
    targetType: 'archive',
    targetId: archiveId,
    summary: `Created non-destructive period snapshot before ${params.cutoffMonth} (${billsArchived} bills, ${expensesArchived} expenses preserved)`,
    committeeUids: params.committeeUids,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, 'archives', archiveId), {
    archiveId,
    label: clampStr(params.label, 100) || `Snapshot before ${params.cutoffMonth}`,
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
    purged: false,
    archivedByUid: params.actorUid,
    archivedByName: clampStr(params.actorName, 80) || 'Committee Admin',
    committeeUids: params.committeeUids.slice(0, 10),
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'auditLogs', audit.logId), audit.data);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `archives/${archiveId}`);
  }

  return { billsArchived, expensesArchived };
}

function triggerCsvDownload(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const safeHeaders = headers.map((h) => sanitizeCsvCell(h));
  const safeRows = rows.map((row) => row.map((cell) => sanitizeCsvCell(cell)).join(','));
  const csv = [safeHeaders.join(','), ...safeRows].join('\n');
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
    'Other Charges (INR)',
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
    b.ownerName,
    b.occupancyStatus,
    b.baseAmount,
    b.sinkingFund,
    b.nonOccupancyCharge || 0,
    b.lateFee,
    b.otherCharges || 0,
    b.totalAmount,
    b.amountPaid,
    Math.max(0, b.totalAmount - b.amountPaid),
    b.status,
    b.paymentMode,
    b.paymentRef,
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
    a.ownerName,
    a.occupancyStatus,
    a.unpaidMonthsCount,
    a.oldestUnpaidMonth,
    a.totalArrears,
    a.unpaidBills
      .map((b) => `${b.billingMonth}: Rs.${Math.max(0, b.totalAmount - b.amountPaid)}`)
      .join('; '),
  ]);

  triggerCsvDownload(`sai-mansarovar-defaulters-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
}

export function exportExpensesCsv(expenses: SocietyExpense[], label: string): void {
  const headers = [
    'Date',
    'Status',
    'Category',
    'Description',
    'Vendor / Payee',
    'Payment Mode',
    'Voucher / Ref',
    'Amount (INR)',
    'Recorded By',
    'Approved By',
    'Notes',
  ];

  const rows = expenses.map((e) => [
    e.date,
    getEffectiveExpenseStatus(e),
    e.category,
    e.title,
    e.vendorName,
    e.paymentMode,
    e.voucherRef,
    e.amount,
    e.recordedByName,
    e.approvedByName || '',
    e.notes,
  ]);

  triggerCsvDownload(`sai-mansarovar-expenses-${label}.csv`, headers, rows);
}
