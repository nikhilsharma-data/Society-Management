import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Security Rules Specification & Executable Static Audit Suite for
 * Sai Mansarovar Co-operative Housing Society (56 Flats: Wing A1-101..A1-704, Wing A2-101..A2-704).
 *
 * Verifies all 20 required security & governance controls against the live firestore.rules file.
 */

export type SecurityActor =
  | 'unauthenticated'
  | 'unverified_user'
  | 'unapproved_resident'
  | 'resident_A1_101'
  | 'resident_A1_102'
  | 'accountant'
  | 'secretary'
  | 'treasurer'
  | 'app_owner'
  | 'revoked_committee_member';

export interface AdversarialCase {
  id: number;
  name: string;
  actor: SecurityActor;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
  enforcedRule: string;
}

export const ADVERSARIAL_SECURITY_CASES: AdversarialCase[] = [
  {
    id: 1,
    name: 'Unauthenticated access to public config denied',
    actor: 'unauthenticated',
    operation: 'get',
    path: '/building/publicConfig',
    expected: 'PERMISSION_DENIED',
    enforcedRule: 'isCommitteeStaff() || isApprovedMember()',
  },
  {
    id: 2,
    name: 'Unverified email user denied access to building summary',
    actor: 'unverified_user',
    operation: 'get',
    path: '/building/summary',
    expected: 'PERMISSION_DENIED',
    enforcedRule: 'isVerifiedUser() requires email_verified == true',
  },
  {
    id: 3,
    name: 'Unapproved resident denied flat record read',
    actor: 'unapproved_resident',
    operation: 'get',
    path: '/flats/A1-101',
    expected: 'PERMISSION_DENIED',
    enforcedRule: 'isApprovedMember() requires /members/{uid}.status == approved',
  },
  {
    id: 4,
    name: 'Resident cannot read private bank account/IFSC config',
    actor: 'resident_A1_101',
    operation: 'get',
    path: '/building/privateConfig',
    expected: 'PERMISSION_DENIED',
    enforcedRule: 'match /building/privateConfig allow get: if isCommitteeStaff()',
  },
  {
    id: 5,
    name: 'Resident cannot read legacy building/config document',
    actor: 'resident_A1_101',
    operation: 'get',
    path: '/building/config',
    expected: 'PERMISSION_DENIED',
    enforcedRule: 'match /building/config allow get: if isCommitteeStaff()',
  },
  {
    id: 6,
    name: 'Resident cannot read neighbor flat record',
    actor: 'resident_A1_102',
    operation: 'get',
    path: '/flats/A1-101',
    expected: 'PERMISSION_DENIED',
    enforcedRule: 'isLinkedResidentOnDoc(existing())',
  },
  {
    id: 7,
    name: 'Resident cannot read neighbor flat private contacts/phone/rent',
    actor: 'resident_A1_102',
    operation: 'get',
    path: '/flats/A1-101/private/contacts',
    expected: 'PERMISSION_DENIED',
    enforcedRule: 'Master Gate checks parent flat residentUid / residentUids',
  },
  {
    id: 8,
    name: 'Resident cannot read ownership or tenancy history registers',
    actor: 'resident_A1_101',
    operation: 'get',
    path: '/flats/A1-101/ownershipHistory/own_1',
    expected: 'PERMISSION_DENIED',
    enforcedRule: 'ownershipHistory & tenancyHistory strictly isCommitteeStaff()',
  },
  {
    id: 9,
    name: 'Resident cannot manipulate own bill amount or mark paid',
    actor: 'resident_A1_101',
    operation: 'update',
    path: '/maintenanceBills/2026-12_A1-101',
    payload: { status: 'paid', amountPaid: 2700 },
    expected: 'PERMISSION_DENIED',
    enforcedRule: 'Resident update restricted strictly to paymentMode/paymentRef/status=pending_verification',
  },
  {
    id: 10,
    name: 'Resident cannot create pre-verified payment transaction',
    actor: 'resident_A1_101',
    operation: 'create',
    path: '/payments/pay_forged',
    payload: { paymentId: 'pay_forged', flatId: 'A1-101', verificationStatus: 'verified_cleared', amount: 2700 },
    expected: 'PERMISSION_DENIED',
    enforcedRule: 'incoming().verificationStatus in [submitted_unverified, pending_clearance]',
  },
  {
    id: 11,
    name: 'Accountant cannot approve resident access request or change request',
    actor: 'accountant',
    operation: 'update',
    path: '/changeRequests/cr_100',
    payload: { status: 'approved', reviewedByUid: 'accountant_uid' },
    expected: 'PERMISSION_DENIED',
    enforcedRule: 'canApprove() excludes accountant role',
  },
  {
    id: 12,
    name: 'Accountant cannot approve financial payment or expense',
    actor: 'accountant',
    operation: 'update',
    path: '/expenses/exp_100',
    payload: { status: 'approved', approvedByUid: 'accountant_uid' },
    expected: 'PERMISSION_DENIED',
    enforcedRule: 'canApprove() excludes accountant role',
  },
  {
    id: 13,
    name: 'Accountant cannot modify public/private building settings or delete notices',
    actor: 'accountant',
    operation: 'delete',
    path: '/notices/notice_1',
    expected: 'PERMISSION_DENIED',
    enforcedRule: 'canApproveGovernance() restricts notice delete to App Owner & Secretary',
  },
  {
    id: 14,
    name: 'Secretary cannot approve their own submitted expense (Maker != Checker)',
    actor: 'secretary',
    operation: 'update',
    path: '/expenses/exp_created_by_secretary',
    payload: { status: 'approved', approvedByUid: 'secretary_uid' },
    expected: 'PERMISSION_DENIED',
    enforcedRule: 'request.auth.uid != existing().recordedByUid',
  },
  {
    id: 15,
    name: 'Treasurer cannot verify their own payment submission (Maker != Checker)',
    actor: 'treasurer',
    operation: 'update',
    path: '/payments/pay_created_by_treasurer',
    payload: { verificationStatus: 'verified_cleared', verifiedByUid: 'treasurer_uid' },
    expected: 'PERMISSION_DENIED',
    enforcedRule: 'request.auth.uid != existing().createdByUid && request.auth.uid != existing().payerUid',
  },
  {
    id: 16,
    name: 'App Owner cannot approve their own expense or payment (zero invisible bypass)',
    actor: 'app_owner',
    operation: 'update',
    path: '/expenses/exp_created_by_owner',
    payload: { status: 'approved', approvedByUid: 'owner_uid' },
    expected: 'PERMISSION_DENIED',
    enforcedRule: 'request.auth.uid != existing().recordedByUid applies equally to App Owner',
  },
  {
    id: 17,
    name: 'Revoked committee member immediately denied get/write via live /admins/{uid} check',
    actor: 'revoked_committee_member',
    operation: 'get',
    path: '/building/privateConfig',
    expected: 'PERMISSION_DENIED',
    enforcedRule: 'isCommitteeStaff() live-checks exists(/admins/{uid})',
  },
  {
    id: 18,
    name: 'Unbalanced journal entry rejected by Firestore Security Rules',
    actor: 'treasurer',
    operation: 'create',
    path: '/journalEntries/je_unbalanced',
    payload: { totalDebit: 2700, totalCredit: 2000 },
    expected: 'PERMISSION_DENIED',
    enforcedRule: 'data.totalDebit > 0 && data.totalDebit == data.totalCredit',
  },
  {
    id: 19,
    name: 'Posted journal entry, receipt, payment, expense, and audit log cannot be deleted',
    actor: 'app_owner',
    operation: 'delete',
    path: '/journalEntries/je_pay_1',
    expected: 'PERMISSION_DENIED',
    enforcedRule: 'allow delete: if false across all financial and audit collections',
  },
  {
    id: 20,
    name: 'Destructive archive with purged=true rejected',
    actor: 'app_owner',
    operation: 'create',
    path: '/archives/arch_destructive',
    payload: { purged: true },
    expected: 'PERMISSION_DENIED',
    enforcedRule: 'incoming().purged == false',
  },
];

describe('Firestore Security Rules Hardening Verification (firestore.rules)', () => {
  const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');

  const getMatchBlock = (header: string): string => {
    const start = rules.indexOf(header);
    expect(start, `Missing block: ${header}`).toBeGreaterThan(-1);
    let depth = 0;
    let started = false;
    for (let i = start + header.length; i < rules.length; i++) {
      if (rules[i] === '{') {
        depth++;
        started = true;
      } else if (rules[i] === '}') {
        depth--;
        if (started && depth === 0) {
          return rules.slice(start, i + 1);
        }
      }
    }
    return rules.slice(start);
  };

  it('defines default-deny safety net, verified email gate, and live /admins/{uid} revocation check', () => {
    expect(rules).toContain('match /{document=**}');
    expect(rules).toContain('allow read, write: if false;');
    expect(rules).toContain('request.auth.token.email_verified == true');
    expect(rules).toContain('exists(/databases/$(database)/documents/admins/$(request.auth.uid))');
    expect(rules).toContain("data.role in ['secretary', 'treasurer']");
  });

  it('isolates privateConfig and legacy config strictly to committee staff (never readable by residents)', () => {
    const publicBlock = getMatchBlock('match /building/publicConfig');
    const privateBlock = getMatchBlock('match /building/privateConfig');
    const legacyBlock = getMatchBlock('match /building/config');

    expect(publicBlock).toContain('allow get: if isCommitteeStaff() || isApprovedMember();');
    expect(privateBlock).toContain('allow get: if isCommitteeStaff();');
    expect(privateBlock).not.toContain('isApprovedMember');
    expect(legacyBlock).toContain('allow get: if isCommitteeStaff();');
    expect(legacyBlock).not.toContain('isApprovedMember');
  });

  it('enforces multi-resident isolation on flats, private contacts, bills, payments, and receipts', () => {
    const flatsBlock = getMatchBlock('match /flats/{flatId}');
    const privateContactsBlock = getMatchBlock('match /private/{docId}');
    const ownershipBlock = getMatchBlock('match /ownershipHistory/{historyId}');
    const tenancyBlock = getMatchBlock('match /tenancyHistory/{historyId}');

    expect(flatsBlock).toContain('isLinkedResidentOnDoc(existing())');
    expect(privateContactsBlock).toContain('isLinkedResidentOnDoc(get(/databases/$(database)/documents/flats/$(flatId)).data)');
    expect(ownershipBlock).toContain('allow get: if isValidFlatId(flatId) && isValidId(historyId) && isCommitteeStaff();');
    expect(ownershipBlock).toContain('allow list: if isValidFlatId(flatId) && isCommitteeStaff();');
    expect(ownershipBlock).not.toContain('allow list: if isValidFlatId(flatId) && isVerifiedUser();');
    expect(tenancyBlock).toContain('allow get: if isValidFlatId(flatId) && isValidId(historyId) && isCommitteeStaff();');
    expect(tenancyBlock).toContain('allow list: if isValidFlatId(flatId) && isCommitteeStaff();');
    expect(tenancyBlock).not.toContain('allow list: if isValidFlatId(flatId) && isVerifiedUser();');
  });

  it('enforces mandatory Maker != Checker on payments, expenses, chargeSchedules, changeRequests, and bills', () => {
    const paymentsBlock = getMatchBlock('match /payments/{paymentId}');
    const expensesBlock = getMatchBlock('match /expenses/{expenseId}');
    const schedulesBlock = getMatchBlock('match /chargeSchedules/{scheduleId}');
    const changeReqBlock = getMatchBlock('match /changeRequests/{requestId}');
    const billsBlock = getMatchBlock('match /maintenanceBills/{billId}');

    expect(paymentsBlock).toContain('request.auth.uid != existing().createdByUid');
    expect(paymentsBlock).toContain('request.auth.uid != existing().payerUid');
    expect(expensesBlock).toContain('request.auth.uid != existing().recordedByUid');
    expect(schedulesBlock).toContain('request.auth.uid != existing().createdByUid');
    expect(changeReqBlock).toContain('request.auth.uid != existing().residentUid');
    expect(billsBlock).toContain('request.auth.uid != existing().residentUid');
    expect(billsBlock).toContain('!(request.auth.uid in existing().residentUids)');
    expect(billsBlock).not.toContain("existing().status != 'pending_verification'");
    expect(rules).toContain(
      "data.totalAmount == data.baseAmount + data.sinkingFund + data.nonOccupancyCharge + data.lateFee + ('otherCharges' in data ? data.otherCharges : 0)"
    );
  });

  it('forbids deletion of all financial & audit collections and enforces balanced journals & non-destructive archives', () => {
    for (const col of [
      'match /payments/{paymentId}',
      'match /receipts/{receiptId}',
      'match /journalEntries/{entryId}',
      'match /expenses/{expenseId}',
      'match /maintenanceBills/{billId}',
      'match /auditLogs/{logId}',
      'match /archives/{archiveId}',
    ]) {
      const block = getMatchBlock(col);
      expect(block, `Expected allow delete: if false in ${col}`).toContain('allow delete: if false;');
    }

    expect(rules).toContain('data.totalDebit == data.totalCredit');
    const archivesBlock = getMatchBlock('match /archives/{archiveId}');
    expect(archivesBlock).toContain('incoming().purged == false');

    const noticesBlock = getMatchBlock('match /notices/{noticeId}');
    expect(noticesBlock).toContain('allow delete: if isValidId(noticeId) && canApproveGovernance();');
  });

  it('enforces live revocation on all allow list rules, locks /building/routing, and binds receipts/journals atomically via getAfter', () => {
    expect(rules).toContain('isCommitteeStaff() && request.auth.uid in existing().committeeUids');

    const routingBlock = getMatchBlock('match /building/routing');
    expect(routingBlock).toContain('allow get: if isCommitteeStaff();');
    expect(routingBlock).not.toContain('allow get: if isVerifiedUser();');

    const accessReqBlock = getMatchBlock('match /accessRequests/{uid}');
    expect(accessReqBlock).toContain('allow list: if isCommitteeStaff();');
    expect(accessReqBlock).toContain('incoming().committeeUids.size() == 0');

    for (const col of [
      'match /flats/{flatId}',
      'match /maintenanceBills/{billId}',
      'match /payments/{paymentId}',
      'match /receipts/{receiptId}',
      'match /complaints/{complaintId}',
      'match /changeRequests/{requestId}',
    ]) {
      const block = getMatchBlock(col);
      expect(block, `Expected live isApprovedMember() on allow list in ${col}`).toContain(
        '|| (isApprovedMember() &&'
      );
    }

    const receiptsBlock = getMatchBlock('match /receipts/{receiptId}');
    expect(receiptsBlock).toContain('getAfter(/databases/$(database)/documents/payments/$(incoming().paymentId)).data.verificationStatus == \'verified_cleared\'');

    const journalsBlock = getMatchBlock('match /journalEntries/{entryId}');
    expect(journalsBlock).toContain('getAfter(/databases/$(database)/documents/payments/$(incoming().referenceId)).data.journalEntryId == entryId');
    expect(journalsBlock).toContain('getAfter(/databases/$(database)/documents/expenses/$(incoming().referenceId)).data.journalEntryId == entryId');

    const paymentsBlock = getMatchBlock('match /payments/{paymentId}');
    expect(paymentsBlock).toContain('request.auth.uid != existing().verifiedByUid');

    const expensesBlock = getMatchBlock('match /expenses/{expenseId}');
    expect(expensesBlock).toContain('request.auth.uid != existing().paidByUid');
  });

  it('enforces Priority 2 & 3 atomic counters, paymentRef uniqueness locks, opening balance lock, and Secretary vs Treasurer separation', () => {
    expect(rules).toContain("function canApproveFinance()");
    expect(rules).toContain("data.role == 'treasurer'");
    expect(rules).toContain("function canApproveGovernance()");
    expect(rules).toContain("data.role == 'secretary'");

    const publicBlock = getMatchBlock('match /building/publicConfig');
    expect(publicBlock).toContain('allow create, update: if canApproveGovernance()');

    const privateBlock = getMatchBlock('match /building/privateConfig');
    expect(privateBlock).toContain('canApproveFinance()');
    expect(privateBlock).toContain('incoming().openingBankBalance == existing().openingBankBalance');
    expect(privateBlock).toContain('incoming().openingCashBalance == existing().openingCashBalance');
    expect(privateBlock).toContain('incoming().openingBalanceLockedAt == existing().openingBalanceLockedAt');

    const countersBlock = getMatchBlock('match /counters/{counterId}');
    expect(countersBlock).toContain('canApproveFinance()');
    expect(countersBlock).toContain('incoming().lastSeq == existing().lastSeq + 1');
    expect(countersBlock).toContain('allow delete: if false;');

    const paymentRefsBlock = getMatchBlock('match /paymentRefs/{refKey}');
    expect(paymentRefsBlock).toContain("incoming().status == 'active'");
    expect(paymentRefsBlock).toContain('canApproveFinance()');
    expect(paymentRefsBlock).toContain("getAfter(/databases/$(database)/documents/payments/$(existing().paymentId)).data.verificationStatus in ['rejected', 'bounced', 'reversed']");
    expect(paymentRefsBlock).toContain('allow delete: if false;');

    const journalsBlock = getMatchBlock('match /journalEntries/{entryId}');
    expect(journalsBlock).toContain("'bill_generated'");

    const changeReqBlock = getMatchBlock('match /changeRequests/{requestId}');
    expect(changeReqBlock).toContain('canApproveGovernance()');

    const complaintsBlock = getMatchBlock('match /complaints/{complaintId}');
    expect(complaintsBlock).toContain('canApproveGovernance()');

    const archivesBlock = getMatchBlock('match /archives/{archiveId}');
    expect(archivesBlock).toContain('canApproveFinance()');
  });

  it('documents all 20 adversarial cases', () => {
    expect(ADVERSARIAL_SECURITY_CASES.length).toBe(20);
  });
});
