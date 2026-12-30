import type { Article } from '../types/newspaper';
import { getArticleShareUrl } from './shareArticle';

export const X_PROFILE_HANDLE = '@diarioipiranga';
export const X_PROFILE_URL = 'https://x.com/diarioipiranga';

export function getArticleXShareUrl(article: Article): string {
  const url = getArticleShareUrl(article);
  const text = `${article.title}`;
  const intent = new URL('https://x.com/intent/tweet');
  intent.searchParams.set('text', text);
  intent.searchParams.set('url', url);
  intent.searchParams.set('via', 'diarioipiranga');
  return intent.toString();
}
