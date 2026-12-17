import type {
  Obligation,
  PaymentRecord,
  UserPlanSettings,
  Vehicle,
  VehicleExpense,
} from '../types/finance';
import type { WorkspaceRestorePayload } from './apiClient';

const FRESH_RESET_FLAG_KEY = 'gp_fresh_vercel_reset_v2';
const LEGACY_KEYS_TO_CLEAR = [
  'gp_persistent_mirror_v1',
  'gp_standalone_store_v1',
  'gp_standalone_migrated_v1',
];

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

/**
 * Clears all legacy localStorage data once so every device starts clean from zero
 * with real-time cloud synchronization.
 */
export function clearLegacyLocalDataOnce(): void {
  try {
    if (window.localStorage.getItem(FRESH_RESET_FLAG_KEY) === 'done') return;
    for (const key of LEGACY_KEYS_TO_CLEAR) {
      window.localStorage.removeItem(key);
    }
    window.localStorage.setItem(FRESH_RESET_FLAG_KEY, 'done');
  } catch {
    // Ignore storage access errors in restricted private browsing modes
  }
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
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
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
