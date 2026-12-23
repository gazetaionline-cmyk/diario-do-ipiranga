import type { User } from 'firebase/auth';
import { MapPin, Megaphone, ShieldCheck, UserCheck, UserCircle2 } from 'lucide-react';
import { isFirebaseConfigured } from '../lib/firebase';
import type { NewspaperSettings } from '../types/newspaper';
import type { PortalSection } from './CoverSections';
import { IpirangaEmblem } from './IpirangaEmblem';

const PORTAL_SECTIONS: PortalSection[] = [
  'Capa',
  'Classificados',
  'Autos',
  'Imóveis',
  'Guia Comercial',
  'Notícias',
];

interface NewspaperHeaderProps {
  settings: NewspaperSettings;
  activeSection: PortalSection;
  onSelectSection: (section: PortalSection) => void;
  selectedCategory: string;
  onSelectCategory: (cat: string) => void;
  onOpenPublishAd: () => void;
  onOpenAdmin: () => void;
  isAdminView: boolean;
  user: User | null;
  isAdvertiserView: boolean;
  onOpenAdvertiser: () => void;
  activeRegion: string;
  onSelectRegion: (region: string) => void;
}

export function NewspaperHeader({
  settings,
  activeSection,
  onSelectSection,
  selectedCategory,
  onSelectCategory,
  onOpenPublishAd,
  onOpenAdmin,
  isAdminView,
  user,
  isAdvertiserView,
  onOpenAdvertiser,
  activeRegion,
  onSelectRegion,
}: NewspaperHeaderProps) {
  const formattedDate = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  return (
    <header className="border-b-4 border-double border-[#0f2342] bg-[#fdfbf3] text-[#0f2342]">
      <div className="mx-auto max-w-6xl px-4 pt-3 pb-4">
        {/* Barra superior de edição */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#0f2342]/25 pb-2 text-xs uppercase tracking-widest text-[#1e3a5f]">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <span>{settings.editionLabel}</span>
            <span className="hidden sm:inline">•</span>
            <label className="inline-flex items-center gap-1 font-semibold text-[#0f2342]">
              <MapPin className="h-3 w-3 text-amber-800" />
              <select
                aria-label="Selecionar bairro ou região"
                value={activeRegion}
                onChange={(e) => onSelectRegion(e.target.value)}
                className="bg-transparent text-[11px] font-bold uppercase tracking-wider text-[#0f2342] focus:outline-none"
              >
                {(settings.regions && settings.regions.length > 0
                  ? settings.regions
                  : ['Ipiranga']
                ).map((reg) => (
                  <option key={reg} value={reg}>
                    {reg}
                  </option>
                ))}
              </select>
            </label>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                isFirebaseConfigured
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {isFirebaseConfigured ? 'Firebase Conectado' : 'Modo Demo Local'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden capitalize sm:inline">{formattedDate}</span>
            <button
              type="button"
              onClick={onOpenAdvertiser}
              className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-semibold transition ${
                isAdvertiserView
                  ? 'border-[#0f2342] bg-[#0f2342] text-[#fdfbf3]'
                  : 'border-[#0f2342]/30 bg-white/80 text-[#0f2342] hover:border-[#0f2342]'
              }`}
            >
              {user ? (
                <>
                  <UserCheck className="h-3.5 w-3.5 text-emerald-700" />
                  {isAdvertiserView ? 'Voltar' : 'Meus Anúncios'}
                </>
              ) : (
                <>
                  <UserCircle2 className="h-3.5 w-3.5" />
                  Entrar
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onOpenAdmin}
              className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-semibold transition ${
                isAdminView
                  ? 'border-[#0f2342] bg-[#0f2342] text-[#fdfbf3]'
                  : 'border-[#0f2342]/30 bg-white/80 text-[#0f2342] hover:border-[#0f2342]'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {isAdminView ? 'Voltar ao Jornal' : 'Admin'}
            </button>
          </div>
        </div>

        {/* Cabeçalho principal (Masthead tipográfico + emblema minimalista) */}
        <div className="py-5 text-center">
          <div className="inline-flex flex-col items-center gap-2 sm:flex-row sm:gap-3.5">
            <IpirangaEmblem className="h-11 w-11 shrink-0 text-[#0f2342] sm:h-13 sm:w-13" />
            <h1 className="font-newspaper-title text-4xl font-extrabold tracking-tight text-[#0f2342] sm:text-6xl">
              {settings.title}
            </h1>
          </div>
          <p className="font-newspaper-body mt-2 text-sm italic text-[#334e68] sm:text-base">
            {settings.subtitle}
          </p>
        </div>

        {/* Barra de seções principais (Mobile-First com rolagem horizontal) + CTA */}
        {!isAdminView && (
          <div className="space-y-2 border-t border-b border-[#0f2342] py-2">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <nav
                aria-label="Seções do jornal"
                className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0"
              >
                {PORTAL_SECTIONS.map((section) => (
                  <button
                    key={section}
                    type="button"
                    onClick={() => onSelectSection(section)}
                    className={`min-h-[38px] shrink-0 whitespace-nowrap px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition ${
                      activeSection === section
                        ? 'bg-[#0f2342] text-[#fdfbf3]'
                        : 'text-[#0f2342] hover:bg-[#0f2342]/10'
                    }`}
                  >
                    {section}
                  </button>
                ))}
              </nav>

              <button
                type="button"
                onClick={onOpenPublishAd}
                className="inline-flex min-h-[40px] w-full shrink-0 items-center justify-center gap-1.5 bg-amber-700 px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-amber-800 sm:w-auto"
              >
                <Megaphone className="h-3.5 w-3.5" />
                Publique seu anúncio
              </button>
            </div>

            {(activeSection === 'Capa' || activeSection === 'Notícias') && (
              <nav
                aria-label="Editorias de notícias"
                className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-t border-[#0f2342]/15 pt-2"
              >
                <span className="shrink-0 text-[10px] font-bold uppercase tracking-widest text-[#486581]">
                  Editorias:
                </span>
                <button
                  type="button"
                  onClick={() => onSelectCategory('Todas')}
                  className={`min-h-[32px] shrink-0 whitespace-nowrap rounded px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider transition ${
                    selectedCategory === 'Todas'
                      ? 'bg-amber-700 text-white'
                      : 'text-[#1e3a5f] hover:bg-[#0f2342]/10'
                  }`}
                >
                  Todas
                </button>
                {settings.categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => onSelectCategory(cat)}
                    className={`min-h-[32px] shrink-0 whitespace-nowrap rounded px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider transition ${
                      selectedCategory === cat
                        ? 'bg-amber-700 text-white'
                        : 'text-[#1e3a5f] hover:bg-[#0f2342]/10'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </nav>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
