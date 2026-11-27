# Security Specification — المتجر الذكي (Smart Store Inventory & Live Orders)

## 1. Core Data Invariants
1. **Verified Identity**: All writes require an authenticated user with `request.auth.token.email_verified == true` and an active `/users/{uid}` profile (`isActive == true`).
2. **No Self-Assigned Privilege Escalation**: Only the bootstrapped admin (`ahmedyassinygy@gmail.com`) or the very first user (when `/counters/users` does not yet exist and is atomically created in the same transaction) can be created with `role == 'admin'`. All other new users MUST start as `role == 'viewer'` and `isActive == true`. Users cannot modify their own `role` or `isActive`.
3. **Immutable Audit & Financial Ledgers**: `purchases`, `live_closings`, `invoice_items`, `audit_logs`, and `import_backups` are append-only (`update` and `delete` are forbidden).
4. **Locked Invoices**: Once created (`isLocked == true`), invoices cannot be updated or deleted except by an admin (`invoices:unlock`) modifying only `discount`, `shippingCost`, `finalTotal`, `notes`, and `updatedAt`.
5. **Relational & Referential Integrity**: Every `purchase`, `sale`, and `live_order` references an existing `productId` (`/products/{productId}`). Every `invoice_item` verifies its parent `invoiceId` exists in `/invoices/{invoiceId}`.
6. **Temporal Integrity**: `createdAt`, `updatedAt`, `recordedAt`, and `closedAt` MUST match `request.time` via `serverTimestamp()`.
7. **Strict Key & Size Bounds**: Every document enforces `hasAll` + `hasOnly` on `create`, `affectedKeys().hasOnly(...)` on `update`, strict ID regex `^[a-zA-Z0-9_\-]+$`, and `.size()` limits on all strings and lists.
8. **PII Isolation**: `/users/{uid}` PII (`email`, `name`) can only be `get` or `list`ed by the owner (`request.auth.uid == uid`) or an active `admin`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Privilege Escalation on Signup**: Non-admin second user creates `/users/{uid}` with `role: 'admin'`. -> **DENIED**.
2. **Self-Promotion Update**: Active `viewer` updates `/users/{uid}` changing `role: 'admin'`. -> **DENIED**.
3. **Shadow Ghost Field**: User creates `/products/99` with valid fields plus `isFeatured: true`. -> **DENIED**.
4. **Unverified Email Spoof**: Request where `email == 'ahmedyassinygy@gmail.com'` but `email_verified == false`. -> **DENIED**.
5. **PII Blanket Read**: Non-admin user calls `get(/users/otherUid)` or lists `/users` without `uid == request.auth.uid`. -> **DENIED**.
6. **Invoice Tampering by Sales**: Sales user attempts to update `finalTotal` or `discount` on a locked invoice. -> **DENIED**.
7. **Purchase Ledger Tampering**: User attempts to update `unitCost` or delete an existing `/purchases/1` document. -> **DENIED**.
8. **Orphaned Sale Record**: User creates `/sales/5` referencing non-existent `productId: 99999`. -> **DENIED**.
9. **Spoofed Timestamp**: Client submits a backdated `createdAt` instead of `request.time`. -> **DENIED**.
10. **Oversized String / Resource Poisoning**: Client submits a 5KB `name` or invalid `productId` (`../../etc`). -> **DENIED**.
11. **Unlinked Invoice Item**: Client creates `/invoice_items/1` with `invoiceId: 999` where `/invoices/999` does not exist. -> **DENIED**.
12. **Audit Trail Forgery**: User creates `/audit_logs/1` with `actorUid` set to another user's UID. -> **DENIED**.
