// Phase 0 Security Test Specification (Dirty Dozen Attack Matrix)
// Verifies tenant isolation, privilege escalation prevention, bootstrap locking, and schema invariants.

export const SECURITY_TEST_CASES = [
  '1. Unauthenticated read on /accounts/{uid} or /appSettings/global MUST FAIL',
  '2. Unauthenticated list on /appMeta MUST FAIL (only get on /appMeta/setup allowed)',
  '3. Unauthenticated write on any collection MUST FAIL',
  '4. Cross-tenant read/list/write by User A on /accounts/{userB}/obligations MUST FAIL',
  '5. Regular user self-promotion via role=admin or /appAdmins/{uid} after /appMeta/setup exists MUST FAIL',
  '6. Regular user modifying own isActive or username on /accounts/{uid} MUST FAIL',
  '7. Extra unexpected fields (field injection) on any create/update MUST FAIL',
  '8. Forged timestamps (createdAt/updatedAt != request.time) MUST FAIL',
  '9. Mutating immutable ownerId or createdAt on update MUST FAIL',
  '10. Creating payment for non-existent obligationId MUST FAIL',
  '11. Creating vehicleExpense for non-existent vehicleId MUST FAIL',
  '12. Updating immutable PaymentRecord MUST FAIL',
] as const;
