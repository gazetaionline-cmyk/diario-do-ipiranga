import { Check, Copy, Eye, MessageCircle, Share2, X } from 'lucide-react';
import { useState } from 'react';
import type { Article } from '../types/newspaper';
import { RichArticleContent } from './RichArticleContent';
import {
  copyArticleLink,
  getArticleWhatsAppUrl,
  shareArticle,
} from '../utils/shareArticle';
import {
  cleanDisplaySubtitle,
  formatArticleAttribution,
} from '../utils/articleAuthor';
import {
  getArticleXShareUrl,
  X_PROFILE_HANDLE,
  X_PROFILE_URL,
} from '../utils/socialLinks';

interface ArticleModalProps {
  article: Article | null;
  onClose: () => void;
}

export function ArticleModal({ article, onClose }: ArticleModalProps) {
  const [copied, setCopied] = useState(false);

  if (!article) return null;

  const handleShare = async () => {
    const result = await shareArticle(article);
    if (result === 'copied') {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleCopy = async () => {
    if (await copyArticleLink(article)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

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
            <h1 className="font-newspaper-title mt-1 text-2xl font-extrabold leading-tight text-[#0f2342] sm:text-3xl">
              {article.title}
            </h1>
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

        {cleanDisplaySubtitle(article.subtitle) && (
          <p className="font-newspaper-body mt-3 text-base italic text-[#1e3a5f]">
            {cleanDisplaySubtitle(article.subtitle)}
          </p>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[#486581]">
          {(() => {
            const { authorLabel, sourceLabel } =
              formatArticleAttribution(article);
            return (
              <span>
                Por <strong className="text-[#0f2342]">{authorLabel}</strong>
                {sourceLabel && (
                  <span className="ml-1 text-[10px] font-normal italic text-[#627d98]">
                    • {sourceLabel}
                  </span>
                )}{' '}
                • {dateLabel}
              </span>
            );
          })()}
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

        <RichArticleContent
          content={article.content}
          articleTitle={article.title}
        />

        <div className="mt-6 flex flex-col gap-2.5 border-t border-[#0f2342]/20 pt-4 sm:flex-row sm:flex-wrap">
          <a
            href={getArticleWhatsAppUrl(article)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 bg-emerald-700 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white transition hover:bg-emerald-800"
          >
            <MessageCircle className="h-4 w-4" />
            WhatsApp
          </a>

          <a
            href={getArticleXShareUrl(article)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 bg-stone-900 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white transition hover:bg-stone-700"
          >
            <span className="text-sm leading-none">𝕏</span>
            Postar no X
          </a>

          <button
            type="button"
            onClick={handleShare}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 border border-[#0f2342] bg-white px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0f2342] transition hover:bg-[#0f2342] hover:text-[#fdfbf3]"
          >
            <Share2 className="h-4 w-4" />
            Compartilhar
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 border border-[#0f2342]/30 bg-white px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0f2342] transition hover:border-[#0f2342]"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-emerald-700" />
                Link copiado!
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                Copiar link
              </>
            )}
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border border-[#0f2342]/15 bg-[#f5f0e4]/70 px-3 py-2 text-xs text-[#1e3a5f]">
          <span>
            Acompanhe as atualizações do bairro em tempo real no{' '}
            <strong>X</strong>:
          </span>
          <a
            href={X_PROFILE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-bold text-[#0f2342] hover:text-amber-700"
          >
            <span>𝕏</span>
            <span>Seguir {X_PROFILE_HANDLE}</span>
          </a>
        </div>

        {article.sourceUrl && (
          <p className="mt-4 border-t border-[#0f2342]/10 pt-3 text-xs text-[#627d98]">
            Referência:{' '}
            <a
              href={article.sourceUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="underline decoration-[#627d98]/50 underline-offset-2 transition hover:text-[#0f2342]"
            >
              {article.sourceName || 'fonte original'}
            </a>
            {' '}— caso queira conferir mais detalhes na publicação de origem.
          </p>
        )}
      </div>
    </div>
  );
}
