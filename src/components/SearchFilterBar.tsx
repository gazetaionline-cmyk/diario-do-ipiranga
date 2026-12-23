import { Filter, Search, X } from 'lucide-react';
import { useState } from 'react';
import type { Ad } from '../types/newspaper';
import type { PortalSection } from './CoverSections';

export interface AdFiltersState {
  keyword: string;
  location: string;
  minPrice: string;
  maxPrice: string;
  vehicleType: '' | 'Carro' | 'Moto';
  minYear: string;
  propertyDeal: '' | 'Venda' | 'Locação';
  minBedrooms: string;
  businessSegment: string;
}

export const INITIAL_FILTERS: AdFiltersState = {
  keyword: '',
  location: '',
  minPrice: '',
  maxPrice: '',
  vehicleType: '',
  minYear: '',
  propertyDeal: '',
  minBedrooms: '',
  businessSegment: '',
};

export function filterAdsBySection(
  ads: Ad[],
  section: Exclude<PortalSection, 'Capa' | 'Notícias'>,
  filters: AdFiltersState
): Ad[] {
  return ads.filter((ad) => {
    const adCategory = ad.category || 'Classificados';
    if (adCategory !== section) return false;

    if (filters.keyword.trim()) {
      const q = filters.keyword.trim().toLowerCase();
      const hay = `${ad.title} ${ad.body} ${ad.advertiserName} ${ad.brandModel || ''} ${ad.businessSegment || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    if (filters.location.trim()) {
      const loc = filters.location.trim().toLowerCase();
      if (!(ad.location || '').toLowerCase().includes(loc)) return false;
    }

    const minP = Number(filters.minPrice.replace(',', '.'));
    if (filters.minPrice.trim() && Number.isFinite(minP)) {
      if (typeof ad.price !== 'number' || ad.price < minP) return false;
    }

    const maxP = Number(filters.maxPrice.replace(',', '.'));
    if (filters.maxPrice.trim() && Number.isFinite(maxP)) {
      if (typeof ad.price !== 'number' || ad.price > maxP) return false;
    }

    if (section === 'Autos') {
      if (filters.vehicleType && ad.vehicleType !== filters.vehicleType) {
        return false;
      }
      const minY = Number(filters.minYear);
      if (filters.minYear.trim() && Number.isFinite(minY)) {
        if (!ad.vehicleYear || ad.vehicleYear < minY) return false;
      }
    }

    if (section === 'Imóveis') {
      if (filters.propertyDeal && ad.propertyDeal !== filters.propertyDeal) {
        return false;
      }
      const minBeds = Number(filters.minBedrooms);
      if (filters.minBedrooms.trim() && Number.isFinite(minBeds)) {
        if (!ad.bedrooms || ad.bedrooms < minBeds) return false;
      }
    }

    if (section === 'Guia Comercial' && filters.businessSegment) {
      if (ad.businessSegment !== filters.businessSegment) return false;
    }

    return true;
  });
}

interface SearchFilterBarProps {
  section: Exclude<PortalSection, 'Capa' | 'Notícias'>;
  filters: AdFiltersState;
  onChange: (next: AdFiltersState) => void;
}

export const BUSINESS_SEGMENTS = [
  'Alimentação',
  'Saúde & Estética',
  'Serviços Gerais',
  'Comércio & Lojas',
  'Educação',
  'Automotivo',
];

export function SearchFilterBar({
  section,
  filters,
  onChange,
}: SearchFilterBarProps) {
  const [expanded, setExpanded] = useState(false);

  const hasActiveFilters = Object.values(filters).some((v) => v.trim() !== '');

  return (
    <div className="mb-5 border border-[#0f2342]/25 bg-white/85 p-3.5">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#486581]" />
          <input
            type="search"
            value={filters.keyword}
            onChange={(e) => onChange({ ...filters, keyword: e.target.value })}
            placeholder={`Buscar em ${section}...`}
            className="min-h-[42px] w-full border border-[#0f2342]/25 bg-[#fdfbf3] pr-3 pl-9 text-sm text-[#0f2342] focus:border-[#0f2342] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className={`inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 border px-3.5 py-2 text-xs font-bold uppercase tracking-wider transition sm:flex-initial ${
              expanded
                ? 'border-[#0f2342] bg-[#0f2342] text-[#fdfbf3]'
                : 'border-[#0f2342]/30 bg-white text-[#0f2342] hover:border-[#0f2342]'
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
            Filtros
          </button>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => onChange(INITIAL_FILTERS)}
              className="inline-flex min-h-[42px] items-center gap-1 border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
            >
              <X className="h-3.5 w-3.5" />
              Limpar
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[#0f2342]/15 pt-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#486581]">
              Localização / Bairro
            </label>
            <input
              type="text"
              value={filters.location}
              onChange={(e) => onChange({ ...filters, location: e.target.value })}
              placeholder="Ex: Ipiranga, Sacomã..."
              className="mt-1 min-h-[38px] w-full border border-[#0f2342]/25 bg-white px-2.5 py-1.5 text-sm"
            />
          </div>

          {section !== 'Guia Comercial' && (
            <>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-[#486581]">
                  Preço mínimo (R$)
                </label>
                <input
                  type="number"
                  min={0}
                  value={filters.minPrice}
                  onChange={(e) =>
                    onChange({ ...filters, minPrice: e.target.value })
                  }
                  placeholder="0"
                  className="mt-1 min-h-[38px] w-full border border-[#0f2342]/25 bg-white px-2.5 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-[#486581]">
                  Preço máximo (R$)
                </label>
                <input
                  type="number"
                  min={0}
                  value={filters.maxPrice}
                  onChange={(e) =>
                    onChange({ ...filters, maxPrice: e.target.value })
                  }
                  placeholder="Sem limite"
                  className="mt-1 min-h-[38px] w-full border border-[#0f2342]/25 bg-white px-2.5 py-1.5 text-sm"
                />
              </div>
            </>
          )}

          {section === 'Autos' && (
            <>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-[#486581]">
                  Tipo de veículo
                </label>
                <select
                  value={filters.vehicleType}
                  onChange={(e) =>
                    onChange({
                      ...filters,
                      vehicleType: e.target.value as '' | 'Carro' | 'Moto',
                    })
                  }
                  className="mt-1 min-h-[38px] w-full border border-[#0f2342]/25 bg-white px-2.5 py-1.5 text-sm"
                >
                  <option value="">Todos</option>
                  <option value="Carro">Carro</option>
                  <option value="Moto">Moto</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-[#486581]">
                  Ano mínimo
                </label>
                <input
                  type="number"
                  min={1970}
                  max={2027}
                  value={filters.minYear}
                  onChange={(e) =>
                    onChange({ ...filters, minYear: e.target.value })
                  }
                  placeholder="Ex: 2018"
                  className="mt-1 min-h-[38px] w-full border border-[#0f2342]/25 bg-white px-2.5 py-1.5 text-sm"
                />
              </div>
            </>
          )}

          {section === 'Imóveis' && (
            <>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-[#486581]">
                  Finalidade
                </label>
                <select
                  value={filters.propertyDeal}
                  onChange={(e) =>
                    onChange({
                      ...filters,
                      propertyDeal: e.target.value as '' | 'Venda' | 'Locação',
                    })
                  }
                  className="mt-1 min-h-[38px] w-full border border-[#0f2342]/25 bg-white px-2.5 py-1.5 text-sm"
                >
                  <option value="">Venda e Locação</option>
                  <option value="Venda">Venda</option>
                  <option value="Locação">Locação</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-[#486581]">
                  Quartos (mín.)
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={filters.minBedrooms}
                  onChange={(e) =>
                    onChange({ ...filters, minBedrooms: e.target.value })
                  }
                  placeholder="Ex: 2"
                  className="mt-1 min-h-[38px] w-full border border-[#0f2342]/25 bg-white px-2.5 py-1.5 text-sm"
                />
              </div>
            </>
          )}

          {section === 'Guia Comercial' && (
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-[#486581]">
                Segmento
              </label>
              <select
                value={filters.businessSegment}
                onChange={(e) =>
                  onChange({ ...filters, businessSegment: e.target.value })
                }
                className="mt-1 min-h-[38px] w-full border border-[#0f2342]/25 bg-white px-2.5 py-1.5 text-sm"
              >
                <option value="">Todos os segmentos</option>
                {BUSINESS_SEGMENTS.map((seg) => (
                  <option key={seg} value={seg}>
                    {seg}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
