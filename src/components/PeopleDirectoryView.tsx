import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  Search,
  Plus,
  Merge,
  X,
  ArrowRight,
  Trash2,
  Edit3,
  Check,
  AlertTriangle,
  MailCheck,
  Split,
  Building2,
  UserCheck,
  Sparkles,
  Tag,
} from 'lucide-react';
import type {
  AuditTransaction,
  PersonProfile,
  PersonRelationshipTag,
} from '../types/audit';
import {
  buildPeopleDirectory,
  formatCurrency,
  type PeopleDirectoryEntry,
  type SuggestedMergeGroup,
} from '../lib/auditAnalytics';

export const RELATIONSHIP_OPTIONS: Array<{
  id: PersonRelationshipTag;
  label: string;
  badgeClass: string;
}> = [
  {
    id: 'family',
    label: 'Family',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-900/60',
  },
  {
    id: 'friend',
    label: 'Friend',
    badgeClass:
      'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-900/60',
  },
  {
    id: 'contractor',
    label: 'Contractor',
    badgeClass:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900/60',
  },
  {
    id: 'landlord',
    label: 'Landlord',
    badgeClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-900/60',
  },
  {
    id: 'client',
    label: 'Client',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900/60',
  },
  {
    id: 'business',
    label: 'Business',
    badgeClass:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-900/60',
  },
  {
    id: 'loan',
    label: 'Loan',
    badgeClass:
      'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-900/60',
  },
  {
    id: 'other',
    label: 'Other',
    badgeClass:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
];

export function getRelationshipMeta(tag?: PersonRelationshipTag | null) {
  if (!tag) return null;
  return RELATIONSHIP_OPTIONS.find((r) => r.id === tag) ?? null;
}

function getInitials(name: string): string {
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

interface PeopleDirectoryViewProps {
  transactions: AuditTransaction[];
  peopleProfiles: PersonProfile[];
  primaryCurrency: string;
  selectedYear: string;
  privacyBlurred: boolean;
  initialSearchQuery?: string;
  onSaveProfile: (profile: {
    id?: string;
    displayName: string;
    aliases: string[];
    relationship: PersonRelationshipTag;
    notes?: string;
    entityType?: 'person' | 'merchant';
  }) => void;
  onMergeEntries: (params: {
    displayName: string;
    aliases: string[];
    relationship: PersonRelationshipTag;
    notes?: string;
    entityType?: 'person' | 'merchant';
    existingProfileIds: string[];
  }) => void;
  onSplitAlias: (profileId: string, aliasToRemove: string) => void;
  onDeleteProfile: (profileId: string) => void;
  onOpenInLedger: (query: string) => void;
}

export const PeopleDirectoryView: React.FC<PeopleDirectoryViewProps> = ({
  transactions,
  peopleProfiles,
  primaryCurrency,
  selectedYear,
  privacyBlurred,
  initialSearchQuery = '',
  onSaveProfile,
  onMergeEntries,
  onSplitAlias,
  onDeleteProfile,
  onOpenInLedger,
}) => {
  const [search, setSearch] = useState(initialSearchQuery);
  const [scopeFilter, setScopeFilter] = useState<'people' | 'all'>('people');
  const [relFilter, setRelFilter] = useState<
    'all' | 'untagged' | PersonRelationshipTag
  >('all');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [checkedKeys, setCheckedKeys] = useState<string[]>([]);
  const [dismissedMergeIds, setDismissedMergeIds] = useState<string[]>([]);

  // Inline detail edit state
  const [isEditingDetail, setIsEditingDetail] = useState(false);
  const [editName, setEditName] = useState('');
  const [editRel, setEditRel] = useState<PersonRelationshipTag>('other');
  const [editEntityType, setEditEntityType] = useState<'person' | 'merchant'>(
    'person'
  );
  const [editNotes, setEditNotes] = useState('');
  const [newAliasInput, setNewAliasInput] = useState('');

  // Modal state (merge or add new contact)
  const [modalMode, setModalMode] = useState<'merge' | 'add' | null>(null);
  const [modalName, setModalName] = useState('');
  const [modalRel, setModalRel] = useState<PersonRelationshipTag>('friend');
  const [modalEntityType, setModalEntityType] = useState<'person' | 'merchant'>(
    'person'
  );
  const [modalNotes, setModalNotes] = useState('');
  const [modalAliasesText, setModalAliasesText] = useState('');
  const [modalProfileIds, setModalProfileIds] = useState<string[]>([]);
  const [modalMergeAliases, setModalMergeAliases] = useState<string[]>([]);

  const blur = privacyBlurred ? 'privacy-blur' : '';
  const periodLabel = selectedYear === 'all' ? 'All Time' : selectedYear;

  useEffect(() => {
    setSearch(initialSearchQuery);
  }, [initialSearchQuery]);

  const directory = useMemo(
    () => buildPeopleDirectory(transactions, peopleProfiles),
    [transactions, peopleProfiles]
  );

  const activeSuggestions = useMemo(
    () =>
      directory.suggestedMerges.filter(
        (s) => !dismissedMergeIds.includes(s.id)
      ),
    [directory.suggestedMerges, dismissedMergeIds]
  );

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return directory.entries.filter((entry) => {
      if (scopeFilter === 'people' && !entry.isPerson) return false;
      if (relFilter === 'untagged' && entry.relationship !== null) return false;
      if (
        relFilter !== 'all' &&
        relFilter !== 'untagged' &&
        entry.relationship !== relFilter
      ) {
        return false;
      }
      if (q) {
        const hay = [
          entry.displayName,
          entry.relationship ?? '',
          entry.notes,
          entry.primaryCategory,
          ...entry.aliases,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) {
          const qTokens = q
            .replace(/[^a-z0-9\s]/g, ' ')
            .split(/\s+/)
            .filter(Boolean);
          const hayTokens = hay
            .replace(/[^a-z0-9\s]/g, ' ')
            .split(/\s+/)
            .filter(Boolean);
          const allowInitial = qTokens.length >= 2;
          const allMatched = qTokens.every((qt) =>
            hayTokens.some(
              (ht) =>
                ht.includes(qt) ||
                (allowInitial && qt.length === 1 && ht.startsWith(qt))
            )
          );
          if (!allMatched) return false;
        }
      }
      return true;
    });
  }, [directory.entries, scopeFilter, relFilter, search]);

  const selectedEntry = useMemo(
    () => directory.entries.find((e) => e.key === selectedKey) ?? null,
    [directory.entries, selectedKey]
  );

  useEffect(() => {
    if (selectedKey && !directory.entries.some((e) => e.key === selectedKey)) {
      setSelectedKey(null);
      setIsEditingDetail(false);
    }
  }, [directory.entries, selectedKey]);

  useEffect(() => {
    setCheckedKeys((prev) =>
      prev.filter((k) => directory.entries.some((e) => e.key === k))
    );
  }, [directory.entries]);

  const startEditingEntry = (entry: PeopleDirectoryEntry) => {
    setEditName(entry.displayName);
    setEditRel(entry.relationship ?? 'other');
    setEditEntityType(entry.isPerson ? 'person' : 'merchant');
    setEditNotes(entry.notes);
    setIsEditingDetail(true);
  };

  const handleSaveDetailEdit = (entry: PeopleDirectoryEntry) => {
    const trimmed = editName.trim();
    if (!trimmed) return;
    onSaveProfile({
      id: entry.profileId ?? undefined,
      displayName: trimmed,
      aliases: entry.aliases.length > 0 ? entry.aliases : [trimmed],
      relationship: editRel,
      notes: editNotes.trim() || undefined,
      entityType: editEntityType,
    });
    setIsEditingDetail(false);
  };

  const handleAddAliasToEntry = (entry: PeopleDirectoryEntry) => {
    const alias = newAliasInput.trim();
    if (!alias) return;
    const nextAliases = Array.from(new Set([...entry.aliases, alias]));
    onSaveProfile({
      id: entry.profileId ?? undefined,
      displayName: entry.displayName,
      aliases: nextAliases,
      relationship: entry.relationship ?? 'other',
      notes: entry.notes || undefined,
      entityType: entry.isPerson ? 'person' : 'merchant',
    });
    setNewAliasInput('');
  };

  const toggleChecked = (key: string) => {
    setCheckedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const openMergeModalForKeys = (
    keys: string[],
    suggestedName?: string
  ) => {
    const targetEntries = directory.entries.filter((e) =>
      keys.includes(e.key)
    );
    if (targetEntries.length < 2) return;
    const allAliases = Array.from(
      new Set(targetEntries.flatMap((e) => e.aliases))
    );
    const existingProfileIds = targetEntries
      .map((e) => e.profileId)
      .filter((id): id is string => Boolean(id));
    const defaultName =
      suggestedName ||
      targetEntries
        .slice()
        .sort((a, b) => b.totalTxCount - a.totalTxCount)[0]?.displayName ||
      '';
    const existingRel =
      targetEntries.find((e) => e.relationship)?.relationship ?? 'friend';
    const existingNotes = targetEntries
      .map((e) => e.notes)
      .filter(Boolean)
      .join(' · ');
    const anyPerson = targetEntries.some((e) => e.isPerson);

    setModalMode('merge');
    setModalName(defaultName);
    setModalRel(existingRel);
    setModalEntityType(anyPerson ? 'person' : 'merchant');
    setModalNotes(existingNotes);
    setModalProfileIds(existingProfileIds);
    setModalMergeAliases(allAliases);
  };

  const openAddModal = () => {
    setModalMode('add');
    setModalName('');
    setModalRel('family');
    setModalEntityType('person');
    setModalNotes('');
    setModalAliasesText('');
    setModalProfileIds([]);
    setModalMergeAliases([]);
  };

  const handleQuickMergeSuggestion = (suggestion: SuggestedMergeGroup) => {
    const targetEntries = directory.entries.filter((e) =>
      suggestion.entryKeys.includes(e.key)
    );
    if (targetEntries.length < 2) return;
    const allAliases = Array.from(
      new Set(targetEntries.flatMap((e) => e.aliases))
    );
    const existingProfileIds = targetEntries
      .map((e) => e.profileId)
      .filter((id): id is string => Boolean(id));
    const existingRel =
      targetEntries.find((e) => e.relationship)?.relationship ?? 'other';
    const existingNotes = targetEntries
      .map((e) => e.notes)
      .filter(Boolean)
      .join(' · ');
    const anyPerson = targetEntries.some((e) => e.isPerson);

    onMergeEntries({
      displayName: suggestion.suggestedName,
      aliases: allAliases,
      relationship: existingRel,
      notes: existingNotes || undefined,
      entityType: anyPerson ? 'person' : 'merchant',
      existingProfileIds,
    });
    setDismissedMergeIds((prev) => [...prev, suggestion.id]);
  };

  const handleSubmitModal = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = modalName.trim();
    if (!trimmedName) return;

    if (modalMode === 'merge') {
      onMergeEntries({
        displayName: trimmedName,
        aliases:
          modalMergeAliases.length > 0 ? modalMergeAliases : [trimmedName],
        relationship: modalRel,
        notes: modalNotes.trim() || undefined,
        entityType: modalEntityType,
        existingProfileIds: modalProfileIds,
      });
      setCheckedKeys([]);
      setSelectedKey(null);
    } else if (modalMode === 'add') {
      const parsedAliases = modalAliasesText
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const uniqueAliases = Array.from(new Set([trimmedName, ...parsedAliases]));
      onSaveProfile({
        displayName: trimmedName,
        aliases: uniqueAliases,
        relationship: modalRel,
        notes: modalNotes.trim() || undefined,
        entityType: modalEntityType,
      });
    }
    setModalMode(null);
  };

  if (transactions.length === 0 && peopleProfiles.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center dark:border-slate-800 dark:bg-slate-900">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
          <Users className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            No contacts yet
          </h2>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Upload a bank statement, paste SMS/email alerts, or load the Sample Audit to automatically group every person you pay and merge duplicate name variations.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Contact / Alias
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            People Directory
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Merge duplicate bank name variations, tag relationships, and inspect exact totals for {periodLabel} (self-transfers excluded)
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Contact / Alias
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            People Identified
          </span>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {directory.peopleCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {directory.merchantsCount} merchants &amp; bills
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Total Sent to People
          </span>
          <p
            className={`mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100 truncate ${blur}`}
          >
            {formatCurrency(directory.totalSentToPeople, primaryCurrency)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Excludes internal self-transfers
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Received from People
          </span>
          <p
            className={`mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400 truncate ${blur}`}
          >
            +{formatCurrency(directory.totalReceivedFromPeople, primaryCurrency)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Refunds, repayments &amp; inflows
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Suggested Merges
          </span>
          <p className="mt-1 font-mono text-2xl font-bold text-blue-700 tabular-nums dark:text-blue-400">
            {activeSuggestions.length}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {peopleProfiles.length} saved contact profile
            {peopleProfiles.length === 1 ? '' : 's'}
          </p>
        </div>
      </div>

      {/* Suggested Duplicate Merges */}
      {activeSuggestions.length > 0 && (
        <section className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4 dark:border-blue-900/60 dark:bg-blue-950/30">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-950 dark:text-blue-200">
            <Sparkles className="h-4 w-4 text-blue-700 dark:text-blue-400" />
            Suggested Duplicate Name Merges ({activeSuggestions.length})
          </div>
          <p className="mt-0.5 text-[11px] text-blue-800/80 dark:text-blue-300/80">
            These names look like the same person or merchant written differently across statements.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2.5 lg:grid-cols-2">
            {activeSuggestions.slice(0, 4).map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200/80 bg-white px-3.5 py-2.5 text-xs dark:border-blue-900/70 dark:bg-slate-900"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 font-medium text-slate-900 dark:text-slate-100">
                    <span className="truncate">{s.entryNames[0]}</span>
                    <span className="text-slate-400">+</span>
                    <span className="truncate">{s.entryNames[1]}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {s.reason} · {s.combinedTxCount} txns ·{' '}
                    <span className={`font-mono tabular-nums ${blur}`}>
                      {formatCurrency(s.combinedTotalSent, primaryCurrency)}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleQuickMergeSuggestion(s)}
                    className="inline-flex h-7 items-center gap-1 rounded-lg bg-blue-700 px-2.5 text-[11px] font-medium text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                  >
                    <Merge className="h-3 w-3" />
                    Merge
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openMergeModalForKeys(s.entryKeys, s.suggestedName)
                    }
                    className="inline-flex h-7 items-center rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    aria-label="Dismiss merge suggestion"
                    onClick={() =>
                      setDismissedMergeIds((prev) => [...prev, s.id])
                    }
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:min-w-[240px] sm:flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, alias, relationship tag, or notes..."
              aria-label="Search people directory"
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-8 pr-8 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setScopeFilter('people')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                scopeFilter === 'people'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              People Only ({directory.peopleCount})
            </button>
            <button
              type="button"
              onClick={() => setScopeFilter('all')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                scopeFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              All incl. Merchants ({directory.entries.length})
            </button>
          </div>
        </div>

        {/* Relationship filter row */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <Tag className="h-3 w-3" />
            Tag:
          </span>
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'untagged', label: 'Untagged' },
              ...RELATIONSHIP_OPTIONS.map((r) => ({ id: r.id, label: r.label })),
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setRelFilter(item.id)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                relFilter === item.id
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-blue-500 dark:bg-blue-600'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-slate-600'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Bulk Merge Bar */}
        {checkedKeys.length >= 2 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs text-blue-950 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-200">
            <span>
              <strong>{checkedKeys.length}</strong> contacts selected to merge into one unified person.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCheckedKeys([])}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => openMergeModalForKeys(checkedKeys)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-700 px-3 text-xs font-medium text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <Merge className="h-3.5 w-3.5" />
                Merge Selected ({checkedKeys.length})
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Master-Detail Grid */}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
        {/* Directory List */}
        <section
          className={`min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 ${
            selectedEntry ? 'xl:col-span-7' : 'xl:col-span-12'
          }`}
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span>
              Showing <strong className="text-slate-900 dark:text-slate-100">{filteredEntries.length}</strong>{' '}
              {scopeFilter === 'people' ? 'people' : 'contacts & merchants'}
            </span>
            <span className="text-[11px]">
              Select 2+ checkboxes to merge name variations
            </span>
          </div>

          {filteredEntries.length === 0 ? (
            <div className="px-4 py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              No matches found. Try switching to{' '}
              <button
                type="button"
                onClick={() => setScopeFilter('all')}
                className="font-medium text-blue-700 hover:underline dark:text-blue-400"
              >
                All incl. Merchants
              </button>{' '}
              or clearing your filters.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredEntries.map((entry) => {
                const isSelected = selectedKey === entry.key;
                const isChecked = checkedKeys.includes(entry.key);
                const relMeta = getRelationshipMeta(entry.relationship);
                return (
                  <div
                    key={entry.key}
                    className={`flex items-center gap-3 px-4 py-3 transition-colors ${
                      isSelected
                        ? 'bg-blue-50/70 dark:bg-blue-950/40'
                        : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleChecked(entry.key)}
                      aria-label={`Select ${entry.displayName} to merge`}
                      className="h-4 w-4 shrink-0 rounded border-slate-300 text-blue-700 focus:ring-blue-600 dark:border-slate-600 dark:bg-slate-800"
                    />

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedKey(isSelected ? null : entry.key);
                        setIsEditingDetail(false);
                      }}
                      className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold ${
                            entry.isPerson
                              ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {getInitials(entry.displayName)}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {entry.displayName}
                            </span>
                            {relMeta && (
                              <span
                                className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${relMeta.badgeClass}`}
                              >
                                {relMeta.label}
                              </span>
                            )}
                            {entry.aliases.length > 1 && (
                              <span className="inline-flex items-center gap-0.5 rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                                <Merge className="h-2.5 w-2.5" />
                                {entry.aliases.length} names
                              </span>
                            )}
                            {!entry.isPerson && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-400">
                                <Building2 className="h-3 w-3" />
                                Merchant
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {entry.totalTxCount === 0
                              ? `Saved alias · no matched transactions in ${periodLabel}`
                              : `${entry.sentCount} sent · ${entry.receivedCount} received${
                                  entry.lastDate ? ` · Last ${entry.lastDate}` : ''
                                }${
                                  entry.identicalTransferCount > 0
                                    ? ` · ${entry.identicalTransferCount} identical`
                                    : ''
                                }`}
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <p
                          className={`font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 ${blur}`}
                        >
                          {formatCurrency(entry.totalSent, primaryCurrency)}
                        </p>
                        {entry.totalReceived > 0 && (
                          <p
                            className={`font-mono text-[11px] tabular-nums text-emerald-700 dark:text-emerald-400 ${blur}`}
                          >
                            +{formatCurrency(entry.totalReceived, primaryCurrency)}
                          </p>
                        )}
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Detail Panel */}
        {selectedEntry && (
          <aside className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 xl:col-span-5 xl:sticky xl:top-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${
                    selectedEntry.isPerson
                      ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300'
                      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {getInitials(selectedEntry.displayName)}
                </span>
                <div className="min-w-0">
                  <h2 className="truncate text-base font-bold text-slate-900 dark:text-slate-100">
                    {selectedEntry.displayName}
                  </h2>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {getRelationshipMeta(selectedEntry.relationship) ? (
                      <span
                        className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${
                          getRelationshipMeta(selectedEntry.relationship)!
                            .badgeClass
                        }`}
                      >
                        {getRelationshipMeta(selectedEntry.relationship)!.label}
                      </span>
                    ) : (
                      <span>Untagged</span>
                    )}
                    <span>·</span>
                    <span>
                      {selectedEntry.isPerson ? 'Person' : 'Merchant'}
                    </span>
                    {selectedEntry.sources.length > 0 && (
                      <>
                        <span>·</span>
                        <span className="uppercase">
                          {selectedEntry.sources.join(' + ')}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    isEditingDetail
                      ? setIsEditingDetail(false)
                      : startEditingEntry(selectedEntry)
                  }
                  aria-label="Edit contact"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedKey(null);
                    setIsEditingDetail(false);
                  }}
                  aria-label="Close detail panel"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Inline Edit Form */}
            {isEditingDetail && (
              <div className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs dark:border-slate-700 dark:bg-slate-800/40">
                <div>
                  <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    Display Name
                  </label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      Relationship Tag
                    </label>
                    <select
                      value={editRel}
                      onChange={(e) =>
                        setEditRel(e.target.value as PersonRelationshipTag)
                      }
                      className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {RELATIONSHIP_OPTIONS.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      Type
                    </label>
                    <select
                      value={editEntityType}
                      onChange={(e) =>
                        setEditEntityType(
                          e.target.value as 'person' | 'merchant'
                        )
                      }
                      className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      <option value="person">Person</option>
                      <option value="merchant">Merchant / Business</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    Notes (optional)
                  </label>
                  <input
                    type="text"
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="e.g. Monthly rent, cousin, web designer..."
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditingDetail(false)}
                    className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveDetailEdit(selectedEntry)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-700 px-3 text-xs font-medium text-white hover:bg-blue-800 dark:bg-blue-600"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Save Profile
                  </button>
                </div>
              </div>
            )}

            {selectedEntry.notes && !isEditingDetail && (
              <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/50 dark:text-slate-300">
                {selectedEntry.notes}
              </p>
            )}

            {/* Quick Stats */}
            <div className="mt-4 grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Sent ({selectedEntry.sentCount}×)
                </span>
                <p
                  className={`mt-1 font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100 ${blur}`}
                >
                  {formatCurrency(selectedEntry.totalSent, primaryCurrency)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Received ({selectedEntry.receivedCount}×)
                </span>
                <p
                  className={`mt-1 font-mono text-sm font-bold text-emerald-700 tabular-nums dark:text-emerald-400 ${blur}`}
                >
                  +{formatCurrency(selectedEntry.totalReceived, primaryCurrency)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Avg Send
                </span>
                <p
                  className={`mt-1 font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100 ${blur}`}
                >
                  {formatCurrency(selectedEntry.averageSent, primaryCurrency)}
                </p>
              </div>
            </div>

            {selectedEntry.selfTransfersCount > 0 && (
              <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300">
                Excluded {selectedEntry.selfTransfersCount} self/internal transfer
                {selectedEntry.selfTransfersCount === 1 ? '' : 's'} (
                <span className={`font-mono tabular-nums ${blur}`}>
                  {formatCurrency(
                    selectedEntry.selfTransfersTotal,
                    primaryCurrency
                  )}
                </span>
                ) from totals above.
              </div>
            )}

            {selectedEntry.identicalGroups.length > 0 && (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  Identical-amount transfers detected
                </div>
                <div className={`mt-1 flex flex-wrap gap-x-3 gap-y-1 font-mono tabular-nums ${blur}`}>
                  {selectedEntry.identicalGroups.map((g) => (
                    <span key={`${g.currency}-${g.amount}`}>
                      {g.count}× {formatCurrency(g.amount, g.currency)}
                      {g.sameDayCount >= 2 ? ` (${g.sameDayCount} same-day)` : ''}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Statement Aliases */}
            <div className="mt-4">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Matched Statement Names &amp; Aliases ({selectedEntry.aliases.length})
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {selectedEntry.aliases.map((alias) => (
                  <span
                    key={alias}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    <span className="max-w-[200px] truncate">{alias}</span>
                    {selectedEntry.profileId &&
                      selectedEntry.aliases.length > 1 && (
                        <button
                          type="button"
                          title="Split this alias out into its own entry"
                          aria-label={`Split alias ${alias}`}
                          onClick={() =>
                            onSplitAlias(selectedEntry.profileId!, alias)
                          }
                          className="ml-0.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                        >
                          <Split className="h-3 w-3" />
                        </button>
                      )}
                  </span>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAddAliasToEntry(selectedEntry);
                }}
                className="mt-2 flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={newAliasInput}
                  onChange={(e) => setNewAliasInput(e.target.value)}
                  placeholder="Add alternate spelling or bank alias..."
                  className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50/50 px-2.5 text-[11px] text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={!newAliasInput.trim()}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Plus className="h-3 w-3" />
                  Add
                </button>
              </form>
            </div>

            {/* By Year Breakdown */}
            {selectedEntry.byYear.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Yearly Breakdown
                </p>
                <div className="mt-1.5 divide-y divide-slate-100 rounded-xl border border-slate-200 text-xs dark:divide-slate-800 dark:border-slate-800">
                  {selectedEntry.byYear.map((yr) => (
                    <div
                      key={yr.year}
                      className="flex items-center justify-between px-3 py-2 font-mono tabular-nums"
                    >
                      <span className="text-slate-700 dark:text-slate-300">
                        {yr.year}{' '}
                        <span className="text-slate-400">
                          ({yr.sentCount} sent
                          {yr.receivedCount > 0 ? `, ${yr.receivedCount} in` : ''}
                          )
                        </span>
                      </span>
                      <span className={`font-semibold text-slate-900 dark:text-slate-100 ${blur}`}>
                        {formatCurrency(yr.sent, primaryCurrency)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Recent Matching Transactions */}
            {selectedEntry.matchingTransactions.length > 0 && (
              <div className="mt-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Transactions ({selectedEntry.matchingTransactions.length})
                  </p>
                  <button
                    type="button"
                    onClick={() => onOpenInLedger(selectedEntry.displayName)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline dark:text-blue-400"
                  >
                    Open in Activity
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
                <div className="mt-2 max-h-[240px] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {selectedEntry.matchingTransactions.slice(0, 20).map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-[11px]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                            {tx.date}
                          </span>
                          {tx.matchedReceipt && (
                            <MailCheck
                              className="h-3 w-3 text-blue-600 dark:text-blue-400"
                              aria-label="Receipt matched"
                            />
                          )}
                          {tx.isSelfTransfer && (
                            <span className="rounded bg-slate-100 px-1 py-0.5 text-[9px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                              Self
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-slate-700 dark:text-slate-300">
                          {tx.matchedReceipt
                            ? tx.matchedReceipt.subject
                            : tx.description}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 font-mono font-semibold tabular-nums ${blur} ${
                          tx.isSelfTransfer
                            ? 'text-slate-400 line-through'
                            : tx.type === 'credit'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {tx.type === 'credit' ? '+' : '-'}
                        {formatCurrency(tx.amount, tx.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              {selectedEntry.profileId ? (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteProfile(selectedEntry.profileId!);
                    setSelectedKey(null);
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {selectedEntry.isMerged ? 'Unmerge & Delete Profile' : 'Remove Saved Profile'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => startEditingEntry(selectedEntry)}
                  className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  Save &amp; Tag Contact
                </button>
              )}

              <button
                type="button"
                onClick={() => onOpenInLedger(selectedEntry.displayName)}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                Open in Activity Ledger
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </aside>
        )}
      </div>

      {/* Add / Merge Modal */}
      {modalMode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={modalMode === 'merge' ? 'Merge Contacts' : 'Add Contact'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={handleSubmitModal}
            className="flex w-full max-w-md flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {modalMode === 'merge'
                    ? `Merge ${modalMergeAliases.length} Name Variations`
                    : 'Add Contact / Alias'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {modalMode === 'merge'
                    ? 'All selected statement names will roll up into one contact across every tab.'
                    : 'Group alternate spellings or account names under one person.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                aria-label="Close dialog"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Display Name
              </label>
              <input
                type="text"
                required
                value={modalName}
                onChange={(e) => setModalName(e.target.value)}
                placeholder="e.g. Sarah Adeyemi"
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Relationship
                </label>
                <select
                  value={modalRel}
                  onChange={(e) =>
                    setModalRel(e.target.value as PersonRelationshipTag)
                  }
                  className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-2.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {RELATIONSHIP_OPTIONS.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Type
                </label>
                <select
                  value={modalEntityType}
                  onChange={(e) =>
                    setModalEntityType(
                      e.target.value as 'person' | 'merchant'
                    )
                  }
                  className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-2.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="person">Person</option>
                  <option value="merchant">Merchant / Business</option>
                </select>
              </div>
            </div>

            {modalMode === 'merge' ? (
              <div>
                <p className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                  Aliases Being Merged ({modalMergeAliases.length})
                </p>
                <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 dark:border-slate-700 dark:bg-slate-800/50">
                  {modalMergeAliases.map((alias) => (
                    <span
                      key={alias}
                      className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      {alias}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Alternate Bank Names / Aliases (comma or line separated)
                </label>
                <textarea
                  rows={3}
                  value={modalAliasesText}
                  onChange={(e) => setModalAliasesText(e.target.value)}
                  placeholder={'ADEYEMI SARAH\nS. Adeyemi\nSarah OPay'}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Notes (optional)
              </label>
              <input
                type="text"
                value={modalNotes}
                onChange={(e) => setModalNotes(e.target.value)}
                placeholder="e.g. Sister, landlord, freelance developer..."
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="h-9 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!modalName.trim()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-blue-700 px-4 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-45 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                {modalMode === 'merge' ? (
                  <>
                    <Merge className="h-3.5 w-3.5" />
                    Merge Contacts
                  </>
                ) : (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Save Contact
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
