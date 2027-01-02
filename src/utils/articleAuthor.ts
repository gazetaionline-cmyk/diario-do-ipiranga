import type { Article } from '../types/newspaper';

export interface ArticleAttribution {
  authorLabel: string;
  sourceLabel: string;
}

/**
 * Normaliza a assinatura da matéria (substituindo "Redação IA/Auto" pela
 * editoria correspondente) e separa o nome da fonte para exibição discreta.
 */
export function formatArticleAttribution(
  article: Pick<Article, 'author' | 'category' | 'sourceName'>
): ArticleAttribution {
  const rawAuthor = (article.author || '').trim();
  const autoMatch = rawAuthor.match(
    /^Redação\s+(?:IA|Auto)\b(?:\s*[•\-]\s*(.+)|\s*\((.+)\))?/i
  );

  const authorLabel = autoMatch
    ? `Redação ${article.category}`
    : rawAuthor || `Redação ${article.category}`;

  const extractedSource = (autoMatch?.[1] || autoMatch?.[2] || '').trim();
  const sourceLabel = (article.sourceName || extractedSource || '').trim();

  return {
    authorLabel,
    sourceLabel: sourceLabel && sourceLabel !== authorLabel ? sourceLabel : '',
  };
}

/**
 * Remove subtítulos legados de fallback que expunham "Fonte: ...".
 */
export function cleanDisplaySubtitle(subtitle: string): string {
  const trimmed = (subtitle || '').trim();
  if (/^(?:Cobertura|Atualização regional)\s+.+?—\s*Fonte:\s*.+$/i.test(trimmed)) {
    return '';
  }
  return trimmed;
}
