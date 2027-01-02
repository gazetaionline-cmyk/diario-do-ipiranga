import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  orderBy,
  query,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { DEFAULT_ADS, DEFAULT_ARTICLES, DEFAULT_SETTINGS } from '../data/defaults';
import { db, isFirebaseConfigured, storage } from '../lib/firebase';
import type { Ad, AdStatus, Article, NewspaperSettings } from '../types/newspaper';
import { normalizeCpf, slugifyTitle } from '../utils/cpfAndSlug';
import { blobToDataUrl } from '../utils/imageCrop';

const LS_KEYS = {
  settings: 'jornal_settings_v2',
  articles: 'jornal_articles_v1',
  ads: 'jornal_ads_v1',
};

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(
    Object.entries(obj).filter(([, value]) => value !== undefined)
  ) as T;
}

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, value: T): void {
  localStorage.setItem(key, JSON.stringify(value));
}

export async function getSettings(): Promise<NewspaperSettings> {
  if (!isFirebaseConfigured || !db) {
    return readLocal<NewspaperSettings>(LS_KEYS.settings, DEFAULT_SETTINGS);
  }

  const snap = await getDoc(doc(db, 'settings', 'newspaper'));
  if (!snap.exists()) {
    return DEFAULT_SETTINGS;
  }
  return snap.data() as NewspaperSettings;
}

export async function saveSettings(settings: NewspaperSettings): Promise<void> {
  if (!isFirebaseConfigured || !db) {
    writeLocal(LS_KEYS.settings, settings);
    return;
  }
  await setDoc(doc(db, 'settings', 'newspaper'), settings);
}

export async function getArticles(): Promise<Article[]> {
  if (!isFirebaseConfigured || !db) {
    return readLocal<Article[]>(LS_KEYS.articles, DEFAULT_ARTICLES);
  }

  const q = query(collection(db, 'articles'), orderBy('publishedAt', 'desc'));
  const snap = await getDocs(q);
  if (snap.empty) {
    return [];
  }
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Article, 'id'>) }));
}

export async function saveArticle(
  article: Omit<Article, 'id'> & { id?: string }
): Promise<Article> {
  if (!isFirebaseConfigured || !db) {
    const list = readLocal<Article[]>(LS_KEYS.articles, DEFAULT_ARTICLES);
    if (article.id) {
      const updated: Article = { ...(article as Article) };
      const next = list.map((item) => (item.id === updated.id ? updated : item));
      writeLocal(LS_KEYS.articles, next);
      return updated;
    }
    const created: Article = {
      ...article,
      id: `art-${Date.now()}`,
    };
    writeLocal(LS_KEYS.articles, [created, ...list]);
    return created;
  }

  if (article.id) {
    const { id, ...rest } = article;
    await setDoc(doc(db, 'articles', id), stripUndefined(rest));
    return { id, ...rest };
  }
  const cleanArticle = stripUndefined(article);
  const refDoc = await addDoc(collection(db, 'articles'), cleanArticle);
  return { id: refDoc.id, ...cleanArticle };
}

async function deleteStorageImageByUrl(imageUrl?: string): Promise<void> {
  if (!isFirebaseConfigured || !storage || !imageUrl) return;
  if (
    !imageUrl.includes('firebasestorage.googleapis.com') &&
    !imageUrl.startsWith('gs://')
  ) {
    return;
  }

  try {
    const fileRef = ref(storage, imageUrl);
    await deleteObject(fileRef);
  } catch (err) {
    // Ignora se o arquivo já não existir no Storage para não bloquear a exclusão no Firestore
    console.warn('Não foi possível remover imagem do Storage:', err);
  }
}

export async function deleteArticle(id: string): Promise<void> {
  if (!isFirebaseConfigured || !db) {
    const list = readLocal<Article[]>(LS_KEYS.articles, DEFAULT_ARTICLES);
    writeLocal(
      LS_KEYS.articles,
      list.filter((a) => a.id !== id)
    );
    return;
  }
  const articleRef = doc(db, 'articles', id);
  const snap = await getDoc(articleRef);
  const imageUrl = snap.exists() ? (snap.data() as Article).imageUrl : undefined;
  await deleteDoc(articleRef);
  await deleteStorageImageByUrl(imageUrl);
}

export async function getAds(): Promise<Ad[]> {
  const now = Date.now();
  const normalizeStatus = (ad: Ad): Ad => {
    if (ad.status === 'active' && new Date(ad.expiresAt).getTime() <= now) {
      return { ...ad, status: 'expired' };
    }
    return ad;
  };

  if (!isFirebaseConfigured || !db) {
    const list = readLocal<Ad[]>(LS_KEYS.ads, DEFAULT_ADS);
    return list.map(normalizeStatus);
  }

  const q = query(collection(db, 'ads'), orderBy('createdAt', 'desc'));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Ad, 'id'>) }))
    .map(normalizeStatus);
}

async function uploadImageToFolder(
  folder: 'ads' | 'articles',
  blob: Blob,
  filename: string
): Promise<string> {
  if (!isFirebaseConfigured || !storage) {
    return blobToDataUrl(blob);
  }

  const isWebp = blob.type === 'image/webp';
  const contentType = isWebp ? 'image/webp' : blob.type || 'image/jpeg';
  const baseName = filename.replace(/\.[^.]+$/, '');
  const ext = isWebp ? 'webp' : 'jpg';

  const storageRef = ref(storage, `${folder}/${Date.now()}-${baseName}.${ext}`);
  await uploadBytes(storageRef, blob, {
    contentType,
    cacheControl: 'public, max-age=31536000',
  });
  return getDownloadURL(storageRef);
}

export async function uploadAdImage(blob: Blob, filename: string): Promise<string> {
  return uploadImageToFolder('ads', blob, filename);
}

export async function uploadArticleImage(
  blob: Blob,
  filename: string
): Promise<string> {
  return uploadImageToFolder('articles', blob, filename);
}

export async function createAd(adInput: Omit<Ad, 'id'>): Promise<Ad> {
  const baseSlug = slugifyTitle(adInput.title) || 'anuncio';
  const suffix = Math.random().toString(36).slice(2, 7);
  const payload: Omit<Ad, 'id'> = {
    ...adInput,
    slug: adInput.slug || `${baseSlug}-${suffix}`,
    views: adInput.views ?? 0,
    whatsappClicks: adInput.whatsappClicks ?? 0,
  };

  if (!isFirebaseConfigured || !db) {
    const list = readLocal<Ad[]>(LS_KEYS.ads, DEFAULT_ADS);
    const created: Ad = { ...payload, id: `ad-${Date.now()}` };
    writeLocal(LS_KEYS.ads, [created, ...list]);
    return created;
  }

  const cleanPayload = stripUndefined(payload);
  const docRef = await addDoc(collection(db, 'ads'), cleanPayload);
  return { id: docRef.id, ...cleanPayload };
}

export function countActiveFreeAdsByCpf(ads: Ad[], rawCpf: string): number {
  const cpf = normalizeCpf(rawCpf);
  if (!cpf) return 0;
  const now = Date.now();
  return ads.filter(
    (ad) =>
      ad.ownerCpf === cpf &&
      ad.pricePaid === 0 &&
      ad.status === 'active' &&
      new Date(ad.expiresAt).getTime() > now
  ).length;
}

export async function incrementAdMetric(
  id: string,
  field: 'views' | 'whatsappClicks'
): Promise<void> {
  if (!isFirebaseConfigured || !db) {
    const list = readLocal<Ad[]>(LS_KEYS.ads, DEFAULT_ADS);
    writeLocal(
      LS_KEYS.ads,
      list.map((ad) =>
        ad.id === id ? { ...ad, [field]: (ad[field] || 0) + 1 } : ad
      )
    );
    return;
  }

  try {
    await updateDoc(doc(db, 'ads', id), { [field]: increment(1) });
  } catch (err) {
    console.warn(`Não foi possível atualizar ${field}:`, err);
  }
}

export async function incrementArticleViews(id: string): Promise<void> {
  if (!isFirebaseConfigured || !db) {
    const list = readLocal<Article[]>(LS_KEYS.articles, DEFAULT_ARTICLES);
    writeLocal(
      LS_KEYS.articles,
      list.map((a) => (a.id === id ? { ...a, views: (a.views || 0) + 1 } : a))
    );
    return;
  }

  try {
    await updateDoc(doc(db, 'articles', id), { views: increment(1) });
  } catch (err) {
    console.warn('Não foi possível atualizar views da matéria:', err);
  }
}

const LS_COVER_VIEWS_KEY = 'jornal_cover_views_v1';

export async function recordAndGetCoverViews(): Promise<number> {
  if (!isFirebaseConfigured || !db) {
    const current = Number(localStorage.getItem(LS_COVER_VIEWS_KEY) || '0') + 1;
    localStorage.setItem(LS_COVER_VIEWS_KEY, String(current));
    return current;
  }

  const statsRef = doc(db, 'stats', 'portal');
  try {
    await setDoc(statsRef, { coverViews: increment(1) }, { merge: true });
    const snap = await getDoc(statsRef);
    return Number(snap.data()?.coverViews || 1);
  } catch {
    return 1;
  }
}

export async function updateAdStatus(id: string, status: AdStatus): Promise<void> {
  if (!isFirebaseConfigured || !db) {
    const list = readLocal<Ad[]>(LS_KEYS.ads, DEFAULT_ADS);
    writeLocal(
      LS_KEYS.ads,
      list.map((ad) => (ad.id === id ? { ...ad, status } : ad))
    );
    return;
  }
  await updateDoc(doc(db, 'ads', id), { status });
}

export async function updateAdContent(
  id: string,
  updates: Partial<
    Pick<
      Ad,
      | 'title'
      | 'body'
      | 'contact'
      | 'advertiserName'
      | 'imageUrl'
      | 'galleryUrls'
      | 'price'
      | 'location'
      | 'whatsapp'
      | 'youtubeUrl'
      | 'websiteUrl'
      | 'instagram'
      | 'status'
      | 'moderationNote'
      | 'vehicleType'
      | 'brandModel'
      | 'vehicleYear'
      | 'vehicleKm'
      | 'propertyDeal'
      | 'bedrooms'
      | 'areaM2'
      | 'businessSegment'
      | 'openingHours'
    >
  >
): Promise<void> {
  const cleanUpdates = stripUndefined(updates as Record<string, unknown>);

  if (!isFirebaseConfigured || !db) {
    const list = readLocal<Ad[]>(LS_KEYS.ads, DEFAULT_ADS);
    writeLocal(
      LS_KEYS.ads,
      list.map((ad) => (ad.id === id ? { ...ad, ...cleanUpdates } : ad))
    );
    return;
  }

  await updateDoc(doc(db, 'ads', id), cleanUpdates);
}

export async function renewAd(id: string, days: number): Promise<void> {
  const newExpiresAt = new Date(
    Date.now() + days * 24 * 60 * 60 * 1000
  ).toISOString();

  if (!isFirebaseConfigured || !db) {
    const list = readLocal<Ad[]>(LS_KEYS.ads, DEFAULT_ADS);
    writeLocal(
      LS_KEYS.ads,
      list.map((ad) =>
        ad.id === id
          ? { ...ad, status: 'active' as AdStatus, expiresAt: newExpiresAt }
          : ad
      )
    );
    return;
  }
  await updateDoc(doc(db, 'ads', id), {
    status: 'active',
    expiresAt: newExpiresAt,
  });
}

export async function purgeExpiredAds(
  ads: Ad[],
  graceDays = 15
): Promise<number> {
  const cutoff = Date.now() - graceDays * 24 * 60 * 60 * 1000;
  const targets = ads.filter(
    (ad) =>
      ad.status === 'expired' && new Date(ad.expiresAt).getTime() <= cutoff
  );
  for (const ad of targets) {
    await deleteAd(ad.id);
  }
  return targets.length;
}

export async function deleteAd(id: string): Promise<void> {
  if (!isFirebaseConfigured || !db) {
    const list = readLocal<Ad[]>(LS_KEYS.ads, DEFAULT_ADS);
    writeLocal(
      LS_KEYS.ads,
      list.filter((ad) => ad.id !== id)
    );
    return;
  }
  const adRef = doc(db, 'ads', id);
  const snap = await getDoc(adRef);
  const data = snap.exists() ? (snap.data() as Ad) : undefined;
  await deleteDoc(adRef);
  if (data?.imageUrl) {
    await deleteStorageImageByUrl(data.imageUrl);
  }
  if (data?.galleryUrls?.length) {
    await Promise.all(
      data.galleryUrls.map((url) => deleteStorageImageByUrl(url))
    );
  }
}
