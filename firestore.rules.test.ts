export interface AdversarialTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update';
  path: string;
  auth: { uid: string; email?: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const dirtyDozenPayloads: AdversarialTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Read',
    operation: 'get',
    path: 'users/uid1/obligations/ob1',
    auth: null,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-Tenant List',
    operation: 'list',
    path: 'users/victimUid/obligations',
    auth: { uid: 'attackerUid', email: 'attacker@example.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified Admin Email Spoof',
    operation: 'create',
    path: 'appConfig/global',
    auth: { uid: 'spoofUid', email: 'joseramaojr@gmail.com', email_verified: false },
    payload: { appName: 'Hacked' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Self-Assigned Admin Escalation on Profile',
    operation: 'create',
    path: 'users/uid1',
    auth: { uid: 'uid1', email: 'user@example.com', email_verified: true },
    payload: { ownerId: 'uid1', role: 'admin', isActive: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Self-Assigned Admin Marker Escalation',
    operation: 'create',
    path: 'admins/uid1',
    auth: { uid: 'uid1', email: 'user@example.com', email_verified: true },
    payload: { uid: 'uid1', grantedBy: 'uid1' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Non-Admin AppConfig Mutation',
    operation: 'update',
    path: 'appConfig/global',
    auth: { uid: 'uid1', email: 'user@example.com', email_verified: true },
    payload: { appName: 'Compromised' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'PII Directory Scraping',
    operation: 'list',
    path: 'managedUsers',
    auth: { uid: 'uid1', email: 'user@example.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Cross-User Managed Account Read',
    operation: 'get',
    path: 'managedUsers/victim_gmail_com',
    auth: { uid: 'uid1', email: 'attacker@gmail.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Role Self-Upgrade via Profile Update',
    operation: 'update',
    path: 'users/uid1',
    auth: { uid: 'uid1', email: 'user@example.com', email_verified: true },
    payload: { role: 'admin' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Closed-App Registration Bypass',
    operation: 'create',
    path: 'users/uid_uninvited',
    auth: { uid: 'uid_uninvited', email: 'stranger@example.com', email_verified: true },
    payload: { ownerId: 'uid_uninvited', role: 'user', isActive: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Terminal State Bypass (paid_off)',
    operation: 'update',
    path: 'users/uid1/obligations/ob_paid_off',
    auth: { uid: 'uid1', email: 'user@example.com', email_verified: true },
    payload: { status: 'active' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Orphan Payment Record',
    operation: 'create',
    path: 'users/uid1/payments/pay1',
    auth: { uid: 'uid1', email: 'user@example.com', email_verified: true },
    payload: { ownerId: 'uid1', obligationId: 'non_existent_id', amount: 50 },
    expectedResult: 'PERMISSION_DENIED',
  },
];
