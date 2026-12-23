/**
 * Rotina automática de vencimento e limpeza de anúncios + Firebase Storage.
 * - Marca como 'expired' anúncios ativos com expiresAt vencido;
 * - Remove anúncios 'expired' há mais de 15 dias + sua imagem no Storage;
 * - Remove anúncios 'pending_payment' abandonados há mais de 48h + sua imagem no Storage.
 *
 * Variável de ambiente esperada:
 * - FIREBASE_SERVICE_ACCOUNT: JSON da conta de serviço do Firebase
 */
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

const GRACE_EXPIRED_MS = 15 * 24 * 60 * 60 * 1000;
const ABANDONED_PAYMENT_MS = 48 * 60 * 60 * 1000;

function extractStoragePathFromUrl(imageUrl, bucketName) {
  if (!imageUrl || !bucketName) return null;
  try {
    if (imageUrl.startsWith('gs://')) {
      const withoutScheme = imageUrl.slice(5);
      const slashIdx = withoutScheme.indexOf('/');
      return slashIdx >= 0 ? withoutScheme.slice(slashIdx + 1) : null;
    }
    const marker = `/v0/b/${bucketName}/o/`;
    const idx = imageUrl.indexOf(marker);
    if (idx === -1) return null;
    const encodedPath = imageUrl.slice(idx + marker.length).split('?')[0];
    return decodeURIComponent(encodedPath);
  } catch {
    return null;
  }
}

async function deleteStorageImage(bucket, imageUrl) {
  const filePath = extractStoragePathFromUrl(imageUrl, bucket.name);
  if (!filePath) return;
  try {
    await bucket.file(filePath).delete({ ignoreNotFound: true });
  } catch (err) {
    console.warn(`Aviso ao remover ${filePath} do Storage:`, err.message);
  }
}

async function main() {
  const serviceAccountRaw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!serviceAccountRaw) {
    console.error('FIREBASE_SERVICE_ACCOUNT não definido. Abortando.');
    process.exit(1);
  }

  const serviceAccount = JSON.parse(serviceAccountRaw);
  const bucketName =
    process.env.FIREBASE_STORAGE_BUCKET ||
    `${serviceAccount.project_id}.firebasestorage.app`;

  if (!getApps().length) {
    initializeApp({
      credential: cert(serviceAccount),
      storageBucket: bucketName,
    });
  }

  const db = getFirestore();
  const bucket = getStorage().bucket(bucketName);
  const now = Date.now();

  const snap = await db.collection('ads').get();
  let markedExpired = 0;
  let purgedExpired = 0;
  let purgedAbandoned = 0;

  for (const docSnap of snap.docs) {
    const ad = docSnap.data();
    const expiresMs = ad.expiresAt ? new Date(ad.expiresAt).getTime() : 0;
    const createdMs = ad.createdAt ? new Date(ad.createdAt).getTime() : 0;

    if (ad.status === 'active' && expiresMs > 0 && expiresMs <= now) {
      await docSnap.ref.update({ status: 'expired' });
      markedExpired++;
      continue;
    }

    if (
      ad.status === 'expired' &&
      expiresMs > 0 &&
      now - expiresMs >= GRACE_EXPIRED_MS
    ) {
      await deleteStorageImage(bucket, ad.imageUrl);
      await docSnap.ref.delete();
      purgedExpired++;
      continue;
    }

    if (
      ad.status === 'pending_payment' &&
      createdMs > 0 &&
      now - createdMs >= ABANDONED_PAYMENT_MS
    ) {
      await deleteStorageImage(bucket, ad.imageUrl);
      await docSnap.ref.delete();
      purgedAbandoned++;
    }
  }

  console.log(
    `Limpeza concluída — Expirados agora: ${markedExpired}, Removidos (+15d): ${purgedExpired}, Pagamentos abandonados (+48h): ${purgedAbandoned}`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
