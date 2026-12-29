import type {
  AuditFinding,
  AuditTransaction,
  BudgetPreferences,
  PersonProfile,
  PersonRelationshipTag,
  StatementDocument,
  TaxTag,
  TransactionCategory,
} from '../types/audit';

export function formatCurrency(amount: number, currency = 'NGN'): string {
  const safeCode = /^[A-Z]{3}$/.test(currency) ? currency : 'NGN';
  if (safeCode === 'NGN') {
    const sign = amount < 0 ? '-' : '';
    const abs = Math.abs(amount);
    return `${sign}₦${abs.toLocaleString('en-NG', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: safeCode,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${safeCode} ${amount.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
}

export function formatCompactCurrency(amount: number, currency = 'NGN'): string {
  const safeCode = /^[A-Z]{3}$/.test(currency) ? currency : 'NGN';
  if (safeCode === 'NGN') {
    const sign = amount < 0 ? '-' : '';
    const abs = Math.abs(amount);
    if (abs >= 1_000_000) {
      return `${sign}₦${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
    }
    if (abs >= 100_000) {
      return `${sign}₦${Math.round(abs / 1_000)}K`;
    }
    return `${sign}₦${Math.round(abs).toLocaleString('en-NG')}`;
  }
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: safeCode,
      notation: Math.abs(amount) >= 100000 ? 'compact' : 'standard',
      maximumFractionDigits: Math.abs(amount) >= 100000 ? 1 : 0,
    }).format(amount);
  } catch {
    return `${safeCode} ${Math.round(amount).toLocaleString('en-US')}`;
  }
}

export interface MonthlyFlowBucket {
  monthKey: string;
  label: string;
  inflows: number;
  outflows: number;
  net: number;
  count: number;
}

export interface CategoryBreakdownItem {
  category: string;
  total: number;
  count: number;
  sharePct: number;
}

export interface MerchantSummaryItem {
  merchant: string;
  total: number;
  totalReceived: number;
  count: number;
  sentCount: number;
  category: string;
  isRecurring: boolean;
  isTransfer: boolean;
  lastDate: string;
  profileId?: string;
  relationship?: PersonRelationshipTag;
  isMerged?: boolean;
  aliasCount?: number;
}

export interface SubscriptionRadarItem {
  merchant: string;
  category: string;
  latestAmount: number;
  previousAmount: number | null;
  deltaAmount: number | null;
  annualizedCost: number;
  occurrences: number;
  lastDate: string;
  hasReceipt: boolean;
}

export interface IdenticalTransferGroup {
  amount: number;
  currency: string;
  count: number;
  total: number;
  dates: string[];
  sameDayCount: number;
}

export interface RecipientBreakdownSummary {
  query: string;
  totalSent: number;
  sentCount: number;
  totalReceived: number;
  receivedCount: number;
  netSent: number;
  averageSent: number;
  identicalTransferCount: number;
  sameDayIdenticalCount: number;
  identicalGroups: IdenticalTransferGroup[];
  firstDate: string | null;
  lastDate: string | null;
  byYear: Array<{
    year: string;
    sent: number;
    sentCount: number;
    received: number;
    receivedCount: number;
    count: number;
  }>;
  matchingTransactions: AuditTransaction[];
  selfTransfersExcludedCount: number;
  selfTransfersExcludedTotal: number;
  matchedProfile: PersonProfile | null;
  expandedAliases: string[];
}

export interface PeopleDirectoryEntry {
  key: string;
  profileId: string | null;
  displayName: string;
  aliases: string[];
  relationship: PersonRelationshipTag | null;
  notes: string;
  isPerson: boolean;
  isMerged: boolean;
  totalSent: number;
  sentCount: number;
  totalReceived: number;
  receivedCount: number;
  netSent: number;
  averageSent: number;
  selfTransfersCount: number;
  selfTransfersTotal: number;
  totalTxCount: number;
  firstDate: string | null;
  lastDate: string | null;
  primaryCategory: string;
  sources: Array<'pdf' | 'gmail'>;
  identicalTransferCount: number;
  sameDayIdenticalCount: number;
  identicalGroups: IdenticalTransferGroup[];
  byYear: Array<{
    year: string;
    sent: number;
    sentCount: number;
    received: number;
    receivedCount: number;
    count: number;
  }>;
  matchingTransactions: AuditTransaction[];
}

export interface SuggestedMergeGroup {
  id: string;
  suggestedName: string;
  reason: string;
  confidence: 'high' | 'medium';
  entryKeys: string[];
  entryNames: string[];
  combinedTxCount: number;
  combinedTotalSent: number;
}

export interface PeopleDirectoryResult {
  entries: PeopleDirectoryEntry[];
  peopleCount: number;
  merchantsCount: number;
  totalSentToPeople: number;
  totalReceivedFromPeople: number;
  suggestedMerges: SuggestedMergeGroup[];
}

export interface AuditMetricsSummary {
  primaryCurrency: string;
  totalInflows: number;
  totalOutflows: number;
  netCashflow: number;
  savingsRatePct: number | null;
  totalFees: number;
  recurringTotal: number;
  recoverableSavings: number;
  matchedReceiptsCount: number;
  selfTransfersTotal: number;
  selfTransfersCount: number;
  avgMonthlyInflow: number;
  avgMonthlyOutflow: number;
  spendingPacePct: number | null;
  flaggedCount: number;
  criticalFindingsCount: number;
  warningFindingsCount: number;
  pendingReviewCount: number;
  monthlyBuckets: MonthlyFlowBucket[];
  categoryBreakdown: CategoryBreakdownItem[];
  topMerchants: MerchantSummaryItem[];
  topRecipients: MerchantSummaryItem[];
  allRecipients: MerchantSummaryItem[];
  subscriptions: SubscriptionRadarItem[];
}

export function extractAvailableYears(transactions: AuditTransaction[]): string[] {
  const years = new Set<string>();
  for (const tx of transactions) {
    if (/^\d{4}/.test(tx.date)) {
      years.add(tx.date.slice(0, 4));
    }
  }
  return Array.from(years).sort((a, b) => b.localeCompare(a));
}

export function filterTransactionsByYear(
  transactions: AuditTransaction[],
  selectedYear: string
): AuditTransaction[] {
  if (!selectedYear || selectedYear === 'all') return transactions;
  return transactions.filter((tx) => tx.date.startsWith(`${selectedYear}-`));
}

export function filterFindingsByYear(
  findings: AuditFinding[],
  allTransactions: AuditTransaction[],
  selectedYear: string
): AuditFinding[] {
  if (!selectedYear || selectedYear === 'all') return findings;
  const yearTxIds = new Set(
    allTransactions
      .filter((tx) => tx.date.startsWith(`${selectedYear}-`))
      .map((tx) => tx.id)
  );
  return findings.filter((f) => {
    if (f.relatedTransactionIds.length === 0) return true;
    return f.relatedTransactionIds.some((id) => yearTxIds.has(id));
  });
}

function levenshteinDistance(a: string, b: string, maxDist = 3): number {
  if (a === b) return 0;
  const al = a.length;
  const bl = b.length;
  if (Math.abs(al - bl) > maxDist) return maxDist + 1;
  if (al === 0) return bl;
  if (bl === 0) return al;

  let prev = new Array<number>(bl + 1);
  let curr = new Array<number>(bl + 1);
  for (let j = 0; j <= bl; j++) prev[j] = j;

  for (let i = 1; i <= al; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= bl; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[bl];
}

function tokenizeForSearch(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function tokenMatchesFuzzy(
  queryToken: string,
  candidateTokens: string[],
  allowInitial: boolean
): boolean {
  if (!queryToken) return true;
  for (const ct of candidateTokens) {
    if (ct === queryToken) return true;
    if (ct.includes(queryToken)) return true;
    if (queryToken.length >= 4 && ct.length >= 3 && queryToken.includes(ct)) {
      return true;
    }
    if (
      allowInitial &&
      queryToken.length === 1 &&
      /^[a-z]$/.test(queryToken) &&
      ct.startsWith(queryToken)
    ) {
      return true;
    }
    if (queryToken.length >= 4 && ct.length >= 4) {
      const maxDist = queryToken.length >= 6 ? 2 : 1;
      if (levenshteinDistance(queryToken, ct, maxDist) <= maxDist) {
        return true;
      }
    }
  }
  return false;
}

export function isTransferTransaction(tx: AuditTransaction): boolean {
  return (
    tx.category === 'Transfers & Remittance' ||
    /\b(nip|opay|palmpay|kuda|moniepoint|trf|zelle|venmo|cash app|paypal|transfer|wire|remit|sent to)\b/i.test(
      `${tx.merchant} ${tx.description}`
    )
  );
}

export function findMatchingProfileForTx(
  tx: AuditTransaction,
  profiles?: PersonProfile[]
): PersonProfile | null {
  if (!profiles || profiles.length === 0) return null;
  const rawMerchant = (tx.merchant || tx.description || '').trim();
  const txNorm = normalizeMerchantLabel(rawMerchant).toLowerCase();
  const txCanonical = canonicalMerchantKey(rawMerchant);
  const rawLower = rawMerchant.toLowerCase();

  for (const profile of profiles) {
    for (const alias of profile.aliases) {
      const aliasTrim = alias.trim();
      if (!aliasTrim) continue;
      const aliasLower = aliasTrim.toLowerCase();
      if (aliasLower === rawLower) return profile;
      const aliasNorm = normalizeMerchantLabel(aliasTrim).toLowerCase();
      if (aliasNorm && txNorm && aliasNorm === txNorm) return profile;
      const aliasCanon = canonicalMerchantKey(aliasTrim);
      if (aliasCanon && aliasCanon.length >= 3 && aliasCanon === txCanonical) {
        return profile;
      }
    }
  }
  return null;
}

export function findMatchingProfilesForQuery(
  query: string,
  profiles?: PersonProfile[]
): PersonProfile[] {
  if (!profiles || profiles.length === 0) return [];
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return [];
  const qTokens = tokenizeForSearch(trimmed);
  const qCanon = canonicalMerchantKey(trimmed);

  return profiles.filter((p) => {
    const names = [p.displayName, ...p.aliases];
    const hayTokens = tokenizeForSearch(
      `${p.displayName} ${p.aliases.join(' ')} ${p.relationship} ${p.notes ?? ''}`
    );
    if (names.some((n) => n.toLowerCase().includes(trimmed))) return true;
    if (
      qCanon.length >= 3 &&
      names.some((n) => canonicalMerchantKey(n) === qCanon)
    ) {
      return true;
    }
    if (
      qTokens.length > 0 &&
      qTokens.every((qt) =>
        tokenMatchesFuzzy(qt, hayTokens, qTokens.length >= 2)
      )
    ) {
      return true;
    }
    return false;
  });
}

export function matchesNameQuery(
  tx: AuditTransaction,
  query: string,
  profiles?: PersonProfile[]
): boolean {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return true;

  // Check if query matches any saved PersonProfile (expands across all aliases)
  if (profiles && profiles.length > 0) {
    const matchedProfiles = findMatchingProfilesForQuery(trimmed, profiles);
    if (matchedProfiles.length > 0) {
      const txProfile = findMatchingProfileForTx(tx, profiles);
      if (txProfile && matchedProfiles.some((mp) => mp.id === txProfile.id)) {
        return true;
      }
    }
  }

  const hayText = `${tx.merchant} ${tx.description} ${tx.category} ${tx.sourceRef} ${
    tx.matchedReceipt?.subject ?? ''
  } ${tx.matchedReceipt?.from ?? ''} ${tx.matchedReceipt?.summary ?? ''}`.toLowerCase();

  if (hayText.includes(trimmed)) return true;

  const queryCanonical = canonicalMerchantKey(query);
  if (
    queryCanonical.length >= 3 &&
    canonicalMerchantKey(tx.merchant || tx.description) === queryCanonical
  ) {
    return true;
  }

  const queryTokens = tokenizeForSearch(trimmed);
  if (queryTokens.length === 0) return false;

  const candidateTokens = tokenizeForSearch(hayText);
  const allowInitial = queryTokens.length >= 2;
  if (
    queryTokens.every((qt) => tokenMatchesFuzzy(qt, candidateTokens, allowInitial))
  ) {
    return true;
  }

  // Handle flipped multi-word merchant names against normalized merchant tokens
  const merchantNormTokens = tokenizeForSearch(
    normalizeMerchantLabel(tx.merchant || tx.description)
  );
  if (
    queryTokens.length >= 2 &&
    queryTokens.every((qt) =>
      tokenMatchesFuzzy(qt, merchantNormTokens, true)
    )
  ) {
    return true;
  }

  return false;
}

function computeIdenticalGroups(transactions: AuditTransaction[]): {
  identicalGroups: IdenticalTransferGroup[];
  identicalTransferCount: number;
  sameDayIdenticalCount: number;
} {
  const amountGroups = new Map<
    string,
    { amount: number; currency: string; dates: string[] }
  >();

  for (const tx of transactions) {
    if (tx.type !== 'debit' || tx.isSelfTransfer) continue;
    const amtKey = `${tx.currency}|${tx.amount.toFixed(2)}`;
    const grp = amountGroups.get(amtKey) ?? {
      amount: tx.amount,
      currency: tx.currency,
      dates: [],
    };
    grp.dates.push(tx.date);
    amountGroups.set(amtKey, grp);
  }

  const identicalGroups: IdenticalTransferGroup[] = [];
  let identicalTransferCount = 0;
  let sameDayIdenticalCount = 0;

  for (const grp of amountGroups.values()) {
    if (grp.dates.length < 2) continue;
    const dateFreq = new Map<string, number>();
    for (const d of grp.dates) {
      dateFreq.set(d, (dateFreq.get(d) ?? 0) + 1);
    }
    let sameDay = 0;
    for (const freq of dateFreq.values()) {
      if (freq >= 2) sameDay += freq;
    }
    const count = grp.dates.length;
    identicalTransferCount += count;
    sameDayIdenticalCount += sameDay;
    identicalGroups.push({
      amount: grp.amount,
      currency: grp.currency,
      count,
      total: Number((grp.amount * count).toFixed(2)),
      dates: [...grp.dates].sort((a, b) => b.localeCompare(a)),
      sameDayCount: sameDay,
    });
  }

  identicalGroups.sort((a, b) => b.count - a.count || b.total - a.total);
  return { identicalGroups, identicalTransferCount, sameDayIdenticalCount };
}

export function computeRecipientBreakdown(
  transactions: AuditTransaction[],
  query: string,
  peopleProfiles?: PersonProfile[]
): RecipientBreakdownSummary {
  const trimmed = query.trim();
  if (!trimmed) {
    return {
      query: '',
      totalSent: 0,
      sentCount: 0,
      totalReceived: 0,
      receivedCount: 0,
      netSent: 0,
      averageSent: 0,
      identicalTransferCount: 0,
      sameDayIdenticalCount: 0,
      identicalGroups: [],
      firstDate: null,
      lastDate: null,
      byYear: [],
      matchingTransactions: [],
      selfTransfersExcludedCount: 0,
      selfTransfersExcludedTotal: 0,
      matchedProfile: null,
      expandedAliases: [],
    };
  }

  const matchingProfiles = findMatchingProfilesForQuery(trimmed, peopleProfiles);
  const matchedProfile = matchingProfiles.length === 1 ? matchingProfiles[0] : null;

  const matching = transactions
    .filter((tx) => matchesNameQuery(tx, trimmed, peopleProfiles))
    .sort((a, b) => b.date.localeCompare(a.date));

  let totalSent = 0;
  let sentCount = 0;
  let totalReceived = 0;
  let receivedCount = 0;
  let selfTransfersExcludedCount = 0;
  let selfTransfersExcludedTotal = 0;
  let firstDate: string | null = null;
  let lastDate: string | null = null;
  const aliasSet = new Set<string>();
  const yearMap = new Map<
    string,
    {
      sent: number;
      sentCount: number;
      received: number;
      receivedCount: number;
      count: number;
    }
  >();

  for (const tx of matching) {
    if (tx.merchant) aliasSet.add(tx.merchant.trim());

    if (tx.isSelfTransfer) {
      selfTransfersExcludedCount += 1;
      if (tx.type === 'debit') {
        selfTransfersExcludedTotal += tx.amount;
      }
      continue;
    }

    const year = /^\d{4}/.test(tx.date) ? tx.date.slice(0, 4) : 'Unknown';
    const prev = yearMap.get(year) ?? {
      sent: 0,
      sentCount: 0,
      received: 0,
      receivedCount: 0,
      count: 0,
    };

    if (tx.type === 'debit') {
      totalSent += tx.amount;
      sentCount += 1;
      prev.sent += tx.amount;
      prev.sentCount += 1;
    } else {
      totalReceived += tx.amount;
      receivedCount += 1;
      prev.received += tx.amount;
      prev.receivedCount += 1;
    }

    prev.count += 1;
    yearMap.set(year, prev);

    if (!firstDate || tx.date < firstDate) firstDate = tx.date;
    if (!lastDate || tx.date > lastDate) lastDate = tx.date;
  }

  const { identicalGroups, identicalTransferCount, sameDayIdenticalCount } =
    computeIdenticalGroups(matching);

  const byYear = Array.from(yearMap.entries())
    .map(([year, stats]) => ({ year, ...stats }))
    .sort((a, b) => b.year.localeCompare(a.year));

  return {
    query: trimmed,
    totalSent,
    sentCount,
    totalReceived,
    receivedCount,
    netSent: totalSent - totalReceived,
    averageSent: sentCount > 0 ? totalSent / sentCount : 0,
    identicalTransferCount,
    sameDayIdenticalCount,
    identicalGroups,
    firstDate,
    lastDate,
    byYear,
    matchingTransactions: matching,
    selfTransfersExcludedCount,
    selfTransfersExcludedTotal,
    matchedProfile,
    expandedAliases: Array.from(aliasSet).sort((a, b) => a.localeCompare(b)),
  };
}

const KNOWN_MERCHANT_REGEX =
  /\b(uber|bolt|jumia|konga|shoprite|spar|chicken republic|kfc|dominos|starbucks|cafe|coffee|restaurant|hotel|airbnb|netflix|spotify|apple|google|amazon|aws|microsoft|cloudstream|adobe|figma|slack|zoom|notion|mtn|airtel|glo|9mobile|dstv|gotv|startimes|ikedc|ekedc|aedc|ibedc|phcn|electricity|power|fuel|station|totalenergies|mobil|oando|shell|airline|air peace|arik|dana|ibom|fly|pharmacy|hospital|clinic|dental|insurance|supermarket|mart|store|mall|pos fee|stamp duty|emtl|sms alert|account maintenance|vat|commission|bank charge|interest|card fee|cot|charge|levy|salary|payroll)\b/i;

function classifyIsPerson(
  displayName: string,
  aliases: string[],
  txs: AuditTransaction[],
  profile: PersonProfile | null
): boolean {
  if (profile?.entityType === 'person') return true;
  if (profile?.entityType === 'merchant') return false;
  if (
    profile?.relationship &&
    ['family', 'friend', 'contractor', 'landlord', 'client', 'loan'].includes(
      profile.relationship
    )
  ) {
    return true;
  }

  const combined = `${displayName} ${aliases.join(' ')}`;
  if (KNOWN_MERCHANT_REGEX.test(combined)) return false;

  const hasNonTransferCommercialCat = txs.every((t) =>
    [
      'Bank Fees & Interest',
      'Software & Subscriptions',
      'Housing & Utilities',
      'Travel & Transport',
      'Dining & Groceries',
      'Shopping & Retail',
      'Healthcare & Insurance',
      'Income & Payroll',
    ].includes(t.category)
  );
  if (hasNonTransferCommercialCat) return false;

  const hasTransferCat = txs.some(
    (t) => t.category === 'Transfers & Remittance' || isTransferTransaction(t)
  );
  if (hasTransferCat) return true;

  // Heuristic: 2-word alpha name looks like a person
  const normTokens = normalizeMerchantLabel(displayName)
    .split(/\s+/)
    .filter((w) => /^[a-zA-Z]+$/.test(w) && w.length >= 2);
  if (normTokens.length === 2 || normTokens.length === 3) {
    const looksBusiness =
      /\b(ltd|llc|inc|plc|corp|limited|ventures|enterprises|services|solutions|global|group|media|studio|tech|labs|mart|shop|store|cafe|bar|lounge|kitchen)\b/i.test(
        combined
      );
    if (!looksBusiness) return true;
  }
  return false;
}

function toTitleCaseIfAllCaps(name: string): string {
  const clean = name.trim();
  if (!clean) return clean;
  if (clean === clean.toUpperCase() && /[A-Z]{3}/.test(clean)) {
    return clean
      .toLowerCase()
      .replace(/\b[a-z]/g, (c) => c.toUpperCase());
  }
  return clean;
}

export function buildPeopleDirectory(
  transactions: AuditTransaction[],
  peopleProfiles: PersonProfile[] = []
): PeopleDirectoryResult {
  const groupMap = new Map<
    string,
    {
      key: string;
      profile: PersonProfile | null;
      aliases: Set<string>;
      txs: AuditTransaction[];
      categoryCounts: Map<string, number>;
      sources: Set<'pdf' | 'gmail'>;
    }
  >();

  // Seed empty saved profiles so user-added contacts/aliases appear immediately
  for (const profile of peopleProfiles) {
    const key = `profile:${profile.id}`;
    groupMap.set(key, {
      key,
      profile,
      aliases: new Set(profile.aliases.map((a) => a.trim()).filter(Boolean)),
      txs: [],
      categoryCounts: new Map(),
      sources: new Set(),
    });
  }

  for (const tx of transactions) {
    const rawName = (tx.merchant || tx.description || 'Unknown').trim();
    const matchedProfile = findMatchingProfileForTx(tx, peopleProfiles);
    const key = matchedProfile
      ? `profile:${matchedProfile.id}`
      : `auto:${canonicalMerchantKey(rawName)}`;

    let bucket = groupMap.get(key);
    if (!bucket) {
      bucket = {
        key,
        profile: matchedProfile,
        aliases: new Set(),
        txs: [],
        categoryCounts: new Map(),
        sources: new Set(),
      };
      groupMap.set(key, bucket);
    }

    if (rawName) bucket.aliases.add(rawName);
    bucket.txs.push(tx);
    bucket.sources.add(tx.source);
    bucket.categoryCounts.set(
      tx.category,
      (bucket.categoryCounts.get(tx.category) ?? 0) + 1
    );
  }

  const entries: PeopleDirectoryEntry[] = [];
  for (const bucket of groupMap.values()) {
    const aliasArr = Array.from(bucket.aliases).sort((a, b) => a.localeCompare(b));
    const displayName = bucket.profile
      ? bucket.profile.displayName
      : toTitleCaseIfAllCaps(
          normalizeMerchantLabel(aliasArr[0] || 'Unknown') || aliasArr[0] || 'Unknown'
        );

    const sortedTxs = [...bucket.txs].sort((a, b) => b.date.localeCompare(a.date));
    let totalSent = 0;
    let sentCount = 0;
    let totalReceived = 0;
    let receivedCount = 0;
    let selfTransfersCount = 0;
    let selfTransfersTotal = 0;
    let firstDate: string | null = null;
    let lastDate: string | null = null;
    const yearMap = new Map<
      string,
      {
        sent: number;
        sentCount: number;
        received: number;
        receivedCount: number;
        count: number;
      }
    >();

    for (const tx of sortedTxs) {
      if (tx.isSelfTransfer) {
        selfTransfersCount += 1;
        if (tx.type === 'debit') selfTransfersTotal += tx.amount;
        continue;
      }
      const year = /^\d{4}/.test(tx.date) ? tx.date.slice(0, 4) : 'Unknown';
      const prev = yearMap.get(year) ?? {
        sent: 0,
        sentCount: 0,
        received: 0,
        receivedCount: 0,
        count: 0,
      };
      if (tx.type === 'debit') {
        totalSent += tx.amount;
        sentCount += 1;
        prev.sent += tx.amount;
        prev.sentCount += 1;
      } else {
        totalReceived += tx.amount;
        receivedCount += 1;
        prev.received += tx.amount;
        prev.receivedCount += 1;
      }
      prev.count += 1;
      yearMap.set(year, prev);
      if (!firstDate || tx.date < firstDate) firstDate = tx.date;
      if (!lastDate || tx.date > lastDate) lastDate = tx.date;
    }

    const { identicalGroups, identicalTransferCount, sameDayIdenticalCount } =
      computeIdenticalGroups(sortedTxs);

    const primaryCategory =
      Array.from(bucket.categoryCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ??
      'Transfers & Remittance';

    const byYear = Array.from(yearMap.entries())
      .map(([year, stats]) => ({ year, ...stats }))
      .sort((a, b) => b.year.localeCompare(a.year));

    const isPerson = classifyIsPerson(displayName, aliasArr, sortedTxs, bucket.profile);

    entries.push({
      key: bucket.key,
      profileId: bucket.profile?.id ?? null,
      displayName,
      aliases: aliasArr,
      relationship: bucket.profile?.relationship ?? null,
      notes: bucket.profile?.notes ?? '',
      isPerson,
      isMerged: Boolean(bucket.profile && aliasArr.length >= 2),
      totalSent,
      sentCount,
      totalReceived,
      receivedCount,
      netSent: totalSent - totalReceived,
      averageSent: sentCount > 0 ? totalSent / sentCount : 0,
      selfTransfersCount,
      selfTransfersTotal,
      totalTxCount: sortedTxs.length,
      firstDate,
      lastDate,
      primaryCategory,
      sources: Array.from(bucket.sources),
      identicalTransferCount,
      sameDayIdenticalCount,
      identicalGroups,
      byYear,
      matchingTransactions: sortedTxs,
    });
  }

  entries.sort(
    (a, b) =>
      b.totalSent + b.totalReceived - (a.totalSent + a.totalReceived) ||
      b.totalTxCount - a.totalTxCount ||
      a.displayName.localeCompare(b.displayName)
  );

  // Suggest likely duplicate name merges across entries
  const suggestedMerges: SuggestedMergeGroup[] = [];
  const usedPairs = new Set<string>();
  const genericStop = new Set([
    'transfer', 'payment', 'store', 'shop', 'online', 'mobile', 'bank', 'card',
    'pos', 'web', 'nip', 'debit', 'credit', 'service', 'services', 'account',
    'lagos', 'abuja', 'nigeria', 'wallet', 'global', 'group',
  ]);

  const entryMeta = entries.slice(0, 80).map((e) => {
    const norm = normalizeMerchantLabel(e.displayName).toLowerCase();
    const tokens = norm
      .split(/\s+/)
      .filter((t) => t.length >= 1 && !genericStop.has(t));
    return { entry: e, norm, tokens };
  });

  for (let i = 0; i < entryMeta.length; i++) {
    const a = entryMeta[i];
    if (a.entry.totalTxCount === 0 || a.tokens.length === 0) continue;
    for (let j = i + 1; j < entryMeta.length; j++) {
      const b = entryMeta[j];
      if (b.entry.totalTxCount === 0 || b.tokens.length === 0) continue;
      // Don't suggest merging two already-saved separate profiles
      if (a.entry.profileId && b.entry.profileId) continue;

      const pairId = [a.entry.key, b.entry.key].sort().join('||');
      if (usedPairs.has(pairId)) continue;

      let reason = '';
      let confidence: 'high' | 'medium' = 'medium';

      // 1. Close typo match on canonical display names
      if (
        a.norm.length >= 6 &&
        b.norm.length >= 6 &&
        a.norm !== b.norm &&
        levenshteinDistance(a.norm, b.norm, 2) <= 2
      ) {
        reason = 'Very similar spelling';
        confidence = 'high';
      }

      // 2. Same surname (>=4 chars) + matching initial (e.g. "S. Adeyemi" vs "Sarah Adeyemi")
      if (!reason && a.tokens.length >= 2 && b.tokens.length >= 2) {
        const longShared = a.tokens.filter(
          (ta) => ta.length >= 4 && b.tokens.some((tb) => tb === ta)
        );
        if (longShared.length >= 1) {
          const aOther = a.tokens.filter((t) => !longShared.includes(t));
          const bOther = b.tokens.filter((t) => !longShared.includes(t));
          const initialMatch = aOther.some((ao) =>
            bOther.some(
              (bo) =>
                (ao.length === 1 && bo.startsWith(ao)) ||
                (bo.length === 1 && ao.startsWith(bo))
            )
          );
          if (initialMatch) {
            reason = `Shared name "${longShared[0]}" + matching initial`;
            confidence = 'high';
          } else if (longShared.length >= 2) {
            reason = 'Shared multiple name words';
            confidence = 'high';
          } else if (a.entry.isPerson && b.entry.isPerson && longShared[0].length >= 5) {
            const aFirst = aOther[0] || '';
            const bFirst = bOther[0] || '';
            if (
              aFirst.length >= 4 &&
              bFirst.length >= 4 &&
              levenshteinDistance(aFirst, bFirst, 2) <= 2
            ) {
              reason = `Shared surname "${longShared[0]}" + similar first name`;
              confidence = 'medium';
            }
          }
        }
      }

      // 3. Single strong token subset (e.g. "Grace Olamiju" vs "Grace Olamiju Transfer")
      if (!reason && (a.tokens.length >= 2 || b.tokens.length >= 2)) {
        const shorter = a.tokens.length <= b.tokens.length ? a.tokens : b.tokens;
        const longer = a.tokens.length <= b.tokens.length ? b.tokens : a.tokens;
        if (
          shorter.length >= 1 &&
          shorter.every((s) => s.length >= 4 && longer.includes(s)) &&
          Math.abs(shorter.length - longer.length) <= 2 &&
          (a.entry.isPerson === b.entry.isPerson)
        ) {
          reason = 'One name is contained in the other';
          confidence = shorter.length >= 2 ? 'high' : 'medium';
        }
      }

      if (reason) {
        usedPairs.add(pairId);
        const preferred =
          a.entry.displayName.length >= b.entry.displayName.length
            ? a.entry.displayName
            : b.entry.displayName;
        suggestedMerges.push({
          id: pairId,
          suggestedName: preferred,
          reason,
          confidence,
          entryKeys: [a.entry.key, b.entry.key],
          entryNames: [a.entry.displayName, b.entry.displayName],
          combinedTxCount: a.entry.totalTxCount + b.entry.totalTxCount,
          combinedTotalSent: a.entry.totalSent + b.entry.totalSent,
        });
      }
    }
  }

  suggestedMerges.sort((a, b) => {
    if (a.confidence !== b.confidence) return a.confidence === 'high' ? -1 : 1;
    return b.combinedTotalSent - a.combinedTotalSent;
  });

  const peopleEntries = entries.filter((e) => e.isPerson);
  const peopleCount = peopleEntries.length;
  const merchantsCount = entries.length - peopleCount;
  const totalSentToPeople = peopleEntries.reduce((s, e) => s + e.totalSent, 0);
  const totalReceivedFromPeople = peopleEntries.reduce(
    (s, e) => s + e.totalReceived,
    0
  );

  return {
    entries,
    peopleCount,
    merchantsCount,
    totalSentToPeople,
    totalReceivedFromPeople,
    suggestedMerges: suggestedMerges.slice(0, 15),
  };
}

/**
 * Normalizes merchant / person names so flipped 2-word names ("ADEYEMI SARAH" vs
 * "Sarah Adeyemi") or noisy branch/POS suffixes ("UBER *TRIP 48921" vs "UBER LAGOS")
 * merge cleanly into a single canonical key.
 */
export function normalizeMerchantLabel(rawName: string): string {
  const cleaned = rawName
    .replace(/\b(pos|web\s*pay|nip\s*trf\s*to|nip\s*transfer\s*to|trf\s*to|transfer\s*to|via\s*nip)\b/gi, ' ')
    .replace(/\b(ref|txn|id)[:#\s]*[a-z0-9-]+/gi, ' ')
    .replace(/\*[a-z0-9]+/gi, ' ')
    .replace(/\b(victoria island|lekki|ikeja|lagos|abuja|ng|nigeria)\b/gi, ' ')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || rawName.trim();
}

export function canonicalMerchantKey(rawName: string): string {
  const normalized = normalizeMerchantLabel(rawName).toLowerCase();
  const tokens = normalized.split(/\s+/).filter((w) => w.length >= 2);
  if (tokens.length === 0) return rawName.trim().toLowerCase();
  // Merge flipped 2-word person names ("ADEYEMI SARAH" <-> "Sarah Adeyemi")
  if (tokens.length === 2 && /^[a-z]+$/.test(tokens[0]) && /^[a-z]+$/.test(tokens[1])) {
    return [...tokens].sort().join(' ');
  }
  return tokens.slice(0, 3).join(' ');
}

function significantTokens(text: string): string[] {
  const stop = new Set([
    'the', 'and', 'for', 'via', 'nip', 'trf', 'transfer', 'debit', 'credit',
    'alert', 'payment', 'purchase', 'pos', 'web', 'pay', 'from', 'with',
    'ref', 'ngn', 'lagos', 'nigeria', 'bank', 'acct', 'account', 'date',
  ]);
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 3 && !stop.has(tok));
}

/**
 * Links Gmail/SMS/WhatsApp receipt metadata onto matching PDF statement debits
 * and suppresses overlapping SMS/email alert echoes that duplicate an already
 * audited PDF bank statement entry.
 */
export function linkGmailReceiptsToStatements(
  transactions: AuditTransaction[]
): AuditTransaction[] {
  const toDayNumber = (iso: string): number | null => {
    const t = Date.parse(iso);
    return Number.isFinite(t) ? Math.floor(t / 86_400_000) : null;
  };

  const pdfTxList = transactions.filter((tx) => tx.source === 'pdf');
  const gmailAlerts = transactions.filter((tx) => tx.source === 'gmail');
  if (pdfTxList.length === 0 || gmailAlerts.length === 0) {
    return transactions;
  }

  const matchedReceiptForPdfId = new Map<string, AuditTransaction['matchedReceipt']>();
  const duplicateGmailIdsToDrop = new Set<string>();
  const usedPdfIds = new Set<string>();

  for (const g of gmailAlerts) {
    const gDay = toDayNumber(g.date);
    const gTokens = significantTokens(`${g.merchant} ${g.description}`);

    // Prefer exact-same-day + overlapping token match first, then +/- 3 day receipt match
    const candidates = pdfTxList.filter((pdf) => {
      if (usedPdfIds.has(pdf.id)) return false;
      if (pdf.type !== g.type) return false;
      if (pdf.currency !== g.currency) return false;
      if (Math.abs(pdf.amount - g.amount) > 0.05) return false;
      const pDay = toDayNumber(pdf.date);
      if (gDay !== null && pDay !== null && Math.abs(gDay - pDay) > 3) {
        return false;
      }
      return true;
    });

    if (candidates.length === 0) continue;

    let bestMatch: AuditTransaction | null = null;
    let bestHasOverlap = false;

    for (const cand of candidates) {
      const pDay = toDayNumber(cand.date);
      const dayDiff = gDay !== null && pDay !== null ? Math.abs(gDay - pDay) : 0;
      const pTokens = significantTokens(`${cand.merchant} ${cand.description}`);
      const overlapCount = gTokens.filter((tok) =>
        pTokens.some((pt) => pt.includes(tok) || tok.includes(pt))
      ).length;

      if (overlapCount > 0 && dayDiff <= 1) {
        bestMatch = cand;
        bestHasOverlap = true;
        break;
      }
      if (!bestMatch && g.type === 'debit' && g.matchedReceipt && !cand.matchedReceipt) {
        bestMatch = cand;
      }
    }

    if (bestMatch) {
      usedPdfIds.add(bestMatch.id);
      if (g.matchedReceipt && !bestMatch.matchedReceipt) {
        matchedReceiptForPdfId.set(bestMatch.id, g.matchedReceipt);
      } else if (!bestMatch.matchedReceipt && bestHasOverlap) {
        matchedReceiptForPdfId.set(bestMatch.id, {
          subject: g.description.slice(0, 120),
          from: g.sourceRef,
          date: g.date,
          summary: `${g.merchant} · ${g.description}`.slice(0, 180),
        });
      }
      if (bestHasOverlap) {
        duplicateGmailIdsToDrop.add(g.id);
      }
    }
  }

  return transactions
    .filter((tx) => !duplicateGmailIdsToDrop.has(tx.id))
    .map((tx) => {
      const attached = matchedReceiptForPdfId.get(tx.id);
      if (!attached || tx.matchedReceipt) return tx;
      return {
        ...tx,
        matchedReceipt: attached,
      };
    });
}

/**
 * Automatically detects internal self-transfers (moving money between your own
 * banks/wallets, e.g., GTBank -> OPay/Kuda) without overriding explicit user choices.
 */
export function detectSelfTransfers(
  transactions: AuditTransaction[]
): AuditTransaction[] {
  const toDayNumber = (iso: string): number | null => {
    const t = Date.parse(iso);
    return Number.isFinite(t) ? Math.floor(t / 86_400_000) : null;
  };

  const selfPhrases =
    /\b(self\s*transfer|own\s*account|own\s*acct|my\s*(opay|kuda|palmpay|moniepoint|gtb|zenith|access|uba)|wallet\s*funding|top[\s-]?up\s*wallet|internal\s*transfer|account\s*to\s*account)\b/i;

  const autoMatchedIds = new Set<string>();
  const pairedCreditIds = new Set<string>();

  for (const debitTx of transactions) {
    if (debitTx.type !== 'debit') continue;
    const dDay = toDayNumber(debitTx.date);
    const matchCredit = transactions.find((creditTx) => {
      if (creditTx.type !== 'credit') return false;
      if (pairedCreditIds.has(creditTx.id)) return false;
      if (creditTx.sourceRef === debitTx.sourceRef) return false;
      if (creditTx.currency !== debitTx.currency) return false;
      if (Math.abs(creditTx.amount - debitTx.amount) > 0.05) return false;
      const cDay = toDayNumber(creditTx.date);
      if (dDay !== null && cDay !== null && Math.abs(dDay - cDay) > 2) {
        return false;
      }
      return true;
    });

    if (matchCredit) {
      autoMatchedIds.add(debitTx.id);
      autoMatchedIds.add(matchCredit.id);
      pairedCreditIds.add(matchCredit.id);
    }
  }

  return transactions.map((tx) => {
    if (typeof tx.isSelfTransfer === 'boolean') {
      return tx;
    }
    const textMatch = selfPhrases.test(`${tx.merchant} ${tx.description}`);
    if (textMatch || autoMatchedIds.has(tx.id)) {
      return {
        ...tx,
        isSelfTransfer: true,
        flagReason:
          tx.flagReason || 'Detected internal / self-transfer between own accounts',
      };
    }
    return tx;
  });
}

export function computeAuditMetrics(
  transactions: AuditTransaction[],
  findings: AuditFinding[],
  documents: StatementDocument[],
  peopleProfiles?: PersonProfile[]
): AuditMetricsSummary {
  const primaryCurrency =
    transactions[0]?.currency || documents[0]?.currency || 'NGN';

  let totalInflows = 0;
  let totalOutflows = 0;
  let totalFees = 0;
  let recurringTotal = 0;
  let flaggedCount = 0;
  let matchedReceiptsCount = 0;
  let selfTransfersTotal = 0;
  let selfTransfersCount = 0;

  const monthMap = new Map<string, MonthlyFlowBucket>();
  const categoryMap = new Map<string, { total: number; count: number }>();
  const merchantMap = new Map<
    string,
    {
      displayName: string;
      total: number;
      totalReceived: number;
      count: number;
      sentCount: number;
      category: string;
      isRecurring: boolean;
      isTransfer: boolean;
      lastDate: string;
      profileId?: string;
      relationship?: PersonRelationshipTag;
      aliases: Set<string>;
    }
  >();
  const recurringSeriesMap = new Map<
    string,
    {
      displayName: string;
      entries: Array<{ date: string; amount: number; category: string; hasReceipt: boolean }>;
    }
  >();

  for (const tx of transactions) {
    if (tx.matchedReceipt) {
      matchedReceiptsCount += 1;
    }
    if (tx.flagReason) {
      flaggedCount += 1;
    }

    if (tx.isSelfTransfer) {
      selfTransfersCount += 1;
      if (tx.type === 'debit') {
        selfTransfersTotal += tx.amount;
      }
      continue;
    }

    const rawMerchant = tx.merchant || tx.description;
    const matchedProfile = findMatchingProfileForTx(tx, peopleProfiles);
    const merchantKey = matchedProfile
      ? `profile:${matchedProfile.id}`
      : canonicalMerchantKey(rawMerchant);
    const displayCandidate = matchedProfile
      ? matchedProfile.displayName
      : normalizeMerchantLabel(rawMerchant) || rawMerchant;
    const isTransfer =
      matchedProfile?.entityType === 'person'
        ? true
        : isTransferTransaction(tx);

    if (tx.type === 'credit') {
      totalInflows += tx.amount;
      const existing = merchantMap.get(merchantKey);
      if (existing) {
        existing.totalReceived += tx.amount;
        existing.count += 1;
        existing.aliases.add(rawMerchant);
        if (tx.date > existing.lastDate) existing.lastDate = tx.date;
      } else if (matchedProfile) {
        merchantMap.set(merchantKey, {
          displayName: matchedProfile.displayName,
          total: 0,
          totalReceived: tx.amount,
          count: 1,
          sentCount: 0,
          category: tx.category,
          isRecurring: false,
          isTransfer,
          lastDate: tx.date,
          profileId: matchedProfile.id,
          relationship: matchedProfile.relationship,
          aliases: new Set([rawMerchant]),
        });
      }
    } else {
      totalOutflows += tx.amount;
      if (tx.category === 'Bank Fees & Interest') {
        totalFees += tx.amount;
      }
      if (tx.isRecurring) {
        recurringTotal += tx.amount;
        const series = recurringSeriesMap.get(merchantKey) ?? {
          displayName: matchedProfile ? matchedProfile.displayName : rawMerchant,
          entries: [],
        };
        series.entries.push({
          date: tx.date,
          amount: tx.amount,
          category: tx.category,
          hasReceipt: Boolean(tx.matchedReceipt),
        });
        recurringSeriesMap.set(merchantKey, series);
      }

      const prevCat = categoryMap.get(tx.category) ?? { total: 0, count: 0 };
      categoryMap.set(tx.category, {
        total: prevCat.total + tx.amount,
        count: prevCat.count + 1,
      });

      const prevMerch = merchantMap.get(merchantKey) ?? {
        displayName: matchedProfile
          ? matchedProfile.displayName
          : isTransfer && rawMerchant === rawMerchant.toUpperCase()
          ? displayCandidate.replace(/\b\w/g, (c) => c.toUpperCase())
          : rawMerchant,
        total: 0,
        totalReceived: 0,
        count: 0,
        sentCount: 0,
        category: tx.category,
        isRecurring: false,
        isTransfer,
        lastDate: tx.date,
        profileId: matchedProfile?.id,
        relationship: matchedProfile?.relationship,
        aliases: new Set<string>(),
      };
      prevMerch.aliases.add(rawMerchant);
      merchantMap.set(merchantKey, {
        displayName: matchedProfile ? matchedProfile.displayName : prevMerch.displayName,
        total: prevMerch.total + tx.amount,
        totalReceived: prevMerch.totalReceived,
        count: prevMerch.count + 1,
        sentCount: prevMerch.sentCount + 1,
        category: prevMerch.category,
        isRecurring: prevMerch.isRecurring || Boolean(tx.isRecurring),
        isTransfer: prevMerch.isTransfer || isTransfer,
        lastDate: tx.date > prevMerch.lastDate ? tx.date : prevMerch.lastDate,
        profileId: prevMerch.profileId ?? matchedProfile?.id,
        relationship: prevMerch.relationship ?? matchedProfile?.relationship,
        aliases: prevMerch.aliases,
      });
    }

    const monthKey = /^\d{4}-\d{2}/.test(tx.date) ? tx.date.slice(0, 7) : 'Unknown';
    const existingMonth = monthMap.get(monthKey) ?? {
      monthKey,
      label: formatMonthLabel(monthKey),
      inflows: 0,
      outflows: 0,
      net: 0,
      count: 0,
    };
    if (tx.type === 'credit') {
      existingMonth.inflows += tx.amount;
    } else {
      existingMonth.outflows += tx.amount;
    }
    existingMonth.net = existingMonth.inflows - existingMonth.outflows;
    existingMonth.count += 1;
    monthMap.set(monthKey, existingMonth);
  }

  const netCashflow = totalInflows - totalOutflows;
  const savingsRatePct =
    totalInflows > 0 ? ((totalInflows - totalOutflows) / totalInflows) * 100 : null;

  const monthlyBuckets = Array.from(monthMap.values()).sort((a, b) =>
    a.monthKey.localeCompare(b.monthKey)
  );

  const activeMonths = Math.max(1, monthlyBuckets.length);
  const avgMonthlyInflow = totalInflows / activeMonths;
  const avgMonthlyOutflow = totalOutflows / activeMonths;
  const latestMonth = monthlyBuckets[monthlyBuckets.length - 1];
  const spendingPacePct =
    latestMonth && avgMonthlyInflow > 0
      ? (latestMonth.outflows / avgMonthlyInflow) * 100
      : null;

  const categoryBreakdown: CategoryBreakdownItem[] = Array.from(
    categoryMap.entries()
  )
    .map(([category, stats]) => ({
      category,
      total: stats.total,
      count: stats.count,
      sharePct: totalOutflows > 0 ? (stats.total / totalOutflows) * 100 : 0,
    }))
    .sort((a, b) => b.total - a.total);

  const allRecipients: MerchantSummaryItem[] = Array.from(merchantMap.values())
    .map((stats) => ({
      merchant: stats.displayName,
      total: stats.total,
      totalReceived: stats.totalReceived,
      count: stats.count,
      sentCount: stats.sentCount,
      category: stats.category,
      isRecurring: stats.isRecurring,
      isTransfer: stats.isTransfer,
      lastDate: stats.lastDate,
      profileId: stats.profileId,
      relationship: stats.relationship,
      isMerged: Boolean(stats.profileId && stats.aliases.size >= 2),
      aliasCount: stats.aliases.size,
    }))
    .sort((a, b) => b.total - a.total);

  const topMerchants = allRecipients.slice(0, 8);
  const topRecipients = allRecipients
    .filter((r) => r.isTransfer)
    .concat(allRecipients.filter((r) => !r.isTransfer))
    .slice(0, 8);

  const subscriptions: SubscriptionRadarItem[] = Array.from(
    recurringSeriesMap.values()
  )
    .map((series) => {
      const sorted = [...series.entries].sort((a, b) => a.date.localeCompare(b.date));
      const latest = sorted[sorted.length - 1];
      const prev = sorted.length >= 2 ? sorted[sorted.length - 2] : null;
      const deltaAmount =
        prev && Math.abs(latest.amount - prev.amount) >= 0.01
          ? Number((latest.amount - prev.amount).toFixed(2))
          : null;
      return {
        merchant: series.displayName,
        category: latest.category,
        latestAmount: latest.amount,
        previousAmount: prev ? prev.amount : null,
        deltaAmount,
        annualizedCost: Number((latest.amount * 12).toFixed(2)),
        occurrences: sorted.length,
        lastDate: latest.date,
        hasReceipt: sorted.some((e) => e.hasReceipt),
      };
    })
    .sort((a, b) => {
      const aHike = a.deltaAmount && a.deltaAmount > 0 ? 1 : 0;
      const bHike = b.deltaAmount && b.deltaAmount > 0 ? 1 : 0;
      if (aHike !== bHike) return bHike - aHike;
      return b.latestAmount - a.latestAmount;
    });

  const criticalFindingsCount = findings.filter(
    (f) => f.severity === 'critical'
  ).length;
  const warningFindingsCount = findings.filter(
    (f) => f.severity === 'warning'
  ).length;
  const pendingReviewCount = findings.filter(
    (f) => (f.reviewStatus ?? 'pending') === 'pending' && f.severity !== 'nominal'
  ).length;

  const recoverableSavings = findings
    .filter(
      (f) =>
        (f.severity === 'critical' || f.severity === 'warning') &&
        f.reviewStatus !== 'legit'
    )
    .reduce((sum, f) => sum + (f.impactAmount ?? 0), 0);

  return {
    primaryCurrency,
    totalInflows,
    totalOutflows,
    netCashflow,
    savingsRatePct,
    totalFees,
    recurringTotal,
    recoverableSavings,
    matchedReceiptsCount,
    selfTransfersTotal,
    selfTransfersCount,
    avgMonthlyInflow,
    avgMonthlyOutflow,
    spendingPacePct,
    flaggedCount,
    criticalFindingsCount,
    warningFindingsCount,
    pendingReviewCount,
    monthlyBuckets,
    categoryBreakdown,
    topMerchants,
    topRecipients,
    allRecipients,
    subscriptions,
  };
}

function formatMonthLabel(monthKey: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const [year, month] = monthKey.split('-').map(Number);
  const date = new Date(year, month - 1, 1);
  return date.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
}

export interface CategoryBudgetProgress {
  category: TransactionCategory;
  cap: number;
  spent: number;
  remaining: number;
  pct: number;
  txCount: number;
  status: 'ok' | 'warning' | 'exceeded';
  isMutedAlert: boolean;
}

export interface CategoryCapAlert {
  category: TransactionCategory;
  severity: 'exceeded' | 'warning';
  cap: number;
  spent: number;
  pct: number;
  overageOrRemaining: number;
  txCount: number;
  isMuted: boolean;
}

export interface PaydayBudgetSummary {
  paydayDay: number;
  warningThresholdPct: number;
  daysUntilPayday: number;
  nextPaydayLabel: string;
  activeMonthLabel: string;
  activeMonthSpent: number;
  totalBudgetCap: number;
  remainingBudget: number;
  safeToSpendPerDay: number;
  categoryProgress: CategoryBudgetProgress[];
  alerts: CategoryCapAlert[];
  exceededCount: number;
  warningCount: number;
  nearOrOverCount: number;
}

export function computePaydayAndBudgets(
  transactions: AuditTransaction[],
  budgetPrefs: BudgetPreferences
): PaydayBudgetSummary {
  const paydayDay = Math.min(31, Math.max(1, Math.floor(budgetPrefs.paydayDay || 25)));
  const warningThresholdPct = Math.min(
    99,
    Math.max(50, Math.round(budgetPrefs.warningThresholdPct ?? 80))
  );
  const mutedSet = new Set<TransactionCategory>(
    budgetPrefs.mutedAlertCategories ?? []
  );

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const clampDay = (year: number, monthIdx: number, day: number) => {
    const lastDay = new Date(year, monthIdx + 1, 0).getDate();
    return Math.min(day, lastDay);
  };

  let nextPayday = new Date(
    today.getFullYear(),
    today.getMonth(),
    clampDay(today.getFullYear(), today.getMonth(), paydayDay)
  );
  if (nextPayday <= today) {
    const nextMonth = today.getMonth() + 1;
    const targetYear = today.getFullYear() + Math.floor(nextMonth / 12);
    const targetMonth = nextMonth % 12;
    nextPayday = new Date(
      targetYear,
      targetMonth,
      clampDay(targetYear, targetMonth, paydayDay)
    );
  }

  const daysUntilPayday = Math.max(
    1,
    Math.round((nextPayday.getTime() - today.getTime()) / 86_400_000)
  );
  const nextPaydayLabel = nextPayday.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });

  // Evaluate category budgets against the latest month present in the filtered transactions (excluding self-transfers)
  const nonSelfDebits = transactions.filter(
    (tx) => tx.type === 'debit' && !tx.isSelfTransfer
  );
  const latestMonthKey = nonSelfDebits.reduce((max, tx) => {
    if (/^\d{4}-\d{2}/.test(tx.date)) {
      const m = tx.date.slice(0, 7);
      return m > max ? m : max;
    }
    return max;
  }, '');

  const activeMonthTx = latestMonthKey
    ? nonSelfDebits.filter((tx) => tx.date.startsWith(latestMonthKey))
    : nonSelfDebits;

  const activeMonthLabel = latestMonthKey
    ? formatMonthLabel(latestMonthKey)
    : 'Current Period';

  const spentByCategory = new Map<string, number>();
  const countByCategory = new Map<string, number>();
  let activeMonthSpent = 0;
  for (const tx of activeMonthTx) {
    activeMonthSpent += tx.amount;
    spentByCategory.set(
      tx.category,
      (spentByCategory.get(tx.category) ?? 0) + tx.amount
    );
    countByCategory.set(tx.category, (countByCategory.get(tx.category) ?? 0) + 1);
  }

  const categoryProgress: CategoryBudgetProgress[] = [];
  let totalBudgetCap = 0;

  for (const [cat, rawCap] of Object.entries(budgetPrefs.categoryCaps)) {
    const cap = Number(rawCap);
    if (!Number.isFinite(cap) || cap <= 0) continue;
    totalBudgetCap += cap;
    const spent = spentByCategory.get(cat) ?? 0;
    const txCount = countByCategory.get(cat) ?? 0;
    const pct = (spent / cap) * 100;
    const status: 'ok' | 'warning' | 'exceeded' =
      pct >= 100 ? 'exceeded' : pct >= warningThresholdPct ? 'warning' : 'ok';
    const typedCat = cat as TransactionCategory;
    categoryProgress.push({
      category: typedCat,
      cap,
      spent,
      remaining: cap - spent,
      pct,
      txCount,
      status,
      isMutedAlert: mutedSet.has(typedCat),
    });
  }

  categoryProgress.sort((a, b) => b.pct - a.pct);

  const alerts: CategoryCapAlert[] = categoryProgress
    .filter((c) => c.status !== 'ok')
    .map((c) => ({
      category: c.category,
      severity: c.status === 'exceeded' ? 'exceeded' : 'warning',
      cap: c.cap,
      spent: c.spent,
      pct: c.pct,
      overageOrRemaining: c.status === 'exceeded' ? c.spent - c.cap : c.cap - c.spent,
      txCount: c.txCount,
      isMuted: c.isMutedAlert,
    }));

  const activeAlerts = alerts.filter((a) => !a.isMuted);
  const exceededCount = activeAlerts.filter((a) => a.severity === 'exceeded').length;
  const warningCount = activeAlerts.filter((a) => a.severity === 'warning').length;

  const remainingBudget = totalBudgetCap - activeMonthSpent;
  const safeToSpendPerDay =
    remainingBudget > 0 ? remainingBudget / daysUntilPayday : 0;
  const nearOrOverCount = activeAlerts.length;

  return {
    paydayDay,
    warningThresholdPct,
    daysUntilPayday,
    nextPaydayLabel,
    activeMonthLabel,
    activeMonthSpent,
    totalBudgetCap,
    remainingBudget,
    safeToSpendPerDay,
    categoryProgress,
    alerts,
    exceededCount,
    warningCount,
    nearOrOverCount,
  };
}

export interface TaxSummary {
  businessInflows: number;
  businessExpenses: number;
  taxDeductibleExpenses: number;
  totalDeductibleAndBusinessOutflows: number;
  netBusinessPosition: number;
  personalOutflows: number;
  businessCount: number;
  taxDeductibleCount: number;
  personalCount: number;
}

export function formatTaxTagLabel(tag?: TaxTag): string {
  if (tag === 'business') return 'Business';
  if (tag === 'tax_deductible') return 'Tax Deductible';
  return 'Personal';
}

export function computeTaxSummary(transactions: AuditTransaction[]): TaxSummary {
  let businessInflows = 0;
  let businessExpenses = 0;
  let taxDeductibleExpenses = 0;
  let personalOutflows = 0;
  let businessCount = 0;
  let taxDeductibleCount = 0;
  let personalCount = 0;

  for (const tx of transactions) {
    const tag: TaxTag = tx.taxTag ?? 'personal';
    if (tag === 'business') {
      businessCount += 1;
      if (tx.type === 'credit') businessInflows += tx.amount;
      else businessExpenses += tx.amount;
    } else if (tag === 'tax_deductible') {
      taxDeductibleCount += 1;
      if (tx.type === 'debit') taxDeductibleExpenses += tx.amount;
    } else {
      personalCount += 1;
      if (tx.type === 'debit') personalOutflows += tx.amount;
    }
  }

  const totalDeductibleAndBusinessOutflows =
    businessExpenses + taxDeductibleExpenses;

  return {
    businessInflows,
    businessExpenses,
    taxDeductibleExpenses,
    totalDeductibleAndBusinessOutflows,
    netBusinessPosition: businessInflows - totalDeductibleAndBusinessOutflows,
    personalOutflows,
    businessCount,
    taxDeductibleCount,
    personalCount,
  };
}

export interface CategoryMoverItem {
  category: string;
  latest: number;
  prev: number;
  delta: number;
  pct: number | null;
}

export interface MonthlySpikeDigest {
  latestMonthLabel: string;
  prevMonthLabel: string | null;
  latestOutflows: number;
  prevOutflows: number;
  momDeltaAmount: number;
  momDeltaPct: number | null;
  topCategoryMovers: CategoryMoverItem[];
  newMerchants: Array<{ merchant: string; total: number }>;
  weekdayOutflows: number;
  weekendOutflows: number;
  weekendSharePct: number;
}

export function computeMonthlySpikeDigest(
  transactions: AuditTransaction[]
): MonthlySpikeDigest | null {
  const debits = transactions.filter(
    (tx) => tx.type === 'debit' && !tx.isSelfTransfer && /^\d{4}-\d{2}-\d{2}/.test(tx.date)
  );
  if (debits.length === 0) return null;

  let weekdayOutflows = 0;
  let weekendOutflows = 0;
  const monthSet = new Set<string>();

  for (const tx of debits) {
    monthSet.add(tx.date.slice(0, 7));
    const dt = new Date(`${tx.date.slice(0, 10)}T12:00:00Z`);
    const day = dt.getUTCDay();
    if (day === 0 || day === 6) {
      weekendOutflows += tx.amount;
    } else {
      weekdayOutflows += tx.amount;
    }
  }

  const totalDaySplit = weekdayOutflows + weekendOutflows;
  const weekendSharePct =
    totalDaySplit > 0 ? (weekendOutflows / totalDaySplit) * 100 : 0;

  const sortedMonths = Array.from(monthSet).sort((a, b) => a.localeCompare(b));
  const latestKey = sortedMonths[sortedMonths.length - 1];
  const prevKey = sortedMonths.length >= 2 ? sortedMonths[sortedMonths.length - 2] : null;

  const latestTxs = debits.filter((tx) => tx.date.startsWith(latestKey));
  const prevTxs = prevKey ? debits.filter((tx) => tx.date.startsWith(prevKey)) : [];

  const latestOutflows = latestTxs.reduce((s, tx) => s + tx.amount, 0);
  const prevOutflows = prevTxs.reduce((s, tx) => s + tx.amount, 0);
  const momDeltaAmount = prevKey ? latestOutflows - prevOutflows : 0;
  const momDeltaPct =
    prevKey && prevOutflows > 0 ? (momDeltaAmount / prevOutflows) * 100 : null;

  const catLatest = new Map<string, number>();
  const catPrev = new Map<string, number>();
  for (const tx of latestTxs) {
    catLatest.set(tx.category, (catLatest.get(tx.category) ?? 0) + tx.amount);
  }
  for (const tx of prevTxs) {
    catPrev.set(tx.category, (catPrev.get(tx.category) ?? 0) + tx.amount);
  }

  const allCats = new Set([...catLatest.keys(), ...catPrev.keys()]);
  const topCategoryMovers: CategoryMoverItem[] = Array.from(allCats)
    .map((cat) => {
      const latest = catLatest.get(cat) ?? 0;
      const prev = catPrev.get(cat) ?? 0;
      const delta = latest - prev;
      const pct = prev > 0 ? (delta / prev) * 100 : null;
      return { category: cat, latest, prev, delta, pct };
    })
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, 3);

  const earlierMerchants = new Set(
    debits
      .filter((tx) => !tx.date.startsWith(latestKey))
      .map((tx) => canonicalMerchantKey(tx.merchant || tx.description))
  );
  const newMerchantMap = new Map<string, { merchant: string; total: number }>();
  if (sortedMonths.length >= 2) {
    for (const tx of latestTxs) {
      const key = canonicalMerchantKey(tx.merchant || tx.description);
      if (!earlierMerchants.has(key)) {
        const cur = newMerchantMap.get(key) ?? {
          merchant: tx.merchant || tx.description,
          total: 0,
        };
        cur.total += tx.amount;
        newMerchantMap.set(key, cur);
      }
    }
  }
  const newMerchants = Array.from(newMerchantMap.values())
    .sort((a, b) => b.total - a.total)
    .slice(0, 4);

  return {
    latestMonthLabel: formatMonthLabel(latestKey),
    prevMonthLabel: prevKey ? formatMonthLabel(prevKey) : null,
    latestOutflows,
    prevOutflows,
    momDeltaAmount,
    momDeltaPct,
    topCategoryMovers,
    newMerchants,
    weekdayOutflows,
    weekendOutflows,
    weekendSharePct,
  };
}

export interface FinancialHealthSummary {
  estimatedCashBalance: number;
  monthlyBurnRate: number;
  runwayMonths: number | null;
  healthScore: number;
  healthGrade: 'Strong' | 'Steady' | 'Needs Attention';
  scoreBreakdown: {
    savingsPts: number;
    runwayPts: number;
    feeControlPts: number;
    budgetPts: number;
  };
  topRecommendation: string;
  goalTarget: number;
  goalMonths: number;
  requiredMonthlySavings: number;
  currentAvgMonthlySavings: number;
  monthlyGap: number;
  onTrackForGoal: boolean;
  topTrimCategories: Array<{ category: string; monthlyAvg: number }>;
}

export function computeFinancialHealthAndRunway(
  metrics: AuditMetricsSummary,
  documents: StatementDocument[],
  budgetSummary: PaydayBudgetSummary,
  budgetPrefs: BudgetPreferences
): FinancialHealthSummary {
  // Take the latest closing balance per distinct bank+suffix account
  const latestBalanceByAcct = new Map<string, { auditedAt: string; balance: number }>();
  for (const doc of documents) {
    if (doc.closingBalance == null) continue;
    const acctKey = `${doc.bankName}|${doc.accountSuffix ?? ''}`;
    const prev = latestBalanceByAcct.get(acctKey);
    if (!prev || doc.periodLabel > prev.auditedAt) {
      latestBalanceByAcct.set(acctKey, {
        auditedAt: doc.periodLabel,
        balance: doc.closingBalance,
      });
    }
  }

  let estimatedCashBalance = 0;
  if (latestBalanceByAcct.size > 0) {
    for (const item of latestBalanceByAcct.values()) {
      estimatedCashBalance += item.balance;
    }
  } else {
    estimatedCashBalance = Math.max(0, metrics.netCashflow);
  }

  const monthlyBurnRate = metrics.avgMonthlyOutflow;
  const runwayMonths =
    monthlyBurnRate > 0 ? Math.max(0, estimatedCashBalance) / monthlyBurnRate : null;

  // 1. Savings rate score (0–35)
  const sr = metrics.savingsRatePct ?? 0;
  const savingsPts = Math.round(Math.max(0, Math.min(35, (sr / 30) * 35)));

  // 2. Runway score (0–25): 6 months = full 25 pts
  const rw = runwayMonths ?? 0;
  const runwayPts = Math.round(Math.max(0, Math.min(25, (rw / 6) * 25)));

  // 3. Fee & leak control (0–20)
  const feeRatio =
    metrics.totalOutflows > 0 ? metrics.totalFees / metrics.totalOutflows : 0;
  const feePenalty = metrics.criticalFindingsCount * 3 + Math.round(feeRatio * 500);
  const feeControlPts = Math.max(0, 20 - feePenalty);

  // 4. Budget discipline (0–20)
  const totalCaps = Math.max(1, budgetSummary.categoryProgress.length);
  const okCaps = budgetSummary.categoryProgress.filter((c) => c.status === 'ok').length;
  const budgetPts = Math.round((okCaps / totalCaps) * 20);

  const healthScore = Math.max(
    0,
    Math.min(100, savingsPts + runwayPts + feeControlPts + budgetPts)
  );
  const healthGrade: FinancialHealthSummary['healthGrade'] =
    healthScore >= 75 ? 'Strong' : healthScore >= 50 ? 'Steady' : 'Needs Attention';

  let topRecommendation = 'Maintain your current monthly savings buffer and keep fees low.';
  if (metrics.criticalFindingsCount > 0) {
    topRecommendation = `Review ${metrics.criticalFindingsCount} critical duplicate or leak alert${
      metrics.criticalFindingsCount === 1 ? '' : 's'
    } to recover ${formatCurrency(metrics.recoverableSavings, metrics.primaryCurrency)}.`;
  } else if (budgetSummary.nearOrOverCount > 0) {
    topRecommendation = `Trim ${budgetSummary.categoryProgress[0]?.category ?? 'top'} spending to bring ${budgetSummary.nearOrOverCount} over-cap budget back under target.`;
  } else if (runwayMonths !== null && runwayMonths < 3) {
    topRecommendation = 'Grow your liquid balance toward at least 3 months of core expenses.';
  }

  const goalTarget = Math.max(0, budgetPrefs.savingsGoalTarget ?? 2000000);
  const goalMonths = Math.max(1, Math.floor(budgetPrefs.savingsGoalMonths ?? 6));
  const requiredMonthlySavings = goalTarget / goalMonths;
  const currentAvgMonthlySavings =
    metrics.avgMonthlyInflow - metrics.avgMonthlyOutflow;
  const monthlyGap = requiredMonthlySavings - currentAvgMonthlySavings;
  const onTrackForGoal = monthlyGap <= 0;

  const activeMonths = Math.max(1, metrics.monthlyBuckets.length);
  const discretionaryCats = new Set([
    'Dining & Groceries',
    'Transfers & Remittance',
    'Shopping & Retail',
    'Travel & Transport',
    'Software & Subscriptions',
  ]);
  const topTrimCategories = metrics.categoryBreakdown
    .filter((c) => discretionaryCats.has(c.category))
    .slice(0, 3)
    .map((c) => ({
      category: c.category,
      monthlyAvg: c.total / activeMonths,
    }));

  return {
    estimatedCashBalance,
    monthlyBurnRate,
    runwayMonths,
    healthScore,
    healthGrade,
    scoreBreakdown: {
      savingsPts,
      runwayPts,
      feeControlPts,
      budgetPts,
    },
    topRecommendation,
    goalTarget,
    goalMonths,
    requiredMonthlySavings,
    currentAvgMonthlySavings,
    monthlyGap,
    onTrackForGoal,
    topTrimCategories,
  };
}

export type ForecastScenario = 'baseline' | 'lean' | 'high_velocity';

export interface CashflowForecastMonth {
  monthKey: string;
  label: string;
  horizon: 1 | 2 | 3;
  projectedInflows: number;
  projectedOutflows: number;
  projectedNet: number;
  optimisticNet: number;
  conservativeNet: number;
  projectedEndingBalance: number;
  optimisticEndingBalance: number;
  conservativeEndingBalance: number;
  seasonalOutflowFactor: number;
  seasonalInflowFactor: number;
  seasonalNote: string;
}

export interface CashflowForecastSummary {
  scenario: ForecastScenario;
  startingCashBalance: number;
  dailyBurnVelocity: number;
  dailyInflowVelocity: number;
  recurringMonthlyBaseline: number;
  velocityTrendPct: number;
  confidenceLabel: 'High' | 'Moderate' | 'Early Estimate';
  projectedTotalInflows3Mo: number;
  projectedTotalOutflows3Mo: number;
  projectedTotalNet3Mo: number;
  projectedEndingBalance3Mo: number;
  projectedRunwayDeltaMonths: number | null;
  months: CashflowForecastMonth[];
}

const OUTFLOW_SEASONAL_PRIORS: Record<number, { factor: number; note: string }> = {
  0: { factor: 1.06, note: 'January renewals & school/rent cycle (+6%)' },
  1: { factor: 0.94, note: 'February post-January spend cool-down (-6%)' },
  2: { factor: 0.97, note: 'March steady mid-quarter pace (-3%)' },
  3: { factor: 1.02, note: 'April Q2 bills & seasonal travel (+2%)' },
  4: { factor: 0.96, note: 'May steady expense cycle (-4%)' },
  5: { factor: 0.98, note: 'June mid-year baseline (-2%)' },
  6: { factor: 1.01, note: 'July mid-year utility & travel uptick (+1%)' },
  7: { factor: 1.03, note: 'August summer & pre-term expenses (+3%)' },
  8: { factor: 1.05, note: 'September school & Q3 commitments (+5%)' },
  9: { factor: 0.99, note: 'October pre-holiday normalization (-1%)' },
  10: { factor: 1.06, note: 'November early festive & shopping uptick (+6%)' },
  11: { factor: 1.18, note: 'December festive & family remittance peak (+18%)' },
};

const INFLOW_SEASONAL_PRIORS: Record<number, number> = {
  0: 0.97,
  1: 0.99,
  2: 1.0,
  3: 1.0,
  4: 1.0,
  5: 1.01,
  6: 1.0,
  7: 1.0,
  8: 1.0,
  9: 1.0,
  10: 1.02,
  11: 1.08,
};

function addMonthsToMonthKey(monthKey: string, delta: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = (Number(mStr) || new Date().getMonth() + 1) - 1;
  const totalMonths = y * 12 + m + delta;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  return `${targetYear}-${String(targetMonth).padStart(2, '0')}`;
}

export function computeCashflowForecast(
  transactions: AuditTransaction[],
  metrics: AuditMetricsSummary,
  startingCashBalance: number,
  scenario: ForecastScenario = 'baseline'
): CashflowForecastSummary | null {
  const dated = transactions.filter(
    (tx) => !tx.isSelfTransfer && /^\d{4}-\d{2}-\d{2}/.test(tx.date)
  );
  if (dated.length === 0 && metrics.monthlyBuckets.length === 0) {
    return null;
  }

  const buckets = metrics.monthlyBuckets;
  const activeMonths = Math.max(1, buckets.length);

  // Measure day-of-month coverage for the latest month so partial months don't under-estimate velocity
  const latestMonthKey =
    buckets[buckets.length - 1]?.monthKey ||
    new Date().toISOString().slice(0, 7);

  const latestMonthDays = dated
    .filter((tx) => tx.date.startsWith(latestMonthKey))
    .map((tx) => Number(tx.date.slice(8, 10)))
    .filter((d) => Number.isFinite(d) && d >= 1 && d <= 31);

  const [latestY, latestM] = latestMonthKey.split('-').map(Number);
  const daysInLatestMonth =
    Number.isFinite(latestY) && Number.isFinite(latestM)
      ? new Date(latestY, latestM, 0).getDate()
      : 30;
  const maxCoveredDay =
    latestMonthDays.length > 0 ? Math.max(...latestMonthDays) : daysInLatestMonth;
  const minCoveredDay =
    latestMonthDays.length > 0 ? Math.min(...latestMonthDays) : 1;
  const latestMonthSpan = Math.max(1, maxCoveredDay - minCoveredDay + 1);
  const isPartialLatestMonth =
    buckets.length >= 2 && maxCoveredDay < Math.max(20, daysInLatestMonth - 5);

  // Separate recurring baseline vs variable outflows
  const recurringOutflows = dated
    .filter((tx) => tx.type === 'debit' && tx.isRecurring)
    .reduce((sum, tx) => sum + tx.amount, 0);
  const recurringMonthlyBaseline = recurringOutflows / activeMonths;

  // Build normalized monthly outflows & inflows with recency weights
  const normalizedBuckets = buckets.map((b, idx) => {
    const isLatest = idx === buckets.length - 1;
    let adjustedOutflow = b.outflows;
    if (isLatest && isPartialLatestMonth && latestMonthSpan >= 7) {
      const latestRecurring = dated
        .filter(
          (tx) =>
            tx.type === 'debit' &&
            tx.isRecurring &&
            tx.date.startsWith(b.monthKey)
        )
        .reduce((s, tx) => s + tx.amount, 0);
      const latestVariable = Math.max(0, b.outflows - latestRecurring);
      const extrapolatedVariable =
        (latestVariable / Math.max(10, maxCoveredDay)) * daysInLatestMonth;
      adjustedOutflow = Math.max(
        b.outflows,
        Math.min(b.outflows * 2.2, latestRecurring + extrapolatedVariable)
      );
    }
    return {
      monthKey: b.monthKey,
      inflows: b.inflows,
      outflows: adjustedOutflow,
    };
  });

  // Recency-weighted averages (newer months carry higher velocity weight)
  let weightSum = 0;
  let weightedInflow = 0;
  let weightedOutflow = 0;
  normalizedBuckets.forEach((b, idx) => {
    const w = 1 + idx * 0.45;
    weightSum += w;
    weightedInflow += b.inflows * w;
    weightedOutflow += b.outflows * w;
  });

  const baseMonthlyInflow =
    weightSum > 0 ? weightedInflow / weightSum : metrics.avgMonthlyInflow;
  const baseMonthlyOutflow =
    weightSum > 0 ? weightedOutflow / weightSum : metrics.avgMonthlyOutflow;

  // Compute observed month-over-month velocity slope (recent half vs earlier half)
  let velocityTrendPct = 0;
  if (normalizedBuckets.length >= 3) {
    const split = Math.floor(normalizedBuckets.length / 2);
    const earlyAvg =
      normalizedBuckets
        .slice(0, split)
        .reduce((s, b) => s + b.outflows, 0) / Math.max(1, split);
    const lateAvg =
      normalizedBuckets
        .slice(split)
        .reduce((s, b) => s + b.outflows, 0) /
      Math.max(1, normalizedBuckets.length - split);
    if (earlyAvg > 0) {
      const rawSlope = ((lateAvg - earlyAvg) / earlyAvg) * 100;
      velocityTrendPct = Math.max(-18, Math.min(18, rawSlope));
    }
  } else if (normalizedBuckets.length === 2 && normalizedBuckets[0].outflows > 0) {
    const rawSlope =
      ((normalizedBuckets[1].outflows - normalizedBuckets[0].outflows) /
        normalizedBuckets[0].outflows) *
      100;
    velocityTrendPct = Math.max(-15, Math.min(15, rawSlope * 0.6));
  }

  // Compute observed calendar-month seasonality blended with prior seasonal curve
  const obsOutflowByCalMonth = new Map<number, number[]>();
  const obsInflowByCalMonth = new Map<number, number[]>();
  for (const b of normalizedBuckets) {
    const calIdx = (Number(b.monthKey.slice(5, 7)) || 1) - 1;
    const outList = obsOutflowByCalMonth.get(calIdx) ?? [];
    outList.push(b.outflows);
    obsOutflowByCalMonth.set(calIdx, outList);

    const inList = obsInflowByCalMonth.get(calIdx) ?? [];
    inList.push(b.inflows);
    obsInflowByCalMonth.set(calIdx, inList);
  }

  // Volatility (standard deviation) for confidence spread
  const outflowMean =
    normalizedBuckets.reduce((s, b) => s + b.outflows, 0) /
    Math.max(1, normalizedBuckets.length);
  const netValues = normalizedBuckets.map((b) => b.inflows - b.outflows);
  const netMean =
    netValues.reduce((s, v) => s + v, 0) / Math.max(1, netValues.length);
  const netVariance =
    netValues.reduce((s, v) => s + (v - netMean) ** 2, 0) /
    Math.max(1, netValues.length);
  const netStdDev = Math.sqrt(netVariance);

  const scenarioVariableFactor =
    scenario === 'lean' ? 0.85 : scenario === 'high_velocity' ? 1.15 : 1.0;

  const baseVariableMonthly = Math.max(
    0,
    baseMonthlyOutflow - recurringMonthlyBaseline
  );

  const months: CashflowForecastMonth[] = [];
  let runningExpectedBal = startingCashBalance;
  let runningOptBal = startingCashBalance;
  let runningConsBal = startingCashBalance;

  for (let h = 1 as 1 | 2 | 3; h <= 3; h = (h + 1) as 1 | 2 | 3) {
    const targetKey = addMonthsToMonthKey(latestMonthKey, h);
    const calMonthIdx = (Number(targetKey.slice(5, 7)) || 1) - 1;

    const priorOut = OUTFLOW_SEASONAL_PRIORS[calMonthIdx] ?? {
      factor: 1,
      note: 'Normal seasonal spending pace',
    };
    const obsOut = obsOutflowByCalMonth.get(calMonthIdx);
    let seasonalOutflowFactor = priorOut.factor;
    if (obsOut && obsOut.length > 0 && outflowMean > 0) {
      const obsMean = obsOut.reduce((s, v) => s + v, 0) / obsOut.length;
      const obsRatio = Math.max(0.75, Math.min(1.35, obsMean / outflowMean));
      seasonalOutflowFactor =
        (obsOut.length * obsRatio + 2 * priorOut.factor) / (obsOut.length + 2);
    }

    const priorInFactor = INFLOW_SEASONAL_PRIORS[calMonthIdx] ?? 1.0;
    const obsIn = obsInflowByCalMonth.get(calMonthIdx);
    let seasonalInflowFactor = priorInFactor;
    if (obsIn && obsIn.length > 0 && baseMonthlyInflow > 0) {
      const obsInMean = obsIn.reduce((s, v) => s + v, 0) / obsIn.length;
      const obsInRatio = Math.max(0.8, Math.min(1.25, obsInMean / baseMonthlyInflow));
      seasonalInflowFactor =
        (obsIn.length * obsInRatio + 2 * priorInFactor) / (obsIn.length + 2);
    }

    // Apply gentle damped velocity trend across the 3-month horizon
    const velocityMultiplier = 1 + (velocityTrendPct / 100) * (h * 0.35);
    const projectedInflows = Math.max(0, baseMonthlyInflow * seasonalInflowFactor);
    const projectedVariableOutflows =
      baseVariableMonthly *
      velocityMultiplier *
      scenarioVariableFactor *
      seasonalOutflowFactor;
    const projectedOutflows = Math.max(
      0,
      recurringMonthlyBaseline + projectedVariableOutflows
    );
    const projectedNet = projectedInflows - projectedOutflows;

    const spread = Math.max(
      projectedOutflows * 0.08,
      netStdDev * Math.sqrt(h) * 0.55
    );
    const optimisticNet = projectedNet + spread;
    const conservativeNet = projectedNet - spread;

    runningExpectedBal += projectedNet;
    runningOptBal += optimisticNet;
    runningConsBal += conservativeNet;

    months.push({
      monthKey: targetKey,
      label: formatMonthLabel(targetKey),
      horizon: h,
      projectedInflows,
      projectedOutflows,
      projectedNet,
      optimisticNet,
      conservativeNet,
      projectedEndingBalance: runningExpectedBal,
      optimisticEndingBalance: runningOptBal,
      conservativeEndingBalance: runningConsBal,
      seasonalOutflowFactor,
      seasonalInflowFactor,
      seasonalNote: priorOut.note,
    });
  }

  const projectedTotalInflows3Mo = months.reduce(
    (s, m) => s + m.projectedInflows,
    0
  );
  const projectedTotalOutflows3Mo = months.reduce(
    (s, m) => s + m.projectedOutflows,
    0
  );
  const projectedTotalNet3Mo =
    projectedTotalInflows3Mo - projectedTotalOutflows3Mo;

  const avgForecastMonthlyBurn = projectedTotalOutflows3Mo / 3;
  const currentRunway =
    baseMonthlyOutflow > 0 ? Math.max(0, startingCashBalance) / baseMonthlyOutflow : null;
  const futureRunway =
    avgForecastMonthlyBurn > 0
      ? Math.max(0, runningExpectedBal) / avgForecastMonthlyBurn
      : null;

  const confidenceLabel: CashflowForecastSummary['confidenceLabel'] =
    buckets.length >= 4
      ? 'High'
      : buckets.length >= 2
      ? 'Moderate'
      : 'Early Estimate';

  return {
    scenario,
    startingCashBalance,
    dailyBurnVelocity: baseMonthlyOutflow / 30,
    dailyInflowVelocity: baseMonthlyInflow / 30,
    recurringMonthlyBaseline,
    velocityTrendPct,
    confidenceLabel,
    projectedTotalInflows3Mo,
    projectedTotalOutflows3Mo,
    projectedTotalNet3Mo,
    projectedEndingBalance3Mo: runningExpectedBal,
    projectedRunwayDeltaMonths:
      currentRunway !== null && futureRunway !== null
        ? futureRunway - currentRunway
        : null,
    months,
  };
}

export type WrappedGranularity = 'monthly' | 'yearly';

export interface WrappedPeriodOption {
  key: string;
  label: string;
  txCount: number;
}

export interface WrappedSummary {
  granularity: WrappedGranularity;
  periodKey: string;
  periodLabel: string;
  currency: string;
  transactionCount: number;
  debitCount: number;
  creditCount: number;
  activeDaysCount: number;
  totalInflows: number;
  totalOutflows: number;
  netSaved: number;
  savingsRatePct: number | null;
  topCategories: CategoryBreakdownItem[];
  topPayees: MerchantSummaryItem[];
  topPersonTransfer: MerchantSummaryItem | null;
  peakSpendDay: {
    date: string;
    formattedDate: string;
    total: number;
    count: number;
  } | null;
  busiestDayOfWeek: {
    dayName: string;
    total: number;
    sharePct: number;
  } | null;
  weekdayOutflows: number;
  weekendOutflows: number;
  weekendSharePct: number;
  largestSingleDebit: {
    merchant: string;
    amount: number;
    date: string;
    category: string;
  } | null;
  largestSingleCredit: {
    merchant: string;
    amount: number;
    date: string;
  } | null;
  topSubscription: SubscriptionRadarItem | null;
  totalFees: number;
  recoverableSavings: number;
  selfTransfersExcludedCount: number;
  selfTransfersExcludedTotal: number;
  persona: {
    title: string;
    tagline: string;
    highlightStat: string;
  };
}

export function extractAvailableMonths(
  transactions: AuditTransaction[]
): WrappedPeriodOption[] {
  const monthCounts = new Map<string, number>();
  for (const tx of transactions) {
    if (/^\d{4}-\d{2}/.test(tx.date)) {
      const mKey = tx.date.slice(0, 7);
      monthCounts.set(mKey, (monthCounts.get(mKey) ?? 0) + 1);
    }
  }
  return Array.from(monthCounts.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([key, txCount]) => {
      const [y, m] = key.split('-').map(Number);
      const dt = new Date(Date.UTC(y || 2025, (m || 1) - 1, 1));
      const label = dt.toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      });
      return { key, label, txCount };
    });
}

export function computeWrappedSummary(
  transactions: AuditTransaction[],
  findings: AuditFinding[],
  documents: StatementDocument[],
  granularity: WrappedGranularity,
  periodKey: string
): WrappedSummary | null {
  const scopedTx = transactions.filter((tx) => {
    if (!periodKey || periodKey === 'all') return true;
    return tx.date.startsWith(periodKey);
  });

  if (scopedTx.length === 0) return null;

  const scopedIds = new Set(scopedTx.map((tx) => tx.id));
  const scopedFindings =
    periodKey && periodKey !== 'all'
      ? findings.filter(
          (f) =>
            f.relatedTransactionIds.length === 0 ||
            f.relatedTransactionIds.some((id) => scopedIds.has(id))
        )
      : findings;

  const metrics = computeAuditMetrics(scopedTx, scopedFindings, documents);
  const cur = metrics.primaryCurrency;

  let periodLabel = periodKey;
  if (granularity === 'monthly' && /^\d{4}-\d{2}$/.test(periodKey)) {
    const [y, m] = periodKey.split('-').map(Number);
    periodLabel = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
  } else if (periodKey === 'all') {
    periodLabel = 'All Statement History';
  }

  const nonSelf = scopedTx.filter((tx) => !tx.isSelfTransfer);
  const debits = nonSelf.filter((tx) => tx.type === 'debit');
  const credits = nonSelf.filter((tx) => tx.type === 'credit');

  const activeDaysSet = new Set(
    nonSelf
      .map((tx) => tx.date.slice(0, 10))
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
  );

  // Peak spend day & day-of-week rhythm
  const daySpendMap = new Map<string, { total: number; count: number }>();
  const weekdayTotals = [0, 0, 0, 0, 0, 0, 0];
  let weekdayOutflows = 0;
  let weekendOutflows = 0;

  for (const tx of debits) {
    const dayStr = tx.date.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dayStr)) continue;
    const prev = daySpendMap.get(dayStr) ?? { total: 0, count: 0 };
    prev.total += tx.amount;
    prev.count += 1;
    daySpendMap.set(dayStr, prev);

    const dow = new Date(`${dayStr}T12:00:00Z`).getUTCDay();
    weekdayTotals[dow] += tx.amount;
    if (dow === 0 || dow === 6) {
      weekendOutflows += tx.amount;
    } else {
      weekdayOutflows += tx.amount;
    }
  }

  let peakSpendDay: WrappedSummary['peakSpendDay'] = null;
  for (const [date, info] of daySpendMap.entries()) {
    if (!peakSpendDay || info.total > peakSpendDay.total) {
      const formattedDate = new Date(`${date}T12:00:00Z`).toLocaleDateString(
        'en-US',
        { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }
      );
      peakSpendDay = { date, formattedDate, total: info.total, count: info.count };
    }
  }

  const DAY_NAMES = [
    'Sundays',
    'Mondays',
    'Tuesdays',
    'Wednesdays',
    'Thursdays',
    'Fridays',
    'Saturdays',
  ];
  let busiestDayOfWeek: WrappedSummary['busiestDayOfWeek'] = null;
  const totalDow = weekdayOutflows + weekendOutflows;
  weekdayTotals.forEach((total, dow) => {
    if (total > 0 && (!busiestDayOfWeek || total > busiestDayOfWeek.total)) {
      busiestDayOfWeek = {
        dayName: DAY_NAMES[dow],
        total,
        sharePct: totalDow > 0 ? (total / totalDow) * 100 : 0,
      };
    }
  });

  const weekendSharePct = totalDow > 0 ? (weekendOutflows / totalDow) * 100 : 0;

  const sortedDebits = [...debits].sort((a, b) => b.amount - a.amount);
  const topDebit = sortedDebits[0];
  const largestSingleDebit = topDebit
    ? {
        merchant: topDebit.merchant,
        amount: topDebit.amount,
        date: topDebit.date,
        category: topDebit.category,
      }
    : null;

  const sortedCredits = [...credits].sort((a, b) => b.amount - a.amount);
  const topCredit = sortedCredits[0];
  const largestSingleCredit = topCredit
    ? {
        merchant: topCredit.merchant,
        amount: topCredit.amount,
        date: topCredit.date,
      }
    : null;

  const topPayees = metrics.allRecipients.slice(0, 5);
  const topPersonTransfer =
    metrics.allRecipients.find((r) => r.isTransfer) ??
    metrics.allRecipients[0] ??
    null;

  const transfersCategoryShare =
    metrics.categoryBreakdown.find((c) => c.category === 'Transfers & Remittance')
      ?.sharePct ?? 0;

  let persona: WrappedSummary['persona'];
  if ((metrics.savingsRatePct ?? 0) >= 25) {
    persona = {
      title: 'The Silent Wealth Builder',
      tagline: `You held onto ${metrics.savingsRatePct?.toFixed(1)}% of your inflows while keeping leaks tightly contained.`,
      highlightStat: `${metrics.savingsRatePct?.toFixed(1)}% net savings rate`,
    };
  } else if (weekendSharePct >= 40) {
    persona = {
      title: 'The Weekend Pace-Setter',
      tagline: `${weekendSharePct.toFixed(0)}% of your spending happened on Saturdays and Sundays—your weekends move fast.`,
      highlightStat: `${weekendSharePct.toFixed(0)}% weekend burn`,
    };
  } else if (
    (topPersonTransfer?.sentCount ?? 0) >= 5 ||
    transfersCategoryShare >= 35
  ) {
    persona = {
      title: 'The Generous Connector',
      tagline: topPersonTransfer
        ? `${topPersonTransfer.merchant} topped your transfer list with ${topPersonTransfer.sentCount} outgoing sends.`
        : 'Transfers & remittances led your cashflow story this period.',
      highlightStat: `${transfersCategoryShare.toFixed(0)}% in transfers`,
    };
  } else if (metrics.subscriptions.length >= 3) {
    persona = {
      title: 'The Autopay Strategist',
      tagline: `${metrics.subscriptions.length} recurring subscriptions and bills ran smoothly on autopilot.`,
      highlightStat: `${metrics.subscriptions.length} recurring bills tracked`,
    };
  } else if (metrics.netCashflow >= 0) {
    persona = {
      title: 'The Steady Navigator',
      tagline: `You ended ${periodLabel} in the green with positive net cashflow across ${activeDaysSet.size} active days.`,
      highlightStat: `+${formatCurrency(metrics.netCashflow, cur)} net saved`,
    };
  } else {
    persona = {
      title: 'The High-Velocity Mover',
      tagline: `Outflows outpaced inflows in ${periodLabel}—spotlighting big recovery wins ahead.`,
      highlightStat: `${debits.length} outgoing moves`,
    };
  }

  return {
    granularity,
    periodKey,
    periodLabel,
    currency: cur,
    transactionCount: nonSelf.length,
    debitCount: debits.length,
    creditCount: credits.length,
    activeDaysCount: activeDaysSet.size,
    totalInflows: metrics.totalInflows,
    totalOutflows: metrics.totalOutflows,
    netSaved: metrics.netCashflow,
    savingsRatePct: metrics.savingsRatePct,
    topCategories: metrics.categoryBreakdown.slice(0, 3),
    topPayees,
    topPersonTransfer,
    peakSpendDay,
    busiestDayOfWeek,
    weekdayOutflows,
    weekendOutflows,
    weekendSharePct,
    largestSingleDebit,
    largestSingleCredit,
    topSubscription: metrics.subscriptions[0] ?? null,
    totalFees: metrics.totalFees,
    recoverableSavings: metrics.recoverableSavings,
    selfTransfersExcludedCount: metrics.selfTransfersCount,
    selfTransfersExcludedTotal: metrics.selfTransfersTotal,
    persona,
  };
}

export function exportTransactionsToCsv(
  transactions: AuditTransaction[],
  options?: { filenameSuffix?: string }
): void {
  const headers = [
    'Date',
    'Merchant',
    'Description',
    'Category',
    'Tax / Scope',
    'Self-Transfer',
    'Type',
    'Amount',
    'Currency',
    'Balance After',
    'Source',
    'Source Reference',
    'Matched Email Receipt',
    'Audit Flag',
  ];

  const escapeCell = (value: string | number | null | undefined) => {
    const str = value == null ? '' : String(value);
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  };

  const rows = transactions.map((tx) =>
    [
      tx.date,
      tx.merchant,
      tx.description,
      tx.category,
      formatTaxTagLabel(tx.taxTag),
      tx.isSelfTransfer ? 'Yes' : 'No',
      tx.type,
      tx.amount.toFixed(2),
      tx.currency,
      tx.balanceAfter != null ? tx.balanceAfter.toFixed(2) : '',
      tx.source,
      tx.sourceRef,
      tx.matchedReceipt ? `${tx.matchedReceipt.subject} (${tx.matchedReceipt.from})` : '',
      tx.flagReason ?? '',
    ]
      .map(escapeCell)
      .join(',')
  );

  const csvContent = `\uFEFF${[headers.join(','), ...rows].join('\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const safeSuffix = options?.filenameSuffix
    ? `-${options.filenameSuffix.replace(/[^a-z0-9-_]/gi, '-').toLowerCase()}`
    : '';
  link.download = `meridian-audit-ledger${safeSuffix}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
