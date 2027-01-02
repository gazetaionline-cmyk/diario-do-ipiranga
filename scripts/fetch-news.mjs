/**
 * Robô automático de notícias regionais do Diário do Ipiranga.
 * - Prioriza feeds RSS diretos com foto jornalística real (G1 SP, Economia, Pop & Arte, ge, Tecnologia)
 *   + busca hiperlocal do Ipiranga no Google News;
 * - Reescreve com Gemini API em texto original;
 * - Se a matéria não tiver foto real, tenta gerar uma imagem editorial via Gemini Image
 *   e salva no Firebase Storage (sem usar fotos genéricas desconexas).
 */
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

const FEEDS = [
  {
    category: 'Cidade',
    sourceName: 'G1 São Paulo',
    url: 'https://g1.globo.com/rss/g1/sp/sao-paulo/',
  },
  {
    category: 'Cidade',
    sourceName: 'Google News • Ipiranga',
    url: 'https://news.google.com/rss/search?q=Ipiranga+S%C3%A3o+Paulo&hl=pt-BR&gl=BR&ceid=BR:pt-419',
  },
  {
    category: 'Economia',
    sourceName: 'G1 Economia',
    url: 'https://g1.globo.com/rss/g1/economia/',
  },
  {
    category: 'Cultura',
    sourceName: 'G1 Pop & Arte',
    url: 'https://g1.globo.com/rss/g1/pop-arte/',
  },
  {
    category: 'Esportes',
    sourceName: 'ge.globo',
    url: 'https://ge.globo.com/rss/ge/',
  },
  {
    category: 'Tecnologia',
    sourceName: 'G1 Tecnologia',
    url: 'https://g1.globo.com/rss/g1/tecnologia/',
  },
];

const CATEGORIES = ['Cidade', 'Economia', 'Cultura', 'Esportes', 'Tecnologia'];
const MAX_NEW_PER_RUN = 5;

function decodeXml(str, preserveLineBreaks = false) {
  let text = str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');

  if (preserveLineBreaks) {
    text = text
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(?:p|div|li|h[1-6]|blockquote|tr)>/gi, '\n')
      .replace(/<li[^>]*>/gi, '- ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n[ \t]+/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return text;
  }

  return text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractRssMediaUrl(block) {
  const mediaMatch =
    block.match(/<media:content[^>]+url=["']([^"']+)["']/i) ||
    block.match(/<enclosure[^>]+url=["']([^"']+)["']/i);
  if (mediaMatch?.[1]?.startsWith('http')) return mediaMatch[1];

  const descRaw = (block.match(/<description>([\s\S]*?)<\/description>/) || [])[1] || '';
  const imgMatch = descRaw.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (imgMatch?.[1]?.startsWith('http')) return imgMatch[1];

  return '';
}

function parseRssItems(xml, feed) {
  const items = [];
  const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
  for (const block of itemMatches.slice(0, 6)) {
    const rawTitle = decodeXml((block.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '');
    const link = decodeXml((block.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '');
    const desc = decodeXml(
      (block.match(/<description>([\s\S]*?)<\/description>/) || [])[1] || '',
      true
    );
    const pubDate = decodeXml((block.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || '');
    const rssImage = extractRssMediaUrl(block);

    if (!rawTitle || !link) continue;
    const parts = rawTitle.split(' - ');
    const isGoogleNews = feed.url.includes('news.google.com');
    const sourceName =
      isGoogleNews && parts.length > 1
        ? parts[parts.length - 1].trim()
        : feed.sourceName;
    const title =
      isGoogleNews && parts.length > 1
        ? parts.slice(0, -1).join(' - ').trim()
        : rawTitle;

    items.push({
      title,
      link,
      description: desc,
      pubDate,
      sourceName,
      category: feed.category,
      rssImage,
    });
  }
  return items;
}

async function tryExtractOgImage(url) {
  if (!url || url.includes('news.google.com')) return '';
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    clearTimeout(timer);
    if (!res.ok) return '';
    const html = await res.text();
    const match =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
    const found = match?.[1] || '';
    return found.startsWith('http') ? found : '';
  } catch {
    return '';
  }
}

async function generateArticleImageWithGemini(title, category, apiKey, bucket) {
  if (!apiKey || !bucket) return '';
  try {
    const prompt = `Crie uma imagem jornalística editorial fotorrealista, sem nenhum texto escrito na imagem, representando a seguinte notícia de ${category}: "${title}".`;
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseModalities: ['IMAGE'] },
        }),
      }
    );
    if (!res.ok) return '';
    const data = await res.json();
    const imgPart = (data?.candidates?.[0]?.content?.parts || []).find(
      (p) => p?.inlineData?.data
    );
    if (!imgPart?.inlineData?.data) return '';

    const mimeType = imgPart.inlineData.mimeType || 'image/png';
    const ext = mimeType.includes('jpeg') ? 'jpg' : 'png';
    const filePath = `articles/auto-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 7)}.${ext}`;
    const buffer = Buffer.from(imgPart.inlineData.data, 'base64');

    const file = bucket.file(filePath);
    await file.save(buffer, {
      metadata: {
        contentType: mimeType,
        cacheControl: 'public, max-age=31536000',
      },
    });
    await file.makePublic();
    return `https://storage.googleapis.com/${bucket.name}/${filePath}`;
  } catch {
    return '';
  }
}

function buildFallbackSubtitle(description, title, category) {
  const raw = (description || '').replace(/\s+/g, ' ').trim();
  if (raw && raw.toLowerCase() !== (title || '').trim().toLowerCase()) {
    if (raw.length <= 150) return raw;
    return `${raw.slice(0, 147).trimEnd()}...`;
  }
  return `Cobertura ${category} — Diário do Ipiranga`;
}

function formatFallbackContent(description, title) {
  const raw = (description || title || '').trim();
  const lines = raw
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const paragraphs = [];
  for (const line of lines) {
    if (line.length <= 260 || /^[-*•]\s+/.test(line)) {
      paragraphs.push(line);
      continue;
    }
    const sentences = line
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (let i = 0; i < sentences.length; i += 2) {
      paragraphs.push(sentences.slice(i, i + 2).join(' '));
    }
  }

  if (paragraphs.length === 0 && raw) {
    paragraphs.push(raw);
  }
  return paragraphs.join('\n\n');
}

async function rewriteWithGemini(item, apiKey) {
  const fallback = {
    title: item.title,
    subtitle: buildFallbackSubtitle(item.description, item.title, item.category),
    category: item.category,
    author: `Redação ${item.category}`,
    content: formatFallbackContent(item.description, item.title),
  };

  if (!apiKey) return fallback;

  const prompt = `Você é editor do jornal regional "Diário do Ipiranga" (São Paulo).
Reescreva a notícia abaixo em português do Brasil com texto 100% original (sem copiar frases), tom jornalístico claro, envolvente e fácil de ler (escaneável).
Escreva uma matéria completa e autossuficiente (com quem, o quê, quando, onde, números e contexto) para que o leitor entenda tudo sem precisar sair do site. NÃO mencione o nome do veículo de origem no texto nem escreva "Com informações de...".
Responda APENAS um JSON válido com as chaves:
- "title": manchete objetiva e atrativa (máx 100 caracteres)
- "subtitle": linha fina / resumo (máx 160 caracteres)
- "category": uma de: ${CATEGORIES.join(', ')}
- "content": matéria completa em 3 a 4 parágrafos curtos e bem espaçados (separados por quebra de linha dupla "\n\n"). Para deixar a leitura atrativa, use APENAS estas marcações quando fizer sentido (sem exageros):
  * <h3>Subtítulo curto</h3> em linha própria para dividir seções e guiar a leitura
  * <strong>termo</strong> para destacar fatos centrais, nomes, locais, números e datas importantes
  * <em>termo</em> para ênfase leve ou termos estrangeiros
  * <blockquote>frase de impacto ou resumo-chave</blockquote> em linha própria para destacar um ponto marcante
  * "- item" em linhas próprias caso haja uma lista de pontos, serviços ou impactos
  Não use tags como <p>, <br>, <div> ou <span>.

Título: ${item.title}
Resumo: ${item.description}`;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      }
    );
    if (!res.ok) return fallback;
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return fallback;
    const parsed = JSON.parse(text);
    const chosenCategory = CATEGORIES.includes(parsed.category)
      ? parsed.category
      : item.category;
    return {
      title: String(parsed.title || fallback.title).slice(0, 120),
      subtitle: String(parsed.subtitle || fallback.subtitle).slice(0, 180),
      category: chosenCategory,
      author: `Redação ${chosenCategory}`,
      content: String(parsed.content || fallback.content),
    };
  } catch {
    return fallback;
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
  const geminiKey = process.env.GEMINI_API_KEY || '';

  const existingSnap = await db
    .collection('articles')
    .orderBy('publishedAt', 'desc')
    .limit(120)
    .get();
  const existingUrls = new Set();
  const existingTitles = new Set();
  existingSnap.forEach((doc) => {
    const d = doc.data();
    if (d.sourceUrl) existingUrls.add(d.sourceUrl);
    if (d.title) existingTitles.add(String(d.title).toLowerCase());
  });

  const candidates = [];
  const pickedCategories = new Set();
  for (const feed of FEEDS) {
    if (pickedCategories.has(feed.category)) continue;
    try {
      const res = await fetch(feed.url, {
        headers: { 'User-Agent': 'DiarioDoIpiranga/1.0' },
      });
      if (!res.ok) continue;
      const xml = await res.text();
      const parsed = parseRssItems(xml, feed);
      const firstNew = parsed.find(
        (item) =>
          !existingUrls.has(item.link) &&
          !existingTitles.has(item.title.toLowerCase())
      );
      if (firstNew) {
        candidates.push(firstNew);
        pickedCategories.add(feed.category);
      }
    } catch {
      // Ignora falha pontual de um feed
    }
  }

  let publishedCount = 0;
  for (const item of candidates) {
    if (publishedCount >= MAX_NEW_PER_RUN) break;

    const rewritten = await rewriteWithGemini(item, geminiKey);
    const realImg = item.rssImage || (await tryExtractOgImage(item.link));
    const imageUrl =
      realImg ||
      (await generateArticleImageWithGemini(
        rewritten.title,
        rewritten.category,
        geminiKey,
        bucket
      ));

    const nowIso = new Date().toISOString();
    await db.collection('articles').add({
      ...rewritten,
      imageUrl,
      featured: false,
      publishedAt: nowIso,
      fetchedAt: nowIso,
      status: 'published',
      isAutoGenerated: true,
      sourceName: item.sourceName,
      sourceUrl: item.link,
    });

    existingUrls.add(item.link);
    publishedCount++;
    console.log(
      `Publicado [${rewritten.category}] (${imageUrl ? 'com imagem' : 'sem imagem'}): ${rewritten.title}`
    );
  }

  console.log(`Concluído. Novas notícias publicadas: ${publishedCount}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
