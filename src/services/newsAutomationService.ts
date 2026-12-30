import type { Article } from '../types/newspaper';

export interface TrendingNewsItem {
  title: string;
  link: string;
  pubDate: string;
  description: string;
  sourceName: string;
  topic: string;
  imageUrl?: string;
}

const CATEGORY_FALLBACK_IMAGES: Record<string, string[]> = {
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

function pickFallbackImage(category: string, seedText: string): string {
  const pool = CATEGORY_FALLBACK_IMAGES[category] || CATEGORY_FALLBACK_IMAGES.Cidade;
  let hash = 0;
  for (let i = 0; i < seedText.length; i++) {
    hash = (hash * 31 + seedText.charCodeAt(i)) >>> 0;
  }
  return pool[hash % pool.length];
}

async function searchTopicImage(queryText: string): Promise<string> {
  if (!queryText) return '';
  try {
    const url = `https://pt.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      queryText
    )}&gsrlimit=4&prop=pageimages&pithumbsize=1000&format=json&origin=*`;
    const res = await fetch(url);
    if (!res.ok) return '';
    const data = await res.json();
    const pages = Object.values(data?.query?.pages || {}) as Array<{
      thumbnail?: { source?: string };
    }>;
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

const DEFAULT_REGIONAL_TOPICS = [
  { label: 'Cidade', query: 'Ipiranga São Paulo OR Zona Sul São Paulo' },
  { label: 'Economia', query: 'Economia Brasil comércio negócios São Paulo' },
  { label: 'Cultura', query: 'Cultura eventos museus teatro São Paulo' },
  { label: 'Esportes', query: 'Esportes futebol São Paulo campeonato' },
  { label: 'Tecnologia', query: 'Tecnologia inovação inteligência artificial Brasil' },
];

function stripHtml(html: string): string {
  return html
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function fetchTrendingRegionalNews(
  customQueries?: string[]
): Promise<TrendingNewsItem[]> {
  const topics =
    customQueries && customQueries.length > 0
      ? customQueries.map((q) => ({ label: q, query: q }))
      : DEFAULT_REGIONAL_TOPICS;

  const results: TrendingNewsItem[] = [];
  const seenLinks = new Set<string>();

  await Promise.all(
    topics.map(async (topic) => {
      const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(
        topic.query
      )}&hl=pt-BR&gl=BR&ceid=BR:pt-419`;
      const apiUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(
        rssUrl
      )}`;

      try {
        const res = await fetch(apiUrl);
        if (!res.ok) return;
        const data = await res.json();
        const items = Array.isArray(data?.items) ? data.items.slice(0, 5) : [];
        for (const item of items) {
          const link = String(item.link || '').trim();
          if (!link || seenLinks.has(link)) continue;
          seenLinks.add(link);

          const rawTitle = String(item.title || '').trim();
          const parts = rawTitle.split(' - ');
          const sourceName =
            parts.length > 1 ? parts[parts.length - 1].trim() : 'Google News';
          const cleanTitle =
            parts.length > 1 ? parts.slice(0, -1).join(' - ').trim() : rawTitle;

          results.push({
            title: cleanTitle,
            link,
            pubDate: item.pubDate || new Date().toISOString(),
            description: stripHtml(String(item.description || '')),
            sourceName,
            topic: topic.label,
            imageUrl: item.thumbnail || item.enclosure?.link || undefined,
          });
        }
      } catch {
        // Ignora falha pontual de um tópico
      }
    })
  );

  return results.sort(
    (a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime()
  );
}

export async function rewriteNewsWithGemini(
  item: TrendingNewsItem,
  categories: string[],
  geminiApiKey?: string
): Promise<Omit<Article, 'id'>> {
  const defaultCategory = categories.includes(item.topic)
    ? item.topic
    : categories[0] || 'Cidade';
  const fallbackImage =
    item.imageUrl ||
    (await searchTopicImage(item.title.split(' ').slice(0, 5).join(' '))) ||
    pickFallbackImage(defaultCategory, item.title);

  const fallbackArticle: Omit<Article, 'id'> = {
    title: item.title,
    subtitle: `Atualização regional (${item.topic}) — Fonte: ${item.sourceName}`,
    category: defaultCategory,
    author: `Redação Auto (${item.sourceName})`,
    content: `${item.description || item.title}\n\nCom informações de ${item.sourceName}.`,
    imageUrl: fallbackImage,
    featured: false,
    publishedAt: new Date().toISOString(),
    status: 'published',
    isAutoGenerated: true,
    sourceName: item.sourceName,
    sourceUrl: item.link,
  };

  if (!geminiApiKey?.trim()) {
    return fallbackArticle;
  }

  const prompt = `Você é editor do jornal regional "Diário do Ipiranga" (São Paulo).
Reescreva a notícia abaixo em português do Brasil com texto 100% original (sem copiar frases), tom jornalístico claro, objetivo e útil para moradores do Ipiranga e São Paulo.
Responda APENAS um JSON válido com as chaves:
- "title": manchete objetiva (máx 90 caracteres)
- "subtitle": linha fina / resumo (máx 140 caracteres)
- "category": uma destas opções exatas: ${categories.join(', ')}
- "content": matéria completa em 2 a 4 parágrafos bem estruturados (separados por quebra de linha dupla "\n\n"), encerrando com "Com informações de ${item.sourceName}." (se houver fonte externa). Para deixar a leitura atrativa no estilo jornalístico, formate o texto usando APENAS estas tags permitidas quando fizer sentido (sem exageros):
  * <h3>Subtítulo curto</h3> em linha própria para dividir seções quando o texto for mais longo
  * <strong>termo</strong> para destacar nomes, números, datas, decisões ou fatos centrais
  * <em>termo</em> para ênfase leve ou expressões em outro idioma
  * <blockquote>citação</blockquote> em linha própria se houver fala ou trecho marcante
  * <link>url</link> se houver algum link/vídeo do YouTube na notícia base que deva permanecer clicável
  Não use nenhuma outra tag HTML (como <p>, <br>, <div> ou <span>).
- "imageQuery": 2 a 4 palavras em português do assunto principal para buscar uma foto real (ex: "Museu do Ipiranga", "Motocicleta trânsito São Paulo")

Notícia base:
Título: ${item.title}
Resumo: ${item.description}
Fonte: ${item.sourceName}
Tópico: ${item.topic}`;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${encodeURIComponent(
        geminiApiKey.trim()
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      }
    );

    if (!res.ok) return fallbackArticle;
    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return fallbackArticle;

    const parsed = JSON.parse(rawText);
    const chosenCategory = categories.includes(parsed.category)
      ? parsed.category
      : fallbackArticle.category;
    const topicImg =
      item.imageUrl ||
      (await searchTopicImage(String(parsed.imageQuery || ''))) ||
      pickFallbackImage(chosenCategory, String(parsed.title || item.title));
    return {
      title: String(parsed.title || fallbackArticle.title).slice(0, 120),
      subtitle: String(parsed.subtitle || fallbackArticle.subtitle).slice(0, 180),
      category: chosenCategory,
      author: `Redação IA • ${item.sourceName}`,
      content: String(parsed.content || fallbackArticle.content),
      imageUrl: topicImg,
      featured: false,
      publishedAt: new Date().toISOString(),
      status: 'published',
      isAutoGenerated: true,
      sourceName: item.sourceName,
      sourceUrl: item.link,
    };
  } catch {
    return fallbackArticle;
  }
}
