import type { User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ImagePlus,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Cropper, { type Area } from 'react-easy-crop';
import { db } from '../lib/firebase';
import {
  countActiveFreeAdsByCpf,
  createAd,
  uploadAdImage,
} from '../services/newspaperService';
import { reviewAdSubmission } from '../services/moderationService';
import {
  checkPixPaymentStatus,
  createPixPayment,
  type PixPaymentData,
} from '../services/paymentService';
import type {
  Ad,
  AdCategory,
  NewspaperSettings,
  UserProfile,
} from '../types/newspaper';
import { compressImageFile, getCroppedImageBlob } from '../utils/imageCrop';
import { AdSlotCard } from './AdSlotCard';
import { BUSINESS_SEGMENTS } from './SearchFilterBar';

export interface AdSlotTarget {
  slotId: string;
  slotLabel: string;
  category?: AdCategory;
}

interface PublishAdModalProps {
  isOpen: boolean;
  initialSizeId?: string;
  initialSlot?: AdSlotTarget | null;
  settings: NewspaperSettings;
  user: User | null;
  profile: UserProfile | null;
  existingAds: Ad[];
  onRequireAuth: () => void;
  onClose: () => void;
  onPublished: (ad: Ad) => void;
}

type Step = 1 | 2 | 3;

const AD_CATEGORIES: AdCategory[] = [
  'Classificados',
  'Autos',
  'Imóveis',
  'Guia Comercial',
];

export function PublishAdModal({
  isOpen,
  initialSizeId,
  initialSlot,
  settings,
  user,
  profile,
  existingAds,
  onRequireAuth,
  onClose,
  onPublished,
}: PublishAdModalProps) {
  const [step, setStep] = useState<Step>(1);
  const [category, setCategory] = useState<AdCategory>(
    initialSlot?.category || 'Classificados'
  );
  const [sizeId, setSizeId] = useState<string>(
    initialSizeId || settings.adSizes[0]?.id || 'small'
  );
  const [durationId, setDurationId] = useState<string>(
    settings.adDurations[1]?.id || settings.adDurations[0]?.id || '7d'
  );

  const [advertiserName, setAdvertiserName] = useState(user?.displayName || '');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [contact, setContact] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [location, setLocation] = useState('Ipiranga, São Paulo - SP');
  const [priceInput, setPriceInput] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [instagram, setInstagram] = useState('');

  // Campos específicos por categoria
  const [vehicleType, setVehicleType] = useState<'Carro' | 'Moto'>('Carro');
  const [brandModel, setBrandModel] = useState('');
  const [vehicleYear, setVehicleYear] = useState('');
  const [vehicleKm, setVehicleKm] = useState('');
  const [propertyDeal, setPropertyDeal] = useState<'Venda' | 'Locação'>('Venda');
  const [bedrooms, setBedrooms] = useState('');
  const [areaM2, setAreaM2] = useState('');
  const [businessSegment, setBusinessSegment] = useState(BUSINESS_SEGMENTS[0]);
  const [openingHours, setOpeningHours] = useState('');

  // Upload e recorte
  const [rawImageUrl, setRawImageUrl] = useState<string>('');
  const [lowResWarning, setLowResWarning] = useState<string>('');
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);
  const [croppedBlob, setCroppedBlob] = useState<Blob | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState<string>('');
  const [extraPhotos, setExtraPhotos] = useState<
    Array<{ blob: Blob; previewUrl: string }>
  >([]);

  const supportsMultiPhotos = category === 'Autos' || category === 'Imóveis';
  const MAX_EXTRA_PHOTOS = 3;

  const [couponInput, setCouponInput] = useState('');
  const [error, setError] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);

  const [pendingAd, setPendingAd] = useState<Ad | null>(null);
  const [pixData, setPixData] = useState<PixPaymentData | null>(null);
  const [pixCopied, setPixCopied] = useState(false);
  const [isCheckingPix, setIsCheckingPix] = useState(false);
  const [pixConfirmed, setPixConfirmed] = useState(false);

  const selectedSize = useMemo(
    () => settings.adSizes.find((s) => s.id === sizeId) || settings.adSizes[0],
    [settings.adSizes, sizeId]
  );

  const selectedDuration = useMemo(
    () =>
      settings.adDurations.find((d) => d.id === durationId) ||
      settings.adDurations[0],
    [settings.adDurations, durationId]
  );

  const activeFreeCount = useMemo(
    () => (profile?.cpf ? countActiveFreeAdsByCpf(existingAds, profile.cpf) : 0),
    [existingAds, profile?.cpf]
  );

  const allowedFreeCount =
    profile?.customFreeAdsLimit ?? (settings.freeAdsLimitPerCpf ?? 0);

  const isEligibleForFree =
    category === 'Classificados' &&
    Boolean(profile?.cpf) &&
    activeFreeCount < allowedFreeCount;

  const appliedCoupon = useMemo(() => {
    const code = couponInput.trim().toUpperCase();
    if (!code) return null;
    return (
      (settings.coupons || []).find(
        (c) => c.active && c.code.toUpperCase() === code
      ) || null
    );
  }, [couponInput, settings.coupons]);

  const totalPrice = useMemo(() => {
    if (!selectedSize || !selectedDuration) return 0;
    if (isEligibleForFree) return 0;
    const raw = selectedSize.basePrice * selectedDuration.multiplier;
    const discount = appliedCoupon ? appliedCoupon.discountPercent / 100 : 0;
    return Number(Math.max(0, raw * (1 - discount)).toFixed(2));
  }, [selectedSize, selectedDuration, isEligibleForFree, appliedCoupon]);

  const onCropComplete = useCallback((_: Area, areaPixels: Area) => {
    setCroppedAreaPixels(areaPixels);
  }, []);

  useEffect(() => {
    if (!isOpen || !pendingAd || !pixData || pixConfirmed) return;

    let finished = false;
    const finishApproval = (updatedFields: Partial<Ad>) => {
      if (finished) return;
      finished = true;
      setPixConfirmed(true);
      const finalAd: Ad = { ...pendingAd, ...updatedFields };
      setTimeout(() => {
        onPublished(finalAd);
        onClose();
      }, 1200);
    };

    const unsubscribe = db
      ? onSnapshot(doc(db, 'ads', pendingAd.id), (snap) => {
          if (!snap.exists()) return;
          const data = snap.data() as Partial<Ad>;
          if (data.status && data.status !== 'pending_payment') {
            finishApproval(data);
          }
        })
      : undefined;

    const interval = window.setInterval(() => {
      void checkPixPaymentStatus(pendingAd.id)
        .then((res) => {
          if (res.paid) {
            finishApproval({
              status: res.adStatus as Ad['status'],
              paymentStatus: res.paymentStatus,
            });
          }
        })
        .catch(() => {
          // Silencioso no polling automático; o usuário pode clicar em verificar manualmente
        });
    }, 5000);

    return () => {
      unsubscribe?.();
      window.clearInterval(interval);
    };
  }, [isOpen, pendingAd, pixData, pixConfirmed, onPublished, onClose]);

  if (!isOpen || !selectedSize || !selectedDuration) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setLowResWarning('');

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth < settings.minImageWidthPx) {
        setLowResWarning(
          `Imagem com largura baixa (${img.naturalWidth}px). Recomendado ao menos ${settings.minImageWidthPx}px para melhor nitidez.`
        );
      }
      setRawImageUrl(objectUrl);
      setZoom(1);
      setCrop({ x: 0, y: 0 });
    };
    img.src = objectUrl;
  };

  const handleExtraPhotosChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;

    const remainingSlots = MAX_EXTRA_PHOTOS - extraPhotos.length;
    if (remainingSlots <= 0) return;

    setError('');
    setIsProcessing(true);
    try {
      const selected = files.slice(0, remainingSlots);
      const processed = await Promise.all(
        selected.map(async (file) => {
          const blob = await compressImageFile(file);
          return {
            blob,
            previewUrl: URL.createObjectURL(blob),
          };
        })
      );
      setExtraPhotos((prev) => [...prev, ...processed]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao processar as fotos adicionais.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRemoveExtraPhoto = (index: number) => {
    setExtraPhotos((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, idx) => idx !== index);
    });
  };

  const validateContent = (): string | null => {
    if (!advertiserName.trim()) return 'Informe o nome do anunciante ou empresa.';
    if (!title.trim()) return 'Informe o título do anúncio.';
    if (!body.trim()) return 'Informe o texto do anúncio.';
    if (!rawImageUrl) return 'Envie uma imagem para o seu anúncio.';
    return null;
  };

  const handleGoToPreview = async () => {
    const validationError = validateContent();
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!croppedAreaPixels) {
      setError('Aguarde o carregamento da imagem para ajustar o recorte.');
      return;
    }

    setError('');
    setIsProcessing(true);
    try {
      const blob = await getCroppedImageBlob(
        rawImageUrl,
        croppedAreaPixels,
        selectedSize.outputWidthPx,
        selectedSize.outputHeightPx
      );
      setCroppedBlob(blob);
      setPreviewImageUrl(URL.createObjectURL(blob));
      setStep(3);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao ajustar a imagem.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleConfirmPaymentAndPublish = async () => {
    if (!croppedBlob) return;
    if (!user || !profile?.cpf) {
      onRequireAuth();
      return;
    }

    setError('');
    setIsProcessing(true);
    try {
      const modResult = await reviewAdSubmission({
        title: title.trim(),
        body: body.trim(),
        advertiserName: advertiserName.trim(),
        forbiddenWords: settings.forbiddenWords,
      });

      const imageUrl = await uploadAdImage(croppedBlob, 'anuncio.jpg');
      const galleryUrls =
        supportsMultiPhotos && extraPhotos.length > 0
          ? await Promise.all(
              extraPhotos.map((item, idx) =>
                uploadAdImage(item.blob, `anuncio-extra-${idx + 1}.jpg`)
              )
            )
          : undefined;
      const now = new Date();
      const expires = new Date(
        now.getTime() + selectedDuration.days * 24 * 60 * 60 * 1000
      );
      const parsedPrice = Number(priceInput.replace(',', '.'));

      const targetStatus: 'active' | 'pending_review' = modResult.needsHumanReview
        ? 'pending_review'
        : 'active';
      const isPaidAd = totalPrice > 0;

      const created = await createAd({
        title: (modResult.suggestedTitle || title).trim(),
        body: (modResult.suggestedBody || body).trim(),
        contact: contact.trim() || whatsapp.trim(),
        advertiserName: advertiserName.trim(),
        imageUrl,
        ...(galleryUrls?.length ? { galleryUrls } : {}),
        sizeId: selectedSize.id,
        durationId: selectedDuration.id,
        days: selectedDuration.days,
        pricePaid: totalPrice,
        status: isPaidAd ? 'pending_payment' : targetStatus,
        targetStatus: isPaidAd ? targetStatus : undefined,
        moderationNote: modResult.reason,
        couponCode: appliedCoupon?.code,
        slotId: initialSlot?.slotId,
        slotLabel: initialSlot?.slotLabel,
        createdAt: now.toISOString(),
        expiresAt: expires.toISOString(),
        category,
        price: Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : undefined,
        location: location.trim() || 'Ipiranga, São Paulo - SP',
        whatsapp: whatsapp.trim() || undefined,
        youtubeUrl: youtubeUrl.trim() || undefined,
        websiteUrl: websiteUrl.trim() || undefined,
        instagram: instagram.trim() || undefined,
        ownerUid: user.uid,
        ownerCpf: profile.cpf,
        ...(category === 'Autos'
          ? {
              vehicleType,
              brandModel: brandModel.trim() || undefined,
              vehicleYear: Number(vehicleYear) || undefined,
              vehicleKm: Number(vehicleKm) || undefined,
            }
          : {}),
        ...(category === 'Imóveis'
          ? {
              propertyDeal,
              bedrooms: Number(bedrooms) || undefined,
              areaM2: Number(areaM2) || undefined,
            }
          : {}),
        ...(category === 'Guia Comercial'
          ? {
              businessSegment,
              openingHours: openingHours.trim() || undefined,
            }
          : {}),
      });

      if (!isPaidAd) {
        onPublished(created);
        onClose();
        return;
      }

      const generatedPix = await createPixPayment(created.id);
      setPendingAd(created);
      setPixData(generatedPix);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível concluir a publicação.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCopyPix = async () => {
    if (!pixData?.qrCode) return;
    try {
      await navigator.clipboard.writeText(pixData.qrCode);
      setPixCopied(true);
      setTimeout(() => setPixCopied(false), 2500);
    } catch {
      setError('Não foi possível copiar automaticamente. Selecione e copie o código.');
    }
  };

  const handleManualCheckPix = async () => {
    if (!pendingAd || isCheckingPix) return;
    setIsCheckingPix(true);
    setError('');
    try {
      const res = await checkPixPaymentStatus(pendingAd.id);
      if (res.paid) {
        setPixConfirmed(true);
        setTimeout(() => {
          onPublished({
            ...pendingAd,
            status: res.adStatus as Ad['status'],
            paymentStatus: res.paymentStatus,
          });
          onClose();
        }, 900);
      } else {
        setError(
          'Pagamento ainda não compensado. Aguarde alguns segundos após pagar o Pix e tente novamente.'
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao verificar pagamento.'
      );
    } finally {
      setIsCheckingPix(false);
    }
  };

  const previewAd: Ad = {
    id: 'preview',
    title: title || 'Título do seu anúncio',
    body: body || 'Descrição do seu produto ou serviço aparecerá aqui.',
    contact: contact || 'Seu contato / endereço',
    advertiserName: advertiserName || 'Sua Empresa',
    imageUrl: previewImageUrl || rawImageUrl,
    ...(supportsMultiPhotos && extraPhotos.length > 0
      ? { galleryUrls: extraPhotos.map((item) => item.previewUrl) }
      : {}),
    sizeId: selectedSize.id,
    durationId: selectedDuration.id,
    days: selectedDuration.days,
    pricePaid: totalPrice,
    status: 'active',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(
      Date.now() + selectedDuration.days * 24 * 60 * 60 * 1000
    ).toISOString(),
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto border-2 border-stone-900 bg-[#fbf8f1] p-6 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-stone-300 pb-3">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-amber-800">
              Publicação Instantânea • Passo {step} de 3
            </span>
            <h2 className="font-newspaper-title text-2xl font-extrabold text-stone-900">
              {step === 1 && 'Escolha o tamanho e o período'}
              {step === 2 && 'Monte seu anúncio e ajuste a imagem'}
              {step === 3 && 'Prévia final e pagamento'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-stone-600 hover:bg-stone-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Barra de progresso */}
        <div className="mt-4 grid grid-cols-3 gap-2 text-xs font-semibold">
          {[
            { num: 1, label: '1. Formato & Prazo' },
            { num: 2, label: '2. Texto & Imagem' },
            { num: 3, label: '3. Prévia & Pagamento' },
          ].map((item) => (
            <div
              key={item.num}
              className={`border-b-2 pb-1.5 text-center ${
                step >= item.num
                  ? 'border-amber-700 text-stone-900'
                  : 'border-stone-300 text-stone-400'
              }`}
            >
              {item.label}
            </div>
          ))}
        </div>

        {error && (
          <div className="mt-4 flex items-center gap-2 border border-red-300 bg-red-50 p-3 text-xs font-medium text-red-800">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* PASSO 1 */}
        {step === 1 && (
          <div className="mt-5 space-y-6">
            {(!user || !profile?.cpf) && (
              <div className="flex flex-wrap items-center justify-between gap-3 border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-amber-800" />
                  <span>
                    Entre com sua conta <strong>Google + CPF</strong> para publicar seu anúncio.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="bg-[#0f2342] px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white hover:bg-amber-700"
                >
                  {user ? 'Informar CPF' : 'Entrar com Google'}
                </button>
              </div>
            )}

            {initialSlot && (
              <div className="border border-[#0f2342]/25 bg-[#fdfbf3] px-3 py-2 text-xs text-[#0f2342]">
                Posição reservada na capa:{' '}
                <strong>{initialSlot.slotLabel}</strong>
              </div>
            )}

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-stone-700">
                Categoria do anúncio
              </h3>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {AD_CATEGORIES.map((cat) => {
                  const locked = Boolean(initialSlot?.category);
                  return (
                    <button
                      key={cat}
                      type="button"
                      disabled={locked && category !== cat}
                      onClick={() => setCategory(cat)}
                      className={`min-h-[40px] border px-3 py-2 text-xs font-bold uppercase tracking-wider transition ${
                        category === cat
                          ? 'border-2 border-[#0f2342] bg-[#0f2342] text-[#fdfbf3]'
                          : 'border-stone-300 bg-white text-stone-700 hover:border-stone-500 disabled:opacity-40'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
              {isEligibleForFree && (
                <p className="mt-1.5 text-xs font-semibold text-emerald-700">
                  ✓ Você tem direito a {allowedFreeCount - activeFreeCount}{' '}
                  anúncio(s) gratuito(s) ativo(s) em Classificados Gerais pelo seu CPF!
                </p>
              )}
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-stone-700">
                Selecione o tamanho do espaço
              </h3>
              <div className="mt-2 grid gap-3 sm:grid-cols-3">
                {settings.adSizes.map((size) => {
                  const active = size.id === selectedSize.id;
                  return (
                    <button
                      key={size.id}
                      type="button"
                      onClick={() => setSizeId(size.id)}
                      className={`flex flex-col justify-between border p-3.5 text-left transition ${
                        active
                          ? 'border-2 border-amber-700 bg-amber-50/70'
                          : 'border-stone-300 bg-white hover:border-stone-500'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="font-newspaper-title text-base font-bold text-stone-900">
                            {size.name}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-stone-600">
                          {size.description}
                        </p>
                      </div>
                      <div className="mt-3 border-t border-stone-200 pt-2 text-xs text-stone-700">
                        <div>
                          Proporção: <strong>{size.aspectWidth}:{size.aspectHeight}</strong> ({size.outputWidthPx}×{size.outputHeightPx}px)
                        </div>
                        <div className="mt-1 font-bold text-amber-900">
                          Base: R$ {size.basePrice.toFixed(2).replace('.', ',')}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-stone-700">
                Por quanto tempo ficará no ar?
              </h3>
              <div className="mt-2 grid gap-3 sm:grid-cols-3">
                {settings.adDurations.map((dur) => {
                  const active = dur.id === selectedDuration.id;
                  const price = (selectedSize.basePrice * dur.multiplier)
                    .toFixed(2)
                    .replace('.', ',');
                  return (
                    <button
                      key={dur.id}
                      type="button"
                      onClick={() => setDurationId(dur.id)}
                      className={`border p-3.5 text-left transition ${
                        active
                          ? 'border-2 border-amber-700 bg-amber-50/70'
                          : 'border-stone-300 bg-white hover:border-stone-500'
                      }`}
                    >
                      <div className="text-sm font-bold text-stone-900">
                        {dur.label}
                      </div>
                      <div className="mt-1 text-lg font-extrabold text-amber-800">
                        R$ {price}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-stone-300 pt-4">
              <div className="text-sm text-stone-700">
                Total estimado:{' '}
                <strong className="text-lg text-stone-900">
                  R$ {totalPrice.toFixed(2).replace('.', ',')}
                </strong>
              </div>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="bg-stone-900 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-amber-700"
              >
                Continuar para criação →
              </button>
            </div>
          </div>
        )}

        {/* PASSO 2 */}
        {step === 2 && (
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold uppercase text-stone-700">
                  Nome do Anunciante / Empresa *
                </label>
                <input
                  type="text"
                  value={advertiserName}
                  onChange={(e) => setAdvertiserName(e.target.value)}
                  maxLength={50}
                  placeholder="Ex: Padaria Grão Nobre"
                  className="mt-1 w-full border border-stone-400 bg-white px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-bold uppercase text-stone-700">
                  <label>Título do Anúncio *</label>
                  <span className="text-stone-500">
                    {title.length}/{selectedSize.maxTitleChars}
                  </span>
                </div>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={selectedSize.maxTitleChars}
                  placeholder="Chamada principal do anúncio"
                  className="mt-1 w-full border border-stone-400 bg-white px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-bold uppercase text-stone-700">
                  <label>Texto / Descrição *</label>
                  <span className="text-stone-500">
                    {body.length}/{selectedSize.maxBodyChars}
                  </span>
                </div>
                <textarea
                  rows={4}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  maxLength={selectedSize.maxBodyChars}
                  placeholder="Descreva sua oferta, horários ou diferenciais..."
                  className="mt-1 w-full border border-stone-400 bg-white px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold uppercase text-stone-700">
                    WhatsApp (botão direto)
                  </label>
                  <input
                    type="tel"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder="(11) 99999-9999"
                    className="mt-1 w-full border border-stone-400 bg-white px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-stone-700">
                    Preço do item (opcional)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={priceInput}
                    onChange={(e) => setPriceInput(e.target.value)}
                    placeholder="Ex: 150,00"
                    className="mt-1 w-full border border-stone-400 bg-white px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold uppercase text-stone-700">
                    Localização / Bairro
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    maxLength={60}
                    className="mt-1 w-full border border-stone-400 bg-white px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-stone-700">
                    Vídeo do YouTube (opcional)
                  </label>
                  <input
                    type="url"
                    value={youtubeUrl}
                    onChange={(e) => setYoutubeUrl(e.target.value)}
                    placeholder="https://youtu.be/..."
                    className="mt-1 w-full border border-stone-400 bg-white px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold uppercase text-stone-700">
                    Site (opcional)
                  </label>
                  <input
                    type="url"
                    value={websiteUrl}
                    onChange={(e) => setWebsiteUrl(e.target.value)}
                    placeholder="https://seusite.com.br"
                    className="mt-1 w-full border border-stone-400 bg-white px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-stone-700">
                    Instagram (opcional)
                  </label>
                  <input
                    type="text"
                    value={instagram}
                    onChange={(e) => setInstagram(e.target.value)}
                    placeholder="@sualoja ou link do perfil"
                    className="mt-1 w-full border border-stone-400 bg-white px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-stone-700">
                  Contato / Endereço adicional (opcional)
                </label>
                <input
                  type="text"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  maxLength={80}
                  placeholder="@instagram ou endereço físico"
                  className="mt-1 w-full border border-stone-400 bg-white px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                />
              </div>

              {category === 'Autos' && (
                <div className="grid gap-3 border border-[#0f2342]/20 bg-[#fdfbf3] p-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-[#0f2342]">
                      Tipo
                    </label>
                    <select
                      value={vehicleType}
                      onChange={(e) =>
                        setVehicleType(e.target.value as 'Carro' | 'Moto')
                      }
                      className="mt-1 w-full border border-stone-400 bg-white px-2.5 py-1.5 text-sm"
                    >
                      <option value="Carro">Carro</option>
                      <option value="Moto">Moto</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-[#0f2342]">
                      Marca / Modelo
                    </label>
                    <input
                      type="text"
                      value={brandModel}
                      onChange={(e) => setBrandModel(e.target.value)}
                      placeholder="Ex: Honda Civic"
                      className="mt-1 w-full border border-stone-400 bg-white px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-[#0f2342]">
                      Ano
                    </label>
                    <input
                      type="number"
                      value={vehicleYear}
                      onChange={(e) => setVehicleYear(e.target.value)}
                      placeholder="2020"
                      className="mt-1 w-full border border-stone-400 bg-white px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-[#0f2342]">
                      Quilometragem
                    </label>
                    <input
                      type="number"
                      value={vehicleKm}
                      onChange={(e) => setVehicleKm(e.target.value)}
                      placeholder="45000"
                      className="mt-1 w-full border border-stone-400 bg-white px-2.5 py-1.5 text-sm"
                    />
                  </div>
                </div>
              )}

              {category === 'Imóveis' && (
                <div className="grid gap-3 border border-[#0f2342]/20 bg-[#fdfbf3] p-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-[#0f2342]">
                      Finalidade
                    </label>
                    <select
                      value={propertyDeal}
                      onChange={(e) =>
                        setPropertyDeal(e.target.value as 'Venda' | 'Locação')
                      }
                      className="mt-1 w-full border border-stone-400 bg-white px-2.5 py-1.5 text-sm"
                    >
                      <option value="Venda">Venda</option>
                      <option value="Locação">Locação</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-[#0f2342]">
                      Quartos
                    </label>
                    <input
                      type="number"
                      value={bedrooms}
                      onChange={(e) => setBedrooms(e.target.value)}
                      placeholder="2"
                      className="mt-1 w-full border border-stone-400 bg-white px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-[#0f2342]">
                      Área (m²)
                    </label>
                    <input
                      type="number"
                      value={areaM2}
                      onChange={(e) => setAreaM2(e.target.value)}
                      placeholder="75"
                      className="mt-1 w-full border border-stone-400 bg-white px-2.5 py-1.5 text-sm"
                    />
                  </div>
                </div>
              )}

              {category === 'Guia Comercial' && (
                <div className="grid gap-3 border border-[#0f2342]/20 bg-[#fdfbf3] p-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-[#0f2342]">
                      Segmento
                    </label>
                    <select
                      value={businessSegment}
                      onChange={(e) => setBusinessSegment(e.target.value)}
                      className="mt-1 w-full border border-stone-400 bg-white px-2.5 py-1.5 text-sm"
                    >
                      {BUSINESS_SEGMENTS.map((seg) => (
                        <option key={seg} value={seg}>
                          {seg}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-[#0f2342]">
                      Horário de funcionamento
                    </label>
                    <input
                      type="text"
                      value={openingHours}
                      onChange={(e) => setOpeningHours(e.target.value)}
                      placeholder="Seg-Sáb 8h às 19h"
                      className="mt-1 w-full border border-stone-400 bg-white px-2.5 py-1.5 text-sm"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Upload e Cropper */}
            <div className="flex flex-col">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase text-stone-700">
                  Imagem ({selectedSize.outputWidthPx}×{selectedSize.outputHeightPx}px) *
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1 bg-stone-900 px-2.5 py-1 text-[11px] font-bold uppercase text-white hover:bg-amber-700">
                  <ImagePlus className="h-3.5 w-3.5" />
                  {rawImageUrl ? 'Trocar imagem' : 'Enviar imagem'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              </div>

              <p className="mt-1 text-[11px] text-stone-600">
                Se a foto estiver fora do tamanho padrão, arraste e dê zoom abaixo — o sistema ajusta automaticamente para a proporção{' '}
                <strong>
                  {selectedSize.aspectWidth}:{selectedSize.aspectHeight}
                </strong>
                .
              </p>

              {lowResWarning && (
                <div className="mt-2 flex items-start gap-1.5 border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-900">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{lowResWarning}</span>
                </div>
              )}

              <div className="relative mt-2 h-56 w-full overflow-hidden border border-stone-400 bg-stone-200">
                {rawImageUrl ? (
                  <Cropper
                    image={rawImageUrl}
                    crop={crop}
                    zoom={zoom}
                    aspect={selectedSize.aspectWidth / selectedSize.aspectHeight}
                    onCropChange={setCrop}
                    onZoomChange={setZoom}
                    onCropComplete={onCropComplete}
                  />
                ) : (
                  <div className="flex h-full flex-col items-center justify-center p-4 text-center text-xs text-stone-500">
                    <ImagePlus className="mb-2 h-8 w-8 text-stone-400" />
                    Selecione uma imagem do seu dispositivo para ajustar o enquadramento.
                  </div>
                )}
              </div>

              {rawImageUrl && (
                <div className="mt-2 flex items-center gap-3 text-xs text-stone-700">
                  <span>Zoom:</span>
                  <input
                    type="range"
                    min={1}
                    max={3}
                    step={0.05}
                    value={zoom}
                    onChange={(e) => setZoom(Number(e.target.value))}
                    className="w-full accent-amber-700"
                  />
                </div>
              )}

              {supportsMultiPhotos && (
                <div className="mt-4 border border-stone-300 bg-white/80 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold uppercase text-stone-800">
                        Fotos adicionais ({extraPhotos.length}/{MAX_EXTRA_PHOTOS})
                      </div>
                      <p className="text-[11px] text-stone-600">
                        Em {category}, você pode incluir até 4 fotos no total (1 capa + 3 extras).
                      </p>
                    </div>
                    {extraPhotos.length < MAX_EXTRA_PHOTOS && (
                      <label className="inline-flex shrink-0 cursor-pointer items-center gap-1 bg-stone-900 px-2.5 py-1.5 text-[11px] font-bold uppercase text-white hover:bg-amber-700">
                        <ImagePlus className="h-3.5 w-3.5" />
                        Adicionar
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          onChange={handleExtraPhotosChange}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>

                  {extraPhotos.length > 0 && (
                    <div className="mt-2.5 grid grid-cols-3 gap-2">
                      {extraPhotos.map((item, idx) => (
                        <div
                          key={item.previewUrl}
                          className="relative aspect-4/3 overflow-hidden border border-stone-300 bg-stone-100"
                        >
                          <img
                            src={item.previewUrl}
                            alt={`Foto extra ${idx + 2}`}
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveExtraPhoto(idx)}
                            className="absolute right-1 top-1 rounded-full bg-black/70 p-1 text-white hover:bg-red-700"
                            aria-label={`Remover foto ${idx + 2}`}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-stone-300 pt-4 md:col-span-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="border border-stone-400 px-4 py-2 text-xs font-bold uppercase text-stone-700 hover:border-stone-900"
              >
                ← Voltar
              </button>
              <button
                type="button"
                onClick={handleGoToPreview}
                disabled={isProcessing}
                className="inline-flex items-center gap-1.5 bg-stone-900 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-amber-700 disabled:opacity-60"
              >
                {isProcessing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                Gerar prévia do anúncio →
              </button>
            </div>
          </div>
        )}

        {/* PASSO 3 */}
        {step === 3 && (
          <div className="mt-5 space-y-5">
            <div>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-700">
                É exatamente assim que seu anúncio aparecerá no jornal:
              </h3>
              <div className="mx-auto max-w-lg">
                <AdSlotCard
                  ad={previewAd}
                  sizeConfig={{ ...selectedSize, colSpan: 1 }}
                  onPublishHere={() => {}}
                />
              </div>
            </div>

            <div className="border border-stone-300 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3 text-sm">
                <div>
                  <span className="text-stone-600">Plano escolhido: </span>
                  <strong className="text-stone-900">
                    {selectedSize.name} • {selectedDuration.label}
                  </strong>
                </div>
                <div className="text-lg font-extrabold text-amber-800">
                  {totalPrice === 0
                    ? 'GRATUITO'
                    : `R$ ${totalPrice.toFixed(2).replace('.', ',')}`}
                </div>
              </div>

              {!isEligibleForFree && (
                <div className="mt-3 border-b border-stone-200 pb-3">
                  <label className="block text-xs font-bold uppercase text-stone-700">
                    Cupom promocional (opcional)
                  </label>
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value)}
                      placeholder="Ex: IPIRANGA50"
                      className="flex-1 border border-stone-400 bg-[#fdfbf3] px-3 py-1.5 text-sm uppercase"
                    />
                    {appliedCoupon && (
                      <span className="rounded bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">
                        -{appliedCoupon.discountPercent}% aplicado
                      </span>
                    )}
                  </div>
                </div>
              )}

              <div className="mt-3">
                <span className="block text-xs font-bold uppercase text-stone-700">
                  Forma de pagamento
                </span>
                {totalPrice === 0 ? (
                  <div className="mt-2 flex items-center gap-2 border border-emerald-300 bg-emerald-50 p-3 text-xs font-bold text-emerald-900">
                    <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                    Publicação gratuita — sem cobrança necessária.
                  </div>
                ) : (
                  <div className="mt-2 flex items-center justify-between gap-2 border-2 border-amber-700 bg-amber-50 p-3 text-xs font-bold text-stone-900">
                    <div className="flex items-center gap-2">
                      <QrCode className="h-4 w-4 text-amber-700" />
                      <span>Pix Instantâneo (Mercado Pago)</span>
                    </div>
                    <span className="text-[11px] font-semibold text-emerald-800">
                      Liberação automática
                    </span>
                  </div>
                )}
              </div>
            </div>

            {pixData && pendingAd ? (
              <div className="border-2 border-emerald-700 bg-white p-5">
                {pixConfirmed ? (
                  <div className="flex flex-col items-center gap-2 py-6 text-center">
                    <CheckCircle2 className="h-12 w-12 text-emerald-600" />
                    <h4 className="text-lg font-extrabold text-emerald-900">
                      Pagamento Pix confirmado!
                    </h4>
                    <p className="text-sm text-stone-600">
                      Seu anúncio foi liberado e está sendo publicado...
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3">
                      <div>
                        <h4 className="text-sm font-extrabold uppercase text-stone-900">
                          Pague com Pix para liberar seu anúncio
                        </h4>
                        <p className="text-xs text-stone-600">
                          Escaneie o QR Code ou use o Pix Copia e Cola no app do seu banco.
                        </p>
                      </div>
                      <span className="rounded bg-amber-100 px-3 py-1 text-sm font-extrabold text-amber-900">
                        R$ {pixData.amount.toFixed(2).replace('.', ',')}
                      </span>
                    </div>

                    <div className="grid gap-4 md:grid-cols-[200px_1fr] md:items-center">
                      <div className="flex justify-center border border-stone-200 bg-white p-2">
                        {pixData.qrCodeBase64 ? (
                          <img
                            src={`data:image/png;base64,${pixData.qrCodeBase64}`}
                            alt="QR Code Pix Mercado Pago"
                            className="h-44 w-44 object-contain"
                          />
                        ) : (
                          <div className="flex h-44 w-44 items-center justify-center text-xs text-stone-500">
                            QR Code indisponível
                          </div>
                        )}
                      </div>

                      <div className="space-y-3">
                        <div>
                          <label className="block text-xs font-bold uppercase text-stone-700">
                            Pix Copia e Cola
                          </label>
                          <div className="mt-1 flex gap-2">
                            <input
                              type="text"
                              readOnly
                              value={pixData.qrCode}
                              onClick={(e) => e.currentTarget.select()}
                              className="flex-1 border border-stone-300 bg-stone-50 px-2.5 py-2 font-mono text-xs text-stone-800"
                            />
                            <button
                              type="button"
                              onClick={handleCopyPix}
                              className="inline-flex items-center gap-1.5 bg-stone-900 px-3 py-2 text-xs font-bold uppercase text-white hover:bg-stone-800"
                            >
                              {pixCopied ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                                  Copiado
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  Copiar
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-sky-50 px-3 py-2 text-xs text-sky-900">
                          <span className="inline-flex items-center gap-1.5 font-medium">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Aguardando confirmação automática do Mercado Pago...
                          </span>
                          <button
                            type="button"
                            onClick={handleManualCheckPix}
                            disabled={isCheckingPix}
                            className="inline-flex items-center gap-1 border border-sky-700 bg-white px-2.5 py-1 text-[11px] font-bold uppercase text-sky-900 hover:bg-sky-100 disabled:opacity-60"
                          >
                            <RefreshCw
                              className={`h-3 w-3 ${isCheckingPix ? 'animate-spin' : ''}`}
                            />
                            Já paguei
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3 border-t border-stone-300 pt-4">
                {error && (
                  <div className="flex items-center gap-2 border border-red-300 bg-red-50 p-3 text-xs font-medium text-red-800">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="border border-stone-400 px-4 py-2 text-xs font-bold uppercase text-stone-700 hover:border-stone-900"
                >
                  ← Editar anúncio
                </button>
                <button
                  type="button"
                  onClick={handleConfirmPaymentAndPublish}
                  disabled={isProcessing}
                  className="inline-flex items-center gap-2 bg-emerald-700 px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow hover:bg-emerald-800 disabled:opacity-60"
                >
                  {isProcessing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : totalPrice === 0 ? (
                    <CheckCircle2 className="h-4 w-4" />
                  ) : (
                    <QrCode className="h-4 w-4" />
                  )}
                  {totalPrice === 0
                    ? 'Publicar anúncio gratuito'
                    : 'Gerar Pix e publicar'}
                </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
