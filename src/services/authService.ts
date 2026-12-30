import { GoogleAuthProvider, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, isFirebaseConfigured } from '../lib/firebase';
import type { UserProfile } from '../types/newspaper';
import { normalizeCpf } from '../utils/cpfAndSlug';

const LS_PROFILE_KEY = 'jornal_user_profile_v1';

export async function signInWithGoogle(): Promise<User | null> {
  if (!isFirebaseConfigured || !auth) {
    throw new Error('Firebase Auth não configurado neste ambiente.');
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  if (!isFirebaseConfigured || !auth) return;
  await signOut(auth);
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  if (!isFirebaseConfigured || !db) {
    try {
      const raw = localStorage.getItem(LS_PROFILE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as UserProfile;
      return parsed.uid === uid ? parsed : null;
    } catch {
      return null;
    }
  }

  const snap = await getDoc(doc(db, 'users', uid));
  if (!snap.exists()) return null;
  return snap.data() as UserProfile;
}

export async function saveUserProfileCpf(
  user: Pick<User, 'uid' | 'email' | 'displayName' | 'photoURL'>,
  rawCpf: string
): Promise<UserProfile> {
  const cpf = normalizeCpf(rawCpf);
  const profile: UserProfile = {
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || 'Anunciante',
    photoURL: user.photoURL || undefined,
    cpf,
    createdAt: new Date().toISOString(),
  };

  if (!isFirebaseConfigured || !db) {
    localStorage.setItem(LS_PROFILE_KEY, JSON.stringify(profile));
    return profile;
  }

  const cleanProfile = Object.fromEntries(
    Object.entries(profile).filter(([, v]) => v !== undefined)
  ) as UserProfile;

  const cpfRef = doc(db, 'cpf_registry', cpf);
  const cpfSnap = await getDoc(cpfRef);
  if (cpfSnap.exists() && cpfSnap.data()?.uid !== user.uid) {
    throw new Error(
      'Este CPF já está cadastrado em outra conta Google. Use a conta original ou entre em contato com o suporte.'
    );
  }

  if (!cpfSnap.exists()) {
    await setDoc(cpfRef, {
      uid: user.uid,
      createdAt: cleanProfile.createdAt,
    });
  }

  await setDoc(doc(db, 'users', user.uid), cleanProfile, { merge: true });
  return cleanProfile;
}

export async function getAllUsers(): Promise<UserProfile[]> {
  if (!isFirebaseConfigured || !db) {
    try {
      const raw = localStorage.getItem(LS_PROFILE_KEY);
      return raw ? [JSON.parse(raw) as UserProfile] : [];
    } catch {
      return [];
    }
  }

  const q = query(collection(db, 'users'), orderBy('createdAt', 'desc'));
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.data() as UserProfile);
}

export async function setUserBlocked(uid: string, blocked: boolean): Promise<void> {
  if (!isFirebaseConfigured || !db) {
    try {
      const raw = localStorage.getItem(LS_PROFILE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as UserProfile;
      if (parsed.uid === uid) {
        localStorage.setItem(LS_PROFILE_KEY, JSON.stringify({ ...parsed, blocked }));
      }
    } catch {
      // Ignora
    }
    return;
  }

  await updateDoc(doc(db, 'users', uid), { blocked });
}

export async function setUserFreeAdsLimit(
  uid: string,
  customFreeAdsLimit: number
): Promise<void> {
  if (!isFirebaseConfigured || !db) {
    try {
      const raw = localStorage.getItem(LS_PROFILE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as UserProfile;
      if (parsed.uid === uid) {
        localStorage.setItem(
          LS_PROFILE_KEY,
          JSON.stringify({ ...parsed, customFreeAdsLimit })
        );
      }
    } catch {
      // Ignora
    }
    return;
  }

  await updateDoc(doc(db, 'users', uid), { customFreeAdsLimit });
}

export async function deleteUserProfile(uid: string, cpf?: string): Promise<void> {
  if (!isFirebaseConfigured || !db) {
    try {
      const raw = localStorage.getItem(LS_PROFILE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as UserProfile;
      if (parsed.uid === uid) {
        localStorage.removeItem(LS_PROFILE_KEY);
      }
    } catch {
      // Ignora
    }
    return;
  }

  await deleteDoc(doc(db, 'users', uid));

  const normalizedCpf = cpf ? normalizeCpf(cpf) : '';
  if (normalizedCpf) {
    await deleteDoc(doc(db, 'cpf_registry', normalizedCpf));
  }
}
