import { getArticlePath } from './seo';

export function getArticleShareUrl(article: { id: string; title: string }): string {
  const path = getArticlePath(article);
  if (typeof window === 'undefined') return path;
  return `${window.location.origin}${path}`;
}

export function getArticleWhatsAppUrl(article: {
  id: string;
  title: string;
}): string {
  const url = getArticleShareUrl(article);
  const text = `${article.title}\n${url}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export async function shareArticle(article: {
  id: string;
  title: string;
  subtitle?: string;
}): Promise<'shared' | 'copied' | 'failed'> {
  const url = getArticleShareUrl(article);

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: article.title,
        text: article.subtitle
          ? `${article.title} — ${article.subtitle}`
          : article.title,
        url,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'failed';
      }
    }
  }

  return (await copyArticleLink(article)) ? 'copied' : 'failed';
}

export async function copyArticleLink(article: {
  id: string;
  title: string;
}): Promise<boolean> {
  const url = getArticleShareUrl(article);
  if (typeof navigator === 'undefined' || !navigator.clipboard) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    return false;
  }
}
