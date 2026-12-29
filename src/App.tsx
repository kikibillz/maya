import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard,
  ShieldAlert,
  TableProperties,
  Inbox,
  MessageSquareText,
  Upload,
  RotateCcw,
  Eye,
  EyeOff,
  Sun,
  Moon,
  AlertCircle,
  Loader2,
  X,
  Play,
  FileDown,
  Sparkles,
  Download,
  FolderUp,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import {
  computeAuditMetrics,
  detectSelfTransfers,
  extractAvailableYears,
  filterFindingsByYear,
  filterTransactionsByYear,
  linkGmailReceiptsToStatements,
  type WrappedGranularity,
} from './lib/auditAnalytics';
import { exportAuditReportToPdf } from './lib/pdfReport';
import { createSampleAuditDataset } from './lib/sampleAuditData';
import {
  clearTempAuditSession,
  exportWorkspaceBackupToFile,
  loadBudgetPreferences,
  loadPeopleProfiles,
  loadTempAuditSession,
  parseWorkspaceBackupFile,
  saveBudgetPreferences,
  savePeopleProfiles,
  saveTempAuditSession,
  type PersistedTab,
} from './lib/tempSessionStorage';
import type {
  AuditDataset,
  AuditFinding,
  BudgetPreferences,
  PersonProfile,
  PersonRelationshipTag,
  ReviewStatus,
  StatementDocument,
  TaxTag,
  TransactionCategory,
} from './types/audit';
import { IntakePanel } from './components/IntakePanel';
import { OverviewView } from './components/OverviewView';
import { FindingsView } from './components/FindingsView';
import { LedgerView } from './components/LedgerView';
import { PeopleDirectoryView } from './components/PeopleDirectoryView';
import { AnalystInquiryView } from './components/AnalystInquiryView';
import { MoneyWrappedModal } from './components/MoneyWrappedModal';
import { AdminAnalyticsView } from './components/AdminAnalyticsView';
import { EditorialAsset, GENERATED_ASSETS } from './components/EditorialAsset';
import {
  BITMOJI_PERSONAS,
  BitmojiAvatar,
  type BitmojiPersonaId,
} from './components/BitmojiCoach';
import {
  trackAppEvent,
  trackVisitorSessionStart,
} from './lib/visitorTracker';
import { auditFileLocallyInBrowser } from './lib/localStatementAuditor';

function isHiddenAdminLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const hash = window.location.hash;
  return path === '/admin' || hash === '#/admin' || hash === '#admin';
}

type NavTab = PersistedTab;

const TAB_LABELS: Record<NavTab, string> = {
  overview: 'Money Pulse',
  findings: 'Review Queue',
  people: 'People',
  ledger: 'Activity',
  intake: 'Upload & Emails',
  inquiry: 'Ask Analyst',
};

export default function App() {
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() =>
    isHiddenAdminLocation()
  );
  const [initialSession] = useState(() => loadTempAuditSession());

  const [activeTab, setActiveTab] = useState<NavTab>(
    () => initialSession?.activeTab ?? 'overview'
  );
  const [privacyBlurred, setPrivacyBlurred] = useState(false);
  const [coachPersona, setCoachPersona] = useState<BitmojiPersonaId>(() => {
    try {
      const saved = localStorage.getItem('meridian-coach-persona');
      if (saved === 'maya' || saved === 'leo' || saved === 'claire') return saved;
    } catch {
      // Ignore storage access restrictions
    }
    return 'maya';
  });
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('meridian-theme') === 'dark';
    } catch {
      return false;
    }
  });

  // Temporary browser-persisted audit dataset (no sign-in required)
  const [dataset, setDataset] = useState<AuditDataset>(
    () =>
      initialSession?.dataset ?? {
        documents: [],
        transactions: [],
        findings: [],
      }
  );
  const [selectedYear, setSelectedYear] = useState<string>(
    () => initialSession?.selectedYear ?? 'all'
  );
  const [budgetPrefs, setBudgetPrefs] = useState<BudgetPreferences>(() =>
    loadBudgetPreferences()
  );
  const [peopleProfiles, setPeopleProfiles] = useState<PersonProfile[]>(() =>
    loadPeopleProfiles()
  );
  const [peopleSearchQuery, setPeopleSearchQuery] = useState<string>('');

  // Operation state
  const [isUploadingStatement, setIsUploadingStatement] = useState(false);
  const [uploadProgressLabel, setUploadProgressLabel] = useState<string | null>(
    null
  );
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Ledger cross-filtering
  const [ledgerCategoryFilter, setLedgerCategoryFilter] = useState<
    TransactionCategory | 'All'
  >('All');
  const [ledgerSearchQuery, setLedgerSearchQuery] = useState<string>('');
  const [highlightedTxIds, setHighlightedTxIds] = useState<string[] | null>(null);
  const [isWrappedOpen, setIsWrappedOpen] = useState(false);
  const [isMobileSessionOpen, setIsMobileSessionOpen] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [wrappedConfig, setWrappedConfig] = useState<{
    granularity: WrappedGranularity;
    periodKey?: string;
  }>({ granularity: 'monthly' });

  const quickUploadRef = useRef<HTMLInputElement | null>(null);
  const restoreBackupRef = useRef<HTMLInputElement | null>(null);
  const prevTrackedTabRef = useRef<NavTab | null>(null);

  useEffect(() => {
    const syncAdminRoute = () => setIsAdminRoute(isHiddenAdminLocation());
    window.addEventListener('popstate', syncAdminRoute);
    window.addEventListener('hashchange', syncAdminRoute);
    return () => {
      window.removeEventListener('popstate', syncAdminRoute);
      window.removeEventListener('hashchange', syncAdminRoute);
    };
  }, []);

  useEffect(() => {
    if (isAdminRoute) return;
    void trackVisitorSessionStart(activeTab).catch(() => {});
    // Only run once when entering public app view
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdminRoute]);

  useEffect(() => {
    if (isAdminRoute) return;
    if (prevTrackedTabRef.current === null) {
      prevTrackedTabRef.current = activeTab;
      return;
    }
    if (prevTrackedTabRef.current !== activeTab) {
      prevTrackedTabRef.current = activeTab;
      void trackAppEvent('page_view', activeTab).catch(() => {});
    }
  }, [activeTab, isAdminRoute]);

  useEffect(() => {
    const root = document.documentElement;
    if (isDarkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('meridian-theme', isDarkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }, [isDarkMode]);

  useEffect(() => {
    try {
      localStorage.setItem('meridian-coach-persona', coachPersona);
    } catch {
      // Ignore storage failures
    }
  }, [coachPersona]);

  // Persist current session to temporary browser storage so refreshes keep data
  useEffect(() => {
    saveTempAuditSession({ dataset, selectedYear, activeTab });
  }, [dataset, selectedYear, activeTab]);

  useEffect(() => {
    saveBudgetPreferences(budgetPrefs);
  }, [budgetPrefs]);

  useEffect(() => {
    savePeopleProfiles(peopleProfiles);
  }, [peopleProfiles]);

  const availableYears = useMemo(
    () => extractAvailableYears(dataset.transactions),
    [dataset.transactions]
  );

  useEffect(() => {
    if (selectedYear === 'all') return;
    if (availableYears.length === 0 || !availableYears.includes(selectedYear)) {
      setSelectedYear('all');
    }
  }, [availableYears, selectedYear]);

  const yearFilteredTransactions = useMemo(
    () => filterTransactionsByYear(dataset.transactions, selectedYear),
    [dataset.transactions, selectedYear]
  );

  const yearFilteredFindings = useMemo(
    () =>
      filterFindingsByYear(dataset.findings, dataset.transactions, selectedYear),
    [dataset.findings, dataset.transactions, selectedYear]
  );

  const yearFilteredDocuments = useMemo(() => {
    if (selectedYear === 'all') return dataset.documents;
    return dataset.documents.filter(
      (d) =>
        yearFilteredTransactions.some(
          (t) => t.sourceRef === d.fileName || t.id.startsWith(`${d.id}-`)
        ) || d.periodLabel.includes(selectedYear)
    );
  }, [dataset.documents, selectedYear, yearFilteredTransactions]);

  const metrics = useMemo(
    () =>
      computeAuditMetrics(
        yearFilteredTransactions,
        yearFilteredFindings,
        yearFilteredDocuments,
        peopleProfiles
      ),
    [
      yearFilteredTransactions,
      yearFilteredFindings,
      yearFilteredDocuments,
      peopleProfiles,
    ]
  );

  const isSampleActive = useMemo(
    () => dataset.documents.some((d) => d.isSample),
    [dataset.documents]
  );

  const selectedPersonaMeta =
    BITMOJI_PERSONAS.find((p) => p.id === coachPersona) ?? BITMOJI_PERSONAS[0];

  const handleAuditEmailText = async (emailText: string) => {
    const trimmed = emailText.trim();
    if (!trimmed) return;
    const blob = new Blob([trimmed], { type: 'text/plain' });
    const file = new File(
      [blob],
      `Pasted_Email_SMS_Alerts_${new Date().toISOString().slice(0, 10)}.txt`,
      { type: 'text/plain' }
    );
    await handleUploadFiles([file]);
  };

  const mergeAuditResult = (payload: {
    document: StatementDocument | null;
    transactions: AuditDataset['transactions'];
    findings: AuditDataset['findings'];
  }) => {
    setDataset((prev) => {
      const replacedDocIds = new Set(
        payload.document
          ? prev.documents
              .filter((d) => !d.isSample && d.fileName === payload.document?.fileName)
              .map((d) => d.id)
          : []
      );

      const baseDocs = prev.documents.filter(
        (d) => !d.isSample && !replacedDocIds.has(d.id)
      );
      const baseTx = prev.transactions.filter(
        (t) =>
          !t.id.startsWith('sample-') &&
          !Array.from(replacedDocIds).some((id) => t.id.startsWith(`${id}-`))
      );
      const baseFindings = prev.findings.filter(
        (f) =>
          !f.id.startsWith('sample-') &&
          !Array.from(replacedDocIds).some((id) => f.id.startsWith(`${id}-`))
      );

      const mergedTx = detectSelfTransfers(
        linkGmailReceiptsToStatements([
          ...payload.transactions,
          ...baseTx,
        ])
      );

      return {
        documents: payload.document
          ? [payload.document, ...baseDocs]
          : baseDocs,
        transactions: mergedTx,
        findings: [...payload.findings, ...baseFindings],
      };
    });
  };

  const handleLoadSampleAudit = () => {
    setErrorMessage(null);
    setDataset(createSampleAuditDataset());
    setSelectedYear('all');
    setHighlightedTxIds(null);
    setLedgerCategoryFilter('All');
    setLedgerSearchQuery('');
    setActiveTab('overview');
    void trackAppEvent('sample_loaded', 'overview').catch(() => {});
  };

  const handleUploadFiles = async (filesInput: FileList | File[]) => {
    const files = Array.from(filesInput);
    if (files.length === 0) return;

    setIsUploadingStatement(true);
    setErrorMessage(null);

    let auditedCount = 0;
    try {
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        if (file.size > 20 * 1024 * 1024) {
          throw new Error(
            `${file.name} exceeds the 20 MB maximum file size limit.`
          );
        }

        setUploadProgressLabel(
          `Auditing ${file.name} locally (${i + 1} of ${files.length})...`
        );
        const data = await auditFileLocallyInBrowser(file);
        mergeAuditResult(data);
        auditedCount += 1;
      }

      if (auditedCount > 0) {
        void trackAppEvent('statement_audit', activeTab).catch(() => {});
        if (activeTab === 'intake') {
          setActiveTab('overview');
        }
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Statement audit failed.'
      );
    } finally {
      setIsUploadingStatement(false);
      setUploadProgressLabel(null);
    }
  };

  const handleInspectFinding = (finding: AuditFinding) => {
    setHighlightedTxIds(
      finding.relatedTransactionIds.length > 0
        ? finding.relatedTransactionIds
        : null
    );
    setLedgerCategoryFilter('All');
    setLedgerSearchQuery('');
    setActiveTab('ledger');
  };

  const handleUpdateFindingStatus = (findingId: string, status: ReviewStatus) => {
    setDataset((prev) => ({
      ...prev,
      findings: prev.findings.map((f) =>
        f.id === findingId ? { ...f, reviewStatus: status } : f
      ),
    }));
  };

  const handleSelectCategoryFromOverview = (category: TransactionCategory) => {
    setHighlightedTxIds(null);
    setLedgerCategoryFilter(category);
    setLedgerSearchQuery('');
    setActiveTab('ledger');
  };

  const handleSearchRecipientInLedger = (query: string) => {
    setHighlightedTxIds(null);
    setLedgerCategoryFilter('All');
    setLedgerSearchQuery(query);
    setActiveTab('ledger');
  };

  const handleUpdateTransactionCategory = (
    txId: string,
    category: TransactionCategory
  ) => {
    setDataset((prev) => ({
      ...prev,
      transactions: prev.transactions.map((t) =>
        t.id === txId ? { ...t, category } : t
      ),
    }));
  };

  const handleUpdateTransactionTaxTag = (txId: string, taxTag: TaxTag) => {
    setDataset((prev) => ({
      ...prev,
      transactions: prev.transactions.map((t) =>
        t.id === txId ? { ...t, taxTag } : t
      ),
    }));
  };

  const handleBulkUpdateTransactionTaxTag = (
    txIds: string[],
    taxTag: TaxTag
  ) => {
    const idSet = new Set(txIds);
    setDataset((prev) => ({
      ...prev,
      transactions: prev.transactions.map((t) =>
        idSet.has(t.id) ? { ...t, taxTag } : t
      ),
    }));
  };

  const handleToggleSelfTransfer = (txId: string) => {
    setDataset((prev) => ({
      ...prev,
      transactions: prev.transactions.map((t) => {
        if (t.id !== txId) return t;
        const nextFlag = !t.isSelfTransfer;
        return {
          ...t,
          isSelfTransfer: nextFlag,
          flagReason: nextFlag
            ? t.flagReason ?? 'Marked as internal / self-transfer (excluded from spend & income totals)'
            : t.flagReason?.includes('self-transfer') || t.flagReason?.includes('Internal')
            ? undefined
            : t.flagReason,
        };
      }),
    }));
  };

  const handleRemoveDocument = (docId: string) => {
    setDataset((prev) => {
      const prefix = `${docId}-`;
      return {
        documents: prev.documents.filter((d) => d.id !== docId),
        transactions: prev.transactions.filter((t) => !t.id.startsWith(prefix)),
        findings: prev.findings.filter((f) => !f.id.startsWith(prefix)),
      };
    });
  };

  const handleResetWorkspace = () => {
    clearTempAuditSession();
    setDataset({ documents: [], transactions: [], findings: [] });
    setSelectedYear('all');
    setHighlightedTxIds(null);
    setLedgerCategoryFilter('All');
    setLedgerSearchQuery('');
    setErrorMessage(null);
    setSessionNotice(null);
    setIsMobileSessionOpen(false);
    setActiveTab('overview');
  };

  const handleSavePersonProfile = (input: {
    id?: string;
    displayName: string;
    aliases: string[];
    relationship: PersonRelationshipTag;
    notes?: string;
    entityType?: 'person' | 'merchant';
  }) => {
    const cleanAliases = Array.from(
      new Set(input.aliases.map((a) => a.trim()).filter(Boolean))
    );
    setPeopleProfiles((prev) => {
      if (input.id && prev.some((p) => p.id === input.id)) {
        return prev.map((p) =>
          p.id === input.id
            ? {
                ...p,
                displayName: input.displayName.trim(),
                aliases: cleanAliases,
                relationship: input.relationship,
                notes: input.notes,
                entityType: input.entityType ?? p.entityType,
              }
            : p
        );
      }
      const next: PersonProfile = {
        id: input.id || `person-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        displayName: input.displayName.trim(),
        aliases: cleanAliases,
        relationship: input.relationship,
        notes: input.notes,
        entityType: input.entityType,
        createdAt: new Date().toISOString(),
      };
      return [next, ...prev];
    });
  };

  const handleMergePersonEntries = (params: {
    displayName: string;
    aliases: string[];
    relationship: PersonRelationshipTag;
    notes?: string;
    entityType?: 'person' | 'merchant';
    existingProfileIds: string[];
  }) => {
    const cleanAliases = Array.from(
      new Set(params.aliases.map((a) => a.trim()).filter(Boolean))
    );
    const keepId =
      params.existingProfileIds[0] ||
      `person-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const removeIds = new Set(params.existingProfileIds.slice(1));

    setPeopleProfiles((prev) => {
      const remaining = prev.filter((p) => !removeIds.has(p.id));
      const existing = remaining.find((p) => p.id === keepId);
      const mergedProfile: PersonProfile = {
        id: keepId,
        displayName: params.displayName.trim(),
        aliases: cleanAliases,
        relationship: params.relationship,
        notes: params.notes,
        entityType: params.entityType,
        createdAt: existing?.createdAt ?? new Date().toISOString(),
      };
      if (existing) {
        return remaining.map((p) => (p.id === keepId ? mergedProfile : p));
      }
      return [mergedProfile, ...remaining];
    });
    setSessionNotice(`Merged ${cleanAliases.length} name variations under "${params.displayName.trim()}".`);
  };

  const handleSplitPersonAlias = (profileId: string, aliasToRemove: string) => {
    setPeopleProfiles((prev) =>
      prev.flatMap((p) => {
        if (p.id !== profileId) return [p];
        const nextAliases = p.aliases.filter((a) => a !== aliasToRemove);
        if (nextAliases.length === 0) return [];
        return [{ ...p, aliases: nextAliases }];
      })
    );
  };

  const handleDeletePersonProfile = (profileId: string) => {
    setPeopleProfiles((prev) => prev.filter((p) => p.id !== profileId));
  };

  const handleOpenPeopleDirectory = (query?: string) => {
    setPeopleSearchQuery(query ?? '');
    setActiveTab('people');
  };

  const handleExportWorkspaceBackup = () => {
    if (!hasData) return;
    exportWorkspaceBackupToFile({
      dataset,
      budgetPrefs,
      selectedYear,
      coachPersona,
      peopleProfiles,
    });
    void trackAppEvent('backup_exported', activeTab).catch(() => {});
    setSessionNotice('Workspace backup downloaded. Import this file on any device to continue.');
  };

  const handleRestoreWorkspaceBackup = async (file: File) => {
    setErrorMessage(null);
    try {
      const text = await file.text();
      const restored = parseWorkspaceBackupFile(text);
      setDataset(restored.dataset);
      setBudgetPrefs(restored.budgetPrefs);
      setSelectedYear(restored.selectedYear);
      if (restored.coachPersona) {
        setCoachPersona(restored.coachPersona);
      }
      if (restored.peopleProfiles) {
        setPeopleProfiles(restored.peopleProfiles);
      }
      setHighlightedTxIds(null);
      setLedgerCategoryFilter('All');
      setLedgerSearchQuery('');
      setPeopleSearchQuery('');
      setIsMobileSessionOpen(false);
      setActiveTab('overview');
      setSessionNotice(
        `Restored ${restored.dataset.documents.length} source${
          restored.dataset.documents.length === 1 ? '' : 's'
        } and ${restored.dataset.transactions.length} transactions on this device.`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Could not restore the workspace backup file.'
      );
    }
  };

  const handleExportPdfReport = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    setErrorMessage(null);
    try {
      await exportAuditReportToPdf({
        metrics,
        documents: yearFilteredDocuments,
        findings: yearFilteredFindings,
        transactions: yearFilteredTransactions,
        selectedYear,
        budgetPrefs,
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to generate the PDF audit report.'
      );
    } finally {
      setIsExportingPdf(false);
    }
  };

  const hasData = dataset.documents.length > 0 || dataset.transactions.length > 0;

  const navItems: Array<{
    id: NavTab;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
    count?: number;
  }> = [
    {
      id: 'overview',
      label: 'Money Pulse',
      shortLabel: 'Pulse',
      icon: <LayoutDashboard className="h-4 w-4" />,
    },
    {
      id: 'findings',
      label: 'Review Queue',
      shortLabel: 'Review',
      icon: <ShieldAlert className="h-4 w-4" />,
      count: metrics.pendingReviewCount || yearFilteredFindings.length || undefined,
    },
    {
      id: 'people',
      label: 'People Directory',
      shortLabel: 'People',
      icon: <Users className="h-4 w-4" />,
      count: peopleProfiles.length || undefined,
    },
    {
      id: 'ledger',
      label: 'Activity',
      shortLabel: 'Activity',
      icon: <TableProperties className="h-4 w-4" />,
      count: yearFilteredTransactions.length || undefined,
    },
    {
      id: 'intake',
      label: 'Upload & Emails',
      shortLabel: 'Upload',
      icon: <Inbox className="h-4 w-4" />,
    },
    {
      id: 'inquiry',
      label: 'Ask Analyst',
      shortLabel: 'Analyst',
      icon: <MessageSquareText className="h-4 w-4" />,
    },
  ];

  if (isAdminRoute) {
    return (
      <AdminAnalyticsView
        onExitAdmin={() => {
          window.history.pushState(null, '', '/');
          setIsAdminRoute(false);
        }}
      />
    );
  }

  return (
    <div className="flex min-h-screen overflow-x-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <input
        ref={restoreBackupRef}
        type="file"
        accept=".json,application/json"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void handleRestoreWorkspaceBackup(file);
            e.target.value = '';
          }
        }}
        className="hidden"
      />

      {/* Desktop Sidebar */}
      <aside className="hidden w-[256px] shrink-0 border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:block">
        <div className="sticky top-0 flex h-screen flex-col justify-between overflow-y-auto px-4 py-5">
          <div className="flex flex-col gap-6">
            <div className="flex items-center gap-2.5 px-2">
              <svg
                width="26"
                height="26"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
                className="shrink-0"
              >
                <rect
                  width="24"
                  height="24"
                  rx="7"
                  className="fill-slate-900 dark:fill-blue-600"
                />
                <path
                  d="M7 16V10M12 16V7M17 16V12"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
              <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
                Meridian Audit
              </span>
            </div>

            <nav className="flex flex-col gap-1" aria-label="Primary Navigation">
              {navItems.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`flex min-h-[40px] items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-slate-900 text-white dark:bg-blue-600'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      {item.icon}
                      <span>{item.label}</span>
                    </span>
                    {item.count !== undefined && (
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          isActive
                            ? 'text-slate-300 dark:text-blue-100'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex flex-col gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            {/* Bitmoji Coach Persona Picker */}
            <div className="px-1">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Your Audit Buddy
              </p>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {BITMOJI_PERSONAS.map((persona) => {
                  const selected = coachPersona === persona.id;
                  return (
                    <button
                      key={persona.id}
                      type="button"
                      onClick={() => setCoachPersona(persona.id)}
                      className={`flex flex-col items-center gap-1 rounded-xl border p-1.5 text-[11px] transition-colors ${
                        selected
                          ? 'border-blue-600 bg-blue-50/80 font-semibold text-blue-900 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-200'
                          : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400'
                      }`}
                    >
                      <BitmojiAvatar
                        persona={persona.id}
                        mood={persona.defaultMood}
                        size="sm"
                        alt={persona.name}
                      />
                      <span className="truncate max-w-full">{persona.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="px-2 text-xs text-slate-500 dark:text-slate-400">
              <p className="font-medium text-slate-700 dark:text-slate-200">
                {isSampleActive ? 'Sample Audit Preview' : 'Private Browser Session'}
              </p>
              <p className="mt-0.5 font-mono tabular-nums">
                {yearFilteredDocuments.length} source
                {yearFilteredDocuments.length === 1 ? '' : 's'} ·{' '}
                {yearFilteredTransactions.length} txns
                {selectedYear !== 'all' ? ` (${selectedYear})` : ''}
              </p>
              <p className="mt-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                Isolated per device · backup portable
              </p>
            </div>

            {/* Cross-device portable backup & restore */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={!hasData}
                onClick={handleExportWorkspaceBackup}
                title="Download workspace backup to move to another device"
                className="flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                <span>Backup</span>
              </button>
              <button
                type="button"
                onClick={() => restoreBackupRef.current?.click()}
                title="Restore a workspace backup from another device"
                className="flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <FolderUp className="h-3.5 w-3.5 shrink-0" />
                <span>Restore</span>
              </button>
            </div>

            {hasData && (
              <button
                type="button"
                onClick={handleResetWorkspace}
                className="flex min-h-[38px] items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {isSampleActive ? 'Exit Sample Mode' : 'Clear Session'}
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col pb-14 lg:pb-0">
        {/* Top Bar Contract */}
        <header className="sticky top-0 z-30 flex h-12 items-center justify-between gap-2 border-b border-slate-200 bg-white/90 px-3 backdrop-blur-md sm:h-14 sm:gap-4 sm:px-6 lg:px-8 dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0 lg:hidden"
            >
              <rect
                width="24"
                height="24"
                rx="7"
                className="fill-slate-900 dark:fill-blue-600"
              />
              <path
                d="M7 16V10M12 16V7M17 16V12"
                stroke="#FFFFFF"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            <span className="hidden font-medium text-slate-500 sm:inline dark:text-slate-400 whitespace-nowrap shrink-0">
              Meridian Audit
            </span>
            <span className="hidden text-slate-300 sm:inline dark:text-slate-700" aria-hidden="true">
              /
            </span>
            <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
              {TAB_LABELS[activeTab]}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsMobileSessionOpen(true)}
              aria-label="Device backup and buddy settings"
              title="Backup, Restore & Audit Buddy"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 sm:h-9 sm:w-9 lg:hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setPrivacyBlurred((prev) => !prev)}
              aria-label={privacyBlurred ? 'Show financial amounts' : 'Hide financial amounts'}
              title={privacyBlurred ? 'Show amounts' : 'Hide amounts (Privacy Blur)'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 sm:h-9 sm:w-9 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
            >
              {privacyBlurred ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsDarkMode((prev) => !prev)}
              aria-label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDarkMode ? 'Light mode' : 'Dark mode'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 sm:h-9 sm:w-9 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
            >
              {isDarkMode ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            <input
              ref={quickUploadRef}
              type="file"
              accept=".pdf,.csv,.txt,.eml,application/pdf,text/csv,text/plain,message/rfc822"
              multiple
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void handleUploadFiles(e.target.files);
                  e.target.value = '';
                }
              }}
              className="hidden"
            />
            {hasData && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setWrappedConfig({
                      granularity: selectedYear !== 'all' ? 'yearly' : 'monthly',
                      periodKey: selectedYear !== 'all' ? selectedYear : undefined,
                    });
                    setIsWrappedOpen(true);
                    void trackAppEvent('wrapped_opened', activeTab).catch(() => {});
                  }}
                  aria-label="Open Money Wrapped"
                  title="Open Monthly or Yearly Money Wrapped"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-100 sm:h-9 sm:px-3 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/60 whitespace-nowrap shrink-0"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Wrapped</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportPdfReport()}
                  disabled={isExportingPdf}
                  aria-label="Export Audit PDF Report"
                  title="Download Audit Summary & Findings PDF"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-60 sm:h-9 sm:px-3 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  {isExportingPdf ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileDown className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden md:inline">
                    {isExportingPdf ? 'Exporting...' : 'Export PDF'}
                  </span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => quickUploadRef.current?.click()}
              disabled={isUploadingStatement}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-2.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60 sm:h-9 sm:px-3.5 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {isUploadingStatement ? 'Auditing...' : 'Upload Statement'}
              </span>
              <span className="sm:hidden">Upload</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="mx-auto w-full max-w-[1280px] flex-1 px-3 py-4 sm:px-6 sm:py-6 lg:px-8">
          {sessionNotice && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-2.5 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
              <span>{sessionNotice}</span>
              <button
                type="button"
                onClick={() => setSessionNotice(null)}
                aria-label="Dismiss notice"
                className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50/90 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                <span>{errorMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                aria-label="Dismiss error"
                className="rounded-lg p-1 text-red-600 hover:bg-red-100 dark:text-red-300 dark:hover:bg-red-900/50"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {isUploadingStatement && hasData && activeTab !== 'intake' && (
            <div
              aria-live="polite"
              className="mb-6 flex items-center gap-2.5 rounded-2xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs font-medium text-slate-900 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-slate-100"
            >
              <Loader2 className="h-4 w-4 animate-spin text-blue-700 dark:text-blue-400" />
              <span>{uploadProgressLabel || 'Auditing statement...'}</span>
            </div>
          )}

          {isSampleActive && (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-slate-800 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-slate-200">
              <span>
                You are viewing a sample 2025–2026 audit. Upload your own PDF statements or paste bank emails anytime to replace this preview.
              </span>
              <button
                type="button"
                onClick={handleResetWorkspace}
                className="font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap shrink-0"
              >
                Exit Sample
              </button>
            </div>
          )}

          {hasData &&
            selectedYear !== 'all' &&
            (activeTab === 'findings' || activeTab === 'inquiry') && (
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                <span>
                  Viewing data filtered to{' '}
                  <strong className="font-mono text-slate-900 dark:text-white">
                    {selectedYear}
                  </strong>
                  .
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedYear('all')}
                  className="font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap shrink-0"
                >
                  Show All Years
                </button>
              </div>
            )}

          {activeTab === 'overview' && (
            <>
              {!hasData ? (
                <div className="flex flex-col gap-6">
                  {/* Editorial Split Hero with Bitmoji Financial Coach & Illustrated Desk */}
                  <section className="grid grid-cols-1 gap-6 rounded-2xl border border-slate-200 bg-white p-6 lg:grid-cols-12 items-stretch dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex flex-col justify-between gap-5 lg:col-span-6">
                      <div className="flex flex-col gap-3">
                        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl [text-wrap:balance] dark:text-slate-100">
                          See where every naira goes—and catch what your bank missed
                        </h1>
                        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                          Upload PDF bank statements, CSV exports, or bank alert emails to spot duplicate charges, hidden fees, silent subscription hikes, and exact transfer counts per person—saved temporarily in your browser without signing in.
                        </p>
                      </div>

                      <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
                        <BitmojiAvatar
                          persona={coachPersona}
                          mood="welcome"
                          size="md"
                          alt={`${selectedPersonaMeta.name} bitmoji financial coach`}
                        />
                        <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {selectedPersonaMeta.name} ({selectedPersonaMeta.role}):{' '}
                          </span>
                          &ldquo;Drop a statement PDF or try the sample audit—I&apos;ll flag double charges, bank fees, and subscription hikes in seconds, and your session stays safe if you refresh.&rdquo;
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={handleLoadSampleAudit}
                          className="inline-flex h-10 items-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
                        >
                          <Play className="h-3.5 w-3.5" />
                          Explore Sample Audit
                        </button>
                        <button
                          type="button"
                          onClick={() => quickUploadRef.current?.click()}
                          disabled={isUploadingStatement}
                          className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          Upload Statement PDF
                        </button>
                      </div>
                    </div>

                    <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100 aspect-[16/9] lg:col-span-6 lg:aspect-auto lg:min-h-[260px] dark:border-slate-800 dark:bg-slate-800">
                      <EditorialAsset
                        src={GENERATED_ASSETS.heroAuditDesk}
                        alt="Editorial illustration of a sunlit desk with bank statement, receipt app, and magnifying glass"
                        fallbackVariant="hero"
                        fallbackTitle="Statement & Receipt Audit"
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/75 via-slate-950/30 to-transparent px-4 py-3 text-xs text-white">
                        <span>Duplicate detector · Transfer counter · Fee radar</span>
                      </div>
                    </div>
                  </section>

                  {/* 3-Step Visual Journey Strip */}
                  <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        01. Upload Statements
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        Drop checking, savings, or credit card PDFs and CSV exports with automatic balance checks.
                      </p>
                    </div>
                    <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        02. Paste Bank Emails, SMS & WhatsApp Alerts
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        Drop saved `.eml` files or paste OPay, PalmPay, Kuda, and bank SMS alerts without needing any sign-in.
                      </p>
                    </div>
                    <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        03. Budgets, Tax Tags & Dispute Letters
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        Track payday budgets, tag business expenses, generate CBN dispute letters, and export PDFs.
                      </p>
                    </div>
                  </section>

                  <IntakePanel
                    coachPersona={coachPersona}
                    onUploadFiles={handleUploadFiles}
                    onAuditEmailText={handleAuditEmailText}
                    isUploadingStatement={isUploadingStatement}
                    uploadProgressLabel={uploadProgressLabel}
                    errorMessage={null}
                  />
                </div>
              ) : (
                <div className="flex flex-col gap-6">
                  <OverviewView
                    metrics={metrics}
                    documents={yearFilteredDocuments}
                    findings={yearFilteredFindings}
                    transactions={yearFilteredTransactions}
                    peopleProfiles={peopleProfiles}
                    availableYears={availableYears}
                    selectedYear={selectedYear}
                    onSelectYear={setSelectedYear}
                    budgetPrefs={budgetPrefs}
                    onUpdateBudgetPrefs={setBudgetPrefs}
                    privacyBlurred={privacyBlurred}
                    coachPersona={coachPersona}
                    onSelectCategory={handleSelectCategoryFromOverview}
                    onSearchRecipientInLedger={handleSearchRecipientInLedger}
                    onOpenPeopleDirectory={handleOpenPeopleDirectory}
                    onInspectFinding={handleInspectFinding}
                    onOpenFindingsTab={() => setActiveTab('findings')}
                    onOpenLedgerTab={() => setActiveTab('ledger')}
                    onOpenInquiryTab={() => setActiveTab('inquiry')}
                    onRemoveDocument={handleRemoveDocument}
                    onExportPdf={() => void handleExportPdfReport()}
                    isExportingPdf={isExportingPdf}
                    onOpenWrapped={(granularity, periodKey) => {
                      setWrappedConfig({ granularity, periodKey });
                      setIsWrappedOpen(true);
                      void trackAppEvent('wrapped_opened', 'overview').catch(() => {});
                    }}
                  />
                </div>
              )}
            </>
          )}

          {activeTab === 'intake' && (
            <div className="flex flex-col gap-6">
              <div>
                <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  Upload Statements & Bank Emails
                </h1>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Add PDF bank statements, CSV exports, `.eml` files, or paste bank alerts—automatically saved in temporary browser storage
                </p>
              </div>
              <IntakePanel
                coachPersona={coachPersona}
                onUploadFiles={handleUploadFiles}
                onAuditEmailText={handleAuditEmailText}
                isUploadingStatement={isUploadingStatement}
                uploadProgressLabel={uploadProgressLabel}
                onLoadSampleAudit={handleLoadSampleAudit}
                showSampleBanner={!hasData}
                errorMessage={null}
              />
            </div>
          )}

          {activeTab === 'findings' && (
            <FindingsView
              findings={yearFilteredFindings}
              primaryCurrency={metrics.primaryCurrency}
              privacyBlurred={privacyBlurred}
              onInspectFinding={handleInspectFinding}
              onUpdateFindingStatus={handleUpdateFindingStatus}
              onExportPdf={() => void handleExportPdfReport()}
              isExportingPdf={isExportingPdf}
            />
          )}

          {activeTab === 'people' && (
            <PeopleDirectoryView
              transactions={yearFilteredTransactions}
              peopleProfiles={peopleProfiles}
              primaryCurrency={metrics.primaryCurrency}
              selectedYear={selectedYear}
              privacyBlurred={privacyBlurred}
              initialSearchQuery={peopleSearchQuery}
              onSaveProfile={handleSavePersonProfile}
              onMergeEntries={handleMergePersonEntries}
              onSplitAlias={handleSplitPersonAlias}
              onDeleteProfile={handleDeletePersonProfile}
              onOpenInLedger={handleSearchRecipientInLedger}
            />
          )}

          {activeTab === 'ledger' && (
            <LedgerView
              transactions={yearFilteredTransactions}
              peopleProfiles={peopleProfiles}
              initialCategoryFilter={ledgerCategoryFilter}
              initialSearchQuery={ledgerSearchQuery}
              availableYears={availableYears}
              selectedYear={selectedYear}
              onSelectYear={setSelectedYear}
              highlightedIds={highlightedTxIds}
              privacyBlurred={privacyBlurred}
              onClearHighlightedIds={() => setHighlightedTxIds(null)}
              onUpdateCategory={handleUpdateTransactionCategory}
              onUpdateTaxTag={handleUpdateTransactionTaxTag}
              onBulkUpdateTaxTag={handleBulkUpdateTransactionTaxTag}
              onToggleSelfTransfer={handleToggleSelfTransfer}
            />
          )}

          {activeTab === 'inquiry' && (
            <AnalystInquiryView
              metrics={metrics}
              documents={yearFilteredDocuments}
              findings={yearFilteredFindings}
              transactions={yearFilteredTransactions}
              budgetPrefs={budgetPrefs}
              peopleProfiles={peopleProfiles}
              coachPersona={coachPersona}
              onQuestionAsked={() =>
                void trackAppEvent('analyst_ask', 'inquiry').catch(() => {})
              }
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Tab Bar (Thumb Zone) */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid h-12 grid-cols-6 items-center border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden dark:border-slate-800 dark:bg-slate-900/95"
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex h-full flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                isActive
                  ? 'text-blue-700 dark:text-blue-400'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {item.icon}
              <span className="truncate max-w-[60px]">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile & Tablet Session, Cross-Device Backup & Audit Buddy Sheet */}
      {isMobileSessionOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Device Backup & Audit Buddy Settings"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4 lg:hidden"
        >
          <div className="flex max-h-[88dvh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-5 shadow-xl sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Device Session &amp; Buddy
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Private per device · carry backups between phone &amp; laptop
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileSessionOpen(false)}
                aria-label="Close session settings"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Your Audit Buddy
              </p>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {BITMOJI_PERSONAS.map((persona) => {
                  const selected = coachPersona === persona.id;
                  return (
                    <button
                      key={persona.id}
                      type="button"
                      onClick={() => setCoachPersona(persona.id)}
                      className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-xs transition-colors ${
                        selected
                          ? 'border-blue-600 bg-blue-50/80 font-semibold text-blue-900 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-200'
                          : 'border-slate-200 bg-slate-50/70 text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400'
                      }`}
                    >
                      <BitmojiAvatar
                        persona={persona.id}
                        mood={persona.defaultMood}
                        size="sm"
                        alt={persona.name}
                      />
                      <span>{persona.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-800/40">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                Move Workspace Across Devices
              </p>
              <p className="leading-relaxed text-slate-600 dark:text-slate-400">
                Each user&apos;s statements stay isolated in their own browser. Save a backup file to continue seamlessly on another phone, tablet, or desktop without signing in.
              </p>
              <div className="mt-1 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!hasData}
                  onClick={handleExportWorkspaceBackup}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-45 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  <Download className="h-3.5 w-3.5" />
                  Save Backup
                </button>
                <button
                  type="button"
                  onClick={() => restoreBackupRef.current?.click()}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <FolderUp className="h-3.5 w-3.5" />
                  Restore File
                </button>
              </div>
            </div>

            {hasData && (
              <button
                type="button"
                onClick={handleResetWorkspace}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50/70 px-4 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {isSampleActive ? 'Exit Sample Mode' : 'Clear This Browser Session'}
              </button>
            )}
          </div>
        </div>
      )}

      <MoneyWrappedModal
        isOpen={isWrappedOpen}
        onClose={() => setIsWrappedOpen(false)}
        transactions={dataset.transactions}
        findings={dataset.findings}
        documents={dataset.documents}
        initialGranularity={wrappedConfig.granularity}
        initialPeriodKey={wrappedConfig.periodKey}
        coachPersona={coachPersona}
        privacyBlurred={privacyBlurred}
        onInspectPeriodInLedger={(periodKey, granularity) => {
          setHighlightedTxIds(null);
          setLedgerCategoryFilter('All');
          if (granularity === 'yearly' && /^\d{4}$/.test(periodKey)) {
            setSelectedYear(periodKey);
            setLedgerSearchQuery('');
          } else if (granularity === 'monthly' && /^\d{4}-\d{2}$/.test(periodKey)) {
            setSelectedYear(periodKey.slice(0, 4));
            setLedgerSearchQuery(periodKey);
          } else {
            setSelectedYear('all');
            setLedgerSearchQuery('');
          }
          setActiveTab('ledger');
        }}
      />
    </div>
  );
}
