import type { User } from 'firebase/auth';
import { Loader2, PenLine, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import { saveArticle, uploadArticleImage } from '../services/newspaperService';
import type { NewspaperSettings, UserProfile } from '../types/newspaper';
import {
  ArticleImageField,
  type PendingArticleImage,
} from './ArticleImageField';

interface SubmitArticleModalProps {
  isOpen: boolean;
  settings: NewspaperSettings;
  user: User | null;
  profile: UserProfile | null;
  onRequireAuth: () => void;
  onClose: () => void;
  onSubmitted: () => void;
}

export function SubmitArticleModal({
  isOpen,
  settings,
  user,
  profile,
  onRequireAuth,
  onClose,
  onSubmitted,
}: SubmitArticleModalProps) {
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [category, setCategory] = useState(settings.categories[0] || 'Cidade');
  const [author, setAuthor] = useState(user?.displayName || '');
  const [content, setContent] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [pendingImage, setPendingImage] =
    useState<PendingArticleImage | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile?.cpf) {
      onRequireAuth();
      return;
    }

    const fullText = `${title} ${subtitle} ${content}`.toLowerCase();
    const blocked = settings.forbiddenWords.find((w) =>
      w.trim() ? fullText.includes(w.trim().toLowerCase()) : false
    );
    if (blocked) {
      setError(`Termo não permitido pela moderação automática ("${blocked}").`);
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      let finalImageUrl = imageUrl.trim();
      if (pendingImage) {
        finalImageUrl = await uploadArticleImage(
          pendingImage.blob,
          pendingImage.name
        );
      }

      await saveArticle({
        title: title.trim(),
        subtitle: subtitle.trim(),
        category,
        author: author.trim() || user.displayName || 'Colaborador',
        imageUrl: finalImageUrl,
        content: content.trim(),
        featured: false,
        publishedAt: new Date().toISOString(),
        status: 'draft',
        isReaderSubmission: true,
        submittedByUid: user.uid,
        submittedByCpf: profile.cpf,
      });
      if (pendingImage?.previewUrl) {
        URL.revokeObjectURL(pendingImage.previewUrl);
      }
      setPendingImage(null);
      onSubmitted();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao enviar sua matéria.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#0f2342]/65 p-0 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto border-t-4 border-[#0f2342] bg-[#fdfbf3] p-5 shadow-2xl sm:border-2">
        <div className="flex items-start justify-between gap-3 border-b border-[#0f2342]/20 pb-3">
          <div>
            <h2 className="font-newspaper-title text-xl font-bold text-[#0f2342]">
              Enviar Matéria ou Opinião
            </h2>
            <p className="mt-0.5 text-xs text-[#486581]">
              Publicação sujeita à aprovação editorial (e taxa de publicação quando aplicável).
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

        {(!user || !profile?.cpf) && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-amber-800" />
              <span>
                Entre com sua conta <strong>Google + CPF</strong> para enviar matérias.
              </span>
            </div>
            <button
              type="button"
              onClick={onRequireAuth}
              className="bg-[#0f2342] px-3 py-1.5 text-[11px] font-bold uppercase text-white hover:bg-amber-700"
            >
              {user ? 'Informar CPF' : 'Entrar com Google'}
            </button>
          </div>
        )}

        {error && (
          <div className="mt-3 border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label className="block text-xs font-bold uppercase text-[#0f2342]">
              Título / Manchete *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={110}
              placeholder="Ex: Moradores organizam mutirão cultural no Ipiranga"
              className="mt-1 min-h-[42px] w-full border border-[#0f2342]/30 bg-white px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-[#0f2342]">
              Linha fina / Resumo *
            </label>
            <input
              type="text"
              required
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              maxLength={160}
              placeholder="Breve resumo da pauta ou artigo de opinião"
              className="mt-1 min-h-[42px] w-full border border-[#0f2342]/30 bg-white px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold uppercase text-[#0f2342]">
                Editoria
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 min-h-[42px] w-full border border-[#0f2342]/30 bg-white px-3 py-2 text-sm"
              >
                {settings.categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-[#0f2342]">
                Autor / Assinatura
              </label>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Seu nome"
                className="mt-1 min-h-[42px] w-full border border-[#0f2342]/30 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>

          <ArticleImageField
            imageUrl={imageUrl}
            onImageUrlChange={setImageUrl}
            pendingImage={pendingImage}
            onPendingImageChange={setPendingImage}
            variant="modal"
          />

          <div>
            <label className="block text-xs font-bold uppercase text-[#0f2342]">
              Texto completo *
            </label>
            <textarea
              rows={5}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Escreva sua notícia, artigo ou opinião..."
              className="mt-1 w-full border border-[#0f2342]/30 bg-white px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 bg-[#0f2342] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#fdfbf3] transition hover:bg-amber-700 disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <PenLine className="h-4 w-4" />
            )}
            Enviar para Aprovação Editorial
          </button>
        </form>
      </div>
    </div>
  );
}
