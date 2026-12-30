import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from '../lib/firebase';

export type SocialChannel = 'x' | 'newsletter' | 'instagram' | 'tiktok';

export interface SocialLogEntry {
  id: string;
  channel: SocialChannel;
  title: string;
  category?: string;
  articleId?: string;
  articleUrl?: string;
  externalId?: string;
  externalUrl?: string;
  slotLabel?: string;
  status: 'sent' | 'error';
  errorMessage?: string;
  sentAt: string;
  extraInfo?: string;
}

export async function fetchSocialLogs(maxItems = 100): Promise<SocialLogEntry[]> {
  if (!isFirebaseConfigured || !db) return [];

  const q = query(
    collection(db, 'social_logs'),
    orderBy('sentAt', 'desc'),
    limit(maxItems)
  );
  const snap = await getDocs(q);
  return snap.docs.map((doc) => {
    const d = doc.data() || {};
    return {
      id: doc.id,
      channel: (d.channel as SocialChannel) || 'x',
      title: String(d.title || ''),
      category: d.category ? String(d.category) : '',
      articleId: d.articleId ? String(d.articleId) : '',
      articleUrl: d.articleUrl ? String(d.articleUrl) : '',
      externalId: d.externalId ? String(d.externalId) : '',
      externalUrl: d.externalUrl ? String(d.externalUrl) : '',
      slotLabel: d.slotLabel ? String(d.slotLabel) : '',
      status: d.status === 'error' ? 'error' : 'sent',
      errorMessage: d.errorMessage ? String(d.errorMessage) : '',
      sentAt: String(d.sentAt || ''),
    };
  });
}
