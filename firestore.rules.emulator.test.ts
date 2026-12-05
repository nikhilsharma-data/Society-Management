import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

/**
 * Live Firebase Emulator Security Rules Execution Suite (P1.1)
 *
 * Run with Java 21+ installed via:
 *   npm run test:rules:emulator
 *   (executes: firebase emulators:exec --only firestore "vitest run firestore.rules.emulator.test.ts")
 */
const EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST;
const describeEmulator = EMULATOR_HOST ? describe : describe.skip;

describeEmulator('Firestore Security Rules — Live Emulator Verification', () => {
  let testEnv: RulesTestEnvironment;
  const PROJECT_ID = 'demo-sai-mansarovar-chs';

  const OWNER_UID = 'owner_uid';
  const SECRETARY_UID = 'secretary_uid';
  const TREASURER_UID = 'treasurer_uid';
  const TREASURER_2_UID = 'treasurer_2_uid';
  const ACCOUNTANT_UID = 'accountant_uid';
  const REVOKED_STAFF_UID = 'revoked_staff_uid';
  const RESIDENT_101_UID = 'resident_101_uid';
  const RESIDENT_102_UID = 'resident_102_uid';
  const REVOKED_RESIDENT_UID = 'revoked_res_uid';
  const STRANGER_UID = 'stranger_uid';

  const COMMITTEE_UIDS_WITH_STALE = [
    OWNER_UID,
    SECRETARY_UID,
    TREASURER_UID,
    TREASURER_2_UID,
    ACCOUNTANT_UID,
    REVOKED_STAFF_UID,
  ];

  beforeAll(async () => {
    const [host, portStr] = (EMULATOR_HOST || '127.0.0.1:8080').split(':');
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        host,
        port: Number(portStr) || 8080,
        rules: readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8'),
      },
    });
  });

  afterAll(async () => {
    if (testEnv) {
      await testEnv.cleanup();
    }
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const now = serverTimestamp();

      // Active committee staff in /admins/{uid} (REVOKED_STAFF_UID deliberately absent!)
      await setDoc(doc(db, 'admins', SECRETARY_UID), {
        uid: SECRETARY_UID,
        email: 'secretary@example.com',
        name: 'Hon. Secretary',
        role: 'secretary',
        designation: 'Secretary',
        createdAt: now,
      });
      await setDoc(doc(db, 'admins', TREASURER_UID), {
        uid: TREASURER_UID,
        email: 'treasurer@example.com',
        name: 'Hon. Treasurer',
        role: 'treasurer',
        designation: 'Treasurer',
        createdAt: now,
      });
      await setDoc(doc(db, 'admins', TREASURER_2_UID), {
        uid: TREASURER_2_UID,
        email: 'treasurer2@example.com',
        name: 'Joint Treasurer',
        role: 'treasurer',
        designation: 'Joint Treasurer',
        createdAt: now,
      });
      await setDoc(doc(db, 'admins', ACCOUNTANT_UID), {
        uid: ACCOUNTANT_UID,
        email: 'accountant@example.com',
        name: 'Society Accountant',
        role: 'accountant',
        designation: 'Accountant',
        createdAt: now,
      });

      // Approved & Revoked members
      await setDoc(doc(db, 'members', RESIDENT_101_UID), {
        uid: RESIDENT_101_UID,
        email: 'res101@example.com',
        name: 'Flat 101 Owner',
        flatId: 'A1-101',
        memberType: 'owner',
        status: 'approved',
        committeeUids: COMMITTEE_UIDS_WITH_STALE,
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(db, 'members', RESIDENT_102_UID), {
        uid: RESIDENT_102_UID,
        email: 'res102@example.com',
        name: 'Flat 102 Owner',
        flatId: 'A1-102',
        memberType: 'owner',
        status: 'approved',
        committeeUids: COMMITTEE_UIDS_WITH_STALE,
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(db, 'members', REVOKED_RESIDENT_UID), {
        uid: REVOKED_RESIDENT_UID,
        email: 'revoked@example.com',
        name: 'Former Tenant',
        flatId: 'A1-101',
        memberType: 'tenant',
        status: 'revoked',
        committeeUids: COMMITTEE_UIDS_WITH_STALE,
        createdAt: now,
        updatedAt: now,
      });

      // Public/Private config & routing
      await setDoc(doc(db, 'building', 'publicConfig'), {
        buildingName: 'Sai Mansarovar Co-operative Housing Society',
        address: 'Mansarovar, Bhiwandi',
        registrationNo: 'DEMO-REG-0000',
        totalFlats: 56,
        upiId: 'demo.society@upi',
        upiPayeeName: 'Sai Mansarovar CHS',
        publicPaymentInstructions: 'Pay via UPI',
        allowBankTransferDisplay: false,
        updatedAt: now,
      });
      await setDoc(doc(db, 'building', 'privateConfig'), {
        bankName: 'Demo Bank',
        accountNumber: '000000000000',
        ifscCode: 'DEMO0000000',
        secretaryName: 'Secretary',
        treasurerName: 'Treasurer',
        defaultMaintenanceAmount: 2200,
        sinkingFundAmount: 500,
        repairFundAmount: 0,
        applyNonOccupancyCharge: false,
        nonOccupancyPercent: 10,
        openingBankBalance: 100000,
        openingCashBalance: 10000,
        initialized: true,
        committeeUids: COMMITTEE_UIDS_WITH_STALE,
        updatedAt: now,
      });
      await setDoc(doc(db, 'building', 'routing'), {
        committeeUids: COMMITTEE_UIDS_WITH_STALE,
        updatedAt: now,
      });

      // Flat A1-101 + ownershipHistory + tenancyHistory
      await setDoc(doc(db, 'flats', 'A1-101'), {
        flatNumber: 'A1-101',
        wing: 'A1',
        floor: 1,
        bhkType: '1 BHK',
        areaSqFt: 620,
        occupancyStatus: 'owner_occupied',
        ownerName: 'Flat 101 Owner',
        tenantName: '',
        parkingSlot: 'P-1',
        vehicleNumbers: [],
        monthlyMaintenance: 2700,
        residentUid: RESIDENT_101_UID,
        residentUids: [RESIDENT_101_UID, REVOKED_RESIDENT_UID],
        committeeUids: COMMITTEE_UIDS_WITH_STALE,
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(db, 'flats', 'A1-101', 'ownershipHistory', 'own_1'), {
        historyId: 'own_1',
        flatId: 'A1-101',
        ownerName: 'Prior Owner',
        jointOwnerNames: '',
        shareCertificateNo: 'SC-001',
        effectiveFrom: '2020-01-01',
        effectiveTo: '2025-12-31',
        notes: 'Sold',
        recordedByUid: SECRETARY_UID,
        createdAt: now,
      });
      await setDoc(doc(db, 'flats', 'A1-101', 'tenancyHistory', 'ten_1'), {
        historyId: 'ten_1',
        flatId: 'A1-101',
        tenantName: 'Former Tenant',
        leaseStartDate: '2024-01-01',
        leaseEndDate: '2024-12-31',
        monthlyRent: 15000,
        policeVerificationStatus: 'verified',
        notes: 'Closed',
        recordedByUid: SECRETARY_UID,
        createdAt: now,
      });

      // Paid bill & pending payment
      await setDoc(doc(db, 'maintenanceBills', '2026-10_A1-101'), {
        billId: '2026-10_A1-101',
        flatId: 'A1-101',
        billingMonth: '2026-10',
        ownerName: 'Flat 101 Owner',
        occupancyStatus: 'owner_occupied',
        baseAmount: 2200,
        sinkingFund: 500,
        nonOccupancyCharge: 0,
        lateFee: 0,
        otherCharges: 0,
        totalAmount: 2700,
        amountPaid: 2700,
        status: 'paid',
        dueDate: '2026-10-10',
        paymentMode: 'UPI',
        paymentRef: 'UTR-PAID-001',
        receiptNo: 'SM/FY26-27/0001',
        paidDate: '2026-10-05',
        residentUid: RESIDENT_101_UID,
        residentUids: [RESIDENT_101_UID, REVOKED_RESIDENT_UID],
        committeeUids: COMMITTEE_UIDS_WITH_STALE,
        createdAt: now,
        updatedAt: now,
      });

      await setDoc(doc(db, 'payments', 'pay_pending_1'), {
        paymentId: 'pay_pending_1',
        flatId: 'A1-101',
        ownerName: 'Flat 101 Owner',
        amount: 2700,
        paymentMode: 'UPI',
        paymentRef: 'UTR-PEND-002',
        submittedDate: '2026-11-05',
        verificationStatus: 'submitted_unverified',
        allocations: [],
        unallocatedAmount: 2700,
        createdByUid: TREASURER_UID,
        createdByName: 'Hon. Treasurer',
        payerUid: RESIDENT_101_UID,
        verifiedByUid: '',
        verifiedByName: '',
        verifiedAtIso: '',
        rejectionOrBounceReason: '',
        receiptId: '',
        receiptNo: '',
        journalEntryId: '',
        reversalJournalEntryId: '',
        residentUids: [RESIDENT_101_UID, REVOKED_RESIDENT_UID],
        committeeUids: COMMITTEE_UIDS_WITH_STALE,
        createdAt: now,
        updatedAt: now,
      });
    });
  });

  const authed = (uid: string, email: string, emailVerified = true) =>
    testEnv.authenticatedContext(uid, { email, email_verified: emailVerified }).firestore();

  it('blocks strangers and residents from listing ownershipHistory, tenancyHistory, and reading /building/routing', async () => {
    const strangerDb = authed(STRANGER_UID, 'stranger@example.com');
    const res101Db = authed(RESIDENT_101_UID, 'res101@example.com');
    const secretaryDb = authed(SECRETARY_UID, 'secretary@example.com');

    await assertFails(getDocs(collection(strangerDb, 'flats', 'A1-101', 'ownershipHistory')));
    await assertFails(getDocs(collection(strangerDb, 'flats', 'A1-101', 'tenancyHistory')));
    await assertFails(getDocs(collection(res101Db, 'flats', 'A1-101', 'ownershipHistory')));
    await assertFails(getDoc(doc(strangerDb, 'building', 'routing')));

    await assertSucceeds(getDocs(collection(secretaryDb, 'flats', 'A1-101', 'ownershipHistory')));
    await assertSucceeds(getDoc(doc(secretaryDb, 'building', 'routing')));
  });

  it('immediately blocks revoked committee staff from BOTH get and list despite stale committeeUids[]', async () => {
    const revokedStaffDb = authed(REVOKED_STAFF_UID, 'former.staff@example.com');

    await assertFails(getDoc(doc(revokedStaffDb, 'flats', 'A1-101')));
    await assertFails(
      getDocs(query(collection(revokedStaffDb, 'flats'), where('committeeUids', 'array-contains', REVOKED_STAFF_UID)))
    );
    await assertFails(
      getDocs(query(collection(revokedStaffDb, 'payments'), where('committeeUids', 'array-contains', REVOKED_STAFF_UID)))
    );
    await assertFails(getDocs(collection(revokedStaffDb, 'accessRequests')));
  });

  it('immediately blocks revoked residents from BOTH get and list even if UID remains in historical residentUids[]', async () => {
    const revokedResDb = authed(REVOKED_RESIDENT_UID, 'revoked@example.com');
    const activeResDb = authed(RESIDENT_101_UID, 'res101@example.com');

    await assertFails(getDoc(doc(revokedResDb, 'payments', 'pay_pending_1')));
    await assertFails(
      getDocs(query(collection(revokedResDb, 'payments'), where('residentUids', 'array-contains', REVOKED_RESIDENT_UID)))
    );
    await assertFails(
      getDocs(query(collection(revokedResDb, 'maintenanceBills'), where('residentUids', 'array-contains', REVOKED_RESIDENT_UID)))
    );

    await assertSucceeds(
      getDocs(query(collection(activeResDb, 'payments'), where('residentUids', 'array-contains', RESIDENT_101_UID)))
    );
  });

  it('blocks Accountant from editing paid bills and blocks Treasurer from self-verifying own payment', async () => {
    const accountantDb = authed(ACCOUNTANT_UID, 'accountant@example.com');
    const treasurerDb = authed(TREASURER_UID, 'treasurer@example.com');

    await assertFails(
      updateDoc(doc(accountantDb, 'maintenanceBills', '2026-10_A1-101'), {
        amountPaid: 0,
        status: 'unpaid',
        updatedAt: serverTimestamp(),
      })
    );

    // Treasurer created pay_pending_1 -> cannot self-verify!
    await assertFails(
      updateDoc(doc(treasurerDb, 'payments', 'pay_pending_1'), {
        verificationStatus: 'verified_cleared',
        verifiedByUid: TREASURER_UID,
        verifiedByName: 'Hon. Treasurer',
        verifiedAtIso: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('enforces Secretary vs Treasurer separation and blocks standalone forged receipts without atomic verified payment batch', async () => {
    const secretaryDb = authed(SECRETARY_UID, 'secretary@example.com');
    const treasurerDb = authed(TREASURER_UID, 'treasurer@example.com');
    const treasurer2Db = authed(TREASURER_2_UID, 'treasurer2@example.com');

    // Secretary (Governance-only) cannot edit privateConfig or verify financial payments -> DENIED
    await assertFails(
      updateDoc(doc(secretaryDb, 'building', 'privateConfig'), {
        bankName: 'Tampered Bank',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(secretaryDb, 'payments', 'pay_pending_1'), {
        verificationStatus: 'verified_cleared',
        verifiedByUid: SECRETARY_UID,
        verifiedByName: 'Hon. Secretary',
        verifiedAtIso: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      })
    );

    // Treasurer (Finance-only) cannot edit publicConfig -> DENIED
    await assertFails(
      updateDoc(doc(treasurerDb, 'building', 'publicConfig'), {
        upiId: 'tampered@upi',
        updatedAt: serverTimestamp(),
      })
    );

    // Forged standalone receipt pointing to unverified payment -> DENIED
    await assertFails(
      setDoc(doc(treasurer2Db, 'receipts', 'rcpt_forged'), {
        receiptId: 'rcpt_forged',
        receiptNo: 'SM/FY26-27/9999',
        paymentId: 'pay_pending_1',
        flatId: 'A1-101',
        ownerName: 'Flat 101 Owner',
        amount: 2700,
        paymentMode: 'UPI',
        paymentRef: 'UTR-PEND-002',
        allocations: [],
        unallocatedAmount: 2700,
        status: 'valid',
        issuedByUid: TREASURER_2_UID,
        issuedByName: 'Joint Treasurer',
        issuedDate: '2026-11-05',
        cancelledReason: '',
        residentUids: [RESIDENT_101_UID],
        committeeUids: COMMITTEE_UIDS_WITH_STALE,
        createdAt: serverTimestamp(),
      })
    );

    // Legitimate atomic batch by independent Finance Approver (Joint Treasurer verifying Treasurer's payment) -> ALLOWED
    const batch = writeBatch(treasurer2Db);
    batch.update(doc(treasurer2Db, 'payments', 'pay_pending_1'), {
      verificationStatus: 'verified_cleared',
      verifiedByUid: TREASURER_2_UID,
      verifiedByName: 'Joint Treasurer',
      verifiedAtIso: new Date().toISOString(),
      receiptId: 'rcpt_real_1',
      receiptNo: 'SM/FY26-27/0001',
      journalEntryId: 'je_real_1',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(treasurer2Db, 'counters', 'receipts_FY26-27'), {
      counterId: 'receipts_FY26-27',
      fyTag: 'FY26-27',
      lastSeq: 1,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(treasurer2Db, 'receipts', 'rcpt_real_1'), {
      receiptId: 'rcpt_real_1',
      receiptNo: 'SM/FY26-27/0001',
      paymentId: 'pay_pending_1',
      flatId: 'A1-101',
      ownerName: 'Flat 101 Owner',
      amount: 2700,
      paymentMode: 'UPI',
      paymentRef: 'UTR-PEND-002',
      allocations: [],
      unallocatedAmount: 2700,
      status: 'valid',
      issuedByUid: TREASURER_2_UID,
      issuedByName: 'Joint Treasurer',
      issuedDate: '2026-11-05',
      cancelledReason: '',
      residentUids: [RESIDENT_101_UID],
      committeeUids: COMMITTEE_UIDS_WITH_STALE,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(treasurer2Db, 'journalEntries', 'je_real_1'), {
      entryId: 'je_real_1',
      entryDate: '2026-11-05',
      billingMonth: '2026-11',
      entryType: 'payment_verified',
      referenceType: 'payment',
      referenceId: 'pay_pending_1',
      description: 'Verified payment',
      lines: [
        { accountCode: '1010', accountName: 'Bank', debit: 2700, credit: 0 },
        { accountCode: '2010', accountName: 'Advance', debit: 0, credit: 2700 },
      ],
      totalDebit: 2700,
      totalCredit: 2700,
      reversesEntryId: '',
      postedByUid: TREASURER_2_UID,
      postedByName: 'Joint Treasurer',
      approvedByUid: TREASURER_2_UID,
      committeeUids: COMMITTEE_UIDS_WITH_STALE,
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(batch.commit());
  });
});
