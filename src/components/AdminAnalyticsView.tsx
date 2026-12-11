import React, { Component, useCallback, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  Activity,
  ArrowLeft,
  Cookie,
  Globe,
  Laptop,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Tablet,
  Trash2,
  Users,
} from 'lucide-react';
import { ADMIN_EMAIL, auth, googleProvider } from '../lib/firebase';
import {
  deleteAdminVisitorRecord,
  fetchAdminAnalytics,
  type AdminAnalyticsSnapshot,
} from '../lib/visitorTracker';
import { BitmojiAvatar } from './BitmojiCoach';

interface AdminAnalyticsViewProps {
  onExitAdmin: () => void;
}

class AdminErrorBoundary extends Component<
  { children: React.ReactNode; onReset: () => void },
  { errorMessage: string | null }
> {
  constructor(props: { children: React.ReactNode; onReset: () => void }) {
    super(props);
    this.state = { errorMessage: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { errorMessage: error.message || 'Unexpected admin view error.' };
  }

  render() {
    if (this.state.errorMessage) {
      return (
        <div className="mx-auto max-w-lg rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm dark:border-red-900/60 dark:bg-slate-900">
          <ShieldAlert className="mx-auto h-8 w-8 text-red-600 dark:text-red-400" />
          <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
            Admin Analytics Error
          </h2>
          <p className="mt-1 break-words text-xs text-slate-600 dark:text-slate-400">
            {this.state.errorMessage}
          </p>
          <button
            type="button"
            onClick={() => {
              this.setState({ errorMessage: null });
              this.props.onReset();
            }}
            className="mt-4 inline-flex h-9 items-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-medium text-white hover:bg-slate-800 dark:bg-blue-600"
          >
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function formatRelativeTime(ms: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

function formatHostLabel(host: string): string {
  if (!host) return 'Unknown';
  if (host.includes('ais-dev-')) return 'AI Studio Dev Preview';
  if (host.includes('ais-pre-')) return 'AI Studio Live Shared';
  if (host.includes('vercel.app')) return 'Vercel Deployment';
  if (host === 'localhost' || host === '127.0.0.1') return 'Localhost';
  return host;
}

const EVENT_LABELS: Record<string, string> = {
  session_start: 'Started session',
  page_view: 'Viewed tab',
  statement_audit: 'Audited statement / alerts',
  sample_loaded: 'Opened sample audit',
  analyst_ask: 'Asked AI analyst',
  wrapped_opened: 'Opened Money Wrapped',
  backup_exported: 'Exported workspace backup',
};

const AdminAnalyticsContent: React.FC<AdminAnalyticsViewProps> = ({
  onExitAdmin,
}) => {
  const [authUser, setAuthUser] = useState<User | null>(auth.currentUser);
  const [authReady, setAuthReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<AdminAnalyticsSnapshot | null>(null);
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);
  const [deletingVisitorId, setDeletingVisitorId] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const isAuthorizedAdmin =
    Boolean(authUser) &&
    authUser?.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase() &&
    Boolean(authUser?.emailVerified);

  const loadAnalytics = useCallback(async () => {
    if (!isAuthorizedAdmin) return;
    setIsLoadingData(true);
    setErrorMsg(null);
    try {
      const data = await fetchAdminAnalytics();
      setSnapshot(data);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Failed to load site visitor analytics.'
      );
    } finally {
      setIsLoadingData(false);
    }
  }, [isAuthorizedAdmin]);

  useEffect(() => {
    if (isAuthorizedAdmin) {
      void loadAnalytics();
    } else {
      setSnapshot(null);
    }
  }, [isAuthorizedAdmin, loadAnalytics]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setErrorMsg(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Google sign-in was cancelled or blocked.'
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setSnapshot(null);
  };

  const handleDeleteVisitor = async (visitorId: string) => {
    setDeletingVisitorId(visitorId);
    try {
      await deleteAdminVisitorRecord(visitorId);
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              visitors: prev.visitors.filter((v) => v.id !== visitorId),
            }
          : prev
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to delete visitor entry.'
      );
    } finally {
      setDeletingVisitorId(null);
    }
  };

  const summary = useMemo(() => {
    const visitors = snapshot?.visitors ?? [];
    const daily = snapshot?.dailyStats ?? [];
    const now = Date.now();
    const min30Ago = now - 30 * 60 * 1000;
    const hr24Ago = now - 24 * 60 * 60 * 1000;
    const days7Ago = now - 7 * 24 * 60 * 60 * 1000;

    const totalUniqueVisitors = visitors.length;
    const activeNow = visitors.filter((v) => v.lastSeenMs >= min30Ago).length;
    const activeLast24h = visitors.filter((v) => v.lastSeenMs >= hr24Ago).length;
    const activeLast7d = visitors.filter((v) => v.lastSeenMs >= days7Ago).length;
    const returningVisitors = visitors.filter((v) => v.visitCount > 1).length;
    const returningPct =
      totalUniqueVisitors > 0
        ? Math.round((returningVisitors / totalUniqueVisitors) * 100)
        : 0;

    const totalSessions = visitors.reduce((acc, v) => acc + v.visitCount, 0);
    const totalPageViews = visitors.reduce((acc, v) => acc + v.pageViews, 0);
    const totalAudits = visitors.reduce((acc, v) => acc + v.auditCount, 0);

    const deviceCounts = {
      mobile: visitors.filter((v) => v.deviceType === 'mobile').length,
      tablet: visitors.filter((v) => v.deviceType === 'tablet').length,
      desktop: visitors.filter((v) => v.deviceType === 'desktop').length,
    };

    const hostMap = new Map<string, number>();
    for (const v of visitors) {
      const label = formatHostLabel(v.hostOrigin);
      hostMap.set(label, (hostMap.get(label) ?? 0) + 1);
    }
    const origins = Array.from(hostMap.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count);

    const last14Days = daily.slice(-14);
    const maxDailyVal = Math.max(
      1,
      ...last14Days.map((d) => Math.max(d.sessions, d.uniqueNewVisitors))
    );

    const todayKey = new Date().toISOString().slice(0, 10);
    const todayStat = daily.find((d) => d.dayKey === todayKey);

    return {
      totalUniqueVisitors,
      activeNow,
      activeLast24h,
      activeLast7d,
      returningVisitors,
      returningPct,
      totalSessions,
      totalPageViews,
      totalAudits,
      deviceCounts,
      origins,
      last14Days,
      maxDailyVal,
      newToday: todayStat?.uniqueNewVisitors ?? 0,
      auditsToday: todayStat?.statementAudits ?? 0,
      queriesToday: todayStat?.analystQueries ?? 0,
    };
  }, [snapshot]);

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-slate-950">
        <div className="flex items-center gap-2.5 text-sm text-slate-600 dark:text-slate-300">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
          <span>Verifying administrator session...</span>
        </div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10 dark:bg-slate-950">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <BitmojiAvatar mood="detective" size="md" alt="Admin security check" />
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400">
                <Lock className="h-3.5 w-3.5" />
                <span>Hidden Admin Portal</span>
              </div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Meridian Site Visitor Analytics
              </h1>
            </div>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            This tracking dashboard is hidden from public visitors on both the live site and Vercel. Sign in with the authorized administrator Google account (
            <span className="font-mono text-slate-800 dark:text-slate-200">
              {ADMIN_EMAIL}
            </span>
            ) to view cookie-tracked visitor counts and device origins.
          </p>

          {errorMsg && (
            <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              disabled={isSigningIn}
              onClick={() => void handleSignIn()}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {isSigningIn ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Lock className="h-4 w-4" />
              )}
              <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
            </button>
            <button
              type="button"
              onClick={onExitAdmin}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Return to Meridian Audit</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthorizedAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10 dark:bg-slate-950">
        <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 shadow-sm dark:border-red-900/60 dark:bg-slate-900">
          <div className="flex items-center gap-2.5 text-red-700 dark:text-red-400">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <h1 className="text-base font-bold">Access Restricted</h1>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Signed in as{' '}
            <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
              {authUser.email}
            </span>
            . Only the verified site administrator can access cookie analytics.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-blue-600"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Switch Account</span>
            </button>
            <button
              type="button"
              onClick={onExitAdmin}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Return to App</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 px-3 py-5 text-slate-900 sm:px-6 lg:px-8 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto flex max-w-[1240px] flex-col gap-6">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:px-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-blue-600">
              <Cookie className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-bold text-slate-900 sm:text-lg dark:text-slate-100">
                  Admin Visitor Analytics
                </h1>
                <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                  Admin-Only · Hidden from Users
                </span>
              </div>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                Signed in as {authUser.email} · Admin portal visits are excluded from user counts
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAnalytics()}
              disabled={isLoadingData}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoadingData ? 'animate-spin' : ''}`}
              />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={onExitAdmin}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>App View</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        {errorMsg && (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {/* KPI Cards */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Unique Cookie Visitors</span>
              <Users className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {summary.totalUniqueVisitors.toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
              +{summary.newToday} new today · {summary.returningPct}% returning
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Active Visitors</span>
              <Activity className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {summary.activeLast24h.toLocaleString()}
              <span className="ml-1.5 text-xs font-normal text-slate-500 dark:text-slate-400">
                last 24h
              </span>
            </p>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {summary.activeNow} active in last 30m · {summary.activeLast7d} in 7d
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Total Sessions &amp; Views</span>
              <Globe className="h-4 w-4 text-slate-600 dark:text-slate-400" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {summary.totalSessions.toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {summary.totalPageViews.toLocaleString()} tab views recorded
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Statements &amp; AI Audits</span>
              <Cookie className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {summary.totalAudits.toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {summary.auditsToday} audits · {summary.queriesToday} AI questions today
            </p>
          </div>
        </section>

        {/* 14-Day Traffic Chart + Device & Host Breakdown */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Daily Sessions &amp; New Visitors (Last 14 Days)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Aggregated across live app and Vercel deployments
                </p>
              </div>
              {hoveredDayIdx !== null && summary.last14Days[hoveredDayIdx] && (
                <span className="font-mono text-xs text-slate-700 dark:text-slate-300">
                  {summary.last14Days[hoveredDayIdx].dayKey}:{' '}
                  {summary.last14Days[hoveredDayIdx].sessions} sessions ·{' '}
                  {summary.last14Days[hoveredDayIdx].uniqueNewVisitors} new
                </span>
              )}
            </div>

            {summary.last14Days.length === 0 ? (
              <div className="mt-6 rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                No daily traffic recorded yet. As visitors open the app on the live URL or Vercel, daily counts will appear here.
              </div>
            ) : (
              <div className="mt-5 flex h-48 items-end gap-2 overflow-x-auto pb-1">
                {summary.last14Days.map((day, idx) => {
                  const sessionH = Math.max(
                    8,
                    Math.round((day.sessions / summary.maxDailyVal) * 140)
                  );
                  const newH = Math.max(
                    day.uniqueNewVisitors > 0 ? 6 : 0,
                    Math.round((day.uniqueNewVisitors / summary.maxDailyVal) * 140)
                  );
                  return (
                    <button
                      key={day.dayKey}
                      type="button"
                      onMouseEnter={() => setHoveredDayIdx(idx)}
                      onFocus={() => setHoveredDayIdx(idx)}
                      onMouseLeave={() => setHoveredDayIdx(null)}
                      className="flex min-w-[36px] flex-1 flex-col items-center gap-1.5 text-center focus:outline-none"
                    >
                      <div className="flex h-[145px] w-full items-end justify-center gap-1">
                        <div
                          style={{ height: `${sessionH}px` }}
                          className="w-3 rounded-t bg-slate-900 transition-all dark:bg-blue-500"
                          title={`${day.dayKey}: ${day.sessions} sessions`}
                        />
                        {newH > 0 && (
                          <div
                            style={{ height: `${newH}px` }}
                            className="w-2.5 rounded-t bg-emerald-500 transition-all"
                            title={`${day.dayKey}: ${day.uniqueNewVisitors} new visitors`}
                          />
                        )}
                      </div>
                      <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        {day.dayKey.slice(5)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex min-w-0 flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Devices &amp; Deployment Origins
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Where people are opening Meridian Audit
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <Smartphone className="h-3.5 w-3.5" />
                  <span>Mobile</span>
                </div>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums">
                  {summary.deviceCounts.mobile}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <Tablet className="h-3.5 w-3.5" />
                  <span>Tablet</span>
                </div>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums">
                  {summary.deviceCounts.tablet}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <Laptop className="h-3.5 w-3.5" />
                  <span>Desktop</span>
                </div>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums">
                  {summary.deviceCounts.desktop}
                </p>
              </div>
            </div>

            <div className="mt-1 flex flex-col gap-2">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Hosts / Deployments
              </p>
              {summary.origins.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No host origins logged yet.
                </p>
              ) : (
                summary.origins.map((origin) => {
                  const pct =
                    summary.totalUniqueVisitors > 0
                      ? Math.round(
                          (origin.count / summary.totalUniqueVisitors) * 100
                        )
                      : 0;
                  return (
                    <div key={origin.label} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {origin.label}
                        </span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {origin.count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          style={{ width: `${Math.max(4, pct)}%` }}
                          className="h-full rounded-full bg-blue-600"
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>

        {/* Cookie Visitors Directory + Recent Events */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Cookie-Tracked Visitors
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Pseudonymous browser cookie IDs (no personal names or bank contents stored)
                </p>
              </div>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                Showing {snapshot?.visitors.length ?? 0}
              </span>
            </div>

            {!snapshot || snapshot.visitors.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                No cookie visitors logged yet.
              </p>
            ) : (
              <>
                <div className="mt-4 hidden overflow-x-auto md:block">
                  <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <th className="py-2.5 pr-3 font-medium">Cookie Visitor</th>
                        <th className="py-2.5 pr-3 font-medium">Device &amp; Browser</th>
                        <th className="py-2.5 pr-3 font-medium">Origin</th>
                        <th className="py-2.5 pr-3 text-right font-medium">Visits</th>
                        <th className="py-2.5 pr-3 text-right font-medium">Views</th>
                        <th className="py-2.5 pr-3 text-right font-medium">Audits</th>
                        <th className="py-2.5 pr-3 text-right font-medium">Last Active</th>
                        <th className="py-2.5 text-right font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {snapshot.visitors.slice(0, 50).map((v) => (
                        <tr key={v.id}>
                          <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-800 dark:text-slate-200">
                            {v.visitorId.slice(0, 14)}…
                          </td>
                          <td className="py-2.5 pr-3 capitalize text-slate-600 dark:text-slate-400">
                            {v.deviceType} · {v.browserFamily}
                          </td>
                          <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-400">
                            {formatHostLabel(v.hostOrigin)}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                            {v.visitCount}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                            {v.pageViews}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                            {v.auditCount}
                          </td>
                          <td className="py-2.5 pr-3 text-right text-slate-500 dark:text-slate-400">
                            {formatRelativeTime(v.lastSeenMs)}
                          </td>
                          <td className="py-2.5 text-right">
                            <button
                              type="button"
                              disabled={deletingVisitorId === v.id}
                              onClick={() => void handleDeleteVisitor(v.id)}
                              title="Remove visitor record"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile card list */}
                <div className="mt-4 flex flex-col gap-2.5 md:hidden">
                  {snapshot.visitors.slice(0, 30).map((v) => (
                    <div
                      key={v.id}
                      className="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-medium text-slate-900 dark:text-slate-100">
                          {v.visitorId.slice(0, 14)}…
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {formatRelativeTime(v.lastSeenMs)}
                        </span>
                      </div>
                      <p className="mt-1 capitalize text-slate-600 dark:text-slate-400">
                        {v.deviceType} · {v.browserFamily} · {formatHostLabel(v.hostOrigin)}
                      </p>
                      <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-slate-700 dark:text-slate-300">
                        <span>
                          {v.visitCount} visits · {v.pageViews} views · {v.auditCount} audits
                        </span>
                        <button
                          type="button"
                          disabled={deletingVisitorId === v.id}
                          onClick={() => void handleDeleteVisitor(v.id)}
                          aria-label="Remove visitor record"
                          className="rounded-lg p-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recent Activity Stream
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Latest anonymous usage milestones
            </p>
            <div className="mt-4 flex flex-col divide-y divide-slate-100 dark:divide-slate-800">
              {!snapshot || snapshot.recentEvents.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No recent usage events logged yet.
                </p>
              ) : (
                snapshot.recentEvents.slice(0, 20).map((ev) => (
                  <div key={ev.id} className="py-2.5 first:pt-0 last:pb-0 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {EVENT_LABELS[ev.eventType] ?? ev.eventType}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {formatRelativeTime(ev.createdAtMs)}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-mono">{ev.visitorId.slice(0, 10)}…</span> ·{' '}
                      <span className="capitalize">{ev.deviceType}</span> ·{' '}
                      {formatHostLabel(ev.hostOrigin)}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};

export const AdminAnalyticsView: React.FC<AdminAnalyticsViewProps> = ({
  onExitAdmin,
}) => {
  const [retryKey, setRetryKey] = useState(0);
  return (
    <AdminErrorBoundary onReset={() => setRetryKey((k) => k + 1)}>
      <AdminAnalyticsContent key={retryKey} onExitAdmin={onExitAdmin} />
    </AdminErrorBoundary>
  );
};
