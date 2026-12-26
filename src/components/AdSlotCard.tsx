import {
  AtSign,
  Camera,
  Eye,
  Globe,
  Megaphone,
  MessageCircle,
  Phone,
  PlayCircle,
  PlusCircle,
} from 'lucide-react';
import type { Ad, AdSizeConfig } from '../types/newspaper';

interface AdSlotCardProps {
  ad?: Ad;
  sizeConfig: AdSizeConfig;
  onPublishHere: (sizeId: string) => void;
  onSelectAd?: (ad: Ad) => void;
}

export function AdSlotCard({
  ad,
  sizeConfig,
  onPublishHere,
  onSelectAd,
}: AdSlotCardProps) {
  if (!ad) {
    return (
      <div
        className={`flex flex-col items-center justify-center border-2 border-dashed border-[#0f2342]/30 bg-white/70 p-5 text-center transition hover:border-amber-700 hover:bg-amber-50/60 ${
          sizeConfig.colSpan === 2 ? 'md:col-span-2' : ''
        }`}
      >
        <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-amber-900">
          <Megaphone className="h-3 w-3" />
          Espaço Disponível • {sizeConfig.name}
        </div>
        <h3 className="font-newspaper-title text-lg font-bold text-[#0f2342]">
          Publique seu anúncio aqui
        </h3>
        <p className="mt-1 max-w-md text-xs text-[#334e68]">
          {sizeConfig.description} A partir de{' '}
          <strong className="text-[#0f2342]">
            R$ {sizeConfig.basePrice.toFixed(2).replace('.', ',')}
          </strong>
          . Publicação imediata!
        </p>
        <button
          type="button"
          onClick={() => onPublishHere(sizeConfig.id)}
          className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 bg-[#0f2342] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#fdfbf3] transition hover:bg-amber-700"
        >
          <PlusCircle className="h-3.5 w-3.5" />
          Anunciar agora
        </button>
      </div>
    );
  }

  const isLarge = sizeConfig.colSpan === 2 || sizeConfig.id === 'large';

  return (
    <article
      onClick={() => onSelectAd?.(ad)}
      className={`group flex flex-col justify-between bg-white/90 p-3.5 shadow-sm ${
        isLarge
          ? 'border-2 border-amber-700 md:col-span-2'
          : 'border border-[#0f2342]'
      } ${onSelectAd ? 'cursor-pointer transition hover:border-amber-700' : ''}`}
    >
      <div>
        <div className="mb-2 flex items-center justify-between border-b border-[#0f2342]/15 pb-1 text-[10px] font-bold uppercase tracking-widest text-[#486581]">
          <span>Publicidade • {sizeConfig.name}</span>
          <span>{ad.advertiserName}</span>
        </div>

        <div
          className="relative w-full overflow-hidden border border-[#0f2342]/20 bg-[#fdfbf3]"
          style={{
            aspectRatio: `${sizeConfig.aspectWidth} / ${sizeConfig.aspectHeight}`,
          }}
        >
          <img
            src={ad.imageUrl}
            alt={ad.title}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
          />
          {ad.galleryUrls && ad.galleryUrls.length > 0 && (
            <span
              className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 rounded bg-[#0f2342]/85 px-1.5 py-0.5 text-[10px] font-bold text-[#fdfbf3] backdrop-blur-xs"
              title={`${1 + ad.galleryUrls.length} fotos`}
            >
              <Camera className="h-3 w-3" />
              {1 + ad.galleryUrls.length}
            </span>
          )}
        </div>

        <h3 className="font-newspaper-title mt-3 text-lg font-bold leading-snug text-[#0f2342]">
          {ad.title}
        </h3>
        <p className="font-newspaper-body mt-1 text-sm leading-relaxed text-[#1e3a5f]">
          {ad.body}
        </p>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#0f2342]/15 pt-2">
        <div className="flex min-w-0 items-center gap-2">
          {typeof ad.price === 'number' && ad.price > 0 && (
            <span className="truncate text-xs font-bold text-[#0f2342]">
              R$ {ad.price.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </span>
          )}
          <div className="flex items-center gap-1.5 text-[#334e68]">
            {ad.contact?.trim() && (
              <span
                title="Telefone / Contato disponível"
                className="inline-flex items-center"
              >
                <Phone className="h-3.5 w-3.5" />
              </span>
            )}
            {ad.whatsapp?.trim() && (
              <span
                title="WhatsApp disponível"
                className="inline-flex items-center text-emerald-700"
              >
                <MessageCircle className="h-3.5 w-3.5" />
              </span>
            )}
            {ad.websiteUrl?.trim() && (
              <span title="Site disponível" className="inline-flex items-center">
                <Globe className="h-3.5 w-3.5" />
              </span>
            )}
            {ad.instagram?.trim() && (
              <span
                title="Instagram disponível"
                className="inline-flex items-center"
              >
                <AtSign className="h-3.5 w-3.5" />
              </span>
            )}
            {ad.youtubeUrl?.trim() && (
              <span
                title="Vídeo disponível"
                className="inline-flex items-center text-red-700"
              >
                <PlayCircle className="h-3.5 w-3.5" />
              </span>
            )}
            {!(typeof ad.price === 'number' && ad.price > 0) &&
              !ad.contact?.trim() &&
              !ad.whatsapp?.trim() &&
              !ad.websiteUrl?.trim() &&
              !ad.instagram?.trim() &&
              !ad.youtubeUrl?.trim() && (
                <span className="text-xs font-bold text-[#0f2342]">
                  Ver detalhes →
                </span>
              )}
          </div>
        </div>
        <span
          className="inline-flex shrink-0 items-center gap-2 text-[10px] font-medium text-[#627d98]"
          title="Visualizações e cliques no WhatsApp"
        >
          <span className="inline-flex items-center gap-0.5">
            <Eye className="h-3 w-3" />
            {ad.views ?? 0}
          </span>
          <span className="inline-flex items-center gap-0.5">
            <MessageCircle className="h-3 w-3" />
            {ad.whatsappClicks ?? 0}
          </span>
        </span>
      </div>
    </article>
  );
}
