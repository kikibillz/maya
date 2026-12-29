export type TransactionCategory =
  | 'Income & Payroll'
  | 'Housing & Utilities'
  | 'Software & Subscriptions'
  | 'Dining & Groceries'
  | 'Transfers & Remittance'
  | 'Bank Fees & Interest'
  | 'Travel & Transport'
  | 'Healthcare & Insurance'
  | 'Shopping & Retail'
  | 'Other';

export type ReviewStatus = 'pending' | 'legit' | 'disputed' | 'cancel_sub';

export type TaxTag = 'personal' | 'business' | 'tax_deductible';

export interface BudgetPreferences {
  paydayDay: number;
  warningThresholdPct?: number;
  categoryCaps: Partial<Record<TransactionCategory, number>>;
  mutedAlertCategories?: TransactionCategory[];
  savingsGoalTarget?: number;
  savingsGoalMonths?: number;
}

export interface MatchedEmailReceipt {
  subject: string;
  from: string;
  date: string;
  summary: string;
}

export interface AuditTransaction {
  id: string;
  date: string;
  description: string;
  merchant: string;
  category: TransactionCategory;
  type: 'credit' | 'debit';
  amount: number;
  currency: string;
  balanceAfter?: number | null;
  source: 'pdf' | 'gmail';
  sourceRef: string;
  flagReason?: string | null;
  isRecurring?: boolean;
  isSelfTransfer?: boolean;
  taxTag?: TaxTag;
  matchedReceipt?: MatchedEmailReceipt | null;
}

export interface AuditFinding {
  id: string;
  severity: 'critical' | 'warning' | 'nominal';
  kind: 'duplicate' | 'fee' | 'anomaly' | 'subscription' | 'reconciliation' | 'cashflow';
  title: string;
  detail: string;
  impactAmount?: number | null;
  currency?: string;
  relatedTransactionIds: string[];
  reviewStatus?: ReviewStatus;
}

export interface StatementDocument {
  id: string;
  fileName: string;
  source: 'pdf_upload' | 'gmail_attachment' | 'gmail_alerts';
  bankName: string;
  accountSuffix?: string | null;
  periodLabel: string;
  currency: string;
  openingBalance?: number | null;
  closingBalance?: number | null;
  reportedInflows?: number | null;
  reportedOutflows?: number | null;
  computedInflows: number;
  computedOutflows: number;
  reconciliationDelta?: number | null;
  reconciled: boolean;
  transactionCount: number;
  auditedAt: string;
  executiveSummary: string;
  isSample?: boolean;
}

export interface GmailDiscoveredAttachment {
  messageId: string;
  attachmentId: string;
  fileName: string;
  subject: string;
  from: string;
  date: string;
  size: number;
  audited?: boolean;
}

export interface AuditDataset {
  documents: StatementDocument[];
  transactions: AuditTransaction[];
  findings: AuditFinding[];
}

export type PersonRelationshipTag =
  | 'family'
  | 'friend'
  | 'contractor'
  | 'landlord'
  | 'client'
  | 'business'
  | 'loan'
  | 'other';

export interface PersonProfile {
  id: string;
  displayName: string;
  aliases: string[];
  relationship: PersonRelationshipTag;
  notes?: string;
  entityType?: 'person' | 'merchant';
  createdAt: string;
}

export interface AnalystInquiryMessage {
  id: string;
  role: 'user' | 'analyst';
  content: string;
  timestamp: string;
}
