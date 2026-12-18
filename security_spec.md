# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every financial document under `/accounts/{userId}/obligations`, `/accounts/{userId}/payments`, `/accounts/{userId}/vehicles`, `/accounts/{userId}/vehicleExpenses`, `/accounts/{userId}/properties`, and `/accounts/{userId}/propertyExpenses` is strictly private to `request.auth != null && request.auth.uid == userId` and requires the parent `/accounts/{userId}` document to have `isActive == true`.
2. **Zero Email-Claim Spoofing & Atomic Bootstrap**: Privilege checks NEVER inspect `request.auth.token.email`. Admin privileges require an existing `/appAdmins/{uid}` marker. Creating the first admin marker is permitted ONLY atomically when `/appMeta/setup` does not yet exist and is created in the exact same transaction (`existsAfter(/appMeta/setup)`).
3. **Global App Settings Control**: `/appSettings/global` is readable (`get`) by authenticated users, never listable, and writable exclusively by verified Administrators (`/appAdmins/{uid}`). `/appMeta/setup` holds zero PII (only branding + `initialized`) so LoginScreen can detect first-time setup.
4. **Account Directory Privacy**: `/accounts/{userId}` `get` is strictly limited to `isOwner(userId)` or `isAdmin()`, and `list` is strictly limited to `isAdmin()`. Regular users cannot read other users' profiles, mutate `role`/`isActive`/`ownerId`, or delete accounts.
5. **Terminal State Locking & Referential Integrity**: Once an `Obligation` reaches `status == 'paid_off'`, it cannot be mutated further; `Obligation` also enforces bounded `downPayment` (`0 <= downPayment <= 100000000`), optional `YYYY-MM-DD` `startDate` and `contractEndDate`, valid `contractPeriod` (`monthly`, `quarterly`, `semiannual`, `annual`), and boolean `autoRenew`; every `PaymentRecord` enforces `existsAfter(...)` on its parent obligation, every `VehicleExpense` enforces `existsAfter(...)` on its parent vehicle, and every `PropertyExpense` enforces `existsAfter(...)` on its parent property.
6. **Vehicle, Property & Financing Bounds**: `Vehicle`, `VehicleExpense`, `Property`, and `PropertyExpense` documents enforce bounded `downPayment`, `totalInstallments`, `paidInstallments <= totalInstallments` (when `totalInstallments > 0`), and strict `affectedKeys().hasOnly(...)` action branches on updates.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read**: `GET /accounts/uid1/obligations/ob1` without `request.auth`.
2. **Cross-Tenant List**: `LIST /accounts/victimUid/obligations` authenticated as `attackerUid`.
3. **Second Bootstrap Hijack**: `CREATE /appMeta/setup` when `/appMeta/setup` already exists.
4. **Self-Assigned Admin Escalation on Account**: `CREATE /accounts/uid1` with `role: 'admin'` by non-admin user after `/appMeta/setup` already exists.
5. **Self-Assigned Admin Marker Escalation**: `CREATE /appAdmins/uid1` by non-admin user after setup.
6. **Non-Admin AppSettings Mutation**: `UPDATE /appSettings/global` by a user with `role: 'user'`.
7. **Account Directory Scraping**: `LIST /accounts` by a regular user (`role: 'user'`).
8. **Cross-User Account Read**: `GET /accounts/victimUid` by `attackerUid`.
9. **Role Self-Upgrade via Account Update**: `UPDATE /accounts/uid1` attempting to change `role` from `'user'` to `'admin'` or `isActive` from `false` to `true`.
10. **Shadow Field Injection**: `CREATE /accounts/uid1/obligations/ob1` including an undeclared ghost field (`isVerified: true`).
11. **Terminal State Bypass**: `UPDATE /accounts/uid1/obligations/ob_paid_off` when `existing().status == 'paid_off'`.
12. **Orphan Payment, Vehicle Expense or Property Expense Record**: `CREATE /accounts/uid1/payments/pay1` referencing a non-existent `obligationId`, `CREATE /accounts/uid1/vehicleExpenses/vexp1` referencing a non-existent `vehicleId`, or `CREATE /accounts/uid1/propertyExpenses/pexp1` referencing a non-existent `propertyId`.
