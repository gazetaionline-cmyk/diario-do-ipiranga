import { Calendar, Check, Eye, PenLine, Search, Share2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Article } from '../types/newspaper';
import { shareArticle } from '../utils/shareArticle';

interface NewsArchiveSectionProps {
  articles: Article[];
  selectedCategory: string;
  onOpenArticle: (article: Article) => void;
  onOpenSubmitArticle: () => void;
}

const PAGE_SIZE = 12;

function getDateGroupLabel(isoDate: string): string {
  const date = new Date(isoDate);
  const now = new Date();

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfTarget = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  );
  const diffDays = Math.round(
    (startOfToday.getTime() - startOfTarget.getTime()) / (1000 * 60 * 60 * 24)
  );

  if (diffDays === 0) return 'Hoje';
  if (diffDays === 1) return 'Ontem';

  return new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

/**
 * Arquivo completo de notícias agrupado por dia (Hoje, Ontem e datas anteriores),
 * com busca por palavra-chave e paginação leve para mobile.
 */
export function NewsArchiveSection({
  articles,
  selectedCategory,
  onOpenArticle,
  onOpenSubmitArticle,
}: NewsArchiveSectionProps) {
  const [keyword, setKeyword] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [copiedArticleId, setCopiedArticleId] = useState<string | null>(null);

  const handleQuickShare = async (e: React.MouseEvent, art: Article) => {
    e.stopPropagation();
    const result = await shareArticle(art);
    if (result === 'copied') {
      setCopiedArticleId(art.id);
      setTimeout(() => setCopiedArticleId(null), 2500);
    }
  };

  const filtered = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return articles.filter((art) => {
      if (!q) return true;
      return `${art.title} ${art.subtitle} ${art.author} ${art.category}`
        .toLowerCase()
        .includes(q);
    });
  }, [articles, keyword]);

  const paginated = useMemo(
    () => filtered.slice(0, visibleLimit),
    [filtered, visibleLimit]
  );

  const groupedByDay = useMemo(() => {
    const groups: { label: string; items: Article[] }[] = [];
    for (const art of paginated) {
      const label = getDateGroupLabel(art.publishedAt);
      const existing = groups.find((g) => g.label === label);
      if (existing) {
        existing.items.push(art);
      } else {
        groups.push({ label, items: [art] });
      }
    }
    return groups;
  }, [paginated]);

  return (
    <section className="py-4">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b-2 border-[#0f2342] pb-4">
        <div>
          <h1 className="font-newspaper-title text-2xl font-extrabold text-[#0f2342] sm:text-3xl">
            Notícias do Ipiranga e Região{selectedCategory !== 'Todas' ? ` • ${selectedCategory}` : ''}
          </h1>
          <p className="font-newspaper-body mt-1 max-w-2xl text-sm text-[#1e3a5f]">
            Acompanhe os principais acontecimentos do Ipiranga, Sacomã, Vila Monumento, Cursino e zona sul de São Paulo.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenSubmitArticle}
          className="inline-flex min-h-[40px] items-center gap-1.5 bg-[#0f2342] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#fdfbf3] transition hover:bg-amber-700"
        >
          <PenLine className="h-3.5 w-3.5" />
          Enviar matéria / opinião
        </button>
      </div>

      {/* Busca no arquivo */}
      <div className="relative mb-6">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#486581]" />
        <input
          type="search"
          value={keyword}
          onChange={(e) => {
            setKeyword(e.target.value);
            setVisibleLimit(PAGE_SIZE);
          }}
          placeholder="Buscar notícias por título, assunto ou autor..."
          className="min-h-[42px] w-full border border-[#0f2342]/25 bg-white pr-3 pl-9 text-sm text-[#0f2342] focus:border-[#0f2342] focus:outline-none"
        />
      </div>

      {groupedByDay.length === 0 ? (
        <div className="border border-dashed border-[#0f2342]/30 bg-white/60 p-8 text-center text-sm text-[#486581]">
          Nenhuma notícia encontrada para este filtro.
        </div>
      ) : (
        <div className="space-y-8">
          {groupedByDay.map((group) => (
            <div key={group.label}>
              <div className="mb-3 flex items-center gap-2 border-b border-[#0f2342]/25 pb-1.5">
                <Calendar className="h-4 w-4 text-amber-800" />
                <h3 className="font-newspaper-title text-lg font-bold capitalize text-[#0f2342]">
                  {group.label}
                </h3>
                <span className="text-xs text-[#486581]">
                  ({group.items.length})
                </span>
              </div>

              <div className="grid gap-5 md:grid-cols-3">
                {group.items.map((art) => (
                  <article
                    key={art.id}
                    onClick={() => onOpenArticle(art)}
                    className="group flex cursor-pointer flex-col justify-between border border-[#0f2342]/20 bg-white/85 p-3.5 transition hover:border-amber-700"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-widest text-amber-800">
                        <span>{art.category}</span>
                        <span className="text-[#486581]">
                          {new Date(art.publishedAt).toLocaleTimeString('pt-BR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <h4 className="font-newspaper-title mt-1 text-lg font-bold leading-snug text-[#0f2342] group-hover:underline">
                        {art.title}
                      </h4>
                      {art.imageUrl && (
                        <div className="mt-2.5 overflow-hidden border border-[#0f2342]/15">
                          <img
                            src={art.imageUrl}
                            alt={`${art.title} — ${art.category} no Ipiranga`}
                            loading="lazy"
                            className="h-36 w-full object-cover"
                          />
                        </div>
                      )}
                      <p className="font-newspaper-body mt-2 line-clamp-2 text-sm text-[#1e3a5f]">
                        {art.subtitle}
                      </p>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#0f2342]/10 pt-2 text-[11px] text-[#486581]">
                      <span className="truncate font-semibold">
                        Por {art.author}
                      </span>
                      <div className="flex shrink-0 items-center gap-2.5">
                        <span className="inline-flex items-center gap-1 text-[10px] text-[#627d98]">
                          <Eye className="h-3 w-3" />
                          {art.views ?? 0}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => handleQuickShare(e, art)}
                          className="inline-flex items-center gap-1 rounded border border-[#0f2342]/20 bg-white px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#0f2342] transition hover:border-[#0f2342] hover:bg-[#0f2342] hover:text-[#fdfbf3]"
                          title="Compartilhar matéria"
                          aria-label={`Compartilhar ${art.title}`}
                        >
                          {copiedArticleId === art.id ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-700" />
                              Copiado!
                            </>
                          ) : (
                            <>
                              <Share2 className="h-3 w-3" />
                              Compartilhar
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {filtered.length > paginated.length && (
        <div className="mt-6 text-center">
          <button
            type="button"
            onClick={() => setVisibleLimit((v) => v + PAGE_SIZE)}
            className="min-h-[42px] border border-[#0f2342] bg-white px-6 py-2 text-xs font-bold uppercase tracking-wider text-[#0f2342] transition hover:bg-[#0f2342] hover:text-[#fdfbf3]"
          >
            Carregar notícias anteriores ({filtered.length - paginated.length} restantes)
          </button>
        </div>
      )}
    </section>
  );
}
