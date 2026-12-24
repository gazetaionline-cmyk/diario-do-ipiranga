/**
 * Robô automático de notícias regionais do Diário do Ipiranga.
 * Coleta feeds RSS em alta (Google News pt-BR), reescreve com Gemini API
 * e publica no Firestore evitando duplicatas.
 *
 * Variáveis de ambiente esperadas (ex.: via GitHub Actions Secrets):
 * - FIREBASE_SERVICE_ACCOUNT: JSON da conta de serviço do Firebase
 * - GEMINI_API_KEY: chave do Google AI Studio (opcional; sem ela usa resumo direto)
 */
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const TOPICS = [
  { category: 'Cidade', query: 'Ipiranga São Paulo OR Zona Sul São Paulo' },
  { category: 'Economia', query: 'Economia Brasil comércio negócios São Paulo' },
  { category: 'Cultura', query: 'Cultura eventos museus teatro São Paulo' },
  { category: 'Esportes', query: 'Esportes futebol São Paulo campeonato' },
  { category: 'Tecnologia', query: 'Tecnologia inovação inteligência artificial Brasil' },
];

const CATEGORIES = ['Cidade', 'Economia', 'Cultura', 'Esportes', 'Tecnologia'];
const MAX_NEW_PER_RUN = 5;

const CATEGORY_FALLBACK_IMAGES = {
  Cidade: [
    'https://images.unsplash.com/photo-1449824913935-59a10b8d2000?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1477959858617-67f85cf4f1df?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1519501025264-65ba15a82390?auto=format&fit=crop&w=1000&q=80',
  ],
  Economia: [
    'https://images.unsplash.com/photo-1504711434969-e33886168f5c?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1590283603385-17ffb3a7f29f?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?auto=format&fit=crop&w=1000&q=80',
  ],
  Cultura: [
    'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1518998053901-5348d3961a04?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1507676184212-d03ab07a01bf?auto=format&fit=crop&w=1000&q=80',
  ],
  Esportes: [
    'https://images.unsplash.com/photo-1461896836934-ffe607ba8211?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1517649763962-0c623066013b?auto=format&fit=crop&w=1000&q=80',
  ],
  Tecnologia: [
    'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1677442136019-21780ecad995?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&w=1000&q=80',
  ],
};

function pickFallbackImage(category, seedText) {
  const pool = CATEGORY_FALLBACK_IMAGES[category] || CATEGORY_FALLBACK_IMAGES.Cidade;
  let hash = 0;
  for (let i = 0; i < seedText.length; i++) {
    hash = (hash * 31 + seedText.charCodeAt(i)) >>> 0;
  }
  return pool[hash % pool.length];
}

async function searchTopicImage(queryText) {
  if (!queryText) return '';
  try {
    const url = `https://pt.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      queryText
    )}&gsrlimit=4&prop=pageimages&pithumbsize=1000&format=json&origin=*`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'DiarioDoIpiranga/1.0 (https://igazeta.web.app)' },
    });
    if (!res.ok) return '';
    const data = await res.json();
    const pages = Object.values(data?.query?.pages || {});
    const photo = pages.find(
      (p) =>
        p?.thumbnail?.source &&
        p.thumbnail.source.includes('/wikipedia/commons/') &&
        !/\.svg/i.test(p.thumbnail.source) &&
        !/logo/i.test(p.thumbnail.source)
    );
    return photo?.thumbnail?.source || '';
  } catch {
    return '';
  }
}

async function tryExtractOgImage(url) {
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
    if (found.startsWith('http') && !found.includes('lh3.googleusercontent.com/J6_coFbogxhRI9iM864NL_liGXvsQp2AupsKei7z0cNNfDvGUmWUy20nuUhkREQ')) {
      return found;
    }
    return '';
  } catch {
    return '';
  }
}

function decodeXml(str) {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseRssItems(xml, topic) {
  const items = [];
  const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
  for (const block of itemMatches.slice(0, 5)) {
    const rawTitle = decodeXml((block.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '');
    const link = decodeXml((block.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '');
    const desc = decodeXml((block.match(/<description>([\s\S]*?)<\/description>/) || [])[1] || '');
    const pubDate = decodeXml((block.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || '');

    if (!rawTitle || !link) continue;
    const parts = rawTitle.split(' - ');
    const sourceName = parts.length > 1 ? parts[parts.length - 1].trim() : 'Google News';
    const title = parts.length > 1 ? parts.slice(0, -1).join(' - ').trim() : rawTitle;

    items.push({ title, link, description: desc, pubDate, sourceName, topic });
  }
  return items;
}

async function rewriteWithGemini(item, apiKey) {
  const fallback = {
    title: item.title,
    subtitle: `Cobertura ${item.topic} — Fonte: ${item.sourceName}`,
    category: item.topic,
    author: `Redação Auto • ${item.sourceName}`,
    content: `${item.description || item.title}\n\nCom informações de ${item.sourceName}.`,
    imageQuery: item.title.split(' ').slice(0, 5).join(' '),
  };

  if (!apiKey) return fallback;

  const prompt = `Você é editor do jornal regional "Diário do Ipiranga" (São Paulo).
Reescreva a notícia abaixo em português do Brasil com texto 100% original (sem copiar frases), tom jornalístico claro e objetivo.
Responda APENAS um JSON válido com as chaves: "title", "subtitle", "category" (uma de: ${CATEGORIES.join(', ')}), "content" (2 a 3 parágrafos curtos terminando com "Com informações de ${item.sourceName}."), "imageQuery" (2 a 4 palavras em português do assunto principal para buscar uma foto real, ex: "Museu do Ipiranga", "Motocicleta trânsito São Paulo", "Porto de Santos exportação", "Estádio de futebol").

Título: ${item.title}
Resumo: ${item.description}
Fonte: ${item.sourceName}`;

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
    return {
      title: String(parsed.title || fallback.title).slice(0, 120),
      subtitle: String(parsed.subtitle || fallback.subtitle).slice(0, 180),
      category: CATEGORIES.includes(parsed.category) ? parsed.category : item.topic,
      author: `Redação IA • ${item.sourceName}`,
      content: String(parsed.content || fallback.content),
      imageQuery: String(parsed.imageQuery || fallback.imageQuery),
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

  if (!getApps().length) {
    initializeApp({ credential: cert(JSON.parse(serviceAccountRaw)) });
  }
  const db = getFirestore();
  const geminiKey = process.env.GEMINI_API_KEY || '';

  const existingSnap = await db.collection('articles').orderBy('publishedAt', 'desc').limit(100).get();
  const existingUrls = new Set();
  const existingTitles = new Set();
  existingSnap.forEach((doc) => {
    const d = doc.data();
    if (d.sourceUrl) existingUrls.add(d.sourceUrl);
    if (d.title) existingTitles.add(String(d.title).toLowerCase());
  });

  const candidates = [];
  for (const topic of TOPICS) {
    const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(topic.query)}&hl=pt-BR&gl=BR&ceid=BR:pt-419`;
    const res = await fetch(rssUrl);
    if (!res.ok) continue;
    const xml = await res.text();
    const parsed = parseRssItems(xml, topic.category);
    const firstNew = parsed.find(
      (item) => !existingUrls.has(item.link) && !existingTitles.has(item.title.toLowerCase())
    );
    if (firstNew) candidates.push(firstNew);
  }

  let publishedCount = 0;
  for (const item of candidates) {
    if (publishedCount >= MAX_NEW_PER_RUN) break;
    if (existingUrls.has(item.link) || existingTitles.has(item.title.toLowerCase())) continue;

    const rewritten = await rewriteWithGemini(item, geminiKey);
    const { imageQuery, ...articleData } = rewritten;
    const ogImg = await tryExtractOgImage(item.link);
    const topicImg = ogImg ? '' : await searchTopicImage(imageQuery);
    const imageUrl =
      ogImg ||
      topicImg ||
      pickFallbackImage(articleData.category, articleData.title);

    await db.collection('articles').add({
      ...articleData,
      imageUrl,
      featured: false,
      publishedAt: new Date().toISOString(),
      status: 'published',
      isAutoGenerated: true,
      sourceName: item.sourceName,
      sourceUrl: item.link,
    });

    existingUrls.add(item.link);
    publishedCount++;
    console.log(`Publicado: ${rewritten.title}`);
  }

  console.log(`Concluído. Novas notícias publicadas: ${publishedCount}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
