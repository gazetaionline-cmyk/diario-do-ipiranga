import { CheckCircle2, Loader2, Mail } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { subscribeNewsletter } from '../services/newsletterService';
import { X_PROFILE_HANDLE, X_PROFILE_URL } from '../utils/socialLinks';

export function NewsletterBox() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;

    setSubmitting(true);
    setFeedback(null);
    try {
      const result = await subscribeNewsletter(
        email.trim(),
        name.trim() || undefined,
        website
      );
      setFeedback({ type: 'success', text: result.message });
      setEmail('');
      setName('');
      setWebsite('');
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Erro ao realizar inscrição. Tente novamente.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="border-t-2 border-[#0f2342] bg-[#f5f0e4] py-8">
      <div className="mx-auto max-w-6xl px-4">
        <div className="flex flex-col justify-between gap-6 border border-[#0f2342]/20 bg-[#fdfbf3] p-5 md:flex-row md:items-center md:p-6">
          <div className="max-w-md space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-amber-800">
              <Mail className="h-3.5 w-3.5" />
              Newsletter Oficial
            </div>
            <h2 className="font-newspaper-title text-xl font-bold text-[#0f2342]">
              Receba as principais notícias do Ipiranga no seu e-mail
            </h2>
            <p className="text-xs leading-relaxed text-stone-600">
              Resumo editorial com os destaques do bairro, eventos e utilidade
              pública. Sem spam — você pode cancelar quando quiser.
            </p>
            <div className="pt-0.5">
              <a
                href={X_PROFILE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0f2342] underline-offset-2 hover:text-amber-700 hover:underline"
              >
                <span>𝕏</span>
                <span>Siga também no X: {X_PROFILE_HANDLE}</span>
              </a>
            </div>
          </div>

          <form
            onSubmit={handleSubmit}
            className="flex w-full max-w-xl flex-col gap-2.5 sm:flex-row sm:items-center"
          >
            <input
              type="text"
              name="website"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="hidden"
            />
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Seu nome (opcional)"
              maxLength={80}
              className="border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#0f2342] focus:outline-none sm:w-44"
            />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="seuemail@exemplo.com"
              className="flex-1 border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#0f2342] focus:outline-none"
            />
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 bg-[#0f2342] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white transition hover:bg-amber-700 disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Enviando...
                </>
              ) : (
                'Assinar grátis'
              )}
            </button>
          </form>
        </div>

        {feedback && (
          <div
            className={`mt-3 flex items-center gap-2 border px-4 py-2.5 text-xs font-medium ${
              feedback.type === 'success'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'border-red-300 bg-red-50 text-red-800'
            }`}
          >
            {feedback.type === 'success' && (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}
      </div>
    </section>
  );
}
