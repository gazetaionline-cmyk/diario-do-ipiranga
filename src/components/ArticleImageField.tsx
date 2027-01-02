import { Image as ImageIcon, Link2, Loader2, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { compressImageFile } from '../utils/imageCrop';

export interface PendingArticleImage {
  blob: Blob;
  previewUrl: string;
  name: string;
}

interface ArticleImageFieldProps {
  imageUrl: string;
  onImageUrlChange: (url: string) => void;
  pendingImage: PendingArticleImage | null;
  onPendingImageChange: (next: PendingArticleImage | null) => void;
  variant?: 'admin' | 'modal';
}

const MAX_ARTICLE_IMAGE_BYTES = 8 * 1024 * 1024;

export function ArticleImageField({
  imageUrl,
  onImageUrlChange,
  pendingImage,
  onPendingImageChange,
  variant = 'admin',
}: ArticleImageFieldProps) {
  const [mode, setMode] = useState<'url' | 'upload'>(
    pendingImage ? 'upload' : 'url'
  );
  const [processing, setProcessing] = useState(false);
  const [localError, setLocalError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const revokePendingUrl = (target: PendingArticleImage | null) => {
    if (target?.previewUrl) {
      URL.revokeObjectURL(target.previewUrl);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setLocalError('Selecione um arquivo de imagem válido (JPG, PNG, WebP...).');
      return;
    }

    setLocalError('');
    setProcessing(true);
    try {
      const compressedBlob = await compressImageFile(file);
      if (compressedBlob.size >= MAX_ARTICLE_IMAGE_BYTES) {
        setLocalError('A imagem excede o limite de 8 MB mesmo após compressão.');
        return;
      }

      revokePendingUrl(pendingImage);
      const previewUrl = URL.createObjectURL(compressedBlob);
      onPendingImageChange({
        blob: compressedBlob,
        previewUrl,
        name: file.name,
      });
      setMode('upload');
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : 'Não foi possível processar a imagem selecionada.'
      );
    } finally {
      setProcessing(false);
    }
  };

  const handleClearImage = () => {
    revokePendingUrl(pendingImage);
    onPendingImageChange(null);
    onImageUrlChange('');
    setLocalError('');
  };

  const activePreviewUrl = pendingImage?.previewUrl || imageUrl.trim();
  const isModal = variant === 'modal';
  const borderClass = isModal ? 'border-[#0f2342]/30' : 'border-stone-400';
  const accentTextClass = isModal ? 'text-[#0f2342]' : 'text-stone-700';

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className={`block text-xs font-bold uppercase ${accentTextClass}`}>
          Imagem da matéria (opcional)
        </label>
        <div className="inline-flex border border-stone-300 bg-stone-100 p-0.5 text-[11px] font-bold uppercase">
          <button
            type="button"
            onClick={() => setMode('url')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 transition ${
              mode === 'url'
                ? isModal
                  ? 'bg-[#0f2342] text-white'
                  : 'bg-stone-900 text-white'
                : 'text-stone-700 hover:text-stone-900'
            }`}
          >
            <Link2 className="h-3 w-3" />
            URL
          </button>
          <button
            type="button"
            onClick={() => setMode('upload')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 transition ${
              mode === 'upload'
                ? isModal
                  ? 'bg-[#0f2342] text-white'
                  : 'bg-stone-900 text-white'
                : 'text-stone-700 hover:text-stone-900'
            }`}
          >
            <Upload className="h-3 w-3" />
            Upload
          </button>
        </div>
      </div>

      {mode === 'url' ? (
        <input
          type="url"
          value={imageUrl}
          onChange={(e) => {
            if (pendingImage) {
              revokePendingUrl(pendingImage);
              onPendingImageChange(null);
            }
            setLocalError('');
            onImageUrlChange(e.target.value);
          }}
          placeholder="https://... (URL da imagem)"
          className={`w-full border ${borderClass} bg-white px-3 py-2 text-sm ${
            isModal ? 'min-h-[42px]' : ''
          }`}
        />
      ) : (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 border border-dashed ${borderClass} bg-white px-3 py-2.5`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />
          <div className="flex min-w-0 items-center gap-2 text-xs text-stone-600">
            <ImageIcon className="h-4 w-4 shrink-0 text-stone-500" />
            <span className="truncate">
              {pendingImage
                ? `${pendingImage.name} (${Math.round(
                    pendingImage.blob.size / 1024
                  )} KB)`
                : 'Envie uma foto do seu computador ou celular'}
            </span>
          </div>
          <button
            type="button"
            disabled={processing}
            onClick={() => fileInputRef.current?.click()}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold uppercase text-white transition disabled:opacity-60 ${
              isModal
                ? 'bg-[#0f2342] hover:bg-amber-700'
                : 'bg-stone-900 hover:bg-amber-700'
            }`}
          >
            {processing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            {pendingImage ? 'Trocar imagem' : 'Escolher arquivo'}
          </button>
        </div>
      )}

      {localError && (
        <p className="text-xs font-semibold text-red-700">{localError}</p>
      )}

      {activePreviewUrl && (
        <div className="flex items-center gap-3 border border-stone-300 bg-stone-50 p-2">
          <img
            src={activePreviewUrl}
            alt="Prévia da imagem da matéria"
            className="h-14 w-20 shrink-0 border border-stone-200 object-cover"
          />
          <div className="min-w-0 flex-1 text-[11px] text-stone-600">
            <p className="font-semibold text-stone-800">
              {pendingImage
                ? 'Imagem pronta para envio'
                : 'Imagem via URL'}
            </p>
            <p className="truncate">
              {pendingImage ? pendingImage.name : imageUrl}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClearImage}
            className="inline-flex items-center gap-1 border border-stone-300 bg-white px-2 py-1 text-[11px] font-semibold text-stone-700 hover:border-red-600 hover:text-red-700"
            title="Remover imagem"
          >
            <Trash2 className="h-3 w-3" />
            Remover
          </button>
        </div>
      )}
    </div>
  );
}
