import {
  canApproveFinanceRole,
  getEffectiveExpenseStatus,
  type ActivePaymentMode,
  type BillChargeLineItem,
  type ChargeHead,
  type ChartOfAccountCode,
  type ExpenseCategory,
  type Flat,
  type JournalLine,
  type MaintenanceBill,
  type PaymentAllocation,
  type PaymentReceipt,
  type SocietyExpense,
  type SocietyPayment,
  type StaffRole,
} from '../types/society';

export const CHART_OF_ACCOUNTS: Record<
  ChartOfAccountCode,
  { name: string; type: 'asset' | 'liability' | 'equity' | 'income' | 'expense' }
> = {
  '1010': { name: 'Cleared Society Bank Account', type: 'asset' },
  '1020': { name: 'Society Petty Cash', type: 'asset' },
  '1030': { name: 'Cheques in Clearing', type: 'asset' },
  '1100': { name: 'Member Maintenance Receivables', type: 'asset' },
  '2010': { name: 'Member Advance Credits', type: 'liability' },
  '2020': { name: 'Approved Expenses Payable', type: 'liability' },
  '3000': { name: 'Opening General Fund Equity', type: 'equity' },
  '3100': { name: 'Sinking Fund Reserve', type: 'equity' },
  '3200': { name: 'Repair & Maintenance Fund Reserve', type: 'equity' },
  '4010': { name: 'Maintenance & Service Charges Income', type: 'income' },
  '4020': { name: 'Non-Occupancy & Other Recoveries', type: 'income' },
  '4030': { name: 'Late Fee & Interest Income', type: 'income' },
  '5010': { name: 'Security & Watchman Expense', type: 'expense' },
  '5020': { name: 'Common Electricity Expense', type: 'expense' },
  '5030': { name: 'Water & Tanker Expense', type: 'expense' },
  '5040': { name: 'Lift AMC Expense', type: 'expense' },
  '5050': { name: 'Housekeeping Expense', type: 'expense' },
  '5060': { name: 'Repairs & Maintenance Expense', type: 'expense' },
  '5070': { name: 'Office & Admin Expense', type: 'expense' },
  '5080': { name: 'Other Operating Expense', type: 'expense' },
};

export const EXPENSE_CATEGORY_TO_ACCOUNT: Record<ExpenseCategory, ChartOfAccountCode> = {
  'Security & Watchman': '5010',
  'Common Electricity': '5020',
  'Water & Tanker': '5030',
  'Lift AMC': '5040',
  Housekeeping: '5050',
  'Repairs & Maintenance': '5060',
  'Office & Admin': '5070',
  Other: '5080',
};

export interface MakerCheckerResult {
  allowed: boolean;
  reason?: string;
}

/**
 * Mandatory Separation of Duties (Maker != Checker) Rule:
 * - Applies equally to App Owner, Secretary, and Treasurer (NO invisible bypass!).
 * - Accountant and Residents can never approve financial transactions.
 * - The actor who created, submitted, or paid a transaction cannot approve/verify it.
 */
export function canActorApproveTransaction(params: {
  actorUid: string;
  actorRole: StaffRole | null;
  creatorUid: string;
  payerUid?: string;
}): MakerCheckerResult {
  if (!params.actorUid) {
    return { allowed: false, reason: 'Authentication required.' };
  }
  if (!canApproveFinanceRole(params.actorRole)) {
    return {
      allowed: false,
      reason: 'Only Treasurer or App Owner can approve financial transactions.',
    };
  }
  if (params.creatorUid && params.actorUid === params.creatorUid) {
    return {
      allowed: false,
      reason:
        'Separation of Duties: You cannot approve a transaction you created or submitted. Another authorized committee approver must verify it.',
    };
  }
  if (params.payerUid && params.actorUid === params.payerUid) {
    return {
      allowed: false,
      reason:
        'Separation of Duties: You cannot verify a payment for your own flat or submission. Another committee approver must verify it.',
    };
  }
  return { allowed: true };
}

export function toPaise(rupees: number): number {
  const num = Number(rupees);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromPaise(paise: number): number {
  const num = Number(paise);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num) / 100;
}

export interface JournalValidationResult {
  valid: boolean;
  totalDebit: number;
  totalCredit: number;
  error?: string;
}

/**
 * Enforces strict double-entry invariant using integer paise arithmetic:
 * Total Debits (paise) === Total Credits (paise) > 0, non-negative finite line amounts, valid Chart of Accounts codes.
 */
export function validateBalancedJournal(lines: JournalLine[]): JournalValidationResult {
  if (!Array.isArray(lines) || lines.length < 2) {
    return { valid: false, totalDebit: 0, totalCredit: 0, error: 'A journal entry requires at least 2 lines.' };
  }

  let totalDebitPaise = 0;
  let totalCreditPaise = 0;

  for (const line of lines) {
    if (!CHART_OF_ACCOUNTS[line.accountCode]) {
      return { valid: false, totalDebit: 0, totalCredit: 0, error: `Unknown account code: ${line.accountCode}` };
    }
    if (line.debit < 0 || line.credit < 0 || !Number.isFinite(line.debit) || !Number.isFinite(line.credit)) {
      return { valid: false, totalDebit: 0, totalCredit: 0, error: 'Journal line amounts must be finite and non-negative.' };
    }
    const debitPaise = toPaise(line.debit);
    const creditPaise = toPaise(line.credit);
    if (debitPaise > 0 && creditPaise > 0) {
      return { valid: false, totalDebit: 0, totalCredit: 0, error: 'A journal line cannot contain both debit and credit.' };
    }
    if (debitPaise === 0 && creditPaise === 0) {
      return { valid: false, totalDebit: 0, totalCredit: 0, error: 'Zero-value journal lines are not permitted.' };
    }
    totalDebitPaise += debitPaise;
    totalCreditPaise += creditPaise;
  }

  const totalDebit = fromPaise(totalDebitPaise);
  const totalCredit = fromPaise(totalCreditPaise);

  if (totalDebitPaise <= 0) {
    return { valid: false, totalDebit, totalCredit, error: 'Journal entry total must be positive.' };
  }
  if (totalDebitPaise !== totalCreditPaise) {
    return {
      valid: false,
      totalDebit,
      totalCredit,
      error: `Unbalanced journal entry: Debits (${totalDebit}) != Credits (${totalCredit}).`,
    };
  }

  return { valid: true, totalDebit, totalCredit };
}

/**
 * Allocates a payment amount across one or more candidate bills for a flat (oldest billingMonth first),
 * supporting exact payments, multiple partial installments, multi-bill settlements, and excess advance credit.
 */
export function allocatePaymentToBills(
  paymentAmount: number,
  candidateBills: MaintenanceBill[]
): { allocations: PaymentAllocation[]; unallocatedAmount: number } {
  const safeAmount = Math.max(0, Math.round(Number(paymentAmount) || 0));
  if (safeAmount <= 0) {
    return { allocations: [], unallocatedAmount: 0 };
  }

  const sortedBills = [...candidateBills]
    .filter((b) => Math.max(0, b.totalAmount - b.amountPaid) > 0)
    .sort((a, b) => a.billingMonth.localeCompare(b.billingMonth));

  let remaining = safeAmount;
  const allocations: PaymentAllocation[] = [];

  for (const bill of sortedBills) {
    if (remaining <= 0) break;
    const due = Math.max(0, bill.totalAmount - bill.amountPaid);
    const applied = Math.min(due, remaining);
    if (applied > 0) {
      allocations.push({
        billId: bill.billId,
        billingMonth: bill.billingMonth,
        allocatedAmount: applied,
      });
      remaining -= applied;
    }
  }

  return {
    allocations,
    unallocatedAmount: remaining,
  };
}

/**
 * Generates balanced double-entry journal lines when a payment is verified & cleared.
 * - Debits 1010 (Cleared Bank) or 1020 (Petty Cash)
 * - Credits 1100 (Member Maintenance Receivables) for allocated amounts
 * - Credits 2010 (Member Advance Credits) for any unallocated excess advance
 */
export function buildPaymentClearedJournalLines(params: {
  flatId: string;
  paymentMode: ActivePaymentMode;
  amount: number;
  allocatedTotal: number;
  unallocatedAmount: number;
  paymentRef: string;
}): JournalLine[] {
  const assetAccount: ChartOfAccountCode = params.paymentMode === 'Cash' ? '1020' : '1010';
  const lines: JournalLine[] = [
    {
      accountCode: assetAccount,
      accountName: CHART_OF_ACCOUNTS[assetAccount].name,
      debit: params.amount,
      credit: 0,
      flatId: params.flatId,
      memo: `${params.paymentMode} payment cleared (${params.paymentRef || 'Receipt'})`,
    },
  ];

  if (params.allocatedTotal > 0) {
    lines.push({
      accountCode: '1100',
      accountName: CHART_OF_ACCOUNTS['1100'].name,
      debit: 0,
      credit: params.allocatedTotal,
      flatId: params.flatId,
      memo: `Maintenance dues settled for ${params.flatId}`,
    });
  }

  if (params.unallocatedAmount > 0) {
    lines.push({
      accountCode: '2010',
      accountName: CHART_OF_ACCOUNTS['2010'].name,
      debit: 0,
      credit: params.unallocatedAmount,
      flatId: params.flatId,
      memo: `Advance credit held for ${params.flatId}`,
    });
  }

  return lines;
}

/**
 * Generates balanced counter-journal lines to reverse a cleared/bounced payment cleanly
 * without deleting or mutating historical ledger rows.
 */
export function buildPaymentReversalJournalLines(params: {
  flatId: string;
  paymentMode: ActivePaymentMode;
  amount: number;
  allocatedTotal: number;
  unallocatedAmount: number;
  reason: string;
}): JournalLine[] {
  const assetAccount: ChartOfAccountCode = params.paymentMode === 'Cash' ? '1020' : '1010';
  const lines: JournalLine[] = [];

  if (params.allocatedTotal > 0) {
    lines.push({
      accountCode: '1100',
      accountName: CHART_OF_ACCOUNTS['1100'].name,
      debit: params.allocatedTotal,
      credit: 0,
      flatId: params.flatId,
      memo: `Receivable restored: ${params.reason}`,
    });
  }

  if (params.unallocatedAmount > 0) {
    lines.push({
      accountCode: '2010',
      accountName: CHART_OF_ACCOUNTS['2010'].name,
      debit: params.unallocatedAmount,
      credit: 0,
      flatId: params.flatId,
      memo: `Advance credit reversed: ${params.reason}`,
    });
  }

  lines.push({
    accountCode: assetAccount,
    accountName: CHART_OF_ACCOUNTS[assetAccount].name,
    debit: 0,
    credit: params.amount,
    flatId: params.flatId,
    memo: `Reversal of ${params.paymentMode} collection: ${params.reason}`,
  });

  return lines;
}

/**
 * Generates balanced double-entry journal lines when an approved expense is paid.
 */
export function buildExpensePaidJournalLines(
  expense: Pick<SocietyExpense, 'category' | 'amount' | 'paymentMode' | 'title' | 'voucherRef'>
): JournalLine[] {
  const expenseCode = EXPENSE_CATEGORY_TO_ACCOUNT[expense.category] || '5080';
  const creditCode: ChartOfAccountCode = expense.paymentMode === 'Cash' ? '1020' : '1010';
  return [
    {
      accountCode: expenseCode,
      accountName: CHART_OF_ACCOUNTS[expenseCode].name,
      debit: expense.amount,
      credit: 0,
      memo: `${expense.title} (${expense.voucherRef || 'Voucher'})`,
    },
    {
      accountCode: creditCode,
      accountName: CHART_OF_ACCOUNTS[creditCode].name,
      debit: 0,
      credit: expense.amount,
      memo: `Paid via ${expense.paymentMode}`,
    },
  ];
}

/**
 * Generates balanced reversal journal lines when a paid expense is reversed (never deleted).
 */
export function buildExpenseReversalJournalLines(
  expense: Pick<SocietyExpense, 'category' | 'amount' | 'paymentMode' | 'title'>,
  reason: string
): JournalLine[] {
  const expenseCode = EXPENSE_CATEGORY_TO_ACCOUNT[expense.category] || '5080';
  const debitCode: ChartOfAccountCode = expense.paymentMode === 'Cash' ? '1020' : '1010';
  return [
    {
      accountCode: debitCode,
      accountName: CHART_OF_ACCOUNTS[debitCode].name,
      debit: expense.amount,
      credit: 0,
      memo: `Expense reversal (${expense.title}): ${reason}`,
    },
    {
      accountCode: expenseCode,
      accountName: CHART_OF_ACCOUNTS[expenseCode].name,
      debit: 0,
      credit: expense.amount,
      memo: `Reversal credit: ${reason}`,
    },
  ];
}

/**
 * Builds controlled Opening Balance Journal Lines (Dr 1010/1020, Cr 3000 Opening General Fund Equity).
 */
export function buildOpeningBalanceJournalLines(openingBank: number, openingCash: number): JournalLine[] {
  const lines: JournalLine[] = [];
  if (openingBank > 0) {
    lines.push({
      accountCode: '1010',
      accountName: CHART_OF_ACCOUNTS['1010'].name,
      debit: openingBank,
      credit: 0,
      memo: 'Controlled Opening Bank Balance',
    });
  }
  if (openingCash > 0) {
    lines.push({
      accountCode: '1020',
      accountName: CHART_OF_ACCOUNTS['1020'].name,
      debit: openingCash,
      credit: 0,
      memo: 'Controlled Opening Cash Balance',
    });
  }
  const total = openingBank + openingCash;
  if (total > 0) {
    lines.push({
      accountCode: '3000',
      accountName: CHART_OF_ACCOUNTS['3000'].name,
      debit: 0,
      credit: total,
      memo: 'Opening Society General Fund Equity',
    });
  }
  return lines;
}

/**
 * Builds balanced Monthly Billing Journal Lines (Dr 1100 Maintenance Receivables,
 * Cr 4010 Service Charges Income, Cr 3100 Sinking Fund Reserve, Cr 4020 NOC & Other Recoveries).
 * Eliminates credit-only Account 1100 drift in the General Ledger.
 */
export function buildMonthlyBillingJournalLines(params: {
  billingMonth: string;
  billCount: number;
  baseTotal: number;
  sinkingFundTotal: number;
  nocAndOtherTotal: number;
}): JournalLine[] {
  const basePaise = toPaise(Math.max(0, params.baseTotal));
  const sinkingPaise = toPaise(Math.max(0, params.sinkingFundTotal));
  const nocOtherPaise = toPaise(Math.max(0, params.nocAndOtherTotal));
  const grandTotalPaise = basePaise + sinkingPaise + nocOtherPaise;
  if (grandTotalPaise <= 0) return [];

  const lines: JournalLine[] = [
    {
      accountCode: '1100',
      accountName: CHART_OF_ACCOUNTS['1100'].name,
      debit: fromPaise(grandTotalPaise),
      credit: 0,
      memo: `${params.billingMonth} monthly maintenance demand (${params.billCount} flats)`,
    },
  ];

  if (basePaise > 0) {
    lines.push({
      accountCode: '4010',
      accountName: CHART_OF_ACCOUNTS['4010'].name,
      debit: 0,
      credit: fromPaise(basePaise),
      memo: `Monthly service & maintenance charges (${params.billingMonth})`,
    });
  }
  if (sinkingPaise > 0) {
    lines.push({
      accountCode: '3100',
      accountName: CHART_OF_ACCOUNTS['3100'].name,
      debit: 0,
      credit: fromPaise(sinkingPaise),
      memo: `Monthly sinking fund levy (${params.billingMonth})`,
    });
  }
  if (nocOtherPaise > 0) {
    lines.push({
      accountCode: '4020',
      accountName: CHART_OF_ACCOUNTS['4020'].name,
      debit: 0,
      credit: fromPaise(nocOtherPaise),
      memo: `Non-occupancy & other approved charges (${params.billingMonth})`,
    });
  }

  return lines;
}

/**
 * Produces a Firestore-safe deterministic document ID for /paymentRefs/{refKey}
 * so duplicate active UTR/Cheque references are rejected transactionally on the server.
 */
export function normalizePaymentRefKey(paymentRef: string): string {
  const cleaned = (paymentRef || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.length < 4) return '';
  return `ref_${cleaned.slice(0, 64)}`;
}

/**
 * Checks whether a UTR/Transaction reference was already used by an active (non-rejected/non-bounced) payment or legacy bill.
 */
export function isDuplicatePaymentReference(
  paymentRef: string,
  existingPayments: SocietyPayment[],
  existingBills: MaintenanceBill[],
  ignoreBillId?: string
): boolean {
  const normalized = paymentRef.trim().toUpperCase();
  if (!normalized || normalized.length < 4) return false;

  const dupInPayments = existingPayments.some(
    (p) =>
      p.verificationStatus !== 'rejected' &&
      p.verificationStatus !== 'bounced' &&
      p.verificationStatus !== 'reversed' &&
      p.paymentRef.trim().toUpperCase() === normalized
  );
  if (dupInPayments) return true;

  const dupInBills = existingBills.some(
    (b) =>
      b.billId !== ignoreBillId &&
      b.status !== 'unpaid' &&
      b.paymentRef.trim().toUpperCase() === normalized
  );
  return dupInBills;
}

export function getIndianFinancialYearTag(dateIso?: string): string {
  const date = dateIso ? new Date(dateIso) : new Date();
  const year = date.getFullYear();
  const month = date.getMonth() + 1; // 1-12
  const fyStart = month >= 4 ? year : year - 1;
  const fyEnd = fyStart + 1;
  return `FY${String(fyStart).slice(-2)}-${String(fyEnd).slice(-2)}`;
}

export function formatSequentialReceiptNumber(fyTag: string, sequenceNumber: number): string {
  const safeSeq = Math.max(1, Math.floor(sequenceNumber));
  return `SM/${fyTag}/${String(safeSeq).padStart(4, '0')}`;
}

/**
 * Generates sequential Maharashtra CHS Indian Financial Year receipt numbers: SM/FY26-27/0001
 */
export function generateSequentialReceiptNumber(
  existingReceipts: PaymentReceipt[],
  dateIso?: string
): string {
  const fyTag = getIndianFinancialYearTag(dateIso);
  const prefix = `SM/${fyTag}/`;

  let maxSeq = 0;
  existingReceipts.forEach((r) => {
    if (r.receiptNo.startsWith(prefix)) {
      const seq = Number(r.receiptNo.slice(prefix.length));
      if (Number.isFinite(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  });

  return formatSequentialReceiptNumber(fyTag, maxSeq + 1);
}

/**
 * Computes multi-head maintenance charges for a flat from a flexible ChargeSchedule.
 * - Never hardcodes unverified legal assumptions.
 * - Respects `flat.nocExempt` flag (e.g., family member exemption under Maharashtra rules).
 * - NEVER auto-applies Non-Occupancy Charges to `empty` flats!
 */
export function computeMultiHeadBillBreakdown(
  flat: Pick<Flat, 'bhkType' | 'areaSqFt' | 'occupancyStatus' | 'nocExempt'>,
  heads: ChargeHead[]
): {
  baseAmount: number;
  sinkingFund: number;
  nonOccupancyCharge: number;
  otherCharges: number;
  totalAmount: number;
  lineItems: BillChargeLineItem[];
} {
  const activeHeads = heads.filter((h) => h.active && h.rate > 0);
  const lineItems: BillChargeLineItem[] = [];

  let serviceChargesBase = 0;
  for (const head of activeHeads) {
    if (head.calculationBasis === 'percent_of_service') continue;
    if (!isHeadApplicableToFlat(flat, head)) continue;

    let amount = 0;
    if (head.calculationBasis === 'equal_per_flat') {
      amount = Math.round(head.rate);
    } else if (head.calculationBasis === 'per_sqft') {
      amount = Math.round(head.rate * (flat.areaSqFt || 620));
    } else if (head.calculationBasis === 'bhk_tiered') {
      amount = Math.round(head.rate);
    }

    if (amount > 0) {
      lineItems.push({ code: head.code, label: head.label, amount });
      if (head.code === 'service_charges') {
        serviceChargesBase += amount;
      }
    }
  }

  for (const head of activeHeads) {
    if (head.calculationBasis !== 'percent_of_service') continue;
    if (!isHeadApplicableToFlat(flat, head)) continue;

    if (head.code === 'non_occupancy_charges') {
      if (flat.occupancyStatus !== 'rented' || flat.nocExempt) {
        continue;
      }
    }

    const cappedPct =
      head.code === 'non_occupancy_charges'
        ? Math.max(0, Math.min(10, head.rate))
        : Math.max(0, Math.min(100, head.rate));
    const amount = Math.round((serviceChargesBase * cappedPct) / 100);
    if (amount > 0) {
      lineItems.push({ code: head.code, label: head.label, amount });
    }
  }

  let baseAmount = 0;
  let sinkingFund = 0;
  let nonOccupancyCharge = 0;
  let otherCharges = 0;

  for (const item of lineItems) {
    if (item.code === 'service_charges') {
      baseAmount += item.amount;
    } else if (item.code === 'sinking_fund') {
      sinkingFund += item.amount;
    } else if (item.code === 'non_occupancy_charges') {
      nonOccupancyCharge += item.amount;
    } else {
      otherCharges += item.amount;
    }
  }

  const totalAmount = baseAmount + sinkingFund + nonOccupancyCharge + otherCharges;

  return {
    baseAmount,
    sinkingFund,
    nonOccupancyCharge,
    otherCharges,
    totalAmount,
    lineItems,
  };
}

function isHeadApplicableToFlat(
  flat: Pick<Flat, 'bhkType' | 'occupancyStatus' | 'nocExempt'>,
  head: ChargeHead
): boolean {
  if (head.applicability === 'all_flats') return true;
  if (head.applicability === 'bhk_1') return flat.bhkType === '1 BHK';
  if (head.applicability === 'bhk_2') return flat.bhkType === '2 BHK';
  if (head.applicability === 'rented_non_exempt') {
    return flat.occupancyStatus === 'rented' && !flat.nocExempt;
  }
  return false;
}

/**
 * Neutralizes CSV/Excel formula injection (CWE-1236) by prefixing cells beginning with =, +, -, @, \t, or \r
 * with a single quote, and safely RFC-4180 quoting any cell containing commas, quotes, or newlines.
 */
export function sanitizeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';

  let str = String(value).replace(/\r\n/g, ' ').replace(/[\r\n]/g, ' ');
  if (/^[=+\-@\t]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes(',') || str.includes('"') || str.includes(' ') || str.startsWith("'")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Computes effective paid/unpaid expense summary counts for governance dashboards.
 */
export function summarizeExpenseWorkflow(expenses: SocietyExpense[]): {
  draftCount: number;
  submittedCount: number;
  approvedUnpaidCount: number;
  paidCount: number;
  rejectedCount: number;
  reversedCount: number;
} {
  const counts = {
    draftCount: 0,
    submittedCount: 0,
    approvedUnpaidCount: 0,
    paidCount: 0,
    rejectedCount: 0,
    reversedCount: 0,
  };

  expenses.forEach((e) => {
    const s = getEffectiveExpenseStatus(e);
    if (s === 'draft') counts.draftCount++;
    else if (s === 'submitted') counts.submittedCount++;
    else if (s === 'approved') counts.approvedUnpaidCount++;
    else if (s === 'paid') counts.paidCount++;
    else if (s === 'rejected') counts.rejectedCount++;
    else if (s === 'reversed' || s === 'cancelled') counts.reversedCount++;
  });

  return counts;
}
