import type { AuditDataset, BudgetPreferences, PersonProfile } from '../types/audit';

export type PersistedTab = 'overview' | 'findings' | 'people' | 'ledger' | 'intake' | 'inquiry';

export interface TempAuditSession {
  dataset: AuditDataset;
  selectedYear: string;
  activeTab: PersistedTab;
  savedAt: number;
  expiresAt: number;
}

const STORAGE_KEY = 'meridian-temp-audit-session-v1';
const ANALYST_CHAT_KEY = 'meridian-temp-analyst-chat-v1';
const BUDGET_PREFS_KEY = 'meridian-temp-budget-prefs-v1';
const PEOPLE_PROFILES_KEY = 'meridian-temp-people-profiles-v1';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export const DEFAULT_BUDGET_PREFERENCES: BudgetPreferences = {
  paydayDay: 25,
  warningThresholdPct: 80,
  categoryCaps: {
    'Dining & Groceries': 200000,
    'Transfers & Remittance': 350000,
    'Travel & Transport': 150000,
    'Shopping & Retail': 150000,
    'Software & Subscriptions': 50000,
    'Housing & Utilities': 850000,
    'Healthcare & Insurance': 120000,
    'Bank Fees & Interest': 15000,
    'Other': 100000,
  },
  mutedAlertCategories: [],
  savingsGoalTarget: 2000000,
  savingsGoalMonths: 6,
};

function isValidDataset(val: unknown): val is AuditDataset {
  if (!val || typeof val !== 'object') return false;
  const candidate = val as Partial<AuditDataset>;
  return (
    Array.isArray(candidate.documents) &&
    Array.isArray(candidate.transactions) &&
    Array.isArray(candidate.findings)
  );
}

function readRawFromStorage(key: string): string | null {
  try {
    const fromLocal = window.localStorage.getItem(key);
    if (fromLocal) return fromLocal;
  } catch {
    // Ignore localStorage restrictions
  }
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeRawToStorage(key: string, value: string): void {
  let savedToLocal = false;
  try {
    window.localStorage.setItem(key, value);
    savedToLocal = true;
  } catch {
    // Fallback to sessionStorage if localStorage quota is full or blocked
  }
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    if (!savedToLocal) {
      // Storage unavailable; fail silently without breaking in-memory state
    }
  }
}

export function loadTempAuditSession(): TempAuditSession | null {
  if (typeof window === 'undefined') return null;
  const raw = readRawFromStorage(STORAGE_KEY);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<TempAuditSession>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.expiresAt === 'number' && Date.now() > parsed.expiresAt) {
      clearTempAuditSession();
      return null;
    }
    if (!isValidDataset(parsed.dataset)) return null;

    const hasContent =
      parsed.dataset.documents.length > 0 ||
      parsed.dataset.transactions.length > 0 ||
      parsed.dataset.findings.length > 0;
    if (!hasContent) return null;

    const isStaleUsdSampleOnly =
      parsed.dataset.documents.length > 0 &&
      parsed.dataset.documents.every((doc) => doc.isSample) &&
      parsed.dataset.documents.some((doc) => doc.currency === 'USD');
    if (isStaleUsdSampleOnly) {
      clearTempAuditSession();
      return null;
    }

    const validTabs: PersistedTab[] = [
      'overview',
      'findings',
      'people',
      'ledger',
      'intake',
      'inquiry',
    ];
    const activeTab: PersistedTab = validTabs.includes(
      parsed.activeTab as PersistedTab
    )
      ? (parsed.activeTab as PersistedTab)
      : 'overview';

    return {
      dataset: parsed.dataset,
      selectedYear:
        typeof parsed.selectedYear === 'string' && parsed.selectedYear
          ? parsed.selectedYear
          : 'all',
      activeTab,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
      expiresAt:
        typeof parsed.expiresAt === 'number'
          ? parsed.expiresAt
          : Date.now() + SESSION_TTL_MS,
    };
  } catch {
    return null;
  }
}

export function saveTempAuditSession(params: {
  dataset: AuditDataset;
  selectedYear: string;
  activeTab: PersistedTab;
}): void {
  if (typeof window === 'undefined') return;
  const hasContent =
    params.dataset.documents.length > 0 ||
    params.dataset.transactions.length > 0 ||
    params.dataset.findings.length > 0;

  if (!hasContent) {
    clearTempAuditSession();
    return;
  }

  const now = Date.now();
  const payload: TempAuditSession = {
    dataset: params.dataset,
    selectedYear: params.selectedYear,
    activeTab: params.activeTab,
    savedAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  writeRawToStorage(STORAGE_KEY, JSON.stringify(payload));
}

export function loadBudgetPreferences(): BudgetPreferences {
  if (typeof window === 'undefined') return DEFAULT_BUDGET_PREFERENCES;
  const raw = readRawFromStorage(BUDGET_PREFS_KEY);
  if (!raw) return DEFAULT_BUDGET_PREFERENCES;
  try {
    const parsed = JSON.parse(raw) as Partial<BudgetPreferences>;
    const paydayDay =
      typeof parsed.paydayDay === 'number' &&
      parsed.paydayDay >= 1 &&
      parsed.paydayDay <= 31
        ? Math.floor(parsed.paydayDay)
        : DEFAULT_BUDGET_PREFERENCES.paydayDay;
    const warningThresholdPct =
      typeof parsed.warningThresholdPct === 'number' &&
      parsed.warningThresholdPct >= 50 &&
      parsed.warningThresholdPct <= 99
        ? Math.round(parsed.warningThresholdPct)
        : DEFAULT_BUDGET_PREFERENCES.warningThresholdPct;
    const categoryCaps =
      parsed.categoryCaps && typeof parsed.categoryCaps === 'object'
        ? {
            ...DEFAULT_BUDGET_PREFERENCES.categoryCaps,
            ...parsed.categoryCaps,
          }
        : DEFAULT_BUDGET_PREFERENCES.categoryCaps;
    const mutedAlertCategories = Array.isArray(parsed.mutedAlertCategories)
      ? parsed.mutedAlertCategories.filter(
          (c): c is NonNullable<BudgetPreferences['mutedAlertCategories']>[number] =>
            typeof c === 'string'
        )
      : [];
    const savingsGoalTarget =
      typeof parsed.savingsGoalTarget === 'number' &&
      parsed.savingsGoalTarget >= 0
        ? parsed.savingsGoalTarget
        : DEFAULT_BUDGET_PREFERENCES.savingsGoalTarget;
    const savingsGoalMonths =
      typeof parsed.savingsGoalMonths === 'number' &&
      parsed.savingsGoalMonths >= 1 &&
      parsed.savingsGoalMonths <= 120
        ? Math.floor(parsed.savingsGoalMonths)
        : DEFAULT_BUDGET_PREFERENCES.savingsGoalMonths;
    return {
      paydayDay,
      warningThresholdPct,
      categoryCaps,
      mutedAlertCategories,
      savingsGoalTarget,
      savingsGoalMonths,
    };
  } catch {
    return DEFAULT_BUDGET_PREFERENCES;
  }
}

export function saveBudgetPreferences(prefs: BudgetPreferences): void {
  if (typeof window === 'undefined') return;
  writeRawToStorage(BUDGET_PREFS_KEY, JSON.stringify(prefs));
}

function sanitizePeopleProfiles(val: unknown): PersonProfile[] {
  if (!Array.isArray(val)) return [];
  const validRelationships = new Set([
    'family',
    'friend',
    'contractor',
    'landlord',
    'client',
    'business',
    'loan',
    'other',
  ]);
  const results: PersonProfile[] = [];
  for (const item of val) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<PersonProfile>;
    if (typeof obj.id !== 'string' || !obj.id.trim()) continue;
    if (typeof obj.displayName !== 'string' || !obj.displayName.trim()) continue;
    const aliases = Array.isArray(obj.aliases)
      ? Array.from(
          new Set(
            obj.aliases
              .filter((a): a is string => typeof a === 'string')
              .map((a) => a.trim())
              .filter(Boolean)
          )
        )
      : [];
    const relationship = validRelationships.has(String(obj.relationship))
      ? (obj.relationship as PersonProfile['relationship'])
      : 'other';
    results.push({
      id: obj.id.trim(),
      displayName: obj.displayName.trim(),
      aliases,
      relationship,
      notes: typeof obj.notes === 'string' && obj.notes.trim() ? obj.notes.trim() : undefined,
      entityType: obj.entityType === 'merchant' || obj.entityType === 'person' ? obj.entityType : undefined,
      createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : new Date().toISOString(),
    });
  }
  return results;
}

export function loadPeopleProfiles(): PersonProfile[] {
  if (typeof window === 'undefined') return [];
  const raw = readRawFromStorage(PEOPLE_PROFILES_KEY);
  if (!raw) return [];
  try {
    return sanitizePeopleProfiles(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function savePeopleProfiles(profiles: PersonProfile[]): void {
  if (typeof window === 'undefined') return;
  if (profiles.length === 0) {
    try {
      window.localStorage.removeItem(PEOPLE_PROFILES_KEY);
      window.sessionStorage.removeItem(PEOPLE_PROFILES_KEY);
    } catch {
      // Ignore
    }
    return;
  }
  writeRawToStorage(PEOPLE_PROFILES_KEY, JSON.stringify(profiles));
}

export function loadTempAnalystChat<T>(): T[] {
  if (typeof window === 'undefined') return [];
  const raw = readRawFromStorage(ANALYST_CHAT_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as { items?: unknown; expiresAt?: number };
    if (typeof parsed.expiresAt === 'number' && Date.now() > parsed.expiresAt) {
      return [];
    }
    return Array.isArray(parsed.items) ? (parsed.items as T[]) : [];
  } catch {
    return [];
  }
}

export function saveTempAnalystChat<T>(items: T[]): void {
  if (typeof window === 'undefined') return;
  if (items.length === 0) {
    try {
      window.localStorage.removeItem(ANALYST_CHAT_KEY);
      window.sessionStorage.removeItem(ANALYST_CHAT_KEY);
    } catch {
      // Ignore
    }
    return;
  }
  writeRawToStorage(
    ANALYST_CHAT_KEY,
    JSON.stringify({
      items: items.slice(-40),
      expiresAt: Date.now() + SESSION_TTL_MS,
    })
  );
}

export function clearTempAuditSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(ANALYST_CHAT_KEY);
  } catch {
    // Ignore
  }
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
    window.sessionStorage.removeItem(ANALYST_CHAT_KEY);
  } catch {
    // Ignore
  }
}

export interface WorkspaceBackupPayload {
  format: 'meridian-audit-workspace';
  version: number;
  exportedAt: string;
  selectedYear: string;
  coachPersona?: 'maya' | 'leo' | 'claire';
  dataset: AuditDataset;
  budgetPrefs: BudgetPreferences;
  peopleProfiles?: PersonProfile[];
}

export function exportWorkspaceBackupToFile(params: {
  dataset: AuditDataset;
  budgetPrefs: BudgetPreferences;
  peopleProfiles?: PersonProfile[];
  selectedYear: string;
  coachPersona: 'maya' | 'leo' | 'claire';
}): void {
  if (typeof window === 'undefined') return;
  const payload: WorkspaceBackupPayload = {
    format: 'meridian-audit-workspace',
    version: 2,
    exportedAt: new Date().toISOString(),
    selectedYear: params.selectedYear,
    coachPersona: params.coachPersona,
    dataset: params.dataset,
    budgetPrefs: params.budgetPrefs,
    peopleProfiles: params.peopleProfiles ?? [],
  };
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `meridian-workspace-${stamp}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function parseWorkspaceBackupFile(rawText: string): {
  dataset: AuditDataset;
  budgetPrefs: BudgetPreferences;
  peopleProfiles: PersonProfile[];
  selectedYear: string;
  coachPersona?: 'maya' | 'leo' | 'claire';
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('The selected file is not a valid JSON workspace backup.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid workspace backup file structure.');
  }
  const obj = parsed as Partial<WorkspaceBackupPayload> & {
    dataset?: unknown;
    budgetPrefs?: Partial<BudgetPreferences>;
  };
  if (obj.format && obj.format !== 'meridian-audit-workspace') {
    throw new Error('Unrecognized backup format. Choose a Meridian Audit backup file.');
  }
  if (!isValidDataset(obj.dataset)) {
    throw new Error('Backup file is missing statement documents or transactions.');
  }

  const rawPrefs: Partial<BudgetPreferences> =
    obj.budgetPrefs && typeof obj.budgetPrefs === 'object'
      ? obj.budgetPrefs
      : {};
  const mergedPrefs: BudgetPreferences = {
    paydayDay:
      typeof rawPrefs.paydayDay === 'number' &&
      rawPrefs.paydayDay >= 1 &&
      rawPrefs.paydayDay <= 31
        ? Math.floor(rawPrefs.paydayDay)
        : DEFAULT_BUDGET_PREFERENCES.paydayDay,
    warningThresholdPct:
      typeof rawPrefs.warningThresholdPct === 'number' &&
      rawPrefs.warningThresholdPct >= 50 &&
      rawPrefs.warningThresholdPct <= 99
        ? Math.round(rawPrefs.warningThresholdPct)
        : DEFAULT_BUDGET_PREFERENCES.warningThresholdPct,
    categoryCaps:
      rawPrefs.categoryCaps && typeof rawPrefs.categoryCaps === 'object'
        ? {
            ...DEFAULT_BUDGET_PREFERENCES.categoryCaps,
            ...rawPrefs.categoryCaps,
          }
        : DEFAULT_BUDGET_PREFERENCES.categoryCaps,
    mutedAlertCategories: Array.isArray(rawPrefs.mutedAlertCategories)
      ? rawPrefs.mutedAlertCategories.filter(
          (c): c is NonNullable<BudgetPreferences['mutedAlertCategories']>[number] =>
            typeof c === 'string'
        )
      : [],
    savingsGoalTarget:
      typeof rawPrefs.savingsGoalTarget === 'number' &&
      rawPrefs.savingsGoalTarget >= 0
        ? rawPrefs.savingsGoalTarget
        : DEFAULT_BUDGET_PREFERENCES.savingsGoalTarget,
    savingsGoalMonths:
      typeof rawPrefs.savingsGoalMonths === 'number' &&
      rawPrefs.savingsGoalMonths >= 1 &&
      rawPrefs.savingsGoalMonths <= 120
        ? Math.floor(rawPrefs.savingsGoalMonths)
        : DEFAULT_BUDGET_PREFERENCES.savingsGoalMonths,
  };

  const coachPersona =
    obj.coachPersona === 'maya' ||
    obj.coachPersona === 'leo' ||
    obj.coachPersona === 'claire'
      ? obj.coachPersona
      : undefined;

  return {
    dataset: obj.dataset,
    budgetPrefs: mergedPrefs,
    peopleProfiles: sanitizePeopleProfiles(obj.peopleProfiles),
    selectedYear:
      typeof obj.selectedYear === 'string' && obj.selectedYear
        ? obj.selectedYear
        : 'all',
    coachPersona,
  };
}
