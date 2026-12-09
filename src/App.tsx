import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard,
  ShieldAlert,
  TableProperties,
  Inbox,
  MessageSquareText,
  Upload,
  LogOut,
  RotateCcw,
  Eye,
  EyeOff,
  Sun,
  Moon,
  AlertCircle,
  Loader2,
  X,
  Play,
} from 'lucide-react';
import {
  clearAccessToken,
  directGoogleSignIn,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
  PopupBlockedError,
  type AuthUserInfo,
} from './lib/firebaseAuth';
import {
  computeAuditMetrics,
  extractAvailableYears,
  filterFindingsByYear,
  filterTransactionsByYear,
  linkGmailReceiptsToStatements,
} from './lib/auditAnalytics';
import { createSampleAuditDataset } from './lib/sampleAuditData';
import type {
  AuditDataset,
  AuditFinding,
  GmailDiscoveredAttachment,
  ReviewStatus,
  StatementDocument,
  TransactionCategory,
} from './types/audit';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { IntakePanel } from './components/IntakePanel';
import { OverviewView } from './components/OverviewView';
import { FindingsView } from './components/FindingsView';
import { LedgerView } from './components/LedgerView';
import { AnalystInquiryView } from './components/AnalystInquiryView';
import { EditorialAsset, GENERATED_ASSETS } from './components/EditorialAsset';
import {
  BITMOJI_PERSONAS,
  BitmojiAvatar,
  type BitmojiPersonaId,
} from './components/BitmojiCoach';

type NavTab = 'overview' | 'findings' | 'ledger' | 'intake' | 'inquiry';

const TAB_LABELS: Record<NavTab, string> = {
  overview: 'Money Pulse',
  findings: 'Review Queue',
  ledger: 'Activity',
  intake: 'Connect & Upload',
  inquiry: 'Ask Analyst',
};

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error(`Unable to read ${file.name}.`));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error(`Failed reading ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

function inferMimeType(file: File): string {
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    return 'application/pdf';
  }
  if (file.type === 'text/csv' || file.name.toLowerCase().endsWith('.csv')) {
    return 'text/csv';
  }
  return 'text/plain';
}

async function parseApiJson<T extends { error?: string }>(res: Response): Promise<T> {
  const raw = await res.text();
  try {
    return JSON.parse(raw) as T;
  } catch {
    return {
      error: res.ok
        ? 'Received an invalid response format from the server.'
        : `Request failed with status ${res.status}. Please try again.`,
    } as T;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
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

  // Auth & Gmail in-memory token state
  const [user, setUser] = useState<AuthUserInfo | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(() =>
    getAccessToken()
  );
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [popupBlocked, setPopupBlocked] = useState(false);

  // Audit dataset
  const [dataset, setDataset] = useState<AuditDataset>({
    documents: [],
    transactions: [],
    findings: [],
  });
  const [discoveredAttachments, setDiscoveredAttachments] = useState<
    GmailDiscoveredAttachment[]
  >([]);

  // Operation state
  const [isUploadingStatement, setIsUploadingStatement] = useState(false);
  const [uploadProgressLabel, setUploadProgressLabel] = useState<string | null>(
    null
  );
  const [isScanningGmail, setIsScanningGmail] = useState(false);
  const [gmailScanSummary, setGmailScanSummary] = useState<string | null>(null);
  const [auditingAttachmentId, setAuditingAttachmentId] = useState<string | null>(
    null
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Ledger cross-filtering & year selection
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [ledgerCategoryFilter, setLedgerCategoryFilter] = useState<
    TransactionCategory | 'All'
  >('All');
  const [ledgerSearchQuery, setLedgerSearchQuery] = useState<string>('');
  const [highlightedTxIds, setHighlightedTxIds] = useState<string[] | null>(null);

  const quickUploadRef = useRef<HTMLInputElement | null>(null);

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

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, token) => {
        setUser(signedInUser);
        setAccessToken(token);
      },
      (existingUser) => {
        setUser(existingUser);
        setAccessToken(null);
      }
    );
    return () => unsubscribe();
  }, []);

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
        yearFilteredDocuments
      ),
    [yearFilteredTransactions, yearFilteredFindings, yearFilteredDocuments]
  );

  const isSampleActive = useMemo(
    () => dataset.documents.some((d) => d.isSample),
    [dataset.documents]
  );

  const selectedPersonaMeta =
    BITMOJI_PERSONAS.find((p) => p.id === coachPersona) ?? BITMOJI_PERSONAS[0];

  const handleGoogleSignIn = () => {
    const signInPromise = googleSignIn();
    setIsSigningIn(true);
    setErrorMessage(null);
    setPopupBlocked(false);

    signInPromise
      .then((result) => {
        setUser(result.user);
        setAccessToken(result.accessToken);
        setPopupBlocked(false);
      })
      .catch((err) => {
        if (err instanceof PopupBlockedError) {
          setPopupBlocked(true);
        }
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Google sign-in was cancelled or could not complete.'
        );
      })
      .finally(() => {
        setIsSigningIn(false);
      });
  };

  const handleDirectGoogleSignIn = () => {
    const signInPromise = directGoogleSignIn();
    setIsSigningIn(true);
    setErrorMessage(null);

    signInPromise
      .then((result) => {
        setUser(result.user);
        setAccessToken(result.accessToken);
        setPopupBlocked(false);
      })
      .catch((err) => {
        if (err instanceof PopupBlockedError) {
          setPopupBlocked(true);
        }
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Google sign-in was cancelled or could not complete.'
        );
      })
      .finally(() => {
        setIsSigningIn(false);
      });
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setAccessToken(null);
    setPopupBlocked(false);
    setGmailScanSummary(null);
    setDiscoveredAttachments([]);
  };

  const handleAuditEmailText = async (emailText: string) => {
    const trimmed = emailText.trim();
    if (!trimmed) return;
    const blob = new Blob([trimmed], { type: 'text/plain' });
    const file = new File(
      [blob],
      `Pasted_Email_Alerts_${new Date().toISOString().slice(0, 10)}.txt`,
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

      const mergedTx = linkGmailReceiptsToStatements([
        ...payload.transactions,
        ...baseTx,
      ]);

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
          `Auditing ${file.name} (${i + 1} of ${files.length})...`
        );
        const base64Data = await readFileAsBase64(file);
        const mimeType = inferMimeType(file);

        const res = await fetch('/api/audit/statement', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: file.name,
            mimeType,
            base64Data,
            sourceType: 'pdf_upload',
          }),
        });

        const data = await parseApiJson<{
          error?: string;
          document: StatementDocument | null;
          transactions: AuditDataset['transactions'];
          findings: AuditDataset['findings'];
        }>(res);
        if (!res.ok) {
          throw new Error(data.error || `Failed to audit ${file.name}.`);
        }

        mergeAuditResult(data);
        auditedCount += 1;
      }

      if (auditedCount > 0 && activeTab === 'intake') {
        setActiveTab('overview');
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

  const auditAttachmentBatch = async (
    attachmentsToAudit: GmailDiscoveredAttachment[],
    token: string,
    switchToOverviewWhenDone: boolean
  ): Promise<{ auditedCount: number; failedNames: string[] }> => {
    let auditedCount = 0;
    const failedNames: string[] = [];

    for (let i = 0; i < attachmentsToAudit.length; i += 1) {
      const att = attachmentsToAudit[i];
      const key = `${att.messageId}:${att.attachmentId}`;
      setAuditingAttachmentId(key);
      setUploadProgressLabel(
        `Auditing emailed statement ${i + 1} of ${attachmentsToAudit.length}: ${att.fileName}...`
      );

      const res = await fetch('/api/gmail/audit-attachment', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          messageId: att.messageId,
          attachmentId: att.attachmentId,
          fileName: att.fileName,
        }),
      });

      const data = await parseApiJson<{
        error?: string;
        document: StatementDocument | null;
        transactions: AuditDataset['transactions'];
        findings: AuditDataset['findings'];
      }>(res);

      if (res.status === 401) {
        clearAccessToken();
        setAccessToken(null);
        throw new Error(
          data.error || 'Gmail access expired. Please sign in with Google again.'
        );
      }

      if (!res.ok) {
        failedNames.push(att.fileName);
        continue;
      }

      mergeAuditResult(data);
      setDiscoveredAttachments((prev) =>
        prev.map((item) =>
          `${item.messageId}:${item.attachmentId}` === key
            ? { ...item, audited: true }
            : item
        )
      );
      auditedCount += 1;
    }

    if (auditedCount > 0 && switchToOverviewWhenDone) {
      setActiveTab('overview');
    }

    return { auditedCount, failedNames };
  };

  const handleScanGmail = async (
    query: string,
    maxResults: number,
    year: string,
    autoAuditPdfs: boolean
  ) => {
    const token = accessToken || getAccessToken();
    if (!token) {
      setErrorMessage('Please sign in with Google to scan your Gmail inbox.');
      return;
    }

    setIsScanningGmail(true);
    setErrorMessage(null);
    setGmailScanSummary(null);
    setUploadProgressLabel(
      year !== 'all'
        ? `Combing Gmail statements & receipts for ${year}...`
        : 'Combing Gmail inbox & statement PDFs across all years...'
    );

    try {
      const res = await fetch('/api/gmail/scan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ query, maxResults, year, combStatements: true }),
      });

      const data = await parseApiJson<{
        error?: string;
        scannedCount?: number;
        document: StatementDocument | null;
        transactions?: AuditDataset['transactions'];
        findings?: AuditDataset['findings'];
        attachments?: GmailDiscoveredAttachment[];
      }>(res);
      if (res.status === 401) {
        clearAccessToken();
        setAccessToken(null);
        throw new Error(
          data.error || 'Gmail access expired. Please sign in with Google again.'
        );
      }
      if (!res.ok) {
        throw new Error(data.error || 'Failed to scan Gmail inbox.');
      }

      mergeAuditResult({
        document: data.document,
        transactions: data.transactions ?? [],
        findings: data.findings ?? [],
      });

      const existingKeys = new Set(
        discoveredAttachments.map((a) => `${a.messageId}:${a.attachmentId}`)
      );
      const alreadyAuditedKeys = new Set(
        discoveredAttachments
          .filter((a) => a.audited)
          .map((a) => `${a.messageId}:${a.attachmentId}`)
      );
      const incomingAttachments = Array.isArray(data.attachments)
        ? (data.attachments as GmailDiscoveredAttachment[])
        : [];

      if (incomingAttachments.length > 0) {
        setDiscoveredAttachments((prev) => {
          const prevKeys = new Set(
            prev.map((a) => `${a.messageId}:${a.attachmentId}`)
          );
          const additions = incomingAttachments.filter(
            (a) => !prevKeys.has(`${a.messageId}:${a.attachmentId}`)
          );
          return [...additions, ...prev];
        });
      }

      let auditedPdfCount = 0;
      const failedPdfs: string[] = [];
      if (autoAuditPdfs && incomingAttachments.length > 0) {
        const toAudit = incomingAttachments.filter((a) => {
          const k = `${a.messageId}:${a.attachmentId}`;
          return !alreadyAuditedKeys.has(k) && (!existingKeys.has(k) || !a.audited);
        });
        if (toAudit.length > 0) {
          const batchResult = await auditAttachmentBatch(toAudit, token, false);
          auditedPdfCount = batchResult.auditedCount;
          failedPdfs.push(...batchResult.failedNames);
        }
      }

      if (year !== 'all') {
        setSelectedYear(year);
      }

      const txLen = (data.transactions ?? []).length;
      const attLen = incomingAttachments.length;
      const scannedCount = data.scannedCount ?? 0;
      setGmailScanSummary(
        `Combed ${scannedCount} email${scannedCount === 1 ? '' : 's'}: extracted ${txLen} email transaction${txLen === 1 ? '' : 's'}, discovered ${attLen} PDF statement${attLen === 1 ? '' : 's'}${
          auditedPdfCount > 0
            ? `, and automatically audited ${auditedPdfCount} PDF statement${auditedPdfCount === 1 ? '' : 's'}`
            : ''
        }.`
      );
      if (failedPdfs.length > 0) {
        setErrorMessage(
          `Some PDF attachments could not be audited automatically (${failedPdfs.join(', ')}). You can retry them below.`
        );
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Gmail scan failed.'
      );
    } finally {
      setIsScanningGmail(false);
      setAuditingAttachmentId(null);
      setUploadProgressLabel(null);
    }
  };

  const handleAuditAttachment = async (att: GmailDiscoveredAttachment) => {
    const token = accessToken || getAccessToken();
    if (!token) {
      setErrorMessage('Please sign in with Google to audit Gmail attachments.');
      return;
    }

    setErrorMessage(null);
    try {
      const { auditedCount, failedNames } = await auditAttachmentBatch(
        [att],
        token,
        true
      );
      if (auditedCount === 0 && failedNames.length > 0) {
        setErrorMessage(`Failed to audit ${att.fileName}.`);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not audit PDF attachment.'
      );
    } finally {
      setAuditingAttachmentId(null);
      setUploadProgressLabel(null);
    }
  };

  const handleAuditAllAttachments = async () => {
    const token = accessToken || getAccessToken();
    if (!token) {
      setErrorMessage('Please sign in with Google to audit Gmail attachments.');
      return;
    }

    const pending = discoveredAttachments.filter((a) => !a.audited);
    if (pending.length === 0) return;

    setErrorMessage(null);
    try {
      const { auditedCount, failedNames } = await auditAttachmentBatch(
        pending,
        token,
        false
      );
      if (failedNames.length > 0) {
        setErrorMessage(
          `Audited ${auditedCount} statement(s), but ${failedNames.join(', ')} could not be parsed.`
        );
      } else if (auditedCount > 0) {
        setGmailScanSummary(
          `Successfully audited ${auditedCount} emailed PDF statement${auditedCount === 1 ? '' : 's'}.`
        );
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Batch statement audit failed.'
      );
    } finally {
      setAuditingAttachmentId(null);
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
    setDataset({ documents: [], transactions: [], findings: [] });
    setSelectedYear('all');
    setHighlightedTxIds(null);
    setLedgerCategoryFilter('All');
    setLedgerSearchQuery('');
    setGmailScanSummary(null);
    setErrorMessage(null);
    setActiveTab('overview');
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
      id: 'ledger',
      label: 'Activity',
      shortLabel: 'Activity',
      icon: <TableProperties className="h-4 w-4" />,
      count: yearFilteredTransactions.length || undefined,
    },
    {
      id: 'intake',
      label: 'Connect & Upload',
      shortLabel: 'Connect',
      icon: <Inbox className="h-4 w-4" />,
    },
    {
      id: 'inquiry',
      label: 'Ask Analyst',
      shortLabel: 'Analyst',
      icon: <MessageSquareText className="h-4 w-4" />,
    },
  ];

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-[256px] shrink-0 border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:block">
        <div className="sticky top-0 flex h-screen flex-col justify-between px-4 py-5">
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
                {isSampleActive ? 'Sample Audit Preview' : 'Your Money Session'}
              </p>
              <p className="mt-0.5 font-mono tabular-nums">
                {yearFilteredDocuments.length} source
                {yearFilteredDocuments.length === 1 ? '' : 's'} ·{' '}
                {yearFilteredTransactions.length} txns
                {selectedYear !== 'all' ? ` (${selectedYear})` : ''}
              </p>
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
      <div className="flex min-w-0 flex-1 flex-col pb-16 lg:pb-0">
        {/* Top Bar Contract */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white/90 px-4 backdrop-blur-md sm:px-6 lg:px-8 dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex items-center gap-2 text-sm whitespace-nowrap shrink-0">
            <span className="font-semibold text-slate-900 dark:text-slate-100 lg:font-medium lg:text-slate-500 dark:lg:text-slate-400">
              Meridian Audit
            </span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              /
            </span>
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {TAB_LABELS[activeTab]}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPrivacyBlurred((prev) => !prev)}
              aria-label={privacyBlurred ? 'Show financial amounts' : 'Hide financial amounts'}
              title={privacyBlurred ? 'Show amounts' : 'Hide amounts (Privacy Blur)'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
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
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
            >
              {isDarkMode ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            {accessToken && user ? (
              <div className="hidden items-center gap-2 sm:flex">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.email}
                    referrerPolicy="no-referrer"
                    className="h-7 w-7 rounded-full border border-slate-200 object-cover dark:border-slate-700"
                  />
                ) : (
                  <BitmojiAvatar persona={coachPersona} size="sm" className="!h-7 !w-7 !rounded-full" />
                )}
                <span className="max-w-[140px] truncate text-xs text-slate-600 dark:text-slate-400">
                  {user.email}
                </span>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign out
                </button>
              </div>
            ) : (
              <div className="hidden md:block">
                <GoogleSignInButton
                  onClick={handleGoogleSignIn}
                  disabled={isSigningIn}
                  label={isSigningIn ? 'Connecting...' : 'Sign in with Google'}
                />
              </div>
            )}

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
            <button
              type="button"
              onClick={() => quickUploadRef.current?.click()}
              disabled={isUploadingStatement}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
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
        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {errorMessage && (
            <div
              role="alert"
              className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50/90 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                <span>{errorMessage}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {popupBlocked && (
                  <>
                    <button
                      type="button"
                      onClick={handleDirectGoogleSignIn}
                      className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
                    >
                      Try Direct Google Sign-In
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('intake')}
                      className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-800 hover:bg-red-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-300 whitespace-nowrap"
                    >
                      Paste Emails Instead
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setErrorMessage(null)}
                  aria-label="Dismiss error"
                  className="rounded-lg p-1 text-red-600 hover:bg-red-100 dark:text-red-300 dark:hover:bg-red-900/50"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {(isUploadingStatement || isScanningGmail || Boolean(auditingAttachmentId)) &&
            hasData &&
            activeTab !== 'intake' && (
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
                You are viewing a sample 2025–2026 audit. Upload your own PDF statements or connect Gmail anytime to replace this preview.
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
                          See where every dollar goes—and catch what your bank missed
                        </h1>
                        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                          Upload PDF bank statements or connect Gmail with read-only access to spot duplicate charges, hidden fees, silent subscription price hikes, and matched email receipts.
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
                          &ldquo;Drop a statement PDF or try the sample audit—I&apos;ll flag double charges, bank fees, and subscription hikes in seconds.&rdquo;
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
                        <span>Duplicate detector · Fee radar · Gmail receipt sync</span>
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
                        02. Link Gmail or Paste Alerts
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        Match order receipts to vague bank lines or pull emailed statement PDFs directly.
                      </p>
                    </div>
                    <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        03. Triage & Save Money
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        Review flagged leaks in seconds and copy pre-written bank dispute or fee-waiver notes.
                      </p>
                    </div>
                  </section>

                  <IntakePanel
                    user={user}
                    hasGmailToken={Boolean(accessToken)}
                    isSigningIn={isSigningIn}
                    popupBlocked={popupBlocked}
                    coachPersona={coachPersona}
                    onGoogleSignIn={handleGoogleSignIn}
                    onDirectGoogleSignIn={handleDirectGoogleSignIn}
                    onUploadFiles={handleUploadFiles}
                    onAuditEmailText={handleAuditEmailText}
                    isUploadingStatement={isUploadingStatement}
                    uploadProgressLabel={uploadProgressLabel}
                    onScanGmail={handleScanGmail}
                    isScanningGmail={isScanningGmail}
                    gmailScanSummary={gmailScanSummary}
                    discoveredAttachments={discoveredAttachments}
                    onAuditAttachment={handleAuditAttachment}
                    onAuditAllAttachments={handleAuditAllAttachments}
                    auditingAttachmentId={auditingAttachmentId}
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
                    availableYears={availableYears}
                    selectedYear={selectedYear}
                    onSelectYear={setSelectedYear}
                    privacyBlurred={privacyBlurred}
                    coachPersona={coachPersona}
                    onSelectCategory={handleSelectCategoryFromOverview}
                    onSearchRecipientInLedger={handleSearchRecipientInLedger}
                    onInspectFinding={handleInspectFinding}
                    onOpenFindingsTab={() => setActiveTab('findings')}
                    onOpenInquiryTab={() => setActiveTab('inquiry')}
                    onRemoveDocument={handleRemoveDocument}
                  />
                </div>
              )}
            </>
          )}

          {activeTab === 'intake' && (
            <div className="flex flex-col gap-6">
              <div>
                <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  Connect Gmail & Upload Statements
                </h1>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Add PDF bank statements or scan Gmail for receipts, alerts, and emailed statement PDFs
                </p>
              </div>
              <IntakePanel
                user={user}
                hasGmailToken={Boolean(accessToken)}
                isSigningIn={isSigningIn}
                popupBlocked={popupBlocked}
                coachPersona={coachPersona}
                onGoogleSignIn={handleGoogleSignIn}
                onDirectGoogleSignIn={handleDirectGoogleSignIn}
                onUploadFiles={handleUploadFiles}
                onAuditEmailText={handleAuditEmailText}
                isUploadingStatement={isUploadingStatement}
                uploadProgressLabel={uploadProgressLabel}
                onScanGmail={handleScanGmail}
                isScanningGmail={isScanningGmail}
                gmailScanSummary={gmailScanSummary}
                discoveredAttachments={discoveredAttachments}
                onAuditAttachment={handleAuditAttachment}
                onAuditAllAttachments={handleAuditAllAttachments}
                auditingAttachmentId={auditingAttachmentId}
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
            />
          )}

          {activeTab === 'ledger' && (
            <LedgerView
              transactions={yearFilteredTransactions}
              initialCategoryFilter={ledgerCategoryFilter}
              initialSearchQuery={ledgerSearchQuery}
              availableYears={availableYears}
              selectedYear={selectedYear}
              onSelectYear={setSelectedYear}
              highlightedIds={highlightedTxIds}
              privacyBlurred={privacyBlurred}
              onClearHighlightedIds={() => setHighlightedTxIds(null)}
              onUpdateCategory={handleUpdateTransactionCategory}
            />
          )}

          {activeTab === 'inquiry' && (
            <AnalystInquiryView
              metrics={metrics}
              documents={yearFilteredDocuments}
              findings={yearFilteredFindings}
              transactions={yearFilteredTransactions}
              coachPersona={coachPersona}
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Tab Bar (Thumb Zone) */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid h-14 grid-cols-5 items-center border-t border-slate-200 bg-white/95 backdrop-blur-md lg:hidden dark:border-slate-800 dark:bg-slate-900/95"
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
    </div>
  );
}
