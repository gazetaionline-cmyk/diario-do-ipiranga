import {
  AtSign,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Globe,
  MapPin,
  MessageCircle,
  Share2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { incrementAdMetric } from '../services/newspaperService';
import type { Ad } from '../types/newspaper';
import { buildWhatsAppUrl, extractYouTubeId } from '../utils/cpfAndSlug';

interface AdDetailModalProps {
  ad: Ad | null;
  onClose: () => void;
  onMetricUpdated?: (id: string, field: 'views' | 'whatsappClicks') => void;
}

export function AdDetailModal({ ad, onClose, onMetricUpdated }: AdDetailModalProps) {
  const [copied, setCopied] = useState(false);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);

  useEffect(() => {
    setActivePhotoIndex(0);
    if (!ad) return;
    incrementAdMetric(ad.id, 'views').then(() => {
      onMetricUpdated?.(ad.id, 'views');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ad?.id]);

  if (!ad) return null;

  const youtubeId = extractYouTubeId(ad.youtubeUrl);
  const whatsappUrl = buildWhatsAppUrl(ad.whatsapp || ad.contact, ad.title);

  const normalizedWebsite = ad.websiteUrl
    ? ad.websiteUrl.startsWith('http')
      ? ad.websiteUrl
      : `https://${ad.websiteUrl}`
    : null;

  const normalizedInstagram = ad.instagram
    ? ad.instagram.startsWith('http')
      ? ad.instagram
      : `https://instagram.com/${ad.instagram.replace(/^@/, '').trim()}`
    : null;

  const createdDate = new Date(ad.createdAt);
  const expiresDate = new Date(ad.expiresAt);
  const now = Date.now();
  const daysActive = Math.max(
    1,
    Math.ceil((now - createdDate.getTime()) / (1000 * 60 * 60 * 24))
  );
  const daysRemaining = Math.max(
    0,
    Math.ceil((expiresDate.getTime() - now) / (1000 * 60 * 60 * 24))
  );

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/anuncio/${ad.slug || ad.id}`
      : '';

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: ad.title,
          text: `${ad.title} — Diário do Ipiranga`,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback para copiar link
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Silencioso
    }
  };

  const handleWhatsAppClick = () => {
    incrementAdMetric(ad.id, 'whatsappClicks').then(() => {
      onMetricUpdated?.(ad.id, 'whatsappClicks');
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#0f2342]/70 p-0 sm:items-center sm:p-4">
      <div className="max-h-[94vh] w-full max-w-2xl overflow-y-auto border-t-4 border-[#0f2342] bg-[#fdfbf3] shadow-2xl sm:border-2">
        {/* Topo fixo no mobile */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#0f2342]/20 bg-[#fdfbf3]/95 px-4 py-3 backdrop-blur">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-amber-800">
            <span>{ad.category || 'Classificados'}</span>
            {ad.location && (
              <>
                <span>•</span>
                <span className="inline-flex items-center gap-1 text-[#1e3a5f]">
                  <MapPin className="h-3 w-3" />
                  {ad.location}
                </span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1.5 text-[#0f2342] hover:bg-[#0f2342]/10"
            aria-label="Fechar anúncio"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6">
          {/* Galeria de imagens */}
          {(() => {
            const photos = [ad.imageUrl, ...(ad.galleryUrls || [])].filter(
              Boolean
            );
            if (photos.length === 0) return null;
            const safeIndex = Math.min(activePhotoIndex, photos.length - 1);
            const currentPhoto = photos[safeIndex];

            return (
              <div>
                <div className="relative overflow-hidden border border-[#0f2342]/20 bg-white">
                  <img
                    src={currentPhoto}
                    alt={`${ad.title} — foto ${safeIndex + 1}`}
                    className="max-h-80 w-full object-cover"
                  />
                  {photos.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setActivePhotoIndex((prev) =>
                            prev === 0 ? photos.length - 1 : prev - 1
                          )
                        }
                        className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-[#0f2342]/80 p-1.5 text-white transition hover:bg-[#0f2342]"
                        aria-label="Foto anterior"
                      >
                        <ChevronLeft className="h-5 w-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setActivePhotoIndex((prev) =>
                            prev === photos.length - 1 ? 0 : prev + 1
                          )
                        }
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-[#0f2342]/80 p-1.5 text-white transition hover:bg-[#0f2342]"
                        aria-label="Próxima foto"
                      >
                        <ChevronRight className="h-5 w-5" />
                      </button>
                      <span className="absolute bottom-2 right-2 rounded bg-[#0f2342]/80 px-2 py-0.5 text-[11px] font-bold text-white">
                        {safeIndex + 1} / {photos.length}
                      </span>
                    </>
                  )}
                </div>

                {photos.length > 1 && (
                  <div className="mt-2 grid grid-cols-4 gap-2">
                    {photos.map((photoUrl, idx) => (
                      <button
                        key={`${photoUrl}-${idx}`}
                        type="button"
                        onClick={() => setActivePhotoIndex(idx)}
                        className={`aspect-4/3 overflow-hidden border-2 transition ${
                          idx === safeIndex
                            ? 'border-amber-700 ring-1 ring-amber-700'
                            : 'border-[#0f2342]/20 opacity-75 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={photoUrl}
                          alt={`Miniatura ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Título e Preço */}
          <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="font-newspaper-title text-2xl font-extrabold leading-tight text-[#0f2342] sm:text-3xl">
                {ad.title}
              </h2>
              <p className="mt-1 text-xs font-semibold text-[#486581]">
                Anunciado por <strong className="text-[#0f2342]">{ad.advertiserName}</strong>
              </p>
            </div>

            {typeof ad.price === 'number' && ad.price > 0 && (
              <div className="border border-[#0f2342] bg-white px-3.5 py-2 text-right">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#486581]">
                  Valor
                </div>
                <div className="font-newspaper-title text-xl font-extrabold text-[#0f2342]">
                  R$ {ad.price.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </div>
              </div>
            )}
          </div>

          {/* Descrição */}
          <p className="font-newspaper-body mt-4 whitespace-pre-line text-base leading-relaxed text-[#1e3a5f]">
            {ad.body}
          </p>

          {/* Ficha técnica específica (Autos, Imóveis, Guia Comercial) */}
          {(ad.vehicleType ||
            ad.brandModel ||
            ad.vehicleYear ||
            ad.propertyDeal ||
            ad.bedrooms ||
            ad.businessSegment ||
            ad.openingHours) && (
            <div className="mt-4 flex flex-wrap gap-2">
              {ad.vehicleType && (
                <span className="border border-[#0f2342]/20 bg-white px-2.5 py-1 text-xs font-semibold text-[#0f2342]">
                  {ad.vehicleType}
                </span>
              )}
              {ad.brandModel && (
                <span className="border border-[#0f2342]/20 bg-white px-2.5 py-1 text-xs font-semibold text-[#0f2342]">
                  {ad.brandModel}
                </span>
              )}
              {ad.vehicleYear && (
                <span className="border border-[#0f2342]/20 bg-white px-2.5 py-1 text-xs font-semibold text-[#0f2342]">
                  Ano {ad.vehicleYear}
                </span>
              )}
              {ad.vehicleKm && (
                <span className="border border-[#0f2342]/20 bg-white px-2.5 py-1 text-xs font-semibold text-[#0f2342]">
                  {ad.vehicleKm.toLocaleString('pt-BR')} km
                </span>
              )}
              {ad.propertyDeal && (
                <span className="border border-[#0f2342]/20 bg-white px-2.5 py-1 text-xs font-semibold text-[#0f2342]">
                  {ad.propertyDeal}
                </span>
              )}
              {ad.bedrooms && (
                <span className="border border-[#0f2342]/20 bg-white px-2.5 py-1 text-xs font-semibold text-[#0f2342]">
                  {ad.bedrooms} quartos
                </span>
              )}
              {ad.areaM2 && (
                <span className="border border-[#0f2342]/20 bg-white px-2.5 py-1 text-xs font-semibold text-[#0f2342]">
                  {ad.areaM2} m²
                </span>
              )}
              {ad.businessSegment && (
                <span className="border border-[#0f2342]/20 bg-white px-2.5 py-1 text-xs font-semibold text-[#0f2342]">
                  {ad.businessSegment}
                </span>
              )}
              {ad.openingHours && (
                <span className="border border-[#0f2342]/20 bg-white px-2.5 py-1 text-xs font-semibold text-[#0f2342]">
                  {ad.openingHours}
                </span>
              )}
            </div>
          )}

          {/* Links externos: Site e Instagram */}
          {(normalizedWebsite || normalizedInstagram) && (
            <div className="mt-4 flex flex-wrap gap-2">
              {normalizedWebsite && (
                <a
                  href={normalizedWebsite}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] items-center gap-1.5 border border-[#0f2342]/30 bg-white px-3 py-1.5 text-xs font-bold text-[#0f2342] transition hover:border-[#0f2342]"
                >
                  <Globe className="h-3.5 w-3.5 text-amber-800" />
                  Visitar Site
                </a>
              )}
              {normalizedInstagram && (
                <a
                  href={normalizedInstagram}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] items-center gap-1.5 border border-[#0f2342]/30 bg-white px-3 py-1.5 text-xs font-bold text-[#0f2342] transition hover:border-[#0f2342]"
                >
                  <AtSign className="h-3.5 w-3.5 text-pink-700" />
                  {ad.instagram?.startsWith('http')
                    ? 'Instagram'
                    : `@${ad.instagram?.replace(/^@/, '')}`}
                </a>
              )}
            </div>
          )}

          {/* Vídeo do YouTube */}
          {youtubeId && (
            <div className="mt-5">
              <div className="mb-1.5 text-xs font-bold uppercase tracking-wider text-[#0f2342]">
                Vídeo do Anúncio
              </div>
              <div className="aspect-video w-full overflow-hidden border border-[#0f2342]/25 bg-black">
                <iframe
                  src={`https://www.youtube.com/embed/${youtubeId}`}
                  title={`Vídeo: ${ad.title}`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="h-full w-full"
                />
              </div>
            </div>
          )}

          {/* Estatísticas do anúncio */}
          <div className="mt-5 grid grid-cols-2 gap-2 border-y border-[#0f2342]/20 py-3 text-xs text-[#1e3a5f] sm:grid-cols-4">
            <div className="flex items-center gap-1.5">
              <Eye className="h-4 w-4 text-amber-800" />
              <span>
                <strong>{ad.views ?? 0}</strong> visualizações
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <MessageCircle className="h-4 w-4 text-emerald-700" />
              <span>
                <strong>{ad.whatsappClicks ?? 0}</strong> cliques
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-[#0f2342]" />
              <span>{createdDate.toLocaleDateString('pt-BR')}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-[#0f2342]" />
              <span>
                {daysActive}d no ar ({daysRemaining}d rest.)
              </span>
            </div>
          </div>

          {/* Ações Mobile-First: WhatsApp + Compartilhar */}
          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
            {whatsappUrl ? (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleWhatsAppClick}
                className="flex min-h-[48px] flex-1 items-center justify-center gap-2 bg-emerald-700 px-4 py-3 text-sm font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-emerald-800"
              >
                <MessageCircle className="h-5 w-5" />
                Chamar no WhatsApp
              </a>
            ) : (
              ad.contact && (
                <div className="flex min-h-[48px] flex-1 items-center justify-center border border-[#0f2342]/25 bg-white px-4 py-3 text-sm font-bold text-[#0f2342]">
                  Contato: {ad.contact}
                </div>
              )
            )}

            <button
              type="button"
              onClick={handleShare}
              className="flex min-h-[48px] items-center justify-center gap-2 border border-[#0f2342] bg-white px-5 py-3 text-xs font-bold uppercase tracking-wider text-[#0f2342] transition hover:bg-[#0f2342] hover:text-[#fdfbf3]"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-emerald-700" />
                  Link copiado!
                </>
              ) : (
                <>
                  <Share2 className="h-4 w-4" />
                  Compartilhar
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
