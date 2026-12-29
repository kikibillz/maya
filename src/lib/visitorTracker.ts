import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

export type DeviceClass = 'mobile' | 'tablet' | 'desktop';
export type TrackedEventType =
  | 'session_start'
  | 'page_view'
  | 'statement_audit'
  | 'sample_loaded'
  | 'analyst_ask'
  | 'wrapped_opened'
  | 'backup_exported';

export interface VisitorIdentity {
  visitorId: string;
  sessionId: string;
  isNewVisitor: boolean;
  isNewSession: boolean;
}

export interface AdminVisitorRecord {
  id: string;
  visitorId: string;
  firstSeenMs: number;
  lastSeenMs: number;
  visitCount: number;
  pageViews: number;
  auditCount: number;
  deviceType: DeviceClass;
  browserFamily: string;
  hostOrigin: string;
  lastPath: string;
}

export interface AdminDailyStatRecord {
  dayKey: string;
  uniqueNewVisitors: number;
  sessions: number;
  pageViews: number;
  statementAudits: number;
  analystQueries: number;
  updatedAtMs: number;
}

export interface AdminEventRecord {
  id: string;
  visitorId: string;
  eventType: TrackedEventType;
  tab: string;
  deviceType: DeviceClass;
  hostOrigin: string;
  createdAtMs: number;
}

export interface AdminAnalyticsSnapshot {
  visitors: AdminVisitorRecord[];
  dailyStats: AdminDailyStatRecord[];
  recentEvents: AdminEventRecord[];
  fetchedAtMs: number;
}

const COOKIE_VID_KEY = 'meridian_vid';
const COOKIE_SID_KEY = 'meridian_sid';
const LOCAL_VID_FALLBACK_KEY = 'meridian-analytics-vid';
const SESSION_INIT_MARKER_KEY = 'meridian-analytics-sid-tracked';

let cachedIdentityPromise: Promise<VisitorIdentity> | null = null;

function randomId(prefix: 'v' | 's' | 'ev'): string {
  const bytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

function readBrowserCookie(name: string): string | null {
  try {
    const parts = document.cookie ? document.cookie.split(';') : [];
    for (const part of parts) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      if (part.slice(0, idx).trim() === name) {
        return decodeURIComponent(part.slice(idx + 1).trim());
      }
    }
  } catch {
    // Ignore cookie read error
  }
  return null;
}

function writeBrowserCookie(name: string, value: string, maxAgeSeconds: number) {
  try {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSeconds}; SameSite=Lax${secure}`;
  } catch {
    // Ignore cookie write restriction
  }
}

function getFallbackBrowserIdentity(): VisitorIdentity {
  let vid = readBrowserCookie(COOKIE_VID_KEY);
  let isNewVisitor = false;
  if (!vid || !/^v_[a-zA-Z0-9_-]{8,56}$/.test(vid)) {
    try {
      const stored = localStorage.getItem(LOCAL_VID_FALLBACK_KEY);
      if (stored && /^v_[a-zA-Z0-9_-]{8,56}$/.test(stored)) {
        vid = stored;
      }
    } catch {
      // Ignore
    }
  }
  if (!vid || !/^v_[a-zA-Z0-9_-]{8,56}$/.test(vid)) {
    vid = randomId('v');
    isNewVisitor = true;
  }
  writeBrowserCookie(COOKIE_VID_KEY, vid, 31536000);
  try {
    localStorage.setItem(LOCAL_VID_FALLBACK_KEY, vid);
  } catch {
    // Ignore
  }

  let sid = readBrowserCookie(COOKIE_SID_KEY);
  let isNewSession = false;
  if (!sid || !/^s_[a-zA-Z0-9_-]{8,56}$/.test(sid)) {
    sid = randomId('s');
    isNewSession = true;
  }
  writeBrowserCookie(COOKIE_SID_KEY, sid, 1800);

  return {
    visitorId: vid,
    sessionId: sid,
    isNewVisitor,
    isNewSession,
  };
}

export async function getOrInitVisitorIdentity(): Promise<VisitorIdentity> {
  if (cachedIdentityPromise) return cachedIdentityPromise;

  cachedIdentityPromise = (async () => {
    try {
      const res = await fetch('/api/track/visitor-cookie', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'MeridianAudit',
        },
        body: '{}',
      });
      if (res.ok) {
        const data = (await res.json()) as Partial<VisitorIdentity>;
        if (
          typeof data.visitorId === 'string' &&
          /^v_[a-zA-Z0-9_-]{8,56}$/.test(data.visitorId) &&
          typeof data.sessionId === 'string'
        ) {
          try {
            localStorage.setItem(LOCAL_VID_FALLBACK_KEY, data.visitorId);
          } catch {
            // Ignore
          }
          return {
            visitorId: data.visitorId,
            sessionId: data.sessionId,
            isNewVisitor: Boolean(data.isNewVisitor),
            isNewSession: Boolean(data.isNewSession),
          };
        }
      }
    } catch {
      // Static deploy (e.g. Vercel without Express backend): fall back seamlessly to first-party cookies
    }
    return getFallbackBrowserIdentity();
  })();

  return cachedIdentityPromise;
}

function detectDeviceType(): DeviceClass {
  const w = typeof window !== 'undefined' ? window.innerWidth : 1280;
  if (w < 768) return 'mobile';
  if (w < 1024) return 'tablet';
  return 'desktop';
}

function detectBrowserFamily(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (ua.includes('Edg/')) return 'Edge';
  if (ua.includes('OPR/') || ua.includes('Opera')) return 'Opera';
  if (ua.includes('Firefox/')) return 'Firefox';
  if (ua.includes('Chrome/') || ua.includes('CriOS/')) return 'Chrome';
  if (ua.includes('Safari/')) return 'Safari';
  return 'Browser';
}

function detectHostOrigin(): string {
  try {
    const host = window.location.hostname || 'unknown';
    return host.slice(0, 120);
  } catch {
    return 'unknown';
  }
}

function getUtcDayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

const VISITOR_DOC_INIT_PREFIX = 'meridian_fs_vis_init:';
const DAILY_DOC_INIT_PREFIX = 'meridian_fs_day_init:';
let firestoreWriteQueue: Promise<void> = Promise.resolve();

function enqueueTrackingWrite<T>(task: () => Promise<T>): Promise<T> {
  const run = firestoreWriteQueue.then(task, task);
  firestoreWriteQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function readLocalFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeLocalFlag(key: string, present: boolean) {
  try {
    if (present) {
      localStorage.setItem(key, '1');
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage restriction
  }
}

function isRecoverableMissingOrDeniedError(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  return (
    code === 'not-found' ||
    code === 'permission-denied' ||
    code === 'already-exists' ||
    msg.includes('no document to update') ||
    msg.includes('not_found') ||
    msg.includes('insufficient permissions') ||
    msg.includes('already exists')
  );
}

async function upsertVisitorDoc(params: {
  visitorId: string;
  isNewSession: boolean;
  isPageView: boolean;
  isAudit: boolean;
  tab: string;
}): Promise<boolean> {
  const path = `site_visitors/${params.visitorId}`;
  const ref = doc(db, 'site_visitors', params.visitorId);
  const deviceType = detectDeviceType();
  const browserFamily = detectBrowserFamily();
  const hostOrigin = detectHostOrigin();
  const safeTab = (params.tab || 'overview').slice(0, 40);
  const markerKey = `${VISITOR_DOC_INIT_PREFIX}${params.visitorId}`;

  const tryCreate = async (): Promise<boolean> => {
    await setDoc(ref, {
      visitorId: params.visitorId,
      firstSeenAt: serverTimestamp(),
      lastSeenAt: serverTimestamp(),
      visitCount: 1,
      pageViews: 1,
      auditCount: 0,
      deviceType,
      browserFamily,
      hostOrigin,
      lastPath: safeTab,
    });
    writeLocalFlag(markerKey, true);
    if (params.isAudit) {
      await updateDoc(ref, {
        lastSeenAt: serverTimestamp(),
        auditCount: increment(1),
      }).catch(() => {});
    }
    return true;
  };

  const tryUpdate = async (): Promise<boolean> => {
    await updateDoc(ref, {
      lastSeenAt: serverTimestamp(),
      deviceType,
      browserFamily,
      hostOrigin,
      lastPath: safeTab,
      ...(params.isNewSession ? { visitCount: increment(1) } : {}),
      ...(params.isPageView ? { pageViews: increment(1) } : {}),
      ...(params.isAudit ? { auditCount: increment(1) } : {}),
    });
    writeLocalFlag(markerKey, true);
    return false;
  };

  const knownInitialized = readLocalFlag(markerKey);
  if (knownInitialized) {
    try {
      return await tryUpdate();
    } catch (err) {
      if (isRecoverableMissingOrDeniedError(err)) {
        writeLocalFlag(markerKey, false);
        try {
          return await tryCreate();
        } catch (createErr) {
          handleFirestoreError(createErr, OperationType.CREATE, path);
        }
      }
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  } else {
    try {
      return await tryCreate();
    } catch (createErr) {
      if (isRecoverableMissingOrDeniedError(createErr)) {
        try {
          return await tryUpdate();
        } catch (updateErr) {
          handleFirestoreError(updateErr, OperationType.UPDATE, path);
        }
      }
      handleFirestoreError(createErr, OperationType.CREATE, path);
    }
  }
}

async function upsertDailyStatsDoc(params: {
  isTrulyNewVisitor: boolean;
  isNewSession: boolean;
  isPageView: boolean;
  isStatementAudit: boolean;
  isAnalystAsk: boolean;
}) {
  const dayKey = getUtcDayKey();
  const path = `site_daily_stats/${dayKey}`;
  const ref = doc(db, 'site_daily_stats', dayKey);
  const markerKey = `${DAILY_DOC_INIT_PREFIX}${dayKey}`;

  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (params.isTrulyNewVisitor) updates.uniqueNewVisitors = increment(1);
  if (params.isNewSession) updates.sessions = increment(1);
  if (params.isPageView) updates.pageViews = increment(1);
  if (params.isStatementAudit) updates.statementAudits = increment(1);
  if (params.isAnalystAsk) updates.analystQueries = increment(1);

  const tryCreate = async () => {
    await setDoc(ref, {
      dayKey,
      uniqueNewVisitors: params.isTrulyNewVisitor ? 1 : 0,
      sessions: params.isNewSession ? 1 : 0,
      pageViews: params.isPageView ? 1 : 0,
      statementAudits: params.isStatementAudit ? 1 : 0,
      analystQueries: params.isAnalystAsk ? 1 : 0,
      updatedAt: serverTimestamp(),
    });
    writeLocalFlag(markerKey, true);
  };

  const tryUpdate = async () => {
    await updateDoc(ref, updates);
    writeLocalFlag(markerKey, true);
  };

  const knownInitialized = readLocalFlag(markerKey);
  if (knownInitialized) {
    try {
      await tryUpdate();
      return;
    } catch (err) {
      if (isRecoverableMissingOrDeniedError(err)) {
        writeLocalFlag(markerKey, false);
        try {
          await tryCreate();
          return;
        } catch (createErr) {
          handleFirestoreError(createErr, OperationType.CREATE, path);
        }
      }
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  } else {
    try {
      await tryCreate();
      return;
    } catch (createErr) {
      if (isRecoverableMissingOrDeniedError(createErr)) {
        try {
          await tryUpdate();
          return;
        } catch (updateErr) {
          handleFirestoreError(updateErr, OperationType.UPDATE, path);
        }
      }
      handleFirestoreError(createErr, OperationType.CREATE, path);
    }
  }
}

async function appendSiteEvent(params: {
  visitorId: string;
  eventType: TrackedEventType;
  tab: string;
}) {
  const eventId = `${randomId('ev')}_${Date.now().toString(36)}`;
  const path = `site_events/${eventId}`;
  try {
    await setDoc(doc(db, 'site_events', eventId), {
      visitorId: params.visitorId,
      eventType: params.eventType,
      tab: (params.tab || 'overview').slice(0, 40),
      deviceType: detectDeviceType(),
      hostOrigin: detectHostOrigin(),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function trackVisitorSessionStart(initialTab: string): Promise<void> {
  return enqueueTrackingWrite(async () => {
    const identity = await getOrInitVisitorIdentity();

    let alreadyTrackedThisTabSession = false;
    try {
      alreadyTrackedThisTabSession =
        sessionStorage.getItem(SESSION_INIT_MARKER_KEY) === identity.sessionId;
    } catch {
      alreadyTrackedThisTabSession = false;
    }

    const isNewSession = identity.isNewSession || !alreadyTrackedThisTabSession;
    if (!isNewSession) return;

    try {
      sessionStorage.setItem(SESSION_INIT_MARKER_KEY, identity.sessionId);
    } catch {
      // Ignore
    }

    try {
      const isTrulyNewVisitor = await upsertVisitorDoc({
        visitorId: identity.visitorId,
        isNewSession: true,
        isPageView: true,
        isAudit: false,
        tab: initialTab,
      });

      await Promise.all([
        upsertDailyStatsDoc({
          isTrulyNewVisitor,
          isNewSession: true,
          isPageView: true,
          isStatementAudit: false,
          isAnalystAsk: false,
        }),
        appendSiteEvent({
          visitorId: identity.visitorId,
          eventType: 'session_start',
          tab: initialTab,
        }),
      ]);
    } catch {
      // Silent fail if browser privacy/network blocks telemetry
    }
  });
}

export async function trackAppEvent(
  eventType: Exclude<TrackedEventType, 'session_start'>,
  tab: string
): Promise<void> {
  return enqueueTrackingWrite(async () => {
    const identity = await getOrInitVisitorIdentity();
    const isPageView = eventType === 'page_view';
    const isStatementAudit = eventType === 'statement_audit';
    const isAnalystAsk = eventType === 'analyst_ask';
    const isAudit = isStatementAudit || isAnalystAsk;

    try {
      const isTrulyNewVisitor = await upsertVisitorDoc({
        visitorId: identity.visitorId,
        isNewSession: false,
        isPageView,
        isAudit,
        tab,
      });

      await upsertDailyStatsDoc({
        isTrulyNewVisitor,
        isNewSession: false,
        isPageView,
        isStatementAudit,
        isAnalystAsk,
      });

      if (!isPageView) {
        await appendSiteEvent({
          visitorId: identity.visitorId,
          eventType,
          tab,
        });
      }
    } catch {
      // Silent fail if browser privacy/network blocks telemetry
    }
  });
}

function toEpochMs(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (
    value &&
    typeof value === 'object' &&
    'toMillis' in value &&
    typeof (value as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export async function fetchAdminAnalytics(): Promise<AdminAnalyticsSnapshot> {
  if (!auth.currentUser) {
    throw new Error('Administrator authentication is required.');
  }

  const visitorsPath = 'site_visitors';
  const dailyPath = 'site_daily_stats';
  const eventsPath = 'site_events';

  let visitors: AdminVisitorRecord[] = [];
  let dailyStats: AdminDailyStatRecord[] = [];
  let recentEvents: AdminEventRecord[] = [];

  try {
    const q = query(
      collection(db, visitorsPath),
      orderBy('lastSeenAt', 'desc'),
      limit(500)
    );
    const snap = await getDocs(q);
    visitors = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        visitorId: String(data.visitorId ?? d.id),
        firstSeenMs: toEpochMs(data.firstSeenAt),
        lastSeenMs: toEpochMs(data.lastSeenAt),
        visitCount: Number(data.visitCount ?? 1),
        pageViews: Number(data.pageViews ?? 1),
        auditCount: Number(data.auditCount ?? 0),
        deviceType:
          data.deviceType === 'mobile' || data.deviceType === 'tablet'
            ? data.deviceType
            : 'desktop',
        browserFamily: String(data.browserFamily ?? 'Browser'),
        hostOrigin: String(data.hostOrigin ?? 'unknown'),
        lastPath: String(data.lastPath ?? 'overview'),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, visitorsPath);
  }

  try {
    const q = query(
      collection(db, dailyPath),
      orderBy('dayKey', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    dailyStats = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          dayKey: String(data.dayKey ?? d.id),
          uniqueNewVisitors: Number(data.uniqueNewVisitors ?? 0),
          sessions: Number(data.sessions ?? 0),
          pageViews: Number(data.pageViews ?? 0),
          statementAudits: Number(data.statementAudits ?? 0),
          analystQueries: Number(data.analystQueries ?? 0),
          updatedAtMs: toEpochMs(data.updatedAt),
        };
      })
      .sort((a, b) => a.dayKey.localeCompare(b.dayKey));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, dailyPath);
  }

  try {
    const q = query(
      collection(db, eventsPath),
      orderBy('createdAt', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    recentEvents = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        visitorId: String(data.visitorId ?? ''),
        eventType: (data.eventType as TrackedEventType) ?? 'session_start',
        tab: String(data.tab ?? 'overview'),
        deviceType:
          data.deviceType === 'mobile' || data.deviceType === 'tablet'
            ? data.deviceType
            : 'desktop',
        hostOrigin: String(data.hostOrigin ?? 'unknown'),
        createdAtMs: toEpochMs(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, eventsPath);
  }

  return {
    visitors,
    dailyStats,
    recentEvents,
    fetchedAtMs: Date.now(),
  };
}

export async function deleteAdminVisitorRecord(visitorId: string): Promise<void> {
  const path = `site_visitors/${visitorId}`;
  try {
    await deleteDoc(doc(db, 'site_visitors', visitorId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
