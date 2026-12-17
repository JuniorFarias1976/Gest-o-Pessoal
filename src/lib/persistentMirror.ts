import type {
  Obligation,
  PaymentRecord,
  UserPlanSettings,
  Vehicle,
  VehicleExpense,
} from '../types/finance';
import type { WorkspaceRestorePayload } from './apiClient';

const MIRROR_STORAGE_KEY = 'gp_persistent_mirror_v1';
const LEGACY_STANDALONE_KEY = 'gp_standalone_store_v1';

export interface UserWorkspaceSnapshot {
  username: string;
  savedAt: string;
  intentionallyEmpty?: boolean;
  settings: UserPlanSettings;
  obligations: Obligation[];
  payments: PaymentRecord[];
  vehicles: Vehicle[];
  vehicleExpenses: VehicleExpense[];
}

interface MirrorRegistry {
  version: 1;
  byUsername: Record<string, UserWorkspaceSnapshot>;
}

export interface BackupFileV1 {
  app: 'GestaoPessoal';
  version: 1;
  exportedAt: string;
  username: string;
  settings: UserPlanSettings;
  obligations: Obligation[];
  payments: PaymentRecord[];
  vehicles: Vehicle[];
  vehicleExpenses: VehicleExpense[];
}

function readRegistry(): MirrorRegistry {
  try {
    const raw = window.localStorage.getItem(MIRROR_STORAGE_KEY);
    if (!raw) return { version: 1, byUsername: {} };
    const parsed = JSON.parse(raw) as Partial<MirrorRegistry>;
    if (parsed && typeof parsed === 'object' && parsed.byUsername && typeof parsed.byUsername === 'object') {
      return { version: 1, byUsername: parsed.byUsername };
    }
    return { version: 1, byUsername: {} };
  } catch {
    return { version: 1, byUsername: {} };
  }
}

function writeRegistry(reg: MirrorRegistry): void {
  try {
    window.localStorage.setItem(MIRROR_STORAGE_KEY, JSON.stringify(reg));
  } catch {
    // Ignore storage quota issues without disrupting user workflow
  }
}

export function countSnapshotItems(snap: {
  obligations?: unknown[];
  payments?: unknown[];
  vehicles?: unknown[];
  vehicleExpenses?: unknown[];
}): number {
  return (
    (snap.obligations?.length ?? 0) +
    (snap.payments?.length ?? 0) +
    (snap.vehicles?.length ?? 0) +
    (snap.vehicleExpenses?.length ?? 0)
  );
}

/**
 * Persists an additive, per-username mirror of the workspace in browser localStorage.
 * Never overwrites a populated mirror with an empty snapshot unless `allowEmptyOverwrite` is true
 * (e.g., when the user explicitly deleted their last record).
 */
export function saveWorkspaceMirror(
  username: string,
  snapshot: {
    settings: UserPlanSettings;
    obligations: Obligation[];
    payments: PaymentRecord[];
    vehicles: Vehicle[];
    vehicleExpenses: VehicleExpense[];
  },
  options?: { allowEmptyOverwrite?: boolean },
): void {
  const key = username.trim().toLowerCase();
  if (!key) return;
  const reg = readRegistry();
  const prev = reg.byUsername[key];
  const incomingCount = countSnapshotItems(snapshot);
  const prevCount = prev ? countSnapshotItems(prev) : 0;

  // Guard: never let an empty server reset clobber a non-empty local mirror
  if (incomingCount === 0 && prevCount > 0 && !options?.allowEmptyOverwrite) {
    return;
  }

  reg.byUsername[key] = {
    username: key,
    savedAt: new Date().toISOString(),
    intentionallyEmpty: incomingCount === 0 && Boolean(options?.allowEmptyOverwrite),
    settings: snapshot.settings,
    obligations: snapshot.obligations,
    payments: snapshot.payments,
    vehicles: snapshot.vehicles,
    vehicleExpenses: snapshot.vehicleExpenses,
  };
  writeRegistry(reg);
}

const STANDALONE_MIGRATED_KEY = 'gp_standalone_migrated_v1';

function readStandaloneSnapshotForUsername(key: string): UserWorkspaceSnapshot | null {
  try {
    const legacyRaw = window.localStorage.getItem(LEGACY_STANDALONE_KEY);
    if (!legacyRaw) return null;
    const legacy = JSON.parse(legacyRaw) as {
      accounts?: Array<{ id: string; usernameLower?: string; username?: string }>;
      settingsByUser?: Record<string, UserPlanSettings>;
      obligations?: Obligation[];
      payments?: PaymentRecord[];
      vehicles?: Vehicle[];
      vehicleExpenses?: VehicleExpense[];
    };
    const account = (legacy.accounts ?? []).find(
      (a) => (a.usernameLower ?? a.username?.toLowerCase()) === key,
    );
    if (!account) return null;
    const obligations = (legacy.obligations ?? []).filter((o) => o.ownerId === account.id);
    const payments = (legacy.payments ?? []).filter((p) => p.ownerId === account.id);
    const vehicles = (legacy.vehicles ?? []).filter((v) => v.ownerId === account.id);
    const vehicleExpenses = (legacy.vehicleExpenses ?? []).filter((ve) => ve.ownerId === account.id);
    const total = obligations.length + payments.length + vehicles.length + vehicleExpenses.length;
    if (total === 0) return null;

    const settings: UserPlanSettings = legacy.settingsByUser?.[account.id] ?? {
      ownerId: account.id,
      monthlyBudget: 850,
      payoffStrategy: 'avalanche',
      defaultAlertDays: 5,
      currency: 'EUR',
    };

    return {
      username: key,
      savedAt: new Date().toISOString(),
      settings,
      obligations,
      payments,
      vehicles,
      vehicleExpenses,
    };
  } catch {
    return null;
  }
}

/**
 * Reads any saved workspace mirror for a username. If none exists in the mirror yet,
 * performs a read-only check of `gp_standalone_store_v1` so data entered in standalone mode
 * can also be recovered without touching the standalone store.
 */
export function loadWorkspaceMirror(username: string): UserWorkspaceSnapshot | null {
  const key = username.trim().toLowerCase();
  if (!key) return null;

  const reg = readRegistry();
  const existing = reg.byUsername[key];
  if (existing && !existing.intentionallyEmpty && countSnapshotItems(existing) > 0) {
    return existing;
  }

  return readStandaloneSnapshotForUsername(key);
}

export function loadUnmigratedStandaloneData(username: string): UserWorkspaceSnapshot | null {
  const key = username.trim().toLowerCase();
  if (!key) return null;
  try {
    const raw = window.localStorage.getItem(STANDALONE_MIGRATED_KEY);
    const migratedMap = raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    if (migratedMap[key]) return null;
  } catch {
    // Ignore storage read errors
  }
  return readStandaloneSnapshotForUsername(key);
}

export function markStandaloneMigrated(username: string): void {
  const key = username.trim().toLowerCase();
  if (!key) return;
  try {
    const raw = window.localStorage.getItem(STANDALONE_MIGRATED_KEY);
    const migratedMap = raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    migratedMap[key] = true;
    window.localStorage.setItem(STANDALONE_MIGRATED_KEY, JSON.stringify(migratedMap));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Scans local browser storage (both mirror and legacy standalone store) for any non-empty
 * user snapshot so users can rescue records stranded on a static-only origin.
 */
export function findAnyLocalRecoveryBackup(): {
  username: string;
  itemCount: number;
  snapshot: UserWorkspaceSnapshot;
} | null {
  let best: UserWorkspaceSnapshot | null = null;
  let bestCount = 0;

  const reg = readRegistry();
  for (const snap of Object.values(reg.byUsername)) {
    const cnt = countSnapshotItems(snap);
    if (cnt > bestCount) {
      best = snap;
      bestCount = cnt;
    }
  }

  try {
    const legacyRaw = window.localStorage.getItem(LEGACY_STANDALONE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as {
        accounts?: Array<{ id: string; usernameLower?: string; username?: string }>;
      };
      for (const acc of legacy.accounts ?? []) {
        const key = (acc.usernameLower ?? acc.username ?? '').trim().toLowerCase();
        if (!key) continue;
        const snap = readStandaloneSnapshotForUsername(key);
        if (snap) {
          const cnt = countSnapshotItems(snap);
          if (cnt > bestCount) {
            best = snap;
            bestCount = cnt;
          }
        }
      }
    }
  } catch {
    // Ignore parse errors
  }

  if (!best || bestCount === 0) return null;
  return { username: best.username, itemCount: bestCount, snapshot: best };
}

export function exportBackupJsonFile(
  username: string,
  data: {
    settings: UserPlanSettings;
    obligations: Obligation[];
    payments: PaymentRecord[];
    vehicles: Vehicle[];
    vehicleExpenses: VehicleExpense[];
  },
): void {
  const payload: BackupFileV1 = {
    app: 'GestaoPessoal',
    version: 1,
    exportedAt: new Date().toISOString(),
    username,
    settings: data.settings,
    obligations: data.obligations,
    payments: data.payments,
    vehicles: data.vehicles,
    vehicleExpenses: data.vehicleExpenses,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `gestao-pessoal-copia-${username.toLowerCase()}-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseBackupJsonText(rawText: string): WorkspaceRestorePayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Ficheiro JSON inválido. Selecione uma cópia de segurança válida.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Estrutura de cópia de segurança inválida.');
  }
  const obj = parsed as Record<string, unknown>;
  const obligations = Array.isArray(obj.obligations) ? (obj.obligations as Partial<Obligation>[]) : [];
  const payments = Array.isArray(obj.payments) ? (obj.payments as Partial<PaymentRecord>[]) : [];
  const vehicles = Array.isArray(obj.vehicles) ? (obj.vehicles as Partial<Vehicle>[]) : [];
  const vehicleExpenses = Array.isArray(obj.vehicleExpenses)
    ? (obj.vehicleExpenses as Partial<VehicleExpense>[])
    : [];
  const settings =
    obj.settings && typeof obj.settings === 'object'
      ? (obj.settings as Partial<UserPlanSettings>)
      : undefined;

  if (
    obligations.length === 0 &&
    payments.length === 0 &&
    vehicles.length === 0 &&
    vehicleExpenses.length === 0 &&
    !settings
  ) {
    throw new Error('O ficheiro selecionado não contém dados para importar.');
  }

  return {
    settings,
    obligations,
    payments,
    vehicles,
    vehicleExpenses,
    overwriteSettings: Boolean(settings),
  };
}
