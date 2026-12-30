export type PortalSectionRoute =
  | 'Capa'
  | 'Classificados'
  | 'Autos'
  | 'Imóveis'
  | 'Guia Comercial'
  | 'Notícias';

export const PUBLIC_BASE_URL = 'https://diariodoipiranga.online';

export const SECTION_TO_PATH: Record<PortalSectionRoute, string> = {
  Capa: '/',
  Classificados: '/classificados',
  Autos: '/autos',
  Imóveis: '/imoveis',
  'Guia Comercial': '/guia-comercial',
  Notícias: '/noticias',
};

const PATH_TO_SECTION: Record<string, PortalSectionRoute> = {
  '/': 'Capa',
  '/classificados': 'Classificados',
  '/autos': 'Autos',
  '/imoveis': 'Imóveis',
  '/guia-comercial': 'Guia Comercial',
  '/empresas': 'Guia Comercial',
  '/servicos': 'Guia Comercial',
  '/noticias': 'Notícias',
};

const QUERY_TO_SECTION: Record<string, PortalSectionRoute> = {
  classificados: 'Classificados',
  autos: 'Autos',
  imoveis: 'Imóveis',
  guia: 'Guia Comercial',
  noticias: 'Notícias',
};

export function slugifyText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function getArticlePath(article: { id: string; title: string }): string {
  const slug = slugifyText(article.title);
  return slug ? `/noticia/${slug}-${article.id}` : `/noticia/${article.id}`;
}

export function getSectionFromLocation(
  pathname: string,
  search = ''
): PortalSectionRoute | null {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (PATH_TO_SECTION[normalized]) {
    return PATH_TO_SECTION[normalized];
  }
  if (search) {
    const params = new URLSearchParams(search);
    const secao = params.get('secao')?.toLowerCase();
    if (secao && QUERY_TO_SECTION[secao]) {
      return QUERY_TO_SECTION[secao];
    }
  }
  return null;
}

interface SeoPayload {
  title: string;
  description: string;
  url: string;
  image?: string;
  ogType?: 'website' | 'article';
  noindex?: boolean;
  structuredData?: Record<string, unknown>;
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  if (typeof document === 'undefined') return;
  let tag = document.querySelector(`meta[${attr}="${key}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attr, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

export function updatePageSeo({
  title,
  description,
  url,
  image,
  ogType = 'website',
  noindex = false,
  structuredData,
}: SeoPayload): void {
  if (typeof document === 'undefined') return;

  document.title = title;
  upsertMeta('name', 'description', description);
  upsertMeta('name', 'robots', noindex ? 'noindex, nofollow' : 'index, follow');
  upsertMeta('property', 'og:title', title);
  upsertMeta('property', 'og:description', description);
  upsertMeta('property', 'og:url', url);
  upsertMeta('property', 'og:type', ogType);
  if (image) {
    upsertMeta('property', 'og:image', image);
  }

  let canonical = document.querySelector('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.setAttribute('rel', 'canonical');
    document.head.appendChild(canonical);
  }
  canonical.setAttribute('href', url);

  if (structuredData) {
    let script = document.getElementById('seo-json-ld');
    if (!script) {
      script = document.createElement('script');
      script.id = 'seo-json-ld';
      script.setAttribute('type', 'application/ld+json');
      document.head.appendChild(script);
    }
    script.textContent = JSON.stringify(structuredData);
  }
}
