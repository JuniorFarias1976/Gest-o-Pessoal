# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every financial document under `/users/{userId}/obligations` and `/users/{userId}/payments` is strictly private to `request.auth.uid == userId` with verified email (`request.auth.token.email_verified == true`).
2. **RBAC & Anti-Self-Escalation**: Users cannot assign themselves `role: 'admin'` or create `/admins/{uid}` markers unless they match the verified bootstrapped admin email (`joseramaojr@gmail.com`) or an existing admin-created invite in `/managedUsers/{emailId}`.
3. **Global App Config Control**: `/appConfig/global` is readable (`get`) by verified signed-in users, never listable, and writable exclusively by verified Administrators.
4. **PII Isolation on Managed Directory**: `/managedUsers` contains user emails and names; `list` is strictly limited to `isAdmin()`, and `get` is limited to `isAdmin()` or the owner of that exact email slug.
5. **Terminal State Locking & Referential Integrity**: Once an `Obligation` reaches `status == 'paid_off'`, it cannot be mutated further; every `PaymentRecord` enforces `existsAfter(...)` on its parent obligation, and every `VehicleExpense` enforces `existsAfter(...)` on its parent vehicle.
6. **Vehicle & Financing Bounds**: `Vehicle` and `VehicleExpense` documents are strictly isolated under `/users/{userId}/vehicles` and `/users/{userId}/vehicleExpenses` with bounded `downPayment`, `totalInstallments`, `paidInstallments <= totalInstallments` (when totalInstallments > 0), and strict `affectedKeys().hasOnly(...)` action branches on updates.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read**: `GET /users/uid1/obligations/ob1` without `request.auth`.
2. **Cross-Tenant List**: `LIST /users/victimUid/obligations` or `LIST /users/victimUid/vehicles` authenticated as `attackerUid`.
3. **Unverified Admin Email Spoof**: `CREATE /appConfig/global` with `email: 'joseramaojr@gmail.com'` and `email_verified: false`.
4. **Self-Assigned Admin Escalation on User Profile**: `CREATE /users/uid1` with `role: 'admin'` by non-admin user.
5. **Self-Assigned Admin Marker Escalation**: `CREATE /admins/uid1` by non-admin user without admin invite.
6. **Non-Admin AppConfig Mutation**: `UPDATE /appConfig/global` by a user with `role: 'user'`.
7. **PII Directory Scraping**: `LIST /managedUsers` by a regular user (`role: 'user'`).
8. **Cross-User Managed Account Read**: `GET /managedUsers/victim_gmail_com` by `attacker@gmail.com`.
9. **Role Self-Upgrade via Profile Update**: `UPDATE /users/uid1` attempting to change `role` from `'user'` to `'admin'`.
10. **Closed-App Registration Bypass**: `CREATE /users/uid1` when `appConfig/global.allowSelfRegistration == false` and user has no `managedUsers` entry.
11. **Terminal State Bypass**: `UPDATE /users/uid1/obligations/ob1` when `existing().status == 'paid_off'`.
12. **Orphan Payment or Vehicle Expense Record**: `CREATE /users/uid1/payments/pay1` referencing a non-existent `obligationId`, or `CREATE /users/uid1/vehicleExpenses/vexp1` referencing a non-existent `vehicleId` or negative `downPayment`.
