import React, { useEffect, useRef, useState } from 'react';
import {
  FileText,
  Mail,
  Upload,
  Search,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Paperclip,
  ShieldCheck,
  Play,
  ClipboardPaste,
  Sparkles,
  Calendar,
} from 'lucide-react';
import type { AuthUserInfo } from '../lib/firebaseAuth';
import type { GmailDiscoveredAttachment } from '../types/audit';
import { GoogleSignInButton } from './GoogleSignInButton';
import { EditorialAsset, GENERATED_ASSETS } from './EditorialAsset';
import { BitmojiAvatar, type BitmojiPersonaId } from './BitmojiCoach';

interface IntakePanelProps {
  user: AuthUserInfo | null;
  hasGmailToken: boolean;
  isSigningIn: boolean;
  popupBlocked: boolean;
  coachPersona?: BitmojiPersonaId;
  onGoogleSignIn: () => void;
  onDirectGoogleSignIn: () => void;
  onUploadFiles: (files: FileList | File[]) => Promise<void>;
  onAuditEmailText: (emailText: string) => Promise<void>;
  isUploadingStatement: boolean;
  uploadProgressLabel: string | null;
  onScanGmail: (
    query: string,
    maxResults: number,
    year: string,
    autoAuditPdfs: boolean
  ) => Promise<void>;
  isScanningGmail: boolean;
  gmailScanSummary: string | null;
  discoveredAttachments: GmailDiscoveredAttachment[];
  onAuditAttachment: (att: GmailDiscoveredAttachment) => Promise<void>;
  onAuditAllAttachments: () => Promise<void>;
  auditingAttachmentId: string | null;
  onLoadSampleAudit?: () => void;
  showSampleBanner?: boolean;
  errorMessage: string | null;
}

const GMAIL_PRESETS = [
  {
    label: 'All Statements & Alerts',
    query:
      '(bank OR statement OR estatement OR transaction OR debit OR credit OR alert OR receipt OR transfer OR zelle OR venmo)',
  },
  {
    label: 'PDF Statements & Invoices',
    query: 'has:attachment filename:pdf (statement OR bank OR estatement OR invoice OR receipt)',
  },
  {
    label: 'Transfers & People Paid',
    query: '(zelle OR venmo OR paypal OR wire OR transfer OR "sent you" OR "you sent")',
  },
  {
    label: 'Subscriptions & Billing',
    query: '(subscription OR renewal OR billing OR invoice OR payment processed)',
  },
];

const GMAIL_YEAR_OPTIONS = ['all', '2026', '2025', '2024', '2023', '2022'];

const PIPELINE_STEPS = [
  'Combing emails & discovering statement PDFs',
  'Matching Gmail receipts & normalizing recipients',
  'Auditing duplicates, fees & subscription hikes',
];

const SAMPLE_BANK_EMAIL_SNIPPET = `From: alerts@chase.com
Subject: Your $14.99 debit card transaction at NETFLIX.COM
Date: Nov 18, 2026
You made a debit card purchase of $14.99 at NETFLIX.COM on Nov 18, 2026.

---

From: no-reply@alertsp.chase.com
Subject: You sent $350.00 to Sarah Jenkins via Zelle
Date: Nov 8, 2026
You sent $350.00 to Sarah Jenkins (Confirmation #J920144). Memo: Shared utilities & dinner split.

---

From: alerts@chase.com
Subject: Monthly Service Fee Notice ($12.00)
Date: Nov 29, 2026
A Monthly Maintenance Fee of $12.00 was posted to Checking •••• 4821.`;

export const IntakePanel: React.FC<IntakePanelProps> = ({
  user,
  hasGmailToken,
  isSigningIn,
  popupBlocked,
  coachPersona = 'maya',
  onGoogleSignIn,
  onDirectGoogleSignIn,
  onUploadFiles,
  onAuditEmailText,
  isUploadingStatement,
  uploadProgressLabel,
  onScanGmail,
  isScanningGmail,
  gmailScanSummary,
  discoveredAttachments,
  onAuditAttachment,
  onAuditAllAttachments,
  auditingAttachmentId,
  onLoadSampleAudit,
  showSampleBanner = false,
  errorMessage,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [gmailQuery, setGmailQuery] = useState(GMAIL_PRESETS[0].query);
  const [gmailYear, setGmailYear] = useState<string>('all');
  const [maxResults, setMaxResults] = useState<number>(50);
  const [autoAuditPdfs, setAutoAuditPdfs] = useState<boolean>(true);
  const [pipelineStep, setPipelineStep] = useState(0);
  const [showPasteEmail, setShowPasteEmail] = useState(false);
  const [pastedEmailText, setPastedEmailText] = useState('');

  const isProcessing =
    isUploadingStatement || isScanningGmail || Boolean(auditingAttachmentId);

  const unauditedCount = discoveredAttachments.filter((a) => !a.audited).length;

  useEffect(() => {
    if (!isProcessing) {
      setPipelineStep(0);
      return;
    }
    const timer = window.setInterval(() => {
      setPipelineStep((prev) => (prev < 2 ? prev + 1 : prev));
    }, 1700);
    return () => window.clearInterval(timer);
  }, [isProcessing]);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void onUploadFiles(e.dataTransfer.files);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void onUploadFiles(e.target.files);
      e.target.value = '';
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50/80 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Sample Mode Banner */}
      {showSampleBanner && onLoadSampleAudit && (
        <section className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3.5">
            <BitmojiAvatar
              persona={coachPersona}
              mood="welcome"
              size="md"
              alt="Coach greeting for sample audit"
            />
            <div className="flex flex-col gap-0.5">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Want to preview the experience before uploading your own statements?
              </p>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Load a 2025–2026 multi-statement sample with matched Gmail receipts, peer transfers, duplicate charges, and hidden fees.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onLoadSampleAudit}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-900 bg-slate-900 px-4 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:border-blue-600 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
          >
            <Play className="h-3.5 w-3.5" />
            Explore Sample Audit
          </button>
        </section>
      )}

      {/* Live Step-by-Step Audit Pipeline */}
      {isProcessing && (
        <section
          aria-live="polite"
          className="rounded-2xl border border-blue-200 bg-blue-50/60 p-5 dark:border-blue-900/60 dark:bg-blue-950/30"
        >
          <div className="flex items-center gap-3">
            <BitmojiAvatar
              mood="detective"
              size="sm"
              alt="Auditor scanning statement"
            />
            <div className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-blue-700 dark:text-blue-400" />
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {uploadProgressLabel ||
                  (isScanningGmail
                    ? 'Combing Gmail inbox & statement PDFs...'
                    : 'Auditing attached PDF bank statement...')}
              </p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {PIPELINE_STEPS.map((label, idx) => {
              const done = idx < pipelineStep;
              const current = idx === pipelineStep;
              return (
                <div
                  key={label}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                    done
                      ? 'border-emerald-200 bg-white text-emerald-800 dark:border-emerald-900/60 dark:bg-slate-900 dark:text-emerald-300'
                      : current
                      ? 'border-blue-300 bg-white font-medium text-slate-900 dark:border-blue-700 dark:bg-slate-900 dark:text-slate-100'
                      : 'border-slate-200/80 bg-white/50 text-slate-400 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-500'
                  }`}
                >
                  {done ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : current ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-blue-700 dark:text-blue-400" />
                  ) : (
                    <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-slate-300 dark:border-slate-700" />
                  )}
                  <span className="truncate">{label}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 items-stretch">
        {/* Left: PDF / CSV / EML Statement Upload */}
        <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <FileText className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Upload Bank Statements
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  PDF statements, CSV exports, or saved `.eml` bank alert emails (up to 20 MB)
                </p>
              </div>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-12 text-center transition-colors ${
                isDragging
                  ? 'border-blue-600 bg-blue-50/50 dark:border-blue-500 dark:bg-blue-950/30'
                  : 'border-slate-300 bg-slate-50/60 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-800/40 dark:hover:border-slate-600'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.csv,.txt,.eml,application/pdf,text/csv,text/plain,message/rfc822"
                multiple
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {isUploadingStatement ? (
                  <Loader2 className="h-5 w-5 animate-spin text-blue-700 dark:text-blue-400" />
                ) : (
                  <Upload className="h-5 w-5" />
                )}
              </div>

              <div className="flex flex-col gap-1">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Drop your bank statement PDFs or email files here
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Select multiple monthly/yearly PDFs at once for a multi-year audit
                </p>
              </div>
              <button
                type="button"
                disabled={isUploadingStatement}
                onClick={() => fileInputRef.current?.click()}
                className="mt-1 inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" />
                {isUploadingStatement ? 'Auditing...' : 'Choose PDF, CSV, or EML'}
              </button>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span>Balance verification</span>
            <span aria-hidden="true">·</span>
            <span>Duplicate charge detector</span>
            <span aria-hidden="true">·</span>
            <span>Fee & subscription radar</span>
          </div>
        </section>

        {/* Right: Gmail Mail Access & All-Statement Combing */}
        <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <Mail className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Comb Gmail Statements & Receipts
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Automatically sweep emailed PDF statements, transfers & alerts across years
                  </p>
                </div>
              </div>
              {user && hasGmailToken && (
                <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Connected</span>
                </div>
              )}
            </div>

            {!hasGmailToken ? (
              <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-12 items-center">
                  <div className="sm:col-span-7 flex flex-col gap-1.5">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {user
                        ? `Reconnect Gmail for ${user.email}`
                        : 'Comb all emailed statements & receipts'}
                    </p>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      Read-only access sweeps your inbox for attached PDF statements, transfer notices, and receipts—snapping details onto charges like{' '}
                      <span className="font-mono text-slate-800 dark:text-slate-200">
                        AMZN MKTP*8K
                      </span>
                      .
                    </p>
                  </div>
                  <div className="sm:col-span-5 overflow-hidden rounded-xl border border-slate-200 bg-white aspect-[4/3] dark:border-slate-700 dark:bg-slate-900">
                    <EditorialAsset
                      src={GENERATED_ASSETS.gmailReceipts}
                      alt="Email receipts and bank statement matching illustration"
                      fallbackVariant="receipts"
                      fallbackTitle="Receipt Matching"
                      className="h-full w-full object-cover"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <GoogleSignInButton
                    onClick={onGoogleSignIn}
                    disabled={isSigningIn}
                    label={isSigningIn ? 'Connecting...' : 'Sign in with Google'}
                  />
                  <button
                    type="button"
                    onClick={onDirectGoogleSignIn}
                    disabled={isSigningIn}
                    className={`inline-flex h-[38px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-medium transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 ${
                      popupBlocked
                        ? 'bg-blue-700 text-white hover:bg-blue-800'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    Direct Google Sign-In
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPasteEmail((prev) => !prev)}
                    className="inline-flex h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5" />
                    {showPasteEmail ? 'Hide Email Paste' : 'Paste Email Text'}
                  </button>
                </div>

                {popupBlocked && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
                    Your browser blocked the sign-in popup window. Click the popup-blocked icon in your browser address bar to allow popups, try <strong>Direct Google Sign-In</strong>, or paste bank alert emails directly below.
                  </div>
                )}

                {showPasteEmail && (
                  <div className="flex w-full flex-col gap-2.5 border-t border-slate-200 pt-3 dark:border-slate-700">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        Paste bank alert emails or order receipts
                      </span>
                      <button
                        type="button"
                        onClick={() => setPastedEmailText(SAMPLE_BANK_EMAIL_SNIPPET)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline dark:text-blue-400"
                      >
                        <Sparkles className="h-3 w-3" />
                        Insert sample alerts
                      </button>
                    </div>
                    <textarea
                      rows={4}
                      value={pastedEmailText}
                      onChange={(e) => setPastedEmailText(e.target.value)}
                      placeholder="Paste one or more bank alert emails, card notifications, or order receipts here..."
                      className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={!pastedEmailText.trim() || isUploadingStatement}
                        onClick={async () => {
                          await onAuditEmailText(pastedEmailText);
                          setPastedEmailText('');
                          setShowPasteEmail(false);
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
                      >
                        Audit Pasted Emails
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {GMAIL_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setGmailQuery(preset.query)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        gmailQuery === preset.query
                          ? 'border-slate-900 bg-slate-900 text-white dark:border-blue-500 dark:bg-blue-600'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={gmailQuery}
                      onChange={(e) => setGmailQuery(e.target.value)}
                      placeholder="Gmail search filter..."
                      aria-label="Gmail search query"
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex items-center">
                    <Calendar className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
                    <select
                      value={gmailYear}
                      onChange={(e) => setGmailYear(e.target.value)}
                      aria-label="Select year to comb in Gmail"
                      className="h-10 rounded-xl border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-700 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      {GMAIL_YEAR_OPTIONS.map((yr) => (
                        <option key={yr} value={yr}>
                          {yr === 'all' ? 'All Years' : `Year ${yr}`}
                        </option>
                      ))}
                    </select>
                  </div>

                  <select
                    value={maxResults}
                    onChange={(e) => setMaxResults(Number(e.target.value))}
                    aria-label="Emails to scan"
                    className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <option value={25}>25 emails</option>
                    <option value={50}>50 emails</option>
                    <option value={100}>100 emails</option>
                    <option value={150}>All matching (up to 150)</option>
                  </select>

                  <button
                    type="button"
                    onClick={() =>
                      void onScanGmail(gmailQuery, maxResults, gmailYear, autoAuditPdfs)
                    }
                    disabled={isScanningGmail || Boolean(auditingAttachmentId)}
                    className="ml-auto inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 text-xs font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {isScanningGmail || auditingAttachmentId ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Combing...
                      </>
                    ) : (
                      <>
                        <Mail className="h-3.5 w-3.5" />
                        Comb Inbox & Statements
                      </>
                    )}
                  </button>
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <input
                    type="checkbox"
                    checked={autoAuditPdfs}
                    onChange={(e) => setAutoAuditPdfs(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>
                    Automatically audit all discovered PDF statement attachments after scanning
                  </span>
                </label>

                {gmailScanSummary && (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>{gmailScanSummary}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Read-only Gmail access</span>
            <span aria-hidden="true">·</span>
            <span>Token held in memory only</span>
            <span aria-hidden="true">·</span>
            <span>Zero data stored on sign-out</span>
          </div>
        </section>
      </div>

      {/* Discovered PDF Attachments from Gmail */}
      {discoveredAttachments.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Statement PDFs Found in Your Inbox
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Audit every emailed bank statement individually or all at once
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {discoveredAttachments.length} attachment
                {discoveredAttachments.length === 1 ? '' : 's'}
              </span>
              {unauditedCount > 0 && (
                <button
                  type="button"
                  disabled={Boolean(auditingAttachmentId) || isScanningGmail}
                  onClick={() => void onAuditAllAttachments()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
                >
                  {auditingAttachmentId ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Auditing All...
                    </>
                  ) : (
                    `Audit All Unaudited (${unauditedCount})`
                  )}
                </button>
              )}
            </div>
          </div>

          <div className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
            {discoveredAttachments.map((att) => {
              const key = `${att.messageId}:${att.attachmentId}`;
              const isAuditing = auditingAttachmentId === key;
              return (
                <div
                  key={key}
                  className="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {att.fileName}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="truncate max-w-[260px]">{att.subject}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate max-w-[200px]">{att.from}</span>
                      {att.size > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {Math.max(1, Math.round(att.size / 1024))} KB
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={att.audited || Boolean(auditingAttachmentId)}
                    onClick={() => void onAuditAttachment(att)}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      att.audited
                        ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500'
                    }`}
                  >
                    {isAuditing ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Auditing PDF...
                      </>
                    ) : att.audited ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Audited
                      </>
                    ) : (
                      'Audit Statement PDF'
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
