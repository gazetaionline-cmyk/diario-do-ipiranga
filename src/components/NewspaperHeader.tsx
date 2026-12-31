import type { User } from 'firebase/auth';
import {
  Megaphone,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserCircle2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { SIGNS, useWeatherAndHoroscope } from '../hooks/useWeatherAndHoroscope';
import type { NewspaperSettings } from '../types/newspaper';
import type { PortalSection } from './CoverSections';
import { InstallAppButton } from './InstallAppButton';
import { IpirangaEmblem } from './IpirangaEmblem';
import { WeatherIcon } from './WeatherHoroscopeBar';
import { X_PROFILE_HANDLE, X_PROFILE_URL } from '../utils/socialLinks';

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
  showAdminButton?: boolean;
  user: User | null;
  isAdvertiserView: boolean;
  onOpenAdvertiser: () => void;
  activeRegion: string;
  onSelectRegion: (region: string) => void;
  suppressH1?: boolean;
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
  showAdminButton = false,
  user,
  isAdvertiserView,
  onOpenAdvertiser,
  activeRegion: _activeRegion,
  onSelectRegion: _onSelectRegion,
  suppressH1 = false,
}: NewspaperHeaderProps) {
  const [horoscopeOpen, setHoroscopeOpen] = useState(false);
  const {
    weather,
    weatherInfo,
    selectedSign,
    setSelectedSign,
    currentSign,
    horoscopeText,
  } = useWeatherAndHoroscope();

  const formattedDate = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  return (
    <header className="border-b-4 border-double border-[#0f2342] bg-[#fdfbf3] text-[#0f2342]">
      <div className="mx-auto max-w-6xl px-3 pt-2 pb-2 sm:px-4 sm:pt-3 sm:pb-4">
        {/* MOBILE (< sm): Cabeçalho ultra-compacto */}
        <div className="sm:hidden">
          {/* Linha 1: Logo pequeno + Nome pequeno + Ações compactas */}
          <div className="flex items-center justify-between gap-1.5 pb-1.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <IpirangaEmblem className="h-7 w-auto shrink-0" />
              <span
                aria-hidden="true"
                className="h-5 w-[1.5px] shrink-0 bg-[#0f2342]"
              />
              <span className="font-newspaper-title truncate text-lg font-extrabold tracking-tight text-[#0f2342]">
                {settings.title}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <InstallAppButton compact />
              <button
                type="button"
                onClick={onOpenAdvertiser}
                aria-label={
                  user
                    ? isAdvertiserView
                      ? 'Voltar'
                      : 'Meus Anúncios'
                    : 'Entrar'
                }
                title={
                  user
                    ? isAdvertiserView
                      ? 'Voltar'
                      : 'Meus Anúncios'
                    : 'Entrar'
                }
                className={`inline-flex items-center justify-center rounded border p-1.5 transition ${
                  isAdvertiserView
                    ? 'border-[#0f2342] bg-[#0f2342] text-[#fdfbf3]'
                    : 'border-[#0f2342]/30 bg-white/80 text-[#0f2342]'
                }`}
              >
                {user ? (
                  <UserCheck className="h-3.5 w-3.5 text-emerald-700" />
                ) : (
                  <UserCircle2 className="h-3.5 w-3.5" />
                )}
              </button>
              {showAdminButton && (
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  aria-label={isAdminView ? 'Voltar ao Jornal' : 'Admin'}
                  title={isAdminView ? 'Voltar ao Jornal' : 'Admin'}
                  className={`inline-flex items-center justify-center rounded border p-1.5 transition ${
                    isAdminView
                      ? 'border-[#0f2342] bg-[#0f2342] text-[#fdfbf3]'
                      : 'border-[#0f2342]/30 bg-white/80 text-[#0f2342]'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Linha 2: Bem pequeno — Edição, Temperatura SP e ícone pequeno de Horóscopo */}
          <div className="flex items-center justify-between gap-2 border-t border-[#0f2342]/15 py-1 text-[10px] text-[#1e3a5f]">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate font-semibold uppercase tracking-wider">
                {settings.editionLabel}
              </span>
              <span className="text-[#0f2342]/30">•</span>
              <span
                className="inline-flex shrink-0 items-center gap-1 font-bold text-[#0f2342]"
                title="Temperatura em São Paulo"
              >
                <WeatherIcon kind={weatherInfo.kind} className="h-3 w-3" />
                <span>SP {weather.temp}°C</span>
              </span>
              <span className="text-[#0f2342]/30">•</span>
              <a
                href={X_PROFILE_URL}
                target="_blank"
                rel="noopener noreferrer"
                title={`Seguir ${X_PROFILE_HANDLE} no X`}
                className="inline-flex shrink-0 items-center gap-0.5 font-bold text-[#0f2342] hover:text-amber-700"
              >
                <span>𝕏</span>
                <span className="hidden xs:inline">{X_PROFILE_HANDLE}</span>
              </a>
            </div>

            <button
              type="button"
              onClick={() => setHoroscopeOpen((v) => !v)}
              aria-label="Horóscopo do dia"
              aria-expanded={horoscopeOpen}
              title="Horóscopo do dia"
              className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold transition ${
                horoscopeOpen
                  ? 'border-[#0f2342] bg-[#0f2342] text-[#fdfbf3]'
                  : 'border-amber-700/30 bg-amber-50/90 text-amber-900'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              <span>{currentSign.symbol}</span>
            </button>
          </div>

          {/* Painel expansível do horóscopo ao tocar no ícone */}
          {horoscopeOpen && (
            <div className="mb-1.5 border border-[#0f2342]/20 bg-white/95 p-2.5 text-xs shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-800">
                  <Sparkles className="h-3 w-3" />
                  Horóscopo • {currentSign.symbol} {currentSign.name}
                </div>
                <div className="flex items-center gap-1.5">
                  <select
                    aria-label="Escolher signo"
                    value={selectedSign}
                    onChange={(e) => setSelectedSign(e.target.value)}
                    className="rounded border border-[#0f2342]/25 bg-[#fdfbf3] px-1.5 py-0.5 text-[11px] font-semibold text-[#0f2342] focus:outline-none"
                  >
                    {SIGNS.map((sign) => (
                      <option key={sign.id} value={sign.id}>
                        {sign.symbol} {sign.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setHoroscopeOpen(false)}
                    aria-label="Fechar horóscopo"
                    className="rounded p-0.5 text-[#486581] hover:bg-[#0f2342]/10"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <p className="font-newspaper-body mt-1.5 text-xs leading-snug text-[#1e3a5f]">
                {horoscopeText}
              </p>
            </div>
          )}
        </div>

        {/* DESKTOP / TABLET (>= sm): Barra superior de edição + Masthead clássico */}
        <div className="hidden sm:block">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#0f2342]/25 pb-2 text-xs uppercase tracking-widest text-[#1e3a5f]">
            <div className="flex flex-wrap items-center gap-3">
              <span>{settings.editionLabel}</span>
              <span className="text-[#0f2342]/30">•</span>
              <a
                href={X_PROFILE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-bold normal-case tracking-normal text-[#0f2342] hover:text-amber-700"
              >
                <span>𝕏</span>
                <span>{X_PROFILE_HANDLE}</span>
              </a>
            </div>

            <div className="flex items-center gap-2">
              <span className="capitalize">{formattedDate}</span>
              <InstallAppButton />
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
              {showAdminButton && (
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
              )}
            </div>
          </div>

          <div className="relative overflow-hidden py-5 text-center sm:py-7">
            {/* Marcas d'água sépia nas laterais (desktop) */}
            <img
              src="/watermark-trees.png"
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-0 hidden h-20 w-auto select-none opacity-55 md:block lg:h-24"
            />
            <img
              src="/watermark-museum.png"
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 right-0 hidden h-24 w-auto select-none opacity-60 md:block lg:h-28"
            />

            <div className="relative z-10 inline-flex max-w-full flex-row items-center justify-center gap-4 sm:gap-5">
              <IpirangaEmblem className="h-20 w-auto shrink-0 sm:h-24" />
              <span
                aria-hidden="true"
                className="my-1.5 w-[2px] self-stretch bg-[#0f2342]"
              />
              <div className="text-left">
                {activeSection === 'Capa' && !isAdminView && !isAdvertiserView && !suppressH1 ? (
                  <h1 className="font-newspaper-title text-4xl font-extrabold leading-none tracking-tight text-[#0f2342] md:text-5xl lg:text-6xl">
                    {settings.title}
                  </h1>
                ) : (
                  <p className="font-newspaper-title text-4xl font-extrabold leading-none tracking-tight text-[#0f2342] md:text-5xl lg:text-6xl">
                    {settings.title}
                  </p>
                )}
                <p className="font-newspaper-body mt-1.5 text-sm italic text-[#1e3a5f] md:text-base">
                  {settings.subtitle}
                </p>
                <div className="mt-2 flex justify-center">
                  <svg
                    viewBox="0 0 260 14"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    aria-hidden="true"
                    className="h-3 w-48 sm:w-56"
                  >
                    <path
                      d="M4 11C72 3.5 188 3.5 256 10.5"
                      stroke="#f59e0b"
                      strokeWidth="4.5"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Barra de seções principais (Mobile-First compacto) + CTA */}
        {!isAdminView && (
          <div className="space-y-1.5 border-t border-b border-[#0f2342] py-1.5 sm:space-y-2 sm:py-2">
            <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
              <nav
                aria-label="Seções do jornal"
                className="no-scrollbar flex items-center gap-1 overflow-x-auto sm:gap-1.5"
              >
                {PORTAL_SECTIONS.map((section) => (
                  <button
                    key={section}
                    type="button"
                    onClick={() => onSelectSection(section)}
                    className={`min-h-[30px] shrink-0 whitespace-nowrap px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider transition sm:min-h-[38px] sm:px-3 sm:py-1.5 sm:text-xs ${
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
                className="inline-flex min-h-[32px] w-full shrink-0 items-center justify-center gap-1.5 bg-amber-700 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-amber-800 sm:min-h-[40px] sm:w-auto sm:px-3.5 sm:py-2 sm:text-xs"
              >
                <Megaphone className="h-3.5 w-3.5" />
                Publique seu anúncio
              </button>
            </div>

            {(activeSection === 'Capa' || activeSection === 'Notícias') && (
              <nav
                aria-label="Editorias de notícias"
                className="no-scrollbar flex items-center gap-1 overflow-x-auto border-t border-[#0f2342]/15 pt-1.5 sm:gap-1.5 sm:pt-2"
              >
                <span className="shrink-0 text-[10px] font-bold uppercase tracking-widest text-[#486581]">
                  Editorias:
                </span>
                <button
                  type="button"
                  onClick={() => onSelectCategory('Todas')}
                  className={`min-h-[26px] shrink-0 whitespace-nowrap rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider transition sm:min-h-[32px] sm:px-2.5 sm:py-1 sm:text-[11px] ${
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
                    className={`min-h-[26px] shrink-0 whitespace-nowrap rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider transition sm:min-h-[32px] sm:px-2.5 sm:py-1 sm:text-[11px] ${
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
