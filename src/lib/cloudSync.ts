import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import type {
  CurrencyCode,
  Obligation,
  ObligationCategory,
  ObligationKind,
  ObligationStatus,
  PaymentRecord,
  PayoffStrategy,
  UserPlanSettings,
  Vehicle,
  VehicleExpense,
  VehicleExpenseCategory,
} from '../types/finance';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';

export interface CloudUserInfo {
  uid: string;
  email: string;
  displayName: string;
}

export interface CloudWorkspaceSnapshot {
  settings?: Partial<UserPlanSettings>;
  obligations: Obligation[];
  payments: PaymentRecord[];
  vehicles: Vehicle[];
  vehicleExpenses: VehicleExpense[];
}

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const DATE_REGEX = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const BOOTSTRAPPED_ADMIN_EMAIL = 'joseramaojr@gmail.com';

function sanitizeId(id: string, prefix: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  if (SAFE_ID_REGEX.test(cleaned)) return cleaned;
  return `${prefix}_${Date.now()}`;
}

function clampStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function clampNum(val: unknown, min: number, max: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function todayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function parseIsoMs(val: unknown): number {
  if (typeof val !== 'string' || !val) return 0;
  const ms = Date.parse(val);
  return Number.isFinite(ms) ? ms : 0;
}

function emailToSlug(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
}

function mapObligationDoc(uid: string, docSnap: QueryDocumentSnapshot): Obligation {
  const d = docSnap.data();
  return {
    id: docSnap.id,
    ownerId: uid,
    title: String(d.title ?? ''),
    provider: String(d.provider ?? ''),
    category: (d.category ?? 'cards') as ObligationCategory,
    kind: (d.kind ?? 'installment') as ObligationKind,
    installmentAmount: Number(d.installmentAmount ?? 0),
    totalAmount: Number(d.totalAmount ?? 0),
    remainingAmount: Number(d.remainingAmount ?? 0),
    totalInstallments: Number(d.totalInstallments ?? 0),
    paidInstallments: Number(d.paidInstallments ?? 0),
    interestRateMonthly: Number(d.interestRateMonthly ?? 0),
    nextDueDate: String(d.nextDueDate ?? todayISO()),
    alertDaysBefore: Number(d.alertDaysBefore ?? 5),
    status: (d.status ?? 'active') as ObligationStatus,
    notes: String(d.notes ?? ''),
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

function mapPaymentDoc(uid: string, docSnap: QueryDocumentSnapshot): PaymentRecord {
  const d = docSnap.data();
  return {
    id: docSnap.id,
    ownerId: uid,
    obligationId: String(d.obligationId ?? ''),
    obligationTitle: String(d.obligationTitle ?? ''),
    category: (d.category ?? 'other') as ObligationCategory,
    amount: Number(d.amount ?? 0),
    paidDate: String(d.paidDate ?? todayISO()),
    installmentNumber: Number(d.installmentNumber ?? 0),
    note: String(d.note ?? ''),
    createdAt: tsToIso(d.createdAt),
  };
}

function mapVehicleDoc(uid: string, docSnap: QueryDocumentSnapshot): Vehicle {
  const d = docSnap.data();
  return {
    id: docSnap.id,
    ownerId: uid,
    name: String(d.name ?? ''),
    plate: String(d.plate ?? ''),
    year: Number(d.year ?? 0),
    notes: String(d.notes ?? ''),
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

function mapVehicleExpenseDoc(uid: string, docSnap: QueryDocumentSnapshot): VehicleExpense {
  const d = docSnap.data();
  return {
    id: docSnap.id,
    ownerId: uid,
    vehicleId: String(d.vehicleId ?? ''),
    category: (d.category ?? 'other') as VehicleExpenseCategory,
    title: String(d.title ?? ''),
    provider: String(d.provider ?? ''),
    amount: Number(d.amount ?? 0),
    date: String(d.date ?? todayISO()),
    dueDate: String(d.dueDate ?? ''),
    isPaid: Boolean(d.isPaid),
    odometerKm: Number(d.odometerKm ?? 0),
    downPayment: Number(d.downPayment ?? 0),
    totalInstallments: Number(d.totalInstallments ?? 0),
    paidInstallments: Number(d.paidInstallments ?? 0),
    notes: String(d.notes ?? ''),
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

export function subscribeCloudAuth(cb: (user: FirebaseUser | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

export function getCurrentCloudUser(): FirebaseUser | null {
  return auth.currentUser;
}

export function toCloudUserInfo(user: FirebaseUser | null): CloudUserInfo | null {
  if (!user || !user.email) return null;
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName || user.email,
  };
}

export async function connectGoogleCloud(): Promise<FirebaseUser> {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    if (!cred.user.emailVerified) {
      throw new Error('A conta Google selecionada não tem o email verificado.');
    }
    return cred.user;
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code ?? '')
        : '';
    const msg = error instanceof Error ? error.message : String(error);

    if (code === 'auth/unauthorized-domain' || msg.includes('auth/unauthorized-domain')) {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      throw new Error(
        `Este endereço (${host || 'domínio atual'}) ainda não está autorizado no Firebase Authentication. Adicione "${host}" em Firebase Console → Authentication → Settings → Authorized domains e tente novamente.`,
      );
    }
    if (code === 'auth/popup-blocked' || msg.includes('auth/popup-blocked')) {
      throw new Error(
        'O navegador bloqueou a janela de início de sessão Google. Permita janelas pop-up para este site e tente novamente.',
      );
    }
    if (
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request' ||
      msg.includes('popup-closed-by-user')
    ) {
      throw new Error('O início de sessão com a conta Google foi cancelado antes de terminar.');
    }
    if (code === 'auth/network-request-failed' || msg.includes('network-request-failed')) {
      throw new Error('Sem ligação à internet para contactar a conta Google. Verifique a rede e tente novamente.');
    }
    throw error instanceof Error ? error : new Error('Não foi possível ligar a conta Google.');
  }
}

export async function disconnectGoogleCloud(): Promise<void> {
  await signOut(auth);
}

async function resolveExpectedRole(user: FirebaseUser): Promise<'admin' | 'user'> {
  const emailLower = (user.email ?? '').trim().toLowerCase();
  if (emailLower === BOOTSTRAPPED_ADMIN_EMAIL) return 'admin';
  const slug = emailToSlug(emailLower);
  if (!slug) return 'user';
  try {
    const inviteSnap = await getDoc(doc(db, 'managedUsers', slug));
    if (inviteSnap.exists() && inviteSnap.data()?.role === 'admin') {
      return 'admin';
    }
  } catch {
    // No invite doc or not readable — default to standard user role
  }
  return 'user';
}

export async function ensureCloudUserProfile(
  user: FirebaseUser,
  settings: UserPlanSettings,
): Promise<void> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const role = await resolveExpectedRole(user);
      await setDoc(userRef, {
        ownerId: user.uid,
        role,
        isActive: true,
        monthlyBudget: clampNum(settings.monthlyBudget, 0, 10000000),
        payoffStrategy: settings.payoffStrategy || 'avalanche',
        defaultAlertDays: Math.round(clampNum(settings.defaultAlertDays, 0, 60)),
        currency: settings.currency || 'EUR',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function syncCloudSaveSettings(
  user: FirebaseUser,
  settings: UserPlanSettings,
): Promise<void> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await ensureCloudUserProfile(user, settings);
      return;
    }
    await updateDoc(userRef, {
      monthlyBudget: clampNum(settings.monthlyBudget, 0, 10000000),
      payoffStrategy: settings.payoffStrategy || 'avalanche',
      defaultAlertDays: Math.round(clampNum(settings.defaultAlertDays, 0, 60)),
      currency: settings.currency || 'EUR',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function pullCloudWorkspace(user: FirebaseUser): Promise<CloudWorkspaceSnapshot> {
  const uid = user.uid;

  let cloudSettings: Partial<UserPlanSettings> | undefined;
  try {
    const userSnap = await getDoc(doc(db, 'users', uid));
    if (userSnap.exists()) {
      const d = userSnap.data();
      cloudSettings = {
        monthlyBudget: typeof d.monthlyBudget === 'number' ? d.monthlyBudget : undefined,
        payoffStrategy: d.payoffStrategy as PayoffStrategy | undefined,
        defaultAlertDays: typeof d.defaultAlertDays === 'number' ? d.defaultAlertDays : undefined,
        currency: d.currency as CurrencyCode | undefined,
        updatedAt: d.updatedAt ? tsToIso(d.updatedAt) : undefined,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  let obligations: Obligation[] = [];
  try {
    const q = query(
      collection(db, 'users', uid, 'obligations'),
      where('ownerId', '==', uid),
      limit(500),
    );
    const snap = await getDocs(q);
    obligations = snap.docs.map((docSnap) => mapObligationDoc(uid, docSnap));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/obligations`);
  }

  let payments: PaymentRecord[] = [];
  try {
    const q = query(
      collection(db, 'users', uid, 'payments'),
      where('ownerId', '==', uid),
      limit(500),
    );
    const snap = await getDocs(q);
    payments = snap.docs.map((docSnap) => mapPaymentDoc(uid, docSnap));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/payments`);
  }

  let vehicles: Vehicle[] = [];
  try {
    const q = query(
      collection(db, 'users', uid, 'vehicles'),
      where('ownerId', '==', uid),
      limit(500),
    );
    const snap = await getDocs(q);
    vehicles = snap.docs.map((docSnap) => mapVehicleDoc(uid, docSnap));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/vehicles`);
  }

  let vehicleExpenses: VehicleExpense[] = [];
  try {
    const q = query(
      collection(db, 'users', uid, 'vehicleExpenses'),
      where('ownerId', '==', uid),
      limit(500),
    );
    const snap = await getDocs(q);
    vehicleExpenses = snap.docs.map((docSnap) => mapVehicleExpenseDoc(uid, docSnap));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/vehicleExpenses`);
  }

  return {
    settings: cloudSettings,
    obligations,
    payments,
    vehicles,
    vehicleExpenses,
  };
}

/**
 * Subscribes to live Firestore changes across all 4 user collections so entries recorded on
 * another device appear automatically without needing a manual reload.
 * Never writes back to Firestore inside snapshot callbacks.
 */
export function subscribeCloudWorkspace(
  user: FirebaseUser,
  onUpdate: (partial: Partial<CloudWorkspaceSnapshot>) => void,
  onError?: (err: unknown) => void,
): () => void {
  const uid = user.uid;
  const unsubscribers: Array<() => void> = [];
  let initialOb = true;
  let initialPay = true;
  let initialVeh = true;
  let initialVExp = true;

  let latestObligations: Obligation[] | undefined;
  let latestVehicles: Vehicle[] | undefined;
  let pending: Partial<CloudWorkspaceSnapshot> = {};
  let flushTimer: ReturnType<typeof setTimeout> | null = null;

  const scheduleFlush = (patch: Partial<CloudWorkspaceSnapshot>) => {
    pending = { ...pending, ...patch };
    if (patch.payments && latestObligations && !pending.obligations) {
      pending.obligations = latestObligations;
    }
    if (patch.vehicleExpenses && latestVehicles && !pending.vehicles) {
      pending.vehicles = latestVehicles;
    }
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = setTimeout(() => {
      const payload = pending;
      pending = {};
      flushTimer = null;
      onUpdate(payload);
    }, 250);
  };

  const obPath = `users/${uid}/obligations`;
  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'obligations'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        if (snap.metadata.hasPendingWrites) return;
        const docs = snap.docs.map((d) => mapObligationDoc(uid, d));
        latestObligations = docs;
        const wasInitial = initialOb;
        initialOb = false;
        if (wasInitial) return;
        scheduleFlush({ obligations: docs });
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, obPath);
        } catch (wrapped) {
          onError?.(wrapped);
        }
      },
    ),
  );

  const payPath = `users/${uid}/payments`;
  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'payments'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        if (snap.metadata.hasPendingWrites) return;
        const docs = snap.docs.map((d) => mapPaymentDoc(uid, d));
        const wasInitial = initialPay;
        initialPay = false;
        if (wasInitial) return;
        scheduleFlush({ payments: docs });
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, payPath);
        } catch (wrapped) {
          onError?.(wrapped);
        }
      },
    ),
  );

  const vehPath = `users/${uid}/vehicles`;
  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'vehicles'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        if (snap.metadata.hasPendingWrites) return;
        const docs = snap.docs.map((d) => mapVehicleDoc(uid, d));
        latestVehicles = docs;
        const wasInitial = initialVeh;
        initialVeh = false;
        if (wasInitial) return;
        scheduleFlush({ vehicles: docs });
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, vehPath);
        } catch (wrapped) {
          onError?.(wrapped);
        }
      },
    ),
  );

  const vExpPath = `users/${uid}/vehicleExpenses`;
  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'vehicleExpenses'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        if (snap.metadata.hasPendingWrites) return;
        const docs = snap.docs.map((d) => mapVehicleExpenseDoc(uid, d));
        const wasInitial = initialVExp;
        initialVExp = false;
        if (wasInitial) return;
        scheduleFlush({ vehicleExpenses: docs });
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, vExpPath);
        } catch (wrapped) {
          onError?.(wrapped);
        }
      },
    ),
  );

  return () => {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    for (const unsub of unsubscribers) {
      unsub();
    }
  };
}

function buildObligationCreatePayload(uid: string, ob: Obligation) {
  return {
    ownerId: uid,
    title: clampStr(ob.title, 100) || 'Compromisso',
    provider: clampStr(ob.provider, 80),
    category: ob.category,
    kind: ob.kind,
    installmentAmount: clampNum(ob.installmentAmount, 0.01, 10000000),
    totalAmount: clampNum(ob.totalAmount, 0, 100000000),
    remainingAmount: clampNum(ob.remainingAmount, 0, 100000000),
    totalInstallments: Math.round(clampNum(ob.totalInstallments, 0, 600)),
    paidInstallments: Math.round(clampNum(ob.paidInstallments, 0, 600)),
    interestRateMonthly: clampNum(ob.interestRateMonthly, 0, 100),
    nextDueDate: DATE_REGEX.test(ob.nextDueDate) ? ob.nextDueDate : todayISO(),
    alertDaysBefore: Math.round(clampNum(ob.alertDaysBefore, 0, 60)),
    status: ob.status,
    notes: clampStr(ob.notes, 300),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildObligationUpdatePayload(ob: Obligation) {
  return {
    title: clampStr(ob.title, 100) || 'Compromisso',
    provider: clampStr(ob.provider, 80),
    category: ob.category,
    kind: ob.kind,
    installmentAmount: clampNum(ob.installmentAmount, 0.01, 10000000),
    totalAmount: clampNum(ob.totalAmount, 0, 100000000),
    remainingAmount: clampNum(ob.remainingAmount, 0, 100000000),
    totalInstallments: Math.round(clampNum(ob.totalInstallments, 0, 600)),
    paidInstallments: Math.round(clampNum(ob.paidInstallments, 0, 600)),
    interestRateMonthly: clampNum(ob.interestRateMonthly, 0, 100),
    nextDueDate: DATE_REGEX.test(ob.nextDueDate) ? ob.nextDueDate : todayISO(),
    alertDaysBefore: Math.round(clampNum(ob.alertDaysBefore, 0, 60)),
    status: ob.status,
    notes: clampStr(ob.notes, 300),
    updatedAt: serverTimestamp(),
  };
}

function buildPaymentCreatePayload(uid: string, p: PaymentRecord) {
  return {
    ownerId: uid,
    obligationId: sanitizeId(p.obligationId, 'ob'),
    obligationTitle: clampStr(p.obligationTitle, 100) || 'Pagamento',
    category: p.category,
    amount: clampNum(p.amount, 0.01, 10000000),
    paidDate: DATE_REGEX.test(p.paidDate) ? p.paidDate : todayISO(),
    installmentNumber: Math.round(clampNum(p.installmentNumber, 0, 600)),
    note: clampStr(p.note, 200),
    createdAt: serverTimestamp(),
  };
}

function buildVehicleCreatePayload(uid: string, v: Vehicle) {
  const year = v.year >= 1950 && v.year <= 2100 ? Math.round(v.year) : 0;
  return {
    ownerId: uid,
    name: clampStr(v.name, 80) || 'Veículo',
    plate: clampStr(v.plate, 20).toUpperCase(),
    year,
    notes: clampStr(v.notes, 300),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildVehicleUpdatePayload(v: Vehicle) {
  const year = v.year >= 1950 && v.year <= 2100 ? Math.round(v.year) : 0;
  return {
    name: clampStr(v.name, 80) || 'Veículo',
    plate: clampStr(v.plate, 20).toUpperCase(),
    year,
    notes: clampStr(v.notes, 300),
    updatedAt: serverTimestamp(),
  };
}

function buildVehicleExpenseCreatePayload(uid: string, ve: VehicleExpense) {
  const totalInst = Math.round(clampNum(ve.totalInstallments, 0, 600));
  const paidInst = Math.round(
    clampNum(ve.paidInstallments, 0, totalInst > 0 ? totalInst : 600),
  );
  return {
    ownerId: uid,
    vehicleId: sanitizeId(ve.vehicleId, 'veh'),
    category: ve.category,
    title: clampStr(ve.title, 100) || 'Despesa',
    provider: clampStr(ve.provider, 80),
    amount: clampNum(ve.amount, 0.01, 10000000),
    date: DATE_REGEX.test(ve.date) ? ve.date : todayISO(),
    dueDate: DATE_REGEX.test(ve.dueDate) ? ve.dueDate : '',
    isPaid: Boolean(ve.isPaid),
    odometerKm: Math.round(clampNum(ve.odometerKm, 0, 5000000)),
    downPayment: clampNum(ve.downPayment, 0, 100000000),
    totalInstallments: totalInst,
    paidInstallments: paidInst,
    notes: clampStr(ve.notes, 300),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildVehicleExpenseUpdatePayload(ve: VehicleExpense) {
  const totalInst = Math.round(clampNum(ve.totalInstallments, 0, 600));
  const paidInst = Math.round(
    clampNum(ve.paidInstallments, 0, totalInst > 0 ? totalInst : 600),
  );
  return {
    vehicleId: sanitizeId(ve.vehicleId, 'veh'),
    category: ve.category,
    title: clampStr(ve.title, 100) || 'Despesa',
    provider: clampStr(ve.provider, 80),
    amount: clampNum(ve.amount, 0.01, 10000000),
    date: DATE_REGEX.test(ve.date) ? ve.date : todayISO(),
    dueDate: DATE_REGEX.test(ve.dueDate) ? ve.dueDate : '',
    isPaid: Boolean(ve.isPaid),
    odometerKm: Math.round(clampNum(ve.odometerKm, 0, 5000000)),
    downPayment: clampNum(ve.downPayment, 0, 100000000),
    totalInstallments: totalInst,
    paidInstallments: paidInst,
    notes: clampStr(ve.notes, 300),
    updatedAt: serverTimestamp(),
  };
}

/**
 * Non-destructively reconciles local records with Cloud Firestore:
 * - Creates any local records missing from Firestore.
 * - Updates existing Firestore records whenever the local version has a strictly newer `updatedAt`.
 * Writes parent collections (obligations, vehicles) first so referential integrity rules
 * (existsAfter on payments and vehicleExpenses) always succeed.
 */
export async function pushMissingRecordsToCloud(
  user: FirebaseUser,
  localData: {
    settings: UserPlanSettings;
    obligations: Obligation[];
    payments: PaymentRecord[];
    vehicles: Vehicle[];
    vehicleExpenses: VehicleExpense[];
  },
  cloudSnapshot: CloudWorkspaceSnapshot,
): Promise<{ uploaded: number }> {
  const uid = user.uid;
  await ensureCloudUserProfile(user, localData.settings);

  if (
    localData.settings.updatedAt &&
    parseIsoMs(localData.settings.updatedAt) > parseIsoMs(cloudSnapshot.settings?.updatedAt)
  ) {
    await syncCloudSaveSettings(user, localData.settings);
  }

  const cloudObMap = new Map(cloudSnapshot.obligations.map((o) => [o.id, o]));
  const cloudPayIds = new Set(cloudSnapshot.payments.map((p) => p.id));
  const cloudVehMap = new Map(cloudSnapshot.vehicles.map((v) => [v.id, v]));
  const cloudVExpMap = new Map(cloudSnapshot.vehicleExpenses.map((ve) => [ve.id, ve]));

  let uploaded = 0;

  // Phase 1: Parent collections (obligations & vehicles)
  const parentBatches: ReturnType<typeof writeBatch>[] = [];
  let currentBatch = writeBatch(db);
  let opCount = 0;

  const flushBatch = () => {
    if (opCount > 0) {
      parentBatches.push(currentBatch);
      currentBatch = writeBatch(db);
      opCount = 0;
    }
  };

  for (const ob of localData.obligations) {
    const id = sanitizeId(ob.id, 'ob');
    const existingCloud = cloudObMap.get(id);
    if (!existingCloud) {
      currentBatch.set(doc(db, 'users', uid, 'obligations', id), buildObligationCreatePayload(uid, ob));
      cloudObMap.set(id, ob);
      opCount += 1;
      uploaded += 1;
      if (opCount >= 400) flushBatch();
    } else if (
      existingCloud.status !== 'paid_off' &&
      parseIsoMs(ob.updatedAt) > parseIsoMs(existingCloud.updatedAt)
    ) {
      currentBatch.update(doc(db, 'users', uid, 'obligations', id), buildObligationUpdatePayload(ob));
      cloudObMap.set(id, ob);
      opCount += 1;
      uploaded += 1;
      if (opCount >= 400) flushBatch();
    }
  }

  for (const v of localData.vehicles) {
    const id = sanitizeId(v.id, 'veh');
    const existingCloud = cloudVehMap.get(id);
    if (!existingCloud) {
      currentBatch.set(doc(db, 'users', uid, 'vehicles', id), buildVehicleCreatePayload(uid, v));
      cloudVehMap.set(id, v);
      opCount += 1;
      uploaded += 1;
      if (opCount >= 400) flushBatch();
    } else if (parseIsoMs(v.updatedAt) > parseIsoMs(existingCloud.updatedAt)) {
      currentBatch.update(doc(db, 'users', uid, 'vehicles', id), buildVehicleUpdatePayload(v));
      cloudVehMap.set(id, v);
      opCount += 1;
      uploaded += 1;
      if (opCount >= 400) flushBatch();
    }
  }
  flushBatch();

  for (const b of parentBatches) {
    try {
      await b.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
    }
  }

  // Phase 2: Child collections (payments & vehicleExpenses)
  const childBatches: ReturnType<typeof writeBatch>[] = [];
  currentBatch = writeBatch(db);
  opCount = 0;

  const flushChildBatch = () => {
    if (opCount > 0) {
      childBatches.push(currentBatch);
      currentBatch = writeBatch(db);
      opCount = 0;
    }
  };

  for (const p of localData.payments) {
    const id = sanitizeId(p.id, 'pay');
    const obId = sanitizeId(p.obligationId, 'ob');
    if (cloudPayIds.has(id) || !cloudObMap.has(obId)) continue;
    currentBatch.set(doc(db, 'users', uid, 'payments', id), buildPaymentCreatePayload(uid, p));
    cloudPayIds.add(id);
    opCount += 1;
    uploaded += 1;
    if (opCount >= 400) flushChildBatch();
  }

  for (const ve of localData.vehicleExpenses) {
    const id = sanitizeId(ve.id, 'vexp');
    const vehId = sanitizeId(ve.vehicleId, 'veh');
    if (!cloudVehMap.has(vehId)) continue;
    const existingCloud = cloudVExpMap.get(id);
    if (!existingCloud) {
      currentBatch.set(
        doc(db, 'users', uid, 'vehicleExpenses', id),
        buildVehicleExpenseCreatePayload(uid, ve),
      );
      cloudVExpMap.set(id, ve);
      opCount += 1;
      uploaded += 1;
      if (opCount >= 400) flushChildBatch();
    } else if (parseIsoMs(ve.updatedAt) > parseIsoMs(existingCloud.updatedAt)) {
      currentBatch.update(
        doc(db, 'users', uid, 'vehicleExpenses', id),
        buildVehicleExpenseUpdatePayload(ve),
      );
      cloudVExpMap.set(id, ve);
      opCount += 1;
      uploaded += 1;
      if (opCount >= 400) flushChildBatch();
    }
  }
  flushChildBatch();

  for (const b of childBatches) {
    try {
      await b.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
    }
  }

  return { uploaded };
}

// --- Incremental Single-Item Cloud Mirrors (Quota-Efficient) ---
export async function syncCloudUpsertObligation(user: FirebaseUser, ob: Obligation): Promise<void> {
  const id = sanitizeId(ob.id, 'ob');
  const ref = doc(db, 'users', user.uid, 'obligations', id);
  const path = `users/${user.uid}/obligations/${id}`;
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, buildObligationCreatePayload(user.uid, ob));
    } else if (snap.data()?.status !== 'paid_off') {
      await updateDoc(ref, buildObligationUpdatePayload(ob));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncCloudDeleteObligation(user: FirebaseUser, obId: string): Promise<void> {
  const id = sanitizeId(obId, 'ob');
  const path = `users/${user.uid}/obligations/${id}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'obligations', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncCloudCreatePayment(
  user: FirebaseUser,
  ob: Obligation,
  payment: PaymentRecord,
): Promise<void> {
  await syncCloudUpsertObligation(user, ob);
  const id = sanitizeId(payment.id, 'pay');
  const path = `users/${user.uid}/payments/${id}`;
  try {
    await setDoc(doc(db, 'users', user.uid, 'payments', id), buildPaymentCreatePayload(user.uid, payment));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncCloudDeletePayment(user: FirebaseUser, paymentId: string): Promise<void> {
  const id = sanitizeId(paymentId, 'pay');
  const path = `users/${user.uid}/payments/${id}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'payments', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncCloudUpsertVehicle(user: FirebaseUser, vehicle: Vehicle): Promise<void> {
  const id = sanitizeId(vehicle.id, 'veh');
  const ref = doc(db, 'users', user.uid, 'vehicles', id);
  const path = `users/${user.uid}/vehicles/${id}`;
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, buildVehicleCreatePayload(user.uid, vehicle));
    } else {
      await updateDoc(ref, buildVehicleUpdatePayload(vehicle));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncCloudDeleteVehicle(
  user: FirebaseUser,
  vehicleId: string,
  relatedExpenseIds: string[],
): Promise<void> {
  const id = sanitizeId(vehicleId, 'veh');
  const path = `users/${user.uid}/vehicles/${id}`;
  try {
    const batch = writeBatch(db);
    for (const expId of relatedExpenseIds) {
      batch.delete(doc(db, 'users', user.uid, 'vehicleExpenses', sanitizeId(expId, 'vexp')));
    }
    batch.delete(doc(db, 'users', user.uid, 'vehicles', id));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncCloudUpsertVehicleExpense(
  user: FirebaseUser,
  expense: VehicleExpense,
  parentVehicle?: Vehicle,
): Promise<void> {
  if (parentVehicle) {
    await syncCloudUpsertVehicle(user, parentVehicle);
  }
  const id = sanitizeId(expense.id, 'vexp');
  const ref = doc(db, 'users', user.uid, 'vehicleExpenses', id);
  const path = `users/${user.uid}/vehicleExpenses/${id}`;
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, buildVehicleExpenseCreatePayload(user.uid, expense));
    } else {
      await updateDoc(ref, buildVehicleExpenseUpdatePayload(expense));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncCloudUpsertVehicleExpensesBatch(
  user: FirebaseUser,
  expenses: VehicleExpense[],
  vehiclesList: Vehicle[],
): Promise<void> {
  if (expenses.length === 0) return;
  const uid = user.uid;

  // Ensure each referenced parent vehicle exists once before committing child expenses
  const uniqueVehicleIds = Array.from(new Set(expenses.map((e) => e.vehicleId)));
  for (const vehId of uniqueVehicleIds) {
    const parentVeh = vehiclesList.find((v) => v.id === vehId);
    if (parentVeh) {
      await syncCloudUpsertVehicle(user, parentVeh);
    }
  }

  const batch = writeBatch(db);
  for (const expense of expenses) {
    const id = sanitizeId(expense.id, 'vexp');
    batch.set(
      doc(db, 'users', uid, 'vehicleExpenses', id),
      buildVehicleExpenseCreatePayload(uid, expense),
    );
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/vehicleExpenses`);
  }
}

export async function syncCloudDeleteVehicleExpense(
  user: FirebaseUser,
  expenseId: string,
): Promise<void> {
  const id = sanitizeId(expenseId, 'vexp');
  const path = `users/${user.uid}/vehicleExpenses/${id}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'vehicleExpenses', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
