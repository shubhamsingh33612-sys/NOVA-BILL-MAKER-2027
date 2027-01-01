# Security Specification — NOVA BILL MAKER

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every document lives under `/users/{userId}/...`. Only the authenticated user with `request.auth.uid == userId` and `request.auth.token.email_verified == true` may read or write records.
2. **No Shadow Fields**: Create operations validate both `keys().hasAll(...)` and `keys().hasOnly(...)`; update operations enforce `affectedKeys().hasOnly(...)` in named action branches.
3. **Immutable Identity & Timestamps**: `ownerId` and `createdAt` can never be mutated after creation. `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
4. **Invoice Arithmetic Validation**: `subtotal >= 0`, `discountAmount >= 0`, `taxAmount >= 0`, `total >= 0`, `amountPaid >= 0 && amountPaid <= total + 0.01`, and `total` must match `subtotal - discountAmount + taxAmount` within ±0.05 rounding tolerance.
5. **Line Item Relational Integrity**: Every invoice line item resides in `/users/{userId}/invoices/{invoiceId}/items/{itemId}` and verifies the parent invoice exists and is not in terminal `cancelled` state. `lineTotal` must match `quantity * unitPrice` within ±0.05.
6. **Terminal State Locking**: Once an invoice reaches `status: 'cancelled'`, no further updates or line-item edits are allowed. Once `status: 'paid'`, financial fields (`subtotal`, `discountAmount`, `taxAmount`, `total`, `invoiceNumber`) are locked unless reopened via status update.
7. **Subscription Integrity**: Users cannot escalate `subscriptionPlan` to `'pro'` or `'starter'` from the client SDK during normal profile updates; `/users/{userId}/subscription/current` allows verified-owner `get` only and denies all client `list`/`create`/`update`/`delete`. Supported providers: `none`, `google_play`, `razorpay`, `stripe`.
8. **Billing Ledger & Durable Idempotency**: `/users/{userId}/billingTransactions/{transactionId}` permits verified-owner `get` and owner-scoped `list` (`existing().ownerId == request.auth.uid`) while denying all client writes. `/users/{userId}/paymentEvents/{eventKey}` denies ALL client reads and writes so cross-instance deduplication remains strictly server-only.
9. **No Blanket Queries**: All `allow list` rules explicitly verify `isVerifiedOwner(userId) && resource.data.ownerId == request.auth.uid`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **Cross-Tenant Read**: User B attempts `get` on `/users/{userA}/invoices/inv-1`.
2. **Unverified Email Spoof**: Request with matching `uid` and `email_verified: false` writes `/users/{uid}/customers/cust-1`.
3. **Owner ID Hijack**: User A creates `/users/{userA}/customers/cust-1` with `{ ownerId: "userB" }`.
4. **Shadow Field Injection**: User A adds `{ isAdmin: true }` to `/users/{userA}/profile/business`.
5. **Client Plan Escalation**: User A updates `/users/{userA}/profile/business` setting `{ subscriptionPlan: "pro" }`.
6. **ID Poisoning**: User A writes `/users/{userA}/customers/<1500-char-invalid-id$!>`.
7. **Forged Invoice Total**: User A creates invoice with `subtotal: 1000, discountAmount: 0, taxAmount: 100, total: 1`.
8. **Negative Line Item Price**: User A creates invoice item with `unitPrice: -500, quantity: 1, lineTotal: -500`.
9. **Orphaned Line Item**: User A creates `/users/{userA}/invoices/missing-inv/items/item-1` without a parent invoice.
10. **Cancelled Invoice Mutation**: User A updates a `cancelled` invoice's `status` back to `'draft'` or edits `notes`.
11. **Backdated Timestamp Forgery**: User A creates a customer with client-supplied `createdAt: Timestamp(2020-01-01)` instead of `serverTimestamp()`.
12. **Unbounded String Poisoning**: User A creates a product with a 50,000-character `name` string.

## 3. Payment & Billing Isolation Attacks (All Must Return `PERMISSION_DENIED`)
13. **Client Premium Activation**: User A writes `/users/{userA}/subscription/current` with `{ edition: "premium", status: "active" }`.
14. **Client Billing Transaction Forgery**: User A creates `/users/{userA}/billingTransactions/tx_fake` with `{ amountInr: 1499, status: "verified" }`.
15. **Cross-User Billing Transaction Read**: User B attempts `get` or `list` on `/users/{userA}/billingTransactions`.
16. **Payment Event Read/Tamper**: User A attempts `get`, `list`, `create`, or `delete` on `/users/{userA}/paymentEvents/wh_razorpay_evt_1`.
