import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export const SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/spreadsheets',
];

export const googleAuthProvider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  if (scope !== 'openid' && scope !== 'email' && scope !== 'profile') {
    googleAuthProvider.addScope(scope);
  }
}
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

// In-memory cache only (never localStorage or sessionStorage)
let cachedGoogleAccessToken: string | null = null;
let isSigningIn = false;

export function initAuth(
  onUserChanged: (user: User | null) => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (!user && !isSigningIn) {
      cachedGoogleAccessToken = null;
    }
    onUserChanged(user);
  });
}

function mapFirebaseAuthError(err: any): string {
  const code = err?.code || '';
  if (code === 'auth/popup-closed-by-user') {
    return 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية. يرجى المحاولة مرة أخرى والسماح بالنوافذ المنبثقة.';
  }
  if (code === 'auth/popup-blocked') {
    return 'قام المتصفح بحظر نافذة تسجيل الدخول المنبثقة. يرجى السماح بالنوافذ المنبثقة لهذا الموقع أو فتح التطبيق في نافذة مستقلة.';
  }
  if (code === 'auth/cancelled-popup-request') {
    return 'تم إلغاء محاولة تسجيل الدخول السابقة. يرجى الضغط على الزر مرة أخرى.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'هذا النطاق غير مضاف في النطاقات المصرح بها في إعدادات Firebase Authentication.';
  }
  if (code === 'auth/network-request-failed') {
    return 'تعذر الاتصال بخدمة المصادقة. تحقق من اتصال الإنترنت وحاول مجددًا.';
  }
  return err?.message || 'تعذر تسجيل الدخول بحساب Google.';
}

export async function googleSignIn(): Promise<{
  user: User;
  idToken: string;
  googleAccessToken: string | null;
}> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, googleAuthProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    cachedGoogleAccessToken = credential?.accessToken ?? null;
    const idToken = await result.user.getIdToken();
    return {
      user: result.user,
      idToken,
      googleAccessToken: cachedGoogleAccessToken,
    };
  } catch (err: any) {
    throw new Error(mapFirebaseAuthError(err));
  } finally {
    isSigningIn = false;
  }
}

export function getGoogleAccessToken(): string | null {
  return cachedGoogleAccessToken;
}

export async function ensureGoogleAccessToken(
  forceRefresh = false
): Promise<string> {
  if (!forceRefresh && cachedGoogleAccessToken) {
    return cachedGoogleAccessToken;
  }
  isSigningIn = true;
  try {
    const result = auth.currentUser
      ? await reauthenticateWithPopup(auth.currentUser, googleAuthProvider)
      : await signInWithPopup(auth, googleAuthProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const token = credential?.accessToken ?? null;
    if (!token) {
      throw new Error(
        'لم يتم منح صلاحية الوصول إلى Google Sheets. يرجى الموافقة على صلاحية الجداول في نافذة Google.'
      );
    }
    cachedGoogleAccessToken = token;
    return token;
  } catch (err: any) {
    if (err?.code === 'auth/user-mismatch') {
      throw new Error(
        'الحساب المختار في النافذة لا يطابق حسابك الحالي المسجل في التطبيق. يرجى اختيار نفس حساب Google.'
      );
    }
    if (err?.code?.startsWith?.('auth/')) {
      throw new Error(mapFirebaseAuthError(err));
    }
    throw new Error(err?.message || 'تعذر تجديد صلاحية الوصول إلى Google Sheets.');
  } finally {
    isSigningIn = false;
  }
}

export async function getFreshIdToken(forceRefresh = false): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  return user.getIdToken(forceRefresh);
}

export async function logout(): Promise<void> {
  cachedGoogleAccessToken = null;
  await auth.signOut();
}
