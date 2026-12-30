import { Eye, Megaphone, MessageCircle, Newspaper } from 'lucide-react';

interface CoverStatsBarProps {
  coverViews: number;
  adViews: number;
  whatsappClicks: number;
  activeAdsCount: number;
  publishedArticlesCount: number;
}

/**
 * Faixa ultra-compacta de indicadores na capa (ocupa espaço mínimo no mobile e desktop).
 */
export function CoverStatsBar({
  coverViews,
  adViews,
  whatsappClicks,
  activeAdsCount,
  publishedArticlesCount,
}: CoverStatsBarProps) {
  const totalViews = coverViews + adViews;

  const items = [
    {
      label: 'views',
      value: totalViews.toLocaleString('pt-BR'),
      icon: Eye,
      accent: 'text-[#0f2342]',
    },
    {
      label: 'cliques',
      value: whatsappClicks.toLocaleString('pt-BR'),
      icon: MessageCircle,
      accent: 'text-emerald-700',
    },
    {
      label: 'anúncios',
      value: activeAdsCount.toLocaleString('pt-BR'),
      icon: Megaphone,
      accent: 'text-amber-800',
    },
    {
      label: 'matérias',
      value: publishedArticlesCount.toLocaleString('pt-BR'),
      icon: Newspaper,
      accent: 'text-[#0f2342]',
    },
  ];

  return (
    <section
      aria-label="Indicadores do jornal"
      className="no-scrollbar mb-3 flex flex-nowrap items-center justify-between gap-x-3 overflow-x-auto border border-[#0f2342]/15 bg-white/70 px-2.5 py-1 text-[10px] text-[#486581] sm:mb-4 sm:px-3 sm:py-1.5 sm:text-[11px]"
    >
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <div key={item.label} className="inline-flex shrink-0 items-center gap-1 sm:gap-1.5">
            <Icon className={`h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5 ${item.accent}`} />
            <span>
              <strong className="font-bold text-[#0f2342]">{item.value}</strong>{' '}
              {item.label}
            </span>
          </div>
        );
      })}
    </section>
  );
}
