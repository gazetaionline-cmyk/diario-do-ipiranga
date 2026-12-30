import { auth } from '../lib/firebase';

export interface NewsletterSubscriber {
  id: string;
  email: string;
  name: string;
  status: 'active' | 'pending' | 'unsubscribed';
  createdAt: string;
}

export interface NewsletterCampaign {
  id: string;
  subject: string;
  title: string;
  sentCount: number;
  mode: string;
  sentAt: string;
}

export interface NewsletterListResponse {
  activeCount: number;
  pendingCount: number;
  unsubscribedCount: number;
  subscribers: NewsletterSubscriber[];
  campaigns: NewsletterCampaign[];
}

export interface SendNewsletterPayload {
  subject: string;
  title: string;
  content: string;
  testEmail?: string;
}

export interface SendNewsletterResponse {
  ok: boolean;
  mode: 'test' | 'broadcast';
  sentCount: number;
}

async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  const user = auth?.currentUser;
  if (!user) {
    throw new Error('Faça login como administrador para continuar.');
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

export async function subscribeNewsletter(
  email: string,
  name?: string,
  website?: string
): Promise<{ ok: boolean; email: string; message: string }> {
  const response = await fetch('/api/newsletter/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name, website }),
  });

  const data = (await response.json()) as {
    ok?: boolean;
    email?: string;
    message?: string;
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || 'Não foi possível concluir a inscrição.');
  }

  return {
    ok: Boolean(data.ok),
    email: data.email || email,
    message: data.message || 'Inscrição confirmada!',
  };
}

export async function fetchNewsletterSubscribers(): Promise<NewsletterListResponse> {
  const headers = await getAdminAuthHeaders();
  const response = await fetch('/api/newsletter/subscribers', {
    method: 'GET',
    headers,
  });

  const data = (await response.json()) as NewsletterListResponse & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || 'Erro ao carregar inscritos da newsletter.');
  }
  return data;
}

export async function sendNewsletterCampaign(
  payload: SendNewsletterPayload
): Promise<SendNewsletterResponse> {
  const headers = await getAdminAuthHeaders();
  const response = await fetch('/api/newsletter/send', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  const data = (await response.json()) as SendNewsletterResponse & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || 'Erro ao disparar newsletter.');
  }
  return data;
}

export async function sendDailyNewsletterDigest(
  testEmail?: string
): Promise<SendNewsletterResponse & { articlesCount: number }> {
  const headers = await getAdminAuthHeaders();
  const response = await fetch('/api/newsletter/send-daily', {
    method: 'POST',
    headers,
    body: JSON.stringify(testEmail ? { testEmail } : {}),
  });

  const data = (await response.json()) as SendNewsletterResponse & {
    articlesCount?: number;
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || 'Erro ao disparar resumo diário.');
  }
  return {
    ok: Boolean(data.ok),
    mode: data.mode,
    sentCount: Number(data.sentCount || 0),
    articlesCount: Number(data.articlesCount || 0),
  };
}
