/**
 * Publicador automático das 3 principais notícias do dia no X (08h, 14h e 18h BRT).
 * - Suporta OAuth 2.0 (com renovação automática de refresh_token em `integrations/x_oauth`)
 *   e fallback para OAuth 1.0a;
 * - Seleciona a matéria mais relevante das últimas 24h ainda não postada (`!xTweetId`),
 *   priorizando destaque (`featured`), visualizações (`views`), presença de imagem e recência;
 * - Publica 1 matéria por execução (8h, 14h e 18h = 3 principais do dia);
 * - Registra o resultado em `social_logs` no Firestore para exibição no painel admin.
 */
import crypto from 'node:crypto';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const DEFAULT_BASE_URL = 'https://diariodoipiranga.online';
const MAX_TWEETS_PER_RUN = Math.max(
  1,
  Number.parseInt(process.env.X_MAX_TWEETS_PER_RUN || '1', 10) || 1
);
const LOOKBACK_HOURS = 24;
const X_TWEETS_ENDPOINT = 'https://api.x.com/2/tweets';
const X_OAUTH2_TOKEN_ENDPOINT = 'https://api.x.com/2/oauth2/token';

function getSaoPauloHour() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const hourStr = parts.find((p) => p.type === 'hour')?.value || '0';
  const parsed = Number.parseInt(hourStr, 10);
  return Number.isFinite(parsed) ? parsed % 24 : 0;
}

function getSlotLabel() {
  if (process.env.X_SLOT_LABEL?.trim()) {
    return process.env.X_SLOT_LABEL.trim();
  }
  return `${String(getSaoPauloHour()).padStart(2, '0')}h`;
}

function slugifyTitle(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function buildArticleUrl(id, title) {
  const baseUrl = (process.env.PUBLIC_BASE_URL || DEFAULT_BASE_URL)
    .trim()
    .replace(/\/+$/, '');
  const slug = slugifyTitle(title);
  const path = slug ? `/noticia/${slug}-${id}` : `/noticia/${id}`;
  return `${baseUrl}${path}`;
}

function percentEncode(str) {
  return encodeURIComponent(String(str)).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function buildOAuth1Header(method, url, creds) {
  const oauthParams = {
    oauth_consumer_key: creds.apiKey,
    oauth_nonce: crypto.randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
    oauth_token: creds.accessToken,
    oauth_version: '1.0',
  };

  const sortedParams = Object.keys(oauthParams)
    .sort()
    .map((k) => `${percentEncode(k)}=${percentEncode(oauthParams[k])}`)
    .join('&');

  const baseString = [
    method.toUpperCase(),
    percentEncode(url),
    percentEncode(sortedParams),
  ].join('&');

  const signingKey = `${percentEncode(creds.apiSecret)}&${percentEncode(
    creds.accessTokenSecret
  )}`;

  const signature = crypto
    .createHmac('sha1', signingKey)
    .update(baseString)
    .digest('base64');

  const headerParams = { ...oauthParams, oauth_signature: signature };
  const headerValue = Object.keys(headerParams)
    .sort()
    .map((k) => `${percentEncode(k)}="${percentEncode(headerParams[k])}"`)
    .join(', ');

  return `OAuth ${headerValue}`;
}

async function getOAuth2AccessToken(db, clientId, clientSecret) {
  const tokenRef = db.collection('integrations').doc('x_oauth');
  const snap = await tokenRef.get();
  if (!snap.exists) {
    throw new Error(
      'Documento integrations/x_oauth não encontrado. Rode scripts/x-oauth-setup.mjs uma vez.'
    );
  }

  const data = snap.data() || {};
  const expiresAtMs = data.expiresAt ? Date.parse(data.expiresAt) : 0;
  const fiveMinutesMs = 5 * 60 * 1000;

  if (data.accessToken && expiresAtMs - Date.now() > fiveMinutesMs) {
    return data.accessToken;
  }

  if (!data.refreshToken) {
    throw new Error(
      'refreshToken ausente em integrations/x_oauth. Rode scripts/x-oauth-setup.mjs novamente.'
    );
  }

  const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const body = new URLSearchParams({
    refresh_token: data.refreshToken,
    grant_type: 'refresh_token',
  });

  const res = await fetch(X_OAUTH2_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  const refreshed = await res.json().catch(() => ({}));
  if (!res.ok || !refreshed.access_token) {
    throw new Error(
      `Falha ao renovar token OAuth 2.0 do X (${res.status}): ${JSON.stringify(
        refreshed
      )}`
    );
  }

  const expiresInSec = Number(refreshed.expires_in || 7200);
  await tokenRef.set(
    {
      accessToken: refreshed.access_token,
      refreshToken: refreshed.refresh_token || data.refreshToken,
      scope: refreshed.scope || data.scope || '',
      expiresAt: new Date(Date.now() + expiresInSec * 1000).toISOString(),
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );

  return refreshed.access_token;
}

function clampTweetBody(body, maxLen = 240) {
  const clean = String(body || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

async function generateTweetCopy(article, geminiKey) {
  const categoryTag = article.category
    ? `#${String(article.category).replace(/[^a-zA-Z0-9À-ÿ]/g, '')}`
    : '';
  const fallbackBody = clampTweetBody(
    `📰 ${article.title}${article.subtitle ? ` — ${article.subtitle}` : ''} #Ipiranga ${categoryTag}`.trim(),
    240
  );

  if (!geminiKey) return fallbackBody;

  const prompt = `Você é social media do jornal "Diário do Ipiranga" (São Paulo).
Crie o texto de um post no X (Twitter) para a notícia abaixo.
Regras:
- Português do Brasil, tom jornalístico direto e informativo (sem sensacionalismo).
- Máximo de 210 caracteres (NÃO inclua o link, pois o link será adicionado depois).
- Inclua no máximo 2 hashtags curtas ao final (ex: #Ipiranga).
- Responda APENAS com o texto do post, sem aspas nem explicações.

Categoria: ${article.category || 'Cidade'}
Título: ${article.title}
Subtítulo: ${article.subtitle || ''}`;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${encodeURIComponent(
        geminiKey
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
        }),
      }
    );
    if (!res.ok) return fallbackBody;
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) return fallbackBody;
    return clampTweetBody(text.replace(/^["']|["']$/g, ''), 240);
  } catch {
    return fallbackBody;
  }
}

async function postTweet(text, authHeader) {
  const res = await fetch(X_TWEETS_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ text }),
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = payload?.detail || payload?.title || JSON.stringify(payload);
    throw new Error(`X API ${res.status}: ${detail}`);
  }
  return payload?.data?.id;
}

function rankTopArticles(items) {
  return [...items].sort((a, b) => {
    const featDiff = Number(Boolean(b.featured)) - Number(Boolean(a.featured));
    if (featDiff !== 0) return featDiff;

    const viewsDiff = Number(b.views || 0) - Number(a.views || 0);
    if (viewsDiff !== 0) return viewsDiff;

    const imgDiff = Number(Boolean(b.imageUrl)) - Number(Boolean(a.imageUrl));
    if (imgDiff !== 0) return imgDiff;

    return String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''));
  });
}

async function recordSocialLog(db, entry) {
  try {
    await db.collection('social_logs').add({
      ...entry,
      sentAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('Aviso ao gravar social_logs:', err.message);
  }
}

async function main() {
  const oauth2ClientId = process.env.X_CLIENT_ID?.trim() || '';
  const oauth2ClientSecret = process.env.X_CLIENT_SECRET?.trim() || '';

  const oauth1Creds = {
    apiKey: process.env.X_API_KEY?.trim() || '',
    apiSecret: process.env.X_API_SECRET?.trim() || '',
    accessToken: process.env.X_ACCESS_TOKEN?.trim() || '',
    accessTokenSecret: process.env.X_ACCESS_TOKEN_SECRET?.trim() || '',
  };

  const hasOAuth2 = Boolean(oauth2ClientId && oauth2ClientSecret);
  const hasOAuth1 = Boolean(
    oauth1Creds.apiKey &&
      oauth1Creds.apiSecret &&
      oauth1Creds.accessToken &&
      oauth1Creds.accessTokenSecret
  );

  if (!hasOAuth2 && !hasOAuth1) {
    console.log(
      'Credenciais do X (X_CLIENT_ID + X_CLIENT_SECRET para OAuth 2.0, ou chaves OAuth 1.0a) não configuradas. Pulando publicação no X.'
    );
    return;
  }

  const serviceAccountRaw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!serviceAccountRaw) {
    console.error('FIREBASE_SERVICE_ACCOUNT não definido. Abortando.');
    process.exit(1);
  }

  const serviceAccount = JSON.parse(serviceAccountRaw);
  if (!getApps().length) {
    initializeApp({ credential: cert(serviceAccount) });
  }

  const db = getFirestore();
  const geminiKey = process.env.GEMINI_API_KEY || '';
  const dryRun = process.env.DRY_RUN === 'true';
  const skipScheduleCheck = process.env.SKIP_SCHEDULE_CHECK === 'true';
  const currentHour = getSaoPauloHour();
  const slotLabel = getSlotLabel();

  if (!skipScheduleCheck && !dryRun) {
    const settingsSnap = await db.collection('settings').doc('newspaper').get();
    const rawSocialHours = settingsSnap.data()?.socialScheduleHours;
    const enabledHours = Array.isArray(rawSocialHours)
      ? rawSocialHours
          .map((h) => Number(h))
          .filter((h) => Number.isInteger(h) && h >= 0 && h <= 23)
      : [8, 14, 18];

    if (!enabledHours.includes(currentHour)) {
      console.log(
        `Horário atual (${slotLabel} BRT) não está nos horários configurados para redes sociais (${
          enabledHours.length > 0
            ? enabledHours.map((h) => `${String(h).padStart(2, '0')}h`).join(', ')
            : 'nenhum'
        }). Pulando.`
      );
      return;
    }
  }
  const cutoffIso = new Date(
    Date.now() - LOOKBACK_HOURS * 60 * 60 * 1000
  ).toISOString();

  const snap = await db
    .collection('articles')
    .orderBy('publishedAt', 'desc')
    .limit(40)
    .get();

  const pending = [];
  snap.forEach((doc) => {
    const data = doc.data() || {};
    if (
      data.status === 'published' &&
      !data.xTweetId &&
      typeof data.publishedAt === 'string' &&
      data.publishedAt >= cutoffIso
    ) {
      pending.push({ id: doc.id, ref: doc.ref, ...data });
    }
  });

  if (pending.length === 0) {
    console.log(`Nenhuma matéria nova pendente para publicar no X (${slotLabel}).`);
    return;
  }

  let bearerToken = '';
  if (hasOAuth2 && !dryRun) {
    bearerToken = await getOAuth2AccessToken(
      db,
      oauth2ClientId,
      oauth2ClientSecret
    );
  }

  const toPublish = rankTopArticles(pending).slice(0, MAX_TWEETS_PER_RUN);
  let postedCount = 0;

  for (const article of toPublish) {
    const url = buildArticleUrl(article.id, article.title);
    const copy = await generateTweetCopy(article, geminiKey);
    const tweetText = `${copy}\n\n${url}`;

    if (dryRun) {
      console.log(`[DRY_RUN][${slotLabel}] Tweet para ${article.id}:\n${tweetText}\n---`);
      continue;
    }

    try {
      const authHeader = hasOAuth2
        ? `Bearer ${bearerToken}`
        : buildOAuth1Header('POST', X_TWEETS_ENDPOINT, oauth1Creds);
      const tweetId = await postTweet(tweetText, authHeader);
      if (tweetId) {
        await article.ref.update({
          xTweetId: tweetId,
          xPostedAt: new Date().toISOString(),
        });
        await recordSocialLog(db, {
          channel: 'x',
          title: article.title,
          category: article.category || '',
          articleId: article.id,
          articleUrl: url,
          externalId: tweetId,
          externalUrl: `https://x.com/i/status/${tweetId}`,
          slotLabel,
          status: 'sent',
          errorMessage: '',
        });
        postedCount++;
        console.log(`Publicado no X [${slotLabel}] (${tweetId}): ${article.title}`);
      }
    } catch (err) {
      await recordSocialLog(db, {
        channel: 'x',
        title: article.title,
        category: article.category || '',
        articleId: article.id,
        articleUrl: url,
        externalId: '',
        externalUrl: '',
        slotLabel,
        status: 'error',
        errorMessage: err.message,
      });
      console.error(`Falha ao publicar artigo ${article.id} no X:`, err.message);
    }
  }

  console.log(`Concluído [${slotLabel}]. Tweets publicados nesta execução: ${postedCount}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
