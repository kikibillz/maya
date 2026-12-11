import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type {
  AuditFinding,
  AuditTransaction,
  MatchedEmailReceipt,
  StatementDocument,
  TransactionCategory,
} from '../types/audit';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function normalizeYear(y: number): number {
  if (y >= 100) return y;
  return y >= 70 ? 1900 + y : 2000 + y;
}

function toIsoDate(year: number, month: number, day: number): string | null {
  if (
    year < 1990 ||
    year > 2100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function parseFlexibleDate(raw: string, preferDdMm = true): string | null {
  const s = raw.trim();
  if (!s) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  let m = s.match(/\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (m) {
    return toIsoDate(Number(m[1]), Number(m[2]), Number(m[3]));
  }

  // DD-MMM-YYYY or DD MMM YYYY or DD-MMM-YY
  m = s.match(/\b(\d{1,2})[\s/-]+([A-Za-z]{3,9})[\s,/-]+(\d{2,4})\b/);
  if (m) {
    const mon = MONTH_MAP[m[2].toLowerCase()];
    if (mon) {
      return toIsoDate(normalizeYear(Number(m[3])), mon, Number(m[1]));
    }
  }

  // MMM DD, YYYY
  m = s.match(/\b([A-Za-z]{3,9})[\s.-]+(\d{1,2})[\s,]+(\d{2,4})\b/);
  if (m) {
    const mon = MONTH_MAP[m[1].toLowerCase()];
    if (mon) {
      return toIsoDate(normalizeYear(Number(m[3])), mon, Number(m[2]));
    }
  }

  // DD/MM/YYYY or MM/DD/YYYY or DD-MM-YYYY
  m = s.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = normalizeYear(Number(m[3]));
    if (a > 12) return toIsoDate(y, b, a);
    if (b > 12) return toIsoDate(y, a, b);
    return preferDdMm ? toIsoDate(y, b, a) : toIsoDate(y, a, b);
  }

  return null;
}

function parseMoneyToken(raw: string): number | null {
  let cleaned = raw.trim();
  if (!cleaned) return null;
  const isNegativeParen = /^\(.*\)$/.test(cleaned);
  cleaned = cleaned
    .replace(/^\(|\)$/g, '')
    .replace(/[₦$£€,]/g, '')
    .replace(/\b(NGN|USD|GBP|EUR|CAD|DR|CR)\b/gi, '')
    .trim();
  if (!cleaned || !/^[+-]?\d+(\.\d{1,4})?$/.test(cleaned)) return null;
  const val = Number(cleaned);
  if (!Number.isFinite(val)) return null;
  return isNegativeParen ? -Math.abs(val) : val;
}

function detectBankName(text: string, fileName: string): string {
  const hay = `${fileName}\n${text.slice(0, 4000)}`.toLowerCase();
  const patterns: Array<[RegExp, string]> = [
    [/guaranty trust|gtbank|gtco|\bgens@gtbank/i, 'GTBank'],
    [/access\s*bank|accessbank/i, 'Access Bank'],
    [/zenith\s*bank/i, 'Zenith Bank'],
    [/united bank for africa|\buba\b/i, 'UBA'],
    [/first\s*bank|firstbank|fbn/i, 'First Bank'],
    [/fidelity\s*bank/i, 'Fidelity Bank'],
    [/stanbic\s*ibtc/i, 'Stanbic IBTC'],
    [/\bkuda\b/i, 'Kuda Bank'],
    [/\bopay\b/i, 'OPay Wallet'],
    [/\bpalmpay\b/i, 'PalmPay'],
    [/\bmoniepoint\b/i, 'Moniepoint'],
    [/wema|\balat\b/i, 'Wema / ALAT'],
    [/\bfcmb\b/i, 'FCMB'],
    [/sterling\s*bank/i, 'Sterling Bank'],
    [/providus/i, 'Providus Bank'],
    [/union\s*bank/i, 'Union Bank'],
    [/ecobank/i, 'Ecobank'],
    [/\bchase\b/i, 'Chase Bank'],
    [/bank of america/i, 'Bank of America'],
    [/\brevolut\b/i, 'Revolut'],
    [/\bwise\b/i, 'Wise'],
    [/\bmonzo\b/i, 'Monzo'],
  ];
  for (const [re, label] of patterns) {
    if (re.test(hay)) return label;
  }
  return 'Bank Statement';
}

function detectCurrency(text: string): string {
  const sample = text.slice(0, 6000);
  const ngnHits = (sample.match(/₦|\bNGN\b|NAIRA/gi) ?? []).length;
  const usdHits = (sample.match(/\$|\bUSD\b/gi) ?? []).length;
  const gbpHits = (sample.match(/£|\bGBP\b/gi) ?? []).length;
  const eurHits = (sample.match(/€|\bEUR\b/gi) ?? []).length;

  if (ngnHits >= usdHits && ngnHits >= gbpHits && ngnHits >= eurHits) {
    return 'NGN';
  }
  if (usdHits > ngnHits && usdHits >= gbpHits && usdHits >= eurHits) return 'USD';
  if (gbpHits > ngnHits && gbpHits >= usdHits && gbpHits >= eurHits) return 'GBP';
  if (eurHits > ngnHits) return 'EUR';
  return 'NGN';
}

function detectAccountSuffix(text: string): string | null {
  const sample = text.slice(0, 4000);
  const patterns = [
    /(?:acct|account(?:\s*(?:no|number))?)[:\s#-]*(?:[x*•]+)?(\d{4})\b/i,
    /[•*xX]{3,}(\d{4})\b/,
  ];
  for (const re of patterns) {
    const m = sample.match(re);
    if (m?.[1]) return m[1];
  }
  return null;
}

function cleanMerchantName(description: string, type: 'credit' | 'debit'): string {
  let s = description
    .replace(/\b(NGN|USD|GBP|EUR)\s*[\d,.]+/gi, ' ')
    .replace(/[₦$£€]\s*[\d,.]+/g, ' ')
    .replace(/\bREF[:#\s-]*[A-Z0-9-]{4,}\b/gi, ' ')
    .replace(/\bSESSION\s*ID[:\s-]*[A-Z0-9-]+\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Extract peer-to-peer recipient or sender name
  const peerMatch = s.match(
    /(?:NIP\s*(?:TRF|TRANSFER)?\s*(?:TO|FROM)|TRF\s*(?:TO|FROM)|TRANSFER\s*(?:TO|FROM)|YOU\s+SENT\s+TO|SENT\s+TO|RECEIVED\s+FROM|FROM|TO)\s*[:\-]?\s*([A-Za-z][A-Za-z\s.'-]{2,42}?)(?:\s*[/|,-]|\s+\b(?:OPAY|PALMPAY|KUDA|GTBANK|ACCESS|ZENITH|UBA|FIRSTBANK|VIA|ON|MEMO|FOR|REF)\b|$)/i
  );
  if (peerMatch?.[1]) {
    return toTitleCase(peerMatch[1].trim());
  }

  // Strip generic bank prefixes
  s = s
    .replace(
      /^(?:POS\s*(?:PURCHASE|WEB|DEBIT)?\s*(?:AT|@)?|WEB\s*PMT\s*(?:AT)?|CARD\s*PURCHASE\s*(?:AT)?|DEBIT\s*(?:CARD)?\s*(?:AT)?|NIP\s*TRF\s*|USSD\s*|AIRTIME\s*|MOB\s*TRF\s*)/i,
      ''
    )
    .replace(/\b(?:LAGOS|ABUJA|NG|NGA|VICTORIA ISLAND|LEKKI|IKEJA)\b.*$/i, '')
    .trim();

  const slashParts = s.split(/[|/\t]/).map((p) => p.trim()).filter(Boolean);
  const candidate = slashParts[0] || s || (type === 'credit' ? 'Deposit' : 'Merchant');
  return toTitleCase(candidate.slice(0, 48));
}

function toTitleCase(str: string): string {
  return str
    .split(/\s+/)
    .filter(Boolean)
    .map((w) =>
      w.length <= 3 && /^[A-Z0-9]+$/.test(w)
        ? w
        : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
    )
    .join(' ');
}

function categorizeTransaction(
  description: string,
  merchant: string,
  type: 'credit' | 'debit'
): { category: TransactionCategory; isRecurring: boolean; flagReason: string | null } {
  const hay = `${description} ${merchant}`.toLowerCase();

  const isFee =
    /\b(stamp\s*duty|emtl|electronic money transfer levy|maintenance\s*fee|sms\s*(?:alert\s*)?charge|vat\b|card\s*maintenance|overdraft|fx\s*fee|commission|cot\b|bank\s*charge|acct\s*maint|nip\s*fee|transfer\s*fee|atm\s*surcharge)\b/i.test(
      hay
    );
  if (isFee && type === 'debit') {
    return {
      category: 'Bank Fees & Interest',
      isRecurring: /maintenance|sms/i.test(hay),
      flagReason: 'Bank / levy / alert fee',
    };
  }

  if (
    type === 'credit' &&
    /\b(salary|payroll|wages|stipend|dividend|payout|settlement|invoice|revenue|freelance|stripe|paystack|flutterwave|retainer|deposit|interest\s*earned)\b/i.test(
      hay
    )
  ) {
    return {
      category: 'Income & Payroll',
      isRecurring: /salary|payroll|retainer/i.test(hay),
      flagReason: null,
    };
  }

  if (
    /\b(netflix|spotify|apple|icloud|google|youtube|amazon\s*prime|dstv|gotv|startimes|spectranet|starlink|mtn\s*data|airtel|glo\b|9mobile|adobe|chatgpt|openai|microsoft|notion|figma|slack|zoom|canva|github|vercel|aws|heroku|subscription|renewal)\b/i.test(
      hay
    )
  ) {
    return {
      category: 'Software & Subscriptions',
      isRecurring: true,
      flagReason: null,
    };
  }

  if (
    /\b(rent\b|landlord|estate|service\s*charge|ikedc|ekedc|aedc|ibedc|phcn|nepa|electricity|power|water\s*bill|lawma|gas\b|diesel|solar|inverter)\b/i.test(
      hay
    )
  ) {
    return {
      category: 'Housing & Utilities',
      isRecurring: /rent|ikedc|ekedc|aedc|electricity|estate|service\s*charge/i.test(
        hay
      ),
      flagReason: null,
    };
  }

  if (
    /\b(uber|bolt|indrive|fuel|petrol|filling\s*station|totalenergies|mobil|oando|nnpc|ardova|flight|arik|air\s*peace|ibom\s*air|dana\s*air|danfo|brt|cowry|toll|transport|parking)\b/i.test(
      hay
    )
  ) {
    return {
      category: 'Travel & Transport',
      isRecurring: false,
      flagReason: null,
    };
  }

  if (
    /\b(chicken\s*republic|kilimanjaro|kfc|domino|cold\s*stone|art\s*cafe|cafe|coffee|restaurant|bistro|eatery|suya|bukka|chowdeck|glovo|jumia\s*food|shoprite|spar\b|ebeano|blenco|supermarket|grocery|groceries|market|bakery|food)\b/i.test(
      hay
    )
  ) {
    return {
      category: 'Dining & Groceries',
      isRecurring: false,
      flagReason: null,
    };
  }

  if (
    /\b(pharmacy|health|hospital|clinic|medplus|healthplus|hygeia|reliance\s*hmo|axa\s*mansard|insurance|hmo\b|dental|optical|lab\b)\b/i.test(
      hay
    )
  ) {
    return {
      category: 'Healthcare & Insurance',
      isRecurring: /hmo|insurance/i.test(hay),
      flagReason: null,
    };
  }

  if (
    /\b(jumia|konga|amazon|aliexpress|temu|shein|zara|nike|adidas|slot\b|pointek|ikea|mall|store|shop|boutique|retail|electronics|pos\s*purchase)\b/i.test(
      hay
    )
  ) {
    return {
      category: 'Shopping & Retail',
      isRecurring: false,
      flagReason: null,
    };
  }

  if (
    /\b(nip\b|trf\b|transfer|remit|opay|palmpay|kuda|moniepoint|wise|zelle|venmo|cash\s*app|paypal|sent\s+to|received\s+from|p2p|self)\b/i.test(
      hay
    )
  ) {
    return {
      category: 'Transfers & Remittance',
      isRecurring: false,
      flagReason: null,
    };
  }

  if (type === 'credit') {
    return {
      category: 'Income & Payroll',
      isRecurring: false,
      flagReason: null,
    };
  }

  return {
    category: 'Other',
    isRecurring: false,
    flagReason: null,
  };
}

interface ParsedRowDraft {
  date: string;
  description: string;
  merchant: string;
  type: 'credit' | 'debit';
  amount: number;
  balanceAfter: number | null;
  matchedReceipt?: MatchedEmailReceipt | null;
}

function parseCsvRows(rawText: string): string[][] {
  const clean = rawText.replace(/^\uFEFF/, '');
  const firstNonEmpty =
    clean.split(/\r?\n/).find((l) => l.trim().length > 0) ?? '';
  const commaCount = (firstNonEmpty.match(/,/g) ?? []).length;
  const semiCount = (firstNonEmpty.match(/;/g) ?? []).length;
  const tabCount = (firstNonEmpty.match(/\t/g) ?? []).length;
  const delimiter =
    semiCount > commaCount && semiCount >= tabCount
      ? ';'
      : tabCount > commaCount
      ? '\t'
      : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

function parseCsvStatement(
  rawText: string,
  currency: string
): {
  rows: ParsedRowDraft[];
  openingBalance: number | null;
  closingBalance: number | null;
} {
  const grid = parseCsvRows(rawText);
  if (grid.length === 0) {
    return { rows: [], openingBalance: null, closingBalance: null };
  }

  let headerIdx = -1;
  for (let i = 0; i < Math.min(grid.length, 20); i += 1) {
    const joined = grid[i].join(' ').toLowerCase();
    if (
      /\b(date|posted|trans)\b/.test(joined) &&
      /\b(amount|debit|credit|withdrawal|deposit|narration|description|details|memo)\b/.test(
        joined
      )
    ) {
      headerIdx = i;
      break;
    }
  }

  const preferDdMm = currency === 'NGN' || currency === 'GBP';

  if (headerIdx === -1) {
    // Headerless CSV fallback
    const drafts: ParsedRowDraft[] = [];
    for (const cols of grid) {
      const dateCol = cols.find((c) => parseFlexibleDate(c, preferDdMm) !== null);
      if (!dateCol) continue;
      const date = parseFlexibleDate(dateCol, preferDdMm)!;
      const nums = cols
        .map((c) => ({ raw: c, val: parseMoneyToken(c) }))
        .filter((x): x is { raw: string; val: number } => x.val !== null);
      if (nums.length === 0) continue;
      const desc =
        cols
          .filter((c) => c !== dateCol && parseMoneyToken(c) === null && c.length > 2)
          .join(' ') || 'Transaction';
      const firstAmt = nums[0].val;
      const type: 'credit' | 'debit' =
        firstAmt < 0 || /\b(dr|debit)\b/i.test(cols.join(' '))
          ? 'debit'
          : /\b(cr|credit)\b/i.test(cols.join(' '))
          ? 'credit'
          : firstAmt > 0 && /\b(salary|credit|deposit|refund)\b/i.test(desc)
          ? 'credit'
          : 'debit';
      drafts.push({
        date,
        description: desc,
        merchant: cleanMerchantName(desc, type),
        type,
        amount: Math.abs(firstAmt),
        balanceAfter: nums.length > 1 ? nums[nums.length - 1].val : null,
      });
    }
    return { rows: drafts, openingBalance: null, closingBalance: null };
  }

  const headers = grid[headerIdx].map((h) => h.toLowerCase());
  const dateIdx = headers.findIndex((h) =>
    /^(trans(action)?\s*)?date$|value\s*date|posted/.test(h)
  );
  const resolvedDateIdx =
    dateIdx !== -1 ? dateIdx : headers.findIndex((h) => h.includes('date'));
  const descIdx = headers.findIndex((h) =>
    /narration|description|details|memo|remarks|particulars/.test(h)
  );
  const merchantIdx = headers.findIndex((h) => /merchant|recipient|payee|name/.test(h));
  const debitIdx = headers.findIndex((h) => /debit|withdrawal|money\s*out|\bdr\b/.test(h));
  const creditIdx = headers.findIndex((h) => /credit|deposit|money\s*in|\bcr\b/.test(h));
  const amountIdx = headers.findIndex((h) => /^amount$|value|txn\s*amt/.test(h));
  const typeIdx = headers.findIndex((h) => /^type$|dr\/cr|direction|indicator/.test(h));
  const balIdx = headers.findIndex((h) => /balance|running/.test(h));

  const drafts: ParsedRowDraft[] = [];

  for (let i = headerIdx + 1; i < grid.length; i += 1) {
    const cols = grid[i];
    const dateRaw = resolvedDateIdx !== -1 ? cols[resolvedDateIdx] ?? '' : cols[0] ?? '';
    const date = parseFlexibleDate(dateRaw, preferDdMm);
    if (!date) continue;

    const desc =
      (descIdx !== -1 ? cols[descIdx] : '') ||
      (merchantIdx !== -1 ? cols[merchantIdx] : '') ||
      cols.filter((_, idx) => idx !== resolvedDateIdx).find((c) => c.length > 3) ||
      'Transaction';

    const debitVal = debitIdx !== -1 ? parseMoneyToken(cols[debitIdx] ?? '') : null;
    const creditVal = creditIdx !== -1 ? parseMoneyToken(cols[creditIdx] ?? '') : null;
    const amtVal = amountIdx !== -1 ? parseMoneyToken(cols[amountIdx] ?? '') : null;
    const balVal = balIdx !== -1 ? parseMoneyToken(cols[balIdx] ?? '') : null;
    const typeHint = typeIdx !== -1 ? (cols[typeIdx] ?? '').toLowerCase() : '';

    let type: 'credit' | 'debit' = 'debit';
    let amount = 0;

    if (debitVal !== null && Math.abs(debitVal) > 0) {
      type = 'debit';
      amount = Math.abs(debitVal);
    } else if (creditVal !== null && Math.abs(creditVal) > 0) {
      type = 'credit';
      amount = Math.abs(creditVal);
    } else if (amtVal !== null && Math.abs(amtVal) > 0) {
      if (amtVal < 0 || /\b(dr|debit|out|withdrawal)\b/.test(typeHint)) {
        type = 'debit';
      } else if (/\b(cr|credit|in|deposit)\b/.test(typeHint)) {
        type = 'credit';
      } else {
        type = /\b(salary|payroll|credit|deposit|refund|inflow|interest)\b/i.test(desc)
          ? 'credit'
          : 'debit';
      }
      amount = Math.abs(amtVal);
    }

    if (amount <= 0) continue;
    const explicitMerchant =
      merchantIdx !== -1 && cols[merchantIdx]?.trim()
        ? toTitleCase(cols[merchantIdx].trim())
        : cleanMerchantName(desc, type);

    drafts.push({
      date,
      description: desc,
      merchant: explicitMerchant,
      type,
      amount,
      balanceAfter: balVal,
    });
  }

  let openingBalance: number | null = null;
  let closingBalance: number | null = null;
  if (drafts.length > 0) {
    const first = drafts[0];
    const last = drafts[drafts.length - 1];
    if (first.balanceAfter !== null) {
      openingBalance = Number(
        (first.type === 'credit'
          ? first.balanceAfter - first.amount
          : first.balanceAfter + first.amount
        ).toFixed(2)
      );
    }
    if (last.balanceAfter !== null) {
      closingBalance = last.balanceAfter;
    }
  }

  return { rows: drafts, openingBalance, closingBalance };
}

function parseEmailOrSmsAlerts(
  rawText: string,
  currency: string
): ParsedRowDraft[] {
  const clean = rawText.replace(/^\uFEFF/, '').trim();
  if (!clean) return [];

  const blocks = clean
    .split(/\n\s*-{3,}\s*\n|\n{2,}(?=(?:From:|Subject:|Acct:|\[|Date:))|\n(?=\[(?:OPay|Kuda|PalmPay|Moniepoint|GTBank|Access|Zenith))/i)
    .map((b) => b.trim())
    .filter((b) => b.length > 8);

  const preferDdMm = currency === 'NGN' || currency === 'GBP';
  const drafts: ParsedRowDraft[] = [];

  for (const block of blocks) {
    if (
      /\b(otp|one-time\s*password|verification\s*code|login\s*alert|new\s*device\s*sign)\b/i.test(
        block
      ) &&
      !/\b(debit|credit|amt|sent|transfer|purchase|fee)\b/i.test(block)
    ) {
      continue;
    }

    const fromMatch = block.match(/^From:\s*(.+)$/im);
    const subjectMatch = block.match(/^Subject:\s*(.+)$/im);
    const dateHeaderMatch = block.match(/^Date:\s*(.+)$/im);

    // Find monetary amounts in the alert (excluding balance after "Bal:")
    const withoutBal = block.replace(
      /\b(?:Bal(?:ance)?|Avail(?:able)?\s*Bal(?:ance)?)\s*[:\-]?\s*(?:NGN|₦|\$|£|€)?\s*[\d,]+(?:\.\d{1,2})?/gi,
      ''
    );

    const amtMatches = Array.from(
      withoutBal.matchAll(
        /(?:(?:NGN|USD|GBP|EUR)\s*|₦|\$|£|€)([\d,]+(?:\.\d{1,2})?)|Amt:\s*(?:NGN|₦|\$|£|€)?\s*([\d,]+(?:\.\d{1,2})?)/gi
      )
    );

    let amount: number | null = null;
    for (const m of amtMatches) {
      const candidate = parseMoneyToken(m[1] || m[2] || '');
      if (candidate !== null && candidate > 0) {
        amount = Math.abs(candidate);
        break;
      }
    }
    if (!amount) continue;

    const balMatch = block.match(
      /\b(?:Bal(?:ance)?)\s*[:\-]?\s*(?:NGN|₦|\$|£|€)?\s*([\d,]+(?:\.\d{1,2})?)/i
    );
    const balanceAfter = balMatch?.[1] ? parseMoneyToken(balMatch[1]) : null;

    const date =
      (dateHeaderMatch?.[1] && parseFlexibleDate(dateHeaderMatch[1], preferDdMm)) ||
      parseFlexibleDate(block, preferDdMm) ||
      new Date().toISOString().slice(0, 10);

    const isCredit =
      /\b(CR\b|credit\s*alert|credited|you\s*received|inflow|deposit|refund|salary\s*credited)\b/i.test(
        block
      ) &&
      !/\b(DR\b|debit\s*alert|debited|you\s*sent|purchase|fee\s*notice)\b/i.test(
        subjectMatch?.[1] ?? block
      );
    const type: 'credit' | 'debit' = isCredit ? 'credit' : 'debit';

    const descMatch = block.match(/Desc:\s*(.+?)(?:\s+Ref:|\s+Date:|\s+Bal:|$)/i);
    const bodyDesc =
      descMatch?.[1]?.trim() ||
      subjectMatch?.[1]?.trim() ||
      block
        .split(/\r?\n/)
        .filter((l) => !/^(From|Subject|Date):/i.test(l.trim()))
        .join(' ')
        .trim() ||
      block;

    const matchedReceipt: MatchedEmailReceipt | null =
      subjectMatch || fromMatch
        ? {
            subject: (subjectMatch?.[1] || 'Bank Alert').trim(),
            from: (fromMatch?.[1] || 'bank-alerts').trim(),
            date,
            summary: bodyDesc.slice(0, 220),
          }
        : null;

    drafts.push({
      date,
      description: bodyDesc.slice(0, 220),
      merchant: cleanMerchantName(bodyDesc, type),
      type,
      amount,
      balanceAfter,
      matchedReceipt,
    });
  }

  return drafts;
}

function extractSummaryBalances(text: string): {
  openingBalance: number | null;
  closingBalance: number | null;
  reportedInflows: number | null;
  reportedOutflows: number | null;
} {
  const findVal = (re: RegExp): number | null => {
    const m = text.match(re);
    return m?.[1] ? parseMoneyToken(m[1]) : null;
  };
  return {
    openingBalance: findVal(
      /opening\s*balance\s*[:\-]?\s*(?:NGN|USD|GBP|EUR|₦|\$|£|€)?\s*([\d,]+\.\d{2})/i
    ),
    closingBalance: findVal(
      /closing\s*balance\s*[:\-]?\s*(?:NGN|USD|GBP|EUR|₦|\$|£|€)?\s*([\d,]+\.\d{2})/i
    ),
    reportedInflows: findVal(
      /total\s*(?:credit|credits|deposits|inflows)\s*[:\-]?\s*(?:NGN|USD|GBP|EUR|₦|\$|£|€)?\s*([\d,]+\.\d{2})/i
    ),
    reportedOutflows: findVal(
      /total\s*(?:debit|debits|withdrawals|outflows)\s*[:\-]?\s*(?:NGN|USD|GBP|EUR|₦|\$|£|€)?\s*([\d,]+\.\d{2})/i
    ),
  };
}

function parseTabularLines(
  lines: string[],
  currency: string
): {
  rows: ParsedRowDraft[];
  openingBalance: number | null;
  closingBalance: number | null;
  reportedInflows: number | null;
  reportedOutflows: number | null;
} {
  const fullText = lines.join('\n');
  const summary = extractSummaryBalances(fullText);
  const preferDdMm = currency === 'NGN' || currency === 'GBP';

  // Merge continuation lines into date-anchored lines
  const groupedLines: string[] = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const startsWithDate =
      parseFlexibleDate(line.slice(0, 24), preferDdMm) !== null;
    if (startsWithDate || groupedLines.length === 0) {
      groupedLines.push(line);
    } else if (
      groupedLines.length > 0 &&
      !/^(page\s+\d+|opening\s*balance|closing\s*balance|statement\s*summary|total\s)/i.test(
        line
      ) &&
      groupedLines[groupedLines.length - 1].length < 240
    ) {
      groupedLines[groupedLines.length - 1] += ` ${line}`;
    }
  }

  const drafts: ParsedRowDraft[] = [];
  let prevBalance: number | null = summary.openingBalance;

  for (const line of groupedLines) {
    const date = parseFlexibleDate(line.slice(0, 28), preferDdMm);
    if (!date) continue;

    // Extract money tokens (require either decimal .dd, comma thousands, currency symbol, or trailing DR/CR)
    const moneyMatches = Array.from(
      line.matchAll(
        /(?:^|[\s|\t])(\(?[-+]?(?:NGN|USD|GBP|EUR|₦|\$|£|€)?\s*(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}\)?(?:\s*(?:DR|CR))?)/gi
      )
    );
    if (moneyMatches.length === 0) continue;

    const nums = moneyMatches
      .map((m) => ({
        raw: m[1].trim(),
        val: parseMoneyToken(m[1]),
      }))
      .filter((x): x is { raw: string; val: number } => x.val !== null);

    if (nums.length === 0) continue;

    // Last number on standard bank statements with >= 2 numbers is usually running balance
    let balanceAfter: number | null = null;
    let txNum = nums[0];
    if (nums.length >= 2) {
      balanceAfter = nums[nums.length - 1].val;
      const candidateCols = nums.slice(0, -1).filter((n) => Math.abs(n.val) > 0);
      txNum = candidateCols[0] ?? nums[0];
    }

    const amount = Math.abs(txNum.val);
    if (amount <= 0) continue;

    // Determine credit vs debit using running balance delta first, then explicit markers
    let type: 'credit' | 'debit' = 'debit';
    if (prevBalance !== null && balanceAfter !== null) {
      const diff = balanceAfter - prevBalance;
      if (Math.abs(diff - amount) <= 1) {
        type = 'credit';
      } else if (Math.abs(diff + amount) <= 1) {
        type = 'debit';
      }
    } else if (
      txNum.val < 0 ||
      /\b(DR|debit|withdrawal|charge|fee|levy|duty|pos|atm|outflow)\b/i.test(line)
    ) {
      type = 'debit';
    } else if (
      /\b(CR|credit|deposit|salary|inflow|refund|received|interest)\b/i.test(line)
    ) {
      type = 'credit';
    }

    if (balanceAfter !== null) {
      prevBalance = balanceAfter;
    }

    // Strip leading dates & trailing amounts to isolate clean description
    let desc = line
      .replace(/^\S+(?:\s+\d{1,2}[-/][A-Za-z0-9]{2,4}[-/]\d{2,4})?/, '')
      .trim();
    for (const m of moneyMatches) {
      desc = desc.replace(m[1], ' ');
    }
    desc = desc.replace(/[|\t]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Transaction';

    drafts.push({
      date,
      description: desc.slice(0, 220),
      merchant: cleanMerchantName(desc, type),
      type,
      amount,
      balanceAfter,
    });
  }

  return {
    rows: drafts,
    openingBalance: summary.openingBalance,
    closingBalance:
      summary.closingBalance ??
      (drafts.length > 0 ? drafts[drafts.length - 1].balanceAfter : null),
    reportedInflows: summary.reportedInflows,
    reportedOutflows: summary.reportedOutflows,
  };
}

async function extractPdfLines(file: File): Promise<string[]> {
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const allLines: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();

    interface TextChunk {
      x: number;
      y: number;
      str: string;
    }

    const items: TextChunk[] = [];
    for (const rawItem of content.items) {
      if ('str' in rawItem && rawItem.str.trim()) {
        const transform = rawItem.transform as number[];
        items.push({
          x: transform[4] ?? 0,
          y: transform[5] ?? 0,
          str: rawItem.str,
        });
      }
    }

    // Sort top-to-bottom (higher Y first in PDF coordinates), then left-to-right
    items.sort((a, b) => {
      if (Math.abs(a.y - b.y) > 3.5) return b.y - a.y;
      return a.x - b.x;
    });

    const rows: TextChunk[][] = [];
    for (const item of items) {
      const lastRow = rows[rows.length - 1];
      if (lastRow && Math.abs(lastRow[0].y - item.y) <= 3.5) {
        lastRow.push(item);
      } else {
        rows.push([item]);
      }
    }

    for (const row of rows) {
      row.sort((a, b) => a.x - b.x);
      let line = '';
      let prevEndX = -1;
      for (const chunk of row) {
        if (prevEndX >= 0) {
          const gap = chunk.x - prevEndX;
          line += gap > 18 ? ' | ' : ' ';
        }
        line += chunk.str.trim();
        prevEndX = chunk.x + chunk.str.length * 4.5;
      }
      if (line.trim()) allLines.push(line.trim());
    }
  }

  return allLines;
}

function finalizeLocalDataset(params: {
  fileName: string;
  docSource: 'pdf_upload' | 'gmail_alerts';
  txSource: 'pdf' | 'gmail';
  bankName: string;
  accountSuffix: string | null;
  currency: string;
  openingBalance: number | null;
  closingBalance: number | null;
  reportedInflows: number | null;
  reportedOutflows: number | null;
  drafts: ParsedRowDraft[];
}): {
  document: StatementDocument;
  transactions: AuditTransaction[];
  findings: AuditFinding[];
} {
  const docId = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const currency = params.currency || 'NGN';

  const transactions: AuditTransaction[] = params.drafts.map((d, idx) => {
    const classified = categorizeTransaction(d.description, d.merchant, d.type);
    return {
      id: `${docId}-tx-${idx}`,
      date: d.date,
      description: d.description,
      merchant: d.merchant,
      category: classified.category,
      type: d.type,
      amount: Number(d.amount.toFixed(2)),
      currency,
      balanceAfter: d.balanceAfter,
      source: params.txSource,
      sourceRef: params.fileName,
      flagReason: classified.flagReason,
      isRecurring: classified.isRecurring,
      matchedReceipt: d.matchedReceipt ?? null,
    };
  });

  let computedInflows = 0;
  let computedOutflows = 0;
  for (const tx of transactions) {
    if (tx.type === 'credit') computedInflows += tx.amount;
    else computedOutflows += tx.amount;
  }

  const dates = transactions.map((t) => t.date).sort();
  const periodLabel =
    dates.length > 0
      ? dates[0] === dates[dates.length - 1]
        ? dates[0]
        : `${dates[0]} – ${dates[dates.length - 1]}`
      : 'Audited Period';

  const findings: AuditFinding[] = [];

  // 1. Duplicate same-day debit detection
  const seenDebits = new Map<string, number>();
  const duplicatePairs: Array<[number, number]> = [];
  for (let i = 0; i < transactions.length; i += 1) {
    const tx = transactions[i];
    if (tx.type !== 'debit') continue;
    const key = `${tx.date}|${tx.amount.toFixed(2)}|${tx.merchant
      .toLowerCase()
      .slice(0, 18)}`;
    const prevIdx = seenDebits.get(key);
    if (prevIdx !== undefined) {
      duplicatePairs.push([prevIdx, i]);
      transactions[i].flagReason = 'Duplicate same-day debit';
      transactions[prevIdx].flagReason = 'Duplicate same-day debit';
    } else {
      seenDebits.set(key, i);
    }
  }
  if (duplicatePairs.length > 0) {
    const relatedIds = Array.from(
      new Set(
        duplicatePairs.flatMap(([a, b]) => [
          transactions[a].id,
          transactions[b].id,
        ])
      )
    );
    const totalImpact = duplicatePairs.reduce(
      (sum, [, b]) => sum + transactions[b].amount,
      0
    );
    findings.push({
      id: `${docId}-find-dup`,
      severity: 'critical',
      kind: 'duplicate',
      title: `${duplicatePairs.length} potential duplicate debit${
        duplicatePairs.length > 1 ? 's' : ''
      } detected`,
      detail:
        'Identical debit amounts to the same merchant/recipient on the same date were found during local ledger audit.',
      impactAmount: Number(totalImpact.toFixed(2)),
      currency,
      relatedTransactionIds: relatedIds,
    });
  }

  // 2. Bank fees, SMS charges, EMTL, and stamp duty detector
  const feeTx = transactions.filter(
    (t) => t.type === 'debit' && t.category === 'Bank Fees & Interest'
  );
  if (feeTx.length > 0) {
    const feeTotal = feeTx.reduce((s, t) => s + t.amount, 0);
    findings.push({
      id: `${docId}-find-fees`,
      severity: feeTotal >= 2000 ? 'warning' : 'nominal',
      kind: 'fee',
      title: `${feeTx.length} bank, SMS, or levy charge${
        feeTx.length > 1 ? 's' : ''
      } detected`,
      detail: `Maintenance, SMS alert, EMTL, or stamp duty deductions totaled ${feeTotal.toLocaleString(
        undefined,
        { maximumFractionDigits: 2 }
      )} ${currency}.`,
      impactAmount: Number(feeTotal.toFixed(2)),
      currency,
      relatedTransactionIds: feeTx.map((t) => t.id),
    });
  }

  // 3. Subscription price-hike / recurring detector
  const recurringGroups = new Map<string, AuditTransaction[]>();
  for (const tx of transactions) {
    if (tx.type !== 'debit' || !tx.isRecurring) continue;
    const key = tx.merchant.toLowerCase();
    const list = recurringGroups.get(key) ?? [];
    list.push(tx);
    recurringGroups.set(key, list);
  }
  for (const [, group] of recurringGroups.entries()) {
    if (group.length >= 2) {
      const sorted = [...group].sort((a, b) => a.date.localeCompare(b.date));
      const firstAmt = sorted[0].amount;
      const lastAmt = sorted[sorted.length - 1].amount;
      if (lastAmt > firstAmt * 1.05) {
        findings.push({
          id: `${docId}-find-sub-${sorted[0].id}`,
          severity: 'warning',
          kind: 'subscription',
          title: `${sorted[0].merchant} recurring charge increased`,
          detail: `Recurring debit rose from ${firstAmt.toLocaleString()} to ${lastAmt.toLocaleString()} ${currency} between ${sorted[0].date} and ${sorted[sorted.length - 1].date}.`,
          impactAmount: Number((lastAmt - firstAmt).toFixed(2)),
          currency,
          relatedTransactionIds: sorted.map((t) => t.id),
        });
      }
    }
  }

  // 4. Large debit outlier detection
  const debits = transactions
    .filter((t) => t.type === 'debit')
    .map((t) => t.amount)
    .sort((a, b) => a - b);
  if (debits.length >= 5) {
    const median = debits[Math.floor(debits.length / 2)];
    const outliers = transactions.filter(
      (t) =>
        t.type === 'debit' &&
        t.amount > median * 4 &&
        t.amount >= (currency === 'NGN' ? 50000 : 250)
    );
    if (outliers.length > 0 && outliers.length <= 4) {
      for (const out of outliers) {
        if (!out.flagReason) out.flagReason = 'Unusually large single outflow';
      }
      findings.push({
        id: `${docId}-find-outlier`,
        severity: 'warning',
        kind: 'anomaly',
        title: `${outliers.length} large outflow outlier${
          outliers.length > 1 ? 's' : ''
        } flagged`,
        detail: `Single debits significantly above your median spend (${median.toLocaleString()} ${currency}): ${outliers
          .map((o) => `${o.merchant} (${o.amount.toLocaleString()} ${currency})`)
          .join(', ')}.`,
        impactAmount: Number(
          outliers.reduce((s, o) => s + o.amount, 0).toFixed(2)
        ),
        currency,
        relatedTransactionIds: outliers.map((o) => o.id),
      });
    }
  }

  // 5. Opening / closing balance reconciliation check
  let reconciliationDelta: number | null = null;
  let reconciled = true;
  if (params.openingBalance !== null && params.closingBalance !== null) {
    const expectedClosing =
      params.openingBalance + computedInflows - computedOutflows;
    reconciliationDelta = Number(
      (params.closingBalance - expectedClosing).toFixed(2)
    );
    reconciled = Math.abs(reconciliationDelta) <= 1;
    if (!reconciled) {
      findings.unshift({
        id: `${docId}-find-recon`,
        severity: 'warning',
        kind: 'reconciliation',
        title: 'Statement balance variance detected',
        detail: `Opening balance (${params.openingBalance.toLocaleString()}) plus net extracted cashflow differs from closing balance (${params.closingBalance.toLocaleString()}) by ${Math.abs(
          reconciliationDelta
        ).toLocaleString()} ${currency}.`,
        impactAmount: Math.abs(reconciliationDelta),
        currency,
        relatedTransactionIds: [],
      });
    }
  }

  if (findings.length === 0 && transactions.length > 0) {
    findings.push({
      id: `${docId}-find-ok`,
      severity: 'nominal',
      kind: 'cashflow',
      title: 'Statement verified with no critical anomalies',
      detail: `Audited ${transactions.length} transactions across ${periodLabel} cleanly inside your browser.`,
      impactAmount: null,
      currency,
      relatedTransactionIds: [],
    });
  }

  const net = computedInflows - computedOutflows;
  const executiveSummary =
    transactions.length === 0
      ? `No extractable transaction rows were detected in ${params.fileName}. Try uploading a digital bank PDF, CSV export, or pasting SMS/email debit alerts.`
      : `Locally audited ${transactions.length} transactions from ${params.bankName} (${periodLabel}). Total inflows: ${computedInflows.toLocaleString()} ${currency}; total outflows: ${computedOutflows.toLocaleString()} ${currency}; net cashflow: ${net >= 0 ? '+' : ''}${net.toLocaleString()} ${currency}.`;

  const document: StatementDocument = {
    id: docId,
    fileName: params.fileName,
    source: params.docSource,
    bankName: params.bankName,
    accountSuffix: params.accountSuffix,
    periodLabel,
    currency,
    openingBalance: params.openingBalance,
    closingBalance: params.closingBalance,
    reportedInflows: params.reportedInflows,
    reportedOutflows: params.reportedOutflows,
    computedInflows: Number(computedInflows.toFixed(2)),
    computedOutflows: Number(computedOutflows.toFixed(2)),
    reconciliationDelta,
    reconciled,
    transactionCount: transactions.length,
    auditedAt: new Date().toISOString(),
    executiveSummary,
  };

  return { document, transactions, findings };
}

export async function auditFileLocallyInBrowser(file: File): Promise<{
  document: StatementDocument;
  transactions: AuditTransaction[];
  findings: AuditFinding[];
}> {
  const lower = file.name.toLowerCase();
  const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
  const isCsv = file.type === 'text/csv' || lower.endsWith('.csv');
  const isAlertText =
    lower.endsWith('.eml') ||
    lower.includes('email') ||
    lower.includes('sms') ||
    lower.includes('alert') ||
    file.type === 'text/plain';

  if (isPdf) {
    const lines = await extractPdfLines(file);
    const fullText = lines.join('\n');
    if (fullText.trim().length < 20) {
      throw new Error(
        `${file.name} appears to be a scanned image PDF with no selectable text. Export a digital PDF or CSV from your bank app, or paste SMS/email alerts.`
      );
    }
    const bankName = detectBankName(fullText, file.name);
    const currency = detectCurrency(fullText);
    const accountSuffix = detectAccountSuffix(fullText);
    const parsed = parseTabularLines(lines, currency);
    if (parsed.rows.length === 0) {
      // Fallback: maybe PDF contains alert-style paragraphs
      const alertDrafts = parseEmailOrSmsAlerts(fullText, currency);
      if (alertDrafts.length === 0) {
        throw new Error(
          `Could not locate standard date/amount transaction rows in ${file.name}. Try exporting a CSV statement or pasting the transaction lines into the alerts box.`
        );
      }
      return finalizeLocalDataset({
        fileName: file.name,
        docSource: 'pdf_upload',
        txSource: 'pdf',
        bankName,
        accountSuffix,
        currency,
        openingBalance: parsed.openingBalance,
        closingBalance: parsed.closingBalance,
        reportedInflows: parsed.reportedInflows,
        reportedOutflows: parsed.reportedOutflows,
        drafts: alertDrafts,
      });
    }

    return finalizeLocalDataset({
      fileName: file.name,
      docSource: 'pdf_upload',
      txSource: 'pdf',
      bankName,
      accountSuffix,
      currency,
      openingBalance: parsed.openingBalance,
      closingBalance: parsed.closingBalance,
      reportedInflows: parsed.reportedInflows,
      reportedOutflows: parsed.reportedOutflows,
      drafts: parsed.rows,
    });
  }

  const rawText = await file.text();
  const bankName = detectBankName(rawText, file.name);
  const currency = detectCurrency(rawText);
  const accountSuffix = detectAccountSuffix(rawText);

  if (isCsv) {
    const parsed = parseCsvStatement(rawText, currency);
    if (parsed.rows.length === 0) {
      throw new Error(
        `No valid transaction rows were found in ${file.name}. Ensure the CSV has Date and Amount/Debit/Credit columns.`
      );
    }
    return finalizeLocalDataset({
      fileName: file.name,
      docSource: 'pdf_upload',
      txSource: 'pdf',
      bankName,
      accountSuffix,
      currency,
      openingBalance: parsed.openingBalance,
      closingBalance: parsed.closingBalance,
      reportedInflows: null,
      reportedOutflows: null,
      drafts: parsed.rows,
    });
  }

  // .eml or .txt bank alerts / SMS / WhatsApp
  const alertDrafts = parseEmailOrSmsAlerts(rawText, currency);
  const tabularFallback =
    alertDrafts.length > 0
      ? null
      : parseTabularLines(rawText.split(/\r?\n/), currency);

  const drafts =
    alertDrafts.length > 0 ? alertDrafts : tabularFallback?.rows ?? [];

  if (drafts.length === 0) {
    throw new Error(
      `No transactions could be recognized in ${file.name}. Include clear amounts (e.g. ₦12,500 or NGN 12,500.00) and dates.`
    );
  }

  return finalizeLocalDataset({
    fileName: file.name,
    docSource: isAlertText ? 'gmail_alerts' : 'pdf_upload',
    txSource: isAlertText ? 'gmail' : 'pdf',
    bankName: bankName === 'Bank Statement' ? 'Email & SMS Alerts' : bankName,
    accountSuffix,
    currency,
    openingBalance: tabularFallback?.openingBalance ?? null,
    closingBalance: tabularFallback?.closingBalance ?? null,
    reportedInflows: tabularFallback?.reportedInflows ?? null,
    reportedOutflows: tabularFallback?.reportedOutflows ?? null,
    drafts,
  });
}
