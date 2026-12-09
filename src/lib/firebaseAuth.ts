import { getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  inMemoryPersistence,
  signInWithPopup,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  onAuthStateChanged,
  type Auth,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const SCOPES = ['https://www.googleapis.com/auth/gmail.readonly'];

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);

let auth: Auth;
try {
  // Using inMemoryPersistence avoids IndexedDB/storage-partitioning async delays
  // inside embedded iframes, keeping popup opening synchronous with user click.
  auth = initializeAuth(app, {
    persistence: inMemoryPersistence,
    popupRedirectResolver: browserPopupRedirectResolver,
  });
} catch {
  auth = getAuth(app);
}

function createGoogleProvider(forceConsent = false): GoogleAuthProvider {
  const p = new GoogleAuthProvider();
  for (const scope of SCOPES) {
    p.addScope(scope);
  }
  p.setCustomParameters({
    prompt: forceConsent ? 'consent select_account' : 'select_account',
    include_granted_scopes: 'true',
  });
  return p;
}

const provider = createGoogleProvider(false);

export interface AuthUserInfo {
  email: string;
  displayName?: string | null;
  photoURL?: string | null;
}

export class PopupBlockedError extends Error {
  readonly code = 'POPUP_BLOCKED';
  constructor(message: string) {
    super(message);
    this.name = 'PopupBlockedError';
  }
}

interface GisTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (resp: GisTokenResponse) => void;
            error_callback?: (err: { type?: string; message?: string }) => void;
          }) => GisTokenClient;
          revoke?: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedGisUser: AuthUserInfo | null = null;

function toUserInfo(user: User): AuthUserInfo {
  return {
    email: user.email || 'Connected Google Account',
    displayName: user.displayName,
    photoURL: user.photoURL,
  };
}

export const isGisAvailable = (): boolean => {
  return Boolean(
    typeof window !== 'undefined' &&
      window.google?.accounts?.oauth2?.initTokenClient &&
      (firebaseConfig as { oAuthClientId?: string }).oAuthClientId
  );
};

export const initAuth = (
  onAuthSuccess?: (user: AuthUserInfo, token: string) => void,
  onAuthFailure?: (user: AuthUserInfo | null) => void
) => {
  void auth.authStateReady();

  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(toUserInfo(user), cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.(toUserInfo(user));
      }
    } else if (cachedGisUser && cachedAccessToken) {
      onAuthSuccess?.(cachedGisUser, cachedAccessToken);
    } else {
      cachedAccessToken = null;
      cachedGisUser = null;
      onAuthFailure?.(null);
    }
  });
};

export const googleSignIn = async (
  forceConsent = false
): Promise<{
  user: AuthUserInfo;
  accessToken: string;
}> => {
  try {
    isSigningIn = true;
    const activeProvider = forceConsent ? createGoogleProvider(true) : provider;
    const result = await signInWithPopup(
      auth,
      activeProvider,
      browserPopupRedirectResolver
    );
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Google signed you in, but Gmail read access was not returned. Click Sign in with Google again and check the Gmail access box.'
      );
    }
    cachedAccessToken = credential.accessToken;
    const userInfo = toUserInfo(result.user);
    return { user: userInfo, accessToken: cachedAccessToken };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    const msg = err instanceof Error ? err.message : String(err);

    if (
      code === 'auth/popup-blocked' ||
      msg.includes('auth/popup-blocked') ||
      code === 'auth/cancelled-popup-request'
    ) {
      throw new PopupBlockedError(
        'Your browser blocked the Google sign-in popup. Allow popups in your address bar and retry, try Direct Google Sign-In, or paste/upload bank alert emails below.'
      );
    }
    if (code === 'auth/unauthorized-domain') {
      throw new PopupBlockedError(
        'This preview domain is blocked for Firebase popups. Try Direct Google Sign-In or paste/upload bank alert emails below.'
      );
    }
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('Google sign-in window was closed before completing.');
    }
    throw err;
  } finally {
    isSigningIn = false;
  }
};

export const directGoogleSignIn = (): Promise<{
  user: AuthUserInfo;
  accessToken: string;
}> => {
  return new Promise((resolve, reject) => {
    const oauth2 = window.google?.accounts?.oauth2;
    const clientId = (firebaseConfig as { oAuthClientId?: string }).oAuthClientId;

    if (!oauth2 || !clientId) {
      reject(
        new Error(
          'Direct Google Sign-In script is still loading or blocked by an ad-blocker. Allow popups for Google Sign-In or paste bank emails below.'
        )
      );
      return;
    }

    isSigningIn = true;
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPES.join(' '),
      callback: async (resp: GisTokenResponse) => {
        try {
          if (resp.error || !resp.access_token) {
            const rawErr = resp.error_description || resp.error || '';
            if (rawErr.includes('access_denied')) {
              reject(
                new Error(
                  'Gmail permission was declined on the Google consent screen.'
                )
              );
              return;
            }
            reject(
              new Error(
                rawErr || 'Google sign-in did not return an access token.'
              )
            );
            return;
          }

          cachedAccessToken = resp.access_token;

          let email = 'Connected Gmail Account';
          try {
            const profileRes = await fetch(
              'https://gmail.googleapis.com/gmail/v1/users/me/profile',
              {
                headers: { Authorization: `Bearer ${resp.access_token}` },
              }
            );
            if (profileRes.ok) {
              const profileData = (await profileRes.json()) as {
                emailAddress?: string;
              };
              if (profileData.emailAddress) {
                email = profileData.emailAddress;
              }
            }
          } catch {
            // Non-blocking profile lookup
          }

          const userInfo: AuthUserInfo = { email };
          cachedGisUser = userInfo;
          resolve({ user: userInfo, accessToken: resp.access_token });
        } finally {
          isSigningIn = false;
        }
      },
      error_callback: (err) => {
        isSigningIn = false;
        if (err?.type === 'popup_failed_to_open') {
          reject(
            new PopupBlockedError(
              'Your browser is blocking all sign-in popups on this site. Enable popups in your browser address bar, or paste/upload a bank email below.'
            )
          );
          return;
        }
        if (err?.type === 'popup_closed') {
          reject(
            new Error('Google sign-in window was closed before completing.')
          );
          return;
        }
        reject(new Error(err?.message || 'Google sign-in failed.'));
      },
    });

    client.requestAccessToken({ prompt: 'select_account' });
  });
};

export const getAccessToken = (): string | null => cachedAccessToken;

export const clearAccessToken = (): void => {
  cachedAccessToken = null;
  cachedGisUser = null;
};

export const logout = async (): Promise<void> => {
  const token = cachedAccessToken;
  cachedAccessToken = null;
  cachedGisUser = null;
  if (token && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(token);
    } catch {
      // Ignore revoke failures
    }
  }
  await auth.signOut();
};
