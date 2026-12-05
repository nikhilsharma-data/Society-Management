import { describe, expect, it } from 'vitest';
import type { Timestamp } from 'firebase/firestore';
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
  fromPaise,
  generateSequentialReceiptNumber,
  getIndianFinancialYearTag,
  isDuplicatePaymentReference,
  normalizePaymentRefKey,
  sanitizeCsvCell,
  toPaise,
  validateBalancedJournal,
} from '../accounting';
import {
  canApproveAnyRole,
  canApproveFinanceRole,
  canApproveGovernanceRole,
  computeArchivePreview,
  computeFundBalances,
  mergeBuildingConfigs,
  type BuildingConfig,
  type BuildingPrivateConfig,
  type BuildingPublicConfig,
  type ChargeHead,
  type JournalEntry,
  type MaintenanceBill,
  type PaymentReceipt,
  type SocietyExpense,
  type SocietyPayment,
} from '../../types/society';
import { buildRedactedFirestoreErrorInfo, OperationType } from '../firebase';
import { isDevDestructiveResetAllowed } from '../seedData';
import { assertOnlineForFinancialWrite } from '../societyService';
import { buildBillReminderMessage } from '../whatsapp';

const FAKE_TS = {} as Timestamp;

function makeBill(overrides: Partial<MaintenanceBill> = {}): MaintenanceBill {
  return {
    billId: '2026-10_A1-101',
    flatId: 'A1-101',
    billingMonth: '2026-10',
    ownerName: 'Rajesh Sharma',
    occupancyStatus: 'owner_occupied',
    baseAmount: 2200,
    sinkingFund: 500,
    nonOccupancyCharge: 0,
    lateFee: 0,
    otherCharges: 0,
    totalAmount: 2700,
    amountPaid: 0,
    status: 'unpaid',
    dueDate: '2026-10-10',
    paymentMode: '',
    paymentRef: '',
    receiptNo: '',
    paidDate: '',
    residentUid: 'res_101',
    residentUids: ['res_101'],
    committeeUids: ['owner_uid'],
    createdAt: FAKE_TS,
    updatedAt: FAKE_TS,
    ...overrides,
  };
}

function makePayment(overrides: Partial<SocietyPayment> = {}): SocietyPayment {
  return {
    paymentId: 'pay_1',
    flatId: 'A1-101',
    ownerName: 'Rajesh Sharma',
    amount: 2700,
    paymentMode: 'UPI',
    paymentRef: 'UTR123456789',
    submittedDate: '2026-10-05',
    verificationStatus: 'submitted_unverified',
    allocations: [{ billId: '2026-10_A1-101', billingMonth: '2026-10', allocatedAmount: 2700 }],
    unallocatedAmount: 0,
    createdByUid: 'res_101',
    createdByName: 'Rajesh Sharma',
    payerUid: 'res_101',
    verifiedByUid: '',
    verifiedByName: '',
    verifiedAtIso: '',
    rejectionOrBounceReason: '',
    receiptId: '',
    receiptNo: '',
    journalEntryId: '',
    reversalJournalEntryId: '',
    residentUids: ['res_101'],
    committeeUids: ['owner_uid'],
    createdAt: FAKE_TS,
    updatedAt: FAKE_TS,
    ...overrides,
  };
}

function makeExpense(overrides: Partial<SocietyExpense> = {}): SocietyExpense {
  return {
    expenseId: 'exp_1',
    date: '2026-10-08',
    billingMonth: '2026-10',
    category: 'Security & Watchman',
    title: 'Watchman October Salary',
    vendorName: 'SafeGuard Agency',
    amount: 18000,
    paymentMode: 'Bank',
    voucherRef: 'VCH-001',
    notes: '',
    status: 'submitted',
    recordedByUid: 'accountant_uid',
    recordedByName: 'Society Accountant',
    committeeUids: ['owner_uid'],
    createdAt: FAKE_TS,
    updatedAt: FAKE_TS,
    ...overrides,
  };
}

function makeConfig(overrides: Partial<BuildingConfig> = {}): BuildingConfig {
  return {
    buildingName: 'Sai Mansarovar Co-operative Housing Society',
    address: 'Mansarovar, Bhiwandi',
    registrationNo: 'MHS/BWD/2020/101',
    totalFlats: 56,
    defaultMaintenanceAmount: 2200,
    sinkingFundAmount: 500,
    repairFundAmount: 0,
    applyNonOccupancyCharge: true,
    nonOccupancyPercent: 10,
    openingBankBalance: 100000,
    openingCashBalance: 10000,
    upiId: 'saimansarovar@sbi',
    bankName: 'State Bank of India',
    accountNumber: '123456789012',
    ifscCode: 'SBIN0001234',
    secretaryName: 'Secretary',
    treasurerName: 'Treasurer',
    initialized: true,
    committeeUids: ['owner_uid', 'sec_uid', 'tr_uid', 'acc_uid'],
    updatedAt: FAKE_TS,
    ...overrides,
  };
}

describe('1. Role Governance & Mandatory Maker != Checker Controls', () => {
  it('enforces exact 5-role approval boundaries (Treasurer = Finance, Secretary = Governance)', () => {
    expect(canApproveFinanceRole('owner')).toBe(true);
    expect(canApproveFinanceRole('secretary')).toBe(false);
    expect(canApproveFinanceRole('treasurer')).toBe(true);
    expect(canApproveFinanceRole('accountant')).toBe(false);
    expect(canApproveFinanceRole(null)).toBe(false);

    expect(canApproveGovernanceRole('owner')).toBe(true);
    expect(canApproveGovernanceRole('secretary')).toBe(true);
    expect(canApproveGovernanceRole('treasurer')).toBe(false);
    expect(canApproveGovernanceRole('accountant')).toBe(false);

    expect(canApproveAnyRole('owner')).toBe(true);
    expect(canApproveAnyRole('secretary')).toBe(true);
    expect(canApproveAnyRole('treasurer')).toBe(true);
    expect(canApproveAnyRole('accountant')).toBe(false);
    expect(canApproveAnyRole(null)).toBe(false);
  });

  it('denies Secretary, Treasurer, and App Owner from approving their own transactions', () => {
    expect(
      canActorApproveTransaction({
        actorUid: 'sec_uid',
        actorRole: 'secretary',
        creatorUid: 'sec_uid',
      }).allowed
    ).toBe(false);

    expect(
      canActorApproveTransaction({
        actorUid: 'tr_uid',
        actorRole: 'treasurer',
        creatorUid: 'tr_uid',
      }).allowed
    ).toBe(false);

    // App Owner has NO invisible bypass!
    expect(
      canActorApproveTransaction({
        actorUid: 'owner_uid',
        actorRole: 'owner',
        creatorUid: 'owner_uid',
      }).allowed
    ).toBe(false);

    // Cannot approve a payment where actor is the payer
    expect(
      canActorApproveTransaction({
        actorUid: 'tr_uid',
        actorRole: 'treasurer',
        creatorUid: 'acc_uid',
        payerUid: 'tr_uid',
      }).allowed
    ).toBe(false);
  });

  it('always denies Accountant and unauthenticated users from approving financial transactions', () => {
    expect(
      canActorApproveTransaction({
        actorUid: 'acc_uid',
        actorRole: 'accountant',
        creatorUid: 'res_101',
      }).allowed
    ).toBe(false);

    expect(
      canActorApproveTransaction({
        actorUid: '',
        actorRole: 'owner',
        creatorUid: 'res_101',
      }).allowed
    ).toBe(false);
  });

  it('allows independent Finance Approvers (Treasurer / App Owner) while denying Secretary on financial approvals', () => {
    expect(
      canActorApproveTransaction({
        actorUid: 'tr_uid',
        actorRole: 'treasurer',
        creatorUid: 'acc_uid',
        payerUid: 'res_101',
      }).allowed
    ).toBe(true);

    expect(
      canActorApproveTransaction({
        actorUid: 'owner_uid',
        actorRole: 'owner',
        creatorUid: 'tr_uid',
        payerUid: 'res_101',
      }).allowed
    ).toBe(true);

    // Secretary handles Governance, not Financial approvals
    expect(
      canActorApproveTransaction({
        actorUid: 'sec_uid',
        actorRole: 'secretary',
        creatorUid: 'acc_uid',
      }).allowed
    ).toBe(false);
  });
});

describe('2. Financial Balance Integrity (UTR, Pending Cheques, Expense States)', () => {
  it('excludes unverified UTRs, pending cheques, rejected/bounced/reversed payments, and non-paid expenses from live balances', () => {
    const config = makeConfig({ openingBankBalance: 100000, openingCashBalance: 10000 });
    const bills = [makeBill({ status: 'pending_verification', amountPaid: 0 })];

    const payments: SocietyPayment[] = [
      makePayment({ paymentId: 'p_unverified', amount: 2700, verificationStatus: 'submitted_unverified' }),
      makePayment({
        paymentId: 'p_cheque_pending',
        paymentMode: 'Cheque',
        amount: 5400,
        verificationStatus: 'pending_clearance',
      }),
      makePayment({ paymentId: 'p_rejected', amount: 2700, verificationStatus: 'rejected' }),
      makePayment({
        paymentId: 'p_bounced',
        paymentMode: 'Cheque',
        amount: 2700,
        verificationStatus: 'bounced',
      }),
      makePayment({ paymentId: 'p_reversed', amount: 2700, verificationStatus: 'reversed' }),
    ];

    const expenses: SocietyExpense[] = [
      makeExpense({ expenseId: 'e_draft', amount: 5000, status: 'draft' }),
      makeExpense({ expenseId: 'e_submitted', amount: 6000, status: 'submitted' }),
      makeExpense({ expenseId: 'e_approved', amount: 7000, status: 'approved' }),
      makeExpense({ expenseId: 'e_rejected', amount: 8000, status: 'rejected' }),
      makeExpense({ expenseId: 'e_reversed', amount: 9000, status: 'reversed' }),
    ];

    const balances = computeFundBalances(config, bills, expenses, payments, []);
    expect(balances.bankBalance).toBe(100000);
    expect(balances.cashBalance).toBe(10000);
    expect(balances.netFundBalance).toBe(110000);
    expect(balances.pendingUtrAmount).toBe(2700);
    expect(balances.chequesInClearing).toBe(5400);
    expect(balances.totalExpenses).toBe(0);
  });

  it('credits only verified_cleared payments and deducts only paid (or legacy status-less) expenses without double-counting bills', () => {
    const config = makeConfig({ openingBankBalance: 50000, openingCashBalance: 5000 });
    const bill = makeBill({ amountPaid: 2700, status: 'paid', paymentMode: 'UPI' });
    const verifiedPayment = makePayment({
      amount: 3000, // 2700 allocated to bill + 300 advance credit
      verificationStatus: 'verified_cleared',
      paymentMode: 'UPI',
      allocations: [{ billId: bill.billId, billingMonth: '2026-10', allocatedAmount: 2700 }],
      unallocatedAmount: 300,
    });
    const cashPayment = makePayment({
      paymentId: 'p_cash',
      amount: 1500,
      paymentMode: 'Cash',
      verificationStatus: 'verified_cleared',
      allocations: [],
      unallocatedAmount: 1500,
    });
    const paidBankExp = makeExpense({ expenseId: 'e1', amount: 4000, paymentMode: 'Bank', status: 'paid' });
    const legacyCashExp = makeExpense({
      expenseId: 'e2',
      amount: 1000,
      paymentMode: 'Cash',
      status: undefined,
    });

    const balances = computeFundBalances(
      config,
      [bill],
      [paidBankExp, legacyCashExp],
      [verifiedPayment, cashPayment],
      []
    );

    // Bank: 50000 + 3000 (not double-counted with bill.amountPaid=2700!) - 4000 = 49000
    expect(balances.bankBalance).toBe(49000);
    // Cash: 5000 + 1500 - 1000 = 5500
    expect(balances.cashBalance).toBe(5500);
    expect(balances.memberAdvancesTotal).toBe(1800);
  });
});

describe('3. Duplicate Payment Reference Detection & Allocation Engine', () => {
  it('blocks duplicate active UTR references while allowing resubmission after rejection/bounce', () => {
    const activePayment = makePayment({ paymentRef: 'UTR99887766', verificationStatus: 'submitted_unverified' });
    const rejectedPayment = makePayment({
      paymentId: 'pay_rej',
      paymentRef: 'UTR11223344',
      verificationStatus: 'rejected',
    });
    const legacyPaidBill = makeBill({ status: 'paid', paymentRef: 'NEFT556677' });

    expect(isDuplicatePaymentReference('utr99887766', [activePayment], [])).toBe(true);
    expect(isDuplicatePaymentReference('UTR11223344', [rejectedPayment], [])).toBe(false);
    expect(isDuplicatePaymentReference('NEFT556677', [], [legacyPaidBill])).toBe(true);
  });

  it('allocates exact, multiple partial, multi-bill oldest-first, and excess advance payments accurately', () => {
    const octBill = makeBill({ billId: '2026-10_A1-101', billingMonth: '2026-10', totalAmount: 2700, amountPaid: 1000 });
    const novBill = makeBill({ billId: '2026-11_A1-101', billingMonth: '2026-11', totalAmount: 2700, amountPaid: 0 });

    // Partial installment on oldest bill
    const partial = allocatePaymentToBills(1000, [novBill, octBill]);
    expect(partial.allocations).toEqual([
      { billId: '2026-10_A1-101', billingMonth: '2026-10', allocatedAmount: 1000 },
    ]);
    expect(partial.unallocatedAmount).toBe(0);

    // Multi-bill + excess advance credit (1700 due on Oct + 2700 due on Nov = 4400; paying 5000 leaves 600 advance)
    const multiAndAdvance = allocatePaymentToBills(5000, [novBill, octBill]);
    expect(multiAndAdvance.allocations).toEqual([
      { billId: '2026-10_A1-101', billingMonth: '2026-10', allocatedAmount: 1700 },
      { billId: '2026-11_A1-101', billingMonth: '2026-11', allocatedAmount: 2700 },
    ]);
    expect(multiAndAdvance.unallocatedAmount).toBe(600);
  });
});

describe('4. Double-Entry Accounting & Journal Validation', () => {
  it('validates balanced journals for payments, payment reversals, expenses, expense reversals, and opening balances', () => {
    const payLines = buildPaymentClearedJournalLines({
      flatId: 'A1-101',
      paymentMode: 'UPI',
      amount: 3000,
      allocatedTotal: 2700,
      unallocatedAmount: 300,
      paymentRef: 'UTR1234',
    });
    expect(validateBalancedJournal(payLines)).toMatchObject({ valid: true, totalDebit: 3000, totalCredit: 3000 });

    const revPayLines = buildPaymentReversalJournalLines({
      flatId: 'A1-101',
      paymentMode: 'Cheque',
      amount: 3000,
      allocatedTotal: 2700,
      unallocatedAmount: 300,
      reason: 'Insufficient funds',
    });
    expect(validateBalancedJournal(revPayLines)).toMatchObject({ valid: true, totalDebit: 3000, totalCredit: 3000 });

    const expLines = buildExpensePaidJournalLines(makeExpense({ amount: 18000, paymentMode: 'Bank' }));
    expect(validateBalancedJournal(expLines)).toMatchObject({ valid: true, totalDebit: 18000, totalCredit: 18000 });

    const revExpLines = buildExpenseReversalJournalLines(makeExpense({ amount: 18000 }), 'Duplicate voucher');
    expect(validateBalancedJournal(revExpLines)).toMatchObject({ valid: true, totalDebit: 18000, totalCredit: 18000 });

    const openLines = buildOpeningBalanceJournalLines(100000, 15000);
    expect(validateBalancedJournal(openLines)).toMatchObject({ valid: true, totalDebit: 115000, totalCredit: 115000 });

    const billingLines = buildMonthlyBillingJournalLines({
      billingMonth: '2026-10',
      billCount: 56,
      baseTotal: 123200,
      sinkingFundTotal: 28000,
      nocAndOtherTotal: 2200,
    });
    expect(validateBalancedJournal(billingLines)).toMatchObject({
      valid: true,
      totalDebit: 153400,
      totalCredit: 153400,
    });
  });

  it('uses exact integer paise math to eliminate IEEE-754 floating-point drift', () => {
    expect(toPaise(100.1)).toBe(10010);
    expect(fromPaise(10010)).toBe(100.1);
    const fractionalLines = [
      { accountCode: '1010' as const, accountName: 'Bank', debit: 0.3, credit: 0 },
      { accountCode: '1100' as const, accountName: 'Receivable', debit: 0, credit: 0.1 },
      { accountCode: '2010' as const, accountName: 'Advance', debit: 0, credit: 0.2 },
    ];
    expect(validateBalancedJournal(fractionalLines)).toMatchObject({
      valid: true,
      totalDebit: 0.3,
      totalCredit: 0.3,
    });
  });

  it('rejects unbalanced, single-line, zero-value, or negative journals', () => {
    expect(
      validateBalancedJournal([
        { accountCode: '1010', accountName: 'Bank', debit: 2700, credit: 0 },
        { accountCode: '1100', accountName: 'Receivable', debit: 0, credit: 2000 },
      ]).valid
    ).toBe(false);

    expect(
      validateBalancedJournal([{ accountCode: '1010', accountName: 'Bank', debit: 1000, credit: 0 }]).valid
    ).toBe(false);

    expect(
      validateBalancedJournal([
        { accountCode: '1010', accountName: 'Bank', debit: -100, credit: 0 },
        { accountCode: '1100', accountName: 'Receivable', debit: 0, credit: -100 },
      ]).valid
    ).toBe(false);
  });

  it('reports balanced trial balance in computeFundBalances when journals are posted', () => {
    const je: JournalEntry = {
      entryId: 'je_1',
      entryDate: '2026-10-01',
      billingMonth: '2026-10',
      entryType: 'opening_balance',
      referenceType: 'config',
      referenceId: 'privateConfig',
      description: 'Opening Balance',
      lines: buildOpeningBalanceJournalLines(100000, 10000),
      totalDebit: 110000,
      totalCredit: 110000,
      reversesEntryId: '',
      postedByUid: 'owner_uid',
      postedByName: 'Owner',
      approvedByUid: 'owner_uid',
      committeeUids: ['owner_uid'],
      createdAt: FAKE_TS,
    };
    const res = computeFundBalances(makeConfig(), [], [], [], [je]);
    expect(res.ledgerIsBalanced).toBe(true);
    expect(res.ledgerTotalDebits).toBe(110000);
    expect(res.ledgerTotalCredits).toBe(110000);
  });
});

describe('5. Maharashtra CHS Multi-Head Billing, Sequential Receipts & CSV Safety', () => {
  const sampleHeads: ChargeHead[] = [
    { code: 'service_charges', label: 'Service Charges', calculationBasis: 'equal_per_flat', applicability: 'all_flats', rate: 2200, active: true },
    { code: 'sinking_fund', label: 'Sinking Fund', calculationBasis: 'equal_per_flat', applicability: 'all_flats', rate: 500, active: true },
    { code: 'water_charges', label: 'Water', calculationBasis: 'equal_per_flat', applicability: 'all_flats', rate: 300, active: true },
    { code: 'non_occupancy_charges', label: 'NOC', calculationBasis: 'percent_of_service', applicability: 'rented_non_exempt', rate: 15, active: true }, // Should cap at 10%
  ];

  it('caps NOC at 10% for rented non-exempt flats and NEVER charges NOC on empty or exempt flats', () => {
    const rented = computeMultiHeadBillBreakdown(
      { bhkType: '2 BHK', areaSqFt: 850, occupancyStatus: 'rented', nocExempt: false },
      sampleHeads
    );
    expect(rented.nonOccupancyCharge).toBe(220); // 10% of 2200, NOT 15%
    expect(rented.totalAmount).toBe(3220);

    const emptyFlat = computeMultiHeadBillBreakdown(
      { bhkType: '1 BHK', areaSqFt: 620, occupancyStatus: 'empty', nocExempt: false },
      sampleHeads
    );
    expect(emptyFlat.nonOccupancyCharge).toBe(0);
    expect(emptyFlat.totalAmount).toBe(3000);

    const familyExemptFlat = computeMultiHeadBillBreakdown(
      { bhkType: '2 BHK', areaSqFt: 850, occupancyStatus: 'rented', nocExempt: true },
      sampleHeads
    );
    expect(familyExemptFlat.nonOccupancyCharge).toBe(0);
    expect(familyExemptFlat.totalAmount).toBe(3000);
  });

  it('generates sequential Indian Financial Year receipt numbers rolling over cleanly in April', () => {
    expect(generateSequentialReceiptNumber([], '2026-03-31')).toBe('SM/FY25-26/0001');
    expect(generateSequentialReceiptNumber([], '2026-04-01')).toBe('SM/FY26-27/0001');

    const existing = [
      { receiptNo: 'SM/FY26-27/0001' } as PaymentReceipt,
      { receiptNo: 'SM/FY26-27/0009' } as PaymentReceipt,
    ];
    expect(generateSequentialReceiptNumber(existing, '2026-10-15')).toBe('SM/FY26-27/0010');
    expect(getIndianFinancialYearTag('2026-04-01')).toBe('FY26-27');
    expect(formatSequentialReceiptNumber('FY26-27', 42)).toBe('SM/FY26-27/0042');
    expect(normalizePaymentRefKey(' utr-1234 / 5678 ')).toBe('ref_UTR12345678');
    expect(normalizePaymentRefKey('12')).toBe('');
  });

  it('neutralizes CSV formula injection payloads (CWE-1236)', () => {
    expect(sanitizeCsvCell('=CMD|"/C calc"!A0')).toBe(`"'=CMD|""/C calc""!A0"`);
    expect(sanitizeCsvCell('+1+1')).toBe(`"'+1+1"`);
    expect(sanitizeCsvCell('-2+3')).toBe(`"'-2+3"`);
    expect(sanitizeCsvCell('@SUM(A1:A2)')).toBe(`"'@SUM(A1:A2)"`);
    expect(sanitizeCsvCell('Rajesh Sharma')).toBe('"Rajesh Sharma"');
  });
});

describe('6. Public/Private Config Isolation & Non-Destructive Archive Safety', () => {
  it('never leaks bank account, IFSC, opening balances, or committee UIDs to residents', () => {
    const pub: BuildingPublicConfig = {
      buildingName: 'Sai Mansarovar Co-operative Housing Society',
      address: 'Mansarovar, Bhiwandi',
      registrationNo: 'REG-001',
      totalFlats: 56,
      upiId: 'saimansarovar@sbi',
      upiPayeeName: 'Sai Mansarovar CHS',
      publicPaymentInstructions: 'Mention Flat No in UPI remarks',
      allowBankTransferDisplay: false,
      updatedAt: FAKE_TS,
    };
    const priv: BuildingPrivateConfig = {
      bankName: 'SBI',
      accountNumber: '999988887777',
      ifscCode: 'SBIN0009999',
      secretaryName: 'Sec',
      treasurerName: 'Tr',
      defaultMaintenanceAmount: 2200,
      sinkingFundAmount: 500,
      repairFundAmount: 200,
      applyNonOccupancyCharge: true,
      nonOccupancyPercent: 10,
      openingBankBalance: 250000,
      openingCashBalance: 12000,
      openingBalanceLockedAt: '2026-10-01T10:00:00.000Z',
      openingBalanceLockedByUid: 'tr_uid',
      initialized: true,
      committeeUids: ['owner_uid', 'sec_uid'],
      updatedAt: FAKE_TS,
    };

    const residentView = mergeBuildingConfigs(pub, priv, makeConfig(), false);
    expect(residentView?.upiId).toBe('saimansarovar@sbi');
    expect(residentView?.accountNumber).toBe('');
    expect(residentView?.ifscCode).toBe('');
    expect(residentView?.openingBankBalance).toBe(0);
    expect(residentView?.openingBalanceLockedAt).toBeUndefined();
    expect(residentView?.openingBalanceLockedByUid).toBeUndefined();
    expect(residentView?.committeeUids).toEqual([]);

    const committeeView = mergeBuildingConfigs(pub, priv, null, true);
    expect(committeeView?.accountNumber).toBe('999988887777');
    expect(committeeView?.ifscCode).toBe('SBIN0009999');
    expect(committeeView?.openingBankBalance).toBe(250000);
    expect(committeeView?.openingBalanceLockedAt).toBe('2026-10-01T10:00:00.000Z');
    expect(committeeView?.openingBalanceLockedByUid).toBe('tr_uid');
  });

  it('excludes unpaid bills and non-paid expenses from period archive snapshots', () => {
    const bills = [
      makeBill({ billId: '2026-01_A1-101', billingMonth: '2026-01', status: 'paid', amountPaid: 2700 }),
      makeBill({ billId: '2026-01_A1-102', billingMonth: '2026-01', status: 'unpaid', amountPaid: 0 }),
      makeBill({ billId: '2026-01_A1-103', billingMonth: '2026-01', status: 'partial', amountPaid: 1000 }),
    ];
    const expenses = [
      makeExpense({ expenseId: 'e1', billingMonth: '2026-01', status: 'paid', amount: 5000 }),
      makeExpense({ expenseId: 'e2', billingMonth: '2026-01', status: 'submitted', amount: 3000 }),
      makeExpense({ expenseId: 'e3', billingMonth: '2026-01', status: 'reversed', amount: 2000 }),
    ];

    const preview = computeArchivePreview(bills, expenses, '2026-06');
    expect(preview.eligibleBills.length).toBe(1);
    expect(preview.skippedUnpaidBillsCount).toBe(2);
    expect(preview.eligibleExpenses.length).toBe(1);
    expect(preview.bankExpenses).toBe(5000);
  });
});

describe('7. Production Safety Guards, Error Redaction & UPI Fallback Hygiene', () => {
  it('blocks destructive dev resets on production or mismatched Firebase project IDs', () => {
    expect(
      isDevDestructiveResetAllowed({
        isDev: false,
        allowFlag: 'true',
        projectId: 'demo-society',
        allowedProjectId: 'demo-society',
      })
    ).toBe(false);

    expect(
      isDevDestructiveResetAllowed({
        isDev: true,
        allowFlag: 'true',
        projectId: 'prod-society-123',
        allowedProjectId: 'prod-society-123',
      })
    ).toBe(false);

    expect(
      isDevDestructiveResetAllowed({
        isDev: true,
        allowFlag: 'true',
        projectId: 'demo-society',
        allowedProjectId: 'dev-other',
      })
    ).toBe(false);

    expect(
      isDevDestructiveResetAllowed({
        isDev: true,
        allowFlag: 'true',
        projectId: 'demo-society',
        allowedProjectId: 'demo-society',
      })
    ).toBe(true);
  });

  it('redacts user UID, email, and provider emails from structured Firestore error payloads', () => {
    const redacted = buildRedactedFirestoreErrorInfo(
      new Error('Permission denied for resident.test@example.com'),
      OperationType.GET,
      'flats/A1-101',
      {
        uid: 'uid_secret_123',
        email: 'resident.test@example.com',
        emailVerified: true,
        isAnonymous: false,
        tenantId: null,
        providerData: [{ providerId: 'google.com', email: 'resident.test@example.com' }],
      }
    );

    const serialized = JSON.stringify(redacted);
    expect(serialized).not.toContain('uid_secret_123');
    expect(serialized).not.toContain('resident.test@example.com');
    expect(redacted.authInfo.email).toBe('[redacted-email]');
    expect(redacted.authInfo.userId).toBe('[redacted-uid]');
    expect(redacted.authInfo.providerInfo?.[0]?.email).toBe('[redacted-email]');
  });

  it('never inserts a hardcoded fallback UPI ID into WhatsApp bill reminders when config UPI is blank', () => {
    const msg = buildBillReminderMessage(makeBill(), makeConfig({ upiId: '' }), 'en');
    expect(msg).not.toContain('saimansarovar.chs@sbi');
    expect(msg).toContain('Confirm UPI ID with Managing Committee');
  });

  it('blocks financial mutations while offline via assertOnlineForFinancialWrite', () => {
    const originalNavigator = globalThis.navigator;
    try {
      Object.defineProperty(globalThis, 'navigator', {
        value: { onLine: false },
        configurable: true,
      });
      expect(() => assertOnlineForFinancialWrite('payment verification')).toThrow(/offline/i);

      Object.defineProperty(globalThis, 'navigator', {
        value: { onLine: true },
        configurable: true,
      });
      expect(() => assertOnlineForFinancialWrite('payment verification')).not.toThrow();
    } finally {
      Object.defineProperty(globalThis, 'navigator', {
        value: originalNavigator,
        configurable: true,
      });
    }
  });
});

