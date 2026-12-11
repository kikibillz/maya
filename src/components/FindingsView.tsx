import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  Copy,
  Check,
  ShieldAlert,
  Ban,
  FileDown,
  Loader2,
  FileText,
  X,
} from 'lucide-react';
import type { AuditFinding, ReviewStatus } from '../types/audit';
import { formatCurrency } from '../lib/auditAnalytics';
import { BitmojiAvatar, BitmojiSticker } from './BitmojiCoach';

interface FindingsViewProps {
  findings: AuditFinding[];
  primaryCurrency: string;
  privacyBlurred: boolean;
  onInspectFinding: (finding: AuditFinding) => void;
  onUpdateFindingStatus: (findingId: string, status: ReviewStatus) => void;
  onExportPdf: () => void;
  isExportingPdf?: boolean;
}

type DisputeTemplateKind = 'duplicate_nip' | 'fee_waiver' | 'sub_cancel' | 'general';

function defaultTemplateForFinding(finding: AuditFinding): DisputeTemplateKind {
  if (finding.kind === 'duplicate') return 'duplicate_nip';
  if (finding.kind === 'fee') return 'fee_waiver';
  if (finding.kind === 'subscription') return 'sub_cancel';
  return 'general';
}

function buildNigerianDisputeLetter(params: {
  finding: AuditFinding;
  currency: string;
  templateKind: DisputeTemplateKind;
  customerName: string;
  bankName: string;
  accountSuffix: string;
}): { subject: string; formalLetter: string; shortWhatsApp: string } {
  const { finding, currency, templateKind, customerName, bankName, accountSuffix } = params;
  const amt =
    finding.impactAmount != null
      ? formatCurrency(finding.impactAmount, finding.currency || currency)
      : 'the debited amount';
  const holder = customerName.trim() || '[Your Full Name]';
  const bank = bankName.trim() || 'Customer Resolution Desk';
  const acctRef = accountSuffix.trim() ? `Account •••• ${accountSuffix.trim()}` : '[Account Number / Last 4 Digits]';
  const today = new Date().toLocaleDateString('en-NG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  if (templateKind === 'duplicate_nip') {
    const subject = `Formal Dispute: Duplicate / Erroneous Debit Reversal Request (${amt}) – ${acctRef}`;
    const formalLetter = `Date: ${today}
To: ${bank} (Dispute & Dispense Error Resolution Team)
Subject: ${subject}

Dear Resolution Team,

I am writing to formally report a duplicate/erroneous debit totaling ${amt} on my ${acctRef}.

Incident Summary:
• Issue: ${finding.title}
• Details: ${finding.detail}
• Disputed Amount: ${amt}

In line with the Central Bank of Nigeria (CBN) Guidelines on Electronic Payment Channels and Instant (NIP) Transfer / POS dispense error timelines, I kindly request an urgent reversal of the duplicate debit back into my account within the stipulated SLA (24–72 hours).

Please share the tracking reference ID for this dispute once logged.

Yours sincerely,
${holder}
${acctRef}`;
    const shortWhatsApp = `Hello ${bank}, I had a duplicate/failed debit of ${amt} on ${acctRef} (${finding.title}). Please log this for an urgent CBN T+1 reversal and share my tracking reference ID. Thank you.`;
    return { subject, formalLetter, shortWhatsApp };
  }

  if (templateKind === 'fee_waiver') {
    const subject = `Request for Review & Refund of Bank / SMS / Stamp Duty Fees (${amt}) – ${acctRef}`;
    const formalLetter = `Date: ${today}
To: ${bank} (Account Services & Fee Review Team)
Subject: ${subject}

Dear Customer Support Team,

I am an active customer holding ${acctRef}. Upon auditing my recent bank statements, I noticed charges totaling ${amt} related to:
• ${finding.title}
• ${finding.detail}

In accordance with the CBN Guide to Charges by Banks and Other Financial Institutions, kindly review these fee deductions (including any duplicate SMS alert, ATM surcharge, or unscheduled maintenance/FX fees) and credit a refund/courtesy waiver back to my account where overbilled.

Please confirm once reviewed.

Thank you,
${holder}
${acctRef}`;
    const shortWhatsApp = `Hi ${bank}, please review ${amt} in account/SMS/card fees on ${acctRef} (${finding.title}) and process a refund for any excess charge under CBN guidelines. Thanks!`;
    return { subject, formalLetter, shortWhatsApp };
  }

  if (templateKind === 'sub_cancel') {
    const subject = `Notice of Subscription Cancellation & Stop Auto-Renewal (${amt}) – ${acctRef}`;
    const formalLetter = `Date: ${today}
To: Billing & Merchant Support (${bank})
Subject: ${subject}

Hello Billing Team,

I am writing regarding recurring charges on ${acctRef}:
• ${finding.title}
• ${finding.detail}

Please cancel my subscription/recurring card mandate effective immediately, stop all future auto-renewals, and refund any unauthorized price increase or post-cancellation billing (${amt}). Kindly confirm cancellation in writing.

Regards,
${holder}
${acctRef}`;
    const shortWhatsApp = `Hello, please cancel my recurring subscription immediately (${finding.title}) and confirm no further auto-debits will hit ${acctRef}. Thank you.`;
    return { subject, formalLetter, shortWhatsApp };
  }

  const subject = `Transaction Audit Inquiry: ${finding.title} (${amt}) – ${acctRef}`;
  const formalLetter = `Date: ${today}
To: ${bank} (Customer Care & Compliance)
Subject: ${subject}

Dear Support Team,

While auditing my statements on ${acctRef}, I flagged the following item:
• ${finding.title} (${amt})
• ${finding.detail}

Kindly provide the full merchant narration, session/settlement reference, and confirmation of whether this charge is eligible for reversal.

Sincerely,
${holder}
${acctRef}`;
  const shortWhatsApp = `Hello ${bank}, please help clarify this charge on ${acctRef}: ${finding.title} (${amt}) and share the NIP/POS settlement reference. Thank you.`;
  return { subject, formalLetter, shortWhatsApp };
}

function getStickerKind(finding: AuditFinding) {
  if (finding.kind === 'duplicate') return 'duplicate';
  if (finding.kind === 'fee') return 'fee';
  if (finding.kind === 'subscription') return 'subscription';
  if (finding.severity === 'nominal') return 'savings';
  return 'receipt';
}

export const FindingsView: React.FC<FindingsViewProps> = ({
  findings,
  primaryCurrency,
  privacyBlurred,
  onInspectFinding,
  onUpdateFindingStatus,
  onExportPdf,
  isExportingPdf = false,
}) => {
  const [severityFilter, setSeverityFilter] = useState<
    'all' | 'critical' | 'warning' | 'nominal'
  >('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [letterModalFinding, setLetterModalFinding] = useState<AuditFinding | null>(null);
  const [templateKind, setTemplateKind] = useState<DisputeTemplateKind>('duplicate_nip');
  const [customerName, setCustomerName] = useState('');
  const [bankName, setBankName] = useState('GTBank / Bank Support');
  const [accountSuffix, setAccountSuffix] = useState('');
  const [copiedModalPart, setCopiedModalPart] = useState<string | null>(null);

  const blur = privacyBlurred ? 'privacy-blur' : '';

  const pendingTriage = useMemo(
    () =>
      findings.filter(
        (f) => f.severity !== 'nominal' && (f.reviewStatus ?? 'pending') === 'pending'
      ),
    [findings]
  );

  const activeTriageItem = pendingTriage[0] ?? null;

  const filtered = useMemo(() => {
    if (severityFilter === 'all') return findings;
    return findings.filter((f) => f.severity === severityFilter);
  }, [findings, severityFilter]);

  const counts = useMemo(
    () => ({
      all: findings.length,
      critical: findings.filter((f) => f.severity === 'critical').length,
      warning: findings.filter((f) => f.severity === 'warning').length,
      nominal: findings.filter((f) => f.severity === 'nominal').length,
      disputed: findings.filter((f) => f.reviewStatus === 'disputed').length,
      cancelSub: findings.filter((f) => f.reviewStatus === 'cancel_sub').length,
      legit: findings.filter((f) => f.reviewStatus === 'legit').length,
    }),
    [findings]
  );

  const copyTextSafely = async (text: string, onSuccess: () => void) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error('Clipboard API unavailable');
      }
      onSuccess();
    } catch {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        onSuccess();
      } catch {
        // Ignore if copy is completely blocked
      }
    }
  };

  const handleOpenLetterModal = (finding: AuditFinding) => {
    setLetterModalFinding(finding);
    setTemplateKind(defaultTemplateForFinding(finding));
    setCopiedModalPart(null);
  };

  const handleQuickCopyNote = async (finding: AuditFinding) => {
    const generated = buildNigerianDisputeLetter({
      finding,
      currency: primaryCurrency,
      templateKind: defaultTemplateForFinding(finding),
      customerName,
      bankName,
      accountSuffix,
    });
    await copyTextSafely(generated.formalLetter, () => {
      setCopiedId(finding.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    });
  };

  const activeLetter = useMemo(() => {
    if (!letterModalFinding) return null;
    return buildNigerianDisputeLetter({
      finding: letterModalFinding,
      currency: primaryCurrency,
      templateKind,
      customerName,
      bankName,
      accountSuffix,
    });
  }, [letterModalFinding, primaryCurrency, templateKind, customerName, bankName, accountSuffix]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Review Queue & Audit Findings
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Triage flagged charges or generate CBN-ready Nigerian bank dispute & fee refund letters
          </p>
        </div>

        <div className="flex max-w-full flex-wrap items-center gap-2">
          <div className="flex max-w-full flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            {(['all', 'critical', 'warning', 'nominal'] as const).map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => setSeverityFilter(level)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                  severityFilter === level
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {level} ({counts[level]})
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onExportPdf}
            disabled={isExportingPdf}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            {isExportingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileDown className="h-3.5 w-3.5" />
            )}
            <span>{isExportingPdf ? 'Generating PDF...' : 'Export PDF'}</span>
          </button>
        </div>
      </div>

      {/* Focused Triage Card or Celebration */}
      {activeTriageItem ? (
        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <BitmojiAvatar
                mood="detective"
                size="md"
                alt="Detective bitmoji checking flagged charge"
              />
              <div>
                <div className="flex items-center gap-2 text-xs font-medium">
                  <span className="text-slate-900 dark:text-slate-100">
                    Up Next for Review
                  </span>
                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {pendingTriage.length} remaining
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Decide how to handle this charge or generate a CBN-compliant bank dispute letter
                </p>
              </div>
            </div>
            {activeTriageItem.impactAmount != null && (
              <span
                className={`font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums ${blur}`}
              >
                Impact:{' '}
                {formatCurrency(
                  activeTriageItem.impactAmount,
                  activeTriageItem.currency || primaryCurrency
                )}
              </span>
            )}
          </div>

          <div className="mt-4 flex items-start gap-3">
            <BitmojiSticker kind={getStickerKind(activeTriageItem)} size={32} />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {activeTriageItem.title}
              </h3>
              <p className="max-w-3xl text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {activeTriageItem.detail}
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onUpdateFindingStatus(activeTriageItem.id, 'legit')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Looks Legit
            </button>
            <button
              type="button"
              onClick={() => onUpdateFindingStatus(activeTriageItem.id, 'disputed')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-red-600 dark:hover:bg-red-500 whitespace-nowrap shrink-0"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Flag for Dispute
            </button>
            <button
              type="button"
              onClick={() => onUpdateFindingStatus(activeTriageItem.id, 'cancel_sub')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-900/60 whitespace-nowrap shrink-0"
            >
              <Ban className="h-3.5 w-3.5" />
              Plan to Cancel
            </button>
            <button
              type="button"
              onClick={() => handleOpenLetterModal(activeTriageItem)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 text-xs font-medium text-blue-800 transition-colors hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60 whitespace-nowrap shrink-0"
            >
              <FileText className="h-3.5 w-3.5" />
              Refund / Dispute Letter
            </button>
          </div>
        </section>
      ) : (
        findings.length > 0 && (
          <section className="flex flex-col justify-between gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 sm:flex-row sm:items-center dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <div className="flex items-center gap-4">
              <BitmojiAvatar
                mood="celebrate"
                size="lg"
                alt="Celebrating bitmoji coach"
              />
              <div>
                <h3 className="text-sm font-semibold text-emerald-950 dark:text-emerald-200">
                  All caught up — every flagged item has been reviewed
                </h3>
                <p className="mt-0.5 text-xs text-emerald-800 dark:text-emerald-300 font-mono tabular-nums">
                  {counts.disputed} flagged for dispute · {counts.cancelSub} marked to cancel · {counts.legit} confirmed legit
                </p>
              </div>
            </div>
          </section>
        )
      )}

      {/* Full Findings List */}
      <section className="min-w-0 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            No {severityFilter === 'all' ? '' : severityFilter} audit findings to display.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((finding) => {
              const status = finding.reviewStatus ?? 'pending';
              return (
                <div
                  key={finding.id}
                  className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-start sm:p-5"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="mt-0.5 shrink-0">
                      <BitmojiSticker kind={getStickerKind(finding)} size={30} />
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
                        {finding.severity === 'critical' ? (
                          <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Critical
                          </span>
                        ) : finding.severity === 'warning' ? (
                          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Worth Checking
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Healthy
                          </span>
                        )}
                        <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                          ·
                        </span>
                        <span className="capitalize text-slate-500 dark:text-slate-400">
                          {finding.kind}
                        </span>
                        {status !== 'pending' && (
                          <>
                            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-blue-700 dark:text-blue-400">
                              {status === 'legit'
                                ? 'Confirmed legit'
                                : status === 'disputed'
                                ? 'Marked for dispute'
                                : 'Marked to cancel'}
                            </span>
                          </>
                        )}
                      </div>

                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {finding.title}
                      </h3>
                      <p className="max-w-3xl text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        {finding.detail}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-row items-center justify-between gap-3 sm:flex-col sm:items-end">
                    {finding.impactAmount != null && (
                      <span
                        className={`font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums ${blur}`}
                      >
                        {formatCurrency(
                          finding.impactAmount,
                          finding.currency || primaryCurrency
                        )}
                      </span>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenLetterModal(finding)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/70 px-3 text-xs font-medium text-blue-800 transition-colors hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60 whitespace-nowrap shrink-0"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Dispute Letter
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleQuickCopyNote(finding)}
                        title="Quick-copy letter"
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                      >
                        {copiedId === finding.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        Copy
                      </button>
                      {finding.relatedTransactionIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onInspectFinding(finding)}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 transition-colors hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                        >
                          Inspect ({finding.relatedTransactionIds.length})
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Nigerian Bank Dispute & Refund Letter Composer Modal */}
      {letterModalFinding && activeLetter && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dispute-letter-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2.5 sm:p-4 backdrop-blur-xs"
        >
          <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5 sm:py-4 dark:border-slate-800">
              <div className="min-w-0">
                <h3
                  id="dispute-letter-title"
                  className="text-base font-semibold text-slate-900 dark:text-slate-100"
                >
                  Nigerian Bank Dispute & Refund Letter
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  CBN-ready complaint email and WhatsApp/live-chat summary for {letterModalFinding.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLetterModalFinding(null)}
                aria-label="Close letter modal"
                className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-col gap-4 overflow-y-auto p-4 sm:p-5 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="letter-template-select"
                    className="font-medium text-slate-700 dark:text-slate-300"
                  >
                    Complaint Type
                  </label>
                  <select
                    id="letter-template-select"
                    value={templateKind}
                    onChange={(e) =>
                      setTemplateKind(e.target.value as DisputeTemplateKind)
                    }
                    className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="duplicate_nip">
                      Failed / Duplicate NIP & POS Reversal (CBN T+1)
                    </option>
                    <option value="fee_waiver">
                      Excess Bank / SMS / Stamp Duty Fee Refund
                    </option>
                    <option value="sub_cancel">
                      Subscription Cancellation & Stop Auto-Debit
                    </option>
                    <option value="general">General Transaction Inquiry</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="letter-bank-input"
                    className="font-medium text-slate-700 dark:text-slate-300"
                  >
                    Bank / Fintech Wallet Name
                  </label>
                  <input
                    id="letter-bank-input"
                    type="text"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="e.g. GTBank, OPay, Access Bank"
                    className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="letter-name-input"
                    className="font-medium text-slate-700 dark:text-slate-300"
                  >
                    Your Full Name (Optional)
                  </label>
                  <input
                    id="letter-name-input"
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Chidi Okafor"
                    className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="letter-acct-input"
                    className="font-medium text-slate-700 dark:text-slate-300"
                  >
                    Account Last 4 Digits (Optional)
                  </label>
                  <input
                    id="letter-acct-input"
                    type="text"
                    maxLength={10}
                    value={accountSuffix}
                    onChange={(e) => setAccountSuffix(e.target.value)}
                    placeholder="e.g. 4821"
                    className="h-9 rounded-xl border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Email Subject Line
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void copyTextSafely(activeLetter.subject, () => {
                        setCopiedModalPart('subject');
                        window.setTimeout(() => setCopiedModalPart(null), 2000);
                      })
                    }
                    className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline dark:text-blue-400"
                  >
                    {copiedModalPart === 'subject' ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy Subject
                      </>
                    )}
                  </button>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                  {activeLetter.subject}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Formal Email / Complaint Letter
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void copyTextSafely(activeLetter.formalLetter, () => {
                        setCopiedModalPart('formal');
                        window.setTimeout(() => setCopiedModalPart(null), 2000);
                      })
                    }
                    className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline dark:text-blue-400"
                  >
                    {copiedModalPart === 'formal' ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-600" />
                        Copied Letter
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy Full Letter
                      </>
                    )}
                  </button>
                </div>
                <pre className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3 font-sans text-xs leading-relaxed text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {activeLetter.formalLetter}
                </pre>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Short WhatsApp / In-App Chat Version
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void copyTextSafely(activeLetter.shortWhatsApp, () => {
                        setCopiedModalPart('whatsapp');
                        window.setTimeout(() => setCopiedModalPart(null), 2000);
                      })
                    }
                    className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    {copiedModalPart === 'whatsapp' ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-600" />
                        Copied Chat Msg
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy WhatsApp Msg
                      </>
                    )}
                  </button>
                </div>
                <p className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 leading-relaxed text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
                  {activeLetter.shortWhatsApp}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
