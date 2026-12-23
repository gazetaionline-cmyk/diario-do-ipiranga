import { X } from 'lucide-react';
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
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto border-2 border-stone-900 bg-[#fbf8f1] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-stone-300 pb-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-amber-800">
              {article.category}
            </span>
            <h2 className="font-newspaper-title mt-1 text-2xl font-extrabold leading-tight text-stone-900 sm:text-3xl">
              {article.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-stone-600 hover:bg-stone-200 hover:text-stone-900"
            aria-label="Fechar matéria"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="font-newspaper-body mt-3 text-base italic text-stone-700">
          {article.subtitle}
        </p>

        <div className="mt-2 text-xs text-stone-500">
          Por <strong className="text-stone-700">{article.author}</strong> • {dateLabel}
        </div>

        {article.imageUrl && (
          <div className="mt-4 overflow-hidden border border-stone-300">
            <img
              src={article.imageUrl}
              alt={article.title}
              className="max-h-80 w-full object-cover"
            />
          </div>
        )}

        <div className="font-newspaper-body mt-5 space-y-4 text-base leading-relaxed text-stone-800">
          {article.content.split('\n').map((paragraph, idx) =>
            paragraph.trim() ? <p key={idx}>{paragraph}</p> : null
          )}
        </div>
      </div>
    </div>
  );
}
