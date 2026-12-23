import { ExternalLink, Eye, X } from 'lucide-react';
import type { Article } from '../types/newspaper';

interface ArticleModalProps {
  article: Article | null;
  onClose: () => void;
}

export function ArticleModal({ article, onClose }: ArticleModalProps) {
  if (!article) return null;

  const dateLabel = new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(new Date(article.publishedAt));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto border-2 border-[#0f2342] bg-[#fdfbf3] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#0f2342]/20 pb-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-amber-800">
              {article.category}
            </span>
            <h2 className="font-newspaper-title mt-1 text-2xl font-extrabold leading-tight text-[#0f2342] sm:text-3xl">
              {article.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#0f2342] hover:bg-[#0f2342]/10"
            aria-label="Fechar matéria"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="font-newspaper-body mt-3 text-base italic text-[#1e3a5f]">
          {article.subtitle}
        </p>

        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[#486581]">
          <span>
            Por <strong className="text-[#0f2342]">{article.author}</strong> •{' '}
            {dateLabel}
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] text-[#627d98]">
            • <Eye className="h-3 w-3" /> {article.views ?? 0}
          </span>
        </div>

        {article.imageUrl && (
          <div className="mt-4 overflow-hidden border border-[#0f2342]/20">
            <img
              src={article.imageUrl}
              alt={article.title}
              className="max-h-80 w-full object-cover"
            />
          </div>
        )}

        <div className="font-newspaper-body mt-5 space-y-4 text-base leading-relaxed text-[#1e3a5f]">
          {article.content.split('\n').map((paragraph, idx) =>
            paragraph.trim() ? <p key={idx}>{paragraph}</p> : null
          )}
        </div>

        {article.sourceUrl && (
          <div className="mt-6 border-t border-[#0f2342]/20 pt-4">
            <a
              href={article.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 bg-[#0f2342] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#fdfbf3] transition hover:bg-amber-700 sm:w-auto"
            >
              <ExternalLink className="h-4 w-4" />
              Ver matéria / vídeo na fonte original ({article.sourceName || 'link'})
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
