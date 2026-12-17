import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { ChatMessage, Conversation, KeyProfile, SamplingParams } from '../types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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

export function subscribeToAuth(callback: (user: User | null) => void) {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogleAccount(): Promise<User | null> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      code === 'auth/unauthorized-domain'
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

export async function signOutAccount(): Promise<void> {
  await signOut(auth);
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `id_${Date.now()}`;
}

export interface CloudUserPrefs {
  autoFailover?: boolean;
  activeProfileId?: string;
  theme?: 'dark' | 'light';
}

export async function ensureUserProfile(
  user: User,
  defaults: { theme: 'dark' | 'light'; autoFailover: boolean; activeProfileId?: string | null }
): Promise<CloudUserPrefs> {
  const uid = sanitizeId(user.uid);
  const path = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        uid,
        email: (user.email || 'unknown@example.com').slice(0, 320),
        displayName: (user.displayName || user.email?.split('@')[0] || 'User').slice(0, 120),
        autoFailover: defaults.autoFailover,
        theme: defaults.theme,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (user.photoURL) {
        payload.photoURL = user.photoURL.slice(0, 500);
      }
      if (defaults.activeProfileId) {
        payload.activeProfileId = sanitizeId(defaults.activeProfileId);
      }
      await setDoc(userRef, payload);
      return {
        autoFailover: defaults.autoFailover,
        activeProfileId: defaults.activeProfileId || undefined,
        theme: defaults.theme,
      };
    }
    const data = snap.data();
    return {
      autoFailover: typeof data.autoFailover === 'boolean' ? data.autoFailover : defaults.autoFailover,
      activeProfileId: typeof data.activeProfileId === 'string' ? data.activeProfileId : undefined,
      theme: data.theme === 'light' ? 'light' : 'dark',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateUserPrefsInCloud(
  uid: string,
  prefs: {
    displayName?: string;
    photoURL?: string;
    autoFailover: boolean;
    activeProfileId?: string | null;
    theme: 'dark' | 'light';
  }
): Promise<void> {
  const cleanUid = sanitizeId(uid);
  const path = `users/${cleanUid}`;
  try {
    const payload: Record<string, unknown> = {
      autoFailover: prefs.autoFailover,
      theme: prefs.theme,
      updatedAt: serverTimestamp(),
    };
    if (prefs.displayName) payload.displayName = prefs.displayName.slice(0, 120);
    if (prefs.photoURL) payload.photoURL = prefs.photoURL.slice(0, 500);
    if (prefs.activeProfileId) payload.activeProfileId = sanitizeId(prefs.activeProfileId);
    await updateDoc(doc(db, 'users', cleanUid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchCloudKeyProfiles(uid: string): Promise<KeyProfile[]> {
  const cleanUid = sanitizeId(uid);
  const path = `users/${cleanUid}/keyProfiles`;
  try {
    const q = query(
      collection(db, path),
      where('uid', '==', cleanUid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        label: String(data.label || ''),
        provider: data.provider,
        apiKey: String(data.apiKey || ''),
        baseUrl: String(data.baseUrl || ''),
        model: String(data.model || ''),
        rememberInBrowser: Boolean(data.rememberInBrowser ?? true),
        updatedAt: Date.now(),
      } as KeyProfile;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveKeyProfileToCloud(uid: string, profile: KeyProfile): Promise<void> {
  const cleanUid = sanitizeId(uid);
  const cleanId = sanitizeId(profile.id);
  const path = `users/${cleanUid}/keyProfiles/${cleanId}`;
  const docRef = doc(db, `users/${cleanUid}/keyProfiles`, cleanId);

  try {
    const existingSnap = await getDoc(docRef);
    const baseData = {
      id: cleanId,
      uid: cleanUid,
      label: (profile.label || `${profile.provider} key`).slice(0, 120),
      provider: profile.provider,
      apiKey: (profile.apiKey || '').slice(0, 512),
      baseUrl: (profile.baseUrl || '').slice(0, 512),
      model: (profile.model || 'default').slice(0, 200),
      rememberInBrowser: Boolean(profile.rememberInBrowser),
      updatedAt: serverTimestamp(),
    };
    if (existingSnap.exists()) {
      await updateDoc(docRef, baseData);
    } else {
      await setDoc(docRef, { ...baseData, createdAt: serverTimestamp() });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteKeyProfileFromCloud(uid: string, profileId: string): Promise<void> {
  const cleanUid = sanitizeId(uid);
  const cleanId = sanitizeId(profileId);
  const path = `users/${cleanUid}/keyProfiles/${cleanId}`;
  try {
    await deleteDoc(doc(db, `users/${cleanUid}/keyProfiles`, cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCloudConversations(uid: string): Promise<Conversation[]> {
  const cleanUid = sanitizeId(uid);
  const path = `users/${cleanUid}/conversations`;
  try {
    const q = query(
      collection(db, path),
      where('uid', '==', cleanUid),
      orderBy('updatedAt', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    const conversations: Conversation[] = [];

    for (const d of snap.docs) {
      const data = d.data();
      const chatId = String(data.id || d.id);
      const msgsPath = `users/${cleanUid}/conversations/${chatId}/messages`;
      const msgQuery = query(
        collection(db, msgsPath),
        where('uid', '==', cleanUid),
        orderBy('clientCreatedAt', 'asc'),
        limit(200)
      );
      const msgSnap = await getDocs(msgQuery);
      const messages: ChatMessage[] = msgSnap.docs.map((md) => {
        const m = md.data();
        return {
          id: String(m.id || md.id),
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: String(m.content || ''),
          thinking: typeof m.thinking === 'string' ? m.thinking : undefined,
          model: typeof m.model === 'string' ? m.model : undefined,
          provider: m.provider,
          latencyMs: typeof m.latencyMs === 'number' ? m.latencyMs : undefined,
          error: typeof m.error === 'string' ? m.error : undefined,
          createdAt: typeof m.clientCreatedAt === 'number' ? m.clientCreatedAt : Date.now(),
        };
      });

      const params = (data.params || {}) as Partial<SamplingParams>;
      conversations.push({
        id: chatId,
        title: String(data.title || 'New Conversation'),
        systemPrompt: String(data.systemPrompt || ''),
        params: {
          temperature: typeof params.temperature === 'number' ? params.temperature : 0.85,
          topP: typeof params.topP === 'number' ? params.topP : 0.95,
          maxTokens: typeof params.maxTokens === 'number' ? params.maxTokens : 4096,
          frequencyPenalty: typeof params.frequencyPenalty === 'number' ? params.frequencyPenalty : 0,
          presencePenalty: typeof params.presencePenalty === 'number' ? params.presencePenalty : 0,
          stream: typeof params.stream === 'boolean' ? params.stream : true,
        },
        messages,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    }

    return conversations;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveConversationAndMessagesToCloud(
  uid: string,
  chat: Conversation
): Promise<void> {
  const cleanUid = sanitizeId(uid);
  const cleanChatId = sanitizeId(chat.id);
  const convPath = `users/${cleanUid}/conversations/${cleanChatId}`;
  const convRef = doc(db, `users/${cleanUid}/conversations`, cleanChatId);

  try {
    const existingConv = await getDoc(convRef);
    const convPayload = {
      id: cleanChatId,
      uid: cleanUid,
      title: (chat.title || 'New Conversation').slice(0, 200),
      systemPrompt: (chat.systemPrompt || '').slice(0, 12000),
      params: {
        temperature: chat.params.temperature,
        topP: chat.params.topP,
        maxTokens: chat.params.maxTokens,
        frequencyPenalty: chat.params.frequencyPenalty,
        presencePenalty: chat.params.presencePenalty,
        stream: chat.params.stream,
      },
      messageCount: Math.min(chat.messages.length, 5000),
      updatedAt: serverTimestamp(),
    };

    if (existingConv.exists()) {
      await updateDoc(convRef, convPayload);
    } else {
      await setDoc(convRef, { ...convPayload, createdAt: serverTimestamp() });
    }

    // Save latest messages (without base64 image payloads to honor 1MB doc constraints)
    const batch = writeBatch(db);
    let ops = 0;
    for (const msg of chat.messages.slice(-50)) {
      const cleanMsgId = sanitizeId(msg.id);
      const msgRef = doc(db, `users/${cleanUid}/conversations/${cleanChatId}/messages`, cleanMsgId);
      const existingMsg = await getDoc(msgRef);
      const msgPayload: Record<string, unknown> = {
        id: cleanMsgId,
        uid: cleanUid,
        conversationId: cleanChatId,
        role: msg.role,
        content: (msg.content || '').slice(0, 100000),
        clientCreatedAt: msg.createdAt || Date.now(),
        updatedAt: serverTimestamp(),
      };
      if (msg.thinking) msgPayload.thinking = msg.thinking.slice(0, 50000);
      if (msg.model) msgPayload.model = msg.model.slice(0, 200);
      if (msg.provider) msgPayload.provider = String(msg.provider).slice(0, 32);
      if (typeof msg.latencyMs === 'number') msgPayload.latencyMs = msg.latencyMs;
      if (msg.error) msgPayload.error = msg.error.slice(0, 2000);

      if (existingMsg.exists()) {
        batch.update(msgRef, msgPayload);
      } else {
        batch.set(msgRef, { ...msgPayload, createdAt: serverTimestamp() });
      }
      ops += 1;
    }
    if (ops > 0) {
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, convPath);
  }
}

export async function deleteConversationFromCloud(uid: string, chatId: string): Promise<void> {
  const cleanUid = sanitizeId(uid);
  const cleanChatId = sanitizeId(chatId);
  const convPath = `users/${cleanUid}/conversations/${cleanChatId}`;
  try {
    const msgSnap = await getDocs(
      query(
        collection(db, `${convPath}/messages`),
        where('uid', '==', cleanUid),
        limit(200)
      )
    );
    const batch = writeBatch(db);
    msgSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, `users/${cleanUid}/conversations`, cleanChatId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, convPath);
  }
}
