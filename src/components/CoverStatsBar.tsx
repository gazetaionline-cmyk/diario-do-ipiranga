import { Eye, Megaphone, MessageCircle, Newspaper } from 'lucide-react';

interface CoverStatsBarProps {
  coverViews: number;
  adViews: number;
  whatsappClicks: number;
  activeAdsCount: number;
  publishedArticlesCount: number;
}

/**
 * Mostrador compacto de audiência e desempenho comercial na capa (Mobile-First).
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
      label: 'Views no Portal',
      value: totalViews.toLocaleString('pt-BR'),
      sub: `${coverViews.toLocaleString('pt-BR')} na capa`,
      icon: Eye,
      accent: 'text-[#0f2342]',
    },
    {
      label: 'Cliques WhatsApp',
      value: whatsappClicks.toLocaleString('pt-BR'),
      sub: 'Contatos diretos',
      icon: MessageCircle,
      accent: 'text-emerald-700',
    },
    {
      label: 'Anúncios Ativos',
      value: activeAdsCount.toLocaleString('pt-BR'),
      sub: 'Vitrine regional',
      icon: Megaphone,
      accent: 'text-amber-800',
    },
    {
      label: 'Matérias no Ar',
      value: publishedArticlesCount.toLocaleString('pt-BR'),
      sub: 'Cobertura local',
      icon: Newspaper,
      accent: 'text-[#0f2342]',
    },
  ];

  return (
    <section
      aria-label="Indicadores do jornal"
      className="mb-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4"
    >
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <div
            key={item.label}
            className="flex items-center gap-2.5 border border-[#0f2342]/20 bg-white/80 px-3 py-2.5"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#fdfbf3] border border-[#0f2342]/15">
              <Icon className={`h-4 w-4 ${item.accent}`} />
            </div>
            <div className="min-w-0">
              <div className="truncate text-[10px] font-bold uppercase tracking-wider text-[#486581]">
                {item.label}
              </div>
              <div className="font-newspaper-title text-lg font-extrabold leading-tight text-[#0f2342]">
                {item.value}
              </div>
              <div className="truncate text-[10px] text-[#486581]">
                {item.sub}
              </div>
            </div>
          </div>
        );
      })}
    </section>
  );
}
