import { Loader2, Save, X } from 'lucide-react';
import { useState } from 'react';
import { reviewAdSubmission } from '../services/moderationService';
import { updateAdContent } from '../services/newspaperService';
import type { Ad, NewspaperSettings } from '../types/newspaper';
import { BUSINESS_SEGMENTS } from './SearchFilterBar';

interface EditAdModalProps {
  ad: Ad | null;
  settings: NewspaperSettings;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function EditAdModal({
  ad,
  settings,
  onClose,
  onSaved,
}: EditAdModalProps) {
  const [advertiserName, setAdvertiserName] = useState(ad?.advertiserName || '');
  const [title, setTitle] = useState(ad?.title || '');
  const [body, setBody] = useState(ad?.body || '');
  const [priceInput, setPriceInput] = useState(
    typeof ad?.price === 'number' ? String(ad.price) : ''
  );
  const [location, setLocation] = useState(ad?.location || '');
  const [whatsapp, setWhatsapp] = useState(ad?.whatsapp || '');
  const [contact, setContact] = useState(ad?.contact || '');
  const [websiteUrl, setWebsiteUrl] = useState(ad?.websiteUrl || '');
  const [instagram, setInstagram] = useState(ad?.instagram || '');
  const [youtubeUrl, setYoutubeUrl] = useState(ad?.youtubeUrl || '');

  const [vehicleType, setVehicleType] = useState<'Carro' | 'Moto'>(
    ad?.vehicleType || 'Carro'
  );
  const [brandModel, setBrandModel] = useState(ad?.brandModel || '');
  const [vehicleYear, setVehicleYear] = useState(
    ad?.vehicleYear ? String(ad.vehicleYear) : ''
  );
  const [vehicleKm, setVehicleKm] = useState(
    ad?.vehicleKm ? String(ad.vehicleKm) : ''
  );
  const [propertyDeal, setPropertyDeal] = useState<'Venda' | 'Locação'>(
    ad?.propertyDeal || 'Venda'
  );
  const [bedrooms, setBedrooms] = useState(
    ad?.bedrooms ? String(ad.bedrooms) : ''
  );
  const [areaM2, setAreaM2] = useState(ad?.areaM2 ? String(ad.areaM2) : '');
  const [businessSegment, setBusinessSegment] = useState(
    ad?.businessSegment || BUSINESS_SEGMENTS[0]
  );
  const [openingHours, setOpeningHours] = useState(ad?.openingHours || '');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!ad) return null;

  const category = ad.category || 'Classificados';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim() || !advertiserName.trim()) {
      setError('Preencha nome do anunciante, título e descrição.');
      return;
    }

    setError('');
    setSaving(true);
    try {
      const modResult = await reviewAdSubmission({
        title: title.trim(),
        body: body.trim(),
        advertiserName: advertiserName.trim(),
        forbiddenWords: settings.forbiddenWords,
      });

      const parsedPrice = Number(priceInput.replace(',', '.'));

      await updateAdContent(ad.id, {
        advertiserName: advertiserName.trim(),
        title: (modResult.suggestedTitle || title).trim(),
        body: (modResult.suggestedBody || body).trim(),
        price: Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : 0,
        location: location.trim(),
        whatsapp: whatsapp.trim(),
        contact: contact.trim() || whatsapp.trim(),
        websiteUrl: websiteUrl.trim(),
        instagram: instagram.trim(),
        youtubeUrl: youtubeUrl.trim(),
        status: modResult.needsHumanReview
          ? 'pending_review'
          : ad.status === 'pending_review'
          ? 'active'
          : ad.status,
        moderationNote: modResult.reason || '',
        ...(category === 'Autos'
          ? {
              vehicleType,
              brandModel: brandModel.trim(),
              vehicleYear: Number(vehicleYear) || 0,
              vehicleKm: Number(vehicleKm) || 0,
            }
          : {}),
        ...(category === 'Imóveis'
          ? {
              propertyDeal,
              bedrooms: Number(bedrooms) || 0,
              areaM2: Number(areaM2) || 0,
            }
          : {}),
        ...(category === 'Guia Comercial'
          ? {
              businessSegment,
              openingHours: openingHours.trim(),
            }
          : {}),
      });

      await onSaved();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível salvar a edição.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#0f2342]/70 p-0 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto border-t-4 border-[#0f2342] bg-[#fdfbf3] p-5 shadow-2xl sm:border-2">
        <div className="flex items-start justify-between gap-3 border-b border-[#0f2342]/20 pb-3">
          <div>
            <h2 className="font-newspaper-title text-xl font-bold text-[#0f2342]">
              Editar Anúncio
            </h2>
            <p className="mt-0.5 text-xs text-[#486581]">
              Categoria: <strong>{category}</strong> • Expira em{' '}
              {new Date(ad.expiresAt).toLocaleDateString('pt-BR')} (travados)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1.5 text-[#0f2342] hover:bg-[#0f2342]/10"
            aria-label="Fechar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mt-3 border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold uppercase text-[#0f2342]">
                Anunciante / Empresa *
              </label>
              <input
                type="text"
                required
                value={advertiserName}
                onChange={(e) => setAdvertiserName(e.target.value)}
                className="mt-1 min-h-[40px] w-full border border-[#0f2342]/30 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-[#0f2342]">
                Preço (R$)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={priceInput}
                onChange={(e) => setPriceInput(e.target.value)}
                placeholder="0,00"
                className="mt-1 min-h-[40px] w-full border border-[#0f2342]/30 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-[#0f2342]">
              Título *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 min-h-[40px] w-full border border-[#0f2342]/30 bg-white px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-[#0f2342]">
              Descrição *
            </label>
            <textarea
              rows={4}
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="mt-1 w-full border border-[#0f2342]/30 bg-white px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold uppercase text-[#0f2342]">
                WhatsApp
              </label>
              <input
                type="tel"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                className="mt-1 min-h-[40px] w-full border border-[#0f2342]/30 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-[#0f2342]">
                Localização / Bairro
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="mt-1 min-h-[40px] w-full border border-[#0f2342]/30 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-bold uppercase text-[#0f2342]">
                Site
              </label>
              <input
                type="url"
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                placeholder="https://..."
                className="mt-1 min-h-[40px] w-full border border-[#0f2342]/30 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-[#0f2342]">
                Instagram
              </label>
              <input
                type="text"
                value={instagram}
                onChange={(e) => setInstagram(e.target.value)}
                placeholder="@sualoja"
                className="mt-1 min-h-[40px] w-full border border-[#0f2342]/30 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-[#0f2342]">
                YouTube
              </label>
              <input
                type="url"
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                placeholder="https://youtu.be/..."
                className="mt-1 min-h-[40px] w-full border border-[#0f2342]/30 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-[#0f2342]">
              Contato / Endereço adicional
            </label>
            <input
              type="text"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              className="mt-1 min-h-[40px] w-full border border-[#0f2342]/30 bg-white px-3 py-2 text-sm"
            />
          </div>

          {category === 'Autos' && (
            <div className="grid gap-3 border border-[#0f2342]/20 bg-white p-3 sm:grid-cols-2">
              <select
                value={vehicleType}
                onChange={(e) =>
                  setVehicleType(e.target.value as 'Carro' | 'Moto')
                }
                className="border border-stone-300 px-2.5 py-1.5 text-sm"
              >
                <option value="Carro">Carro</option>
                <option value="Moto">Moto</option>
              </select>
              <input
                type="text"
                value={brandModel}
                onChange={(e) => setBrandModel(e.target.value)}
                placeholder="Marca / Modelo"
                className="border border-stone-300 px-2.5 py-1.5 text-sm"
              />
              <input
                type="number"
                value={vehicleYear}
                onChange={(e) => setVehicleYear(e.target.value)}
                placeholder="Ano"
                className="border border-stone-300 px-2.5 py-1.5 text-sm"
              />
              <input
                type="number"
                value={vehicleKm}
                onChange={(e) => setVehicleKm(e.target.value)}
                placeholder="Km"
                className="border border-stone-300 px-2.5 py-1.5 text-sm"
              />
            </div>
          )}

          {category === 'Imóveis' && (
            <div className="grid gap-3 border border-[#0f2342]/20 bg-white p-3 sm:grid-cols-3">
              <select
                value={propertyDeal}
                onChange={(e) =>
                  setPropertyDeal(e.target.value as 'Venda' | 'Locação')
                }
                className="border border-stone-300 px-2.5 py-1.5 text-sm"
              >
                <option value="Venda">Venda</option>
                <option value="Locação">Locação</option>
              </select>
              <input
                type="number"
                value={bedrooms}
                onChange={(e) => setBedrooms(e.target.value)}
                placeholder="Quartos"
                className="border border-stone-300 px-2.5 py-1.5 text-sm"
              />
              <input
                type="number"
                value={areaM2}
                onChange={(e) => setAreaM2(e.target.value)}
                placeholder="Área (m²)"
                className="border border-stone-300 px-2.5 py-1.5 text-sm"
              />
            </div>
          )}

          {category === 'Guia Comercial' && (
            <div className="grid gap-3 border border-[#0f2342]/20 bg-white p-3 sm:grid-cols-2">
              <select
                value={businessSegment}
                onChange={(e) => setBusinessSegment(e.target.value)}
                className="border border-stone-300 px-2.5 py-1.5 text-sm"
              >
                {BUSINESS_SEGMENTS.map((seg) => (
                  <option key={seg} value={seg}>
                    {seg}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={openingHours}
                onChange={(e) => setOpeningHours(e.target.value)}
                placeholder="Horário"
                className="border border-stone-300 px-2.5 py-1.5 text-sm"
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] border border-[#0f2342]/30 px-4 py-2 text-xs font-bold uppercase text-[#0f2342]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[42px] items-center gap-1.5 bg-[#0f2342] px-5 py-2 text-xs font-bold uppercase tracking-wider text-white hover:bg-amber-700 disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Salvar alterações
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
