export interface AdversarialTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update';
  path: string;
  auth: { uid: string; email?: string } | null;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const dirtyDozenPayloads: AdversarialTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Read',
    operation: 'get',
    path: 'accounts/uid1/obligations/ob1',
    auth: null,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-Tenant List',
    operation: 'list',
    path: 'accounts/victimUid/obligations',
    auth: { uid: 'attackerUid' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Second Bootstrap Hijack',
    operation: 'create',
    path: 'appMeta/setup',
    auth: { uid: 'attackerUid' },
    payload: { initialized: true, appName: 'Hijacked' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Self-Assigned Admin Escalation on Account',
    operation: 'create',
    path: 'accounts/uid1',
    auth: { uid: 'uid1' },
    payload: { ownerId: 'uid1', role: 'admin', isActive: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Self-Assigned Admin Marker Escalation',
    operation: 'create',
    path: 'appAdmins/uid1',
    auth: { uid: 'uid1' },
    payload: { uid: 'uid1', grantedBy: 'uid1' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Non-Admin AppSettings Mutation',
    operation: 'update',
    path: 'appSettings/global',
    auth: { uid: 'uid1' },
    payload: { appName: 'Compromised' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Account Directory Scraping',
    operation: 'list',
    path: 'accounts',
    auth: { uid: 'uid1' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Cross-User Account Read',
    operation: 'get',
    path: 'accounts/victimUid',
    auth: { uid: 'attackerUid' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Role Self-Upgrade via Account Update',
    operation: 'update',
    path: 'accounts/uid1',
    auth: { uid: 'uid1' },
    payload: { role: 'admin' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Shadow Field Injection on Obligation',
    operation: 'create',
    path: 'accounts/uid1/obligations/ob1',
    auth: { uid: 'uid1' },
    payload: { ownerId: 'uid1', title: 'Test', isVerified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Terminal State Bypass (paid_off)',
    operation: 'update',
    path: 'accounts/uid1/obligations/ob_paid_off',
    auth: { uid: 'uid1' },
    payload: { status: 'active' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Orphan Payment Record',
    operation: 'create',
    path: 'accounts/uid1/payments/pay1',
    auth: { uid: 'uid1' },
    payload: { ownerId: 'uid1', obligationId: 'non_existent_id', amount: 50 },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Orphan Property Expense Record',
    operation: 'create',
    path: 'accounts/uid1/propertyExpenses/pexp1',
    auth: { uid: 'uid1' },
    payload: { ownerId: 'uid1', propertyId: 'non_existent_prop_id', amount: 650 },
    expectedResult: 'PERMISSION_DENIED',
  },
];
