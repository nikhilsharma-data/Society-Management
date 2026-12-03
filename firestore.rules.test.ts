/**
 * Payload-First Security TDD specification for Shanti Residency (56-Flat Private Building).
 * Validates that all "Dirty Dozen" adversarial payloads are rejected by firestore.rules.
 */

export interface AdversarialCase {
  id: number;
  name: string;
  actor: 'stranger' | 'resident_A102' | 'resident_A101' | 'unverified_admin' | 'admin';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: AdversarialCase[] = [
  {
    id: 1,
    name: 'Global unapproved user reads flat record',
    actor: 'stranger',
    operation: 'get',
    path: '/flats/A-101',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-flat PII leak attempt on private contacts',
    actor: 'resident_A102',
    operation: 'get',
    path: '/flats/A-101/private/contacts',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Invalid flat ID outside 56-flat pattern',
    actor: 'admin',
    operation: 'create',
    path: '/flats/C-999',
    payload: { flatNumber: 'C-999', wing: 'C', floor: 9 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Privilege escalation self-approving member doc',
    actor: 'stranger',
    operation: 'create',
    path: '/members/attacker_uid',
    payload: {
      uid: 'attacker_uid',
      email: 'stranger@example.com',
      name: 'Stranger',
      flatId: 'A-101',
      memberType: 'owner',
      status: 'approved',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow field injection on access request',
    actor: 'stranger',
    operation: 'create',
    path: '/accessRequests/attacker_uid',
    payload: {
      uid: 'attacker_uid',
      email: 'stranger@example.com',
      name: 'Stranger',
      requestedFlatId: 'A-101',
      memberType: 'owner',
      phone: '9876543210',
      note: 'Let me in',
      status: 'approved',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Resident self-marks maintenance bill as paid',
    actor: 'resident_A101',
    operation: 'update',
    path: '/maintenanceBills/2026-12_A-101',
    payload: {
      status: 'paid',
      amountPaid: 3000,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Resident alters terminal paid maintenance bill',
    actor: 'resident_A101',
    operation: 'update',
    path: '/maintenanceBills/2026-11_A-101',
    payload: {
      status: 'pending_verification',
      paymentRef: 'FAKE-UTR-123',
      paymentMode: 'UPI',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Resident submits payment ref for neighbor flat bill',
    actor: 'resident_A101',
    operation: 'update',
    path: '/maintenanceBills/2026-12_A-102',
    payload: {
      status: 'pending_verification',
      paymentRef: 'UTR-999999',
      paymentMode: 'UPI',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Resident spoofs residentUid or sets adminRemarks on complaint',
    actor: 'resident_A101',
    operation: 'create',
    path: '/complaints/comp_spoof',
    payload: {
      flatId: 'A-101',
      residentUid: 'someone_else',
      residentName: 'Fake',
      category: 'Lift',
      title: 'Lift stuck',
      description: 'Test',
      status: 'resolved',
      adminRemarks: 'Auto closed',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Resident edits terminal resolved complaint',
    actor: 'resident_A101',
    operation: 'update',
    path: '/complaints/comp_resolved',
    payload: {
      status: 'open',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Unverified email spoofing bootstrapped admin to publish notice',
    actor: 'unverified_admin',
    operation: 'create',
    path: '/notices/notice_spoof',
    payload: {
      title: 'Fake Notice',
      body: 'Pay to attacker UPI',
      category: 'Urgent',
      pinned: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Resource exhaustion oversized ownerName or forged timestamp',
    actor: 'admin',
    operation: 'create',
    path: '/flats/A-101',
    payload: {
      flatNumber: 'A-101',
      ownerName: 'A'.repeat(10000),
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
];
