import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  Copy,
  Check,
  ShieldAlert,
  Ban,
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
}

function buildActionTemplate(finding: AuditFinding, currency: string): string {
  const amt =
    finding.impactAmount != null
      ? formatCurrency(finding.impactAmount, finding.currency || currency)
      : 'the billed amount';
  if (finding.kind === 'duplicate') {
    return `Hello, I noticed a duplicate charge of ${amt} on my recent statement (${finding.title}). Please investigate and reverse the duplicate debit back to my account. Thank you.`;
  }
  if (finding.kind === 'fee') {
    return `Hello, I am a valued account holder and noticed ${amt} in recent account fees (${finding.title}). Could you please review and issue a courtesy fee waiver? Thank you.`;
  }
  if (finding.kind === 'subscription') {
    return `Hello, I noticed my subscription billing increased (${finding.title}). Please cancel my auto-renewal effective immediately and confirm no further charges will be billed. Thank you.`;
  }
  return `Hello, I am reviewing my recent account activity regarding: ${finding.title} (${amt}). Could you please confirm the details of this transaction? Thank you.`;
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
}) => {
  const [severityFilter, setSeverityFilter] = useState<
    'all' | 'critical' | 'warning' | 'nominal'
  >('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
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

  const handleCopyNote = async (finding: AuditFinding) => {
    const text = buildActionTemplate(finding, primaryCurrency);
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error('Clipboard API unavailable');
      }
      setCopiedId(finding.id);
      window.setTimeout(() => setCopiedId(null), 2000);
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
        setCopiedId(finding.id);
        window.setTimeout(() => setCopiedId(null), 2000);
      } catch {
        // Ignore if copy is completely blocked
      }
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Review Queue & Audit Findings
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Triage flagged charges, request fee waivers, or copy ready-to-send dispute messages
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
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
      </div>

      {/* Focused Triage Card or Celebration */}
      {activeTriageItem ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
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
                  Decide how to handle this charge or copy a pre-written bank message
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
            <div className="flex flex-col gap-1.5">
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
              onClick={() => void handleCopyNote(activeTriageItem)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              {copiedId === activeTriageItem.id ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Dispute Note Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Bank / Merchant Note
                </>
              )}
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
      <section className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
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
                  className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-start"
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5">
                      <BitmojiSticker kind={getStickerKind(finding)} size={30} />
                    </div>
                    <div className="flex flex-col gap-1.5">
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
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyNote(finding)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                      >
                        {copiedId === finding.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        Note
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
    </div>
  );
};
