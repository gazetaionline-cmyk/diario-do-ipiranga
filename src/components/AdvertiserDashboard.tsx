import type { User } from 'firebase/auth';
import {
  Eye,
  LogOut,
  MessageCircle,
  PauseCircle,
  Pencil,
  PlayCircle,
  PlusCircle,
  RefreshCw,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useState } from 'react';
import { deleteAd, renewAd, updateAdStatus } from '../services/newspaperService';
import type { Ad, NewspaperSettings, UserProfile } from '../types/newspaper';
import { formatCpf } from '../utils/cpfAndSlug';
import { EditAdModal } from './EditAdModal';

interface AdvertiserDashboardProps {
  user: User;
  profile: UserProfile | null;
  ads: Ad[];
  settings: NewspaperSettings;
  onOpenAuthCpf: () => void;
  onOpenPublish: () => void;
  onSelectAd: (ad: Ad) => void;
  onSignOut: () => void;
  onRefresh: () => Promise<void>;
}

export function AdvertiserDashboard({
  user,
  profile,
  ads,
  settings,
  onOpenAuthCpf,
  onOpenPublish,
  onSelectAd,
  onSignOut,
  onRefresh,
}: AdvertiserDashboardProps) {
  const [editingAd, setEditingAd] = useState<Ad | null>(null);
  const myAds = ads.filter(
    (ad) =>
      ad.ownerUid === user.uid ||
      (profile?.cpf && ad.ownerCpf === profile.cpf)
  );

  const totalViews = myAds.reduce((sum, a) => sum + (a.views || 0), 0);
  const totalClicks = myAds.reduce((sum, a) => sum + (a.whatsappClicks || 0), 0);

  const handleToggleStatus = async (ad: Ad) => {
    const next = ad.status === 'active' ? 'paused' : 'active';
    await updateAdStatus(ad.id, next);
    await onRefresh();
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Deseja excluir este anúncio permanentemente?')) return;
    await deleteAd(id);
    await onRefresh();
  };

  const handleRenew = async (id: string) => {
    await renewAd(id, 7);
    await onRefresh();
  };

  return (
    <section className="mx-auto max-w-5xl px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#0f2342] pb-4">
        <div className="flex items-center gap-3">
          {user.photoURL && (
            <img
              src={user.photoURL}
              alt={user.displayName || 'Anunciante'}
              className="h-12 w-12 rounded-full border border-[#0f2342]/30"
            />
          )}
          <div>
            <h2 className="font-newspaper-title text-2xl font-extrabold text-[#0f2342]">
              Painel do Anunciante
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#486581]">
              <span>{user.displayName || user.email}</span>
              <span>•</span>
              {profile?.cpf ? (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                  <UserCheck className="h-3.5 w-3.5" />
                  CPF: {formatCpf(profile.cpf)}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onOpenAuthCpf}
                  className="font-bold text-amber-800 underline"
                >
                  Cadastrar CPF obrigatório
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenPublish}
            className="inline-flex min-h-[40px] items-center gap-1.5 bg-amber-700 px-4 py-2 text-xs font-bold uppercase tracking-wider text-white hover:bg-amber-800"
          >
            <PlusCircle className="h-4 w-4" />
            Novo anúncio
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex min-h-[40px] items-center gap-1.5 border border-[#0f2342]/30 bg-white px-3 py-2 text-xs font-semibold text-[#0f2342] hover:border-[#0f2342]"
          >
            <LogOut className="h-4 w-4" />
            Sair
          </button>
        </div>
      </div>

      {/* Resumo de estatísticas */}
      <div className="mt-5 grid grid-cols-3 gap-3">
        <div className="border border-[#0f2342]/20 bg-white/85 p-3.5 text-center">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#486581]">
            Meus Anúncios
          </div>
          <div className="font-newspaper-title mt-1 text-2xl font-extrabold text-[#0f2342]">
            {myAds.length}
          </div>
        </div>
        <div className="border border-[#0f2342]/20 bg-white/85 p-3.5 text-center">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#486581]">
            Visualizações
          </div>
          <div className="font-newspaper-title mt-1 text-2xl font-extrabold text-[#0f2342]">
            {totalViews}
          </div>
        </div>
        <div className="border border-[#0f2342]/20 bg-white/85 p-3.5 text-center">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#486581]">
            Cliques WhatsApp
          </div>
          <div className="font-newspaper-title mt-1 text-2xl font-extrabold text-emerald-700">
            {totalClicks}
          </div>
        </div>
      </div>

      {/* Lista de anúncios */}
      <div className="mt-6 space-y-3">
        {myAds.length === 0 ? (
          <div className="border border-dashed border-[#0f2342]/30 bg-white/60 p-8 text-center text-sm text-[#486581]">
            Você ainda não publicou nenhum anúncio. Seu 1º anúncio nos
            Classificados Gerais é gratuito!
          </div>
        ) : (
          myAds.map((ad) => {
            const sizeName =
              settings.adSizes.find((s) => s.id === ad.sizeId)?.name ||
              ad.sizeId;
            return (
            <div
              key={ad.id}
              className="flex flex-col justify-between gap-4 border border-[#0f2342]/25 bg-white/90 p-4 sm:flex-row sm:items-center"
            >
              <div className="flex items-start gap-3">
                {ad.imageUrl && (
                  <img
                    src={ad.imageUrl}
                    alt={ad.title}
                    className="h-16 w-20 shrink-0 border border-[#0f2342]/20 object-cover"
                  />
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-wider">
                    <span className="text-amber-800">
                      {ad.category || 'Classificados'}
                    </span>
                    <span className="rounded bg-[#0f2342]/10 px-1.5 py-0.5 text-[#0f2342]">
                      {sizeName}
                    </span>
                    {ad.slotLabel && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900">
                        {ad.slotLabel}
                      </span>
                    )}
                    <span
                      className={`rounded px-1.5 py-0.5 ${
                        ad.status === 'active'
                          ? 'bg-emerald-100 text-emerald-800'
                          : ad.status === 'pending_review'
                          ? 'bg-purple-100 text-purple-900'
                          : ad.status === 'pending_payment'
                          ? 'bg-sky-100 text-sky-900'
                          : ad.status === 'paused'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-stone-200 text-stone-700'
                      }`}
                    >
                      {ad.status === 'active'
                        ? 'Ativo'
                        : ad.status === 'pending_review'
                        ? 'Em análise'
                        : ad.status === 'pending_payment'
                        ? 'Aguardando Pix'
                        : ad.status === 'paused'
                        ? 'Pausado'
                        : 'Expirado'}
                    </span>
                    {ad.couponCode ? (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900">
                        Cupom {ad.couponCode}
                      </span>
                    ) : (
                      ad.pricePaid === 0 && (
                        <span className="rounded bg-blue-100 px-1.5 py-0.5 text-blue-900">
                          Gratuito (CPF)
                        </span>
                      )
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectAd(ad)}
                    className="font-newspaper-title mt-1 text-left text-lg font-bold text-[#0f2342] hover:underline"
                  >
                    {ad.title}
                  </button>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[#486581]">
                    <span className="inline-flex items-center gap-1">
                      <Eye className="h-3.5 w-3.5" /> {ad.views || 0} views
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MessageCircle className="h-3.5 w-3.5" />{' '}
                      {ad.whatsappClicks || 0} cliques
                    </span>
                    <span>
                      Expira em {new Date(ad.expiresAt).toLocaleDateString('pt-BR')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingAd(ad)}
                  className="inline-flex min-h-[38px] items-center gap-1 border border-[#0f2342]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#0f2342] hover:border-[#0f2342]"
                >
                  <Pencil className="h-3.5 w-3.5" /> Editar
                </button>
                {ad.status !== 'expired' &&
                  ad.status !== 'pending_review' &&
                  ad.status !== 'pending_payment' && (
                  <button
                    type="button"
                    onClick={() => handleToggleStatus(ad)}
                    className="inline-flex min-h-[38px] items-center gap-1 border border-[#0f2342]/30 px-3 py-1.5 text-xs font-semibold text-[#0f2342] hover:border-[#0f2342]"
                  >
                    {ad.status === 'active' ? (
                      <>
                        <PauseCircle className="h-4 w-4" /> Pausar
                      </>
                    ) : (
                      <>
                        <PlayCircle className="h-4 w-4" /> Reativar
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleRenew(ad.id)}
                  className="inline-flex min-h-[38px] items-center gap-1 border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> +7 dias
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(ad.id)}
                  className="inline-flex min-h-[38px] items-center gap-1 border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="h-4 w-4" /> Excluir
                </button>
              </div>
            </div>
            );
          })
        )}
      </div>

      {editingAd && (
        <EditAdModal
          ad={editingAd}
          settings={settings}
          onClose={() => setEditingAd(null)}
          onSaved={onRefresh}
        />
      )}
    </section>
  );
}
