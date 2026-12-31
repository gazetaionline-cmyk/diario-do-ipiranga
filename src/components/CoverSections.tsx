import { Building2, Car, Home, Newspaper, PlusCircle, Tag } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Ad, AdCategory, AdSizeConfig, CoverLimitsConfig } from '../types/newspaper';
import { AdSlotCard } from './AdSlotCard';
import type { AdSlotTarget } from './PublishAdModal';
import {
  INITIAL_FILTERS,
  SearchFilterBar,
  filterAdsBySection,
  type AdFiltersState,
} from './SearchFilterBar';

export function findAdForCoverSlot(
  ads: Ad[],
  slotId: string,
  fallbackCategory?: AdCategory,
  fallbackIndex = 0
): Ad | undefined {
  const exact = ads.find((a) => a.slotId === slotId);
  if (exact) return exact;
  if (!fallbackCategory) return undefined;
  const legacyPool = ads.filter(
    (a) => !a.slotId && (a.category || 'Classificados') === fallbackCategory
  );
  return legacyPool[fallbackIndex];
}

export type PortalSection =
  | 'Capa'
  | 'Classificados'
  | 'Autos'
  | 'Imóveis'
  | 'Guia Comercial'
  | 'Notícias';

interface CoverCommercialBlocksProps {
  ads: Ad[];
  sizeMap: Map<string, AdSizeConfig>;
  smallSize: AdSizeConfig;
  mediumSize: AdSizeConfig;
  coverLimits?: CoverLimitsConfig;
  onPublishHere: (sizeId?: string, slot?: AdSlotTarget) => void;
  onSelectAd?: (ad: Ad) => void;
  onSelectSection: (section: PortalSection) => void;
}

/**
 * Blocos comerciais organizados da capa com quantidades configuráveis no Admin.
 */
export function CoverCommercialBlocks({
  ads,
  sizeMap,
  smallSize,
  mediumSize,
  coverLimits,
  onPublishHere,
  onSelectAd,
  onSelectSection,
}: CoverCommercialBlocksProps) {
  const classifiedsLimit = coverLimits?.classifiedsCount ?? 4;
  const autosLimit = coverLimits?.autosCount ?? 3;
  const imoveisLimit = coverLimits?.imoveisCount ?? 2;
  const guiaLimit = coverLimits?.guiaCount ?? 2;

  const imoveisAds = ads
    .filter((a) => a.slotId?.startsWith('capa-imoveis-') || (!a.slotId && a.category === 'Imóveis'))
    .slice(0, imoveisLimit);
  const guiaAds = ads
    .filter((a) => a.slotId?.startsWith('capa-guia-') || (!a.slotId && a.category === 'Guia Comercial'))
    .slice(0, guiaLimit);

  return (
    <div className="space-y-5 py-5 sm:space-y-8 sm:py-8">
      {/* CLASSIFICADOS GERAIS — 4 posições em grade de jornal impresso */}
      <section className="border-b-2 border-[#0f2342] pb-5 sm:pb-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#0f2342]/25 pb-2 sm:mb-4">
          <div className="flex items-center gap-2">
            <Tag className="h-4 w-4 text-amber-800" />
            <h3 className="font-newspaper-title text-lg font-bold uppercase tracking-wide text-[#0f2342] sm:text-xl">
              Classificados Gerais
            </h3>
            <span className="hidden rounded bg-[#0f2342]/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#0f2342] sm:inline-block">
              {classifiedsLimit} posições na capa
            </span>
          </div>
          <button
            type="button"
            onClick={() => onSelectSection('Classificados')}
            className="text-xs font-bold uppercase tracking-wider text-amber-800 hover:underline"
          >
            Ver todos os classificados →
          </button>
        </div>

        {/* Layout em quadrados de tamanhos diferentes */}
        {classifiedsLimit > 0 && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
            {Array.from({ length: classifiedsLimit }, (_, idx) => {
              const slotId = `capa-classificados-${idx + 1}`;
              const slotLabel = `Capa • Classificados Posição ${idx + 1}`;
              const ad = findAdForCoverSlot(ads, slotId, 'Classificados', idx);
              const isHeroBox = idx === 0;
              const slotSize = ad
                ? sizeMap.get(ad.sizeId) || (isHeroBox ? mediumSize : smallSize)
                : isHeroBox
                ? mediumSize
                : smallSize;

              return (
                <div
                  key={ad ? ad.id : slotId}
                  className={
                    ad
                      ? slotSize.colSpan === 2 || slotSize.id === 'large'
                        ? 'sm:col-span-2'
                        : 'col-span-1'
                      : isHeroBox
                      ? 'sm:col-span-2'
                      : 'col-span-1'
                  }
                >
                  <AdSlotCard
                    ad={ad}
                    sizeConfig={slotSize}
                    onPublishHere={(sizeId) =>
                      onPublishHere(sizeId, {
                        slotId,
                        slotLabel,
                        category: 'Classificados',
                      })
                    }
                    onSelectAd={onSelectAd}
                  />
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* AUTOS — 3 posições na capa */}
      <section className="border-b-2 border-[#0f2342] pb-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#0f2342]/25 pb-2">
          <div className="flex items-center gap-2">
            <Car className="h-4 w-4 text-amber-800" />
            <h3 className="font-newspaper-title text-xl font-bold uppercase tracking-wide text-[#0f2342]">
              Autos & Motos
            </h3>
            <span className="rounded bg-[#0f2342]/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#0f2342]">
              {autosLimit} posições na capa
            </span>
          </div>
          <button
            type="button"
            onClick={() => onSelectSection('Autos')}
            className="text-xs font-bold uppercase tracking-wider text-amber-800 hover:underline"
          >
            Explorar Autos →
          </button>
        </div>

        {autosLimit > 0 && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {Array.from({ length: autosLimit }, (_, idx) => {
              const slotId = `capa-autos-${idx + 1}`;
              const slotLabel = `Capa • Autos Posição ${idx + 1}`;
              const ad = findAdForCoverSlot(ads, slotId, 'Autos', idx);
              return (
                <AdSlotCard
                  key={ad ? ad.id : slotId}
                  ad={ad}
                  sizeConfig={ad ? sizeMap.get(ad.sizeId) || smallSize : smallSize}
                  onPublishHere={(sizeId) =>
                    onPublishHere(sizeId, {
                      slotId,
                      slotLabel,
                      category: 'Autos',
                    })
                  }
                  onSelectAd={onSelectAd}
                />
              );
            })}
          </div>
        )}
      </section>

      {/* IMÓVEIS + GUIA COMERCIAL */}
      <section className="grid gap-6 md:grid-cols-2">
        <div className="border border-[#0f2342]/25 bg-white/75 p-5">
          <div className="flex items-center justify-between gap-2 border-b border-[#0f2342]/15 pb-2">
            <div className="flex items-center gap-2">
              <Home className="h-4 w-4 text-amber-800" />
              <h3 className="font-newspaper-title text-lg font-bold uppercase tracking-wide text-[#0f2342]">
                Imóveis no Ipiranga
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onSelectSection('Imóveis')}
              className="text-xs font-bold uppercase tracking-wider text-amber-800 hover:underline"
            >
              Ver área →
            </button>
          </div>
          <p className="font-newspaper-body mt-2.5 text-sm text-[#1e3a5f]">
            Compra, venda e locação de casas, apartamentos e salas comerciais na região.
          </p>
          {imoveisAds.length > 0 && (
            <div className="mt-3 grid gap-3">
              {imoveisAds.map((ad) => (
                <AdSlotCard
                  key={ad.id}
                  ad={ad}
                  sizeConfig={sizeMap.get(ad.sizeId) || smallSize}
                  onPublishHere={(sizeId) => onPublishHere(sizeId)}
                  onSelectAd={onSelectAd}
                />
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() =>
              onPublishHere(mediumSize.id, {
                slotId: `capa-imoveis-${imoveisAds.length + 1}`,
                slotLabel: 'Capa • Imóveis no Ipiranga',
                category: 'Imóveis',
              })
            }
            className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 bg-[#0f2342] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#fdfbf3] transition hover:bg-amber-700"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            Anunciar Imóvel
          </button>
        </div>

        <div className="border border-[#0f2342]/25 bg-white/75 p-5">
          <div className="flex items-center justify-between gap-2 border-b border-[#0f2342]/15 pb-2">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-amber-800" />
              <h3 className="font-newspaper-title text-lg font-bold uppercase tracking-wide text-[#0f2342]">
                Guia Comercial
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onSelectSection('Guia Comercial')}
              className="text-xs font-bold uppercase tracking-wider text-amber-800 hover:underline"
            >
              Ver guia →
            </button>
          </div>
          <p className="font-newspaper-body mt-2.5 text-sm text-[#1e3a5f]">
            Empresas, comércios e prestadores de serviços recomendados no Ipiranga.
          </p>
          {guiaAds.length > 0 && (
            <div className="mt-3 grid gap-3">
              {guiaAds.map((ad) => (
                <AdSlotCard
                  key={ad.id}
                  ad={ad}
                  sizeConfig={sizeMap.get(ad.sizeId) || smallSize}
                  onPublishHere={(sizeId) => onPublishHere(sizeId)}
                  onSelectAd={onSelectAd}
                />
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() =>
              onPublishHere(smallSize.id, {
                slotId: `capa-guia-${guiaAds.length + 1}`,
                slotLabel: 'Capa • Guia Comercial',
                category: 'Guia Comercial',
              })
            }
            className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 bg-[#0f2342] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#fdfbf3] transition hover:bg-amber-700"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            Cadastrar Empresa
          </button>
        </div>
      </section>
    </div>
  );
}

interface SectionLandingProps {
  section: Exclude<PortalSection, 'Capa' | 'Notícias'>;
  ads: Ad[];
  sizeMap: Map<string, AdSizeConfig>;
  smallSize: AdSizeConfig;
  mediumSize: AdSizeConfig;
  onPublishHere: (sizeId?: string) => void;
  onSelectAd?: (ad: Ad) => void;
  onBackToCover: () => void;
}

const SECTION_DESCRIPTIONS: Record<
  Exclude<PortalSection, 'Capa' | 'Notícias'>,
  { title: string; subtitle: string; localNote: string; ctaLabel: string }
> = {
  Classificados: {
    title: 'Classificados no Ipiranga',
    subtitle:
      'Produtos, móveis, eletrônicos, oportunidades de compra e venda e avisos locais entre moradores do Ipiranga e região.',
    localNote:
      'Anúncios publicados diretamente por moradores e comerciantes do bairro, com contato direto via WhatsApp.',
    ctaLabel: 'Publicar Classificado',
  },
  Autos: {
    title: 'Autos & Motos no Ipiranga',
    subtitle:
      'Carros usados, seminovos e motos anunciados no Ipiranga, Sacomã, Cursino e zona sul de São Paulo.',
    localNote:
      'Compare modelos, preços e negocie diretamente com proprietários e revendas da região.',
    ctaLabel: 'Anunciar Veículo',
  },
  Imóveis: {
    title: 'Imóveis no Ipiranga',
    subtitle:
      'Casas, apartamentos, sobrados e salas comerciais para venda ou locação no Ipiranga e bairros vizinhos.',
    localNote:
      'Oportunidades residenciais e comerciais próximas ao Parque da Independência, metrô Sacomã, Alto do Ipiranga e Vila Monumento.',
    ctaLabel: 'Anunciar Imóvel',
  },
  'Guia Comercial': {
    title: 'Guia Comercial e Serviços no Ipiranga',
    subtitle:
      'Encontre empresas, lojas, clínicas, oficinas, restaurantes, eletricistas e prestadores de serviço do bairro.',
    localNote:
      'Valorize o comércio local: descubra profissionais e estabelecimentos recomendados no Ipiranga e região.',
    ctaLabel: 'Cadastrar Empresa',
  },
};

export function SectionLanding({
  section,
  ads,
  sizeMap,
  smallSize,
  mediumSize,
  onPublishHere,
  onSelectAd,
  onBackToCover,
}: SectionLandingProps) {
  const meta = SECTION_DESCRIPTIONS[section];
  const [filters, setFilters] = useState<AdFiltersState>(INITIAL_FILTERS);

  const filteredAds = useMemo(
    () => filterAdsBySection(ads, section, filters),
    [ads, section, filters]
  );

  return (
    <section className="py-6">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#0f2342] pb-4">
        <div>
          <button
            type="button"
            onClick={onBackToCover}
            className="mb-2 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-amber-800 hover:underline"
          >
            <Newspaper className="h-3.5 w-3.5" />← Voltar para a Capa
          </button>
          <h1 className="font-newspaper-title text-2xl font-extrabold text-[#0f2342] sm:text-3xl">
            {meta.title}
          </h1>
          <p className="font-newspaper-body mt-1 max-w-2xl text-sm text-[#1e3a5f]">
            {meta.subtitle}
          </p>
          <p className="font-newspaper-body mt-1 max-w-2xl text-xs text-[#486581]">
            {meta.localNote}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onPublishHere(mediumSize.id)}
          className="inline-flex min-h-[42px] items-center gap-1.5 bg-amber-700 px-4 py-2 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-amber-800"
        >
          <PlusCircle className="h-4 w-4" />
          {meta.ctaLabel}
        </button>
      </div>

      <SearchFilterBar section={section} filters={filters} onChange={setFilters} />

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {filteredAds.map((ad) => (
          <AdSlotCard
            key={ad.id}
            ad={ad}
            sizeConfig={sizeMap.get(ad.sizeId) || smallSize}
            onPublishHere={(sizeId) => onPublishHere(sizeId)}
            onSelectAd={onSelectAd}
          />
        ))}
        <AdSlotCard
          sizeConfig={mediumSize}
          onPublishHere={(sizeId) => onPublishHere(sizeId)}
        />
        <AdSlotCard
          sizeConfig={smallSize}
          onPublishHere={(sizeId) => onPublishHere(sizeId)}
        />
      </div>
    </section>
  );
}
