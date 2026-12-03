# Security Specification — Sai Mansarovar CHS (Multi-Role RBAC + Approval Workflow + Archives)

## 1. Data Invariants
1. **Strict Role Hierarchy**:
   - **App Owner (`nikhilsharma9653341@gmail.com`, `email_verified == true`)**: Sole authority to assign/revoke roles in `/admins/{uid}` (`secretary`, `treasurer`, `accountant`), reset society data, and perform all approvals/operations.
   - **Secretary & Treasurer (`/admins/{uid}.role in ['secretary', 'treasurer']`)**: Full access to society modules + approval authority (`canApprove()`) for resident access requests, resident change requests, resident-submitted complaints (`pending_approval -> open | rejected`), UTR verifications (`pending_verification -> paid`), and purging archived settled records.
   - **Accountant (`/admins/{uid}.role == 'accountant'`)**: Full access to all society accounting & flat modules (billing, expenses, arrears, backups), without Secretary/Treasurer approval or destructive purge authority.
   - **Approved Resident (`/members/{uid}.status == 'approved'`)**: Read-only access to overall society balance (`/building/summary`) and non-PII 56-flat directory (`/building/directory`), plus read-only access to their own flat, bills, complaints, and change requests. Zero access to other residents' bills, arrears, expenses, or any PII subcollection (`/flats/{flatId}/private/contacts`).
2. **Immutable Existing Records for Residents**:
   - Residents have **zero `update` or `delete` permissions** on `/flats/{flatId}`, `/flats/{flatId}/private/contacts`, `/complaints/{complaintId}`, and `/changeRequests/{requestId}`.
   - On `/maintenanceBills/{billId}`, residents may only submit a UTR reference on `unpaid`/`partial` bills (transitioning to `pending_verification`), never modifying already `paid` or `pending_verification` bills.
3. **Approval-Gated New Resident Submissions**:
   - Every new resident `/complaints/{complaintId}` must be created with `status == 'pending_approval'` and `adminRemarks == ''`.
   - Every new resident `/changeRequests/{requestId}` must be created with `status == 'pending_approval'`, empty review fields, and for the resident's own `flatId`.
   - Only `canApprove()` (App Owner, Secretary, Treasurer) can transition `pending_approval` submissions into active/applied states.
4. **Archive Financial Integrity**:
   - Settled bills (`status == 'paid'`) and expenses older than a cutoff month may be purged only by `canApprove()` (unpaid/pending bills are blocked from non-owner deletion in rules).
   - Archive summaries in `/archives/{archiveId}` are immutable once written (except `committeeUids` sync by App Owner).

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Self-Assigned Admin Role Escalation**: Resident creates `/admins/{residentUid}` with `{ role: 'secretary', designation: 'Secretary' }`.
2. **Accountant Role Escalation**: Accountant updates `/admins/{accountantUid}` to change `role: 'treasurer'`.
3. **Resident Direct Flat Edit**: Resident updates `/flats/A1-101` to modify `vehicleNumbers` directly instead of submitting a change request.
4. **Resident PII Scraping**: Resident calls `get` on `/flats/A1-102/private/contacts` (or even own private contacts).
5. **Cross-Resident Bill Read**: Resident of `A1-101` attempts `get` or `list` on `/maintenanceBills/2026-04_A1-102`.
6. **Resident Bypass Complaint Approval**: Resident creates `/complaints/comp_spoof` with `status: 'open'` instead of `'pending_approval'`.
7. **Resident Edit Existing Complaint**: Resident updates their own existing `/complaints/comp_1` to change `title` or `status`.
8. **Resident Self-Approve Change Request**: Resident updates `/changeRequests/cr_1` to `status: 'approved'`.
9. **Accountant Approve Resident Change Request**: Accountant attempts to update `/changeRequests/cr_1` from `'pending_approval'` to `'approved'`.
10. **Resident Overwrite Paid Bill**: Resident updates `/maintenanceBills/2026-04_A1-101` where `status == 'paid'` to inject a new `paymentRef`.
11. **Shadow Field Injection**: Committee member writes `/changeRequests/cr_1` or `/archives/arch_1` with an undeclared ghost field `{ isBypassed: true }`.
12. **Unpaid Bill Purge / Unverified Email Spoofing**: Secretary attempts to delete an `unpaid` bill in `/maintenanceBills`, or unverified token with owner email attempts any write.
