import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  inMemoryPersistence,
  initializeAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const AUTHORIZED_SUPER_ADMIN_EMAIL = 'nahidurislam001@gmail.com';

const GOOGLE_AUTH_SCOPES = [
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
];

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let warmupStarted = false;

function getFirebaseAuth(): Auth {
  if (!appInstance) {
    appInstance = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  }
  if (!authInstance) {
    try {
      authInstance = initializeAuth(appInstance, {
        persistence: [browserLocalPersistence, browserSessionPersistence, inMemoryPersistence],
        popupRedirectResolver: browserPopupRedirectResolver,
      });
    } catch {
      authInstance = getAuth(appInstance);
    }
  }
  return authInstance;
}

const googleProvider = new GoogleAuthProvider();
for (const scope of GOOGLE_AUTH_SCOPES) {
  googleProvider.addScope(scope);
}
googleProvider.setCustomParameters({ prompt: 'select_account' });

// In-memory cache only for the Google OAuth access token (never stored in localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;
let activePopupPromise: Promise<GoogleAuthSession> | null = null;
let activeSignOutPromise: Promise<void> | null = null;

export interface GoogleAuthSession {
  user: User;
  idToken: string;
  accessToken: string | null;
}

function warmupFirebasePopupResolver(auth: Auth): void {
  if (warmupStarted) return;
  warmupStarted = true;
  void auth.authStateReady().catch(() => undefined);
  void getRedirectResult(auth, browserPopupRedirectResolver).catch(() => null);
}

function formatGoogleAuthError(err: unknown): Error {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
  const message = err instanceof Error ? err.message : String(err || 'Google Sign-In failed.');

  if (code === 'auth/popup-closed-by-user') {
    return new Error('Google Sign-In window was closed before finishing. Please try again.');
  }
  if (code === 'auth/popup-blocked') {
    return new Error('Popup was blocked by your browser. Please allow popups for this site and try again.');
  }
  if (code === 'auth/cancelled-popup-request') {
    return new Error('Previous sign-in request was cancelled. Please click Sign in with Google once.');
  }
  if (
    code === 'auth/web-storage-unsupported' ||
    message.includes('Pending promise was never set')
  ) {
    return new Error(
      'Browser storage inside the embedded preview blocked the sign-in popup. Please enable third-party cookies/storage or open the app in a new tab and try again.'
    );
  }
  return err instanceof Error ? err : new Error(message);
}

export function initGoogleAuth(
  onUserPresent: (session: GoogleAuthSession) => void,
  onUserAbsent?: () => void
): () => void {
  const auth = getFirebaseAuth();
  warmupFirebasePopupResolver(auth);

  return onAuthStateChanged(auth, async (user: User | null) => {
    if (!user) {
      cachedAccessToken = null;
      if (onUserAbsent) onUserAbsent();
      return;
    }

    if (isSigningIn) {
      return;
    }

    try {
      const idToken = await user.getIdToken();
      onUserPresent({
        user,
        idToken,
        accessToken: cachedAccessToken,
      });
    } catch {
      cachedAccessToken = null;
      if (onUserAbsent) onUserAbsent();
    }
  });
}

export function signInWithGooglePopup(): Promise<GoogleAuthSession> {
  if (activePopupPromise) {
    return activePopupPromise;
  }

  const auth = getFirebaseAuth();
  isSigningIn = true;

  const runPopup = async (): Promise<GoogleAuthSession> => {
    try {
      if (activeSignOutPromise) {
        await activeSignOutPromise.catch(() => undefined);
      }
      const result = await signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const accessToken = credential?.accessToken ?? null;
      cachedAccessToken = accessToken;
      const idToken = await result.user.getIdToken();
      return {
        user: result.user,
        idToken,
        accessToken,
      };
    } catch (err: unknown) {
      throw formatGoogleAuthError(err);
    } finally {
      isSigningIn = false;
      activePopupPromise = null;
    }
  };

  activePopupPromise = runPopup();
  return activePopupPromise;
}

export function getCachedGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export async function signOutGoogle(): Promise<void> {
  cachedAccessToken = null;
  if (activeSignOutPromise) {
    return activeSignOutPromise;
  }

  const runSignOut = async () => {
    try {
      if (activePopupPromise) {
        await activePopupPromise.catch(() => undefined);
      }
      const auth = getFirebaseAuth();
      if (auth.currentUser) {
        await signOut(auth);
      }
    } catch {
      // Ignore signOut errors if auth was not initialized
    } finally {
      activeSignOutPromise = null;
    }
  };

  activeSignOutPromise = runSignOut();
  return activeSignOutPromise;
}
