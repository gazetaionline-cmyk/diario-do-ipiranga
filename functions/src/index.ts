import * as crypto from 'node:crypto';
import * as admin from 'firebase-admin';
import { onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import type { Request, Response } from 'express';
import { Resend } from 'resend';

admin.initializeApp();
const db = admin.firestore();
const ADMIN_EMAIL = 'gazetai.online@gmail.com';

interface AdSizeSetting {
  id: string;
  basePrice: number;
}

interface AdDurationSetting {
  id: string;
  days: number;
  multiplier: number;
}

interface CouponSetting {
  code: string;
  discountPercent: number;
  active: boolean;
}

interface MercadoPagoPaymentResponse {
  id: number | string;
  status: string;
  status_detail?: string;
  transaction_amount?: number;
  external_reference?: string;
  point_of_interaction?: {
    transaction_data?: {
      qr_code?: string;
      qr_code_base64?: string;
      ticket_url?: string;
    };
  };
}

function getMercadoPagoToken(): string {
  const token = process.env.MERCADO_PAGO_TOKEN?.trim();
  if (!token) {
    throw new Error('MERCADO_PAGO_TOKEN não configurado no backend.');
  }
  return token;
}

function getNotificationUrl(req: Request): string {
  const configuredBase = process.env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, '');
  if (configuredBase && configuredBase.startsWith('https://')) {
    return `${configuredBase}/api/payment/webhook`;
  }
  const forwardedHost = req.headers['x-forwarded-host'];
  const host = Array.isArray(forwardedHost)
    ? forwardedHost[0]
    : forwardedHost || req.headers.host || '';
  if (host && !host.includes('localhost') && !host.includes('127.0.0.1')) {
    return `https://${host}/api/payment/webhook`;
  }
  return 'https://diariodoipiranga.online/api/payment/webhook';
}

function normalizeRoutePath(rawPath: string): string {
  const clean = rawPath.replace(/\/+$/, '') || '/';
  return clean.startsWith('/api') ? clean.slice(4) || '/' : clean;
}

async function verifyBearerUser(req: Request): Promise<admin.auth.DecodedIdToken> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new Error('UNAUTHORIZED');
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    throw new Error('UNAUTHORIZED');
  }
  return admin.auth().verifyIdToken(idToken);
}

async function computeServerAdPrice(adData: FirebaseFirestore.DocumentData): Promise<number> {
  const settingsSnap = await db.collection('settings').doc('newspaper').get();
  if (!settingsSnap.exists) {
    const fallback = Number(adData.pricePaid || 0);
    return Number(Math.max(0, fallback).toFixed(2));
  }

  const settings = settingsSnap.data() || {};
  const adSizes = (settings.adSizes as AdSizeSetting[] | undefined) || [];
  const adDurations = (settings.adDurations as AdDurationSetting[] | undefined) || [];
  const coupons = (settings.coupons as CouponSetting[] | undefined) || [];

  const size = adSizes.find((s) => s.id === adData.sizeId);
  const duration = adDurations.find((d) => d.id === adData.durationId);

  if (!size || !duration) {
    const fallback = Number(adData.pricePaid || 0);
    return Number(Math.max(0, fallback).toFixed(2));
  }

  const raw = Number(size.basePrice) * Number(duration.multiplier);
  const couponCode = String(adData.couponCode || '').trim().toUpperCase();
  const coupon = couponCode
    ? coupons.find((c) => c.active && c.code.toUpperCase() === couponCode)
    : undefined;
  const discount = coupon ? Number(coupon.discountPercent) / 100 : 0;

  return Number(Math.max(0, raw * (1 - discount)).toFixed(2));
}

async function fetchMercadoPagoPayment(
  paymentId: string | number,
  token: string
): Promise<MercadoPagoPaymentResponse> {
  const response = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Erro ao consultar Mercado Pago (${response.status}): ${text}`);
  }

  return (await response.json()) as MercadoPagoPaymentResponse;
}

async function reconcileApprovedPayment(mpData: MercadoPagoPaymentResponse): Promise<string | null> {
  const adId = mpData.external_reference?.trim();
  const paymentId = String(mpData.id);
  const nowIso = new Date().toISOString();

  await db.collection('payments').doc(paymentId).set(
    {
      paymentId,
      adId: adId || null,
      status: mpData.status,
      amount: mpData.transaction_amount ?? null,
      updatedAt: nowIso,
    },
    { merge: true }
  );

  if (!adId || mpData.status !== 'approved') {
    return null;
  }

  const adRef = db.collection('ads').doc(adId);
  const adSnap = await adRef.get();
  if (!adSnap.exists) {
    return null;
  }

  const adData = adSnap.data() || {};
  const nextStatus =
    adData.targetStatus === 'pending_review' ? 'pending_review' : 'active';

  if (adData.status === 'pending_payment') {
    const days = Number(adData.days) > 0 ? Number(adData.days) : 7;
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

    await adRef.update({
      status: nextStatus,
      paymentStatus: 'approved',
      paymentId,
      paidAt: nowIso,
      expiresAt,
    });
  } else if (adData.paymentStatus !== 'approved') {
    await adRef.update({
      paymentStatus: 'approved',
      paymentId,
      paidAt: nowIso,
    });
  }

  return nextStatus;
}

async function handleCreatePayment(req: Request, res: Response): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método não permitido.' });
    return;
  }

  let decoded: admin.auth.DecodedIdToken;
  try {
    decoded = await verifyBearerUser(req);
  } catch {
    res.status(401).json({ error: 'Autenticação necessária.' });
    return;
  }

  const adId = String(req.body?.adId || '').trim();
  if (!adId) {
    res.status(400).json({ error: 'adId é obrigatório.' });
    return;
  }

  const adRef = db.collection('ads').doc(adId);
  const adSnap = await adRef.get();
  if (!adSnap.exists) {
    res.status(404).json({ error: 'Anúncio não encontrado.' });
    return;
  }

  const adData = adSnap.data() || {};
  if (adData.ownerUid !== decoded.uid) {
    res.status(403).json({ error: 'Você não tem permissão para pagar este anúncio.' });
    return;
  }

  if (adData.status !== 'pending_payment') {
    res.status(400).json({ error: 'Este anúncio não está aguardando pagamento.' });
    return;
  }

  const amount = await computeServerAdPrice(adData);
  if (amount <= 0) {
    res.status(400).json({ error: 'Valor inválido para cobrança Pix.' });
    return;
  }

  const token = getMercadoPagoToken();
  const payerEmail = decoded.email || 'cliente@igazeta.com.br';
  const rawName = String(adData.advertiserName || decoded.name || 'Anunciante').trim();
  const firstName = rawName.split(/\s+/)[0] || 'Anunciante';
  const titleSnippet = String(adData.title || 'Anúncio').trim().slice(0, 60);

  const mpResponse = await fetch('https://api.mercadopago.com/v1/payments', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-Idempotency-Key': `ad_${adId}_${crypto.randomUUID()}`,
    },
    body: JSON.stringify({
      transaction_amount: amount,
      description: `Anúncio Gazeta do Ipiranga: ${titleSnippet}`,
      payment_method_id: 'pix',
      payer: {
        email: payerEmail,
        first_name: firstName,
      },
      external_reference: adId,
      notification_url: getNotificationUrl(req),
    }),
  });

  const mpData = (await mpResponse.json()) as MercadoPagoPaymentResponse & {
    message?: string;
  };

  if (!mpResponse.ok || !mpData.id) {
    console.error('Erro Mercado Pago create:', mpResponse.status, mpData);
    res.status(502).json({
      error: mpData.message || 'Não foi possível gerar a cobrança Pix no Mercado Pago.',
    });
    return;
  }

  const paymentId = String(mpData.id);
  const qrCode = mpData.point_of_interaction?.transaction_data?.qr_code || '';
  const qrCodeBase64 =
    mpData.point_of_interaction?.transaction_data?.qr_code_base64 || '';
  const ticketUrl = mpData.point_of_interaction?.transaction_data?.ticket_url || '';
  const nowIso = new Date().toISOString();

  await Promise.all([
    adRef.update({
      paymentId,
      paymentStatus: mpData.status || 'pending',
      pricePaid: amount,
    }),
    db.collection('payments').doc(paymentId).set({
      paymentId,
      adId,
      ownerUid: decoded.uid,
      status: mpData.status || 'pending',
      amount,
      createdAt: nowIso,
      updatedAt: nowIso,
    }),
  ]);

  res.status(200).json({
    paymentId,
    status: mpData.status,
    amount,
    qrCode,
    qrCodeBase64,
    ticketUrl,
  });
}

async function handleWebhook(req: Request, res: Response): Promise<void> {
  if (req.method !== 'POST' && req.method !== 'GET') {
    res.status(200).send('OK');
    return;
  }

  try {
    const paymentId =
      req.body?.data?.id ||
      req.query.id ||
      req.query['data.id'];
    const topic = req.body?.type || req.query.topic || req.query.type;
    const action = req.body?.action;

    if (
      topic !== 'payment' &&
      action !== 'payment.created' &&
      action !== 'payment.updated'
    ) {
      res.status(200).send('OK');
      return;
    }

    if (!paymentId) {
      res.status(200).send('OK');
      return;
    }

    const token = getMercadoPagoToken();
    const mpData = await fetchMercadoPagoPayment(String(paymentId), token);
    await reconcileApprovedPayment(mpData);
  } catch (err) {
    console.error('Erro ao processar webhook Mercado Pago:', err);
  }

  // Sempre retornar 200 para evitar reenvios infinitos do Mercado Pago
  res.status(200).send('OK');
}

async function handlePaymentStatus(req: Request, res: Response): Promise<void> {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Método não permitido.' });
    return;
  }

  let decoded: admin.auth.DecodedIdToken;
  try {
    decoded = await verifyBearerUser(req);
  } catch {
    res.status(401).json({ error: 'Autenticação necessária.' });
    return;
  }

  const adId = String(req.query.adId || '').trim();
  if (!adId) {
    res.status(400).json({ error: 'adId é obrigatório.' });
    return;
  }

  const adSnap = await db.collection('ads').doc(adId).get();
  if (!adSnap.exists) {
    res.status(404).json({ error: 'Anúncio não encontrado.' });
    return;
  }

  const adData = adSnap.data() || {};
  if (adData.ownerUid !== decoded.uid) {
    res.status(403).json({ error: 'Sem permissão.' });
    return;
  }

  let currentAdStatus = String(adData.status || '');
  let currentPaymentStatus = String(adData.paymentStatus || 'pending');

  if (currentAdStatus === 'pending_payment' && adData.paymentId) {
    const token = getMercadoPagoToken();
    const mpData = await fetchMercadoPagoPayment(String(adData.paymentId), token);
    currentPaymentStatus = mpData.status;
    if (mpData.status === 'approved') {
      const updatedStatus = await reconcileApprovedPayment(mpData);
      if (updatedStatus) {
        currentAdStatus = updatedStatus;
      }
    }
  }

  res.status(200).json({
    adStatus: currentAdStatus,
    paymentStatus: currentPaymentStatus,
    paid: currentAdStatus !== 'pending_payment',
  });
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function slugifyForSitemap(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function getPublicBaseUrl(req: Request): string {
  const forwardedHost = req.headers['x-forwarded-host'];
  const host = Array.isArray(forwardedHost)
    ? forwardedHost[0]
    : forwardedHost || req.headers.host || '';
  if (host && host.includes('diariodoipiranga.online')) {
    return `https://${host}`;
  }
  return 'https://diariodoipiranga.online';
}

interface SitemapEntry {
  loc: string;
  lastmod?: string;
  changefreq: string;
  priority: string;
}

async function handleSitemap(req: Request, res: Response): Promise<void> {
  const baseUrl = getPublicBaseUrl(req);
  const staticUrls: SitemapEntry[] = [
    { loc: `${baseUrl}/`, changefreq: 'hourly', priority: '1.0' },
    { loc: `${baseUrl}/classificados`, changefreq: 'daily', priority: '0.9' },
    { loc: `${baseUrl}/autos`, changefreq: 'daily', priority: '0.9' },
    { loc: `${baseUrl}/imoveis`, changefreq: 'daily', priority: '0.9' },
    { loc: `${baseUrl}/guia-comercial`, changefreq: 'weekly', priority: '0.8' },
    { loc: `${baseUrl}/noticias`, changefreq: 'hourly', priority: '0.9' },
  ];

  const [adsSnap, articlesSnap] = await Promise.all([
    db.collection('ads').where('status', '==', 'active').limit(500).get(),
    db.collection('articles').where('status', '==', 'published').limit(500).get(),
  ]);

  const dynamicUrls: SitemapEntry[] = [];

  for (const doc of adsSnap.docs) {
    const data = doc.data() || {};
    const slug = String(data.slug || doc.id).trim();
    const lastmodRaw = data.updatedAt || data.createdAt;
    const lastmod = typeof lastmodRaw === 'string' && lastmodRaw.length >= 10
      ? lastmodRaw.slice(0, 10)
      : undefined;
    dynamicUrls.push({
      loc: `${baseUrl}/anuncio/${encodeURIComponent(slug)}`,
      lastmod,
      changefreq: 'daily',
      priority: '0.8',
    });
  }

  for (const doc of articlesSnap.docs) {
    const data = doc.data() || {};
    const titleSlug = slugifyForSitemap(String(data.title || ''));
    const path = titleSlug ? `/noticia/${titleSlug}-${doc.id}` : `/noticia/${doc.id}`;
    const lastmodRaw = data.publishedAt;
    const lastmod = typeof lastmodRaw === 'string' && lastmodRaw.length >= 10
      ? lastmodRaw.slice(0, 10)
      : undefined;
    dynamicUrls.push({
      loc: `${baseUrl}${path}`,
      lastmod,
      changefreq: 'weekly',
      priority: '0.8',
    });
  }

  const allUrls: SitemapEntry[] = [...staticUrls, ...dynamicUrls];
  const xmlItems = allUrls
    .map((item) => {
      const lastmodTag = item.lastmod
        ? `\n    <lastmod>${escapeXml(item.lastmod)}</lastmod>`
        : '';
      return `  <url>\n    <loc>${escapeXml(item.loc)}</loc>${lastmodTag}\n    <changefreq>${item.changefreq}</changefreq>\n    <priority>${item.priority}</priority>\n  </url>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${xmlItems}\n</urlset>\n`;
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600');
  res.status(200).send(xml);
}

let cachedIndexHtml: { origin: string; html: string; fetchedAt: number } | null =
  null;

function getRequestOrigin(req: Request): string {
  const forwardedHost = req.headers['x-forwarded-host'];
  const host = (Array.isArray(forwardedHost)
    ? forwardedHost[0]
    : forwardedHost || req.headers.host || ''
  ).trim();
  if (
    host &&
    (host.endsWith('.web.app') ||
      host.endsWith('.firebaseapp.com') ||
      host.includes('diariodoipiranga.online'))
  ) {
    return `https://${host}`;
  }
  return 'https://igazeta.web.app';
}

async function fetchBaseIndexHtml(origin: string): Promise<string | null> {
  const now = Date.now();
  if (
    cachedIndexHtml &&
    cachedIndexHtml.origin === origin &&
    now - cachedIndexHtml.fetchedAt < 5 * 60 * 1000
  ) {
    return cachedIndexHtml.html;
  }
  try {
    const res = await fetch(`${origin}/index.html`);
    if (!res.ok) return null;
    const html = await res.text();
    cachedIndexHtml = { origin, html, fetchedAt: now };
    return html;
  } catch {
    return null;
  }
}

async function findPublishedArticleBySlugPart(
  slugPart: string
): Promise<{ id: string; data: admin.firestore.DocumentData } | null> {
  if (!slugPart) return null;

  const directSnap = await db.collection('articles').doc(slugPart).get();
  if (directSnap.exists && directSnap.data()?.status === 'published') {
    return { id: directSnap.id, data: directSnap.data() || {} };
  }

  const lastDash = slugPart.lastIndexOf('-');
  if (lastDash !== -1) {
    const candidateId = slugPart.slice(lastDash + 1);
    if (candidateId) {
      const candidateSnap = await db.collection('articles').doc(candidateId).get();
      if (candidateSnap.exists && candidateSnap.data()?.status === 'published') {
        return { id: candidateSnap.id, data: candidateSnap.data() || {} };
      }
    }
  }

  const listSnap = await db
    .collection('articles')
    .where('status', '==', 'published')
    .limit(100)
    .get();
  for (const doc of listSnap.docs) {
    if (slugPart === doc.id || slugPart.endsWith(`-${doc.id}`)) {
      return { id: doc.id, data: doc.data() || {} };
    }
  }
  return null;
}

function resolveOptionalImageUrl(rawUrl: string, origin: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  if (trimmed.startsWith('/')) {
    return `${origin}${trimmed}`;
  }
  return '';
}

function resolveAbsoluteImageUrl(rawUrl: string, origin: string): string {
  return resolveOptionalImageUrl(rawUrl, origin) || `${origin}/logo-ipiranga.png`;
}

function buildSeoHeadTags(params: {
  pageTitle: string;
  ogTitle: string;
  description: string;
  url: string;
  imageUrl: string;
  ogType: 'website' | 'article' | 'product';
  jsonLd?: Record<string, unknown>;
}): string {
  const safeTitle = escapeXml(params.pageTitle);
  const safeOgTitle = escapeXml(params.ogTitle);
  const safeDesc = escapeXml(params.description);
  const safeUrl = escapeXml(params.url);
  const safeImg = escapeXml(params.imageUrl);

  const tags = [
    `<title>${safeTitle}</title>`,
    `<meta name="description" content="${safeDesc}" />`,
    `<meta property="og:type" content="${params.ogType}" />`,
    `<meta property="og:locale" content="pt_BR" />`,
    `<meta property="og:site_name" content="Diário do Ipiranga" />`,
    `<meta property="og:title" content="${safeOgTitle}" />`,
    `<meta property="og:description" content="${safeDesc}" />`,
    `<meta property="og:url" content="${safeUrl}" />`,
    `<meta property="og:image" content="${safeImg}" />`,
    `<meta property="og:image:alt" content="${safeOgTitle}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${safeOgTitle}" />`,
    `<meta name="twitter:description" content="${safeDesc}" />`,
    `<meta name="twitter:image" content="${safeImg}" />`,
    `<link rel="canonical" href="${safeUrl}" />`,
  ];

  if (params.jsonLd) {
    const safeJsonLd = JSON.stringify(params.jsonLd).replace(/</g, '\\u003c');
    tags.push(
      `<script id="seo-json-ld" type="application/ld+json">${safeJsonLd}</script>`
    );
  }

  return tags.join('\n    ');
}

function renderHtmlWithSeoHead(
  baseHtml: string | null,
  pageUrl: string,
  headTags: string
): string {
  if (baseHtml) {
    return baseHtml
      .replace(/<title>[\s\S]*?<\/title>/i, '')
      .replace(/<meta\s+name="description"[\s\S]*?\/>/i, '')
      .replace(/<meta\s+property="og:[^"]*"[\s\S]*?\/>/gi, '')
      .replace(/<link\s+rel="canonical"[\s\S]*?\/>/i, '')
      .replace(/<script\s+id="seo-json-ld"[\s\S]*?<\/script>/i, '')
      .replace('</head>', `    ${headTags}\n  </head>`);
  }
  return `<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8" />${headTags}</head><body><script>window.location.replace(${JSON.stringify(
    pageUrl
  )});</script></body></html>`;
}

async function handleArticlePageMeta(
  req: Request,
  res: Response,
  route: string
): Promise<void> {
  const origin = getRequestOrigin(req);
  const slugPart = decodeURIComponent(route.slice('/noticia/'.length)).split('/')[0];
  const [article, baseHtml] = await Promise.all([
    findPublishedArticleBySlugPart(slugPart),
    fetchBaseIndexHtml(origin),
  ]);

  if (!article) {
    if (baseHtml) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.status(200).send(baseHtml);
      return;
    }
    res.redirect(302, `${origin}/`);
    return;
  }

  const rawTitle = String(article.data.title || 'Matéria').trim();
  const rawSubtitle = String(
    article.data.subtitle || article.data.content || rawTitle
  )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
  const pageTitle = `${rawTitle} — Diário do Ipiranga`;
  const pageUrl = `${origin}${route}`;
  const imageUrl = resolveAbsoluteImageUrl(
    String(article.data.imageUrl || ''),
    origin
  );

  const newsJsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    headline: rawTitle,
    description: rawSubtitle,
    image: [imageUrl],
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': pageUrl,
    },
    publisher: {
      '@type': 'Organization',
      name: 'Diário do Ipiranga',
      logo: {
        '@type': 'ImageObject',
        url: `${origin}/logo-ipiranga.png`,
      },
    },
  };

  if (article.data.publishedAt) {
    newsJsonLd.datePublished = String(article.data.publishedAt);
  }
  if (article.data.author) {
    newsJsonLd.author = {
      '@type': 'Person',
      name: String(article.data.author),
    };
  }
  if (article.data.category) {
    newsJsonLd.articleSection = String(article.data.category);
  }

  const headTags = buildSeoHeadTags({
    pageTitle,
    ogTitle: rawTitle,
    description: rawSubtitle,
    url: pageUrl,
    imageUrl,
    ogType: 'article',
    jsonLd: newsJsonLd,
  });

  const html = renderHtmlWithSeoHead(baseHtml, pageUrl, headTags);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600');
  res.status(200).send(html);
}

async function findActiveAdBySlugOrId(
  slugOrId: string
): Promise<{ id: string; data: admin.firestore.DocumentData } | null> {
  if (!slugOrId) return null;

  const directSnap = await db.collection('ads').doc(slugOrId).get();
  if (directSnap.exists && directSnap.data()?.status === 'active') {
    return { id: directSnap.id, data: directSnap.data() || {} };
  }

  const slugSnap = await db
    .collection('ads')
    .where('slug', '==', slugOrId)
    .where('status', '==', 'active')
    .limit(1)
    .get();
  if (!slugSnap.empty) {
    const doc = slugSnap.docs[0];
    return { id: doc.id, data: doc.data() || {} };
  }

  return null;
}

async function handleAdPageMeta(
  req: Request,
  res: Response,
  route: string
): Promise<void> {
  const origin = getRequestOrigin(req);
  const slugOrId = decodeURIComponent(route.slice('/anuncio/'.length)).split('/')[0];
  const [ad, baseHtml] = await Promise.all([
    findActiveAdBySlugOrId(slugOrId),
    fetchBaseIndexHtml(origin),
  ]);

  if (!ad) {
    if (baseHtml) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.status(200).send(baseHtml);
      return;
    }
    res.redirect(302, `${origin}/`);
    return;
  }

  const rawTitle = String(ad.data.title || 'Anúncio').trim();
  const category = String(ad.data.category || 'Classificados').trim();
  const price =
    typeof ad.data.price === 'number' && ad.data.price > 0
      ? ad.data.price
      : null;
  const formattedPrice =
    price !== null
      ? new Intl.NumberFormat('pt-BR', {
          style: 'currency',
          currency: 'BRL',
        }).format(price)
      : null;

  const ogTitle = formattedPrice ? `${rawTitle} (${formattedPrice})` : rawTitle;
  const pageTitle = `${ogTitle} — ${category} | Diário do Ipiranga`;
  const rawBody = String(ad.data.body || rawTitle)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
  const description = ad.data.location
    ? `${rawBody} • ${String(ad.data.location).trim()}`.slice(0, 200)
    : rawBody;
  const pageUrl = `${origin}${route}`;
  const imageUrl = resolveAbsoluteImageUrl(
    String(ad.data.imageUrl || ''),
    origin
  );

  const isLocalBusiness = category === 'Guia Comercial';
  const adJsonLd: Record<string, unknown> = isLocalBusiness
    ? {
        '@context': 'https://schema.org',
        '@type': 'LocalBusiness',
        name: rawTitle,
        description,
        image: imageUrl,
        url: pageUrl,
        ...(ad.data.location
          ? {
              address: {
                '@type': 'PostalAddress',
                streetAddress: String(ad.data.location),
                addressLocality: 'São Paulo',
                addressRegion: 'SP',
                addressCountry: 'BR',
              },
            }
          : {}),
        ...(ad.data.whatsapp || ad.data.contact
          ? { telephone: String(ad.data.whatsapp || ad.data.contact) }
          : {}),
      }
    : {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: rawTitle,
        description,
        image: imageUrl,
        url: pageUrl,
        category,
        ...(price !== null
          ? {
              offers: {
                '@type': 'Offer',
                price: price.toFixed(2),
                priceCurrency: 'BRL',
                availability: 'https://schema.org/InStock',
                url: pageUrl,
              },
            }
          : {}),
      };

  const headTags = buildSeoHeadTags({
    pageTitle,
    ogTitle,
    description,
    url: pageUrl,
    imageUrl,
    ogType: isLocalBusiness ? 'website' : 'product',
    jsonLd: adJsonLd,
  });

  const html = renderHtmlWithSeoHead(baseHtml, pageUrl, headTags);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600');
  res.status(200).send(html);
}

async function handleRssFeed(req: Request, res: Response): Promise<void> {
  const baseUrl = getPublicBaseUrl(req);
  const feedUrl = `${baseUrl}/rss.xml`;
  const articlesSnap = await db
    .collection('articles')
    .where('status', '==', 'published')
    .limit(100)
    .get();

  const sortedArticles = articlesSnap.docs
    .map((doc) => ({ id: doc.id, data: doc.data() || {} }))
    .sort((a, b) => {
      const timeA = Date.parse(String(a.data.publishedAt || '')) || 0;
      const timeB = Date.parse(String(b.data.publishedAt || '')) || 0;
      return timeB - timeA;
    })
    .slice(0, 30);

  const itemsXml = sortedArticles
    .map(({ id, data }) => {
      const title = String(data.title || 'Notícia').trim();
      const titleSlug = slugifyForSitemap(title);
      const path = titleSlug ? `/noticia/${titleSlug}-${id}` : `/noticia/${id}`;
      const link = `${baseUrl}${path}`;
      const description = String(data.subtitle || data.content || title)
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 300);
      const category = String(data.category || 'Notícias').trim();
      const pubTimestamp = Date.parse(String(data.publishedAt || ''));
      const pubDate = Number.isFinite(pubTimestamp)
        ? new Date(pubTimestamp).toUTCString()
        : new Date().toUTCString();
      const imageUrl = data.imageUrl
        ? resolveAbsoluteImageUrl(String(data.imageUrl), baseUrl)
        : '';

      const enclosureTag = imageUrl
        ? `\n      <enclosure url="${escapeXml(imageUrl)}" type="image/jpeg" />`
        : '';

      return `    <item>
      <title>${escapeXml(title)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <pubDate>${escapeXml(pubDate)}</pubDate>
      <category>${escapeXml(category)}</category>
      <description>${escapeXml(description)}</description>${enclosureTag}
    </item>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Diário do Ipiranga — Notícias</title>
    <link>${escapeXml(baseUrl)}</link>
    <description>Notícias, classificados, serviços e acontecimentos do Ipiranga e região.</description>
    <language>pt-BR</language>
    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />
${itemsXml}
  </channel>
</rss>
`;

  res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=900, s-maxage=900');
  res.status(200).send(xml);
}

function getResendApiKey(): string {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) {
    throw new Error('RESEND_API_KEY não configurada no backend.');
  }
  return key;
}

function getResendClient(): Resend {
  return new Resend(getResendApiKey());
}

function getNewsletterFrom(): string {
  return (
    process.env.NEWSLETTER_FROM?.trim() ||
    'Diário do Ipiranga <newsletter@diariodoipiranga.online>'
  );
}

function normalizeSubscriberEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const email = raw.trim().toLowerCase();
  if (!email || email.length > 180) return '';
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email) ? email : '';
}

function getSubscriberDocId(email: string): string {
  return crypto.createHash('sha256').update(email).digest('hex');
}

function createUnsubscribeToken(email: string): string {
  return crypto
    .createHmac('sha256', getResendApiKey())
    .update(email)
    .digest('hex');
}

function verifyUnsubscribeToken(email: string, token: string): boolean {
  const expected = createUnsubscribeToken(email);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(token, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function createConfirmToken(email: string): string {
  return crypto
    .createHmac('sha256', getResendApiKey())
    .update(`confirm:${email}`)
    .digest('hex');
}

function verifyConfirmToken(email: string, token: string): boolean {
  const expected = createConfirmToken(email);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(token, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function buildConfirmSubscriptionEmailHtml(opts: {
  name?: string;
  confirmUrl: string;
  siteUrl: string;
}): string {
  const safeSiteUrl = escapeXml(opts.siteUrl);
  const safeLogoUrl = escapeXml(`${opts.siteUrl}/logo-ipiranga.png`);
  const safeConfirmUrl = escapeXml(opts.confirmUrl);
  const greeting = opts.name ? `Olá, ${escapeXml(opts.name)}!` : 'Olá!';

  return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="x-apple-disable-message-reformatting" />
    <title>Confirme sua inscrição — Diário do Ipiranga</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4efe2;font-family:Georgia,'Times New Roman',serif;-webkit-text-size-adjust:100%;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4efe2;padding:12px 8px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#fdfbf3;border:1px solid #0f2342;">
            <tr>
              <td style="padding:16px;text-align:center;border-bottom:4px double #0f2342;background-color:#fdfbf3;">
                <a href="${safeSiteUrl}" style="text-decoration:none;color:#0f2342;display:inline-block;">
                  <img src="${safeLogoUrl}" alt="Diário do Ipiranga" width="40" style="width:40px;height:auto;vertical-align:middle;border:0;margin-right:10px;" />
                  <span style="font-family:Georgia,'Times New Roman',serif;font-size:22px;font-weight:bold;color:#0f2342;vertical-align:middle;">
                    Diário do Ipiranga
                  </span>
                </a>
              </td>
            </tr>
            <tr>
              <td style="padding:24px 20px 14px 20px;font-family:Georgia,'Times New Roman',serif;font-size:16px;line-height:1.6;color:#1e293b;">
                <p style="margin:0 0 14px 0;">${greeting}</p>
                <p style="margin:0 0 14px 0;">
                  Recebemos seu pedido de inscrição na newsletter do <strong>Diário do Ipiranga</strong> (notícias quentinhas todo dia às 8h).
                </p>
                <p style="margin:0 0 20px 0;">
                  Para confirmar que este e-mail é seu e começar a receber as edições, toque no botão abaixo:
                </p>
                <a href="${safeConfirmUrl}" style="display:block;background-color:#0f2342;color:#fdfbf3;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:bold;letter-spacing:0.05em;text-transform:uppercase;text-align:center;text-decoration:none;padding:14px 18px;">
                  Confirmar minha inscrição →
                </a>
              </td>
            </tr>
            <tr>
              <td style="padding:14px 20px 22px 20px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#64748b;">
                Se você não solicitou esta inscrição, basta ignorar este e-mail — nenhum envio será feito para você.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function formatContentParagraphs(content: string): string {
  return content
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map(
      (block) =>
        `<p style="margin:0 0 16px 0;font-size:16px;line-height:1.65;color:#1c1917;">${escapeXml(
          block
        ).replace(/\n/g, '<br />')}</p>`
    )
    .join('');
}

function buildNewsletterEmailHtml(opts: {
  title: string;
  content: string;
  unsubscribeUrl: string;
  siteUrl: string;
}): string {
  const safeTitle = escapeXml(opts.title);
  const safeSiteUrl = escapeXml(opts.siteUrl);
  const safeLogoUrl = escapeXml(`${opts.siteUrl}/logo-ipiranga.png`);
  const safeUnsubUrl = escapeXml(opts.unsubscribeUrl);
  const bodyHtml = formatContentParagraphs(opts.content);

  return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="x-apple-disable-message-reformatting" />
    <title>${safeTitle}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4efe2;font-family:Georgia,'Times New Roman',serif;-webkit-text-size-adjust:100%;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4efe2;padding:12px 8px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#fdfbf3;border:1px solid #0f2342;">
            <tr>
              <td style="padding:10px 16px;border-bottom:1px solid #cbd5e1;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:0.1em;text-transform:uppercase;color:#1e3a5f;text-align:center;">
                Newsletter Oficial • Ipiranga &amp; Região
              </td>
            </tr>
            <tr>
              <td style="padding:18px 16px;text-align:center;border-bottom:4px double #0f2342;background-color:#fdfbf3;">
                <a href="${safeSiteUrl}" style="text-decoration:none;color:#0f2342;display:inline-block;">
                  <img src="${safeLogoUrl}" alt="Diário do Ipiranga" width="44" style="width:44px;height:auto;vertical-align:middle;border:0;margin-right:10px;" />
                  <span style="font-family:Georgia,'Times New Roman',serif;font-size:24px;font-weight:bold;letter-spacing:-0.01em;color:#0f2342;vertical-align:middle;">
                    Diário do Ipiranga
                  </span>
                </a>
              </td>
            </tr>
            <tr>
              <td style="padding:24px 18px 12px 18px;">
                <h1 style="margin:0 0 16px 0;font-size:22px;line-height:1.3;color:#0f2342;">
                  ${safeTitle}
                </h1>
                ${bodyHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:8px 18px 24px 18px;">
                <a href="${safeSiteUrl}" style="display:block;background-color:#0f2342;color:#fdfbf3;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:bold;letter-spacing:0.06em;text-transform:uppercase;text-decoration:none;text-align:center;padding:13px 18px;">
                  Ler no portal
                </a>
              </td>
            </tr>
            <tr>
              <td style="background-color:#0f2342;padding:18px 16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#fdfbf3;text-align:center;">
                Você está recebendo este e-mail porque se inscreveu na newsletter do Diário do Ipiranga.<br />
                Siga no X: <a href="https://x.com/diarioipiranga" style="color:#fcd34d;text-decoration:underline;font-weight:bold;">@diarioipiranga</a><br />
                <a href="${safeUnsubUrl}" style="color:#fdfbf3;text-decoration:underline;display:inline-block;padding:6px 4px;">
                  Cancelar inscrição (descadastrar)
                </a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

interface DailyDigestArticle {
  id: string;
  title: string;
  summary: string;
  category: string;
  imageUrl: string;
  articleUrl: string;
  publishedAt: string;
  featured: boolean;
}

interface DailyDigestAd {
  id: string;
  title: string;
  body: string;
  advertiserName: string;
  imageUrl: string;
  targetUrl: string;
}

function getSaoPauloDateKey(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value || '2026';
  const month = parts.find((p) => p.type === 'month')?.value || '01';
  const day = parts.find((p) => p.type === 'day')?.value || '01';
  return `${year}-${month}-${day}`;
}

function getSaoPauloFormattedDate(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).formatToParts(date);

  const rawWeekday = (parts.find((p) => p.type === 'weekday')?.value || '').replace(/\.$/, '');
  const weekday = rawWeekday.charAt(0).toUpperCase() + rawWeekday.slice(1);
  const day = parts.find((p) => p.type === 'day')?.value || '';
  const month = (parts.find((p) => p.type === 'month')?.value || '').replace(/\.$/, '');
  const year = parts.find((p) => p.type === 'year')?.value || '';

  return `${weekday}, ${day} ${month} ${year}`;
}

function cleanArticleSummary(rawSubtitle: unknown, rawContent: unknown): string {
  const base = String(rawSubtitle || rawContent || '')
    .replace(/\[\[link:[^\]|]+\|([^\]]+)\]\]/gi, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (base.length <= 145) return base;
  return `${base.slice(0, 142).trimEnd()}...`;
}

async function getTopDailyArticles(
  siteUrl: string,
  maxItems = 5
): Promise<DailyDigestArticle[]> {
  const snap = await db
    .collection('articles')
    .where('status', '==', 'published')
    .limit(100)
    .get();

  const items = snap.docs
    .map((doc) => {
      const data = doc.data() || {};
      const title = String(data.title || '').trim();
      if (!title) return null;
      const publishedAt = String(data.publishedAt || data.createdAt || '');
      const titleSlug = slugifyForSitemap(title);
      const path = titleSlug ? `/noticia/${titleSlug}-${doc.id}` : `/noticia/${doc.id}`;
      return {
        id: doc.id,
        title,
        summary: cleanArticleSummary(data.subtitle, data.content),
        category: String(data.category || 'Ipiranga').trim(),
        imageUrl: resolveOptionalImageUrl(String(data.imageUrl || ''), siteUrl),
        articleUrl: `${siteUrl}${path}`,
        publishedAt,
        featured: Boolean(data.featured),
      };
    })
    .filter((item): item is DailyDigestArticle => item !== null)
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

  if (items.length <= maxItems) {
    return items;
  }

  const recentWindow = items.slice(0, 12);
  const featuredIndex = recentWindow.findIndex((item) => item.featured);
  if (featuredIndex > 0) {
    const [featuredItem] = recentWindow.splice(featuredIndex, 1);
    return [featuredItem, ...recentWindow.slice(0, maxItems - 1)];
  }
  if (featuredIndex === -1 && !recentWindow[0]?.imageUrl) {
    const firstWithImageIndex = recentWindow.findIndex((item) => Boolean(item.imageUrl));
    if (firstWithImageIndex > 0) {
      const [heroWithImage] = recentWindow.splice(firstWithImageIndex, 1);
      return [heroWithImage, ...recentWindow.slice(0, maxItems - 1)];
    }
  }
  return recentWindow.slice(0, maxItems);
}

async function getFeaturedNewsletterAd(
  siteUrl: string
): Promise<DailyDigestAd | null> {
  const snap = await db
    .collection('ads')
    .where('status', '==', 'active')
    .limit(100)
    .get();

  const nowIso = new Date().toISOString();
  const candidates = snap.docs
    .map((doc) => {
      const data = doc.data() || {};
      const expiresAt = String(data.expiresAt || '');
      if (expiresAt && expiresAt <= nowIso) return null;

      const sizeId = String(data.sizeId || '');
      const pricePaid = Number(data.pricePaid || 0);
      if (sizeId !== 'large' && pricePaid <= 0) return null;

      const title = String(data.title || '').trim();
      if (!title) return null;

      const slug = String(data.slug || doc.id).trim();
      const rawBody = String(data.body || '').replace(/\s+/g, ' ').trim();
      const body =
        rawBody.length <= 140 ? rawBody : `${rawBody.slice(0, 137).trimEnd()}...`;

      return {
        id: doc.id,
        sizeId,
        pricePaid,
        title,
        body,
        advertiserName: String(data.advertiserName || '').trim(),
        imageUrl: resolveAbsoluteImageUrl(String(data.imageUrl || ''), siteUrl),
        targetUrl: `${siteUrl}/anuncio/${encodeURIComponent(slug)}`,
      };
    })
    .filter(
      (
        item
      ): item is DailyDigestAd & { sizeId: string; pricePaid: number } =>
        item !== null
    );

  if (candidates.length === 0) return null;

  const largeAds = candidates.filter((c) => c.sizeId === 'large');
  const pool = largeAds.length > 0 ? largeAds : candidates;
  pool.sort((a, b) => b.pricePaid - a.pricePaid);

  const highestPrice = pool[0].pricePaid;
  const topTier = pool.filter((c) => c.pricePaid === highestPrice);
  const dayIndex = new Date().getDate() % topTier.length;
  const chosen = topTier[dayIndex];

  return {
    id: chosen.id,
    title: chosen.title,
    body: chosen.body,
    advertiserName: chosen.advertiserName,
    imageUrl: chosen.imageUrl,
    targetUrl: chosen.targetUrl,
  };
}

function buildDailyDigestEmailHtml(opts: {
  articles: DailyDigestArticle[];
  sponsoredAd?: DailyDigestAd | null;
  dateLabel: string;
  unsubscribeUrl: string;
  siteUrl: string;
}): string {
  const [hero, ...secondary] = opts.articles;
  const safeSiteUrl = escapeXml(opts.siteUrl);
  const safeLogoUrl = escapeXml(`${opts.siteUrl}/logo-ipiranga.png`);
  const safeUnsubUrl = escapeXml(opts.unsubscribeUrl);
  const safeDate = escapeXml(opts.dateLabel);
  const preheaderText = hero
    ? escapeXml(`${hero.title} — e mais destaques desta manhã no Diário do Ipiranga.`)
    : 'Confira as principais notícias do dia no Diário do Ipiranga.';

  const heroHtml = hero
    ? `<tr>
        <td style="padding:18px 16px 14px 16px;">
          ${
            hero.imageUrl
              ? `<a href="${escapeXml(hero.articleUrl)}" style="display:block;text-decoration:none;">
            <img src="${escapeXml(hero.imageUrl)}" alt="${escapeXml(
                  hero.title
                )}" width="568" style="width:100%;max-width:568px;height:auto;display:block;border:1px solid #cbd5e1;" />
          </a>`
              : ''
          }
          <div style="${
            hero.imageUrl ? 'margin-top:12px;' : ''
          }font-family:Arial,Helvetica,sans-serif;font-size:11px;font-weight:bold;letter-spacing:0.1em;text-transform:uppercase;color:#1e3a5f;">
            ${escapeXml(hero.category)} • Manchete do dia
          </div>
          <h2 style="margin:6px 0 10px 0;font-family:Georgia,'Times New Roman',serif;font-size:22px;line-height:1.25;color:#0f2342;">
            <a href="${escapeXml(hero.articleUrl)}" style="color:#0f2342;text-decoration:none;">
              ${escapeXml(hero.title)}
            </a>
          </h2>
          ${
            hero.summary
              ? `<p style="margin:0 0 16px 0;font-family:Georgia,'Times New Roman',serif;font-size:15px;line-height:1.55;color:#1e293b;">${escapeXml(
                  hero.summary
                )}</p>`
              : ''
          }
          <a href="${escapeXml(
            hero.articleUrl
          )}" style="display:block;background-color:#0f2342;color:#fdfbf3;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:bold;letter-spacing:0.06em;text-transform:uppercase;text-align:center;text-decoration:none;padding:13px 16px;">
            Ler matéria completa →
          </a>
        </td>
      </tr>`
    : '';

  const secondaryHtml = secondary
    .map(
      (art) => `<tr>
        <td style="padding:16px;border-top:1px solid #cbd5e1;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
            ${
              art.imageUrl
                ? `<tr>
              <td style="padding-bottom:10px;">
                <a href="${escapeXml(art.articleUrl)}" style="display:block;text-decoration:none;">
                  <img src="${escapeXml(art.imageUrl)}" alt="${escapeXml(
                    art.title
                  )}" width="568" style="width:100%;max-width:568px;height:auto;display:block;border:1px solid #cbd5e1;" />
                </a>
              </td>
            </tr>`
                : ''
            }
            <tr>
              <td>
                <div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;font-weight:bold;letter-spacing:0.08em;text-transform:uppercase;color:#1e3a5f;">
                  ${escapeXml(art.category)}
                </div>
                <h3 style="margin:4px 0 8px 0;font-family:Georgia,'Times New Roman',serif;font-size:18px;line-height:1.28;color:#0f2342;">
                  <a href="${escapeXml(art.articleUrl)}" style="color:#0f2342;text-decoration:none;">
                    ${escapeXml(art.title)}
                  </a>
                </h3>
                ${
                  art.summary
                    ? `<p style="margin:0 0 12px 0;font-family:Georgia,'Times New Roman',serif;font-size:14px;line-height:1.5;color:#334155;">${escapeXml(
                        art.summary
                      )}</p>`
                    : ''
                }
                <a href="${escapeXml(
                  art.articleUrl
                )}" style="display:inline-block;background-color:#ffffff;border:1px solid #0f2342;color:#0f2342;font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:bold;letter-spacing:0.05em;text-transform:uppercase;text-decoration:none;padding:10px 14px;">
                  Ler notícia →
                </a>
              </td>
            </tr>
          </table>
        </td>
      </tr>`
    )
    .join('');

  const adHtml = opts.sponsoredAd
    ? `<tr>
        <td style="padding:14px 16px;border-top:2px solid #0f2342;border-bottom:2px solid #0f2342;background-color:#f4efe2;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#ffffff;border:1px solid #cbd5e1;">
            <tr>
              <td style="padding:12px 14px 8px 14px;font-family:Arial,Helvetica,sans-serif;font-size:10px;font-weight:bold;letter-spacing:0.12em;text-transform:uppercase;color:#1e3a5f;">
                Publicidade • Destaque do dia${
                  opts.sponsoredAd.advertiserName
                    ? ` — ${escapeXml(opts.sponsoredAd.advertiserName)}`
                    : ''
                }
              </td>
            </tr>
            <tr>
              <td style="padding:0 14px 10px 14px;">
                <a href="${escapeXml(opts.sponsoredAd.targetUrl)}" style="display:block;text-decoration:none;">
                  <img src="${escapeXml(opts.sponsoredAd.imageUrl)}" alt="${escapeXml(
        opts.sponsoredAd.title
      )}" width="540" style="width:100%;max-width:540px;height:auto;display:block;border:0;" />
                </a>
              </td>
            </tr>
            <tr>
              <td style="padding:0 14px 14px 14px;">
                <h3 style="margin:0 0 6px 0;font-family:Georgia,'Times New Roman',serif;font-size:18px;line-height:1.28;color:#0f2342;">
                  <a href="${escapeXml(opts.sponsoredAd.targetUrl)}" style="color:#0f2342;text-decoration:none;">
                    ${escapeXml(opts.sponsoredAd.title)}
                  </a>
                </h3>
                ${
                  opts.sponsoredAd.body
                    ? `<p style="margin:0 0 12px 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#334155;">${escapeXml(
                        opts.sponsoredAd.body
                      )}</p>`
                    : ''
                }
                <a href="${escapeXml(
                  opts.sponsoredAd.targetUrl
                )}" style="display:block;background-color:#1e3a5f;color:#fdfbf3;font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:bold;letter-spacing:0.06em;text-transform:uppercase;text-align:center;text-decoration:none;padding:11px 14px;">
                  Conferir oferta →
                </a>
              </td>
            </tr>
          </table>
        </td>
      </tr>`
    : '';

  return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="x-apple-disable-message-reformatting" />
    <title>Principais notícias do dia — Diário do Ipiranga</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4efe2;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
      ${preheaderText}
    </div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4efe2;padding:10px 6px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#fdfbf3;border:1px solid #0f2342;">
            <tr>
              <td style="padding:8px 16px;border-bottom:1px solid #cbd5e1;font-family:Georgia,'Times New Roman',serif;font-size:12px;font-style:italic;color:#1e3a5f;text-align:center;">
                Ed. 8h • ${safeDate}
              </td>
            </tr>
            <tr>
              <td style="padding:16px;text-align:center;border-bottom:4px double #0f2342;background-color:#fdfbf3;">
                <a href="${safeSiteUrl}" style="text-decoration:none;color:#0f2342;display:inline-block;">
                  <img src="${safeLogoUrl}" alt="Diário do Ipiranga" width="40" style="width:40px;height:auto;vertical-align:middle;border:0;margin-right:10px;" />
                  <span style="font-family:Georgia,'Times New Roman',serif;font-size:23px;font-weight:bold;letter-spacing:-0.01em;color:#0f2342;vertical-align:middle;">
                    Diário do Ipiranga
                  </span>
                </a>
                <div style="margin-top:6px;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#475569;">
                  Notícias quentinhas todo dia às 8h
                </div>
              </td>
            </tr>
            ${heroHtml}
            ${adHtml}
            ${secondaryHtml}
            <tr>
              <td style="padding:18px 16px;border-top:2px solid #0f2342;background-color:#f4efe2;text-align:center;">
                <a href="${safeSiteUrl}" style="display:inline-block;background-color:#0f2342;color:#fdfbf3;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:bold;letter-spacing:0.06em;text-transform:uppercase;text-decoration:none;padding:12px 22px;">
                  Acessar o portal completo
                </a>
              </td>
            </tr>
            <tr>
              <td style="background-color:#0f2342;padding:18px 16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#fdfbf3;text-align:center;">
                © Diário do Ipiranga — Resumo diário de notícias do bairro.<br />
                Siga no X: <a href="https://x.com/diarioipiranga" style="color:#fcd34d;text-decoration:underline;font-weight:bold;">@diarioipiranga</a><br />
                <a href="${safeUnsubUrl}" style="color:#fdfbf3;text-decoration:underline;display:inline-block;padding:6px 4px;">
                  Cancelar inscrição (descadastrar)
                </a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

async function assertAdminRequest(req: Request): Promise<admin.auth.DecodedIdToken> {
  const decoded = await verifyBearerUser(req);
  if (decoded.email?.toLowerCase() !== ADMIN_EMAIL) {
    throw new Error('FORBIDDEN');
  }
  return decoded;
}

async function handleNewsletterSubscribe(req: Request, res: Response): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método não permitido.' });
    return;
  }

  // Campo honeypot anti-bot: se preenchido, ignora silenciosamente
  if (typeof req.body?.website === 'string' && req.body.website.trim().length > 0) {
    res.status(200).json({
      ok: true,
      pending: true,
      message:
        'Enviamos um link de confirmação para o seu e-mail. Clique nele para ativar sua assinatura!',
    });
    return;
  }

  const email = normalizeSubscriberEmail(req.body?.email);
  if (!email) {
    res.status(400).json({ error: 'Informe um e-mail válido.' });
    return;
  }

  const name =
    typeof req.body?.name === 'string'
      ? req.body.name.trim().slice(0, 80)
      : '';
  const nowIso = new Date().toISOString();
  const docId = getSubscriberDocId(email);
  const docRef = db.collection('newsletter_subscribers').doc(docId);
  const existing = await docRef.get();
  const existingData = existing.data() || {};

  if (existing.exists && existingData.status === 'active') {
    res.status(200).json({
      ok: true,
      alreadyActive: true,
      email,
      message: 'Este e-mail já está inscrito e ativo na newsletter!',
    });
    return;
  }

  const resolvedName = name || String(existingData.name || '');

  await docRef.set(
    {
      email,
      name: resolvedName,
      status: 'pending',
      source: 'site',
      updatedAt: nowIso,
      ...(existing.exists ? {} : { createdAt: nowIso }),
    },
    { merge: true }
  );

  const origin = getRequestOrigin(req);
  const confirmUrl = `${origin}/api/newsletter/confirm?email=${encodeURIComponent(
    email
  )}&token=${encodeURIComponent(createConfirmToken(email))}`;

  const resend = getResendClient();
  const { error } = await resend.emails.send({
    from: getNewsletterFrom(),
    to: [email],
    subject: 'Confirme sua inscrição no Diário do Ipiranga',
    html: buildConfirmSubscriptionEmailHtml({
      name: resolvedName || undefined,
      confirmUrl,
      siteUrl: origin,
    }),
  });

  if (error) {
    res.status(502).json({
      error: 'Não foi possível enviar o e-mail de confirmação. Tente novamente.',
    });
    return;
  }

  res.status(200).json({
    ok: true,
    pending: true,
    email,
    message:
      'Enviamos um e-mail de confirmação para você! Abra sua caixa de entrada e clique no botão para ativar.',
  });
}

async function handleNewsletterConfirm(req: Request, res: Response): Promise<void> {
  const email = normalizeSubscriberEmail(req.query.email);
  const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  const origin = getRequestOrigin(req);

  if (!email || !token || !verifyConfirmToken(email, token)) {
    res.status(400).setHeader('Content-Type', 'text/html; charset=utf-8').send(
      '<!doctype html><html lang="pt-BR"><body style="font-family:Georgia,serif;background:#fdfbf3;color:#0f2342;padding:48px 20px;text-align:center;"><h2>Link de confirmação inválido</h2><p>Não foi possível validar sua solicitação. Tente se cadastrar novamente no site.</p></body></html>'
    );
    return;
  }

  const nowIso = new Date().toISOString();
  const docId = getSubscriberDocId(email);
  const docRef = db.collection('newsletter_subscribers').doc(docId);
  const existing = await docRef.get();
  const name = String(existing.data()?.name || '');

  await docRef.set(
    {
      email,
      name,
      status: 'active',
      confirmedAt: nowIso,
      updatedAt: nowIso,
      ...(existing.exists ? {} : { createdAt: nowIso }),
    },
    { merge: true }
  );

  try {
    const resend = getResendClient();
    const { error: createError } = await resend.contacts.create({
      email,
      firstName: name || undefined,
      unsubscribed: false,
    });
    if (createError) {
      await resend.contacts.update({
        email,
        firstName: name || undefined,
        unsubscribed: false,
      });
    }
  } catch (err) {
    console.warn('Aviso ao sincronizar contato confirmado no Resend:', err);
  }

  res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(
    `<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1.0" /><title>Inscrição confirmada — Diário do Ipiranga</title></head><body style="font-family:Georgia,serif;background:#fdfbf3;color:#0f2342;padding:48px 20px;text-align:center;"><div style="max-width:480px;margin:0 auto;border:1px solid #0f2342;padding:28px 20px;background:#ffffff;"><img src="${escapeXml(
      `${origin}/logo-ipiranga.png`
    )}" alt="Diário do Ipiranga" width="44" style="margin-bottom:12px;" /><h2 style="margin:0 0 10px 0;">Inscrição confirmada!</h2><p style="font-size:15px;line-height:1.5;color:#334155;">O e-mail <strong>${escapeXml(
      email
    )}</strong> foi ativado. Você receberá as principais notícias do dia às 8h.</p><a href="${escapeXml(
      origin
    )}" style="display:inline-block;margin-top:14px;background:#0f2342;color:#fdfbf3;font-family:Arial,sans-serif;font-size:13px;font-weight:bold;text-decoration:none;padding:12px 20px;text-transform:uppercase;">Ir para o jornal</a></div></body></html>`
  );
}

async function handleNewsletterUnsubscribe(req: Request, res: Response): Promise<void> {
  const email = normalizeSubscriberEmail(req.query.email);
  const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';

  if (!email || !token || !verifyUnsubscribeToken(email, token)) {
    res.status(400).setHeader('Content-Type', 'text/html; charset=utf-8').send(
      '<!doctype html><html lang="pt-BR"><body style="font-family:Arial,sans-serif;padding:40px;text-align:center;"><h2>Link inválido ou expirado</h2><p>Não foi possível validar sua solicitação de descadastro.</p></body></html>'
    );
    return;
  }

  const docId = getSubscriberDocId(email);
  await db.collection('newsletter_subscribers').doc(docId).set(
    {
      email,
      status: 'unsubscribed',
      unsubscribedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );

  try {
    const resend = getResendClient();
    await resend.contacts.update({
      email,
      unsubscribed: true,
    });
  } catch (err) {
    console.warn('Aviso ao descadastrar contato no Resend:', err);
  }

  res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(
    `<!doctype html><html lang="pt-BR"><body style="font-family:Georgia,serif;background:#fdfbf3;color:#0f2342;padding:48px 20px;text-align:center;"><h2>Inscrição cancelada</h2><p>O e-mail <strong>${escapeXml(
      email
    )}</strong> foi removido da newsletter do Diário do Ipiranga.</p></body></html>`
  );
}

async function handleNewsletterList(req: Request, res: Response): Promise<void> {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Método não permitido.' });
    return;
  }

  try {
    await assertAdminRequest(req);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    res.status(msg === 'FORBIDDEN' ? 403 : 401).json({
      error: msg === 'FORBIDDEN' ? 'Acesso restrito ao administrador.' : 'Não autenticado.',
    });
    return;
  }

  const [subsSnap, campaignsSnap] = await Promise.all([
    db.collection('newsletter_subscribers').orderBy('updatedAt', 'desc').limit(200).get(),
    db.collection('newsletter_campaigns').orderBy('sentAt', 'desc').limit(20).get(),
  ]);

  let activeCount = 0;
  let pendingCount = 0;
  let unsubscribedCount = 0;
  const subscribers = subsSnap.docs.map((d) => {
    const data = d.data();
    const rawStatus = String(data.status || 'active');
    const status =
      rawStatus === 'unsubscribed'
        ? 'unsubscribed'
        : rawStatus === 'pending'
          ? 'pending'
          : 'active';
    if (status === 'active') activeCount += 1;
    else if (status === 'pending') pendingCount += 1;
    else unsubscribedCount += 1;
    return {
      id: d.id,
      email: String(data.email || ''),
      name: String(data.name || ''),
      status,
      createdAt: String(data.createdAt || data.updatedAt || ''),
    };
  });

  const campaigns = campaignsSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      subject: String(data.subject || ''),
      title: String(data.title || ''),
      sentCount: Number(data.sentCount || 0),
      mode: String(data.mode || 'broadcast'),
      sentAt: String(data.sentAt || ''),
    };
  });

  res.status(200).json({
    activeCount,
    pendingCount,
    unsubscribedCount,
    subscribers,
    campaigns,
  });
}

async function handleNewsletterSend(req: Request, res: Response): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método não permitido.' });
    return;
  }

  let adminUser: admin.auth.DecodedIdToken;
  try {
    adminUser = await assertAdminRequest(req);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    res.status(msg === 'FORBIDDEN' ? 403 : 401).json({
      error: msg === 'FORBIDDEN' ? 'Acesso restrito ao administrador.' : 'Não autenticado.',
    });
    return;
  }

  const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : '';
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
  const testEmail = normalizeSubscriberEmail(req.body?.testEmail);

  if (!subject || !title || !content) {
    res.status(400).json({ error: 'Preencha assunto, título e conteúdo da newsletter.' });
    return;
  }

  const resend = getResendClient();
  const from = getNewsletterFrom();
  const origin = getRequestOrigin(req);

  if (testEmail) {
    const unsubUrl = `${origin}/api/newsletter/unsubscribe?email=${encodeURIComponent(
      testEmail
    )}&token=${encodeURIComponent(createUnsubscribeToken(testEmail))}`;

    const { data, error } = await resend.emails.send({
      from,
      to: [testEmail],
      subject: `[TESTE] ${subject}`,
      html: buildNewsletterEmailHtml({
        title,
        content,
        unsubscribeUrl: unsubUrl,
        siteUrl: origin,
      }),
    });

    if (error) {
      res.status(502).json({ error: error.message || 'Falha ao enviar e-mail de teste.' });
      return;
    }

    res.status(200).json({
      ok: true,
      mode: 'test',
      sentCount: 1,
      id: data?.id || null,
    });
    return;
  }

  const activeSnap = await db
    .collection('newsletter_subscribers')
    .where('status', '==', 'active')
    .get();

  const recipients = activeSnap.docs
    .map((d) => normalizeSubscriberEmail(d.data().email))
    .filter(Boolean);

  if (recipients.length === 0) {
    res.status(400).json({ error: 'Não há assinantes ativos para receber a newsletter.' });
    return;
  }

  let sentCount = 0;
  for (let i = 0; i < recipients.length; i += 100) {
    const chunk = recipients.slice(i, i + 100);
    const payload = chunk.map((email) => {
      const unsubUrl = `${origin}/api/newsletter/unsubscribe?email=${encodeURIComponent(
        email
      )}&token=${encodeURIComponent(createUnsubscribeToken(email))}`;

      return {
        from,
        to: [email],
        subject,
        html: buildNewsletterEmailHtml({
          title,
          content,
          unsubscribeUrl: unsubUrl,
          siteUrl: origin,
        }),
      };
    });

    const { error } = await resend.batch.send(payload);
    if (error) {
      res.status(502).json({
        error: `Erro ao disparar lote (${sentCount} enviados até agora): ${error.message}`,
      });
      return;
    }
    sentCount += chunk.length;
  }

  await db.collection('newsletter_campaigns').add({
    subject,
    title,
    sentCount,
    mode: 'broadcast',
    sentBy: adminUser.email || ADMIN_EMAIL,
    sentAt: new Date().toISOString(),
  });

  res.status(200).json({
    ok: true,
    mode: 'broadcast',
    sentCount,
  });
}

async function dispatchDailyDigest(opts: {
  siteUrl: string;
  testEmail?: string;
  sentBy: string;
  mode: 'test' | 'daily_manual' | 'scheduled_daily';
  skipDuplicateDayCheck?: boolean;
}): Promise<{ ok: boolean; skippedReason?: string; sentCount: number; articlesCount: number }> {
  const dateKey = getSaoPauloDateKey();
  const dateLabel = getSaoPauloFormattedDate();

  if (opts.mode === 'scheduled_daily' && !opts.skipDuplicateDayCheck) {
    const existingSnap = await db
      .collection('newsletter_campaigns')
      .where('dateKey', '==', dateKey)
      .where('sentBy', '==', opts.sentBy)
      .limit(1)
      .get();
    if (!existingSnap.empty) {
      return {
        ok: true,
        skippedReason: `Edição ${opts.sentBy} de ${dateKey} já foi enviada hoje.`,
        sentCount: 0,
        articlesCount: 0,
      };
    }
  }

  const [articles, sponsoredAd] = await Promise.all([
    getTopDailyArticles(opts.siteUrl, 5),
    getFeaturedNewsletterAd(opts.siteUrl),
  ]);
  if (articles.length === 0) {
    return {
      ok: false,
      skippedReason: 'Nenhuma matéria publicada encontrada para montar a edição.',
      sentCount: 0,
      articlesCount: 0,
    };
  }

  const resend = getResendClient();
  const from = getNewsletterFrom();
  const subject = `Diário do Ipiranga • Destaques de ${dateLabel}`;

  if (opts.testEmail) {
    const unsubUrl = `${opts.siteUrl}/api/newsletter/unsubscribe?email=${encodeURIComponent(
      opts.testEmail
    )}&token=${encodeURIComponent(createUnsubscribeToken(opts.testEmail))}`;

    const { error } = await resend.emails.send({
      from,
      to: [opts.testEmail],
      subject: `[TESTE] ${subject}`,
      html: buildDailyDigestEmailHtml({
        articles,
        sponsoredAd,
        dateLabel,
        unsubscribeUrl: unsubUrl,
        siteUrl: opts.siteUrl,
      }),
    });

    if (error) {
      throw new Error(error.message || 'Falha ao enviar resumo de teste.');
    }

    return { ok: true, sentCount: 1, articlesCount: articles.length };
  }

  const activeSnap = await db
    .collection('newsletter_subscribers')
    .where('status', '==', 'active')
    .get();

  const recipients = activeSnap.docs
    .map((d) => normalizeSubscriberEmail(d.data().email))
    .filter(Boolean);

  if (recipients.length === 0) {
    return {
      ok: false,
      skippedReason: 'Não há assinantes ativos para receber o resumo.',
      sentCount: 0,
      articlesCount: articles.length,
    };
  }

  let sentCount = 0;
  for (let i = 0; i < recipients.length; i += 100) {
    const chunk = recipients.slice(i, i + 100);
    const payload = chunk.map((email) => {
      const unsubUrl = `${opts.siteUrl}/api/newsletter/unsubscribe?email=${encodeURIComponent(
        email
      )}&token=${encodeURIComponent(createUnsubscribeToken(email))}`;

      return {
        from,
        to: [email],
        subject,
        html: buildDailyDigestEmailHtml({
          articles,
          sponsoredAd,
          dateLabel,
          unsubscribeUrl: unsubUrl,
          siteUrl: opts.siteUrl,
        }),
      };
    });

    const { error } = await resend.batch.send(payload);
    if (error) {
      throw new Error(
        `Erro ao disparar lote (${sentCount} enviados até agora): ${error.message}`
      );
    }
    sentCount += chunk.length;
  }

  await db.collection('newsletter_campaigns').add({
    subject,
    title: `Principais notícias de ${dateLabel}`,
    articlesCount: articles.length,
    sentCount,
    mode: opts.mode,
    dateKey,
    sentBy: opts.sentBy,
    sentAt: new Date().toISOString(),
  });

  return { ok: true, sentCount, articlesCount: articles.length };
}

async function handleNewsletterSendDaily(req: Request, res: Response): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método não permitido.' });
    return;
  }

  let adminUser: admin.auth.DecodedIdToken;
  try {
    adminUser = await assertAdminRequest(req);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    res.status(msg === 'FORBIDDEN' ? 403 : 401).json({
      error: msg === 'FORBIDDEN' ? 'Acesso restrito ao administrador.' : 'Não autenticado.',
    });
    return;
  }

  const testEmail = normalizeSubscriberEmail(req.body?.testEmail);
  const siteUrl = getRequestOrigin(req);

  const result = await dispatchDailyDigest({
    siteUrl,
    testEmail: testEmail || undefined,
    sentBy: adminUser.email || ADMIN_EMAIL,
    mode: testEmail ? 'test' : 'daily_manual',
  });

  if (!result.ok) {
    res.status(400).json({ error: result.skippedReason || 'Falha no disparo diário.' });
    return;
  }

  res.status(200).json({
    ok: true,
    mode: testEmail ? 'test' : 'daily_manual',
    sentCount: result.sentCount,
    articlesCount: result.articlesCount,
  });
}

function getSaoPauloHour(): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const hourStr = parts.find((p) => p.type === 'hour')?.value || '0';
  const parsed = Number.parseInt(hourStr, 10);
  return Number.isFinite(parsed) ? parsed % 24 : 0;
}

async function runScheduledNewsletterSlot(hour: number): Promise<void> {
  const settingsSnap = await db.collection('settings').doc('newspaper').get();
  const rawHours = settingsSnap.data()?.newsletterScheduleHours;
  const enabledHours: number[] = Array.isArray(rawHours)
    ? rawHours
        .map((h) => Number(h))
        .filter((h) => Number.isInteger(h) && h >= 0 && h <= 23)
    : [8];
  const label = `${String(hour).padStart(2, '0')}h`;

  if (!enabledHours.includes(hour)) {
    console.log(`Newsletter ${label} não configurada para este horário. Pulando.`);
    return;
  }

  const configuredBase = process.env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, '');
  const siteUrl =
    configuredBase && configuredBase.startsWith('https://')
      ? configuredBase
      : 'https://diariodoipiranga.online';

  const result = await dispatchDailyDigest({
    siteUrl,
    sentBy: `scheduler:${label}`,
    mode: 'scheduled_daily',
  });

  console.log(`Resultado dailyNewsletter (${label}):`, result);
}

export const dailyNewsletterHourly = onSchedule(
  {
    schedule: '0 * * * *',
    timeZone: 'America/Sao_Paulo',
    region: 'us-central1',
  },
  async () => runScheduledNewsletterSlot(getSaoPauloHour())
);

export const api = onRequest({ region: 'us-central1', cors: true }, async (req, res) => {
  const route = normalizeRoutePath(req.path || '/');

  try {
    if (route === '/sitemap.xml') {
      await handleSitemap(req, res);
      return;
    }

    if (route === '/rss.xml' || route === '/feed.xml') {
      await handleRssFeed(req, res);
      return;
    }

    if (route.startsWith('/noticia/')) {
      await handleArticlePageMeta(req, res, route);
      return;
    }

    if (route.startsWith('/anuncio/')) {
      await handleAdPageMeta(req, res, route);
      return;
    }

    if (route === '/payment/create') {
      await handleCreatePayment(req, res);
      return;
    }

    if (route === '/payment/webhook') {
      await handleWebhook(req, res);
      return;
    }

    if (route === '/payment/status') {
      await handlePaymentStatus(req, res);
      return;
    }

    if (route === '/newsletter/subscribe') {
      await handleNewsletterSubscribe(req, res);
      return;
    }

    if (route === '/newsletter/confirm') {
      await handleNewsletterConfirm(req, res);
      return;
    }

    if (route === '/newsletter/unsubscribe') {
      await handleNewsletterUnsubscribe(req, res);
      return;
    }

    if (route === '/newsletter/subscribers') {
      await handleNewsletterList(req, res);
      return;
    }

    if (route === '/newsletter/send') {
      await handleNewsletterSend(req, res);
      return;
    }

    if (route === '/newsletter/send-daily') {
      await handleNewsletterSendDaily(req, res);
      return;
    }

    res.status(404).json({ error: 'Rota não encontrada.' });
  } catch (err) {
    console.error('Erro inesperado na API:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro interno do servidor.',
    });
  }
});
