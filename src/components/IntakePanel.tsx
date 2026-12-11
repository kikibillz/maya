import React, { useEffect, useRef, useState } from 'react';
import {
  FileText,
  Mail,
  Upload,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldCheck,
  Play,
  Sparkles,
  Smartphone,
} from 'lucide-react';
import { EditorialAsset, GENERATED_ASSETS } from './EditorialAsset';
import { BitmojiAvatar, type BitmojiPersonaId } from './BitmojiCoach';

interface IntakePanelProps {
  coachPersona?: BitmojiPersonaId;
  onUploadFiles: (files: FileList | File[]) => Promise<void>;
  onAuditEmailText: (emailText: string) => Promise<void>;
  isUploadingStatement: boolean;
  uploadProgressLabel: string | null;
  onLoadSampleAudit?: () => void;
  showSampleBanner?: boolean;
  errorMessage: string | null;
}

const PIPELINE_STEPS = [
  'Reading statement pages & email alerts',
  'Matching receipts & counting every transfer',
  'Auditing duplicates, fees & subscription hikes',
];

const SAMPLE_BANK_EMAIL_SNIPPET = `From: gens@gtbank.com
Subject: Debit Alert: ₦12,500.00 card purchase at ART CAFE LAGOS
Date: Nov 18, 2026
You made a debit card purchase of ₦12,500.00 at ART CAFE VICTORIA ISLAND on Nov 18, 2026.

---

From: gens@gtbank.com
Subject: Debit Alert: Transfer of ₦150,000.00 to Sarah Adeyemi via NIP
Date: Nov 8, 2026
You sent ₦150,000.00 to Sarah Adeyemi (Ref #J920144). Memo: Shared utilities & dinner split.

---

From: gens@gtbank.com
Subject: Debit Alert: Transfer of ₦150,000.00 to Sarah Adeyemi via NIP
Date: Oct 12, 2026
You sent ₦150,000.00 to Sarah Adeyemi (Ref #J884120). Memo: October utilities split.

---

From: alerts@gtbank.com
Subject: Account Maintenance & Stamp Duty Fee Notice (₦4,500.00)
Date: Nov 29, 2026
A monthly maintenance & stamp duty fee of ₦4,500.00 was posted to Current •••• 4821.`;

const SAMPLE_SMS_WHATSAPP_SNIPPET = `Acct: XXX4821 Amt: NGN18,500.00 DR Desc: NIP TRF TO CHIDI OKAFOR / OPAY REF:992817 Date: 2026-11-24 Bal: NGN412,300.00

---

[OPay Alert] You sent ₦15,000.00 to Tunde Bakare (PalmPay) on 2026-11-22 14:20. Ref: OP241122019. Fee: ₦0.00.

---

[Kuda Bank] Debit of ₦6,400.00 at CHICKEN REPUBLIC LEKKI via POS on 2026-11-21.

---

Acct: XXX4821 Amt: NGN50.00 DR Desc: ELECTRONIC MONEY TRANSFER LEVY (EMTL) Date: 2026-11-21 Bal: NGN446,700.00`;

export const IntakePanel: React.FC<IntakePanelProps> = ({
  coachPersona = 'maya',
  onUploadFiles,
  onAuditEmailText,
  isUploadingStatement,
  uploadProgressLabel,
  onLoadSampleAudit,
  showSampleBanner = false,
  errorMessage,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [pipelineStep, setPipelineStep] = useState(0);
  const [pastedEmailText, setPastedEmailText] = useState('');
  const [emailAuditSuccess, setEmailAuditSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!isUploadingStatement) {
      setPipelineStep(0);
      return;
    }
    const timer = window.setInterval(() => {
      setPipelineStep((prev) => (prev < 2 ? prev + 1 : prev));
    }, 1700);
    return () => window.clearInterval(timer);
  }, [isUploadingStatement]);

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

  const handleSubmitEmailText = async () => {
    if (!pastedEmailText.trim() || isUploadingStatement) return;
    setEmailAuditSuccess(null);
    await onAuditEmailText(pastedEmailText);
    setPastedEmailText('');
    setEmailAuditSuccess(
      'Emails / SMS / WhatsApp alerts audited and merged into your browser session.'
    );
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
                Load a 2025–2026 multi-statement sample with matched email receipts, repeated peer transfers, duplicate charges, and hidden fees.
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
      {isUploadingStatement && (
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
                {uploadProgressLabel || 'Auditing uploaded statement...'}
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
        <section className="flex min-w-0 flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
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
              className={`flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-4 py-8 sm:px-6 sm:py-12 text-center transition-colors ${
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
                  Drop your bank statement PDFs or `.eml` files here
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Select multiple monthly or yearly PDFs at once for a multi-year audit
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

        {/* Right: Direct Bank Email & Receipt Paste (No Sign-In Required) */}
        <section className="flex min-w-0 flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <Mail className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Paste Bank Emails, SMS & WhatsApp Alerts
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Import OPay, PalmPay, Kuda, Moniepoint, or GTBank SMS/WhatsApp & email alerts without signing in
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-12 items-center dark:border-slate-800 dark:bg-slate-800/40">
              <div className="sm:col-span-7 flex flex-col gap-1">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Merge bank PDFs with wallet & SMS alerts
                </p>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Paste bulk SMS debit alerts, WhatsApp transfer receipts, or email notices so OPay/PalmPay/Kuda wallet spend merges cleanly with your bank statements.
                </p>
              </div>
              <div className="sm:col-span-5 overflow-hidden rounded-xl border border-slate-200 bg-white aspect-[4/3] dark:border-slate-700 dark:bg-slate-900">
                <EditorialAsset
                  src={GENERATED_ASSETS.gmailReceipts}
                  alt="Email receipts and bank statement matching illustration"
                  fallbackVariant="receipts"
                  fallbackTitle="Receipt & SMS Matching"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="paste-bank-emails"
                  className="text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Paste bank emails, SMS alerts, or WhatsApp receipts
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setPastedEmailText(SAMPLE_SMS_WHATSAPP_SNIPPET)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    <Smartphone className="h-3 w-3" />
                    Sample OPay / SMS
                  </button>
                  <button
                    type="button"
                    onClick={() => setPastedEmailText(SAMPLE_BANK_EMAIL_SNIPPET)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
                  >
                    <Sparkles className="h-3 w-3" />
                    Sample Emails
                  </button>
                </div>
              </div>
              <textarea
                id="paste-bank-emails"
                rows={4}
                value={pastedEmailText}
                onChange={(e) => setPastedEmailText(e.target.value)}
                placeholder="Paste GTBank/Zenith/Access SMS alerts, OPay/PalmPay/Kuda transfer confirmations, WhatsApp receipts, or emails here..."
                className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Tip: Separate multiple alerts with --- or line breaks
                </span>
                <button
                  type="button"
                  disabled={!pastedEmailText.trim() || isUploadingStatement}
                  onClick={() => void handleSubmitEmailText()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
                >
                  {isUploadingStatement ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Auditing...
                    </>
                  ) : (
                    'Audit Pasted Alerts'
                  )}
                </button>
              </div>
            </div>

            {emailAuditSuccess && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>{emailAuditSuccess}</span>
              </div>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>No sign-in required</span>
            <span aria-hidden="true">·</span>
            <span>Saved temporarily in this browser</span>
            <span aria-hidden="true">·</span>
            <span>Survives page refresh</span>
          </div>
        </section>
      </div>
    </div>
  );
};
