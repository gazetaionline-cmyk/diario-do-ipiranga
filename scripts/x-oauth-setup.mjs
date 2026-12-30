/**
 * Configuração única de OAuth 2.0 do X (Twitter) para apps criados após dez/2026.
 * Uso:
 *   1) Defina X_CLIENT_ID, X_CLIENT_SECRET e FIREBASE_SERVICE_ACCOUNT no ambiente.
 *   2) Rode `node scripts/x-oauth-setup.mjs` -> abre/imprime a URL de autorização.
 *   3) Autorize no navegador e cole a URL final (ou o parâmetro `code`) quando solicitado.
 *   4) O script salva `access_token` e `refresh_token` em `integrations/x_oauth` no Firestore.
 */
import crypto from 'node:crypto';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const REDIRECT_URI = (
  process.env.X_REDIRECT_URI ||
  process.env.PUBLIC_BASE_URL ||
  'https://diariodoipiranga.online'
)
  .trim()
  .replace(/\/+$/, '');

const SCOPES = 'tweet.read tweet.write users.read offline.access';

function base64Url(buffer) {
  return buffer
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function main() {
  const clientId = process.env.X_CLIENT_ID?.trim();
  const clientSecret = process.env.X_CLIENT_SECRET?.trim();
  const serviceAccountRaw = process.env.FIREBASE_SERVICE_ACCOUNT;

  if (!clientId || !clientSecret) {
    console.error('Defina X_CLIENT_ID e X_CLIENT_SECRET no ambiente.');
    process.exit(1);
  }
  if (!serviceAccountRaw) {
    console.error('Defina FIREBASE_SERVICE_ACCOUNT no ambiente.');
    process.exit(1);
  }

  const serviceAccount = JSON.parse(serviceAccountRaw);
  if (!getApps().length) {
    initializeApp({ credential: cert(serviceAccount) });
  }
  const db = getFirestore();

  const codeVerifier = base64Url(crypto.randomBytes(32));
  const codeChallenge = base64Url(
    crypto.createHash('sha256').update(codeVerifier).digest()
  );
  const state = base64Url(crypto.randomBytes(16));

  const authUrl = new URL('https://x.com/i/oauth2/authorize');
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', REDIRECT_URI);
  authUrl.searchParams.set('scope', SCOPES);
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');

  console.log('\n1) Abra esta URL no navegador (logado na conta @diariodoipiranga):\n');
  console.log(authUrl.toString());
  console.log('\n2) Clique em "Authorize app".');
  console.log(
    `3) Você será redirecionado para ${REDIRECT_URI}/?state=...&code=...`
  );

  const rl = readline.createInterface({ input, output });
  const answer = (
    await rl.question('\nCole aqui a URL completa redirecionada (ou apenas o code): ')
  ).trim();
  rl.close();

  let code = answer;
  if (answer.startsWith('http')) {
    const parsed = new URL(answer);
    const returnedState = parsed.searchParams.get('state');
    if (returnedState && returnedState !== state) {
      throw new Error('State inválido. Tente novamente.');
    }
    code = parsed.searchParams.get('code') || '';
  }

  if (!code) {
    throw new Error('Código de autorização não encontrado.');
  }

  const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const body = new URLSearchParams({
    code,
    grant_type: 'authorization_code',
    redirect_uri: REDIRECT_URI,
    code_verifier: codeVerifier,
  });

  const tokenRes = await fetch('https://api.x.com/2/oauth2/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData.access_token || !tokenData.refresh_token) {
    throw new Error(
      `Falha ao trocar código por token (${tokenRes.status}): ${JSON.stringify(
        tokenData
      )}`
    );
  }

  const expiresInSec = Number(tokenData.expires_in || 7200);
  await db.collection('integrations').doc('x_oauth').set({
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token,
    scope: tokenData.scope || SCOPES,
    expiresAt: new Date(Date.now() + expiresInSec * 1000).toISOString(),
    updatedAt: new Date().toISOString(),
  });

  console.log('\nTokens OAuth 2.0 salvos em integrations/x_oauth no Firestore!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
