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
      className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border border-[#0f2342]/15 bg-white/70 px-3 py-1.5 text-[11px] text-[#486581]"
    >
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <div key={item.label} className="inline-flex items-center gap-1.5">
            <Icon className={`h-3.5 w-3.5 shrink-0 ${item.accent}`} />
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
